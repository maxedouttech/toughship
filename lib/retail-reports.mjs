import {allCatalogItems} from './catalog-lifecycle.mjs';
import {createHash} from 'node:crypto';
import {accountingCsv,accountingMoney} from './accounting-export-format.mjs';

export const RETAIL_REPORT_KINDS=Object.freeze(['overview','items','item','stock','movements','daily','categories','registers','payments','refunds']);
export const RETAIL_REPORT_MAX_DAYS=3660;
export const RETAIL_REPORT_MAX_CSV_BYTES=32*1024*1024;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const CATEGORIES={products:'Products',packing:'Packing',postage:'Shipping',services:'Other services'};
const rows=value=>Object.values(value||{});
const inventoryId=line=>line?.itemId||line?.packingStockItemId||null;
export class RetailReportError extends Error{constructor(code,message,status=400){super(message);this.name='RetailReportError';this.code=code;this.status=status;}}
const fail=(code,message,status)=>{throw new RetailReportError(code,message,status);};
const sourceFail=()=>fail('RETAIL_REPORT_SOURCE_INVALID','A saved sales or stock record needs owner review before this report can be shown.',409);
function amount(value){if(!Number.isSafeInteger(value)||value<0)sourceFail();return value;}
function count(value){if(!Number.isSafeInteger(value)||value<1)sourceFail();return value;}
function add(a,b){const value=a+b;if(!Number.isSafeInteger(value))fail('RETAIL_REPORT_TOO_LARGE','Choose a smaller report range.',413);return value;}
function total(values){return values.reduce(add,0);}
function paymentRows(){return new Map(['cash','check','card'].map(method=>[method,{method,collectedCents:0,refundedCents:0,netCollectedCents:0,salesCount:0,refundCount:0}]));}
function addSalePayment(payments,sale){
 const payment=sale.payment,applied=[['cash',amount(payment?.cashAppliedCents)],['check',amount(payment?.checkAppliedCents)],['card',amount(payment?.cardAppliedCents??0)]];
 if(total(applied.map(([,value])=>value))!==sale.totalCents)sourceFail();
 for(const [method,value] of applied)if(value){const row=payments.get(method);row.collectedCents=add(row.collectedCents,value);row.salesCount++;}
}
function finishPaymentRows(payments,expected){
 const result=[...payments.values()].filter(row=>row.method!=='card'||row.salesCount||row.refundCount).map(row=>({...row,netCollectedCents:row.collectedCents-row.refundedCents}));
 if(total(result.map(row=>row.netCollectedCents))!==expected)sourceFail();
 return result;
}
function date(value){if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value+'T00:00:00Z'))||new Date(value+'T00:00:00Z').toISOString().slice(0,10)!==value)fail('RETAIL_REPORT_DATE_INVALID','Choose valid first and last dates.');return value;}
function id(value,label='item'){if(typeof value!=='string'||!UUID.test(value))fail('RETAIL_REPORT_FILTER_INVALID','Choose a saved '+label+' from the list.');return value.toLowerCase();}
function integer(value,fallback,max,label){if(value===undefined)return fallback;if(typeof value!=='string'||!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value))||Number(value)>max)fail('RETAIL_REPORT_FILTER_INVALID','Choose a valid '+label+'.');return Number(value);}
function calendar(timeZone,maxEntries=Infinity){let format;try{format=new Intl.DateTimeFormat('en-US',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'});format.format(new Date(0));}catch{fail('RETAIL_REPORT_TIME_ZONE','Review the store time zone before opening reports.',409);}const cache=new Map();return value=>{const instant=typeof value==='number'?value:Date.parse(value);if(!Number.isSafeInteger(instant)||instant<0)sourceFail();if(!cache.has(instant)){if(cache.size>=maxEntries)cache.delete(cache.keys().next().value);const parts=format.formatToParts(new Date(instant));cache.set(instant,['year','month','day'].map(name=>parts.find(part=>part.type===name).value).join('-'));}return cache.get(instant);};}
const stationId=record=>record.stationId||'unassigned';
const stationName=record=>record.stationName||'Before register setup';
const stationMatches=(record,filter)=>filter==='all'||stationId(record)===filter;
const metrics=()=>({salesCount:0,refundCount:0,unitsSold:0,unitsRefunded:0,netUnits:0,grossBeforeDiscountCents:0,discountCents:0,refundDiscountCents:0,netDiscountCents:0,soldSubtotalCents:0,refundedSubtotalCents:0,netSalesCents:0,soldTaxCents:0,refundedTaxCents:0,netTaxCents:0,collectedCents:0,refundedCents:0,netCollectedCents:0});
function finishMetric(value){value.netUnits=value.unitsSold-value.unitsRefunded;value.netDiscountCents=value.discountCents-value.refundDiscountCents;value.netSalesCents=value.soldSubtotalCents-value.refundedSubtotalCents;value.netTaxCents=value.soldTaxCents-value.refundedTaxCents;value.netCollectedCents=value.collectedCents-value.refundedCents;return value;}
function addEvent(target,event){const sale=event.type==='sale';target[sale?'unitsSold':'unitsRefunded']=add(target[sale?'unitsSold':'unitsRefunded'],event.quantity);target[sale?'discountCents':'refundDiscountCents']=add(target[sale?'discountCents':'refundDiscountCents'],event.discountCents);target[sale?'soldSubtotalCents':'refundedSubtotalCents']=add(target[sale?'soldSubtotalCents':'refundedSubtotalCents'],event.subtotalCents);target[sale?'soldTaxCents':'refundedTaxCents']=add(target[sale?'soldTaxCents':'refundedTaxCents'],event.taxCents);target[sale?'collectedCents':'refundedCents']=add(target[sale?'collectedCents':'refundedCents'],event.totalCents);if(sale)target.grossBeforeDiscountCents=add(target.grossBeforeDiscountCents,add(event.subtotalCents,event.discountCents));}
function summary(events){const value=metrics(),sales=new Set(),refunds=new Set();for(const event of events){addEvent(value,event);(event.type==='sale'?sales:refunds).add(event.type==='sale'?event.saleId:event.refundId);}value.salesCount=sales.size;value.refundCount=refunds.size;return finishMetric(value);}
function grouped(events,keyFor,baseFor){const result=new Map();for(const event of events){const key=keyFor(event);let entry=result.get(key);if(!entry){entry={...baseFor(event),...metrics(),saleIds:new Set(),refundIds:new Set()};result.set(key,entry);}addEvent(entry,event);(event.type==='sale'?entry.saleIds:entry.refundIds).add(event.type==='sale'?event.saleId:event.refundId);}return [...result.values()].map(({saleIds,refundIds,...value})=>finishMetric({...value,salesCount:saleIds.size,refundCount:refundIds.size}));}
function itemView(item,retailCategories){return {id:item.id,name:item.name,barcode:item.barcode||'',category:item.category,retailCategoryId:item.retailCategoryId||null,retailCategoryName:retailCategories.find(value=>value.id===item.retailCategoryId)?.name||'Uncategorized',active:item.active===true,trackStock:item.trackStock===true,historicalOnly:item.historicalOnly===true,retired:item.retired===true,stockQuantity:item.trackStock===true||item.retired&&item.stockQuantity>0?item.stockQuantity:null,reorderPoint:item.trackStock===true?item.reorderPoint:null,lowStock:item.active===true&&item.trackStock===true&&item.stockQuantity<=item.reorderPoint,unitPriceCents:item.historicalOnly?null:item.unitPriceCents,currentUnitCostCents:null,currentStockValueCents:null};}
function lineMoney(line){const subtotalCents=amount(line.subtotalCents),taxCents=amount(line.taxCents),totalCents=amount(line.totalCents),quantity=count(line.quantity);if(add(subtotalCents,taxCents)!==totalCents)sourceFail();return {quantity,subtotalCents,taxCents,totalCents};}
function recordMoney(record){if(total((record.lines||[]).map(value=>amount(value.subtotalCents)))!==amount(record.subtotalCents)||total(record.lines.map(value=>amount(value.taxCents)))!==amount(record.taxCents)||add(record.subtotalCents,record.taxCents)!==amount(record.totalCents))sourceFail();}
function saleDiscount(line,quantity=line.quantity){const unit=line.unitDiscountCents??line.discount?.unitDiscountCents??0;amount(unit);const value=unit*quantity;if(!Number.isSafeInteger(value))sourceFail();return value;}
function outputRow(event){return {type:event.type,at:event.at,localDate:event.localDate,saleId:event.saleId,refundId:event.refundId,receiptNumber:event.receiptNumber,stationId:event.stationId,stationName:event.stationName,nameAtSale:event.nameAtSale,quantity:event.quantity,subtotalCents:event.subtotalCents,taxCents:event.taxCents,totalCents:event.totalCents,discountCents:event.discountCents};}

export function parseRetailReportFilters(input={},options={}){
 const allowed=new Set(['kind','from','to','stationId','itemId','offset','limit','format','captureFingerprint','lowStockOnly']);if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!allowed.has(key)))fail('RETAIL_REPORT_FILTER_INVALID','Use only the report filters shown on screen.');
 const timeZone=options.timeZone||'America/Los_Angeles',localDate=calendar(timeZone,options.calendarCacheLimit??Infinity),capturedAt=options.capturedAt??Date.now(),today=localDate(capturedAt),kind=input.kind??'overview';if(!RETAIL_REPORT_KINDS.includes(kind))fail('RETAIL_REPORT_KIND_INVALID','Choose one of the available reports.');
 const from=date(input.from??today),to=date(input.to??today);if(from>to||(Date.parse(to)-Date.parse(from))/86400000>=RETAIL_REPORT_MAX_DAYS)fail('RETAIL_REPORT_DATE_RANGE','Choose dates in order, no more than ten years apart.');
 let filter=input.stationId??'all';if(filter==='current')filter=options.station?.id||'00000000-0000-4000-8000-000000000001';if(!['all','unassigned'].includes(filter))filter=id(filter,'register');
 const itemId=input.itemId===undefined?null:id(input.itemId);if(kind==='item'&&!itemId)fail('RETAIL_REPORT_ITEM_REQUIRED','Choose the retail item you want to see.');
 const offset=integer(input.offset,0,1000000,'page'),limit=integer(input.limit,100,500,'page size');if(limit<1)fail('RETAIL_REPORT_FILTER_INVALID','Choose a page size greater than zero.');if(input.lowStockOnly!==undefined&&!['0','1'].includes(input.lowStockOnly))fail('RETAIL_REPORT_FILTER_INVALID','Choose All stock or Low stock.');const lowStockOnly=input.lowStockOnly==='1';
 if(input.format!==undefined&&!['json','csv'].includes(input.format))fail('RETAIL_REPORT_FORMAT_INVALID','Choose the on-screen report or spreadsheet download.');
 if(input.captureFingerprint!==undefined&&!/^[a-f0-9]{64}$/.test(input.captureFingerprint))fail('RETAIL_REPORT_FILTER_INVALID','Refresh the report before downloading.');
 return {timeZone,localDate,capturedAt,today,kind,from,to,filter,itemId,offset,limit,lowStockOnly};
}
export const retailReportMath=Object.freeze({amount,count,add,total,paymentRows,addSalePayment,finishPaymentRows,inventoryId,stationId,stationName,stationMatches,metrics,finishMetric,addEvent,itemView,lineMoney,recordMoney,saleDiscount,outputRow,sourceFail,fail,categories:Object.freeze({...CATEGORIES})});

export function retailReportNotices(kind){const notices=['Sales are saved register receipts. Refunds use the date and register where the refund was recorded. Amounts exclude unfinished sales.','Sales and refunded sales are before tax; collected and refunded totals include the recorded tax. Historical profit is not calculated.'];
 if(kind==='items'||kind==='item')notices.push('Items are linked by their saved item ID, including renamed and inactive items. The table shows the current name; item details retain the name on the original receipt. Linked packing charges count against their original stock item and use the packing price actually charged.');
 if(kind==='stock')notices.push('This is current shared stock at the time shown, including inactive items. Dates and sale-register filters do not create a historical stock count.');
 if(kind==='movements')notices.push('Stock changes without a recorded register remain unassigned. Sale and refund quantities are linked to their original stock movements.');
 if(kind==='categories')notices.push('Retail sales use the item’s current store category, which may have been renamed or changed. Other charges use their recorded item type.');
 return notices;
}

export function buildRetailReport(state,input={},options={}){
 const {timeZone,localDate,capturedAt,today,kind,from,to,filter,itemId,offset,limit,lowStockOnly}=parseRetailReportFilters(input,options);
 const items=allCatalogItems(state),retailCategories=state.catalog?.retailCategories||[],itemMap=new Map(items.map(item=>[item.id,item])),allSales=new Map(rows(state.sales).map(sale=>[sale.id,sale])),historicalItems=new Map();
 for(const sale of allSales.values())for(const line of sale.lines||[]){const savedItemId=inventoryId(line);if(savedItemId&&!itemMap.has(savedItemId)){const previous=historicalItems.get(savedItemId);if(!previous||sale.createdAt>previous.at||sale.createdAt===previous.at&&sale.id>previous.saleId)historicalItems.set(savedItemId,{id:savedItemId,name:line.name,category:line.category,active:false,trackStock:false,historicalOnly:true,at:sale.createdAt,saleId:sale.id});}}
 const selected=itemId?(itemMap.get(itemId)||historicalItems.get(itemId)):null;
 if(itemId&&!selected)fail('RETAIL_REPORT_ITEM_NOT_FOUND','This saved item was not found. Choose it again from Items & stock.',404);
 const stations=new Map();for(const list of [rows(state.sales),rows(state.refunds),rows(state.tillShifts),rows(state.cashMovements),rows(state.stockAdjustments).filter(move=>move.auditVersion===1)])for(const record of list)stations.set(stationId(record),{id:stationId(record),name:stationName(record)});if(options.station)stations.set(options.station.id,{id:options.station.id,name:options.station.name});
 const inRange=at=>{const day=localDate(at);return day>=from&&day<=to;},events=[],salesInRange=[],refundsInRange=[];
 for(const sale of allSales.values()){
  if(sale.status!=='paid')sourceFail();if(!Array.isArray(sale.lines)||!sale.lines.length)sourceFail();recordMoney(sale);
  const lineIds=new Set();for(const line of sale.lines){if(lineIds.has(line.id))sourceFail();lineIds.add(line.id);lineMoney(line);}
  if(!inRange(sale.createdAt)||!stationMatches(sale,filter))continue;salesInRange.push(sale);
  for(const line of sale.lines){if(itemId&&inventoryId(line)!==itemId)continue;const money=lineMoney(line);events.push({type:'sale',at:sale.createdAt,localDate:localDate(sale.createdAt),saleId:sale.id,refundId:null,receiptNumber:sale.receiptNumber,stationId:stationId(sale),stationName:stationName(sale),itemId:inventoryId(line),category:line.category,nameAtSale:line.name,discountCents:saleDiscount(line),...money});}
 }
 const refundQuantities=new Map(),refundTax=new Map();
 for(const refund of rows(state.refunds)){
  const sale=allSales.get(refund.saleId);if(!sale||!Array.isArray(refund.lines)||!refund.lines.length)sourceFail();recordMoney(refund);const included=inRange(refund.createdAt)&&stationMatches(refund,filter);if(included)refundsInRange.push(refund);
  const used=new Set();for(const line of refund.lines){const original=sale.lines.find(value=>value.id===line.lineId);if(!original||used.has(line.lineId))sourceFail();used.add(line.lineId);const money=lineMoney(line),key=sale.id+':'+line.lineId,refunded=add(refundQuantities.get(key)||0,money.quantity),taxThrough=add(refundTax.get(key)||0,money.taxCents);if(refunded>original.quantity||taxThrough>original.taxCents||refunded===original.quantity&&taxThrough!==original.taxCents||money.subtotalCents!==original.unitPriceCents*money.quantity)sourceFail();refundQuantities.set(key,refunded);refundTax.set(key,taxThrough);if(!included||itemId&&inventoryId(original)!==itemId)continue;events.push({type:'refund',at:refund.createdAt,localDate:localDate(refund.createdAt),saleId:sale.id,refundId:refund.id,receiptNumber:sale.receiptNumber,stationId:stationId(refund),stationName:stationName(refund),itemId:inventoryId(original),category:original.category,nameAtSale:original.name,discountCents:saleDiscount(original,money.quantity),...money});}
 }
 const retailEvents=events.filter(event=>event.itemId),scoped=['items','item'].includes(kind)?retailEvents:events,reportSummary=summary(scoped),catalogView=items.map(item=>itemView(item,retailCategories)),sortedEvents=[...scoped].sort((a,b)=>b.at-a.at||(a.refundId||a.saleId).localeCompare(b.refundId||b.saleId));
 let reportRows;
 if(kind==='overview'||kind==='daily')reportRows=grouped(scoped,event=>event.localDate,event=>({date:event.localDate})).sort((a,b)=>a.date.localeCompare(b.date));
 if(kind==='items')reportRows=grouped(retailEvents,event=>event.itemId,event=>{const current=itemMap.get(event.itemId);return {id:event.itemId,name:current?.name||event.nameAtSale,barcode:current?.barcode||'',category:current?.category||event.category,retailCategoryName:retailCategories.find(row=>row.id===current?.retailCategoryId)?.name||'Uncategorized'};}).sort((a,b)=>b.netSalesCents-a.netSalesCents||a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
 if(kind==='item')reportRows=sortedEvents.map(outputRow);
 if(kind==='categories'){const group=event=>{const current=event.itemId&&itemMap.get(event.itemId),retail=current?.retailCategoryId&&retailCategories.find(value=>value.id===current.retailCategoryId);return retail?{id:'retail:'+retail.id,name:retail.name}:event.itemId?{id:'retail:uncategorized',name:'Retail items without a category'}:{id:'type:'+event.category,name:CATEGORIES[event.category]||event.category};};reportRows=grouped(scoped,event=>group(event).id,event=>group(event)).sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));}
 if(kind==='registers')reportRows=grouped(scoped,event=>event.stationId,event=>({id:event.stationId,name:stations.get(event.stationId)?.name||event.stationName})).sort((a,b)=>a.name.localeCompare(b.name));
 if(kind==='payments'){
  if(itemId)fail('RETAIL_REPORT_FILTER_INVALID','Use the item sales report for one item; payment methods apply to a whole receipt.');
  const payments=paymentRows();
  for(const sale of salesInRange)addSalePayment(payments,sale);
  for(const refund of refundsInRange){const row=payments.get(refund.method);if(!row)sourceFail();row.refundedCents=add(row.refundedCents,refund.totalCents);row.refundCount++;}
  reportRows=finishPaymentRows(payments,reportSummary.netCollectedCents);
 }
 if(kind==='refunds')reportRows=refundsInRange.map(refund=>{const lines=itemId?refund.lines.filter(line=>inventoryId(allSales.get(refund.saleId).lines.find(value=>value.id===line.lineId))===itemId):refund.lines;return {refundId:refund.id,saleId:refund.saleId,receiptNumber:refund.receiptNumber,at:refund.createdAt,localDate:localDate(refund.createdAt),stationId:stationId(refund),stationName:stationName(refund),method:refund.method,reason:refund.reason,quantity:total(lines.map(line=>line.quantity)),subtotalCents:total(lines.map(line=>line.subtotalCents)),taxCents:total(lines.map(line=>line.taxCents)),totalCents:total(lines.map(line=>line.totalCents))};}).filter(value=>value.quantity>0).sort((a,b)=>b.at-a.at||a.refundId.localeCompare(b.refundId));
 if(kind==='stock')reportRows=catalogView.filter(item=>(!itemId||item.id===itemId)&&(!lowStockOnly||item.lowStock)).sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
 if(kind==='movements'){
  const sourceFor=move=>move.auditVersion===1?move:move.kind==='sale'?state.sales?.[move.reference]:move.kind==='refund'?state.refunds?.[move.reference]:move.kind==='purchase_receipt'?state.inventoryReceipts?.[move.reference]:move.kind==='invoice_issue'?state.invoiceStockReservations?.[move.reference]:move.kind==='invoice_void'?state.invoiceStockReleases?.[move.reference]:null;
  reportRows=rows(state.stockAdjustments).filter(move=>{if(!Number.isSafeInteger(move.delta)||move.auditVersion===1&&(!Number.isSafeInteger(move.previousQuantity)||!Number.isSafeInteger(move.quantity)||move.delta!==move.quantity-move.previousQuantity))sourceFail();return (!itemId||move.itemId===itemId)&&inRange(move.at)&&stationMatches(sourceFor(move)||{},filter);}).map(move=>{const item=itemMap.get(move.itemId)||historicalItems.get(move.itemId),source=sourceFor(move)||{};return {id:move.id,itemId:move.itemId,name:item?.name||'Saved item',barcode:item?.barcode||'',at:move.at,localDate:localDate(move.at),quantityDelta:move.delta,kind:move.kind,reference:move.reference,stationId:stationId(source),stationName:source.stationName||'Register not recorded',previousQuantity:move.auditVersion===1?move.previousQuantity:null,quantity:move.auditVersion===1?move.quantity:null,reason:move.auditVersion===1?move.reason:'',employeeName:source.actor?.name||'',operation:move.auditVersion===1?move.operation:''};}).sort((a,b)=>b.at-a.at||a.id.localeCompare(b.id));
 }
 const selectedStock=kind==='stock'?reportRows:catalogView.filter(item=>!itemId||item.id===itemId);reportSummary.inventoryItemCount=selectedStock.length;reportSummary.trackedItemCount=selectedStock.filter(item=>Number.isSafeInteger(item.stockQuantity)).length;reportSummary.lowStockItemCount=selectedStock.filter(item=>item.lowStock).length;reportSummary.inventoryUnits=total(selectedStock.filter(item=>Number.isSafeInteger(item.stockQuantity)).map(item=>item.stockQuantity));reportSummary.currentStockValueCents=null;reportSummary.unknownCostItemCount=null;
 const filters={from,to,stationId:filter,itemId,offset,limit,lowStockOnly},notices=retailReportNotices(kind);
 const descriptor=selected?itemView(selected,retailCategories):null,stationRows=[...stations.values()].sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id)),hashInput={kind,timeZone,businessName:options.businessName||'ShipSimple',filters:{from,to,stationId:filter,itemId,lowStockOnly},summary:reportSummary,rows:reportRows,item:descriptor,stations:stationRows},captureFingerprint=createHash('sha256').update(JSON.stringify(hashInput)).digest('hex');
 if(input.captureFingerprint&&input.captureFingerprint!==captureFingerprint)fail('RETAIL_REPORT_CHANGED','The saved records changed. Refresh the report before downloading or changing pages.',409);
 if(input.format==='csv'&&!input.captureFingerprint)fail('RETAIL_REPORT_REVIEW_REQUIRED','Open the report first, then download its spreadsheet.',409);
 const result={version:1,kind,capturedAt,today,timeZone,businessName:options.businessName||'ShipSimple',maxDays:RETAIL_REPORT_MAX_DAYS,filters,stations:stationRows,summary:reportSummary,rows:reportRows.slice(offset,offset+limit),rowCount:reportRows.length,hasMore:offset+limit<reportRows.length,item:descriptor,notices,costBasis:'not_reported',captureFingerprint};
 if(input.format==='csv'){const bytes=retailReportCsv({...result,rows:reportRows});if(bytes.length>RETAIL_REPORT_MAX_CSV_BYTES)fail('RETAIL_REPORT_TOO_LARGE','This download is too large. Choose a shorter date range or one item.',413);result.csv=bytes.toString('utf8');result.filename=`ShipSimple-${kind}-${from}-to-${to}.csv`;}
 return result;
}

