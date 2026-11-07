import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {mkdtemp} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createAppServer} from '../server.mjs';
import {createApi} from '../lib/api.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createCarrierBillingStore} from '../lib/carrier-billing-store.mjs';
import {billCoverage, parseCarrierBill, resolveBillRows, reviewCarrierBill} from '../lib/carrier-billing.mjs';
import {readSquarePayouts} from '../lib/square-payouts.mjs';
import {matchSquareCloseout} from '../lib/store-day-closeout-api.mjs';
import {continuityRequestEffects} from '../lib/business-route-effects.mjs';
import {PRIMARY_STATION_ID} from '../lib/station-context.mjs';
import {fixturePaymentLedger} from './register-test-ledger.mjs';
import {testCipher} from './cluster-update-r04-fixture.mjs';
import {buildAccountingExportReader} from '../lib/accounting-export-reader.mjs';

const date = '2026-11-01';
const now = () => Date.parse(date + 'T19:00:00Z');
const locationId = 'QA_LOCATION', paymentId = 'QA_PAYMENT', refundId = 'QA_REFUND';
const config = {id: randomUUID(), accessToken: 'qa-only-payout-credential', locationId, locationName: 'Synthetic Square store', devices: {}};
const input = value => ({requestId: randomUUID(), ...value});
const money = amount => ({amount, currency: 'USD'});
const start = date + 'T07:00:00.000Z', end = date + 'T19:00:00.001Z';
const transfer = {id: 'PO_QA', location_id: locationId, created_at: date + 'T16:00:00Z', status: 'PAID', amount_money: money(755)};
const squareEntry = ({id, type, gross, fee, net, idOfRefund, idOfPayment = paymentId}) => ({
  id, payout_id: transfer.id, type, gross_amount_money: money(gross), fee_amount_money: money(fee), net_amount_money: money(net),
  ...(type === 'CHARGE' ? {type_charge_details: {payment_id: idOfPayment}} : {type_refund_details: {payment_id: idOfPayment, refund_id: idOfRefund}}),
});
const entries = [
  squareEntry({id:'charge',type:'CHARGE',gross:1200,fee:45,net:1155}),
  squareEntry({id:'refund',type:'REFUND',gross:-600,fee:-20,net:-580,idOfRefund:refundId}),
  squareEntry({id:'other',type:'CHARGE',gross:200,fee:20,net:180,idOfPayment:'QA_OTHER_SOURCE'}),
];

function squareFixture(calls) {
  return async (raw, options) => {
    const url = new URL(raw);
    assert.equal(url.origin, 'https://connect.squareup.com');
    assert.equal(options.method, 'GET');
    assert.equal(options.redirect, 'error');
    assert.equal(options.body, undefined);
    assert.equal(options.headers.Authorization, `Bearer ${config.accessToken}`);
    calls.push(url.pathname + '?' + url.searchParams);
    if (url.pathname === '/v2/payouts') {
      assert.equal(url.searchParams.get('location_id'), locationId);
      assert.equal(url.searchParams.get('begin_time'), start);
      assert.equal(url.searchParams.get('end_time'), end);
      return Response.json({payouts: [transfer]});
    }
    assert.equal(url.pathname, '/v2/payouts/PO_QA/payout-entries');
    return url.searchParams.get('cursor') === 'next' ? Response.json({payout_entries: entries.slice(1)}) : Response.json({payout_entries: entries.slice(0, 1), cursor: 'next'});
  };
}

test('Square payouts are bounded read-only calls and a reused cursor or changed location cannot become evidence', async () => {
  const calls = [];
  const payouts = await readSquarePayouts({config, begin: start, end, fetchImpl: squareFixture(calls)});
  assert.equal(calls.length, 3);
  assert.equal(payouts[0].entries.length, 3);
  const other = {...transfer, location_id: 'QA_OTHER_LOCATION'};
  await assert.rejects(readSquarePayouts({config, begin:start, end, fetchImpl:async()=>Response.json({payouts:[other]})}), {code:'SQUARE_PAYOUT_RESPONSE'});
  await assert.rejects(readSquarePayouts({config, begin:start, end, fetchImpl:async()=>Response.json({cursor:'again'})}), {code:'SQUARE_PAYOUT_RESPONSE'});
  await assert.rejects(readSquarePayouts({config, begin:start, end, fetchImpl:async()=>new Response('', {status:403})}), {code:'SQUARE_PAYOUT_ACCESS'});
});

