import {validateCancellationOwnerReviewUnion} from './cancellation-owner-review.mjs';

// UNUSED pure admission helper. No store, route, provider or printer imports it.
// These are existing same-job request families, not a global UUID namespace.
export const SHIPMENT_ACTION_KINDS=Object.freeze([
 'cancellation_owner_review','cancellation_check','tracking_observation',
 'tracking_action','tracked_print','postage_reprint'
]);
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const SHA=/^[a-f0-9]{64}$/;
const LIMITS=Object.freeze({cancellation_owner_review:32,cancellation_check:32,
 tracking_observation:32,tracking_action:32,tracked_print:100,postage_reprint:100});
const copy=value=>structuredClone(value);
export class ShipmentActionReservationError extends Error{
 constructor(code,message,status=409){super(message);this.name='ShipmentActionReservationError';this.code=code;this.status=status;}
}
const fail=(code,message,status)=>{throw new ShipmentActionReservationError(code,message,status);};
const invalid=()=>fail('SHIPMENT_ACTION_REQUEST_INVALID','Use the exact saved shipment action and its original request fingerprint.',400);
const sourceInvalid=()=>fail('SHIPMENT_ACTION_SOURCE_INVALID','The saved action references are incomplete. Keep the original shipment for owner review.');
function uuid(value){if(typeof value!=='string'||!UUID.test(value))invalid();return value.toLowerCase();}
function exactInput(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value)))invalid();
 const descriptors=Object.getOwnPropertyDescriptors(value),keys=Reflect.ownKeys(descriptors);
 if(keys.length!==3||keys.some(key=>!['kind','requestId','inputFingerprint'].includes(key)||!Object.hasOwn(descriptors[key],'value')))invalid();
 if(!SHIPMENT_ACTION_KINDS.includes(value.kind)||typeof value.inputFingerprint!=='string'||!SHA.test(value.inputFingerprint))invalid();
 return {kind:value.kind,requestId:uuid(value.requestId),inputFingerprint:value.inputFingerprint};
}
function rows(job,kind){
 let value;
 if(kind==='cancellation_owner_review')value=job.originalAccountReviews?.filter(row=>row.version===2);
 else if(kind==='cancellation_check')value=job.cancellationChecks;
 else if(kind==='tracking_observation')value=job.trackingHistory?.observations;
 else if(kind==='tracking_action')value=job.trackingHistory?.actions;
 else value=job[kind==='tracked_print'?'printRequests':'postagePrintRequests'];
 if(value===undefined)return [];
 if(!Array.isArray(value)||value.length>LIMITS[kind])sourceInvalid();
 return value;
}
function savedIdentity(row,kind){
 if(!row||typeof row!=='object'||Array.isArray(row)||typeof row.requestId!=='string'||!UUID.test(row.requestId))sourceInvalid();
 const fingerprint=row[kind==='tracked_print'||kind==='postage_reprint'?'fingerprint':'inputFingerprint'];
 if(typeof fingerprint!=='string'||!SHA.test(fingerprint))sourceInvalid();
 return {requestId:row.requestId.toLowerCase(),fingerprint};
}
function acceptedResult(row,input){
 let serialized;try{serialized=JSON.stringify(row);}catch{sourceInvalid();}
 // Existing original histories are bounded at 128 KiB; clone only one receipt,
 // never the whole shipment/labels or an unbounded cross-job action history.
 if(typeof serialized!=='string'||Buffer.byteLength(serialized,'utf8')>128*1024)sourceInvalid();
 return {kind:input.kind,requestId:input.requestId,accepted:true,receipt:copy(row)};
}

/** The fingerprint must be computed by the trusted existing per-kind recipe;
 * this function neither accepts a client claim as authority nor creates IDs.
 * An exact accepted same-kind result wins before prospective cross-kind checks.
 * Missing result is only this bounded original's state, never absence/retry proof.
 */
export function shipmentActionRequestState(job,value){
 const input=exactInput(value);validateCancellationOwnerReviewUnion(job);
 const same=rows(job,input.kind),matches=[];
 for(const row of same){const identity=savedIdentity(row,input.kind);if(identity.requestId===input.requestId)matches.push({row,...identity});}
 if(matches.length>1)sourceInvalid();
 if(matches.length){
  if(matches[0].fingerprint!==input.inputFingerprint)fail('SHIPMENT_ACTION_REQUEST_CONFLICT','This original request already records different details. Open its saved result.');
  return acceptedResult(matches[0].row,input);
 }
 // Prospective-only reservation. Accepted unrelated legacy cross-kind rows are
 // not rewritten, deduplicated, or made invalid just by this lookup.
 for(const kind of SHIPMENT_ACTION_KINDS)for(const row of rows(job,kind)){
  const identity=savedIdentity(row,kind);
  if(identity.requestId===input.requestId)fail('SHIPMENT_ACTION_REQUEST_RESERVED','Use a new request reference; this one belongs to another saved action on this shipment.');
 }
 const voidId=job.voidReview?.requestId;
 if(voidId!==undefined){if(typeof voidId!=='string'||!UUID.test(voidId))sourceInvalid();if(voidId.toLowerCase()===input.requestId)fail('SHIPMENT_ACTION_REQUEST_RESERVED','This reference belongs to the original cancellation submission. Keep that original result.');}
 return {kind:input.kind,requestId:input.requestId,accepted:false,receipt:null};
}

/** Separate conservative NEW-owner exclusion. Print attempts are entity IDs,
 * not a universal action-request namespace or a native queue absence proof.
 * A caller must first recover an accepted same-kind owner receipt, if present.
 */
export function assertOwnerReviewPrintAttemptSeparation(job,requestId){
 const id=uuid(requestId);validateCancellationOwnerReviewUnion(job);
 const attempts=rows(job,'tracked_print').map(row=>row.attemptId);
 if(job.printProgress?.attemptId!==undefined)attempts.push(job.printProgress.attemptId);
 for(const value of attempts){
  if(value===undefined)continue;
  if(typeof value!=='string'||!UUID.test(value))sourceInvalid();
  if(value.toLowerCase()===id)fail('SHIPMENT_OWNER_REVIEW_PRINT_ENTITY_COLLISION','Use a new owner-review reference distinct from the saved print attempt. No print result was changed.');
 }
 return true;
}
