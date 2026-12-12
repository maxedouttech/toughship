import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createApi} from '../lib/api.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createRegister,validateRegisterState} from '../lib/register.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createAppServer} from '../server.mjs';
import {PRIMARY_STATION_ID,SECONDARY_STATION_ID} from '../lib/station-context.mjs';
import {SQUARE_TERMINAL_SANDBOX_DEVICE_ID} from '../lib/square-terminal.mjs';
import {fixturePaymentLedger} from './register-test-ledger.mjs';
import {testCipher} from './cluster-update-r04-fixture.mjs';
import {easyPostApiFixture,packageDetails,boxes} from './easypost-fixture.mjs';
import {receiptPrinterFixture,checkCardReceiptCopies} from './receipt-reprint-fixture.mjs';

const setup='/api/square-terminal/',reg='/api/register/';
const locationId='QA_SQUARE_LOCATION',deviceId='QA_SQUARE_DEVICE',accessToken='qa-only-square-credential';
const taxRules=Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]));

async function fixture(t,{paired=true,appRegister=false,printer}={}){
 let clockOffset=0;
 const now=()=>Date.now()+clockOffset;
 const store=createMemoryStore(paired?{squareTerminal:{id:randomUUID(),accessToken,locationId,locationName:'Example',devices:{[PRIMARY_STATION_ID]:{deviceId,name:'Front Square Terminal'}}}}:{});
 const security=createSecurity({store}),register=await createRegisterStore({memory:true,now});
 await security.setupManager('824691');
 await register.configure({requestId:randomUUID(),expectedRevision:0,acceptChecks:true,taxRules});
 const itemId=randomUUID();
 await register.saveCatalog({requestId:randomUUID(),expectedRevision:0,items:[{id:itemId,name:'Sample box',category:'products',unitPriceCents:797,trackStock:true,stockQuantity:1,active:true}]});
 const calls=[],checkouts=new Map(),refunds=new Map(),options={loseReply:false,approved:false,timedOut:false,wrongTotal:false,refundStatus:'PENDING'};
 function paymentRecord(id,checkout){
  const money=options.wrongTotal?{amount:1,currency:'USD'}:checkout.amount_money;
  const related=[...refunds.values()].filter(row=>row.payment_id===id);
  const refunded=related.filter(row=>row.status==='COMPLETED').reduce((n,row)=>n+row.amount_money.amount,0);
  const net={currency:'USD',amount:money.amount-refunded};
  return {id,reference_id:checkout.reference_id,terminal_checkout_id:checkout.id,location_id:locationId,status:options.recoveryPaymentStatus||'COMPLETED',source_type:'CARD',amount_money:net,total_money:net,
   refund_ids:related.map(row=>row.id),refunded_money:{currency:'USD',amount:refunded},version_token:'PaymentVersion'+related.length};
 }
 const provider=async(input,init={})=>{
  const url=new URL(input),method=init.method||'GET',sandbox=url.hostname==='connect.squareupsandbox.com',path=url.pathname;
  assert.ok(sandbox||url.hostname==='connect.squareup.com');
  assert.equal(init.headers.Authorization,'Bearer '+(options.expectedToken??accessToken));
  calls.push({path,method,sandbox});
  if(path==='/v2/locations')return Response.json({locations:[{id:locationId,name:'Example',status:'ACTIVE',currency:'USD',country:'US',capabilities:['CREDIT_CARD_PROCESSING']}]});
  if(path.startsWith('/v2/devices/codes')){
   assert.equal(sandbox,false);const code={id:'TestCode',location_id:locationId,product_type:'TERMINAL_API'};
   return Response.json({device_code:method==='POST'?{...code,status:'UNPAIRED',code:'TESTAB',pair_by:new Date(Date.now()+300_000).toISOString()}:{...code,status:'PAIRED',device_id:deviceId}});
  }
  if(path==='/v2/terminals/checkouts'&&method==='POST'){
   const {idempotency_key,checkout}=JSON.parse(init.body);
   assert.equal(idempotency_key,checkout.reference_id);
   assert.equal(checkout.device_options.device_id,sandbox?SQUARE_TERMINAL_SANDBOX_DEVICE_ID:deviceId);
   assert.equal(checkout.amount_money.amount,sandbox?100:(options.expectedCheckoutTotal??797));
   const saved={...checkout,id:'Checkout'+(checkouts.size+1),location_id:locationId,status:'PENDING'};
   checkouts.set(saved.id,saved);
   if(options.loseReply){options.loseReply=false;throw Error('Simulated lost response after the checkout was sent');}
   return Response.json({checkout:saved});
  }
  if(path==='/v2/terminals/checkouts/search')return Response.json({checkouts:[...checkouts.values()]});
  if(path==='/v2/refunds'&&method==='POST'){
   const body=JSON.parse(init.body),existing=refunds.get(body.idempotency_key);
   calls.at(-1).refundBody=body;
   if(existing)return Response.json({refund:existing});
   assert.match(body.payment_version_token,/^PaymentVersion\d+$/);
   if(options.versionChanged){options.versionChanged=false;return Response.json({errors:[{code:'VERSION_MISMATCH'}]},{status:409});}
   if(options.loseRefundBefore){options.loseRefundBefore=false;throw Error('Simulated failure before reaching Square');}
   const refund={id:'Refund'+(refunds.size+1),location_id:locationId,payment_id:body.payment_id,
    amount_money:body.amount_money,reason:body.reason,status:options.refundStatus};
   refunds.set(body.idempotency_key,refund);
   if(options.loseRefundReply){options.loseRefundReply=false;throw Error('Simulated lost refund reply');}
   return Response.json({refund});
  }
  if(path.startsWith('/v2/refunds/')){
   const id=path.split('/').at(-1),refund=[...refunds.values()].find(row=>row.id===id);
   assert.ok(refund);return Response.json({refund});
  }
  if(path==='/v2/payments'){
   assert.equal(url.searchParams.get('location_id'),locationId);
   assert.ok(Number.isFinite(Date.parse(url.searchParams.get('begin_time'))));
   const payments=options.recoveryPaymentStatus?[...checkouts.values()].map(checkout=>paymentRecord('Payment'+checkout.id,checkout)):[];
   if(options.competingPayment&&payments.length)payments.push({...payments[0],id:'ConflictingPayment'});
   return Response.json({payments});
  }
  if(path.startsWith('/v2/payments/')){
   const id=path.split('/').at(-1),checkout=checkouts.get(id.replace('Payment',''));
   if(!checkout)return Response.json({errors:[{code:'NOT_FOUND'}]},{status:404});
   if(options.onReadPayment)await options.onReadPayment();
   return Response.json({payment:paymentRecord(id,checkout)});
  }
  const checkout=checkouts.get(path.split('/')[4]);assert.ok(checkout);
  if(path.endsWith('/cancel'))return Response.json({checkout:{...checkout,status:'CANCELED',cancel_reason:'SELLER_CANCELED'}});
  return Response.json({checkout:{...checkout,...(options.approved?{status:'COMPLETED',payment_ids:['Payment'+checkout.id]}:options.timedOut?{status:'CANCELED',cancel_reason:'TIMED_OUT',updated_at:options.timedOutAt}:{})}});
 };
 const api=createApi({store,security,registerStore:appRegister?undefined:register,fetchImpl:provider,now,paymentLedger:fixturePaymentLedger,printer});
 const server=await createAppServer({store,security,apiHandler:api});server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await server.closeResources();});
 const origin='http://127.0.0.1:'+server.address().port;
 let cookie,csrf;
 async function call(path,body,method=body===undefined?'GET':'POST',csrfOverride=csrf){
  const response=await fetch(origin+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{'X-CSRF-Token':csrfOverride,Origin:origin,'Content-Type':'application/json'}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];
  const json=await response.json();csrf=json.csrfToken||csrf;return {status:response.status,json};
 }
 async function ok(...args){const result=await call(...args);assert.equal(result.status,200,JSON.stringify(result.json));return result.json;}
 async function openCart(){const cart=await ok(reg+'carts',{requestId:randomUUID()});return ok(reg+'carts/'+cart.id+'/lines',{requestId:randomUUID(),expectedRevision:cart.revision,itemId,quantity:1});}
 await ok('/api/session');
 return {call,ok,openCart,store,register,options,calls,checkouts,refunds,itemId,now,advance:ms=>{clockOffset+=ms;}};
}

