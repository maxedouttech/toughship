import {createHash} from 'node:crypto';
import {shipmentPackageCount} from './shipment-summary.mjs';

export const CANCELLATION_CHECK_LIMITS=Object.freeze({observations:32,bytes:128*1024,observationBytes:16*1024,boxes:20,responseBytes:2*1024*1024,totalResponseBytes:8*1024*1024,requestMs:10000,operationMs:30000,concurrency:2});
export const CANCELLATION_STATUSES=Object.freeze(['submitted','refunded','rejected','not_applicable','unknown']);
export const CANCELLATION_UNKNOWN_REASONS=Object.freeze(['not_supplied','source_unavailable','source_mismatch','not_found','timeout','response_too_large','unreadable_response','provider_unavailable','rate_limited','operation_timeout']);
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/,SHA=/^[a-f0-9]{64}$/;
const remoteId=(value,prefix)=>typeof value==='string'&&new RegExp('^'+prefix+'_[A-Za-z0-9]{8,64}$').test(value);
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const bytes=value=>Buffer.byteLength(JSON.stringify(value),'utf8');
const copy=value=>structuredClone(value);
export class CancellationCheckError extends Error{constructor(code,message,status=409){super(message);this.name='CancellationCheckError';this.code=code;this.status=status;}}
export function cancellationFail(code,message,status){throw new CancellationCheckError(code,message,status);}
function keys(value,allowed){if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(',')!==[...allowed].sort().join(','))cancellationFail('CANCELLATION_CHECK_INVALID','Open the original saved cancellation again.',400);}
function text(value,max,{required=false}={}){if(typeof value!=='string'||value.length>max||/[\u0000-\u001f\u007f-\u009f<>]/u.test(value)||required&&!value.trim())cancellationFail('CANCELLATION_CHECK_INVALID','Keep the original cancellation references as plain text.',400);return value;}
function integer(value){if(!Number.isSafeInteger(value)||value<0)cancellationFail('CANCELLATION_CHECK_INVALID','The original cancellation check is invalid.',400);return value;}
function uuid(value){if(typeof value!=='string'||!UUID.test(value))cancellationFail('CANCELLATION_CHECK_INVALID','Use the original saved cancellation reference.',400);return value;}
const unsupported=()=>cancellationFail('CANCELLATION_CHECK_MANUAL_REQUIRED','This saved cancellation needs a check in the exact original carrier account. No new cancellation or refund request was sent.');

/** The recipe contains only already saved original IDs. It never adopts IDs,
 * tracking or account references from a new provider response. */
