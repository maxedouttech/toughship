import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createRegisterApi} from '../lib/register-api.mjs';
import {createFinancialReader} from '../lib/financial-reader.mjs';
import {readSaleReceipt,readSales,readOriginalRefund,readTill,readTillRequest,readRegisterReport,FINANCIAL_QUERY_LIMITS} from '../lib/financial-queries.mjs';
import {PRIMARY_STATION_ID,SECONDARY_STATION_ID} from '../lib/station-context.mjs';
import {refundedQuantity,refundedTotalCents} from '../dist/refund-summary-core.mjs';
import {renderRegisterReceiptHtml} from '../lib/receipts.mjs';
import {receiptRefundLabel, receiptTenderLabel} from '../dist/register-receipt-ui.mjs';

const request=value=>({requestId:randomUUID(),...value});
async function fixture(quantity=3){const register=await createRegisterStore({memory:true,now:()=>Date.UTC(2099,0,2,18)});await register.configure(request({expectedRevision:0,taxRules:{products:{percent:'8.75'},packing:{exempt:true},services:{exempt:true},postage:{exempt:true}}}));const item={id:randomUUID(),name:'SYNTHETIC receipt item',barcode:'SYNTHETIC-R01',category:'products',unitPriceCents:199,trackStock:true,stockQuantity:1000,reorderPoint:0,active:true};await register.saveCatalog(request({expectedRevision:0,items:[item]}));let cart=await register.createCart(request());cart=await register.addItem(cart.id,request({expectedRevision:cart.revision,itemId:item.id,quantity}));const sale=await register.pay(cart.id,request({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:cart.totalCents}));return {register,item,sale};}
const refund=f=>request({lines:[{lineId:f.sale.lines[0].id,quantity:1}],reason:'SYNTHETIC exact original refund',restock:true});

test('saved sales, receipt lookup and printable copies keep the employee who opened them', async () => {
  const {register, sale} = await fixture();
  const base = '/api/register/sales';
  for (const path of [base, base + '?compact=1', base + '/' + sale.id, base + '/' + sale.id + '/receipt?format=html']) {
    const service = Promise.withResolvers();
    const api = createRegisterApi({registerStore: service.promise, store: {read: () => ({})}});
    let employeeId = randomUUID();
    const session = {counterPermissionCheckNow: () => ({
      kind: 'staff', authenticated: true, staffId: employeeId, name: 'Synthetic clerk', role: 'counter',
    })};
    const res = {writeHead: () => assert.fail('Sent receipt headers after the employee changed'),
      end: () => assert.fail('Sent receipt data after the employee changed')};
    const pending = api.handle({method: 'GET'}, res, new URL(path, 'http://localhost'), session);
    employeeId = randomUUID();
    service.resolve(register);
    await assert.rejects(pending, {code: 'STAFF_SIGN_IN_CHANGED'});
  }
});

test('compact HTTP results show partial and complete refunds while the original receipt keeps its amount', async () => {
  const f = await fixture(3);
  const api = createRegisterApi({registerStore: f.register, store: {read: () => ({settings:{}})}});
  async function list(query) {
    let result;
    await api.handle({method:'GET'}, {
      writeHead(status) {assert.equal(status, 200);},
      end(body) {result = JSON.parse(body);},
    }, new URL('/api/register/sales' + query, 'http://localhost'), {});
    return result;
  }
  const labels = ['', 'Partially refunded', 'Partially refunded', 'Fully refunded'];
  const money = cents => '$' + (cents / 100).toFixed(2);
  for (const [count, label] of labels.entries()) {
    if (count) await f.register.refund(f.sale.id, refund(f));
    const [row] = (await list('?compact=1&query=' + f.sale.receiptNumber)).sales;
    const [original] = (await list('')).sales;
    const returned = refundedTotalCents(original);
    assert.equal(row.totalCents, f.sale.totalCents);
    assert.equal(row.refundedTotalCents, returned);
    assert.equal(receiptTenderLabel(row), 'Cash');
    assert.equal(receiptRefundLabel(row, money), label ? label + ' · ' + money(returned) : '');
    assert.equal(receiptRefundLabel(row, money), receiptRefundLabel(original, money));
    assert.ok(!('lines' in row || 'payment' in row || 'refunds' in row || 'tenders' in row));
  }
  assert.equal(receiptTenderLabel({methods: ['check', 'cash']}), 'Check + Cash');
  assert.equal(receiptTenderLabel({methods: ['card']}), 'Card');
});