test('Square pays the saved mailbox charge once and blocks a competing cash payment or waiver while waiting',async t=>{
 const f=await fixture(t,{appRegister:true});await f.ok('/api/unlock',{pin:'824691'});
 await f.ok(reg+'settings',{requestId:randomUUID(),expectedRevision:0,acceptChecks:true,taxRules});
 const mail='/api/mail-services/';
 const {mailbox}=await f.ok(mail+'mailboxes',{number:'101',size:'Small',active:true,staff:'Fixture owner'});
 const {ratePlan}=await f.ok(mail+'rate-plans',{name:'Sample monthly',size:'Small',periodUnit:'months',periodCount:1,amountCents:797,enabled:true,staff:'Fixture owner'});
 const {lease,charge}=await f.ok(mail+'leases',{requestId:randomUUID(),mailboxId:mailbox.id,ratePlanId:ratePlan.id,startDate:new Date().toISOString().slice(0,10),customer:{name:'Sample Renter',phone:'2095550101'},staff:'Fixture owner'});
 async function cartForCharge(){
  const cart=await f.ok(reg+'carts',{requestId:randomUUID()});
  return f.ok(reg+'carts/'+cart.id+'/source',{requestId:randomUUID(),expectedRevision:cart.revision,sourceType:'mail-services',sourceId:charge.id});
 }
 const cart=await cartForCharge(),duplicate=await cartForCharge(),square=reg+'carts/'+cart.id+'/square/';
 const started=await f.ok(square+'start',{requestId:randomUUID(),expectedRevision:cart.revision,expectedTotalCents:cart.totalCents});
 const waiver=await f.call(mail+'charges/'+charge.id+'/waive',{reason:'Attempt while card is pending',staff:'Fixture owner'});
 assert.equal(waiver.status,409,JSON.stringify(waiver.json));assert.equal(waiver.json.code,'REGISTER_SOURCE_PAYMENT_PENDING');
 const second=await f.call(reg+'carts/'+duplicate.id+'/pay',{requestId:randomUUID(),expectedRevision:duplicate.revision,tenderType:'cash',tenderedCents:duplicate.totalCents});
 assert.equal(second.status,409,JSON.stringify(second.json));assert.equal(second.json.code,'REGISTER_SOURCE_PAYMENT_PENDING');
 f.options.approved=true;
 const result=await f.ok(square+'status',{attemptId:started.squarePayment.id});
 assert.equal(result.receipt.lines[0].sourceId,charge.id);
 const paid=await f.ok(mail+'charges/'+charge.id+'/confirm-payment',{saleId:result.receipt.id,staff:'Fixture owner'});
 assert.equal(paid.charge.status,'paid');
 assert.equal((await f.ok(mail+'leases/'+lease.id)).lease.status,'active');
});

