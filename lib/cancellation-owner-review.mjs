import {createHash} from 'node:crypto';
import {cancellationSource,validateCancellationChecks,cancellationResolution} from './cancellation-checks.mjs';
import {validateShippingSourceRecordV1} from './shipping-source-record-v1.mjs';

// UNACTIVATED pure model. No current store, route, index or UI imports this file.
export const CANCELLATION_OWNER_REVIEW_LIMITS=Object.freeze({reviews:32,rowBytes:16*1024,v2Bytes:128*1024,boxes:20});
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/,SHA=/^[a-f0-9]{64}$/;
const OUTCOMES=['refund_declined','not_applicable','reviewed_externally'];
const DISPOSITIONS=['declined','not_applicable','previously_reported_refunded','closed_in_original_account'];
const copy=value=>structuredClone(value);
export class CancellationOwnerReviewError extends Error{constructor(code,message,status=409){super(message);this.name='CancellationOwnerReviewError';this.code=code;this.status=status;}}
const fail=(code='CANCELLATION_OWNER_REVIEW_INVALID',message='Reopen the original cancellation review.',status=400)=>{throw new CancellationOwnerReviewError(code,message,status);};
function exact(value,allowed){
 if(!value||typeof value!=='object'||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value)))fail();
 const descriptors=Object.getOwnPropertyDescriptors(value),keys=Reflect.ownKeys(descriptors);
 if(keys.length!==allowed.length||keys.some(key=>typeof key!=='string'||!allowed.includes(key)||!Object.hasOwn(descriptors[key],'value')))fail();
}
function text(value,points,utf8,{required=true,min=0}={}){
 if(typeof value!=='string'||value.length>points*2||/[\u0000-\u001f\u007f-\u009f<>]/u.test(value))fail();
 for(let i=0;i<value.length;i++){const n=value.charCodeAt(i);if(n>=0xd800&&n<=0xdbff){const following=value.charCodeAt(++i);if(!(following>=0xdc00&&following<=0xdfff))fail();}else if(n>=0xdc00&&n<=0xdfff)fail();}
 if([...value].length>points||Buffer.byteLength(value,'utf8')>utf8||required&&!value.trim()||[...value.trim()].length<min)fail();return value;
}
const normalizedText=(value,...limits)=>text(value,...limits).trim().normalize('NFC');
const uuid=value=>{if(typeof value!=='string'||!UUID.test(value))fail();return value;};
const sha=value=>{if(typeof value!=='string'||!SHA.test(value))fail();return value;};
function integer(value,max=Number.MAX_SAFE_INTEGER){if(!Number.isSafeInteger(value)||value<0||value>max)fail();return value;}
function timestamp(value){integer(value,8640000000000000);return value;}
function json(value,max=8*1024*1024){let result;try{result=JSON.stringify(value);}catch{fail();}if(typeof result!=='string'||Buffer.byteLength(result,'utf8')>max)fail('CANCELLATION_OWNER_REVIEW_CAPACITY','Keep the originals and ask the owner to review supported capacity.',507);return result;}
const hash=value=>createHash('sha256').update(json(value)).digest('hex');
const equal=(a,b)=>json(a)===json(b);
const incomplete=()=>fail('CANCELLATION_OWNER_SOURCE_INCOMPLETE','The original account, cancellation request and every box must already be saved. Check the original account; missing old details cannot be supplied by this review.',409);

/** Recipe uses saved originals only. Raw job status, timestamps, event tails,
 * current credentials, S03 profiles and current operator are deliberately absent. */
