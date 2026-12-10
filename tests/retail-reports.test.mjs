import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRegisterStore} from '../lib/register-store.mjs';
import {buildRetailReport,RETAIL_REPORT_KINDS,RetailReportError} from '../lib/retail-reports.mjs';
import {createRetailReportsApi} from '../lib/retail-reports-api.mjs';
import {createRegisterApi} from '../lib/register-api.mjs';
import {PRIMARY_STATION_ID as A,SECONDARY_STATION_ID as B} from '../lib/station-context.mjs';
import {staffPermission} from '../lib/staff-permissions.mjs';
import {readTill} from '../lib/financial-queries.mjs';
import {calculateDrawerCount, loadZReport} from '../dist/z-report-core.mjs';

const own=patch=>({requestId:randomUUID(),...patch});
const rules={products:{percent:'7.5'},packing:{percent:'7.5'},postage:{exempt:true},services:{exempt:true}};
const actor={kind:'owner',authenticated:true,name:'ISOLATED TEST OWNER'};
const station=(stationId=A)=>({stationId,stationName:stationId===A?'Front counter':'Back counter',counterActor:actor,counterPermissionCheck:async()=>actor,counterPermissionCheckNow:()=>actor});
const product=patch=>({id:randomUUID(),name:'ISOLATED BOX',barcode:'000123456789',category:'products',active:true,trackStock:true,stockQuantity:100,reorderPoint:5,unitPriceCents:199,unitCostCents:72,...patch});
async function fixture(items=[product()]){
 let tick=Date.parse('2099-03-07T18:00:00Z');
 const business={businessName:'ISOLATED REPORTS COUNTER',origin:{timeZone:'America/Los_Angeles'}},register=await createRegisterStore({memory:true,now:()=>tick,business:()=>business});
 await register.configure(own({expectedRevision:0,taxRules:rules,acceptChecks:true}));
 await register.saveCatalog(own({expectedRevision:0,items}));
 const f={register,items,business,now:()=>tick,setTime:value=>tick=Date.parse(value),a:station(A),b:station(B)};
 f.report=(filters={},source=register.read(),options={})=>buildRetailReport(source,filters,{capturedAt:tick,timeZone:business.origin.timeZone,businessName:business.businessName,station:{id:A,name:'Front counter'},...options});
 f.cart=async({item=items[0],quantity=1,discount=0,service=0,session=f.a}={})=>{let cart=await register.createCart(own(),session);if(item)cart=await register.addItem(cart.id,own({expectedRevision:cart.revision,itemId:item.id,quantity}),session);if(discount)cart=await register.discountLine(cart.id,cart.lines[0].id,own({expectedRevision:cart.revision,unitDiscountCents:discount,reason:'ISOLATED test discount'}),session);if(service)cart=await register.addService(cart.id,own({expectedRevision:cart.revision,name:'ISOLATED service',amountCents:service}),session);return cart;};
 f.pay=async(cart,session=f.a,patch={})=>register.pay(cart.id,own({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:cart.totalCents,...patch}),session);
 f.refund=async(sale,{quantity=1,session=f.a,restock=true,method='cash',line=sale.lines[0]}={})=>register.refund(sale.id,own({lines:[{lineId:line.id,quantity}],reason:'ISOLATED customer return',restock,method,...(method==='check'?{reference:'ISOLATED-CHECK'}:{})}),session);
 return f;
}
const range={from:'2099-03-01',to:'2099-03-31'};
const sum=(rows,key)=>rows.reduce((total,row)=>total+row[key],0);
const code=value=>error=>error.code===value;