test('Square refunds retain the original request across a lost reply, restore stock once, and stay out of drawer cash',async t=>{
 const spool=receiptPrinterFixture();
 const f=await fixture(t,{printer:spool.printer});await f.ok('/api/unlock',{pin:'824691'});
 await f.register.saveCatalog({requestId:randomUUID(),expectedRevision:1,items:[{id:f.itemId,name:'Sample box',category:'products',unitPriceCents:398,trackStock:true,stockQuantity:2,active:true}]});
 const checkout=await f.ok(reg+'carts',{requestId:randomUUID()});
 const cart=await f.ok(reg+'carts/'+checkout.id+'/lines',{requestId:randomUUID(),expectedRevision:checkout.revision,itemId:f.itemId,quantity:2});
 // The fixture verifies the original provider request against this cart's two-item total.
 f.options.expectedCheckoutTotal=796;
 f.options.approved=true;
 const square=reg+'carts/'+cart.id+'/square/';
 const started=await f.ok(square+'start',{requestId:randomUUID(),expectedRevision:cart.revision,expectedTotalCents:796});
 const {receipt}=await f.ok(square+'status',{attemptId:started.squarePayment.id});
 const route=reg+'sales/'+receipt.id+'/refunds';
 const input={requestId:randomUUID(),lines:[{lineId:receipt.lines[0].id,quantity:1}],method:'card',reason:'Returned item',restock:true};
 f.options.loseRefundReply=true;
 const lost=await f.ok(route,input);
 assert.equal(lost.status,'review');
 const refundBodies=()=>f.calls.filter(call=>call.refundBody).map(call=>call.refundBody);
 const [sent]=refundBodies();
 assert.equal(sent.reason,'ToughShip refund '+sent.idempotency_key);
 assert.equal((await f.ok(route)).status,'review');
 assert.equal(f.register.catalog().items[0].stockQuantity,0);
 assert.equal((await f.call(route,{...input,requestId:randomUUID()})).status,409);
 assert.equal((await f.ok(route,{method:'card',action:'check'})).status,'pending');
 const first=[...f.refunds.values()][0];first.status='COMPLETED';
 const done=await f.ok(route,{method:'card',action:'check'});
 assert.equal(done.refund.squareRefundId,first.id);
 assert.equal(done.refund.totalCents,398);
 assert.equal(f.register.catalog().items[0].stockQuantity,1);
 assert.equal((await f.ok(route,input)).refund.id,done.refund.id);
 const mismatch={...input,requestId:randomUUID()};
 f.options.versionChanged=true;
 assert.equal((await f.ok(route,mismatch)).status,'failed');
 assert.equal((await f.ok(route,mismatch)).status,'failed','Do not redispatch a rejected original request');
 assert.equal(f.refunds.size,1);
 f.options.refundStatus='COMPLETED';
 f.options.loseRefundBefore=true;
 const nextInput={...input,requestId:randomUUID()};
 assert.equal((await f.ok(route,nextInput)).status,'review');
 // Replay the equivalent in-flight row from an installation predating the reason marker.
 const prior=f.register.snapshot(),row=prior.carts[cart.id].squareRefund;
 assert.equal(row.squareReasonVersion,2);
 row.squareReasonVersion=3;
 assert.throws(()=>validateRegisterState(prior),{code:'REGISTER_STORAGE_UNAVAILABLE'});
 delete row.squareReasonVersion;
 validateRegisterState(prior);
 const previous=createRegister({update:run=>run(prior)});
 const retry=await previous.claimSquareRefund(receipt.id,row.record.id,'DifferentVersion');
 assert.equal(retry.dispatches,2);
 assert.equal(retry.squareReasonVersion,undefined);
 assert.equal(retry.version,refundBodies().at(-1).payment_version_token);
 const checking=await f.ok(route,{method:'card',action:'check'});
 assert.equal(checking.status,'review');
 assert.equal(checking.canResume,true);
 assert.equal(f.calls.filter(row=>row.path==='/v2/refunds'&&row.method==='POST').length,3,'Check never initiates a refund');
 const next=await f.ok(route,{method:'card',action:'resume'});
 assert.equal(next.refund.totalCents,398);
 assert.equal(f.register.catalog().items[0].stockQuantity,2);
 assert.equal(f.calls.filter(row=>row.path==='/v2/refunds'&&row.method==='POST').length,4);
 assert.deepEqual(refundBodies().at(-1),refundBodies().at(-2),'Resume sends the identical Square request');
 assert.equal(f.refunds.size,2);
 const report=await f.ok(reg+'reports');
 assert.equal(report.totals.cardRefundedCents,796);
 assert.equal(report.totals.checkRefundedCents,0);
 assert.equal(report.totals.expectedCashCents,0);
 await checkCardReceiptCopies({ok:f.ok,store:f.store,fixture:spool,receipt,providerCalls:f.calls,itemId:f.itemId});
});