test('ordinary asynchronous receipt/search/report DTOs match original v3 views without full projection fallback',async()=>{const f=await fixture();await f.register.refund(f.sale.id,refund(f));const native={financialColdStateAvailable:true,financialSnapshot:options=>f.register.financialSnapshot(options),read(){throw Error('Full projection fallback');}};assert.deepEqual(await readSaleReceipt(native,f.sale.id),f.register.sale(f.sale.id));assert.deepEqual(await readSales(native),f.register.sales());assert.deepEqual(await readSales(native,{query:f.sale.receiptNumber}),f.register.sales({query:f.sale.receiptNumber}));assert.deepEqual(await readSales(native,{stationId:'unassigned'}),f.register.sales({stationId:'unassigned'}));for(const query of [{},{from:'2099-01-02',to:'2099-01-02'},{stationId:'current'},{stationId:'unassigned'},{from:'2099-01-03',to:'2099-01-03'}])assert.deepEqual(await readRegisterReport(native,query),f.register.report(query));});

test('long genuine refund history uses bounded pages and complete exact quantity/tax/cents totals',async()=>{const f=await fixture(125);let last;for(let i=0;i<125;i++)last=await f.register.refund(f.sale.id,refund(f));const first=await readSaleReceipt(f.register,f.sale.id);assert.equal(first.refunds.length,100);assert.equal(first.refundPage.total,125);assert.equal(first.refundPage.hasMore,true);assert.equal(first.refundSummary.totalCents,f.sale.totalCents);assert.equal(first.refundSummary.lines[0].taxCents,f.sale.taxCents);assert.equal(refundedQuantity(first,f.sale.lines[0].id),125);assert.equal(refundedTotalCents(first),f.sale.totalCents);assert.ok(Buffer.byteLength(JSON.stringify(first))<FINANCIAL_QUERY_LIMITS.bytes);
 const next=await readSaleReceipt(f.register,f.sale.id,{refundOffset:first.refundPage.nextOffset,refundHead:first.refundPage.sourceHead});assert.equal(next.refunds.length,25);assert.equal(next.refundPage.hasMore,false);assert.equal(next.refundSummary.totalCents,first.refundSummary.totalCents);assert.deepEqual([...first.refunds,...next.refunds],f.register.sale(f.sale.id).refunds);assert.deepEqual(await readOriginalRefund(f.register,{saleId:f.sale.id,requestId:last.requestId}),last);assert.equal(await readOriginalRefund(f.register,{saleId:f.sale.id,requestId:randomUUID()}),null);
 const compact = await readSales(f.register, {compact: true});
 assert.equal(compact.sales[0].refundedTotalCents, first.refundSummary.totalCents);
 assert.equal(receiptRefundLabel(compact.sales[0], String), receiptRefundLabel(first, String));
 const report=await readRegisterReport(f.register);assert.deepEqual(report.totals,f.register.report().totals);assert.equal(report.refunds.length,100);assert.equal(report.recordCoverage.refunds.total,125);assert.equal(report.totals.refundTotalCents,f.sale.totalCents);assert.ok(Buffer.byteLength(JSON.stringify(report))<FINANCIAL_QUERY_LIMITS.bytes);
 const html=renderRegisterReceiptHtml(first);assert.ok(html.includes('Recorded refunds: $270.52'),'Printed total includes all125 refunds, not the first100');await f.register.createCart(request());await assert.rejects(readSaleReceipt(f.register,f.sale.id,{refundOffset:100,refundHead:first.refundPage.sourceHead}),{code:'REGISTER_READER_SOURCE_CHANGED'});
});