const METRIC_COLUMNS=['salesCount','refundCount','unitsSold','unitsRefunded','netUnits','grossBeforeDiscountCents','discountCents','refundDiscountCents','netDiscountCents','soldSubtotalCents','refundedSubtotalCents','netSalesCents','soldTaxCents','refundedTaxCents','netTaxCents','collectedCents','refundedCents','netCollectedCents'];
const title=value=>value.replace(/Cents$/,'Usd').replace(/[A-Z]/g,letter=>'_'+letter.toLowerCase());
export function retailReportCsvSchema(kind){
 const definitions={overview:['date',...METRIC_COLUMNS],daily:['date',...METRIC_COLUMNS],items:['id','name','barcode','category','retailCategoryName',...METRIC_COLUMNS],item:['type','at','localDate','saleId','refundId','receiptNumber','stationId','stationName','nameAtSale','quantity','subtotalCents','taxCents','totalCents','discountCents'],stock:['id','name','barcode','category','retailCategoryName','active','trackStock','stockQuantity','reorderPoint','lowStock','unitPriceCents'],movements:['id','itemId','name','barcode','at','localDate','quantityDelta','previousQuantity','quantity','reason','employeeName','kind','operation','reference','stationId','stationName'],categories:['id','name',...METRIC_COLUMNS],registers:['id','name',...METRIC_COLUMNS],payments:['method','collectedCents','refundedCents','netCollectedCents','salesCount','refundCount'],refunds:['refundId','saleId','receiptNumber','at','localDate','stationId','stationName','method','reason','quantity','subtotalCents','taxCents','totalCents']},columns=Object.hasOwn(definitions,kind)?definitions[kind]:null;
 if(!columns)fail('RETAIL_REPORT_KIND_INVALID','Choose an available report.');
 return Object.freeze({columns:Object.freeze(columns.map(title)),row:row=>columns.map(key=>{const value=row[key];if(value===null||value===undefined)return '';if(key.endsWith('Cents'))return accountingMoney(value);if(key==='at')return new Date(value).toISOString();if(key==='barcode'&&value)return "'"+value;return value;})});
}
export function retailReportCsv(report){const schema=retailReportCsvSchema(report.kind);return accountingCsv(schema.columns,report.rows.map(schema.row));}
