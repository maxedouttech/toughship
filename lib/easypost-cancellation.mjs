import {assertOriginalShippingCredentials} from './shipping-source-binding.mjs';
import {assertEasyPostCancellationObject} from './easypost.mjs';
import {CANCELLATION_CHECK_LIMITS,cancellationSource,cancellationAggregate,cancellationFail} from './cancellation-checks.mjs';

class LookupError extends Error{constructor(reason){super('The exact original cancellation status could not be checked.');this.reason=reason;}}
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

/** GET only. No refund submission, account-wide discovery, label download,
 * provider-body persistence or financial/printing action exists in this path. */
export async function readEasyPostCancellation(job,credentials,{fetchImpl=fetch,assertCurrent,assertAccess,requestMs,operationMs}={}){
 if(typeof assertCurrent!=='function'||assertAccess!==undefined&&typeof assertAccess!=='function')cancellationFail('CANCELLATION_CHECK_ACCESS_REQUIRED','Reopen this original cancellation with owner access.',401);
 const original=structuredClone(job),source=cancellationSource(original),c=structuredClone(credentials),budget={used:0,exceeded:false},overall=new AbortController();let accessFailure;
 const check=(full=false)=>{if(accessFailure)throw accessFailure;try{const valid=(full||!assertAccess?assertCurrent:assertAccess)();if(valid?.then){consume(valid);cancellationFail('CANCELLATION_CHECK_ACCESS_REQUIRED','The original owner/source check must finish before reading cancellation status.',401);}if(valid!==true)cancellationFail('CANCELLATION_CHECK_ACCESS_REQUIRED','Original owner access ended. Check the saved result before continuing.',401);assertOriginalShippingCredentials(original,c);return true;}catch(error){accessFailure=error;throw error;}};
 check(true);const operationBudget=bounded(operationMs,CANCELLATION_CHECK_LIMITS.operationMs),operationDeadline=performance.now()+operationBudget,timer=setTimeout(()=>overall.abort('operation_timeout'),operationBudget);
 async function get(route){
  check(true);if(budget.exceeded)unavailable('response_too_large');
  if(!/^\/(?:orders\/order_|shipments\/shp_)[A-Za-z0-9]{8,64}$/.test(route))unavailable('source_mismatch');
  const controller=new AbortController(),requestBudget=bounded(requestMs,CANCELLATION_CHECK_LIMITS.requestMs),requestDeadline=performance.now()+requestBudget,timeout=setTimeout(()=>controller.abort('timeout'),requestBudget),signal=AbortSignal.any([overall.signal,controller.signal]),deadline=()=>{if(performance.now()>=operationDeadline)overall.abort('operation_timeout');if(performance.now()>=requestDeadline)controller.abort('timeout');if(signal.aborted)unavailable(abortReason(signal));};let reader,response,complete=false;
  try{
   deadline();response=await withAbort(()=>fetchImpl('https://api.easypost.com/v2'+route,{method:'GET',headers:{Authorization:'Basic '+Buffer.from(c.apiKey+':').toString('base64'),Accept:'application/json'},redirect:'error',cache:'no-store',signal}),signal);check(true);deadline();
   if(!response.ok){cleanup(()=>response.body?.cancel?.());unavailable(response.status===404?'not_found':response.status===429?'rate_limited':response.status>=500?'provider_unavailable':'source_unavailable');}
   const length=response.headers?.get?.('content-length'),media=response.headers?.get?.('content-type')||'';
   if(length!==null&&length!==undefined&&/^\d+$/.test(length)&&Number(length)>CANCELLATION_CHECK_LIMITS.responseBytes){budget.exceeded=true;cleanup(()=>response.body?.cancel?.());unavailable('response_too_large');}
   if(!/^application\/(?:json|[a-z0-9.+-]+\+json)(?:;|$)/i.test(media)||!response.body?.getReader){cleanup(()=>response.body?.cancel?.());unavailable('unreadable_response');}
   reader=response.body.getReader();const chunks=[];let size=0,parts=0;
   for(;;){check();deadline();const item=await withAbort(()=>reader.read(),signal);check();deadline();if(item.done){complete=true;break;}if(++parts>4096)unavailable('unreadable_response');const amount=item.value?.byteLength;if(!Number.isSafeInteger(amount)||amount<0)unavailable('unreadable_response');if(size+amount>CANCELLATION_CHECK_LIMITS.responseBytes||budget.used+amount>CANCELLATION_CHECK_LIMITS.totalResponseBytes){budget.exceeded=true;unavailable('response_too_large');}size+=amount;budget.used+=amount;chunks.push(Buffer.from(item.value));}
   check(true);deadline();try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}catch{unavailable('unreadable_response');}
  }catch(error){check();if(error instanceof LookupError)throw error;if(signal.aborted)unavailable(abortReason(signal));unavailable('provider_unavailable');}
  finally{clearTimeout(timeout);if(reader){if(!complete)cleanup(()=>reader.cancel());try{reader.releaseLock();}catch{}}else if(response)cleanup(()=>response.body?.cancel?.());controller.abort('finished');}
 }
 const unknown=(box,reason)=>({...box,status:'unknown',reason,providerUpdatedAt:null});
 const matched=(box,remote)=>{try{assertEasyPostCancellationObject(original,c,remote,{sequenceNumber:box.sequenceNumber});}catch{unavailable('source_mismatch');}const status=['submitted','refunded','rejected','not_applicable'].includes(remote.refund_status)?remote.refund_status:'unknown';return {...box,status,reason:status==='unknown'?'not_supplied':null,providerUpdatedAt:time(remote.updated_at)};};
 try{
  // Establish exact original order membership before any child GET. Child
  // statuses in this parent response are never treated as fresh child proof.
  if(source.remoteKind==='order'){
   let parent;try{parent=await get('/orders/'+source.remoteId);check();try{assertEasyPostCancellationObject(original,c,parent);}catch{unavailable('source_mismatch');}}
   catch(error){check();const boxes=source.boxes.map(box=>unknown(box,error instanceof LookupError?error.reason:'source_unavailable'));return {provider:'easypost',environment:source.environment,sourceBinding:source.sourceBinding,boxes,aggregate:cancellationAggregate(boxes)};}
  }
  const boxes=new Array(source.boxes.length);let next=0;
  async function worker(){for(;;){const index=next++;if(index>=source.boxes.length)return;const box=source.boxes[index];check();try{boxes[index]=matched(box,await get('/shipments/'+box.shipmentId));}catch(error){check();boxes[index]=unknown(box,error instanceof LookupError?error.reason:'source_unavailable');}}}
  const workers=Array.from({length:Math.min(CANCELLATION_CHECK_LIMITS.concurrency,source.boxes.length)},worker);try{await Promise.all(workers);}catch(error){overall.abort('finished');await Promise.allSettled(workers);throw error;}check(true);return {provider:'easypost',environment:source.environment,sourceBinding:source.sourceBinding,boxes,aggregate:cancellationAggregate(boxes)};
 }finally{clearTimeout(timer);overall.abort('finished');}
}