test('An owner can recover the original Square sale from another register without creating a checkout',async t=>{
 const f=await fixture(t);
 const remote={stationId:SECONDARY_STATION_ID,stationName:'Packing counter',sharedStore:true,
  counterActor:{kind:'staff',staffId:randomUUID(),name:'Alex',role:'cashier'}};
 const opened=await f.register.createCart({requestId:randomUUID()},remote);
 const cart=await f.register.addItem(opened.id,{requestId:randomUUID(),expectedRevision:opened.revision,itemId:f.itemId,quantity:1},remote);
 const row=await f.register.reserveSquare(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision},remote,{binding:{connectionId:f.store.read().squareTerminal.id,locationId,deviceId}});
 await f.register.claimSquareDispatch(cart.id,row.id,remote);
 f.checkouts.set('OriginalCheckout',{id:'OriginalCheckout',reference_id:row.id,location_id:locationId,device_options:{device_id:deviceId},amount_money:{currency:'USD',amount:797},status:'PENDING'});
 f.options.approved=true;
 const input={cartId:cart.id,attemptId:row.id};
 assert.equal((await f.call(setup+'recover',input)).status,401);
 await f.ok('/api/unlock',{pin:'824691'});
 f.options.expectedToken='qa-only-square-replacement';
 const connection=await f.ok(setup+'locations',{mode:'production',accessToken:f.options.expectedToken});
 await f.ok(setup+'setup',{setupId:connection.setupId,locationId});
 assert.equal(f.store.read().squareTerminal.id,row.connectionId);
 assert.equal((await f.call(setup+'recover',{...input,attemptId:randomUUID()})).status,409);
 const result=await f.ok(setup+'recover',input);
 assert.equal(result.receipt.stationId,SECONDARY_STATION_ID);
 assert.equal(result.receipt.actor.name,'Alex');
 assert.equal((await f.ok(setup+'recover',input)).receipt.id,result.receipt.id);
 assert.equal(f.calls.filter(row=>row.path==='/v2/terminals/checkouts'&&row.method==='POST').length,0);
});