function modernOwnerReviewSource(job){
 const meta=job?.shipment?.carrierOptions,rows=job?.packages,review=job?.voidReview;
 if(!job||!meta||!['easypost','direct'].includes(meta.provider)||!['ups','fedex','usps','dhl'].includes(job.carrier)||job.kind==='untracked_postage'||!Array.isArray(rows)||!rows.length||rows.length>20||!review)incomplete();
 const count=rows.length;
 if(job.packageCount!==undefined&&job.packageCount!==count||job.shipment.packages!==undefined&&(!Array.isArray(job.shipment.packages)||job.shipment.packages.length!==count))incomplete();
 if(review.unusedConfirmed!==true||review.labelsRemovedConfirmed!==true||review.carrierAccountChecked!==true||!Array.isArray(review.packageSequenceNumbers)||!equal(review.packageSequenceNumbers,Array.from({length:count},(_,i)=>i+1)))incomplete();
 const environment=meta.environment??job.carrierSource?.environment,accountReference=meta.carrierAccountId??job.carrierSource?.accountReference,credentialFingerprint=job.carrierAccountFingerprint??job.carrierCredentialFingerprint,remoteId=meta.remoteId??job.shipmentId??job.shipment.reference;
 if(!['production','sandbox'].includes(environment)||typeof accountReference!=='string'||!accountReference.trim()||accountReference==='Original account not recorded'||!SHA.test(credentialFingerprint||'')||typeof remoteId!=='string'||!remoteId.trim())incomplete();
 try{uuid(job.id);text(job.quoteId,200,800);uuid(review.requestId);text(review.reason,300,1200,{min:10});text(accountReference,120,480);text(remoteId,120,480);}catch{incomplete();}
 let easy=null;if(meta.provider==='easypost'){try{easy=cancellationSource(job);}catch{incomplete();}}
 if(meta.children!==undefined&&(!Array.isArray(meta.children)||meta.children.length!==count))incomplete();
 const seenTracking=new Set(),seenIds=new Set(),boxes=rows.map((row,index)=>{
  if(!row||row.sequenceNumber!==index+1||typeof row.trackingNumber!=='string'||!row.trackingNumber.trim()||seenTracking.has(row.trackingNumber))incomplete();
  try{text(row.trackingNumber,100,400);}catch{incomplete();}seenTracking.add(row.trackingNumber);
  const child=meta.children?.[index];if(meta.children!==undefined&&(!child||child.sequenceNumber!==index+1||typeof child.id!=='string'))incomplete();
  const shipmentId=easy?easy.boxes[index].shipmentId:child?.id??row.shipmentId??null;
  if(child&&row.shipmentId!==undefined&&row.shipmentId!==child.id)incomplete();
  if(shipmentId!==null){try{text(shipmentId,120,480);}catch{incomplete();}if(seenIds.has(shipmentId))incomplete();seenIds.add(shipmentId);}
  return {sequenceNumber:index+1,shipmentId,trackingNumber:row.trackingNumber};
 });
 if(job.trackingNumber!==undefined&&job.trackingNumber!==null&&job.trackingNumber!==boxes[0].trackingNumber)incomplete();
 const source={version:1,shipmentId:job.id,quoteId:job.quoteId,carrier:job.carrier,provider:meta.provider,environment,accountReference,credentialFingerprint,remoteKind:easy?easy.remoteKind:'carrier_reference',remoteId,originalShipmentFingerprint:hash(job.shipment),voidRequestId:review.requestId,voidRequestFingerprint:hash(review),boxes};
 return {...source,sourceBinding:hash(source)};
}