test('payout matching uses the original ID, exact amount and refund payment, and marks sent, failed and outside refunds separately', async () => {
  const [payout] = await readSquarePayouts({config, begin:start, end, fetchImpl:squareFixture([])});
  const sale = {id:paymentId, locationId, amountCents:1200, receipt:'QA0001', at:1};
  const refund = {id:refundId, paymentId, locationId, amountCents:-600, receipt:'QA0001', at:2};
  const matched = matchSquareCloseout([sale], [refund], [payout], locationId);
  assert.deepEqual(matched.activity.map(row => row.status), ['matched','matched']);
  assert.equal(matched.deposits[0].otherEntries, 1);
  assert.equal(matched.deposits[0].differenceCents, 0);
  const changed = {...payout, status:'SENT', entries:payout.entries.map(row => row.refundId ? {...row, paymentId:'QA_OTHER'} : row)};
  assert.deepEqual(matchSquareCloseout([sale], [refund], [changed], locationId).activity.map(row => row.status), ['sent','review']);
  assert.equal(matchSquareCloseout([sale], [], [payout], locationId).outsideRefunds[0].id, refundId);
  assert.equal(matchSquareCloseout([sale], [], [{...payout,status:'FAILED'}], locationId).activity[0].status,'review');
  assert.equal(matchSquareCloseout([{...sale,locationId:'QA_PREVIOUS'}], [], [payout], locationId).activity[0].status,'other_location');
  assert.equal(matchSquareCloseout([sale], [], [], locationId).activity[0].status,'not_seen');
});

function makeCarrierBill(invoiceNumber, invoiceDate = date) {
  const parsed = parseCarrierBill({carrier:'ups', invoiceNumber, invoiceDate, currency:'USD',
    csv:'tracking_number,description,charge_type,amount_usd\r\n0012345678,Carrier charge,charge,8.55\r\n0012345678,Credit,credit,-1.25\r\n'});
  const shipments = [{id:randomUUID(), carrier:'ups', status:'purchased', packageCount:2, packages:[{sequenceNumber:1,trackingNumber:'0012345678'}, {sequenceNumber:2,trackingNumber:'0012345679'}]}];
  const rows = resolveBillRows(reviewCarrierBill(parsed, shipments));
  const {lines, ...facts} = parsed;
  return {...facts, id:randomUUID(), requestId:randomUUID(), requestFingerprint:'a'.repeat(64), previewToken:randomUUID(),
    rows, coverage:billCoverage(rows), createdAt:now(), stationId:PRIMARY_STATION_ID, stationName:'QA Register', actor:{kind:'owner',name:'QA Owner'}};
}

function cancellation(bill) {
  return {id:randomUUID(), billId:bill.id, reason:'Reviewed replacement', createdAt:now(), stationId:PRIMARY_STATION_ID, stationName:'QA Register',
    actor:{kind:'owner',name:'QA Owner'}, requestId:randomUUID(), requestFingerprint:'b'.repeat(64)};
}