test('invalid partial refund totals never silently fall back to the visible page',async()=>{const f=await fixture(),record={...f.register.sale(f.sale.id),refundPage:{total:3},refundSummary:{count:3,totalCents:597,lines:[{lineId:f.sale.lines[0].id,quantity:3,subtotalCents:597,taxCents:0,totalCents:597}]}};assert.equal(refundedQuantity(record,f.sale.lines[0].id),3);for(const change of [v=>delete v.refundSummary,v=>v.refundSummary.lines[0].quantity=4,v=>v.refundSummary.totalCents=1,v=>v.refundSummary.lines.push({...v.refundSummary.lines[0]})]){const changed=structuredClone(record);change(changed);assert.throws(()=>refundedQuantity(changed,f.sale.lines[0].id),/saved refund totals/);assert.throws(()=>refundedTotalCents(changed),/saved refund totals/);}});

test('split original adapters give the same receipts and search order regardless of record location',async()=>{const f=await fixture();for(let i=0;i<2;i++)await f.register.refund(f.sale.id,refund(f));const state=f.register.read(),head=f.register.financialHead();let gets=0,scans=0;const reader=createFinancialReader({head,source:{has:map=>Object.hasOwn(state,map),get:(map,id)=>{gets++;return state[map]?.[id]??null;},async *scan(map){scans++;for(const row of Object.values(state[map]||{}))yield row;},working:()=>({settings:state.settings,catalog:state.catalog})}}),engine={financialColdStateAvailable:true,financialSnapshot:async()=>reader,read(){throw Error('No full projection');}};assert.deepEqual(await readSaleReceipt(engine,f.sale.id),f.register.sale(f.sale.id));assert.deepEqual(await readSales(engine),f.register.sales());assert.ok(gets>0&&scans>0);});

test('actual read routes expose original refund lookup and reject invalid or changed page cursors without writes',async()=>{const f=await fixture(),saved=await f.register.refund(f.sale.id,refund(f)),before=f.register.journal(),api=createRegisterApi({registerStore:f.register,store:{read:()=>({settings:{}})},security:{requireManager(){},rateLimit(){}}}),invoke=async route=>{let result;await api.handle({method:'GET'},{writeHead(status){assert.equal(status,200);},end(text){result=JSON.parse(text);}},new URL(route,'http://127.0.0.1:43019'),{});return result;};assert.deepEqual((await invoke('/api/register/sales/'+f.sale.id+'/refund-request/'+saved.requestId)).refund,saved);assert.equal((await invoke('/api/register/sales/'+f.sale.id+'/receipt')).receiptNumber,f.sale.receiptNumber);await assert.rejects(invoke('/api/register/sales/'+f.sale.id+'/receipt?refundOffset=wrong'),{code:'REGISTER_READER_PAGE'});await assert.rejects(invoke('/api/register/sales/'+f.sale.id+'/receipt?refundOffset=1&refundHead='+'a'.repeat(64)),{code:'REGISTER_READER_SOURCE_CHANGED'});assert.deepEqual(f.register.journal(),before);});

test('streamed drawer totals preserve each register opening cash, paid tenders, refunds, movements and exact closing count',async()=>{const f=await fixture(),a={stationId:PRIMARY_STATION_ID,stationName:'Synthetic front',sharedStore:true},b={stationId:SECONDARY_STATION_ID,stationName:'Synthetic back',sharedStore:true},ta=await f.register.openTill(request({openingCashCents:1000}),a),tb=await f.register.openTill(request({openingCashCents:2000}),b);for(const session of [a,b]){let cart=await f.register.createCart(request(),session);cart=await f.register.addService(cart.id,request({expectedRevision:cart.revision,name:'Synthetic cash drawer service',amountCents:100}),session);await f.register.pay(cart.id,request({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:100}),session);}const move=request({shiftId:ta.id,direction:'out',amountCents:100,reason:'Synthetic cash removal'});const saved=await f.register.moveCash(move,a);await f.register.refund(f.sale.id,refund(f),b);assert.deepEqual(await readTill(f.register,{}, {session:a}),f.register.till({},a));assert.deepEqual(await readTill(f.register,{}, {session:b}),f.register.till({},b));assert.deepEqual(await readTillRequest(f.register,{requestId:move.requestId},{session:a}),{collection:'cashMovements',record:saved});await assert.rejects(readTillRequest(f.register,{requestId:move.requestId},{session:b}),{code:'REGISTER_OTHER_STATION'});await assert.rejects(readTill(f.register,{shiftId:tb.id},{session:a}),{code:'REGISTER_TILL_NOT_FOUND'});await f.register.closeTill(request({shiftId:ta.id,countedCashCents:1000}),a);assert.deepEqual(await readTill(f.register,{shiftId:ta.id},{session:a}),f.register.till({shiftId:ta.id},a));assert.equal((await readTill(f.register,{}, {session:b})).current.id,tb.id);});

