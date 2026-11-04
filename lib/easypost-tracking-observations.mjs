import {assertOriginalShippingCredentials} from './shipping-source-binding.mjs';
import {assertEasyPostCancellationObject} from './easypost.mjs';
import {TRACKING_LIMITS,TRACKING_STATUSES,TRACKING_DETAILS,trackingSource,trackingBindings,trackingRemoteId,trackingPlain,trackingHash,trackingFail} from './tracking-observations.mjs';

class LookupError extends Error{constructor(reason){super('The exact original tracking status could not be checked.');this.reason=reason;}}
const unavailable=reason=>{throw new LookupError(reason);};
const time=value=>{if(typeof value!=='string'||value.length>50||!Number.isFinite(Date.parse(value)))return null;return new Date(value).toISOString();};
function consume(value){try{Promise.resolve(value).catch(()=>{});}catch{/* Cancellation cleanup must not publish a late private body. */}}
function cleanup(work){try{consume(work());}catch{/* A failed cleanup never replaces the original read result. */}}
function bounded(value,maximum){return Number.isSafeInteger(value)&&value>0?Math.min(value,maximum):maximum;}
function abortReason(signal){return signal.reason==='operation_timeout'?'operation_timeout':'timeout';}
async function withAbort(work,signal){
 if(signal.aborted)unavailable(abortReason(signal));
 return new Promise((resolve,reject)=>{let settled=false;const stop=()=>{if(settled)return;settled=true;signal.removeEventListener('abort',stop);reject(new LookupError(abortReason(signal)));};signal.addEventListener('abort',stop,{once:true});
  Promise.resolve().then(work).then(value=>{if(settled){cleanup(()=>value?.body?.cancel?.());return;}settled=true;signal.removeEventListener('abort',stop);resolve(value);},error=>{if(settled)return;settled=true;signal.removeEventListener('abort',stop);reject(error);});
 });
}


const CARRIER_NAMES={ups:'UPS',fedex:'FedEx',usps:'USPS',dhl:'DHLExpress'};
function providerText(value,max,field){
 if(typeof value!=='string'||!value.isWellFormed())unavailable('unsupported_field');const original=value.trim().normalize('NFC');try{trackingPlain(original,TRACKING_LIMITS.responseBytes);}catch{unavailable('unsupported_field');}const originalBytes=Buffer.byteLength(original,'utf8');if(originalBytes<=max)return {value:original,limited:null};let result='',used=0;for(const char of original){const bytes=Buffer.byteLength(char,'utf8');if(used+bytes>max-3)break;result+=char;used+=bytes;}return {value:result+'…',limited:{field,originalBytes}};
}
function providerTime(value){if(value==null||value==='')return {raw:null,at:null,limited:null};const text=providerText(value,50,'raw_time'),raw=text.value;let at=null;if(!text.limited&&/(?:Z|[+-]\d\d:\d\d)$/i.test(raw)&&Number.isFinite(Date.parse(raw))){const candidate=new Date(raw).toISOString();if(candidate.length===24&&Date.parse(candidate)>=0)at=candidate;}return {raw,at,limited:text.limited||(!at?{field:'raw_time',originalBytes:Buffer.byteLength(raw,'utf8')}:null)};}
function detail(value){if(value==null||value==='')return {value:null,text:null,limited:null};const text=providerText(value,80,'status_detail');return TRACKING_DETAILS.includes(text.value)&&text.value!=='unrecognized'?{value:text.value,text:null,limited:text.limited}:{value:'unrecognized',text:text.value,limited:text.limited};}
function limitations(rows){const result=new Map();for(const row of rows.filter(Boolean))result.set(row.field,{field:row.field,originalBytes:Math.max(row.originalBytes,result.get(row.field)?.originalBytes||0)});return [...result.values()].sort((a,b)=>a.field.localeCompare(b.field));}
export function normalizeTrackingReport(source,box,trackerId,remote,{check=()=>{}}={}){
 if(!remote||typeof remote!=='object'||Array.isArray(remote)||remote.object!=='Tracker'||remote.id!==trackerId||remote.mode!==(source.environment==='sandbox'?'test':'production')||remote.carrier!==CARRIER_NAMES[source.carrier]||remote.tracking_code!==box.trackingNumber||remote.shipment_id!=null&&remote.shipment_id!==box.shipmentId)unavailable('source_mismatch');
 if(!TRACKING_STATUSES.includes(remote.status))unavailable('unsupported_status');if(remote.tracking_details!==undefined&&!Array.isArray(remote.tracking_details))unavailable('unreadable_response');const supplied=remote.tracking_details||[];if(supplied.length>TRACKING_LIMITS.suppliedScans)unavailable('response_too_large');const topDetail=detail(remote.status_detail),updated=providerTime(remote.updated_at),estimate=providerTime(remote.est_delivery_date),distinct=new Map();let unsupported=0;
 for(const [providerIndex,event]of supplied.entries()){if(providerIndex%32===0)check();try{if(!event||typeof event!=='object'||Array.isArray(event)||!TRACKING_STATUSES.includes(event.status))unavailable('unsupported_field');const message=providerText(event.message,240,'message');if(!message.value)unavailable('unsupported_field');const d=detail(event.status_detail),time=providerTime(event.datetime),location=providerText([event.tracking_location?.city,event.tracking_location?.state,event.tracking_location?.country].filter(value=>typeof value==='string'&&value).join(', '),120,'location'),limitedFields=limitations([message.limited,location.limited,time.limited,d.limited,...(d.value==='unrecognized'&&!d.limited?[{field:'status_detail',originalBytes:Buffer.byteLength(d.text,'utf8')}]:[])]),facts={rawTime:time.raw,at:time.at,status:event.status,statusDetail:d.value,message:message.value,location:location.value,limitedFields},fingerprint=trackingHash({trackerId,...facts});distinct.set(fingerprint,{fingerprint,providerIndex,...facts});}catch(error){if(!(error instanceof LookupError))throw error;unsupported++;}}
 const scans=[...distinct.values()].sort((a,b)=>a.providerIndex-b.providerIndex).slice(-TRACKING_LIMITS.scans),limitedFields=limitations([topDetail.limited,updated.limited,estimate.limited]);check();return {...box,kind:'carrier_report',trackerId,status:remote.status,statusDetail:topDetail.value,detailText:topDetail.text,reason:null,providerUpdatedAt:updated.at,estimatedDelivery:estimate.at,scans,coverage:{supplied:supplied.length,distinctSupported:distinct.size,retained:scans.length,omitted:supplied.length-scans.length,limited:unsupported>0||supplied.length>scans.length||scans.some(scan=>scan.limitedFields.length>0)},limitedFields};
}

