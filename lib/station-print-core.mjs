import {createHash} from 'node:crypto';
import {PrintError, validateZpl, validateLabelImageBase64, classifyPrinter} from './printer.mjs';
export const STATION_PRINT_PATH='/api/station-print/';
export const STATION_PRINT_RESPONSE_BYTES=6*1024*1024;
export const STATION_PRINT_REQUEST_BYTES=Object.freeze({inventory:128*1024,pull:4096,start:4096,ack:8192});
export const PRINT_TERMINAL=Object.freeze(['queued','failed','unknown','cancelled']);
export const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const HEX=/^[a-f0-9]{64}$/;
export const hash=value=>createHash('sha256').update(typeof value==='string'||Buffer.isBuffer(value)?value:JSON.stringify(value)).digest('hex');
export const safeText=(value,max=256)=>typeof value==='string'&&value.trim()&&value.length<=max&&!/[\u0000-\u001f\u007f<>]/u.test(value);
export function printFailure(code,message,{unknown=false,status=409,windowsJobId=null}={}){return new PrintError(code,message,{needsManualCheck:unknown,status,windowsJobId});}
export function printerSnapshot(value){
  if(!value||!safeText(value.name)||!safeText(value.driverName)||typeof value.portName!=='string'||value.portName.length>256||/[\u0000-\u001f\u007f]/u.test(value.portName))throw printFailure('STATION_PRINTER_REQUIRED','Select and test this register’s installed label printer.');
  const info=classifyPrinter(value);
  if(!info.labelUsable)throw printFailure('STATION_PRINTER_REQUIRED',info.labelReason||'Select and test this register’s installed label printer.');
  const dpi=info.labelProtocol==='zpl'?info.dpi:(info.dpi??([203,300].includes(value.dpi)?value.dpi:info.effectiveDpi));
  if(![203,300].includes(dpi))throw printFailure('STATION_PRINTER_REQUIRED','Confirm 203 or 300 DPI for this register’s label printer.');
  if(info.isZebra&&info.model==='ZD421'&&info.labelProtocol==='zpl'){
    return {name:value.name,driverName:value.driverName,portName:value.portName,dpi,isZebra:true,model:'ZD421'};
  }
  return {name:value.name,driverName:value.driverName,portName:value.portName,dpi,isZebra:info.isZebra,model:info.model,vendor:info.vendor,labelProtocol:info.labelProtocol};
}
export const printerFingerprint=value=>hash(printerSnapshot(value));
export function normalizePrintOperation(value){
  if(!value||Object.keys(value).some(key=>!['sourceKind','sourceId','attemptId','sequenceNumber','requestId'].includes(key))||!['shipment','test','imported','designer','shelf','utility'].includes(value.sourceKind)||!UUID.test(value.sourceId)||!UUID.test(value.attemptId)||!UUID.test(value.requestId)||!Number.isSafeInteger(value.sequenceNumber)||value.sequenceNumber<1||value.sequenceNumber>200)throw printFailure('PRINT_REQUEST_REQUIRED','Open this saved label again before requesting a print. Its original request must be identified.');
  return {sourceKind:value.sourceKind,sourceId:value.sourceId.toLowerCase(),attemptId:value.attemptId.toLowerCase(),sequenceNumber:value.sequenceNumber,requestId:value.requestId.toLowerCase()};
}
export function retailPrintOptions(retailQuantity,operation){
  if(retailQuantity===undefined)return {};
  if(operation?.sourceKind!=='utility'||!Number.isSafeInteger(retailQuantity)||retailQuantity<1||retailQuantity>100)throw printFailure('RETAIL_PRINT_QUANTITY_INVALID','Only a saved retail sticker request can print a whole number from 1 to 100 copies.');
  return {retailQuantity};
}
export function labelHash(dataBase64,options={}){
  if(options?.labelFormat==='PNG'||options?.labelFormat==='GIF')return hash(validateLabelImageBase64(dataBase64));
  return hash(validateZpl(dataBase64,options));
}
export function assertPulledJob(job,{stationId,deviceId,generation}={}){
  const hashOpts={...retailPrintOptions(job?.retailQuantity,job?.operation),...(job?.labelFormat?{labelFormat:job.labelFormat}:{})};
  if(!job||!UUID.test(job.id)||!HEX.test(job.claimToken)||!HEX.test(job.labelSha256)||!HEX.test(job.operationKey)||!safeText(job.documentName,120)||!job.destination||job.destination.stationId!==stationId||job.destination.deviceId!==deviceId||job.destination.generation!==generation||!UUID.test(stationId)||!UUID.test(deviceId)||!Number.isSafeInteger(generation)||generation<1||!Number.isSafeInteger(job.destination.bindingRevision)||job.destination.bindingRevision<1||!safeText(job.destination.stationName,40)||labelHash(job.dataBase64,hashOpts)!==job.labelSha256||hash(normalizePrintOperation(job.operation))!==job.operationKey)throw printFailure('PRINT_JOB_CHANGED','The printer request does not match this register. Reconnect before printing.');
  printerSnapshot(job.destination.printer);return job;
}