test('Z-report keeps station payments, current shift cash and saved close counts separate', async () => {
  const f = await fixture();
  const api = async (path, body, method) => {
    assert.equal(method, 'GET');
    assert.equal(body, undefined);
    const url = new URL(path, 'http://localhost');
    const query = Object.fromEntries(url.searchParams);
    assert.equal(query.stationId, 'current');
    if (url.pathname === '/api/register/till') return readTill(f.register, query, {session: f.a});
    assert.equal(url.pathname, '/api/register/retail-reports');
    assert.equal(query.kind, 'payments');
    return f.report(query);
  };
  const shift = await f.register.openTill(own({openingCashCents: 5375}), f.a);
  await f.register.openTill(own({openingCashCents: 1100}), f.b);
  await f.pay(await f.cart({session: f.b, quantity: 3}), f.b);
  const sale = await f.pay(await f.cart({quantity: 2}));
  const refund = await f.refund(sale);
  await f.register.moveCash(own({shiftId: shift.id, direction: 'out', amountCents: 300, reason: 'Bank deposit'}), f.a);
  const {sales, drawer} = await loadZReport(api, A);
  const net = sale.totalCents - refund.totalCents;
  assert.equal(sales.summary.netCollectedCents, net);
  assert.equal(sales.rows.find(row => row.method === 'cash').netCollectedCents, net);
  assert.equal(drawer.openingFloatCents, 5375);
  assert.equal(drawer.netCashSalesCents, net);
  assert.equal(drawer.netMovementCents, -300);
  const expected = 5375 + net - 300;
  assert.equal(calculateDrawerCount(drawer).expectedDrawerCents, expected);
  await f.register.closeTill(own({shiftId: shift.id, countedCashCents: expected - 15}), f.a);
  const saved = await loadZReport(api, A);
  assert.equal(saved.drawer.status, 'closed');
  assert.equal(calculateDrawerCount(saved.drawer).varianceCents, -15);
  f.setTime('2099-03-08T18:00:00Z');
  assert.equal((await loadZReport(api, A)).drawer.status, 'none');
});

test('Z-report keeps valid partial results and rejects missing amounts or the wrong register', async () => {
  const f = await fixture();
  const payments = f.report({kind: 'payments', stationId: A});
  const data = await loadZReport(async path => {
    if (path.includes('/till')) throw Error('Cash management unavailable');
    return payments;
  }, A);
  assert.equal(data.sales.summary.netCollectedCents, 0);
  assert.equal(data.drawer, null);
  assert.equal((await loadZReport(async () => payments, B)).sales, null);
  delete payments.rows[0].netCollectedCents;
  assert.equal((await loadZReport(async () => payments, A)).sales, null);
  const unavailable = await loadZReport(async () => { throw Error('Offline'); }, A);
  assert.deepEqual(unavailable, {sales: null, drawer: null});
});

test('reports reconcile frozen discounts tax and returns to cents without touching register state',async()=>{
 const f=await fixture(),cart=await f.cart({quantity:3,discount:10,service:125}),sale=await f.pay(cart),refund=await f.refund(sale),before=f.register.read(),journal=f.register.journal();
 for(const kind of RETAIL_REPORT_KINDS){const report=f.report({...range,kind,...(kind==='item'?{itemId:f.items[0].id}:{})});assert.equal(report.costBasis,'not_reported');assert.equal(report.summary.currentStockValueCents,null);assert.equal(report.summary.netSalesCents,report.summary.soldSubtotalCents-report.summary.refundedSubtotalCents);assert.equal(report.summary.netCollectedCents,report.summary.netSalesCents+report.summary.netTaxCents);}
 const report=f.report(range);assert.equal(report.summary.collectedCents,sale.totalCents);assert.equal(report.summary.refundedCents,refund.totalCents);assert.equal(report.summary.discountCents,30);assert.equal(report.summary.refundDiscountCents,10);assert.equal(report.summary.netDiscountCents,20);assert.equal(report.summary.grossBeforeDiscountCents,3*199+125);assert.equal(report.summary.netSalesCents,2*189+125);assert.equal(report.summary.salesCount,1);assert.equal(report.summary.refundCount,1);
 assert.deepEqual(f.register.read(),before);assert.deepEqual(f.register.journal(),journal);assert.equal(JSON.stringify(report).includes('unitCostCents'),false);assert.equal(JSON.stringify(report).includes('ISOLATED TEST OWNER'),false);
});

