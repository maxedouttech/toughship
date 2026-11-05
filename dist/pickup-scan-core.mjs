// These are employee-entered checks against original box references. Neither a
// matching barcode nor this evidence establishes paid postage or carrier custody.
import {classifyReturnTracking} from './return-labels-core.mjs';

export const PICKUP_SCAN_LIMITS=Object.freeze({evidenceBytes:48*1024,draftBytes:128*1024,groups:100,boxes:500});
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/,SHA=/^[a-f0-9]{64}$/;
const CARRIERS=['ups','fedex','usps','dhl'],MODES=['scanner','typed'];
const fail=(code,message,status=409)=>{throw Object.assign(Error(message),{name:'OperationsError',code,status});};
const invalid=()=>fail('PICKUP_SCAN_INVALID','Open the original pickup review and check its boxes again.',400);
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&[Object.prototype,null].includes(Object.getPrototypeOf(value));
function keys(value,allowed,required=allowed){if(!object(value)||Object.keys(value).some(key=>!allowed.includes(key)||!Object.hasOwn(Object.getOwnPropertyDescriptor(value,key),'value'))||required.some(key=>!Object.hasOwn(value,key)))invalid();}
function id(value){if(typeof value!=='string'||!UUID.test(value))invalid();return value;}
function sha(value){if(typeof value!=='string'||!SHA.test(value))invalid();return value;}
function plain(value,max){if(typeof value!=='string'||!value.isWellFormed()||value!==value.normalize('NFC')||value.length>max||/[\u0000-\u001f\u007f-\u009f<>]/u.test(value))invalid();return value;}
const size=value=>new TextEncoder().encode(JSON.stringify(value)).length;
function capacity(value,limit,message){if(size(value)>limit)fail('PICKUP_SCAN_CAPACITY',message,413);}
const boxKey=(intakeId,sequenceNumber)=>intakeId+':'+sequenceNumber;
function expectedBoxes(source){return source.groups.flatMap(group=>group.pieces.map(piece=>({intakeId:group.id,sequenceNumber:piece.sequenceNumber,trackingNumber:piece.trackingNumber})));}
function recognized(value,carrier){if(typeof value!=='string')return null;const result=classifyReturnTracking(value);return result.kind==='tracking'&&result.candidates.includes(carrier)?result.normalized:null;}

export function validatePickupScanSource(value){
 keys(value,['version','carrier','fingerprint','groups']);if(value.version!==1||!CARRIERS.includes(value.carrier)||!Array.isArray(value.groups)||!value.groups.length||value.groups.length>PICKUP_SCAN_LIMITS.groups)invalid();sha(value.fingerprint);
 const ids=new Set();let count=0;
 for(const group of value.groups){keys(group,['id','shipmentId','sourceFingerprint','packageCount','pieces']);id(group.id);sha(group.sourceFingerprint);if(group.shipmentId!==null)id(group.shipmentId);if(ids.has(group.id)||!Number.isInteger(group.packageCount)||group.packageCount<1||group.packageCount>20||!Array.isArray(group.pieces)||group.pieces.length!==group.packageCount)invalid();ids.add(group.id);count+=group.packageCount;if(count>PICKUP_SCAN_LIMITS.boxes)invalid();
  for(const [index,piece]of group.pieces.entries()){keys(piece,['sequenceNumber','trackingNumber']);if(piece.sequenceNumber!==index+1)invalid();if(piece.trackingNumber!==null)plain(piece.trackingNumber,100);}
 }
 // Missing, unsupported or colliding original numbers remain visible metadata.
 // They cannot produce valid scan evidence, but must not hide counted fallback.
 return structuredClone(value);
}

function validatedEntries(value,source,{complete=false}={}){
 if(!Array.isArray(value)||value.length>PICKUP_SCAN_LIMITS.boxes)invalid();const expected=expectedBoxes(source),seen=new Set(),byKey=new Map();
 for(const box of expected){const trackingKey=recognized(box.trackingNumber,source.carrier);if(trackingKey){const list=byKey.get(trackingKey)||[];list.push(box);byKey.set(trackingKey,list);}}
 const entries=value.map(row=>{keys(row,['intakeId','sequenceNumber','trackingKey','entryMode']);id(row.intakeId);if(!Number.isInteger(row.sequenceNumber)||row.sequenceNumber<1||row.sequenceNumber>20||!MODES.includes(row.entryMode))invalid();plain(row.trackingKey,22);if(!/^[A-Z0-9]+$/.test(row.trackingKey)||recognized(row.trackingKey,source.carrier)!==row.trackingKey)invalid();const identity=boxKey(row.intakeId,row.sequenceNumber),box=expected.find(item=>boxKey(item.intakeId,item.sequenceNumber)===identity);if(!box)fail('PICKUP_SCAN_SOURCE_CHANGED','A checked box is not in this original pickup review. Review the current group.');if(seen.has(identity))fail('PICKUP_SCAN_DUPLICATE','This box is already checked. Scan a different expected box.');seen.add(identity);const matches=byKey.get(row.trackingKey)||[];if(matches.length>1)fail('PICKUP_SCAN_AMBIGUOUS','This tracking number belongs to more than one expected box. Check the original package records.');if(matches.length!==1||boxKey(matches[0].intakeId,matches[0].sequenceNumber)!==identity)fail('PICKUP_SCAN_SOURCE_CHANGED','A checked tracking number no longer matches its original box. Review the current group.');return {intakeId:row.intakeId,sequenceNumber:row.sequenceNumber,trackingKey:row.trackingKey,entryMode:row.entryMode};});
 if(complete&&entries.length!==expected.length)fail('PICKUP_SCAN_INCOMPLETE','Scan or deliberately enter every expected box before confirming collection.');
 const order=new Map(expected.map((box,index)=>[boxKey(box.intakeId,box.sequenceNumber),index]));entries.sort((a,b)=>order.get(boxKey(a.intakeId,a.sequenceNumber))-order.get(boxKey(b.intakeId,b.sequenceNumber)));return entries;
}

