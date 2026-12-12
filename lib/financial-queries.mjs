import {
  addReportRefund, addReportSale, emptyReportTotals, finishReportTotals,
  needsShippingFulfillment, reportDate, reportDateFormatter, reportLowStock, reportRecordFilter,
  reportSaleSummary, stationMatches as matches, validateReportDateOrder,
} from './register-report.mjs';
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
async function stations(reader,station){
 const rows=new Map();let used=2;const add=(id,name)=>{const row={id,name};used+=bytes(row)+1-(rows.has(id)?bytes(rows.get(id))+1:0);if(used>FINANCIAL_QUERY_LIMITS.stationsBytes)fail('REGISTER_READER_STATIONS_LIMIT','Saved register names exceed this view’s supported size. Original records were kept; ask the owner for a storage review.',413);rows.set(id,row);};for(const name of ['carts','sales','refunds','tillShifts','cashMovements','settlements'])for await(const page of reader.scan(name))for(const record of page)add(record.stationId||'unassigned',record.stationName||'Before register setup');
 add(station.stationId,station.stationName);return [...rows.values()];
}
async function saleRefundTotals(reader, sale, onRefund) {
  const lineTotals = new Map(sale.lines.map(row => [row.id, {
    lineId: row.id, quantity: 0, subtotalCents: 0, taxCents: 0, totalCents: 0,
  }]));
  let count = 0, totalCents = 0;
  for await (const page of reader.saleRefunds(sale.id)) for (const refund of page) {
    count++;
    totalCents += refund.totalCents;
    if (!Number.isSafeInteger(totalCents))
      fail('REGISTER_READER_LINK_INVALID', 'Saved refund totals need review.', 503);
    for (const row of refund.lines) {
      const line = lineTotals.get(row.lineId);
      if (!line) fail('REGISTER_READER_LINK_INVALID', 'A saved refund lost its original sale line.', 503);
      for (const key of ['quantity', 'subtotalCents', 'taxCents', 'totalCents']) {
        line[key] += row[key];
        if (!Number.isSafeInteger(line[key]))
          fail('REGISTER_READER_LINK_INVALID', 'Saved refund totals need review.', 503);
      }
    }
    onRefund?.(refund, count);
  }
  return { count, totalCents, lines: [...lineTotals.values()] };
}