test('a prior-period receipt refunded today is negative activity today at the refund register',async()=>{
 const f=await fixture();f.setTime('2099-02-28T20:00:00Z');const sale=await f.pay(await f.cart({quantity:3}));f.setTime('2099-03-07T20:00:00Z');const refund=await f.refund(sale,{session:f.b});
 const view=f.report({from:'2099-03-07',to:'2099-03-07',kind:'item',itemId:f.items[0].id});assert.equal(view.summary.salesCount,0);assert.equal(view.summary.refundCount,1);assert.equal(view.summary.netUnits,-1);assert.equal(view.summary.netCollectedCents,-refund.totalCents);assert.equal(view.rows[0].type,'refund');assert.equal(view.rows[0].stationId,B);
 const front=f.report({...range,stationId:A}),back=f.report({...range,stationId:B});assert.equal(front.summary.refundedCents,0);assert.equal(back.summary.refundedCents,refund.totalCents);assert.equal(back.rows[0].date,'2099-03-07');assert.equal(f.report({from:'2099-02-28',to:'2099-02-28'}).summary.collectedCents,sale.totalCents);
});

test('partial refunds keep recorded tax cents even when equal-time refund IDs sort differently',async()=>{
 const f=await fixture(),sale=await f.pay(await f.cart({quantity:3})),refunds=[];for(let i=0;i<3;i++)refunds.push(await f.refund(sale));
 const source=f.register.read();source.refunds=Object.fromEntries(Object.entries(source.refunds).reverse());const report=f.report({...range,kind:'item',itemId:f.items[0].id},source);
 assert.equal(report.summary.refundedTaxCents,sale.taxCents);assert.equal(report.summary.netTaxCents,0);assert.equal(report.summary.netCollectedCents,0);assert.equal(sum(report.rows.filter(row=>row.type==='refund'),'taxCents'),refunds.reduce((n,row)=>n+row.taxCents,0));
});

test('calendar filters use store time zone and daylight saving boundaries',async()=>{
 const f=await fixture();f.setTime('2026-03-08T07:59:59Z');const prior=await f.pay(await f.cart());f.setTime('2026-03-08T08:00:00Z');const midnight=await f.pay(await f.cart());f.setTime('2026-03-08T10:00:00Z');const jumped=await f.pay(await f.cart());f.setTime('2026-03-09T06:59:59Z');const last=await f.pay(await f.cart());f.setTime('2026-03-09T07:00:00Z');const after=await f.pay(await f.cart());
 const day=f.report({from:'2026-03-08',to:'2026-03-08'});assert.equal(day.summary.salesCount,3);assert.equal(day.summary.collectedCents,midnight.totalCents+jumped.totalCents+last.totalCents);assert.equal(f.report({from:'2026-03-07',to:'2026-03-07'}).summary.collectedCents,prior.totalCents);assert.equal(f.report({from:'2026-03-09',to:'2026-03-09'}).summary.collectedCents,after.totalCents);
 f.setTime('2026-11-01T08:30:00Z');await f.pay(await f.cart());f.setTime('2026-11-01T09:30:00Z');await f.pay(await f.cart());assert.equal(f.report({from:'2026-11-01',to:'2026-11-01'}).summary.salesCount,2);assert.equal(f.report({}).today,'2026-11-01');
});

