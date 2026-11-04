import {RegisterError,bindRegisterReadAccess,MAX_REGISTER_EVENT_BYTES} from './register.mjs';
import {openFinancialReader,financialRecordId} from './financial-reader.mjs';

const copy=value=>structuredClone(value),bytes=value=>Buffer.byteLength(JSON.stringify(value));
const fail=(code,message,status=400)=>{throw new RegisterError(code,message,status);};
export const FINANCIAL_QUERY_LIMITS=Object.freeze({bytes:MAX_REGISTER_EVENT_BYTES,refundPage:100,refundPageMax:500,stationsBytes:64*1024});
function number(value,fallback,max,label){if(value===undefined)return fallback;if(!Number.isSafeInteger(value)||value<0||value>max)fail('REGISTER_READER_PAGE','Choose a valid '+label+'.');return value;}
function synchronous(check){const result=check?.();if(result===false||result?.then){result?.catch?.(()=>{});fail('REGISTER_READER_ACCESS_CHANGED','Access changed while the original receipt was being read.',401);}}
async function capture(register,options){
 const access=bindRegisterReadAccess(options.session,options.permission||'counter'),check=()=>{access.check();synchronous(options.authorizeNow);return true;};check();const reader=options.reader||await openFinancialReader(register,{...options,session:access.session,authorizeNow:check});check();return {reader,station:access.station,check};
}
function selection(value,station){if(value==='current')return station.stationId;if(['all','unassigned'].includes(value))return value;return financialRecordId(value);}
const matches=(record,filter)=>filter==='all'||(filter==='unassigned'?record.stationId===undefined:record.stationId===filter);
async function stations(reader,station){
 const rows=new Map();let used=2;const add=(id,name)=>{const row={id,name};used+=bytes(row)+1-(rows.has(id)?bytes(rows.get(id))+1:0);if(used>FINANCIAL_QUERY_LIMITS.stationsBytes)fail('REGISTER_READER_STATIONS_LIMIT','Saved register names exceed this view’s supported size. Original records were kept; ask the owner for a storage review.',413);rows.set(id,row);};for(const name of ['carts','sales','refunds','tillShifts','cashMovements','settlements'])for await(const page of reader.scan(name))for(const record of page)add(record.stationId||'unassigned',record.stationName||'Before register setup');
 add(station.stationId,station.stationName);return [...rows.values()];
}
async function saleReceipt(reader,id,{refundOffset=0,refundLimit=FINANCIAL_QUERY_LIMITS.refundPage,pageBytes=FINANCIAL_QUERY_LIMITS.bytes}={}){
 id=financialRecordId(id);refundOffset=number(refundOffset,0,1000000,'refund page');refundLimit=number(refundLimit,100,500,'refund page size');pageBytes=number(pageBytes,FINANCIAL_QUERY_LIMITS.bytes,FINANCIAL_QUERY_LIMITS.bytes,'receipt page size');if(!refundLimit||!pageBytes)fail('REGISTER_READER_PAGE','Choose a receipt page size greater than zero.');
 const sale=await reader.get('sales',id);if(!sale)fail('REGISTER_SALE_NOT_FOUND','This saved receipt was not found.',404);const fulfillments=[];let fulfillmentBytes=0;for await(const page of reader.saleFulfillments(id))for(const row of page){fulfillmentBytes+=bytes(row)+1;if(fulfillmentBytes>pageBytes)fail('REGISTER_READER_RECEIPT_TOO_LARGE','This original receipt exceeds the supported view size. Keep its original records and ask the owner for review.',413);fulfillments.push(row);}
 const result={...sale,saleId:sale.id,refunds:[],fulfillments},lineTotals=new Map(sale.lines.map(row=>[row.id,{lineId:row.id,quantity:0,subtotalCents:0,taxCents:0,totalCents:0}]));let used=bytes(result)+32*1024,count=0,totalCents=0,pageFull=false;
 if(used>pageBytes)fail('REGISTER_READER_RECEIPT_TOO_LARGE','This original receipt exceeds the supported view size. Keep its original records and ask the owner for review.',413);
 for await(const page of reader.saleRefunds(id))for(const refund of page){
  count++;totalCents+=refund.totalCents;if(!Number.isSafeInteger(totalCents))fail('REGISTER_READER_LINK_INVALID','Saved refund totals need review.',503);
  for(const row of refund.lines){const line=lineTotals.get(row.lineId);if(!line)fail('REGISTER_READER_LINK_INVALID','A saved refund lost its original sale line.',503);for(const key of ['quantity','subtotalCents','taxCents','totalCents']){line[key]+=row[key];if(!Number.isSafeInteger(line[key]))fail('REGISTER_READER_LINK_INVALID','Saved refund totals need review.',503);}}
  if(count<=refundOffset||pageFull)continue;const size=bytes(refund)+1;if(result.refunds.length>=refundLimit||used+size>pageBytes){if(!result.refunds.length)fail('REGISTER_READER_RECORD_TOO_LARGE','An original refund exceeds this receipt page size. Open its original result; nothing was truncated.',413);pageFull=true;continue;}result.refunds.push(refund);used+=size;
 }
 const next=refundOffset+result.refunds.length;if(refundOffset||next<count){result.refundSummary={count,totalCents,lines:[...lineTotals.values()]};result.refundPage={offset:refundOffset,limit:refundLimit,total:count,hasMore:next<count,nextOffset:next<count?next:null,sourceHead:reader.token};}
 if(bytes(result)>pageBytes)fail('REGISTER_READER_RECEIPT_TOO_LARGE','This original receipt exceeds the supported view size. Keep its original records and ask the owner for review.',413);reader.checkAccess();return result;
}
export async function readSaleReceipt(register,id,options={}){const scope=await capture(register,options);if(options.refundHead!==undefined&&options.refundHead!==scope.reader.token)fail('REGISTER_READER_SOURCE_CHANGED','Saved receipts changed. Reopen this receipt before loading another refund page.',409);const result=await saleReceipt(scope.reader,id,options);scope.check();return result;}
export async function readSales(register,input={},options={}){
 const scope=await capture(register,options),stationFilter=selection(input.stationId??'all',scope.station),limit=number(input.limit,100,500,'receipt list limit');if(!limit)fail('REGISTER_INVALID','Choose a receipt list limit up to 500.');let query=input.query??'';if(typeof query!=='string'||query.length>100||/[\u0000-\u001f\u007f-\u009f<>]/.test(query))fail('REGISTER_INVALID','Enter a short plain-text receipt search.');query=query.trim().normalize('NFC').toLowerCase();const selected=[];let total=0;
 for await(const page of scope.reader.scan('sales',{predicate:sale=>matches(sale,stationFilter)&&(!query||[sale.id,sale.receiptNumber].join(' ').toLowerCase().includes(query))}))for(const sale of page){total++;selected.push({id:sale.id,createdAt:sale.createdAt});selected.sort((a,b)=>b.createdAt-a.createdAt);if(selected.length>limit)selected.pop();}
 const result={stationFilter,stations:await stations(scope.reader,scope.station),sales:[]};let used=bytes(result)+1024;for(const row of selected){const value=await saleReceipt(scope.reader,row.id),size=bytes(value)+1;if(used+size>FINANCIAL_QUERY_LIMITS.bytes){if(!result.sales.length)fail('REGISTER_READER_RECEIPT_TOO_LARGE','This saved receipt needs a direct receipt view. Search its receipt number and ask the owner for review.',413);break;}result.sales.push(value);used+=size;}
 if(result.sales.length<Math.min(limit,total))Object.assign(result,{hasMore:true,notice:'These are the latest receipts that fit this view. Search the printed receipt number to open another saved sale.'});scope.check();return result;
}
export async function readOriginalRefund(register,{saleId,requestId},options={}){
 saleId=financialRecordId(saleId);requestId=financialRecordId(requestId);const scope=await capture(register,options);if(!await scope.reader.get('sales',saleId))fail('REGISTER_SALE_NOT_FOUND','This saved receipt was not found.',404);let found=null;for await(const page of scope.reader.scan('refunds',{predicate:row=>row.saleId===saleId&&row.requestId===requestId}))for(const row of page){if(found)fail('REGISTER_READER_LINK_INVALID','This refund request has more than one original result. Keep the original receipt for owner review.',503);found=row;}scope.check();return found?copy(found):null;
}