async function fixture(t) {
  const store = createMemoryStore({squareTerminal:config});
  const security = createSecurity({store});
  const register = await createRegisterStore({memory:true, now});
  const billing = await createCarrierBillingStore({memory:true});
  const calls = [];
  await security.setupManager('682451');
  await register.configure(input({expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(key => [key,{exempt:true}]))}));
  const drawer = await register.openTill(input({openingCashCents:1000}));
  let cart = await register.createCart(input());
  const itemId = randomUUID();
  await register.saveCatalog(input({expectedRevision:0,items:[{id:itemId,name:'Synthetic box',category:'products',unitPriceCents:600,unitCostCents:215,trackStock:true,stockQuantity:2,active:true}]}));
  cart = await register.addItem(cart.id,input({expectedRevision:cart.revision,itemId,quantity:2}));
  const attempt = await register.reserveSquare(cart.id,input({expectedRevision:cart.revision,expectedTotalCents:1200}),undefined,{binding:{connectionId:config.id,deviceId:'QA_DEVICE',locationId}});
  await register.claimSquareDispatch(cart.id,attempt.id);
  const {receipt} = await register.reconcileSquare(cart.id,attempt.id,{status:'paid',checkoutId:'QA_CHECKOUT',payment:{id:paymentId,status:'COMPLETED',amountCents:1200,locationId}});
  assert.doesNotMatch(JSON.stringify(receipt), /unitCostCents|costEvidence/);
  const currentCatalog=register.catalog({manager:true});
  await register.saveCatalog(input({expectedRevision:currentCatalog.revision,items:currentCatalog.items.map(item=>({...item,unitCostCents:999}))}));
  await register.reserveSquareRefund(receipt.id,input({lines:[{lineId:receipt.lines[0].id,quantity:1}],reason:'Synthetic return',method:'card'}));
  const reserved = register.read().carts[cart.id].squareRefund.record.id;
  await register.settleSquareRefund(receipt.id,reserved,{id:refundId,status:'COMPLETED'});
  await register.closeTill(input({shiftId:drawer.id,countedCashCents:998}));
  await register.reserveSquareRefund(receipt.id,input({lines:[{lineId:receipt.lines[0].id,quantity:1}],reason:'Synthetic pending return',method:'card'}));
  let waiting=await register.createCart(input());
  waiting=await register.addService(waiting.id,input({expectedRevision:waiting.revision,name:'Synthetic waiting service',amountCents:333}));
  await register.reserveSquare(waiting.id,input({expectedRevision:waiting.revision,expectedTotalCents:333}),undefined,{binding:{connectionId:config.id,deviceId:'QA_DEVICE',locationId}});
  const active = makeCarrierBill('SYN-100'), cancelled = makeCarrierBill('SYN-099'), outside = makeCarrierBill('SYN-200','2026-10-31');
  await billing.update(data=>{data.bills.push(active,cancelled,outside);data.voids.push(cancellation(cancelled));});
  const api = createApi({store,security,registerStore:register,carrierBillingStore:billing,now,fetchImpl:squareFixture(calls),paymentLedger:fixturePaymentLedger});
  const server = await createAppServer({store,security,apiHandler:api});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await server.closeResources();});
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie, csrf;
  async function call(path, body) {
    const headers = {...(cookie ? {Cookie:cookie} : {}), ...(body ? {'X-CSRF-Token':csrf, Origin:origin,'Content-Type':'application/json'} : {})};
    const response = await fetch(origin+path,{method:body?'POST':'GET',headers,...(body?{body:JSON.stringify(body)}:{})});
    if (response.headers.get('set-cookie')) cookie=response.headers.get('set-cookie').split(';')[0];
    const value = await response.json();
    csrf=value.csrfToken||csrf;
    return {status:response.status, value};
  }
  await call('/api/session');
  return {call, calls, register, billing, active};
}

