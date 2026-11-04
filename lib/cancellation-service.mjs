import {currentStation} from './station-context.mjs';
import {assertOriginalShippingCredentials} from './shipping-source-binding.mjs';
import {readEasyPostCancellation} from './easypost-cancellation.mjs';
import {cancellationSource,cancellationCheckInput,cancellationCheckReceipt,cancellationObservation,cancellationPublic,cancellationCheckReservation,cancellationRecordCandidate,cancellationFail} from './cancellation-checks.mjs';

const copy=value=>structuredClone(value);
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
function syncCheck(check){if(typeof check!=='function')cancellationFail('CANCELLATION_ACCESS_REQUIRED','Reopen this cancellation with your employee PIN and owner access.',401);const result=check();if(result?.then){Promise.resolve(result).catch(()=>{});cancellationFail('CANCELLATION_ACCESS_REQUIRED','The original operator check must finish before continuing.',401);}if(result!==true)cancellationFail('CANCELLATION_ACCESS_REQUIRED','Reopen the original cancellation review.',401);return true;}
function operator(value){if(!value||value.authenticated!==true||!UUID.test(value.staffId||'')||typeof value.name!=='string'||!value.name.trim()||typeof value.role!=='string')cancellationFail('CANCELLATION_EMPLOYEE_REQUIRED','Sign in with your own employee PIN before recording a cancellation check.',401);return {staffId:value.staffId,name:value.name,role:value.role};}
function originalCurrent(guard){try{if(typeof guard?.assertCurrent!=='function')cancellationFail('CANCELLATION_SOURCE_UNAVAILABLE','The original saved shipment cannot be checked. Keep it saved.');const result=guard.assertCurrent();if(result?.then){Promise.resolve(result).catch(()=>{});cancellationFail('CANCELLATION_SOURCE_UNAVAILABLE','The original saved shipment check must finish before continuing.');}if(result!==true)cancellationFail('CANCELLATION_SOURCE_UNAVAILABLE','The original saved shipment changed. Show its latest status.');return true;}catch(error){if(error?.code==='DRAFT_SOURCE_CHANGED')cancellationFail('CANCELLATION_CHECK_CHANGED','The saved shipment changed during this cancellation check. Show its latest saved status.');throw error;}}

/** GET-only provider observations. These are not refund submissions, payments,
 * printing permissions or evidence that an invoice credit has settled. */
export function createCancellationService({getStore,credentialsNow,fetchImpl=fetch,now=Date.now}={}){
 const locks=new Set();
 const original=async(id,check)=>{syncCheck(check);const records=await getStore();syncCheck(check);if(typeof records.getDraftCompletionGuard!=='function')cancellationFail('CANCELLATION_SOURCE_UNAVAILABLE','The original protected shipment cannot be checked. Keep it saved.');const guard=await records.getDraftCompletionGuard(id);syncCheck(check);originalCurrent(guard);return {records,guard,job:guard.record};};
 async function receipt(id,requestId,{authorizeNow}={}){
  const {job,guard}=await original(id,authorizeNow),observation=cancellationCheckReceipt(job,requestId);syncCheck(authorizeNow);originalCurrent(guard);return {observation,summary:cancellationPublic(job)};
 }
 async function check(id,payload,{authorizeNow,actor}={}){
  syncCheck(authorizeNow);const who=operator(actor),physical=currentStation(),station={id:physical.stationId,name:physical.stationName};
  if(locks.has(id))cancellationFail('CANCELLATION_CHECK_BUSY','This shipment is finishing a cancellation check. Open its saved status.');locks.add(id);
  try{
   const {records,guard,job}=await original(id,authorizeNow),input=cancellationCheckInput(job,payload),prior=job.cancellationChecks?.find(row=>row.requestId===input.requestId);
   // Exact accepted receipt recovery precedes today's account/setup lookup.
   if(prior){if(prior.inputFingerprint!==input.inputFingerprint)cancellationFail('CANCELLATION_CHECK_REQUEST_CONFLICT','This original request was saved with different details. Open its saved observation.');syncCheck(authorizeNow);originalCurrent(guard);return {observation:copy(prior),summary:cancellationPublic(job),job};}
   if(!['void_requested','voided'].includes(job.status))cancellationFail('CANCELLATION_SUBMISSION_REQUIRED','Open an existing cancellation request. This button never submits a new cancellation.');
   if(input.expectedCheckCount!==(job.cancellationChecks?.length||0))cancellationFail('CANCELLATION_CHECK_CHANGED','A newer cancellation check is saved. Show the latest status before checking again.');
   const reservation=cancellationCheckReservation(job,input,{actor:who,station,at:now()});
   if(typeof guard.assertUpdateCapacity!=='function')cancellationFail('CANCELLATION_SOURCE_UNAVAILABLE','The original secure record capacity cannot be checked. Keep its labels saved; no carrier lookup was started.');
   const maximum=cancellationRecordCandidate(job,reservation.observation,{at:8640000000000000,maximum:true});
   try{syncCheck(authorizeNow);originalCurrent(guard);const result=guard.assertUpdateCapacity(maximum,{reservedBytes:reservation.reservedBytes});if(result?.then){Promise.resolve(result).catch(()=>{});cancellationFail('CANCELLATION_SOURCE_UNAVAILABLE','The original record capacity check must finish before contacting the carrier.');}if(result!==true)cancellationFail('CANCELLATION_SOURCE_UNAVAILABLE','The original record capacity could not be confirmed. No carrier lookup was started.');syncCheck(authorizeNow);originalCurrent(guard);}catch(error){if(error?.code==='DRAFT_SOURCE_CHANGED')cancellationFail('CANCELLATION_CHECK_CHANGED','The saved shipment changed during capacity review. Show its latest saved status.');if(error?.code==='SHIPMENT_RECORD_TOO_LARGE')cancellationFail('CANCELLATION_CHECK_CAPACITY','There is not enough secure space in this original shipment for a complete cancellation check. Keep all original labels and documents; no carrier lookup was started.',507);throw error;}
   const credentials=copy(credentialsNow(job)),source=cancellationSource(job);
   const assertAccess=()=>{syncCheck(authorizeNow);assertOriginalShippingCredentials(job,credentialsNow(job));return true;};
   const assertCurrent=()=>{assertAccess();originalCurrent(guard);if(cancellationSource(job).sourceBinding!==source.sourceBinding)cancellationFail('CANCELLATION_CHECK_SOURCE_CHANGED','Open the original saved cancellation again.');assertOriginalShippingCredentials(job,credentialsNow(job));return true;};
   assertCurrent();assertOriginalShippingCredentials(job,credentials);
   const result=await readEasyPostCancellation(job,credentials,{fetchImpl,assertCurrent,assertAccess});assertCurrent();
   const observation=cancellationObservation(job,input,{actor:who,station,at:now(),boxes:result.boxes}),candidate=cancellationRecordCandidate(job,observation,{at:now()});
   const saved=await records.update(id,next=>{
    assertCurrent();if(cancellationSource(next).sourceBinding!==source.sourceBinding||(next.cancellationChecks?.length||0)!==input.expectedCheckCount)cancellationFail('CANCELLATION_CHECK_CHANGED','This original shipment changed. Show its saved status.');
    return candidate;
   },{authorizeNow:assertCurrent});
   // The native commit is authoritative. Do not undo it or gate index repair
   // when authority ends after publication; the caller masks only the reply.
   return {observation:cancellationCheckReceipt(saved,input.requestId),summary:cancellationPublic(saved),job:saved};
  }finally{locks.delete(id);}
 }
 return {check,receipt};
}