test('long cash history stays bounded while all movements contribute and the exact original request is recoverable outside the first page',async()=>{const f=await fixture(),opened=await f.register.openTill(request({openingCashCents:1000}));let saved;for(let i=0;i<125;i++)saved=await f.register.moveCash(request({shiftId:opened.id,direction:'in',amountCents:1,reason:'Synthetic movement '+(i+1)}));const first=await readTill(f.register);assert.equal(first.current.expectedCashCents,1125);assert.equal(first.current.totals.cashInCents,125);assert.equal(first.current.movements.length,100);assert.equal(first.current.movementPage.total,125);const next=await readTill(f.register,{shiftId:opened.id,movementOffset:100,movementHead:first.current.movementPage.sourceHead});assert.equal(next.current.movements.length,25);assert.equal(next.current.movementPage.hasMore,false);assert.deepEqual([...first.current.movements,...next.current.movements],f.register.till().current.movements);assert.deepEqual(await readTillRequest(f.register,{requestId:saved.requestId}),{collection:'cashMovements',record:saved});await f.register.createCart(request());await assert.rejects(readTill(f.register,{movementOffset:100,movementHead:first.current.movementPage.sourceHead}),{code:'REGISTER_READER_SOURCE_CHANGED'});});

test('a hundred real receipt results use exact relation indexes rather than rereading every unrelated refund',async()=>{const f=await fixture(),made=[];for(let i=0;i<100;i++){let cart=await f.register.createCart(request());cart=await f.register.addService(cart.id,request({expectedRevision:cart.revision,name:'Synthetic indexed one-cent service',amountCents:1}));made.push(await f.register.pay(cart.id,request({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:1})));}for(const sale of made.slice(-10))await f.register.refund(sale.id,request({lines:[{lineId:sale.lines[0].id,quantity:1}],reason:'Synthetic indexed refund'}));const state=f.register.read(),indexes=new Map(),yielded={},relations=[];function related(map,where){const rows=Object.values(state[map]||{});if(!where)return rows;const [field,value]=Object.entries(where)[0],key=map+':'+field;if(!indexes.has(key)){const index=new Map();for(const row of rows){const bucket=index.get(row[field])||[];bucket.push(row);index.set(row[field],bucket);}indexes.set(key,index);}return indexes.get(key).get(value)||[];}const reader=createFinancialReader({head:f.register.financialHead(),source:{has:map=>Object.hasOwn(state,map),get:(map,id)=>state[map]?.[id]??null,working:()=>({settings:state.settings,catalog:state.catalog}),async *scan(map,{where}={}){if(where)relations.push({map,where});for(const row of related(map,where)){yielded[map]=(yielded[map]||0)+1;yield row;}}}}),engine={financialColdStateAvailable:true,financialSnapshot:async()=>reader,read(){throw Error('No full projection');}},result=await readSales(engine);assert.equal(result.sales.length,100);assert.equal(result.hasMore,true);assert.match(result.notice,/100 of 101/);assert.deepEqual(result.sales,f.register.sales().sales);assert.equal(yielded.refunds,19,'Nine selected refunds plus one station enumeration pass replace 1,010 original refund reads');assert.equal(relations.filter(row=>row.map==='refunds'&&row.where.saleId).length,100);const forced=[];for await(const page of reader.saleRefunds(made[90].id,{where:{saleId:f.sale.id}}))forced.push(...page);assert.equal(forced.length,1);assert.equal(forced[0].saleId,made[90].id,'Caller options cannot replace the original sale relation');
 const compact = await readSales(engine, {compact:true});
 assert.deepEqual(compact.sales.map(row => row.id), result.sales.map(row => row.id));
 assert.deepEqual(compact.sales.map(row => row.refundedTotalCents), result.sales.map(refundedTotalCents));
 const bytes = value => Buffer.byteLength(JSON.stringify(value));
 assert.ok(bytes(compact) < bytes(result) / 3, 'One hundred compact rows omit receipt and line details');
});
