import {createHash} from 'node:crypto';
import {REGISTER_MAPS,RegisterError,MAX_REGISTER_EVENT_BYTES} from './register.mjs';

export const FINANCIAL_READER_PROTOCOL=1;
export const FINANCIAL_READER_LIMITS=Object.freeze({pageRecords:500,pageBytes:MAX_REGISTER_EVENT_BYTES});
const copy=value=>structuredClone(value),own=(value,key)=>Object.hasOwn(value,key),hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const fail=(code,message,status=409)=>{throw new RegisterError(code,message,status);};
const mapName=value=>{if(!REGISTER_MAPS.includes(value))fail('REGISTER_READER_COLLECTION','Choose a supported financial record collection.',400);return value;};
const recordId=value=>{if(typeof value!=='string'||!UUID.test(value))fail('REGISTER_READER_ID','Choose an original saved record ID.',400);return value.toLowerCase();};
export const financialRecordId=recordId;
function guard(check){if(typeof check!=='function')return;const result=check();if(result===false||result?.then){result?.catch?.(()=>{});fail('REGISTER_READER_ACCESS_CHANGED','The employee, register or access changed while saved records were being read.',401);}}
const FINANCIAL_REQUEST_MAPS=Object.freeze(['sales','refunds','settlements','tillShifts','tillClosures','cashMovements','invoiceStockReservations','invoiceStockReleases','inventoryReceipts','catalogRetirements','catalogImportReceipts','stocktakeReceipts','catalogIdentifierEvents','actionApprovalGrants']);

/** The backend exposes point reads and streamed original rows, never a full
 * historical projection. Returned records remain undecorated original JSON;
 * location/provenance belongs in separate proof metadata, not source digests. */
