import {createHash} from 'node:crypto';
import {classifyReturnTracking,RETURN_RETAILERS} from '../dist/return-labels-core.mjs';

const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const fail=(code,message,status=400)=>{throw Object.assign(new Error(message),{name:'OperationsError',code,status});};
export function normalizeReturnDetails(value){
 if(!object(value)||Object.keys(value).some(key=>!['version','retailer','source'].includes(key))||value.version!==1||typeof value.retailer!=='string'||!Object.hasOwn(RETURN_RETAILERS,value.retailer)||value.source!=='prepaid_label')fail('INVALID_RETURN_DETAILS','Choose the retailer and use a printed prepaid shipping label. Return QR codes need the location named by the retailer.');
 return {version:1,retailer:value.retailer,source:'prepaid_label'};
}
export function normalizeReturnRequest(payload){
 const allowed=new Set(['id','requestKey','retailer','carrier','trackingNumbers','packageCount','customerName','customerPhone','note','staff','returnLabelConfirmed']);
 if(!object(payload)||Object.keys(payload).some(key=>!allowed.has(key)))fail('INVALID_RETURN_REQUEST','Use the tracking number from a printed shipping label. Do not enter an order login, QR code or retailer account details.');
 if(!Number.isInteger(payload.packageCount)||payload.packageCount<1||payload.packageCount>20)fail('INVALID_BOX_COUNT','Count the physical return packages, from 1 to 20.');
 const trackingNumbers=Array.isArray(payload.trackingNumbers)?payload.trackingNumbers.map(value=>{const result=classifyReturnTracking(value);return result.kind==='tracking'?result.normalized:value;}):payload.trackingNumbers;
 return {...payload,trackingNumbers,type:'dropoff',returnDetails:normalizeReturnDetails({version:1,retailer:payload.retailer,source:'prepaid_label'})};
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