test('same-name products stay separate by ID and renamed inactive historical items retain paid amounts',async()=>{
 const first=product({name:'ISOLATED SAME NAME'}),second=product({name:'ISOLATED SAME NAME',barcode:'OTHER'}),f=await fixture([first,second]),sale=await f.pay(await f.cart({quantity:2}));await f.pay(await f.cart({item:second}));const current=f.register.catalog({manager:true});
 await f.register.saveCatalog(own({expectedRevision:current.revision,items:current.items.map(item=>item.id===first.id?{...item,name:'ISOLATED RENAMED',unitPriceCents:888,unitCostCents:777,active:false}:item)}));
 const report=f.report({...range,kind:'items'}),row=report.rows.find(row=>row.id===first.id);assert.equal(report.rowCount,2);assert.equal(row.name,'ISOLATED RENAMED');assert.equal(row.soldSubtotalCents,398);const detail=f.report({...range,kind:'item',itemId:first.id});assert.equal(detail.item.active,false);assert.equal(detail.item.unitPriceCents,888);assert.equal(detail.rows[0].nameAtSale,'ISOLATED SAME NAME');assert.equal(detail.rows[0].totalCents,sale.totalCents);assert.equal(Object.hasOwn(detail.item,'unitCostCents'),false);assert.equal(detail.item.currentUnitCostCents,null);assert.equal(detail.item.currentStockValueCents,null);
 const missing=f.register.read();missing.catalog.items=missing.catalog.items.filter(item=>item.id!==first.id);const history=f.report({...range,kind:'item',itemId:first.id},missing);assert.equal(history.item.historicalOnly,true);assert.equal(history.item.unitPriceCents,null);assert.equal(history.item.stockQuantity,null);assert.equal(history.rows[0].nameAtSale,'ISOLATED SAME NAME');assert.equal(history.summary.collectedCents,sale.totalCents);
});

test('day category and register grouped amounts reconcile to the same complete summary',async()=>{
 const f=await fixture(),categoryId=randomUUID(),catalog=f.register.catalog({manager:true});await f.register.saveCatalog(own({expectedRevision:catalog.revision,retailCategories:[{id:categoryId,name:'Shipping supplies'}],items:catalog.items.map(item=>({...item,retailCategoryId:categoryId}))}));const first=await f.pay(await f.cart({quantity:2,service:123}));f.setTime('2099-03-08T20:00:00Z');await f.pay(await f.cart({session:f.b}),f.b);await f.refund(first,{session:f.b});
 for(const kind of ['daily','categories','registers']){const report=f.report({...range,kind});for(const key of ['soldSubtotalCents','refundedSubtotalCents','discountCents','netSalesCents','netTaxCents','netCollectedCents'])assert.equal(sum(report.rows,key),report.summary[key],kind+' '+key);}
 const categories=f.report({...range,kind:'categories'});assert.equal(categories.rows.find(row=>row.id==='retail:'+categoryId).name,'Shipping supplies');assert.ok(categories.rows.some(row=>row.id==='type:services'));assert.ok(categories.notices.some(text=>text.includes('current store category')));
});

test('payment methods use applied cash after change, split checks, and refund methods',async()=>{
 const f=await fixture(),cart=await f.cart({quantity:3}),sale=await f.pay(cart,f.a,{tenders:[{method:'check',amountCents:500,reference:'ISOLATED-CHECK'},{method:'cash',amountCents:200}]}),refund=await f.refund(sale,{method:'check'}),report=f.report({...range,kind:'payments'}),cash=report.rows.find(row=>row.method==='cash'),check=report.rows.find(row=>row.method==='check');
 assert.equal(cash.collectedCents,sale.payment.cashAppliedCents);assert.equal(check.collectedCents,500);assert.equal(check.refundedCents,refund.totalCents);assert.equal(sum(report.rows,'netCollectedCents'),report.summary.netCollectedCents);assert.throws(()=>f.report({...range,kind:'payments',itemId:f.items[0].id}),code('RETAIL_REPORT_FILTER_INVALID'));
});