export function createFinancialReader({head,source,authorizeNow,assertCurrent}={}){
 if(!head||!Number.isSafeInteger(head.sequence)||head.sequence<0||typeof head.hash!=='string'||head.hash!==''&&!/^[a-f0-9]{64}$/.test(head.hash)||!source||typeof source.get!=='function'||typeof source.scan!=='function'||typeof source.has!=='function'||typeof source.working!=='function')throw TypeError('Financial reads need one immutable original head and a bounded source adapter.');
 const captured=copy(head),token=hash(captured);const check=()=>guard(authorizeNow);
 async function get(map,id){map=mapName(map);id=recordId(id);check();const value=await source.get(map,id);check();if(value!==null&&value!==undefined&&(value.id!==id||typeof value!=='object'))fail('REGISTER_READER_ORIGINAL_CHANGED','An original saved record does not match its requested identity. Keep its original store.',503);return value==null?null:copy(value);}
 async function* scan(map,{pageSize=100,pageBytes=FINANCIAL_READER_LIMITS.pageBytes,predicate}={}){
  map=mapName(map);if(!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>FINANCIAL_READER_LIMITS.pageRecords||!Number.isSafeInteger(pageBytes)||pageBytes<1||pageBytes>FINANCIAL_READER_LIMITS.pageBytes||predicate!==undefined&&typeof predicate!=='function')fail('REGISTER_READER_PAGE','Use a supported bounded financial page.',400);let page=[],bytes=2;
  check();for await(const raw of source.scan(map)){check();if(!raw||typeof raw!=='object'||typeof raw.id!=='string'||!UUID.test(raw.id))fail('REGISTER_READER_ORIGINAL_CHANGED','An original saved record has an invalid identity.',503);if(predicate){const selected=predicate(copy(raw));if(selected?.then){selected.catch?.(()=>{});fail('REGISTER_READER_PREDICATE','A streamed financial filter must finish synchronously.',400);}if(!selected)continue;}const length=Buffer.byteLength(JSON.stringify(raw))+1;if(length+2>pageBytes)fail('REGISTER_READER_RECORD_TOO_LARGE','An original record exceeds this page size. Use the original record lookup; nothing was truncated.',413);if(page.length&&(page.length>=pageSize||bytes+length>pageBytes)){check();yield copy(page);check();page=[];bytes=2;}page.push(raw);bytes+=length;}check();if(page.length){check();yield copy(page);check();}check();
 }
 async function count(map,{predicate}={}){let count=0;for await(const page of scan(map,{predicate}))count+=page.length;check();return count;}
 async function find(map,predicate){if(typeof predicate!=='function')throw TypeError('A financial lookup needs an explicit predicate.');let result=null;for await(const page of scan(map,{predicate}))if(page.length){result=page[0];break;}check();return result;}
 return Object.freeze({protocol:FINANCIAL_READER_PROTOCOL,head:Object.freeze(captured),token,
  async has(map){map=mapName(map);check();const value=await source.has(map);check();if(typeof value!=='boolean')fail('REGISTER_READER_SOURCE_INVALID','The original record source returned an invalid family state.',503);return value;},
  get,scan,count,find,
  async working(){check();const value=await source.working();check();if(!value||typeof value!=='object'||Object.keys(value).sort().join(',')!=='catalog,settings'||!value.settings||!value.catalog)fail('REGISTER_READER_SOURCE_INVALID','Current register settings are unavailable.',503);return copy(value);},
  checkAccess:check,checkCurrent(){check();guard(assertCurrent);return true;},
  async requestReceipt(id){id=recordId(id);const records=[];for(const map of FINANCIAL_REQUEST_MAPS){for await(const page of scan(map,{predicate:row=>(row.requestId??row.id)===id}))for(const record of page)records.push({map,record});}for await(const page of scan('stockAdjustments',{predicate:row=>row.auditVersion===1&&row.requestId===id}))for(const record of page)records.push({map:'stockAdjustments',record});check();return {requestId:id,head:copy(captured),records};},
  async cartRequest(cartId,id){const cart=await get('carts',cartId);id=recordId(id);return cart?(cart.requests||[]).find(row=>row.requestId===id)||null:null;},
  async saleRefundTotals(saleId){saleId=recordId(saleId);const sale=await get('sales',saleId);if(!sale)return null;const lines=new Map(sale.lines.map(row=>[row.id,{lineId:row.id,quantity:0,subtotalCents:0,taxCents:0,totalCents:0}]));let count=0,totalCents=0;for await(const page of scan('refunds',{predicate:row=>row.saleId===saleId}))for(const refund of page){count++;totalCents+=refund.totalCents;if(!Number.isSafeInteger(totalCents))fail('REGISTER_READER_LINK_INVALID','Original refund totals exceeded their supported amount.',503);for(const row of refund.lines){const line=lines.get(row.lineId);if(!line)fail('REGISTER_READER_LINK_INVALID','An original refund lost its sale line.',503);for(const key of ['quantity','subtotalCents','taxCents','totalCents']){line[key]+=row[key];if(!Number.isSafeInteger(line[key]))fail('REGISTER_READER_LINK_INVALID','Original refund totals exceeded their supported amount.',503);}}}check();return {saleId,count,totalCents,lines:[...lines.values()]};},
  async *saleRefunds(saleId,options={}){saleId=recordId(saleId);yield*scan('refunds',{...options,predicate:row=>row.saleId===saleId});},
  async *saleFulfillments(saleId,options={}){saleId=recordId(saleId);yield*scan('fulfillments',{...options,predicate:row=>row.saleId===saleId});},
  async inventoryReceipt(receiptId){return get('inventoryReceipts',receiptId);},
  async invoiceStock(invoiceId){invoiceId=recordId(invoiceId);return {reservation:await get('invoiceStockReservations',invoiceId),release:await get('invoiceStockReleases',invoiceId)};},
  async *stockMovementIds(itemId){itemId=recordId(itemId);let input;if(typeof source.stockMovementIds==='function')input=source.stockMovementIds(itemId);else{const ids=[];for await(const rows of scan('stockAdjustments',{predicate:row=>row.itemId===itemId}))ids.push(...rows.map(row=>row.id));input=ids.sort();}let page=[],previous='';for await(const id of input){check();if(typeof id!=='string'||!UUID.test(id)||previous&&id<=previous)fail('REGISTER_READER_LINK_INVALID','Original stock-movement identities are repeated or out of order.',503);previous=id;page.push(id);if(page.length>=FINANCIAL_READER_LIMITS.pageRecords){yield page;check();page=[];}}check();if(page.length){check();yield page;check();}check();},
 });
}

/** v1-v3 store state is already immutable-by-replacement inside its write queue.
 * Retain that private captured reference; do not clone a second full projection.
 * Future cold sources implement the same get/scan contract without this adapter. */
export function createLegacyFinancialReader({state,head={sequence:0,hash:''},authorizeNow,assertCurrent}={}){
 if(!state||typeof state!=='object'||!state.catalog||!state.settings)throw TypeError('Legacy financial reads require a validated original snapshot.');
 return createFinancialReader({head,authorizeNow,assertCurrent,source:{has:map=>own(state,map),get:(map,id)=>state[map]?.[id]??null,async *scan(map){const values=state[map];if(values)for(const id in values)if(own(values,id))yield values[id];},async *stockMovementIds(itemId){for(const id of Object.keys(state.stockAdjustments||{}).filter(id=>state.stockAdjustments[id].itemId===itemId).sort())yield id;},working:()=>({settings:state.settings,catalog:state.catalog})}});
}

export async function openFinancialReader(register,options={}){
 if(typeof register?.financialSnapshot==='function')return register.financialSnapshot(options);
 // Explicit pre-reader/test adapters remain supported only for the existing
 // v1-v3 full projection. An activated cold store must never use this fallback.
 if(typeof register?.read!=='function'||register.financialColdStateAvailable===true)fail('REGISTER_COLD_READER_REQUIRED','This register requires its supported financial reader. Original records were kept.',503);
 const state=register.read();return createLegacyFinancialReader({state,head:{sequence:0,hash:hash(state)},...options});
}