test('Square setup keeps the sandbox and credentials out of the store, and pairs a live terminal to this register',async t=>{
 const f=await fixture(t,{paired:false});
 assert.equal((await f.call(setup+'setup')).status,401);
 await f.ok('/api/unlock',{pin:'824691'});
 const sandbox=await f.ok(setup+'locations',{mode:'sandbox',accessToken});
 assert.ok(sandbox.setupId);assert.ok(!JSON.stringify(sandbox).includes(accessToken));
 assert.equal((await f.call(setup+'setup',{setupId:sandbox.setupId,locationId})).status,400);
 assert.equal((await f.ok(setup+'test',{setupId:sandbox.setupId,locationId})).status,'pending');
 f.options.approved=true;
 assert.equal((await f.ok(setup+'test',{setupId:sandbox.setupId,locationId})).status,'completed');
 assert.equal((await f.ok(setup+'test',{setupId:sandbox.setupId,locationId})).status,'completed');
 assert.equal(f.store.read().squareTerminal,undefined);
 assert.equal(f.register.publicState().saleCount,0);
 const live=await f.ok(setup+'locations',{mode:'production',accessToken});
 await f.ok(setup+'setup',{setupId:live.setupId,locationId});
 assert.equal((await f.ok(setup+'pair',{})).pairing.code,'TESTAB');
 const paired=await f.ok(setup+'pair/check',{});
 assert.equal(paired.device.deviceId,deviceId);assert.ok(!JSON.stringify(paired).includes(accessToken));
 assert.equal((await f.ok(reg+'state')).squareTerminal.available,true);
 assert.equal((await f.ok(setup+'device',{},'DELETE')).device,null);
 assert.equal((await f.ok(reg+'state')).squareTerminal.available,false);
});