const easyPostId=(value,prefix)=>typeof value==='string'&&new RegExp('^'+prefix+'_[A-Za-z0-9]{8,64}$').test(value);
function legacyStructuralCandidate(job){
 const meta=job?.shipment?.carrierOptions,count=job?.packages?.length;
 return meta?.provider==='easypost'&&['order','shipment'].includes(meta.kind)&&Number.isInteger(count)&&count>=2&&count<=20&&(meta.children===undefined||Array.isArray(meta.children)&&meta.children.length<count);
}
function legacyOwnerReviewSource(job,{existingReceipt=false}={}){
 if(!legacyStructuralCandidate(job)||!existingReceipt&&job.status!=='voided'||job.source==='website'||job.kind==='untracked_postage'||job.cancellationChecks!==undefined)incomplete();
 const meta=job.shipment.carrierOptions,rows=job.packages,count=rows.length,review=job.voidReview;
 if(!review||!['ups','fedex','usps','dhl'].includes(job.carrier)||job.packageCount!==count||job.shipment.packages!==undefined&&(!Array.isArray(job.shipment.packages)||job.shipment.packages.length!==count))incomplete();
 const environment=meta.environment??job.carrierSource?.environment,accountReference=meta.carrierAccountId??job.carrierSource?.accountReference,credentialFingerprint=job.carrierAccountFingerprint??job.carrierCredentialFingerprint;
 if(!['production','sandbox'].includes(environment)||!easyPostId(accountReference,'ca')||!SHA.test(credentialFingerprint||''))incomplete();
 if(job.carrierSource?.environment!==undefined&&job.carrierSource.environment!==environment||job.carrierSource?.accountReference!==undefined&&job.carrierSource.accountReference!==accountReference)incomplete();
 try{uuid(job.id);text(job.quoteId,200,800);uuid(review.requestId);}catch{incomplete();}
 if(Object.keys(review).some(key=>!['requestId','reason','unusedConfirmed','labelsRemovedConfirmed','carrierAccountChecked','packageSequenceNumbers'].includes(key)))incomplete();
 if(review.reason!==undefined){try{text(review.reason,300,1200,{min:10});}catch{incomplete();}}
 // Historical declarations are never filled or normalized. Their complete
 // original object, including absence, stays bound by voidRequestFingerprint.
 for(const key of ['unusedConfirmed','labelsRemovedConfirmed','carrierAccountChecked'])if(Object.hasOwn(review,key)&&typeof review[key]!=='boolean')incomplete();
 if(review.packageSequenceNumbers!==undefined&&(!Array.isArray(review.packageSequenceNumbers)||!equal(review.packageSequenceNumbers,Array.from({length:count},(_,i)=>i+1))))incomplete();
 const mappings=new Map(),ids=new Set(),children=meta.children||[];
 for(const [index,child]of children.entries()){
  if(!child||child.sequenceNumber!==index+1||!easyPostId(child.id,'shp')||ids.has(child.id))incomplete();
  mappings.set(index+1,child.id);ids.add(child.id);
 }
 const tracking=new Set(),boxes=rows.map((row,index)=>{
  if(!row||row.sequenceNumber!==index+1||typeof row.trackingNumber!=='string'||!row.trackingNumber.trim()||tracking.has(row.trackingNumber))incomplete();
  try{text(row.trackingNumber,100,400);}catch{incomplete();}tracking.add(row.trackingNumber);
  if(row.shipmentId!==undefined&&row.shipmentId!==null){
   if(!easyPostId(row.shipmentId,'shp')||mappings.has(index+1)&&mappings.get(index+1)!==row.shipmentId||!mappings.has(index+1)&&ids.has(row.shipmentId))incomplete();
   mappings.set(index+1,row.shipmentId);ids.add(row.shipmentId);
  }
  return {sequenceNumber:index+1,shipmentId:mappings.get(index+1)||null,trackingNumber:row.trackingNumber};
 });
 if(job.trackingNumber!==undefined&&job.trackingNumber!==null&&job.trackingNumber!==boxes[0].trackingNumber)incomplete();
 const savedReferences=[meta.remoteId,job.shipmentId].filter(value=>value!==undefined&&value!==null);
 if(savedReferences.some(value=>!easyPostId(value,'order')&&!easyPostId(value,'shp')))incomplete();
 const groups=[...new Set(savedReferences.filter(value=>easyPostId(value,'order')))];if(groups.length>1)incomplete();
 // Only the old submission's saved remote shp reference or an explicit box1
 // mapping can identify its first child. Never infer this from a flat ID list.
 const first=[...new Set([easyPostId(meta.remoteId,'shp')?meta.remoteId:null,mappings.get(1)].filter(Boolean))];if(first.length!==1)incomplete();
 if(easyPostId(job.shipmentId,'shp')&&job.shipmentId!==first[0])incomplete();
 const rawIds=job.easypostShipmentIds===undefined?[]:job.easypostShipmentIds;if(!Array.isArray(rawIds)||rawIds.length>20||rawIds.some(value=>!easyPostId(value,'shp'))||new Set(rawIds).size!==rawIds.length)incomplete();
 const knownUnmappedShipmentIds=rawIds.filter(value=>!ids.has(value));
 if(!ids.has(first[0])&&!knownUnmappedShipmentIds.includes(first[0]))knownUnmappedShipmentIds.push(first[0]);
 if(knownUnmappedShipmentIds.length>20)incomplete();
 if(new Set([...ids,...knownUnmappedShipmentIds,first[0]]).size>count)incomplete();
 const source={version:2,recipe:'saved_multi_box_group',apiCheckSupported:false,shipmentId:job.id,quoteId:job.quoteId,carrier:job.carrier,provider:'easypost',environment,accountReference,credentialFingerprint,automaticGroupReference:groups[0]||null,originalFirstChildReference:first[0],originalShipmentFingerprint:hash(job.shipment),voidRequestId:review.requestId,voidRequestFingerprint:hash(review),originalSavedReferencesFingerprint:hash({shipmentId:job.shipmentId??null,easypostShipmentIds:job.easypostShipmentIds??null,packageShipmentIds:rows.map(row=>row.shipmentId??null)}),boxes,knownUnmappedShipmentIds};
 return {...source,sourceBinding:hash(source)};
}