export function cancellationSource(job){
 const meta=job?.shipment?.carrierOptions,credentialFingerprint=job?.carrierAccountFingerprint||job?.carrierCredentialFingerprint;
 if(meta?.provider!=='easypost'||job.source==='website'||job.kind==='untracked_postage'||!SHA.test(credentialFingerprint||'')||!['production','sandbox'].includes(meta.environment)||!['fedex','ups','usps','dhl'].includes(job.carrier)||!['shipment','order'].includes(meta.kind)||!remoteId(meta.remoteId,meta.kind==='order'?'order':'shp')||!remoteId(meta.carrierAccountId,'ca')||!UUID.test(job.voidReview?.requestId||''))unsupported();
 const count=shipmentPackageCount(job);
 if(!Array.isArray(meta.children)||meta.children.length!==count||meta.kind==='shipment'&&count!==1||!Array.isArray(job.packages)||job.packages.length!==count||job.packages.some(row=>!row||typeof row!=='object'||Array.isArray(row)))unsupported();
 const seen=new Set(),tracking=new Set(),boxes=meta.children.map((child,index)=>{
  if(!child||typeof child!=='object'||Array.isArray(child))unsupported();const sequenceNumber=index+1,saved=job.packages.find(row=>row.sequenceNumber===sequenceNumber);
  if(child.sequenceNumber!==sequenceNumber||!remoteId(child.id,'shp')||seen.has(child.id)||meta.kind==='shipment'&&child.id!==meta.remoteId||typeof saved?.trackingNumber!=='string'||!saved.trackingNumber.trim()||saved.trackingNumber.length>100||tracking.has(saved.trackingNumber))unsupported();
  text(saved.trackingNumber,100,{required:true});seen.add(child.id);tracking.add(saved.trackingNumber);
  return {sequenceNumber,shipmentId:child.id,trackingNumber:saved.trackingNumber};
 });
 if(job.easypostShipmentIds!==undefined&&JSON.stringify(job.easypostShipmentIds)!==JSON.stringify(boxes.map(box=>box.shipmentId)))unsupported();
 const source={version:1,shipmentId:uuid(job.id),originalShipmentFingerprint:hash(job.shipment),voidRequestFingerprint:hash(job.voidReview),provider:'easypost',carrier:job.carrier,environment:meta.environment,accountReference:meta.carrierAccountId,credentialFingerprint,remoteKind:meta.kind,remoteId:meta.remoteId,voidRequestId:job.voidReview.requestId,boxes};
 return {...source,sourceBinding:hash(source)};
}
export function cancellationCheckInput(job,payload){
 keys(payload,['requestId','expectedCheckCount','sourceBinding','confirmed']);uuid(payload.requestId);integer(payload.expectedCheckCount);if(payload.expectedCheckCount>CANCELLATION_CHECK_LIMITS.observations||!SHA.test(payload.sourceBinding||'')||payload.confirmed!==true)cancellationFail('CANCELLATION_CHECK_REVIEW_REQUIRED','Choose Check cancellation status on this original shipment.',400);
 const source=cancellationSource(job);if(payload.sourceBinding!==source.sourceBinding)cancellationFail('CANCELLATION_CHECK_SOURCE_CHANGED','The original cancellation details changed. Open the saved shipment again.');
 const input={requestId:payload.requestId,expectedCheckCount:payload.expectedCheckCount,sourceBinding:payload.sourceBinding,confirmed:true};
 return {...input,inputFingerprint:hash(input)};
}
export function cancellationAggregate(boxes){const states=new Set(boxes.map(box=>box.status));return states.size===1?[...states][0]:'partial';}
function validateBox(row,source){
 keys(row,['sequenceNumber','shipmentId','trackingNumber','status','reason','providerUpdatedAt']);const original=source.boxes.find(box=>box.sequenceNumber===row.sequenceNumber);
 if(!original||row.shipmentId!==original.shipmentId||row.trackingNumber!==original.trackingNumber||!CANCELLATION_STATUSES.includes(row.status)||(row.status==='unknown'?!CANCELLATION_UNKNOWN_REASONS.includes(row.reason):row.reason!==null))cancellationFail('CANCELLATION_CHECK_INVALID','Keep each original box with its own observed cancellation status.',400);
 if(row.providerUpdatedAt!==null&&(typeof row.providerUpdatedAt!=='string'||row.providerUpdatedAt.length!==24||!Number.isFinite(Date.parse(row.providerUpdatedAt))||new Date(row.providerUpdatedAt).toISOString()!==row.providerUpdatedAt))cancellationFail('CANCELLATION_CHECK_INVALID','The provider observation time is invalid.',400);
}
export function validateCancellationObservation(value,source,index){
 keys(value,['version','requestId','expectedCheckCount','inputFingerprint','source','actor','station','at','boxes','aggregate']);if(value.version!==1||value.expectedCheckCount!==index||JSON.stringify(value.source)!==JSON.stringify(source)||bytes(value)>CANCELLATION_CHECK_LIMITS.observationBytes)cancellationFail('CANCELLATION_CHECK_INVALID','The original cancellation observation does not match its saved source.',400);
 uuid(value.requestId);integer(value.at);if(!Number.isFinite(new Date(value.at).getTime()))cancellationFail('CANCELLATION_CHECK_INVALID','The cancellation observation time is invalid.',400);keys(value.actor,['staffId','name','role']);uuid(value.actor.staffId);text(value.actor.name,100,{required:true});text(value.actor.role,40,{required:true});keys(value.station,['id','name']);uuid(value.station.id);text(value.station.name,40,{required:true});
 if(!Array.isArray(value.boxes)||value.boxes.length!==source.boxes.length||new Set(value.boxes.map(box=>box.sequenceNumber)).size!==value.boxes.length)cancellationFail('CANCELLATION_CHECK_INVALID','Keep the observed status of every original box.',400);
 for(const [position,box]of value.boxes.entries()){if(box.sequenceNumber!==position+1)cancellationFail('CANCELLATION_CHECK_INVALID','Keep the original box order.',400);validateBox(box,source);}
 if(value.aggregate!==cancellationAggregate(value.boxes)||value.inputFingerprint!==hash({requestId:value.requestId,expectedCheckCount:value.expectedCheckCount,sourceBinding:source.sourceBinding,confirmed:true}))cancellationFail('CANCELLATION_CHECK_INVALID','The original cancellation check result is inconsistent.',400);return value;
}
export function validateCancellationChecks(job,{previous}={}){
 if(job.cancellationChecks===undefined){if(previous?.cancellationChecks!==undefined)cancellationFail('CANCELLATION_CHECK_IMMUTABLE','Earlier cancellation observations cannot be removed.');return true;}
 const rows=job.cancellationChecks;if(!Array.isArray(rows)||!rows.length||rows.length>CANCELLATION_CHECK_LIMITS.observations||bytes(rows)>CANCELLATION_CHECK_LIMITS.bytes)cancellationFail('CANCELLATION_CHECK_CAPACITY','Keep the original cancellation observations and ask the owner to review supported capacity.',413);
 const source=cancellationSource(job),requests=new Set();for(const [index,row]of rows.entries()){validateCancellationObservation(row,source,index);if(requests.has(row.requestId))cancellationFail('CANCELLATION_CHECK_INVALID','An original cancellation check was duplicated.',400);requests.add(row.requestId);}
 for(const [index,row]of(previous?.cancellationChecks||[]).entries())if(JSON.stringify(rows[index])!==JSON.stringify(row))cancellationFail('CANCELLATION_CHECK_IMMUTABLE','Earlier cancellation observations cannot be changed or reordered.');return true;
}
function observationValue(source,input,{actor,station,at,boxes}){return {version:1,requestId:input.requestId,expectedCheckCount:input.expectedCheckCount,inputFingerprint:input.inputFingerprint,source,actor:copy(actor),station:copy(station),at,boxes:copy(boxes),aggregate:cancellationAggregate(boxes)};}
export function cancellationObservation(job,input,values){const source=cancellationSource(job);return validateCancellationObservation(observationValue(source,input,values),source,input.expectedCheckCount);}
/** Reserve a conservative maximum for the exact known original group BEFORE
 * any provider read. The append also checks actual bytes, without pruning. */
