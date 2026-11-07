import {randomUUID} from 'node:crypto';
import {assertOriginalShippingCredentials} from './shipping-source-binding.mjs';
import {TRACKING_LIMITS,trackingSource,trackingSummary} from './tracking-observations.mjs';

const minute=60_000,hour=60*minute;
export const TRACKING_SCHEDULE=Object.freeze({
 tickMs:minute,minimumGap:5*minute,perShipmentGap:12*hour,lookback:21*24*hour,
 originalLimit:4,automaticObservationLimit:16,operationMs:4000,requestMs:3000
});

function time(value){return typeof value==='number'?value:Date.parse(value);}
function byDue(a,b){return a.due-b.due||a.createdAt-b.createdAt||a.id.localeCompare(b.id);}

/** Select IDs from protected metadata without opening a collection of originals.
 * Eligibility is rechecked against each complete original before any provider read. */
export function selectScheduledTrackingCandidates(entries,{at,skip,authorizeNow}){
 const candidates=[];let inspected=0;
 for(const row of entries){
  if(inspected++%128===0)authorizeNow();
  if(row.source!=='api'||row.status!=='purchased'||row.storageStatus==='incomplete'||row.kind==='untracked_postage'||!row.labelCount||!row.trackingNumbers?.length||skip(row.id))continue;
  const createdAt=time(row.createdAt),checkedAt=row.trackingHint?.t;
  if(!Number.isFinite(createdAt)||createdAt<at-TRACKING_SCHEDULE.lookback||createdAt>at)continue;
  const due=checkedAt===undefined?createdAt+hour:checkedAt+TRACKING_SCHEDULE.perShipmentGap;
  if(!Number.isFinite(due)||due>at)continue;
  const candidate={id:row.id,createdAt,due};
  if(candidates.length===TRACKING_SCHEDULE.originalLimit&&byDue(candidate,candidates.at(-1))>=0)continue;
  candidates.push(candidate);candidates.sort(byDue);
  if(candidates.length>TRACKING_SCHEDULE.originalLimit)candidates.pop();
 }
 authorizeNow();return candidates.map(row=>row.id);
}

export function createTrackingScheduler({getStore,trackingService,credentialsNow,accessNow,configurationNow,now=Date.now}){
 const deferred=new Map();
 let running,timer,generation=0,closed=false,nextStart=now()+TRACKING_SCHEDULE.minimumGap;
 function defer(id,until){
  deferred.delete(id);deferred.set(id,until);
  if(deferred.size>1024)deferred.delete(deferred.keys().next().value);
 }
 function tick(){
  if(running)return running;
  const startedAt=now(),configuration=configurationNow();
  if(closed||!configuration||startedAt<nextStart||!accessNow())return Promise.resolve();
  const own=generation;
  const authorizeNow=()=>own===generation&&!closed&&configurationNow()===configuration&&accessNow()===true;
  nextStart=startedAt+TRACKING_SCHEDULE.minimumGap;
  running=(async()=>{
   try{
    const store=await getStore();
    if(!authorizeNow()||typeof store.scheduledTrackingCandidates!=='function')return;
    for(const [id,until] of deferred)if(until<=startedAt)deferred.delete(id);
    const ids=await store.scheduledTrackingCandidates({at:startedAt,skip:id=>deferred.has(id),authorizeNow});
    for(const id of ids){
     if(!authorizeNow())return;
     defer(id,startedAt+TRACKING_SCHEDULE.perShipmentGap);
     let guard,source;
     try{
      guard=await store.getTrackingReadGuard(id,{authorizeNow});guard.assertCurrent();
      source=trackingSource(guard.record);
      if(source.environment!=='production')continue;
      assertOriginalShippingCredentials(guard.record,credentialsNow(guard.record));
     }catch(error){
      if(!authorizeNow())return;
      if(['TRACKING_ORIGINAL_ACCOUNT_REQUIRED','ORIGINAL_CARRIER_ACCOUNT_REQUIRED','SHIPMENT_NOT_FOUND'].includes(error.code))continue;
      throw error;
     }
     const job=guard.record,history=job.trackingHistory,latest=history?.observations.at(-1);
     if(job.status!=='purchased'||(history?.observations.length||0)>=TRACKING_LIMITS.observations-4||
       history?.observations.filter(row=>row.actor.staffId===null).length>=TRACKING_SCHEDULE.automaticObservationLimit||
       latest&&(latest.observedAt+TRACKING_SCHEDULE.perShipmentGap>startedAt||trackingSummary(job).allBoxesDelivered))continue;
     const result=await trackingService.checkScheduled(id,{requestId:randomUUID(),expectedObservationCount:history?.observations.length||0,sourceBinding:source.sourceBinding},{authorizeNow});
     if(result?.observation?.boxes.some(box=>box.reason==='rate_limited'))nextStart=Math.max(nextStart,startedAt+hour);
     return;
    }
   }catch{
    // Original results and the cooldown remain authoritative after a failed or
    // interrupted read. An automatic check never retries within this tick.
   }
  })().finally(()=>{running=null;});
  return running;
 }
 return {
  tick,
  start(){if(!timer&&!closed){timer=setInterval(()=>tick().catch(()=>{}),TRACKING_SCHEDULE.tickMs);timer.unref?.();}},
  async pause(){generation++;clearInterval(timer);timer=null;await running;},
  async close(){closed=true;await this.pause();}
 };
}