/** Explicit legacy structural branch, never an adapter-error fallback. Only
 * validation of an already retained legacy receipt can omit new admission. */
export function cancellationOwnerReviewSource(job,{existingLegacyReceipt=false}={}){
 if(typeof existingLegacyReceipt!=='boolean')fail();
 return existingLegacyReceipt||legacyStructuralCandidate(job)?legacyOwnerReviewSource(job,{existingReceipt:existingLegacyReceipt}):modernOwnerReviewSource(job);
}

/** Exact immutable observation prefix, not a position in capped audit events. */
export function cancellationOwnerReviewBasis(job,{checkCount=job.cancellationChecks?.length||0}={}){
 validateCancellationChecks(job);integer(checkCount,32);const rows=job.cancellationChecks||[];if(checkCount>rows.length)fail();
 const prefix=rows.slice(0,checkCount);return {version:1,checkCount,checkPrefixFingerprint:hash(prefix),lastCheckId:prefix.at(-1)?.requestId||null};
}
export const cancellationOwnerReviewBasisFingerprint=basis=>hash(basis);

function normalizeInput(payload){
 exact(payload,['requestId','expectedReviewCount','sourceBinding','basisFingerprint','outcome','boxes','evidence','note','confirmed']);
 uuid(payload.requestId);integer(payload.expectedReviewCount,32);sha(payload.sourceBinding);sha(payload.basisFingerprint);
 if(!OUTCOMES.includes(payload.outcome)||payload.confirmed!==true||!Array.isArray(payload.boxes)||!payload.boxes.length||payload.boxes.length>20)fail();
 const boxes=payload.boxes.map((box,index)=>{
  exact(box,['sequenceNumber','disposition','evidenceReference','observationRequestId']);
  if(box.sequenceNumber!==index+1||!DISPOSITIONS.includes(box.disposition))fail();
  const evidenceReference=normalizedText(box.evidenceReference,160,640,{required:box.disposition!=='previously_reported_refunded'});
  if(box.disposition==='previously_reported_refunded')uuid(box.observationRequestId);else if(box.observationRequestId!==null)fail();
  return {sequenceNumber:index+1,disposition:box.disposition,evidenceReference,observationRequestId:box.observationRequestId};
 });
 if(!boxes.some(box=>box.disposition!=='previously_reported_refunded'))fail('CANCELLATION_OWNER_ALREADY_REFUNDED','Keep the independently saved carrier refund proof. An owner statement is not needed to replace it.');
 if(payload.outcome==='refund_declined'&&boxes.some(box=>!['declined','previously_reported_refunded'].includes(box.disposition))||payload.outcome==='not_applicable'&&boxes.some(box=>!['not_applicable','previously_reported_refunded'].includes(box.disposition)))fail();
 exact(payload.evidence,['kind','reference']);if(!['original_account','original_account_support'].includes(payload.evidence.kind))fail();
 const evidence={kind:payload.evidence.kind,reference:normalizedText(payload.evidence.reference,160,640)},note=normalizedText(payload.note,300,1200,{min:10});
 return {requestId:payload.requestId,expectedReviewCount:payload.expectedReviewCount,sourceBinding:payload.sourceBinding,basisFingerprint:payload.basisFingerprint,outcome:payload.outcome,boxes,evidence,note,confirmed:true};
}
function validateActor(actor){if(actor&&typeof actor.then==='function'){Promise.resolve(actor).catch(()=>{});fail();}exact(actor,['kind','authenticated','staffId','name','role']);if(actor.kind!=='owner'||actor.authenticated!==true)fail();uuid(actor.staffId);text(actor.name,100,400);text(actor.role,40,160);}
function validateStation(station){exact(station,['id','name']);uuid(station.id);text(station.name,40,160);}
function verifyFinalBoxes(job,input,basis){
 const rows=job.cancellationChecks||[];
 for(const box of input.boxes){if(box.disposition!=='previously_reported_refunded')continue;
  const position=rows.findIndex(row=>row.requestId===box.observationRequestId);
  if(position<0||position>=basis.checkCount||rows[position].boxes[box.sequenceNumber-1]?.status!=='refunded')fail('CANCELLATION_OWNER_BASIS_CHANGED','Keep the exact original per-box refund observation.');
  for(let i=position+1;i<basis.checkCount;i++){const status=rows[i].boxes[box.sequenceNumber-1]?.status;if(status!=='unknown'&&status!=='refunded')fail('CANCELLATION_OWNER_BASIS_CHANGED','A later known result conflicts with this box refund. Check its final original-account outcome.');}
 }
}
function inputFromRow(row){return {requestId:row.requestId,expectedReviewCount:row.expectedReviewCount,sourceBinding:row.source.sourceBinding,basisFingerprint:hash(row.basis),outcome:row.outcome,boxes:row.boxes.map(({sequenceNumber,disposition,evidenceReference,observationRequestId})=>({sequenceNumber,disposition,evidenceReference,observationRequestId})),evidence:row.evidence,note:row.note,confirmed:true};}
function validateV2(job,row,index){
 exact(row,['version','kind','method','carrierApiConfirmed','requestId','inputFingerprint','expectedReviewCount','source','basis','outcome','boxes','evidence','note','actor','station','at']);
 if(row.version!==2||row.kind!=='cancellation_followup'||row.method!=='owner_recorded_cancellation_followup'||row.carrierApiConfirmed!==false||row.expectedReviewCount!==index)fail();
 const legacy=row.source?.version===2&&row.source?.recipe==='saved_multi_box_group',source=cancellationOwnerReviewSource(job,{existingLegacyReceipt:legacy});if(!equal(row.source,source))fail('CANCELLATION_OWNER_SOURCE_CHANGED','The owner review must retain its exact saved original source.');
 exact(row.basis,['version','checkCount','checkPrefixFingerprint','lastCheckId']);
 if(row.basis.version!==1||!equal(row.basis,cancellationOwnerReviewBasis(job,{checkCount:row.basis.checkCount})))fail('CANCELLATION_OWNER_BASIS_CHANGED','The original cancellation observation prefix changed.');
 if(!Array.isArray(row.boxes)||row.boxes.length!==source.boxes.length)fail();
 for(const [i,box]of row.boxes.entries()){exact(box,['sequenceNumber','shipmentId','trackingNumber','disposition','evidenceReference','observationRequestId']);const original=source.boxes[i];if(box.sequenceNumber!==original.sequenceNumber||box.shipmentId!==original.shipmentId||box.trackingNumber!==original.trackingNumber)fail();}
 const input=normalizeInput(inputFromRow(row));if(!equal(input,inputFromRow(row))||row.inputFingerprint!==hash(input)||legacy&&input.evidence.kind!=='original_account_support')fail();verifyFinalBoxes(job,input,row.basis);
 validateActor(row.actor);validateStation(row.station);timestamp(row.at);
 if(json(row,CANCELLATION_OWNER_REVIEW_LIMITS.rowBytes)===undefined)fail();return true;
}
function legacyProjection(job){return {...job,...(job.originalAccountReviews===undefined?{}:{originalAccountReviews:job.originalAccountReviews.filter(row=>row?.version===1)})};}