/** GET only. No refund submission, account-wide discovery, label download,
 * provider-body persistence or financial/printing action exists in this path. */
export async function readEasyPostTrackingObservation(job,credentials,{fetchImpl=fetch,assertCurrent,assertAccess,requestMs,operationMs}={}){
 if(typeof assertCurrent!=='function'||assertAccess!==undefined&&typeof assertAccess!=='function')trackingFail('TRACKING_READ_ACCESS_REQUIRED','Reopen this original tracking with employee access.',401);
 const original=structuredClone(job),source=trackingSource(original),c=structuredClone(credentials),budget={used:0,exceeded:false,requests:0,stopReason:null},overall=new AbortController();let accessFailure;
 const check=(full=false)=>{if(accessFailure)throw accessFailure;try{const valid=(full||!assertAccess?assertCurrent:assertAccess)();if(valid?.then){consume(valid);trackingFail('TRACKING_READ_ACCESS_REQUIRED','The original employee/source check must finish before reading tracking status.',401);}if(valid!==true)trackingFail('TRACKING_READ_ACCESS_REQUIRED','Original employee access ended. Check the saved result before continuing.',401);assertOriginalShippingCredentials(original,c);return true;}catch(error){accessFailure=error;throw error;}};
 check(true);const operationBudget=bounded(operationMs,TRACKING_LIMITS.operationMs),operationDeadline=performance.now()+operationBudget,timer=setTimeout(()=>overall.abort('operation_timeout'),operationBudget);
 async function get(route){
  check(true);if(budget.exceeded)unavailable('response_too_large');if(budget.stopReason)unavailable(budget.stopReason);if(budget.requests>=TRACKING_LIMITS.requests)unavailable('response_too_large');
  if(!/^\/(?:orders\/order_|shipments\/shp_|trackers\/trk_)[A-Za-z0-9]{8,64}$/.test(route))unavailable('source_mismatch');
  const controller=new AbortController(),requestBudget=bounded(requestMs,TRACKING_LIMITS.requestMs),requestDeadline=performance.now()+requestBudget,timeout=setTimeout(()=>controller.abort('timeout'),requestBudget),signal=AbortSignal.any([overall.signal,controller.signal]),deadline=()=>{if(performance.now()>=operationDeadline)overall.abort('operation_timeout');if(performance.now()>=requestDeadline)controller.abort('timeout');if(signal.aborted)unavailable(abortReason(signal));};let reader,response,complete=false;
  try{
   deadline();budget.requests++;response=await withAbort(()=>fetchImpl('https://api.easypost.com/v2'+route,{method:'GET',headers:{Authorization:'Basic '+Buffer.from(c.apiKey+':').toString('base64'),Accept:'application/json'},redirect:'error',cache:'no-store',signal}),signal);check(true);deadline();
   if(response.status===429)budget.stopReason='rate_limited';if(!response.ok){cleanup(()=>response.body?.cancel?.());unavailable(response.status===404?'not_found':response.status===429?'rate_limited':response.status>=500?'provider_unavailable':'source_unavailable');}
   const length=response.headers?.get?.('content-length'),media=response.headers?.get?.('content-type')||'';
   if(length!==null&&length!==undefined&&/^\d+$/.test(length)&&Number(length)>TRACKING_LIMITS.responseBytes){budget.exceeded=true;cleanup(()=>response.body?.cancel?.());unavailable('response_too_large');}
   if(!/^application\/(?:json|[a-z0-9.+-]+\+json)(?:;|$)/i.test(media)||!response.body?.getReader){cleanup(()=>response.body?.cancel?.());unavailable('unreadable_response');}
   reader=response.body.getReader();const chunks=[];let size=0,parts=0;
   for(;;){check();deadline();const item=await withAbort(()=>reader.read(),signal);check();deadline();if(item.done){complete=true;break;}if(++parts>4096)unavailable('unreadable_response');const amount=item.value?.byteLength;if(!Number.isSafeInteger(amount)||amount<0)unavailable('unreadable_response');if(size+amount>TRACKING_LIMITS.responseBytes||budget.used+amount>TRACKING_LIMITS.totalResponseBytes){budget.exceeded=true;unavailable('response_too_large');}size+=amount;budget.used+=amount;chunks.push(Buffer.from(item.value));}
   check(true);deadline();try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}catch{unavailable('unreadable_response');}
  }catch(error){check();if(error instanceof LookupError)throw error;if(signal.aborted)unavailable(abortReason(signal));unavailable('provider_unavailable');}
  finally{clearTimeout(timeout);if(reader){if(!complete)cleanup(()=>reader.cancel());try{reader.releaseLock();}catch{}}else if(response)cleanup(()=>response.body?.cancel?.());controller.abort('finished');}
 }
 const bindings=trackingBindings(original),unknown=(box,reason)=>({...box,kind:'lookup_failure',trackerId:bindings.get(box.sequenceNumber)||null,status:null,statusDetail:null,detailText:null,reason,providerUpdatedAt:null,estimatedDelivery:null,scans:[],coverage:{supplied:0,distinctSupported:0,retained:0,omitted:0,limited:false},limitedFields:[]});
 const operationCheck=()=>{check();if(performance.now()>=operationDeadline)overall.abort('operation_timeout');if(overall.signal.aborted)unavailable(abortReason(overall.signal));};
 try{
  let parent;try{parent=await get('/'+(source.remoteKind==='order'?'orders/':'shipments/')+source.remoteId);check(true);try{assertEasyPostCancellationObject(original,c,parent);}catch{unavailable('source_mismatch');}}
  catch(error){check();if(!(error instanceof LookupError))throw error;return {sourceBinding:source.sourceBinding,boxes:source.boxes.map(box=>unknown(box,error.reason))};}
  const children=source.remoteKind==='order'?parent.shipments:[parent],boxes=new Array(source.boxes.length),trackerCounts=new Map();for(const child of children){const id=child?.tracker?.id;if(trackingRemoteId(id,'trk'))trackerCounts.set(id,(trackerCounts.get(id)||0)+1);}let next=0;
  async function worker(){for(;;){const index=next++;if(index>=source.boxes.length)return;const box=source.boxes[index];check();try{const child=children.find(row=>row.id===box.shipmentId),trackerId=child?.tracker?.id;if(!trackingRemoteId(trackerId,'trk'))unavailable('tracker_missing');if(trackerCounts.get(trackerId)!==1)unavailable('source_mismatch');if(bindings.has(box.sequenceNumber)&&bindings.get(box.sequenceNumber)!==trackerId)unavailable('tracker_id_changed');const remote=await get('/trackers/'+trackerId);check(true);boxes[index]=normalizeTrackingReport(source,box,trackerId,remote,{check:operationCheck});}catch(error){check();if(!(error instanceof LookupError))throw error;boxes[index]=unknown(box,error.reason);}}}
  const workers=Array.from({length:Math.min(TRACKING_LIMITS.concurrency,source.boxes.length)},worker);try{await Promise.all(workers);}catch(error){overall.abort('finished');await Promise.allSettled(workers);throw error;}check(true);return {sourceBinding:source.sourceBinding,boxes};
 }finally{clearTimeout(timer);overall.abort('finished');}
}
