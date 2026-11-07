import {createHash} from 'node:crypto';
import {classifyReturnTracking,RETURN_RETAILERS} from '../dist/return-labels-core.mjs';
import {MAX_IMPORTED_LABEL_PAGES} from './imported-labels.mjs';

const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const fail=(code,message,status=400)=>{throw Object.assign(new Error(message),{name:'OperationsError',code,status});};
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/,SHA=/^[a-f0-9]{64}$/;
function labelDocument(value){
 if(!object(value)||Object.keys(value).some(key=>!['id','sha256','pages'].includes(key))||typeof value.id!=='string'||!UUID.test(value.id)||typeof value.sha256!=='string'||!SHA.test(value.sha256)||!Array.isArray(value.pages)||!value.pages.length||value.pages.length>MAX_IMPORTED_LABEL_PAGES)fail('RETURN_LABEL_DOCUMENT_INVALID','Choose the saved label file and match all its pages.');
 const seen=new Set();
 const pages=value.pages.map((page,index)=>{
  const tracking=classifyReturnTracking(page?.trackingNumber);
  if(!object(page)||Object.keys(page).some(key=>!['pageNumber','trackingNumber'].includes(key))||page.pageNumber!==index+1||tracking.kind!=='tracking'||seen.has(tracking.normalized))fail('RETURN_LABEL_DOCUMENT_INVALID','Match each label page to a different box tracking number.');
  seen.add(tracking.normalized);return {pageNumber:index+1,trackingNumber:tracking.normalized};
 });
 return {id:value.id,sha256:value.sha256,pages};
}
export function assertReturnLabelDocument(value,trackingNumbers,original){
 const document=labelDocument(value);
 if(document.pages.length!==trackingNumbers.length||document.pages.some(page=>!trackingNumbers.includes(page.trackingNumber)))fail('RETURN_LABEL_DOCUMENT_MISMATCH','The matched pages and scanned boxes differ. Review the original label file again.',409);
 if(original!==undefined&&(!original||original.id!==document.id||original.originalSha256!==document.sha256||(original.pageCount??original.pages?.length)!==document.pages.length))fail('RETURN_LABEL_DOCUMENT_CHANGED','Open the original saved label file and match its pages again.',409);
 return document;
}
export function normalizeReturnDetails(value){
 if(!object(value)||Object.keys(value).some(key=>!['version','retailer','source','labelDocument'].includes(key))||value.version!==1||typeof value.retailer!=='string'||!Object.hasOwn(RETURN_RETAILERS,value.retailer)||value.source!=='prepaid_label')fail('INVALID_RETURN_DETAILS','Choose the retailer and use a printed prepaid shipping label. Return QR codes need the location named by the retailer.');
 return {version:1,retailer:value.retailer,source:'prepaid_label',...(value.labelDocument===undefined?{}:{labelDocument:labelDocument(value.labelDocument)})};
}
export function normalizeReturnRequest(payload){
 const allowed=new Set(['id','requestKey','retailer','carrier','trackingNumbers','packageCount','customerName','customerPhone','note','staff','returnLabelConfirmed','labelDocument']);
 if(!object(payload)||Object.keys(payload).some(key=>!allowed.has(key)))fail('INVALID_RETURN_REQUEST','Use the tracking number from a printed shipping label. Do not enter an order login, QR code or retailer account details.');
 if(!Number.isInteger(payload.packageCount)||payload.packageCount<1||payload.packageCount>20)fail('INVALID_BOX_COUNT','Count the physical return packages, from 1 to 20.');
 const trackingNumbers=Array.isArray(payload.trackingNumbers)?payload.trackingNumbers.map(value=>{const result=classifyReturnTracking(value);return result.kind==='tracking'?result.normalized:value;}):payload.trackingNumbers;
 return {...payload,trackingNumbers,type:'dropoff',returnDetails:normalizeReturnDetails({version:1,retailer:payload.retailer,source:'prepaid_label',labelDocument:payload.labelDocument})};
}
export function confirmReturnLabel(values,payload){
 if(payload.returnLabelConfirmed!==true)fail('RETURN_LABEL_CHECK_REQUIRED','Check that every package has its readable prepaid shipping label attached, with the carrier and tracking number shown here.');
 const numbers=values.trackingNumbers.map(value=>{const result=classifyReturnTracking(value);if(result.kind!=='tracking'||!result.candidates.includes(values.carrier))fail('RETURN_TRACKING_CHECK_REQUIRED','This does not match a supported tracking-number format for the selected carrier. Use the tracking barcode on the printed label, not the return QR code.');return result.normalized;});
 if(new Set(numbers).size!==numbers.length)fail('INVALID_TRACKING','Use a different tracking number for each physical package.');
 return numbers;
}
export function returnRequestFingerprint(values,key){
 return createHash('sha256').update(JSON.stringify({id:key||null,type:values.type,customerName:values.customerName,customerPhone:values.customerPhone,contents:values.contents,packedBy:values.packedBy,needBy:values.needBy,protectionNotes:values.protectionNotes,signatureNotes:values.signatureNotes,addressApproved:values.addressApproved,packingApproved:values.packingApproved,carrier:values.carrier,packageCount:values.packageCount,trackingNumbers:values.trackingNumbers,ticketNumber:values.ticketNumber,note:values.note,returnDetails:values.returnDetails,staff:values.staff})).digest('hex');
}
