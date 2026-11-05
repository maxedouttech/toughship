import {createAccountingPublicationGuard,createAccountingSourceTracker} from './accounting-source-guard.mjs';
import {shipmentHistoryProjection,historyHash,MAX_HISTORY_RECORDS,MAX_HISTORY_PROJECTION_BYTES} from './shipment-history.mjs';
import {open} from './storage-fs.mjs';
import {lstatSync} from './storage-fs-sync.mjs';

const changed=()=>Object.assign(new Error('Original shipment history changed. View the current shipping figures before exporting.'),{name:'ShippingOverviewError',code:'SHIPPING_OVERVIEW_SOURCE_CHANGED',status:409});
const large=()=>Object.assign(new Error('Use a shorter date range for this shipment history. Original records were kept.'),{name:'ShippingOverviewError',code:'SHIPPING_OVERVIEW_TOO_LARGE',status:413});
export const MAX_SHIPPING_HISTORY_ORIGINAL_BYTES=128*1024*1024;
export function createShippingHistoryTracker(options){return createAccountingSourceTracker(options);}

// Bound the bytes actually read, including an external growth during the await;
// a pre-read stat followed by readFile alone would not enforce this limit.
export async function readShippingHistoryFile(filename,{maxBytes,check,observeBytes=()=>{}}={}){
 if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>16*1024*1024||typeof check!=='function')throw TypeError('Use a bounded original shipment read.');
 check();let file;try{file=await open(filename,'r');check();const info=await file.stat();check();observeBytes(info.size);if(!info.isFile()||info.size>maxBytes)throw changed();const chunks=[];let total=0;for(;;){check();const buffer=Buffer.alloc(Math.min(64*1024,maxBytes-total+1)),{bytesRead}=await file.read(buffer,0,buffer.length,null);check();if(!bytesRead)break;total+=bytesRead;observeBytes(total);if(total>maxBytes){const grown=await file.stat();check();observeBytes(grown.size);throw changed();}chunks.push(buffer.subarray(0,bytesRead));}check();const finalInfo=await file.stat();check();observeBytes(finalInfo.size);if(finalInfo.size!==total)throw changed();return Buffer.concat(chunks,total);}finally{await file?.close();}
}

/** Owns only original selected protected-file proofs and numeric size counters.
 * This exact history projection includes the full original source hash; the
 * narrower accounting shipment projection is deliberately not used here. */
export function captureShippingHistory({tracker,entries,readOriginal,recordFile,recordBytes,maxFileBytes,authorizeNow,maxOriginalBytes=MAX_SHIPPING_HISTORY_ORIGINAL_BYTES}={}){
 if(typeof authorizeNow!=='function')throw TypeError('Shipment history capture needs its original synchronous read authority.');
 if(!Number.isSafeInteger(maxOriginalBytes)||maxOriginalBytes<1||maxOriginalBytes>MAX_SHIPPING_HISTORY_ORIGINAL_BYTES||!recordFile&&typeof recordBytes!=='function')throw TypeError('Use a supported complete-original shipment byte budget.');
 let original;try{original=tracker.capture();}catch(error){if(error.code==='SOURCE_SNAPSHOT_CHANGED')throw changed();throw error;}const files=new Map(),sizes=new Map(),originalSizes=new Map();let bytes=0,originalBytes=0;
 const check=()=>{const result=authorizeNow();if(result!==true){result?.catch?.(()=>{});throw changed();}try{original.assertCurrent();}catch(error){if(error.code==='SOURCE_SNAPSHOT_CHANGED')throw changed();throw error;}return true;};check();
 // Reserve unique complete originals before hashing, cloning or decrypting.
 // Labels/documents omitted by the report projection still consume this budget.
 const measured=id=>{if(recordFile){try{const info=lstatSync(recordFile(id));if(!info.isFile()||info.isSymbolicLink()||!Number.isSafeInteger(info.size)||info.size>maxFileBytes)throw changed();return info.size;}catch(error){if(error.code==='ENOENT')return 0;throw error;}}return recordBytes(id);};
 const reserve=(id,size)=>{if(!Number.isSafeInteger(size)||size<0)throw changed();const previous=originalSizes.get(id)||0;if(originalBytes-previous+size>maxOriginalBytes)throw large();if(originalSizes.has(id)&&size!==previous)throw changed();if(!originalSizes.has(id)){originalSizes.set(id,size);originalBytes+=size;}return size;};
 const refreshSize=id=>reserve(id,measured(id));
 const observed=(id,size)=>{const reserved=originalSizes.get(id)||0;if(originalBytes-reserved+size>maxOriginalBytes)throw large();};
 const bound=(id,record)=>{const size=Buffer.byteLength(JSON.stringify(record)),previous=sizes.get(id)||0;if(!sizes.has(id)&&sizes.size>=MAX_HISTORY_RECORDS||bytes-previous+size>MAX_HISTORY_PROJECTION_BYTES)throw large();bytes+=size-previous;sizes.set(id,size);return record;};
 return Object.freeze({assertCurrent:check,
  assertDeliveryCurrent(){check();try{original.assertDeliveryCurrent();for(const id of originalSizes.keys())refreshSize(id);for(const proof of files.values())proof.assertCurrent();}catch(error){if(error.code==='SOURCE_SNAPSHOT_CHANGED')throw changed();throw error;}return check();},
  async *metadataPages({pageSize=100}={}){if(!Number.isInteger(pageSize)||pageSize<1||pageSize>500)throw TypeError('Use a bounded shipment metadata page.');check();let page=[];for(const row of entries){check();page.push(structuredClone(row));if(page.length===pageSize){yield page;check();page=[];}}if(page.length){yield page;check();}check();},
  async read(id){check();const entry=entries.find(row=>row.id===id);if(!entry)return null;if(!sizes.has(id)&&sizes.size>=MAX_HISTORY_RECORDS)throw large();const reserved=refreshSize(id);files.get(id)?.assertCurrent();const proof=recordFile?createAccountingPublicationGuard({files:[{filename:recordFile(id),maxBytes:Math.min(maxFileBytes,reserved)}]}):null;try{proof?.assertCurrent();const value=await readOriginal(entry,check,{maxBytes:Math.max(1,reserved),observeBytes:size=>observed(id,size)});check();refreshSize(id);proof?.assertCurrent();const projection={...shipmentHistoryProjection(value.record,value.hash),...(entry.storageStatus?{storageStatus:entry.storageStatus}:{})};const result=bound(id,projection);if(proof)files.set(id,proof);check();return result;}catch(error){check();throw error;}}
 });
}

export const memoryHistoryOriginal=record=>({record:structuredClone(record),hash:historyHash(record)});
