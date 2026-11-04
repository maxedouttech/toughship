import {createAccountingPublicationGuard,createAccountingSourceTracker} from './accounting-source-guard.mjs';
import {shipmentHistoryProjection,historyHash,MAX_HISTORY_RECORDS,MAX_HISTORY_PROJECTION_BYTES} from './shipment-history.mjs';
import {open} from 'node:fs/promises';

const changed=()=>Object.assign(new Error('Original shipment history changed. View the current shipping figures before exporting.'),{name:'ShippingOverviewError',code:'SHIPPING_OVERVIEW_SOURCE_CHANGED',status:409});
const large=()=>Object.assign(new Error('Use a shorter date range for this shipment history. Original records were kept.'),{name:'ShippingOverviewError',code:'SHIPPING_OVERVIEW_TOO_LARGE',status:413});
export function createShippingHistoryTracker(options){return createAccountingSourceTracker(options);}

// Bound the bytes actually read, including an external growth during the await;
// a pre-read stat followed by readFile alone would not enforce this limit.
export async function readShippingHistoryFile(filename,{maxBytes,check}={}){
 if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>16*1024*1024||typeof check!=='function')throw TypeError('Use a bounded original shipment read.');
 check();let file;try{file=await open(filename,'r');check();const info=await file.stat();check();if(!info.isFile()||info.size>maxBytes)throw changed();const chunks=[];let total=0;for(;;){check();const buffer=Buffer.alloc(Math.min(64*1024,maxBytes-total+1)),{bytesRead}=await file.read(buffer,0,buffer.length,null);check();if(!bytesRead)break;total+=bytesRead;if(total>maxBytes)throw changed();chunks.push(buffer.subarray(0,bytesRead));}check();return Buffer.concat(chunks,total);}finally{await file?.close();}
}

/** Owns only original selected protected-file proofs and numeric size counters.
 * This exact history projection includes the full original source hash; the
 * narrower accounting shipment projection is deliberately not used here. */
export function captureShippingHistory({tracker,entries,readOriginal,recordFile,maxFileBytes,authorizeNow}={}){
 if(typeof authorizeNow!=='function')throw TypeError('Shipment history capture needs its original synchronous read authority.');
 let original;try{original=tracker.capture();}catch(error){if(error.code==='SOURCE_SNAPSHOT_CHANGED')throw changed();throw error;}const files=new Map(),sizes=new Map();let bytes=0;
 const check=()=>{const result=authorizeNow();if(result!==true){result?.catch?.(()=>{});throw changed();}try{original.assertCurrent();}catch(error){if(error.code==='SOURCE_SNAPSHOT_CHANGED')throw changed();throw error;}return true;};check();
 const bound=(id,record)=>{const size=Buffer.byteLength(JSON.stringify(record)),previous=sizes.get(id)||0;if(!sizes.has(id)&&sizes.size>=MAX_HISTORY_RECORDS||bytes-previous+size>MAX_HISTORY_PROJECTION_BYTES)throw large();bytes+=size-previous;sizes.set(id,size);return record;};
 return Object.freeze({assertCurrent:check,
  assertDeliveryCurrent(){check();try{original.assertDeliveryCurrent();for(const proof of files.values())proof.assertCurrent();}catch(error){if(error.code==='SOURCE_SNAPSHOT_CHANGED')throw changed();throw error;}return check();},
  async *metadataPages({pageSize=100}={}){if(!Number.isInteger(pageSize)||pageSize<1||pageSize>500)throw TypeError('Use a bounded shipment metadata page.');check();let page=[];for(const row of entries){check();page.push(structuredClone(row));if(page.length===pageSize){yield page;check();page=[];}}if(page.length){yield page;check();}check();},
  async read(id){check();const entry=entries.find(row=>row.id===id);if(!entry)return null;if(!sizes.has(id)&&sizes.size>=MAX_HISTORY_RECORDS)throw large();files.get(id)?.assertCurrent();const proof=recordFile?createAccountingPublicationGuard({files:[{filename:recordFile(id),maxBytes:maxFileBytes}]}):null;try{proof?.assertCurrent();const value=await readOriginal(entry,check);check();proof?.assertCurrent();const projection={...shipmentHistoryProjection(value.record,value.hash),...(entry.storageStatus?{storageStatus:entry.storageStatus}:{})};const result=bound(id,projection);if(proof)files.set(id,proof);check();return result;}catch(error){check();throw error;}}
 });
}

export const memoryHistoryOriginal=record=>({record:structuredClone(record),hash:historyHash(record)});