/** Strict opt-in union ONLY. Current production validator remains v1-only. */
export function validateCancellationOwnerReviewUnion(job,{previous}={}){
 const rows=job?.originalAccountReviews;
 if(rows===undefined){if(previous?.originalAccountReviews!==undefined)fail('CANCELLATION_OWNER_REVIEW_IMMUTABLE','Earlier original-account reviews cannot disappear.');validateShippingSourceRecordV1(job,{previous});return true;}
 if(!Array.isArray(rows)||rows.length>32)fail('CANCELLATION_OWNER_REVIEW_CAPACITY','Original account reviews are full. Keep every original review.',507);
 const prior=previous?.originalAccountReviews||[];
 if(prior.length>rows.length||prior.some((row,index)=>!equal(row,rows[index])))fail('CANCELLATION_OWNER_REVIEW_IMMUTABLE','Earlier original-account reviews cannot change, disappear or move.');
 for(const row of rows)if(!row||![1,2].includes(row.version))fail();
 validateShippingSourceRecordV1(legacyProjection(job),previous?{previous:legacyProjection(previous)}:{});
 const seen=new Set(),reserved=new Set([job.voidReview?.requestId,...(job.cancellationChecks||[]).map(row=>row.requestId)].filter(Boolean));let total=2,count=0;
 for(const [index,row]of rows.entries())if(row.version===2){validateV2(job,row,index);if(seen.has(row.requestId)||reserved.has(row.requestId))fail();seen.add(row.requestId);total+=Buffer.byteLength(json(row),'utf8')+(count++?1:0);}
 if(total>CANCELLATION_OWNER_REVIEW_LIMITS.v2Bytes)fail('CANCELLATION_OWNER_REVIEW_CAPACITY','Keep the original owner-review receipts; supported history space is full.',507);return true;
}