test('owner closeout and bookkeeper export reconcile a real stored card refund and reviewed invoice without mutating anything', async t => {
  const f=await fixture(t), before=f.register.read();
  const route='/api/store-day-closeout';
  assert.equal((await f.call(route+'?square=1')).status,401);
  assert.equal(f.calls.length,0);
  assert.equal((await f.call('/api/unlock',{pin:'682451'})).status,200);
  const local=await f.call(route);
  assert.equal(local.status,200,JSON.stringify(local.value));
  assert.equal(local.value.day,date);
  assert.equal(local.value.drawers[0].differenceCents,-2);
  assert.deepEqual(local.value.card,{paymentsCents:1200,refundsCents:600,pendingPayments:1,pendingRefunds:1});
  assert.doesNotMatch(JSON.stringify(local.value),/Synthetic pending return|Synthetic waiting service/);
  assert.deepEqual(local.value.carrier,{count:1,chargeCents:855,taxCents:0,creditCents:-125,netCents:730,unmatchedLines:0});
  assert.equal(f.calls.length,0);
  const checked=await f.call(route+'?day='+date+'&square=1');
  assert.equal(checked.status,200,JSON.stringify(checked.value));
  assert.equal(checked.value.square.status,'checked');
  assert.deepEqual(checked.value.square.activity.map(row=>row.status),['matched','matched']);
  assert.equal(checked.value.square.deposits[0].differenceCents,0);
  assert.equal(f.calls.length,3);
  assert.equal(JSON.stringify(checked.value).includes(config.accessToken),false);
  assert.equal((await f.call(route+'?day='+date+'&day='+date)).status,400);
  assert.deepEqual(continuityRequestEffects('GET',route),{recordIntent:false,capture:false});
  const payload={from:date,to:date,includeStaff:false};
  const review=await f.call('/api/accounting-export/preview',payload);
  assert.equal(review.status,200,JSON.stringify(review.value));
  assert.equal(review.value.summary.netCollectionsCents,600);
  assert.equal(review.value.summary.controls.collectionsDifferenceCents,0);
  assert.equal(review.value.summary.carrierBilling.netCents,730);
  assert.equal(review.value.summary.carrierBilling.cancelledImports,1);
  const download={reviewed:true,previewId:review.value.previewId,captureFingerprint:review.value.captureFingerprint};
  const downloaded=await f.call('/api/accounting-export/download',download);
  assert.equal(downloaded.status,200,JSON.stringify(downloaded.value));
  const zip=Buffer.from(downloaded.value.base64,'base64').toString('utf8');
  assert.match(zip,/carrier-bill-lines\.csv/);
  assert.match(zip,/square-refunds\.csv/);
  assert.match(zip,/recorded-sale-costs\.csv/);
  assert.match(zip,/"known","catalog_estimate","","2\.15","4\.30"/);
  assert.match(zip,/"QA_PAYMENT","QA_REFUND"/);
  assert.match(zip,/"imported_carrier_invoice_credits","-125","-1\.25"/);
  assert.match(zip,/"partial_boxes"/);
  assert.doesNotMatch(zip,/SYN-200/);
  await f.billing.update(data=>{data.voids.push(cancellation(f.active));});
  assert.equal((await f.call('/api/accounting-export/download',download)).status,409);
  assert.deepEqual(f.register.read(),before);
  assert.equal(f.calls.length,3);
});

test('recorded catalog cost survives protected restart and distinguishes a known zero from an unknown cost', async () => {
  const directory=await mkdtemp(path.join(os.tmpdir(),'closeout-cost-proof-'));
  const options={directory,cipher:testCipher(),restrictPermissions:false,now};
  const register=await createRegisterStore(options);
  const categories=['products','packing','postage','services'];
  await register.configure(input({expectedRevision:0,taxRules:Object.fromEntries(categories.map(key=>[key,{exempt:true}]))}));
  const items=[{id:randomUUID(),name:'Synthetic known zero',category:'products',unitPriceCents:100,unitCostCents:0,active:true},
    {id:randomUUID(),name:'Synthetic unknown cost',category:'products',unitPriceCents:200,active:true}];
  await register.saveCatalog(input({expectedRevision:0,items}));
  let cart=await register.createCart(input());
  for(const item of items)cart=await register.addItem(cart.id,input({expectedRevision:cart.revision,itemId:item.id,quantity:1}));
  await register.pay(cart.id,input({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:300}));
  await register.saveCatalog(input({expectedRevision:register.catalog().revision,items:items.map(item=>({...item,unitCostCents:80}))}));
  const reopened=await createRegisterStore(options),reader=await reopened.financialSnapshot();
  assert.deepEqual(reopened.read().recordedCatalogCosts,register.read().recordedCatalogCosts);
  const bookkeeper=await buildAccountingExportReader({businessName:'Synthetic store',timeZone:'America/Los_Angeles',shipments:[],registerReader:reader,
    logicalSourceBytes:await reader.logicalStateBytes(),assertCurrent:reader.checkCurrent},{from:date,to:date,includeStaff:false},{capturedAt:now()});
  const bytes=bookkeeper.bytes.toString('utf8');
  assert.match(bytes,/"Synthetic known zero","1","known","catalog_estimate","","0\.00","0\.00"/);
  assert.match(bytes,/"Synthetic unknown cost","1","unknown","","catalog_cost_missing","",""/);
});
