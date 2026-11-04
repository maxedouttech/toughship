// A scan is accepted only from the barcode box or an explicitly configured
// prefix. Keystroke speed is deliberately irrelevant to payment and scanning.
export const REGISTER_SCAN_LIMIT=100;
export function scanQueueBinding({cartId,stationId,staffId,signInKey}){return JSON.stringify([cartId||null,stationId||null,staffId||null,signInKey||null]);}
export function createScanQueue(binding){return {version:1,binding,entries:[],accepted:0,saved:0,rejected:0,lastSaved:null,pause:null};}
export function scanQueueCounts(queue){const entries=queue?.entries||[];return {accepted:queue?.accepted||0,saved:queue?.saved||0,pending:entries.filter(e=>['pending','saving','uncertain'].includes(e.status)).length,failed:entries.filter(e=>e.status==='failed').length,rejected:queue?.rejected||0};}
export function acceptScan(queue,{requestId,barcode,itemId,name,unitsPerScan=1,scan=null},limit=REGISTER_SCAN_LIMIT){
 if(!Number.isSafeInteger(unitsPerScan)||unitsPerScan<1||unitsPerScan>1000)throw Error('Review the individual units in this barcode before scanning.');
 if(queue.entries.length>=limit){queue.rejected++;return {accepted:false,reason:'full'};}
 if(!requestId||queue.entries.some(entry=>entry.requestId===requestId))throw Error('Each scan needs its own request identifier.');
 const entry={requestId,barcode,itemId:itemId||null,name:name||barcode,unitsPerScan,scan,status:itemId?'pending':'failed',error:itemId?null:'No item has this barcode. Find the item or add its barcode in Items & stock.'};
 queue.entries.push(entry);queue.accepted++;return {accepted:true,entry};
}
export function savedScan(queue,entry,record){
 if(!(record.requests||[]).some(saved=>saved.requestId===entry.requestId))throw Error('The saved sale did not acknowledge this scan.');
 const index=queue.entries.indexOf(entry);if(index<0)return false;
 queue.entries.splice(index,1);queue.saved++;queue.lastSaved={name:entry.name,barcode:entry.barcode,requestId:entry.requestId,totalCents:record.totalCents};return true;
}
export function queuedScansBlockPayment(queue){return !!queue?.entries.length;}
export function scanContextMatches(queue,binding){return queue?.binding===binding;}
export function scanRecoveryState(entry,record){
 if((record.requests||[]).some(saved=>saved.requestId===entry.requestId))return 'saved';
 if(record.status!=='open')return 'closed';
 return 'unconfirmed';
}