export function cancellationOwnerReviewReceipt(job,requestId){
 uuid(requestId);validateCancellationOwnerReviewUnion(job);const row=job.originalAccountReviews?.find(value=>value.version===2&&value.requestId===requestId);
 if(!row)fail('CANCELLATION_OWNER_REVIEW_NOT_FOUND','No saved owner review was found for that exact request. No carrier or payment action was repeated.',404);return copy(row);
}

/** Values are trusted prospective actor/station/time, not an authorization.
 * No current time/UUID, write or external request is generated by this model. */
export function buildCancellationOwnerReview(job,payload,{actor,station,at}={}){
 const input=normalizeInput(payload);validateCancellationOwnerReviewUnion(job);const rows=job.originalAccountReviews||[],prior=rows.find(row=>row.version===2&&row.requestId===input.requestId);
 if(prior){if(prior.inputFingerprint!==hash(input))fail('CANCELLATION_OWNER_REVIEW_REQUEST_CONFLICT','This UUID already records different original-account details.');return {receipt:copy(prior),replayed:true};}
 if(rows.length>=32)fail('CANCELLATION_OWNER_REVIEW_CAPACITY','Original account reviews are full. Keep every original review.',507);
 const source=cancellationOwnerReviewSource(job),basis=cancellationOwnerReviewBasis(job);
 if(input.expectedReviewCount!==rows.length||input.sourceBinding!==source.sourceBinding||input.basisFingerprint!==hash(basis)||input.boxes.length!==source.boxes.length)fail('CANCELLATION_OWNER_REVIEW_CHANGED','Show the latest original cancellation before saving a review.');
 if(source.version===2&&input.evidence.kind!=='original_account_support')fail();
 validateActor(actor);validateStation(station);timestamp(at);verifyFinalBoxes(job,input,basis);
 const row={version:2,kind:'cancellation_followup',method:'owner_recorded_cancellation_followup',carrierApiConfirmed:false,requestId:input.requestId,inputFingerprint:hash(input),expectedReviewCount:input.expectedReviewCount,source,basis,outcome:input.outcome,boxes:source.boxes.map((box,i)=>({...box,...input.boxes[i]})),evidence:input.evidence,note:input.note,actor:copy(actor),station:copy(station),at};
 validateCancellationOwnerReviewUnion({...job,originalAccountReviews:[...rows,row]},{previous:job});return {receipt:copy(row),replayed:false};
}

/** PERMANENT exclusion after any valid v2, including reopened/conflicting cases.
 * Future callers must apply this before print/buy/confirm/closeout/custody. */
export function cancellationLabelUseBlocked(job){validateCancellationOwnerReviewUnion(job);return !!job.originalAccountReviews?.some(row=>row.version===2);}

export function cancellationOwnerReviewState(job){
 validateCancellationOwnerReviewUnion(job);const reviews=(job.originalAccountReviews||[]).filter(row=>row.version===2),review=reviews.at(-1)||null;
 let provider=null;if(review?.source.version!==2)try{provider=cancellationResolution(job);}catch(error){if(error.code!=='CANCELLATION_CHECK_MANUAL_REQUIRED')throw error;}
 const conflictingObservationIds=[];
 if(review){const outcomes={declined:'rejected',not_applicable:'not_applicable',previously_reported_refunded:'refunded'};
  const expected=review.boxes.map((box,index)=>{if(box.disposition!=='closed_in_original_account')return outcomes[box.disposition];
   for(let i=review.basis.checkCount-1;i>=0;i--){const status=job.cancellationChecks[i].boxes[index].status;if(status!=='unknown')return status;}
   return null;
  });
  for(let i=review.basis.checkCount;i<(job.cancellationChecks?.length||0);i++){const observation=job.cancellationChecks[i];if(observation.boxes.some((box,index)=>box.status!=='unknown'&&box.status!==expected[index]))conflictingObservationIds.push(observation.requestId);}
 }
 const providerAllRefunded=provider?.groupResolved===true,ownerFollowupClosed=!!review&&!conflictingObservationIds.length;
 return {ownerFollowupClosed,providerAllRefunded,reviewRequired:review?!ownerFollowupClosed&&!providerAllRefunded:provider?.reviewRequired===true,labelUseBlocked:reviews.length>0,latestOwnerReviewId:review?.requestId||null,conflictingObservationIds,customerMoneyChanged:false,carrierInvoiceCreditConfirmed:false};
}