test('Lost checkout replies, timeouts and a mismatched payment keep the exact cart held until Square confirms it',async t=>{
 const f=await fixture(t),cart=await f.openCart(),root=reg+'carts/'+cart.id;
 const input={requestId:randomUUID(),expectedRevision:cart.revision,expectedTotalCents:797};
 assert.equal((await f.call(root+'/square/start',input,'POST','wrong')).status,403);
 f.options.loseReply=true;
 const started=await f.ok(root+'/square/start',input),attemptId=started.squarePayment.id;
 assert.equal(started.squarePayment.status,'review');
 assert.ok(!Object.hasOwn(started.cart,'squareAttempt'));
 assert.equal(f.register.publicState().saleCount,0);
 const blocked=await f.call(root+'/pay',{requestId:randomUUID(),expectedRevision:started.cart.revision,tenderedCents:797});
 assert.equal(blocked.json.code,'REGISTER_SQUARE_PAYMENT_ACTIVE');
 const other=await f.openCart();
 await assert.rejects(f.register.resumeUnpaidCart(cart.id,{requestId:randomUUID(),expectedRevision:started.cart.revision},{stationId:SECONDARY_STATION_ID,stationName:'Other counter'}),error=>error.code==='REGISTER_SQUARE_PAYMENT_ACTIVE');
 const stock=await f.call(reg+'carts/'+other.id+'/pay',{requestId:randomUUID(),expectedRevision:other.revision,tenderedCents:797});
 assert.equal(stock.json.code,'REGISTER_SQUARE_STOCK_RESERVED');
 const catalog=f.register.catalog();
 await f.register.saveCatalog({requestId:randomUUID(),expectedRevision:catalog.revision,items:[{...catalog.items[0],unitPriceCents:999}]});
 assert.equal((await f.ok(root)).totalCents,797);
 f.options.timedOut=true;
 assert.equal((await f.ok(root+'/square/status',{attemptId})).squarePayment.status,'review');
 f.options.approved=true;f.options.wrongTotal=true;
 assert.equal((await f.ok(root+'/square/status',{attemptId})).squarePayment.status,'review');
 f.options.wrongTotal=false;
 const saved=await f.ok(root+'/square/status',{attemptId});
 assert.equal(saved.receipt.totalCents,797);
 assert.equal(saved.receipt.payment.cardAppliedCents,797);
 assert.equal(saved.receipt.payment.cashAppliedCents,0);
 assert.equal((await f.ok(root+'/square/start',input)).receipt.id,saved.receipt.id);
 assert.equal(f.register.publicState().saleCount,1);
 assert.equal(f.register.catalog().items[0].stockQuantity,0);
 assert.equal(f.checkouts.size,1);
 await f.ok('/api/unlock',{pin:'824691'});
 const refund=await f.call(reg+'sales/'+saved.receipt.id+'/refunds',{requestId:randomUUID(),method:'cash',lines:[{lineId:saved.receipt.lines[0].id,quantity:1}],reason:'Sample refund'});
 assert.equal(refund.json.code,'REGISTER_SQUARE_REFUND_REQUIRED');
});

async function startTimedOutSquarePayment(f){
 const cart=await f.openCart(),root=reg+'carts/'+cart.id;
 const started=await f.ok(root+'/square/start',{requestId:randomUUID(),expectedRevision:cart.revision,expectedTotalCents:797});
 const attemptId=started.squarePayment.id;
 f.options.timedOut=true;
 f.options.timedOutAt=new Date(f.now()).toISOString();
 assert.equal((await f.ok(root+'/square/status',{attemptId})).squarePayment.status,'review');
 return {cart,root,attemptId};
}

test('Square timeout with no matching payment stays held even after owner review',async t=>{
 const f=await fixture(t),{cart,root,attemptId}=await startTimedOutSquarePayment(f);
 const request={cartId:cart.id,attemptId};
 assert.equal((await f.call(setup+'recover',request)).status,401);
 await f.ok('/api/unlock',{pin:'824691'});
 f.advance(180_000);
 const result=await f.ok(setup+'recover',request);
 assert.equal(result.squarePayment.status,'review');
 assert.match(result.message,/has not confirmed/);
 assert.equal(f.register.publicState().saleCount,0);
 assert.equal((await f.call(root+'/pay',{requestId:randomUUID(),expectedRevision:result.cart.revision,tenderedCents:797})).json.code,'REGISTER_SQUARE_PAYMENT_ACTIVE');
 assert.equal(f.checkouts.size,1);
});

test('Owner recovers a matching completed Square payment while its checkout still shows timeout',async t=>{
 const f=await fixture(t),{cart,attemptId}=await startTimedOutSquarePayment(f);
 await f.ok('/api/unlock',{pin:'824691'});
 f.options.recoveryPaymentStatus='COMPLETED';
 const request={cartId:cart.id,attemptId};
 const unrelated=await f.ok(setup+'recover',{...request,paymentId:'UnrelatedPayment'});
 assert.equal(unrelated.squarePayment.status,'review');
 assert.equal(f.register.publicState().saleCount,0);
 const result=await f.ok(setup+'recover',{...request,paymentId:'PaymentCheckout1'});
 assert.equal(result.squarePayment.status,'paid');
 assert.equal(result.receipt.payment.paymentId,'PaymentCheckout1');
 assert.equal(result.receipt.totalCents,797);
 assert.equal((await f.ok(setup+'recover',request)).receipt.id,result.receipt.id);
 assert.equal(f.register.snapshot().carts[cart.id].squareRecoveryHistory.length,1);
 assert.equal(f.register.snapshot().carts[cart.id].squareRecoveryHistory[0].providerStatus,'COMPLETED');
 assert.equal(f.register.publicState().saleCount,1);
 assert.equal(f.checkouts.size,1);
});