export function cancellationCheckReservation(job,input,{actor,station,at}){
 if(job.cancellationChecks!==undefined)validateCancellationChecks(job);const rows=job.cancellationChecks||[];if(rows.length>=CANCELLATION_CHECK_LIMITS.observations)cancellationFail('CANCELLATION_CHECK_CAPACITY','Cancellation-check history is full. Keep the originals and arrange an owner capacity review.',507);
 const source=cancellationSource(job),boxes=source.boxes.map(box=>({...box,status:'unknown',reason:'provider_unavailable',providerUpdatedAt:'2000-01-01T00:00:00.000Z'})),maximum=observationValue(source,input,{actor,station,at:8640000000000000,boxes}),extra=(source.boxes.length+1)*('not_applicable'.length-'unknown'.length);
 // not_applicable is the longest status; reserve its extra bytes per box.
 if(bytes(maximum)+extra>CANCELLATION_CHECK_LIMITS.observationBytes||bytes([...rows,maximum])+extra>CANCELLATION_CHECK_LIMITS.bytes)cancellationFail('CANCELLATION_CHECK_CAPACITY','There is not enough supported history space for another complete cancellation check. No carrier lookup was started; keep the original observations.',507);validateCancellationObservation(maximum,source,input.expectedCheckCount);return {observation:maximum,reservedBytes:extra};
}
export function assertCancellationCheckCapacity(...args){cancellationCheckReservation(...args);return true;}
const MESSAGES=Object.freeze({resolved:'EasyPost independently reports refunded for every original box. Customer payments are unchanged; check the carrier invoice for any settled credit.',conflict:'A later matched carrier result conflicts with the earlier whole-group refund observation. The original account needs owner review; do not submit another cancellation.',review:'Cancellation status was checked for every original box. Pending, rejected, unavailable or mixed results need review in the exact original account. Customer payments are unchanged.'});
/** The reservation and real commit share every changed field and existing
 * capped-event rule. No original label/document is removed or resized. */
