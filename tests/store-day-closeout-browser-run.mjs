import {createQaRunner} from '../scripts/qa/runner.mjs';
import {settings} from './easypost-fixture.mjs';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {fixturePaymentLedger} from './register-test-ledger.mjs';

import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import path from 'node:path';

const qa=await createQaRunner(import.meta.url), session='store-day-closeout';
const root=path.resolve(process.env.SHIPSIMPLE_QA_CLOSEOUT_PACKAGE||'.');
const app=relative=>import(pathToFileURL(path.join(root,relative)));
const [
 {createAppServer},{createApi},{createSecurity},{createMemoryStore},{createRegisterStore},{createCarrierBillingStore},
 {billCoverage,parseCarrierBill,resolveBillRows,reviewCarrierBill},{PRIMARY_STATION_ID},{createStaffStore},{createStaffService},
]=await Promise.all(['server.mjs','lib/api.mjs','lib/security.mjs','lib/store.mjs','lib/register-store.mjs','lib/carrier-billing-store.mjs','lib/carrier-billing.mjs','lib/station-context.mjs','lib/staff-store.mjs','lib/staff.mjs'].map(app));
const date = '2026-11-05';
const now = () => Date.parse(date + 'T19:00:00Z');
const locationId = 'QA_LOCATION', paymentId = 'QA_PAYMENT', refundId = 'QA_REFUND';
const config = {id: randomUUID(), accessToken: 'qa-only-payout-credential', locationId, locationName: 'Synthetic Square store', devices: {}};
const input = value => ({requestId: randomUUID(), ...value});
const money = amount => ({amount, currency: 'USD'});
const start = date + 'T08:00:00.000Z', end = date + 'T19:00:00.001Z';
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

async function fixture() {
  const store = createMemoryStore({settings,squareTerminal:config});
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
  const staffStore=await createStaffStore({memory:true});
  {
    const staff=createStaffService(staffStore), owner={managerUnlocked:true};
    await staff.savePerson(owner,{requestId:randomUUID(),name:'Closeout Supervisor',pin:'246810',role:'supervisor',active:true});
    await staff.configure(owner,{requestId:randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:0});
  }
  const api = createApi({store,security,staffStore,requireStaffIdentity:true,registerStore:register,carrierBillingStore:billing,now,fetchImpl:squareFixture(calls),paymentLedger:fixturePaymentLedger});
  const server = await createAppServer({store,security,apiHandler:api});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  return {origin,calls,register,billing,server,api};
}

const {origin,calls,register,billing,server,api}=await fixture(),before=register.read(),beforeBills=billing.read();
const cli=args=>qa.exec(session,args,{timeout:65000,maxBuffer:1024*1024});
const summary={toolchain:qa.evidence,cleanup:{ownedResourcesOnly:true}};
const assets=['dist/counter.mjs','dist/store-day-closeout-ui.mjs','dist/accounting-export-ui.mjs'];
let opened=false;
try{
  const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
  for(const asset of assets){
    const response=await fetch(origin+'/'+asset.slice(5));
    assert.equal(response.status,200);
    assert.equal(hash(Buffer.from(await response.arrayBuffer())),hash(await readFile(path.join(root,asset))));
  }
  await cli(['open',origin,'--browser','chrome']);opened=true;
  const {stdout}=await cli(['run-code','--filename','tests/store-day-closeout-browser-flow.mjs']);
  const parsed=stdout.match(/### Result\s*\r?\n([^\r\n]+)/);assert.ok(parsed,stdout);
  const result=JSON.parse(parsed[1]);assert.equal(result.passed,true,JSON.stringify(result));
  assert.equal(calls.length,3);
  assert.deepEqual(register.read(),before);
  assert.deepEqual(billing.read(),beforeBills);
  summary.browser={passed:result.checks.length,failed:0,checks:result.checks};
  summary.businessPreserved=true;
}finally{
 try{if(opened){await cli(['close']);summary.browserClosed=true;}}
 finally{
  server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await server.closeResources();await api.close();
  summary.cleanup.portClosed=await fetch(origin).then(()=>false,error=>error.cause?.code==='ECONNREFUSED');
  assert.equal(summary.cleanup.portClosed,true);
 }
}
await mkdir('output/playwright',{recursive:true});
await writeFile('output/playwright/store-day-closeout-summary.json',JSON.stringify(summary,null,2)+'\n');
console.log(JSON.stringify(summary.browser));