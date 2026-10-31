import {shipmentPackageCount} from './shipment-summary.mjs';

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export class LabelCareError extends Error{constructor(code,message,status=409){super(message);this.name='LabelCareError';this.code=code;this.status=status;}}
const reject=(options,code,message,status=409)=>{if(typeof options.fail==='function')options.fail(code,message,status);throw new LabelCareError(code,message,status);};

/** Selection always names ORIGINAL physical boxes. It cannot replace label data,
 * tracking, quantity or a paid source. Omitted selection preserves old all-labels
 * purchase/print behavior; a new selected reprint needs fresh explicit checks. */
export function normalizeSavedLabelSelection(job,payload={},options={}){
 if(options.handedOver===true)reject(options,'PRINT_PACKAGE_ALREADY_HANDED_OVER','This shipment was recorded as handed to the carrier. Use its tracking or receipt rather than making another shipping-label copy.');
 const count=shipmentPackageCount(job),all=Array.from({length:count},(_,n)=>n+1),labels=job?.labels;
 if(!Array.isArray(labels)||labels.length!==count||labels.some(label=>!label||typeof label!=='object'||Array.isArray(label))||new Set(labels.map(label=>label.packageSequenceNumber??1)).size!==count||labels.some(label=>!all.includes(label.packageSequenceNumber??1)))reject(options,'LABEL_GROUP_INCOMPLETE','The complete original label group is not saved. Check this shipment in the carrier account before printing.');
 if(payload.packageSequenceNumbers===undefined)return all;
 if(!Array.isArray(payload.packageSequenceNumbers)||!payload.packageSequenceNumbers.length||payload.packageSequenceNumbers.length>count||payload.packageSequenceNumbers.some(n=>!Number.isSafeInteger(n)||!all.includes(n))||new Set(payload.packageSequenceNumbers).size!==payload.packageSequenceNumbers.length)reject(options,'PRINT_BOX_SELECTION_INVALID','Choose each box that needs another label once. Keep the original box numbers.',400);
 if(payload.confirmed!==true||payload.printerChecked!==true||payload.samePackageConfirmed!==true)reject(options,'PRINT_BOX_REVIEW_REQUIRED','Check the printer and Windows queue, then confirm these copies are for the same original boxes.');
 return [...payload.packageSequenceNumbers].sort((a,b)=>a-b);
}

/** This records an OWNER request for carrier approval. It never establishes a
 * customer refund, restock or carrier acceptance, and never turns used labels
 * into unused postage. A caller must check handover under the shipment lock. */
export function validateUnusedPostageDeclarations(job,payload={},options={}){
 if(job?.source==='website'||['manual_recorded','external_completed','website_in_progress','website_cancelled'].includes(job?.status))reject(options,'VOID_CARRIER_WEBSITE_REQUIRED','Open the carrier account that created these labels to request cancellation. ShipSimple cannot cancel website postage.');
 if(job?.status!=='purchased')reject(options,'VOID_CONFIRMATION_REQUIRED','Only a saved purchased shipment can start a new unused-postage request. Check the saved carrier result first.',400);
 if(job?.kind==='untracked_postage')reject(options,'VOID_UNTRACKED_POSTAGE_UNSUPPORTED','Automatic refunds are not supported for this letter or large-envelope postage. Ask the owner to review the original account policy; no refund request was sent.');
 if(options.handedOver===true)reject(options,'VOID_PACKAGE_ALREADY_HANDED_OVER','This shipment was recorded as handed to the carrier. Check the carrier account; do not request it as unused postage.');
 if(options.handedOver!==undefined&&typeof options.handedOver!=='boolean')reject(options,'VOID_HANDOVER_CHECK_REQUIRED','The store handover status could not be checked. Reconnect and review the original package record before requesting a void.');
 if(typeof job?.trackingStatus==='string'&&!['unknown','pre_transit','label_created','information_received'].includes(job.trackingStatus.toLowerCase().replaceAll(' ','_')))reject(options,'VOID_CARRIER_MOVEMENT_RECORDED','Carrier tracking shows activity beyond label creation or needs review. Check the original account before treating this postage as unused.');
 const reason=typeof payload.reason==='string'?payload.reason.trim():'';
 if(payload.confirmed!==true||payload.unusedConfirmed!==true||payload.labelsRemovedConfirmed!==true||payload.carrierAccountChecked!==true||!UUID.test(payload.requestId||'')||reason.length<10||reason.length>300||/[\u0000-\u001f\u007f-\u009f<>]/u.test(reason))reject(options,'VOID_UNUSED_REVIEW_REQUIRED','An owner must confirm every box is unused and still in the store, check the carrier account, remove all printed labels, and choose a reason before requesting cancellation.',400);
 return {requestId:payload.requestId.toLowerCase(),reason,unusedConfirmed:true,labelsRemovedConfirmed:true,carrierAccountChecked:true,packageSequenceNumbers:Array.from({length:shipmentPackageCount(job)},(_,n)=>n+1)};
}

/** Provider evidence is checked only here, never fabricated by preflight. */
export function validateUnusedPostageVoid(job,payload={},options={}){
 const review=validateUnusedPostageDeclarations(job,payload,options),evidence=options.carrierEvidence,boxes=Array.isArray(evidence?.boxes)?evidence.boxes:[],states=boxes.flatMap(box=>[box.status,...(box.events||[]).map(event=>event.status)]).filter(value=>typeof value==='string').map(value=>value.toLowerCase().replaceAll(' ','_'));
 if(job?.shipment?.carrierOptions?.provider==='easypost'&&(evidence?.provider!=='easypost'||boxes.length!==shipmentPackageCount(job)||new Set(boxes.map(box=>box.sequenceNumber)).size!==boxes.length||boxes.some(box=>!Number.isSafeInteger(box.sequenceNumber)||box.sequenceNumber<1||box.sequenceNumber>shipmentPackageCount(job)||box.status!=='pre_transit')))reject(options,'VOID_CARRIER_CHECK_REQUIRED','Every original EasyPost box must currently be confirmed as pre-transit before requesting unused-postage approval. Unknown tracking is not proof of eligibility.');
 if(states.some(value=>!['unknown','pre_transit','label_created','information_received'].includes(value)))reject(options,'VOID_CARRIER_MOVEMENT_RECORDED','Carrier tracking shows activity beyond label creation or needs review. Check the original account before treating this postage as unused.');
 return review;
}