export function cancellationRecordCandidate(job,observation,{at,maximum=false}){
 const candidate={...copy(job),cancellationChecks:[...(job.cancellationChecks||[]),copy(observation)]},resolution=cancellationResolution(candidate),stamp=new Date(at).toISOString();
 candidate.status=maximum?'void_requested':resolution.statusAfterCheck;candidate.updatedAt=stamp;
 candidate.message=maximum?Object.values(MESSAGES).reduce((largest,value)=>bytes(value)>bytes(largest)?value:largest,''):resolution.groupResolved?MESSAGES.resolved:resolution.conflict?MESSAGES.conflict:MESSAGES.review;
 candidate.events=[...(candidate.events||[]),{at:stamp,action:'cancellation_status_observed',status:candidate.status,requestId:observation.requestId}].slice(-200);return candidate;
}
export function cancellationCheckReceipt(job,requestId){uuid(requestId);const row=job.cancellationChecks?.find(value=>value.requestId===requestId);if(!row)cancellationFail('CANCELLATION_CHECK_NOT_FOUND','No saved observation was found for that original request. No cancellation or refund was repeated.',404);return copy(row);}
export function validateCancellationCheckLinks({shipments,staff}={}){
 const people=new Set(staff?.people?.map(person=>person.id)||[]);
 for(const job of shipments||[]){validateCancellationChecks(job);for(const row of job.cancellationChecks||[])if(!people.has(row.actor.staffId))cancellationFail('CANCELLATION_CHECK_EMPLOYEE_MISSING','An original cancellation observer is missing. Keep the original employee records with these observations.');}return true;
}
export function cancellationResolution(job){
 const source=cancellationSource(job);if(job.cancellationChecks!==undefined)validateCancellationChecks(job);let verified=null,conflict=null;
 for(const row of job.cancellationChecks||[]){if(row.boxes.every(box=>box.status==='refunded')){verified=row;conflict=null;}else if(verified&&row.boxes.some(box=>box.status!=='unknown'&&box.status!=='refunded'))conflict=row;}
 const groupResolved=!!verified&&!conflict,latest=job.cancellationChecks?.at(-1)||null,knownNonRefunded=!!latest?.boxes.some(box=>box.status!=='unknown'&&box.status!=='refunded'),legacyGroup=job.status==='voided'&&(source.remoteKind==='order'||source.boxes.length>1)&&!groupResolved;
 return {groupResolved,verified,conflict,reviewRequired:job.status==='void_requested'||legacyGroup||!!conflict,statusAfterCheck:groupResolved?'voided':knownNonRefunded||!!conflict?'void_requested':job.status};
}
/** Only the old EasyPost order/multi-box first-child completion gets this extra
 * hold. Ordinary direct and single-box completed voids retain old semantics. */
export function cancellationSourceReviewRequired(job){
 if(job?.status!=='voided'||job.shipment?.carrierOptions?.provider!=='easypost'||job.shipment.carrierOptions.kind!=='order'&&shipmentPackageCount(job)===1)return false;
 try{return !cancellationResolution(job).groupResolved;}catch{return true;}
}
export function cancellationPublic(job){
 if(job?.shipment?.carrierOptions?.provider!=='easypost')return null;if(!job?.voidReview)return cancellationSourceReviewRequired(job)?{available:false,latest:null,reviewRequired:true,notice:'The old first-box cancellation has no complete original request binding. Check every box in the exact original carrier account; automatic rechecks are unavailable.'}:null;let source;try{source=cancellationSource(job);}catch{return {available:false,latest:null,reviewRequired:cancellationSourceReviewRequired(job),notice:'Check the exact original carrier account. Automatic rechecks are unavailable for this saved source.'};}
 const rows=job.cancellationChecks||[],latest=rows.at(-1),resolution=cancellationResolution(job);return {available:['void_requested','voided'].includes(job.status),sourceBinding:source.sourceBinding,observationCount:rows.length,limit:CANCELLATION_CHECK_LIMITS.observations,latest:latest?{requestId:latest.requestId,at:latest.at,aggregate:latest.aggregate,boxes:copy(latest.boxes)}:null,groupResolved:resolution.groupResolved,singleOriginalConfirmed:job.status==='voided'&&source.remoteKind==='shipment'&&source.boxes.length===1&&!resolution.conflict,reviewRequired:resolution.reviewRequired,verified:resolution.verified?{requestId:resolution.verified.requestId,at:resolution.verified.at}:null,conflictingObservationId:resolution.conflict?.requestId||null,notice:'Each original box needs its own matched carrier observation. An earlier first-box response does not confirm the whole group. Customer money and carrier invoice credit are separate.'};
}