test('stock remains current and shared regardless of historical date/register; low stock filters before paging',async()=>{
 const f=await fixture([product({name:'A normal',stockQuantity:20}),product({name:'B low',barcode:'LOW',stockQuantity:2,reorderPoint:2}),product({name:'C inactive',barcode:'INACTIVE',stockQuantity:0,active:false})]);await f.pay(await f.cart({quantity:3}));
 const report=f.report({kind:'stock',from:'2000-01-01',to:'2000-01-01',stationId:B,limit:'1'});assert.equal(report.rowCount,3);assert.equal(report.rows[0].stockQuantity,17);assert.equal(report.summary.inventoryUnits,19);assert.equal(report.hasMore,true);assert.equal(report.summary.lowStockItemCount,1);assert.ok(report.notices.some(text=>text.includes('current shared stock')));
 const low=f.report({kind:'stock',lowStockOnly:'1',limit:'1'});assert.equal(low.rowCount,1);assert.equal(low.rows[0].name,'B low');assert.equal(low.summary.inventoryUnits,2);assert.equal(low.hasMore,false);const selected=f.report({kind:'stock',itemId:f.items[1].id});assert.equal(selected.summary.inventoryItemCount,1);
});

test('stock movement history follows exact sale/refund attribution and leaves unknown origin unassigned',async()=>{
 const f=await fixture(),sale=await f.pay(await f.cart({quantity:3}));await f.refund(sale,{session:f.b});const source=f.register.read(),unknownId=randomUUID();source.stockAdjustments[unknownId]={id:unknownId,itemId:f.items[0].id,delta:4,kind:'manual',reference:'ISOLATED count',at:f.now()};const all=f.report({...range,kind:'movements'},source);assert.equal(all.rowCount,3);assert.equal(all.rows.find(row=>row.kind==='sale').quantityDelta,-3);assert.equal(all.rows.find(row=>row.kind==='sale').stationId,A);assert.equal(all.rows.find(row=>row.kind==='refund').stationId,B);assert.equal(all.rows.find(row=>row.id===unknownId).stationId,'unassigned');assert.equal(f.report({...range,kind:'movements',stationId:B},source).rowCount,1);assert.equal(f.report({...range,kind:'movements',stationId:'unassigned'},source).rows[0].id,unknownId);
});

test('full aggregates and CSV contain all results while page rows stay bounded; fingerprints survive page changes',async()=>{
 const f=await fixture();for(let day=1;day<=8;day++){f.setTime('2099-03-'+String(day).padStart(2,'0')+'T18:00:00Z');await f.pay(await f.cart());}const report=f.report({...range,kind:'daily',limit:'2'});assert.equal(report.rowCount,8);assert.equal(report.rows.length,2);assert.equal(report.summary.salesCount,8);const second=f.report({...range,kind:'daily',limit:'2',offset:'2',captureFingerprint:report.captureFingerprint});assert.equal(second.captureFingerprint,report.captureFingerprint);assert.equal(second.rows[0].date,'2099-03-03');
 const exported=f.report({...range,kind:'daily',limit:'2',format:'csv',captureFingerprint:report.captureFingerprint});assert.equal(exported.csv.trim().split('\r\n').length,9);assert.match(exported.filename,/\.csv$/);assert.match(exported.csv,/2099-03-08/);
 await f.cart({service:100});assert.equal(f.report({...range,kind:'daily'}).captureFingerprint,report.captureFingerprint);await f.pay(await f.cart());assert.throws(()=>f.report({...range,kind:'daily',format:'csv',captureFingerprint:report.captureFingerprint}),code('RETAIL_REPORT_CHANGED'));assert.throws(()=>f.report({...range,kind:'daily',format:'csv'}),code('RETAIL_REPORT_REVIEW_REQUIRED'));
});

test('CSV neutralizes spreadsheet formulas while preserving numeric negative amounts and printed barcode zeros',async()=>{
 const f=await fixture([product({name:'=2+2'})]);f.setTime('2099-02-28T20:00:00Z');const sale=await f.pay(await f.cart());f.setTime('2099-03-07T20:00:00Z');await f.refund(sale);const report=f.report({...range,kind:'items'}),csv=f.report({...range,kind:'items',format:'csv',captureFingerprint:report.captureFingerprint}).csv;
 assert.match(csv,/"'=2\+2"/);assert.match(csv,/"'000123456789"/);assert.match(csv,/"-1"/);assert.match(csv,/"-1\.99"/);assert.doesNotMatch(csv,/"'-1\.99"/);assert.ok(csv.startsWith('\uFEFF'));assert.equal(csv.includes('unit_cost'),false);
});