export function validatePickupScanEvidence(value,source,{complete=true}={}){
 const original=validatePickupScanSource(source);keys(value,['version','sourceFingerprint','boxes']);if(value.version!==1)invalid();sha(value.sourceFingerprint);if(value.sourceFingerprint!==original.fingerprint)fail('PICKUP_SCAN_SOURCE_CHANGED','The expected pickup boxes changed. Review the current originals before continuing.');const boxes=validatedEntries(value.boxes,original,{complete}),result={version:1,sourceFingerprint:original.fingerprint,boxes};capacity(result,PICKUP_SCAN_LIMITS.evidenceBytes,'This scan checklist is too large. Keep fewer complete customer groups in one pickup.');return result;
}

export function matchPickupScan(source,entries,input,entryMode='scanner'){
 const original=validatePickupScanSource(source);if(!MODES.includes(entryMode))invalid();const prior=validatedEntries(entries,original),scan=classifyReturnTracking(input);if(scan.kind!=='tracking')fail('PICKUP_SCAN_UNSUPPORTED','Use the tracking barcode or enter the number printed on the shipping label. This scan was not added.');if(!scan.candidates.includes(original.carrier))fail('PICKUP_SCAN_WRONG_CARRIER','This number does not match the selected carrier. Check the label; this scan was not added.');
 const matches=expectedBoxes(original).filter(box=>recognized(box.trackingNumber,original.carrier)===scan.normalized);if(!matches.length)fail('PICKUP_SCAN_NOT_EXPECTED','This is not one of the selected boxes. Review the pickup groups before adding it.');if(matches.length!==1)fail('PICKUP_SCAN_AMBIGUOUS','This tracking number belongs to more than one expected box. Check the original package records.');const box=matches[0];if(prior.some(row=>row.intakeId===box.intakeId&&row.sequenceNumber===box.sequenceNumber))fail('PICKUP_SCAN_DUPLICATE','This box is already checked. Scan a different expected box.');
 return validatePickupScanEvidence({version:1,sourceFingerprint:original.fingerprint,boxes:[...prior,{intakeId:box.intakeId,sequenceNumber:box.sequenceNumber,trackingKey:scan.normalized,entryMode}]},original,{complete:false}).boxes;
}

// This is precisely the original recordPickup request-hash content order. The
// caller validates source/evidence first; legacy absent fields remain absent.
export function pickupRequestContent(payload){
 // This normalizes original request content before lookup. Prospective group,
 // box and storage limits belong after exact accepted-result recovery.
 if(!object(payload)||!CARRIERS.includes(payload.carrier)||!Array.isArray(payload.intakeIds)||!payload.intakeIds.length||payload.intakeIds.some(value=>typeof value!=='string')||new Set(payload.intakeIds).size!==payload.intakeIds.length||!Number.isSafeInteger(payload.actualBoxCount)||payload.actualBoxCount<1)invalid();sha(payload.expectedFingerprint);const note=payload.note===undefined||payload.note===null?'':payload.note;if(typeof note!=='string')invalid();const content={carrier:payload.carrier,intakeIds:[...payload.intakeIds].sort(),expectedFingerprint:payload.expectedFingerprint,actualBoxCount:payload.actualBoxCount,note:plain(note.trim().normalize('NFC'),500)};
 if(payload.scanEvidence!==undefined)content.scanEvidence=structuredClone(payload.scanEvidence);
 if(payload.draftId!==undefined)content.draftId=id(payload.draftId);
 return content;
}

export function validateCarrierPickupDraft(value){
 keys(value,['version','carrier','intakeIds','reviewFingerprint','source','entries','note','pendingCommit'],['version','carrier','intakeIds','reviewFingerprint','source','entries','note']);if(value.version!==1)invalid();const source=validatePickupScanSource(value.source);if(value.carrier!==source.carrier||!Array.isArray(value.intakeIds)||JSON.stringify(value.intakeIds)!==JSON.stringify(source.groups.map(group=>group.id)))invalid();sha(value.reviewFingerprint);plain(value.note,500);const evidence=validatePickupScanEvidence({version:1,sourceFingerprint:source.fingerprint,boxes:value.entries},source,{complete:false}),result={version:1,carrier:source.carrier,intakeIds:[...value.intakeIds],reviewFingerprint:value.reviewFingerprint,source,entries:evidence.boxes,note:value.note};
 if(value.pendingCommit!==undefined){keys(value.pendingCommit,['requestId','contentFingerprint']);result.pendingCommit={requestId:id(value.pendingCommit.requestId),contentFingerprint:sha(value.pendingCommit.contentFingerprint)};}
 capacity(result,PICKUP_SCAN_LIMITS.draftBytes,'This pickup draft is too large. Keep fewer complete customer groups and retain the current review.');return result;
}