async function saleReceipt(reader, id, {
  refundOffset = 0, refundLimit = FINANCIAL_QUERY_LIMITS.refundPage, pageBytes = FINANCIAL_QUERY_LIMITS.bytes,
  includeCardReceipt = true, compact = false,
} = {}) {
  id = financialRecordId(id);
  refundOffset = number(refundOffset, 0, 1000000, 'refund page');
  refundLimit = number(refundLimit, 100, 500, 'refund page size');
  pageBytes = number(pageBytes, FINANCIAL_QUERY_LIMITS.bytes, FINANCIAL_QUERY_LIMITS.bytes, 'receipt page size');
  if (!refundLimit || !pageBytes) fail('REGISTER_READER_PAGE', 'Choose a receipt page size greater than zero.');
  const sale = await reader.get('sales', id);
  if (!sale) fail('REGISTER_SALE_NOT_FOUND', 'This saved receipt was not found.', 404);
  if (compact) {
    // Count every refund, including those beyond the first printed page. No item,
    // check reference, card, fulfillment or refund details belong in list rows.
    const totals = await saleRefundTotals(reader, sale);
    reader.checkAccess();
    return {
      ...reportSaleSummary(sale),
      methods: [...new Set(sale.tenders.map(tender => tender.method))],
      refundedTotalCents: totals.totalCents,
    };
  }
  const fulfillments = [];
  let fulfillmentBytes = 0;
  for await (const page of reader.saleFulfillments(id)) for (const row of page) {
    fulfillmentBytes += bytes(row) + 1;
    if (fulfillmentBytes > pageBytes) fail('REGISTER_READER_RECEIPT_TOO_LARGE',
      'This original receipt exceeds the supported view size. Keep its original records and ask the owner for review.', 413);
    fulfillments.push(row);
  }
  const result = { ...sale, saleId: sale.id, refunds: [], fulfillments };
  if (!includeCardReceipt && sale.payment?.cardPresentReceipt) {
    const { cardPresentReceipt, ...payment } = sale.payment;
    result.payment = payment;
  }
  let used = bytes(result) + 32 * 1024, pageFull = false;
  if (used > pageBytes) fail('REGISTER_READER_RECEIPT_TOO_LARGE',
    'This original receipt exceeds the supported view size. Keep its original records and ask the owner for review.', 413);
  const summary = await saleRefundTotals(reader, sale, (refund, count) => {
    if (count <= refundOffset || pageFull) return;
    const size = bytes(refund) + 1;
    if (result.refunds.length >= refundLimit || used + size > pageBytes) {
      if (!result.refunds.length) fail('REGISTER_READER_RECORD_TOO_LARGE',
        'An original refund exceeds this receipt page size. Open its original result; nothing was truncated.', 413);
      pageFull = true;
      return;
    }
    result.refunds.push(refund);
    used += size;
  });
  const next = refundOffset + result.refunds.length;
  if (refundOffset || next < summary.count) {
    result.refundSummary = summary;
    result.refundPage = {
      offset: refundOffset, limit: refundLimit, total: summary.count, hasMore: next < summary.count,
      nextOffset: next < summary.count ? next : null, sourceHead: reader.token,
    };
  }
  if (bytes(result) > pageBytes) fail('REGISTER_READER_RECEIPT_TOO_LARGE',
    'This original receipt exceeds the supported view size. Keep its original records and ask the owner for review.', 413);
  reader.checkAccess();
  return result;
}
export async function readSaleReceipt(register,id,options={}){const scope=await capture(register,options);if(options.refundHead!==undefined&&options.refundHead!==scope.reader.token)fail('REGISTER_READER_SOURCE_CHANGED','Saved receipts changed. Reopen this receipt before loading another refund page.',409);const result=await saleReceipt(scope.reader,id,options);scope.check();return result;}
export async function readSales(register,input={},options={}){
 const scope=await capture(register,options),stationFilter=selection(input.stationId??'all',scope.station),limit=number(input.limit,100,500,'receipt list limit');if(!limit)fail('REGISTER_INVALID','Choose a receipt list limit up to 500.');let query=input.query??'';if(typeof query!=='string'||query.length>100||/[\u0000-\u001f\u007f-\u009f<>]/.test(query))fail('REGISTER_INVALID','Enter a short plain-text receipt search.');query=query.trim().normalize('NFC').toLowerCase();const selected=[];let total=0;
 for await(const page of scope.reader.scan('sales',{predicate:sale=>matches(sale,stationFilter)&&(!query||[sale.id,sale.receiptNumber].join(' ').toLowerCase().includes(query))}))for(const sale of page){total++;selected.push({id:sale.id,createdAt:sale.createdAt});selected.sort((a,b)=>b.createdAt-a.createdAt);if(selected.length>limit)selected.pop();}
  const result = { stationFilter, stations: await stations(scope.reader, scope.station), sales: [] };
  let used = bytes(result) + 1024;
  for (const row of selected) {
    const value = await saleReceipt(scope.reader, row.id, {
      includeCardReceipt: false, compact: input.compact === true,
    });
    const size = bytes(value) + 1;
    if (used + size > FINANCIAL_QUERY_LIMITS.bytes) {
      if (!result.sales.length) fail('REGISTER_READER_RECEIPT_TOO_LARGE',
        'This saved receipt needs a direct receipt view. Search its receipt number and ask the owner for review.', 413);
      break;
    }
    result.sales.push(value);
    used += size;
  }
 if(result.sales.length<total)Object.assign(result,{hasMore:true,notice:`Showing ${result.sales.length} of ${total} ${query?'matching ':''}saved sales. Enter a receipt number to find another sale.`});scope.check();return result;
}
export async function readOriginalRefund(register,{saleId,requestId},options={}){
 saleId=financialRecordId(saleId);requestId=financialRecordId(requestId);const scope=await capture(register,options);if(!await scope.reader.get('sales',saleId))fail('REGISTER_SALE_NOT_FOUND','This saved receipt was not found.',404);let found=null;for await(const page of scope.reader.scan('refunds',{where:{requestId},predicate:row=>row.saleId===saleId&&row.requestId===requestId}))for(const row of page){if(found)fail('REGISTER_READER_LINK_INVALID','This refund request has more than one original result. Keep the original receipt for owner review.',503);found=row;}scope.check();return found?copy(found):null;
}
const tillTotals=()=>({saleCount:0,refundCount:0,cashSalesCents:0,checkSalesCents:0,cashRefundedCents:0,checkRefundedCents:0,cashInCents:0,cashOutCents:0});
const sameStation=(row,station)=>row.stationId===station.stationId||row.stationId===undefined&&station.stationId==='00000000-0000-4000-8000-000000000001'&&!station.sharedStore;
function sumOriginalAmounts(current, amount) {
  const sum = current + amount;
  if (!Number.isSafeInteger(amount) || !Number.isSafeInteger(sum)) {
    fail('REGISTER_READER_LINK_INVALID', 'The original cash drawer totals need owner review.', 503);
  }
  return sum;
}
function totalInto(target, key, amount) {
  target[key] = sumOriginalAmounts(target[key], amount);
}
function addReportAmount(current, amount) {
  const sum = sumOriginalAmounts(current, amount);
  if (sum < 0 || sum > 1000000000) fail('REGISTER_INVALID_AMOUNT', 'Enter a valid total.');
  return sum;
}
export async function readTill(register,input={},options={}){
 const scope=await capture(register,{...options,permission:options.permission||'cash_management'}),{reader,station}=scope,stationFilter=selection(input.stationId??'current',station),allowed=row=>matches(row,stationFilter)||(input.stationId===undefined||input.stationId==='current')&&sameStation(row,station),active=await reader.activeTill(station),limit=number(input.movementLimit,100,500,'cash movement page size'),offset=number(input.movementOffset,0,1000000,'cash movement page');if(!limit)fail('REGISTER_READER_PAGE','Choose a cash movement page size greater than zero.');if(input.movementHead!==undefined&&input.movementHead!==reader.token)fail('REGISTER_READER_SOURCE_CHANGED','Saved cash drawer records changed. Reopen the drawer before loading another page.',409);
 const selected=input.shiftId?await reader.get('tillShifts',financialRecordId(input.shiftId)):active;if(input.shiftId&&(!selected||!allowed(selected)))fail('REGISTER_TILL_NOT_FOUND','This till shift is not available for the selected register.',404);
 const latest=[];for await(const page of reader.scan('tillShifts',{predicate:allowed}))for(const row of page){latest.push(row);latest.sort((a,b)=>b.createdAt-a.createdAt);if(latest.length>100)latest.pop();}
 const relevant=new Map(latest.map(row=>[row.id,{shift:row,totals:tillTotals(),movementCount:0,closure:null}]));if(selected&&!relevant.has(selected.id))relevant.set(selected.id,{shift:selected,totals:tillTotals(),movementCount:0,closure:null});
 for await(const page of reader.scan('sales'))for(const sale of page){const row=relevant.get(sale.shiftId);if(row){totalInto(row.totals,'saleCount',1);totalInto(row.totals,'cashSalesCents',sale.payment.cashAppliedCents);totalInto(row.totals,'checkSalesCents',sale.payment.checkAppliedCents);}}
 for await(const page of reader.scan('refunds'))for(const refund of page){const row=relevant.get(refund.shiftId);if(row){totalInto(row.totals,'refundCount',1);totalInto(row.totals,refund.method==='cash'?'cashRefundedCents':'checkRefundedCents',refund.totalCents);}}
 for await(const page of reader.scan('cashMovements'))for(const movement of page){const row=relevant.get(movement.shiftId);if(row){row.movementCount++;totalInto(row.totals,movement.direction==='in'?'cashInCents':'cashOutCents',movement.amountCents);}}
 for(const row of relevant.values())row.closure=await reader.tillClosure(row.shift.id);
 const expected=row=>{const value=row.shift.openingCashCents+row.totals.cashSalesCents-row.totals.cashRefundedCents+row.totals.cashInCents-row.totals.cashOutCents;if(!Number.isSafeInteger(value))fail('REGISTER_READER_LINK_INVALID','The original cash drawer balance needs owner review.',503);return value;},view=row=>({...copy(row.shift),status:row.closure?'closed':'open',expectedCashCents:expected(row),totals:row.totals,movements:[],closure:row.closure}),current=selected?view(relevant.get(selected.id)):null,result={stationFilter,stations:await stations(reader,station),open:!!active,current,shifts:latest.map(shift=>{const row=relevant.get(shift.id);return {id:shift.id,...(shift.stationId?{stationId:shift.stationId,stationName:shift.stationName}:{}),createdAt:shift.createdAt,status:row.closure?'closed':'open',openingCashCents:shift.openingCashCents,expectedCashCents:expected(row),closure:row.closure};})};
 if(current){let count=0,used=bytes(result)+1024;outer:for await(const page of reader.scan('cashMovements',{where:{shiftId:selected.id},order:'createdAt:asc'}))for(const movement of page){if(count++<offset)continue;const size=bytes(movement)+1;if(current.movements.length>=limit||used+size>FINANCIAL_QUERY_LIMITS.bytes){if(!current.movements.length)fail('REGISTER_READER_RECORD_TOO_LARGE','An original cash movement exceeds this drawer page size. Open its original result; nothing was truncated.',413);break outer;}current.movements.push(movement);used+=size;}const total=relevant.get(selected.id).movementCount,next=offset+current.movements.length;if(offset||next<total)current.movementPage={offset,limit,total,hasMore:next<total,nextOffset:next<total?next:null,sourceHead:reader.token};}
 if(bytes(result)>FINANCIAL_QUERY_LIMITS.bytes)fail('REGISTER_READER_RECEIPT_TOO_LARGE','This original cash drawer view exceeds its supported size. Keep its records and ask the owner for review.',413);scope.check();return result;
}
export async function readTillRequest(register,{requestId},options={}){
 requestId=financialRecordId(requestId);const scope=await capture(register,{...options,permission:options.permission||'cash_management'});let found=null;for(const collection of ['tillShifts','tillClosures','cashMovements'])for await(const page of scope.reader.scan(collection,{where:{requestId}}))for(const record of page){if(found)fail('REGISTER_READER_LINK_INVALID','This cash drawer request has more than one original result. Ask the owner to review its original record.',503);if(!sameStation(record,scope.station))fail('REGISTER_OTHER_STATION','This saved cash drawer action belongs to another register. Open its original cash count instead of repeating it.',409);found={collection,record};}scope.check();return found;
}
export async function readRegisterReport(register, input = {}, options = {}) {
  const scope = await capture(register, { ...options, permission: options.permission || 'reports' });
  const { reader, station } = scope;
  const stationFilter = selection(input.stationId ?? 'all', station);
  const from = reportDate(input.from ?? ''), to = reportDate(input.to ?? '');
  const shiftId = input.shiftId ? financialRecordId(input.shiftId) : '';
  validateReportDateOrder(from, to);
  if (shiftId && !await reader.get('tillShifts', shiftId)) fail('REGISTER_TILL_NOT_FOUND', 'This saved till shift was not found.', 404);
  const timeZone = input.timeZone ?? options.timeZone ?? 'America/Los_Angeles';
  const formatter = reportDateFormatter(timeZone);
  const includes = reportRecordFilter({ from, to, shiftId, stationFilter, station, includeUnassigned: input.includeUnassigned, formatter });
  const totals = emptyReportTotals();
  const result = {
    from, to, shiftId: shiftId || null, stationFilter, stations: await stations(reader, station), timeZone, totals,
    cashMovements: [], sales: [], refunds: [], unfulfilledShipping: [], lowStock: [],
  };
  const collections = Object.fromEntries(['sales', 'refunds', 'cashMovements', 'unfulfilledShipping']
    .map(name => [name, { total: 0, returned: 0, hasMore: false }]));
  let used = bytes(result) + 256 * 1024;
  function append(name, row) {
    const info = collections[name];
    info.total++;
    const size = bytes(row) + 1;
    if (info.returned < 100 && used + size < FINANCIAL_QUERY_LIMITS.bytes) {
      result[name].push(row);
      info.returned++;
      used += size;
    } else {
      info.hasMore = true;
    }
  }

  for await (const page of reader.scan('sales', { predicate: includes })) {
    for (const sale of page) {
      addReportSale(totals, sale, addReportAmount);
      append('sales', reportSaleSummary(sale));
    }
  }
  for await (const page of reader.scan('refunds', { predicate: includes })) {
    for (const refund of page) {
      addReportRefund(totals, refund, addReportAmount);
      append('refunds', refund);
    }
  }
  for await (const page of reader.scan('cashMovements', { predicate: includes })) {
    for (const movement of page) {
      totalInto(totals, movement.direction === 'in' ? 'cashInCents' : 'cashOutCents', movement.amountCents);
      append('cashMovements', movement);
    }
  }
  finishReportTotals(totals);
  if (!Number.isSafeInteger(totals.expectedCashCents)) {
    fail('REGISTER_READER_LINK_INVALID', 'The original report cash balance needs owner review.', 503);
  }

  let previousSale = null;
  for await (const page of reader.scan('fulfillments', { predicate: needsShippingFulfillment })) {
    for (const row of page) {
      if (previousSale?.id !== row.saleId) previousSale = await reader.get('sales', row.saleId);
      if (!previousSale) fail('REGISTER_READER_LINK_INVALID', 'A saved shipping record lost its original paid receipt.', 503);
      if (matches(previousSale, stationFilter)) append('unfulfilledShipping', row);
    }
  }
  const { catalog } = await reader.working();
  result.lowStock = reportLowStock(catalog);
  if (Object.values(collections).some(row => row.hasMore)) result.recordCoverage = collections;
  if (bytes(result) > FINANCIAL_QUERY_LIMITS.bytes) {
    fail('REGISTER_READER_RECEIPT_TOO_LARGE', 'This saved report exceeds its supported view size. Choose a smaller date range; original records were kept.', 413);
  }
  scope.check();
  return result;
}