test('strict invalid filters never turn one-item or restricted reports into all-item results',async()=>{
 const f=await fixture();for(const patch of [{itemId:''},{itemId:'bad'},{itemId:null},{kind:'unknown'},{kind:''},{from:'2099-02-29'},{from:''},{from:'2100-01-01',to:'2099-01-01'},{from:'2000-01-01',to:'2099-01-01'},{stationId:''},{stationId:'other'},{limit:'0'},{limit:'501'},{offset:'-1'},{offset:'1.1'},{lowStockOnly:'true'},{format:'pdf'},{captureFingerprint:'bad'},{costs:'1'},{extra:'1'}])assert.throws(()=>f.report({...range,...patch}),error=>error instanceof RetailReportError,JSON.stringify(patch));
 assert.throws(()=>f.report({...range,kind:'item'}),code('RETAIL_REPORT_ITEM_REQUIRED'));assert.throws(()=>f.report({...range,kind:'item',itemId:randomUUID()}),code('RETAIL_REPORT_ITEM_NOT_FOUND'));assert.throws(()=>f.report(range,undefined,{timeZone:'No such zone'}),code('RETAIL_REPORT_TIME_ZONE'));
});

test('corrupt financial or stock records fail visibly instead of silently changing totals',async()=>{
 const f=await fixture(),sale=await f.pay(await f.cart({quantity:3}));await f.refund(sale);for(const mutate of [s=>s.sales[sale.id].lines[0].taxCents++,s=>Object.values(s.refunds)[0].lines[0].quantity=4,s=>Object.values(s.stockAdjustments)[0].delta=0.5,s=>s.sales[sale.id].status='open']){const source=f.register.read();mutate(source);assert.throws(()=>f.report({...range,kind:'movements'},source),code('RETAIL_REPORT_SOURCE_INVALID'));}
});

async function call(api,session,query='',method='GET'){
 let status,body,headers;await api.handle({method},{writeHead(value,fields){status=value;headers=fields;},end(value){body=JSON.parse(value);}},new URL('http://127.0.0.1/api/register/retail-reports'+query),session);return {status,body,headers};
}
function authorize(session){const proof=session.counterActor;if(proof?.authenticated!==true||proof.kind!=='owner'&&!(proof.kind==='staff'&&proof.role==='supervisor'))throw Object.assign(Error('Owner or supervisor required'),{status:403,code:'PRIVATE_REPORTS_REQUIRED'});}

test('API admits owner and supervisor reports, denies cashier before loading, and does not expose costs',async()=>{
 const f=await fixture();await f.pay(await f.cart());let loads=0;const api=createRetailReportsApi({getRegister:async()=>{loads++;return f.register;},store:{read:()=>({settings:f.business})},authorize,now:f.now});
 const owner=await call(api,f.a);assert.equal(owner.status,200);assert.equal(owner.headers['Cache-Control'],'no-store');assert.equal(owner.headers['X-Content-Type-Options'],'nosniff');const supervisor={...f.b,counterActor:{kind:'staff',role:'supervisor',authenticated:true}};supervisor.counterPermissionCheckNow=()=>supervisor.counterActor;assert.equal((await call(api,supervisor)).status,200);const cashier={...supervisor,counterActor:{kind:'staff',role:'counter',authenticated:true}};cashier.counterPermissionCheckNow=()=>cashier.counterActor;await assert.rejects(call(api,cashier),{code:'PRIVATE_REPORTS_REQUIRED'});assert.equal(loads,2);assert.equal(JSON.stringify(owner.body).includes('unitCostCents'),false);
});

