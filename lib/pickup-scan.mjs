import {createHash} from 'node:crypto';
import {shipmentPackageSummaries} from './shipment-summary.mjs';
import {shipmentLabelsReady} from './package-board.mjs';
import {validatePickupScanSource,validatePickupScanEvidence,validateCarrierPickupDraft,pickupRequestContent} from '../dist/pickup-scan-core.mjs';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex'),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const fail=(message,code='PICKUP_SCAN_SOURCE_CHANGED')=>{throw Object.assign(Error(message),{name:'OperationsError',code,status:409});};
export const pickupSubmissionFingerprint=payload=>hash(pickupRequestContent({...payload,draftId:payload.scanEvidence!==undefined?payload.draftId??payload.draft?.draftId:undefined}));
export function pickupDraftSubmissionFingerprint(data,draftId){const saved=validateCarrierPickupDraft(data);return pickupSubmissionFingerprint({carrier:saved.carrier,intakeIds:saved.intakeIds,expectedFingerprint:saved.reviewFingerprint,actualBoxCount:saved.source.groups.reduce((sum,group)=>sum+group.packageCount,0),note:saved.note,scanEvidence:validatePickupScanEvidence({version:1,sourceFingerprint:saved.source.fingerprint,boxes:saved.entries},saved.source),draftId});}
export function buildPickupScanSource({intakes,intakeIds,carrier,jobs=[]}){
 const originals=new Map(jobs.map(job=>[job.id,job]));
 const groups=[...intakeIds].sort().map(id=>{
  const row=intakes.find(record=>record.id===id);if(!row||row.carrier!==carrier||row.status!=='labeled'||row.handover)fail('A selected group changed. Review its original boxes before scanning.');
  const pieces=row.packages||Array.from({length:row.packageCount},(_,i)=>({sequenceNumber:i+1,trackingNumber:row.trackingNumbers[i]||null}));let jobSource=null;
  if(row.shipmentId){const job=originals.get(row.shipmentId);if(!job||!shipmentLabelsReady(job))fail('The original saved labels changed. Open them before recording this pickup.');const mapped=shipmentPackageSummaries(job).map(({sequenceNumber,trackingNumber})=>({sequenceNumber,trackingNumber}));if(!same(mapped,pieces))fail('These intake boxes no longer match their exact original shipment.');jobSource={id:job.id,status:job.status,kind:job.kind??null,packages:mapped,physicalLabelConfirmed:job.physicalLabelConfirmed??null,documentsConfirmed:job.documentsConfirmed??null,externalCompletionConfirmed:job.externalCompletionConfirmed??null,printStatus:job.printStatus??null,carrierOptions:job.shipment?.carrierOptions??null};}
  const sourceFingerprint=hash({id:row.id,status:row.status,updatedAt:row.updatedAt,carrier:row.carrier,packageCount:row.packageCount,shipmentId:row.shipmentId,trackingNumbers:row.trackingNumbers,packages:pieces,events:row.events,jobSource});
  return {id:row.id,shipmentId:row.shipmentId,sourceFingerprint,packageCount:row.packageCount,pieces:structuredClone(pieces)};
 });
 const facts={version:1,carrier,groups};return validatePickupScanSource({version:1,carrier,fingerprint:hash(facts),groups});
}
export function validatePickupScanReceipt(receipt){
 if(receipt.scanEvidence===undefined&&receipt.scanSource===undefined&&receipt.draftId===undefined)return true;
 const source=validatePickupScanSource(receipt.scanSource);if(source.fingerprint!==hash({version:1,carrier:source.carrier,groups:source.groups})||source.carrier!==receipt.carrier||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(receipt.draftId||''))fail('The saved scan receipt lost its original source.','PICKUP_SCAN_HISTORY_INVALID');
 validatePickupScanEvidence(receipt.scanEvidence,source,{complete:true});
 if(receipt.records.length!==source.groups.length||receipt.packageCount!==source.groups.reduce((n,g)=>n+g.packageCount,0))fail('The saved scan receipt does not contain its complete original groups.','PICKUP_SCAN_HISTORY_INVALID');
 for(const group of source.groups){const original=receipt.records.find(row=>row.id===group.id);if(!original||original.packageCount!==group.packageCount||!same(original.trackingNumbers,group.pieces.map(box=>box.trackingNumber).filter(Boolean)))fail('A saved scan group changed its original tracking numbers.','PICKUP_SCAN_HISTORY_INVALID');}
 if(receipt.requestFingerprint!==pickupSubmissionFingerprint({carrier:receipt.carrier,intakeIds:receipt.records.map(row=>row.id),expectedFingerprint:receipt.selectionFingerprint,actualBoxCount:receipt.packageCount,note:receipt.note,scanEvidence:receipt.scanEvidence,draftId:receipt.draftId}))fail('The saved scan request no longer matches its original result.','PICKUP_SCAN_HISTORY_INVALID');
 return true;
}
export function pickupDraftMatchesReceipt(data,receipt){
 try{const saved=validateCarrierPickupDraft(data);return !!receipt&&validatePickupScanReceipt(receipt)&&saved.pendingCommit?.requestId===receipt.id&&saved.pendingCommit.contentFingerprint===receipt.requestFingerprint&&same(saved.source,receipt.scanSource)&&same(validatePickupScanEvidence({version:1,sourceFingerprint:saved.source.fingerprint,boxes:saved.entries},saved.source),receipt.scanEvidence)&&saved.note.trim().normalize('NFC')===receipt.note&&saved.reviewFingerprint===receipt.selectionFingerprint;}catch{return false;}
}
// Only new scan receipts add these cross-family requirements. Old counted
// history remains valid after later status/employee changes.
export function validatePickupScanLinks({operations,shipments=[],staff,workDrafts}={}){
 if(!operations)return true;const jobs=new Map((shipments instanceof Map?[...shipments.values()]:shipments).map(job=>[job.id,job])),people=new Set((staff?.people||[]).map(person=>person.id)),drafts=new Map([...(workDrafts?.drafts||[]),...(workDrafts?.closed||[])].map(row=>[row.id,row]));
 for(const receipt of operations.pickups||[]){if(receipt.scanEvidence===undefined)continue;validatePickupScanReceipt(receipt);if(receipt.actor?.kind!=='staff'||!people.has(receipt.actor.staffId))fail('A saved scan pickup is missing its original employee.','PICKUP_SCAN_LINK_MISSING');
  // Finished temporary draft notes may be explicitly pruned. The permanent
  // receipt keeps its original draft UUID; a retained note must agree.
  // An owner may deliberately hand an interrupted note to another employee.
  // Its current note owner cannot replace the immutable original pickup actor.
  const draft=drafts.get(receipt.draftId);if(draft&&(draft.kind!=='carrier_pickup'||draft.status==='completed'&&(draft.result?.id!==receipt.id||draft.result.kind!=='carrier_pickup')))fail('The saved scan pickup and private note do not agree.','PICKUP_SCAN_LINK_MISSING');
  for(const group of receipt.scanSource.groups){const intake=operations.intakes.find(row=>row.id===group.id);if(!intake||intake.shipmentId!==group.shipmentId||intake.handover?.pickupId!==receipt.id)fail('A scan pickup lost its original intake.','PICKUP_SCAN_LINK_MISSING');if(group.shipmentId){const job=jobs.get(group.shipmentId);if(!job||job.carrier!==receipt.carrier||!same(shipmentPackageSummaries(job).map(({sequenceNumber,trackingNumber})=>({sequenceNumber,trackingNumber})),group.pieces))fail('A scan pickup lost its exact original shipment boxes.','PICKUP_SCAN_LINK_MISSING');}}
 }
 return true;
}
const PICKUP_TRACKING_GRACE_MS=24*60*60_000;
const physicalMovement=new Set(['in_transit','out_for_delivery','delivered','available_for_pickup','return_to_sender']);

/** An advisory comparison of two saved records. It never proves acceptance
 * and stays quiet when the provider supplies incomplete or conflicting facts. */
export function pickupTrackingNeedsAttention({box,handoverAt,observedAt,history}){
 if(!Number.isSafeInteger(handoverAt)||!Number.isSafeInteger(observedAt)||observedAt<handoverAt+PICKUP_TRACKING_GRACE_MS)return false;
 if(box.kind!=='carrier_report'||box.status!=='pre_transit'||box.statusDetail&&box.statusDetail!=='label_created'||box.coverage.limited||box.coverage.supplied!==box.coverage.retained)return false;
 const possiblyLater=value=>!Number.isFinite(Date.parse(value))||Date.parse(value)>=handoverAt;
 for(const observation of history){
  const earlier=observation.boxes.find(row=>row.sequenceNumber===box.sequenceNumber&&row.trackingNumber===box.trackingNumber);
  if(earlier?.kind!=='carrier_report')continue;
  if(physicalMovement.has(earlier.status)&&possiblyLater(earlier.providerUpdatedAt))return false;
  if(earlier.scans.some(scan=>physicalMovement.has(scan.status)&&possiblyLater(scan.at)))return false;
 }
 return true;
}