test('A stable Square timeout releases the hold only with a verified final failed payment',async t=>{
 const f=await fixture(t),{cart,root,attemptId}=await startTimedOutSquarePayment(f);
 await f.ok('/api/unlock',{pin:'824691'});
 const request={cartId:cart.id,attemptId,paymentId:'PaymentCheckout1'};
 f.options.recoveryPaymentStatus='FAILED';
 assert.equal((await f.ok(setup+'recover',request)).squarePayment.status,'review');
 f.advance(180_000);
 f.options.competingPayment=true;
 assert.equal((await f.ok(setup+'recover',request)).squarePayment.status,'review');
 f.options.competingPayment=false;
 const recovered=await f.ok(setup+'recover',request);
 assert.equal(recovered.squarePayment.status,'canceled');
 assert.equal(recovered.cart.squareRecoveryHistory,undefined);
 const [entry]=f.register.snapshot().carts[cart.id].squareRecoveryHistory;
 assert.equal(entry.attemptId,attemptId);
 assert.equal(entry.checkoutId,'Checkout1');
 assert.equal(entry.paymentId,'PaymentCheckout1');
 assert.equal(entry.providerStatus,'FAILED');
 assert.equal(entry.amountCents,797);
 assert.equal(entry.stationId,PRIMARY_STATION_ID);
 assert.equal(entry.actor.kind,'owner');
 assert.equal(f.register.publicState().saleCount,0);
 assert.equal(f.register.catalog().items[0].stockQuantity,1);
 assert.equal((await f.ok(root+'/pay',{requestId:randomUUID(),expectedRevision:recovered.cart.revision,tenderedCents:797})).totalCents,797);
 assert.deepEqual(f.register.snapshot().carts[cart.id].squareRecoveryHistory,[entry]);
 assert.equal(f.checkouts.size,1);
});

test('Square owner lock during provider verification keeps the held sale intact',async t=>{
 const f=await fixture(t),{cart,root,attemptId}=await startTimedOutSquarePayment(f);
 await f.ok('/api/unlock',{pin:'824691'});
 f.options.recoveryPaymentStatus='COMPLETED';
 let entered,release;
 const reading=new Promise(resolve=>{entered=resolve;}),paused=new Promise(resolve=>{release=resolve;});
 f.options.onReadPayment=async()=>{entered();await paused;};
 const pending=f.call(setup+'recover',{cartId:cart.id,attemptId,paymentId:'PaymentCheckout1'});
 await reading;
 try{await f.ok('/api/lock',{});}finally{release();}
 assert.ok([401,403,409].includes((await pending).status));
 assert.equal((await f.ok(root)).squarePayment.status,'review');
 assert.equal(f.register.publicState().saleCount,0);
});

test('A protected register journal reopens the original Square hold and then commits one paid receipt',async t=>{
 const tempRoot=path.resolve(os.tmpdir()),directory=await mkdtemp(path.join(tempRoot,'shipsimple-square-reopen-'));
 t.after(async()=>{
  assert.equal(path.dirname(path.resolve(directory)),tempRoot);
  assert.ok(path.basename(directory).startsWith('shipsimple-square-reopen-'));
  await rm(directory,{recursive:true,force:true});
 });
 const options={directory,cipher:testCipher(),restrictPermissions:false};
 const first=await createRegisterStore(options);
 await first.configure({requestId:randomUUID(),expectedRevision:0,acceptChecks:true,taxRules});
 const cart=await first.createCart({requestId:randomUUID()});
 const priced=await first.addService(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,name:'Sample service',amountCents:797});
 const pending=await first.reserveSquare(cart.id,{requestId:randomUUID(),expectedRevision:priced.revision},undefined,{binding:{connectionId:randomUUID(),locationId,deviceId}});
 await first.claimSquareDispatch(cart.id,pending.id);
 const reopened=await createRegisterStore(options);
 assert.equal(reopened.readSquare(cart.id).id,pending.id);
 assert.equal(reopened.readSquare(cart.id).dispatchCount,1);
 await assert.rejects(reopened.pay(cart.id,{requestId:randomUUID(),expectedRevision:priced.revision+1,tenderedCents:797}),error=>error.code==='REGISTER_SQUARE_PAYMENT_ACTIVE');
 const saved=await reopened.reconcileSquare(cart.id,pending.id,{status:'paid',checkoutId:'OriginalCheckout',payment:{id:'OriginalPayment',status:'COMPLETED',amountCents:797,locationId}});
 const final=await createRegisterStore(options);
 assert.equal(final.cart(cart.id).receipt.id,saved.receipt.id);
 assert.equal(final.publicState().saleCount,1);
 assert.equal(final.report().totals.cardReceivedCents,797);
 assert.equal(final.report().totals.expectedCashCents,0);
});