test('API rechecks access after awaited source and after report capture before returning private rows or CSV',async()=>{
 for(const phase of ['source','capture']){const f=await fixture();await f.pay(await f.cart());const shown=f.report(range);let reads=0,checks=0;const session={...f.a,counterPermissionCheckNow:()=>session.revoked?{kind:'staff',role:'counter',authenticated:true}:actor},register={read:()=>{reads++;if(phase==='capture')session.revoked=true;return f.register.read();}},api=createRetailReportsApi({getRegister:async()=>{if(phase==='source')session.revoked=true;return register;},store:{read:()=>({settings:f.business})},authorize:async()=>{checks++;},now:f.now});const result=await call(api,session,'?'+new URLSearchParams({...range,format:'csv',captureFingerprint:shown.captureFingerprint}));assert.equal(result.status,403);assert.equal(result.body.csv,undefined);assert.equal(reads,phase==='capture'?1:0);assert.ok(checks>=2);}
});

test('async final permission proofs and a revoked station cannot return a report',async()=>{
 const f=await fixture(),api=createRetailReportsApi({getRegister:async()=>f.register,store:{read:()=>({settings:f.business})},authorize:async()=>{},now:f.now}),asyncProof={...f.a,counterPermissionCheckNow:async()=>actor};assert.equal((await call(api,asyncProof)).status,401);const revoked={...f.a,stationAuthorizationCheckNow:()=>false};await assert.rejects(call(api,revoked),{code:'STATION_REVOKED'});
});

test('API methods duplicates and recovery holds are explicit and leave the source untouched',async()=>{
 const f=await fixture(),before=f.register.read(),api=createRetailReportsApi({getRegister:async()=>f.register,store:{read:()=>({settings:f.business})},authorize,now:f.now});assert.equal((await call(api,f.a,'','POST')).status,405);assert.equal((await call(api,f.a,'?kind=stock&kind=items')).status,400);assert.equal((await call(api,f.a,'?costs=1')).status,400);const held=createRetailReportsApi({getRegister:async()=>f.register,store:{read:()=>({settings:f.business,maintenanceRestorePending:true})},authorize,now:f.now});assert.equal((await call(held,f.a)).status,409);assert.deepEqual(f.register.read(),before);
});

test('a recovery hold beginning during the final access check hides the captured report',async()=>{
 const f=await fixture();let checks=0,held=false;const api=createRetailReportsApi({getRegister:async()=>f.register,store:{read:()=>({settings:f.business,restoreReviewRequired:held})},authorize:async()=>{if(++checks===3)held=true;},now:f.now}),response=await call(api,f.a);assert.equal(response.status,409);assert.equal(response.body.code,'RETAIL_REPORT_RECOVERY_REQUIRED');assert.equal(response.body.rows,undefined);
});

test('integrated register API enforces reports permission and resolves current from the verified register session',async()=>{
 const f=await fixture();await f.pay(await f.cart());await f.pay(await f.cart({session:f.b}),f.b);const store={read:()=>({settings:f.business})},security={requireManager(session){if(session.counterActor?.kind!=='owner')throw Object.assign(Error('Owner required'),{code:'OWNER_REQUIRED',status:403});}},api=createRegisterApi({store,security,registerStore:f.register,now:f.now}),reply=await call(api,f.b,'?stationId=current');assert.equal(reply.status,200);assert.equal(reply.body.filters.stationId,B);assert.equal(reply.body.summary.salesCount,1);let permission;f.b.counterPermissionCheck=async value=>{permission=value;return actor;};await call(api,f.b);assert.equal(permission,'reports');
});

test('local and shared request gates classify every retail report and export as private reports',()=>{
 for(const query of ['', '?kind=stock','?kind=items&format=csv','?kind=refunds'])assert.equal(staffPermission('GET',new URL('http://localhost/api/register/retail-reports'+query)),'reports');
});