test('A prepared two-box shipment waits for the exact Square payment and checks for a Square refund before buying',async t=>{
 let checkout,approved=false,refunded=false;
 const f=await easyPostApiFixture(t,{useRealRegister:true,providerFetch:carrier=>async(input,init)=>{
  const url=new URL(input);
  if(url.origin!=='https://connect.squareup.com')return carrier.fetchImpl(input,init);
  if(url.pathname==='/v2/terminals/checkouts'){
   const original=JSON.parse(init.body).checkout;
   assert.equal(original.amount_money.amount,12000);
   checkout={...original,id:'ShippingCheckout',location_id:locationId,status:'PENDING'};
   return Response.json({checkout});
  }
  if(url.pathname==='/v2/terminals/checkouts/ShippingCheckout')return Response.json({checkout:approved?{...checkout,status:'COMPLETED',payment_ids:['ShippingPayment']}:checkout});
  assert.equal(url.pathname,'/v2/payments/ShippingPayment');
  return Response.json({payment:{id:'ShippingPayment',reference_id:checkout.reference_id,terminal_checkout_id:checkout.id,location_id:locationId,source_type:'CARD',status:'COMPLETED',amount_money:checkout.amount_money,total_money:checkout.amount_money,...(refunded?{refunded_money:checkout.amount_money}:{})}});
 }});
 await f.store.update(data=>{data.squareTerminal={id:randomUUID(),accessToken,locationId,locationName:'Example',devices:{[PRIMARY_STATION_ID]:{deviceId,name:'Front Terminal'}}};});
 async function ok(path,body){const response=await f.request(path,body);assert.equal(response.status,200,JSON.stringify(response.body));return response.body;}
 assert.equal((await f.configure()).status,200);
 await ok(reg+'settings',{requestId:randomUUID(),expectedRevision:0,acceptChecks:true,taxRules});
 const job=await f.prepare({details:{...packageDetails,packages:boxes}});
 const empty=await ok(reg+'carts',{requestId:randomUUID()}),root=reg+'carts/'+empty.id;
 const cart=await ok(root+'/shipping',{requestId:randomUUID(),expectedRevision:empty.revision,quoteId:job.quoteId,shipmentId:job.id,packingLines:[],packingCatalogRevision:0});
 const pending=await ok(root+'/square/start',{requestId:randomUUID(),expectedRevision:cart.revision});
 const fast=await ok(reg+'shipping-checkout',{action:'begin',shipmentId:job.id});
 assert.equal(fast.phase,'review');assert.equal(fast.cashReady,false);
 assert.equal((await ok(reg+'shipping/'+job.id+'/payment')).paid,false);
 assert.equal(f.buyCount(),0);
 approved=true;
 const {receipt}=await ok(root+'/square/status',{attemptId:pending.squarePayment.id});
 assert.equal(receipt.payment.cardAppliedCents,12000);
 assert.equal((await ok(reg+'shipping/'+job.id+'/payment')).saleId,receipt.id);
 const purchase='/api/shipments/'+job.id+'/purchase';
 refunded=true;
 assert.equal((await f.request(purchase,{saleId:receipt.id})).body.code,'SQUARE_PAYMENT_REVIEW');
 assert.equal(f.buyCount(),0);
 refunded=false;
 assert.equal((await ok(purchase,{saleId:receipt.id})).labelCount,2);
 assert.equal(f.buyCount(),1);
});
