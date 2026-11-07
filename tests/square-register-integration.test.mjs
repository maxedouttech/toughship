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
import {createSecurity} from '../lib/security.mjs';
import {createAppServer} from '../server.mjs';
import {PRIMARY_STATION_ID,SECONDARY_STATION_ID} from '../lib/station-context.mjs';
import {SQUARE_TERMINAL_SANDBOX_DEVICE_ID} from '../lib/square-terminal.mjs';
import {fixturePaymentLedger} from './register-test-ledger.mjs';
import {testCipher} from './cluster-update-r04-fixture.mjs';
import {easyPostApiFixture,packageDetails,boxes} from './easypost-fixture.mjs';

const setup='/api/square-terminal/',reg='/api/register/';
const locationId='QA_SQUARE_LOCATION',deviceId='QA_SQUARE_DEVICE',accessToken='qa-only-square-credential';
const taxRules=Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]));

async function fixture(t,{paired=true}={}){
 const store=createMemoryStore(paired?{squareTerminal:{id:randomUUID(),accessToken,locationId,locationName:'Example',devices:{[PRIMARY_STATION_ID]:{deviceId,name:'Front Square Terminal'}}}}:{});
 const security=createSecurity({store}),register=await createRegisterStore({memory:true});
 await security.setupManager('824691');
 await register.configure({requestId:randomUUID(),expectedRevision:0,acceptChecks:true,taxRules});
 const itemId=randomUUID();
 await register.saveCatalog({requestId:randomUUID(),expectedRevision:0,items:[{id:itemId,name:'Sample box',category:'products',unitPriceCents:797,trackStock:true,stockQuantity:1,active:true}]});
 const calls=[],checkouts=new Map(),options={loseReply:false,approved:false,timedOut:false,wrongTotal:false};
 const provider=async(input,init={})=>{
  const url=new URL(input),method=init.method||'GET',sandbox=url.hostname==='connect.squareupsandbox.com',path=url.pathname;
  assert.ok(sandbox||url.hostname==='connect.squareup.com');
  assert.equal(init.headers.Authorization,'Bearer '+accessToken);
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
   assert.equal(checkout.amount_money.amount,sandbox?100:797);
   const saved={...checkout,id:'Checkout'+(checkouts.size+1),location_id:locationId,status:'PENDING'};
   checkouts.set(saved.id,saved);
   if(options.loseReply){options.loseReply=false;throw Error('Simulated lost response after the checkout was sent');}
   return Response.json({checkout:saved});
  }
  if(path==='/v2/terminals/checkouts/search')return Response.json({checkouts:[...checkouts.values()]});
  if(path.startsWith('/v2/payments/')){
   const id=path.split('/').at(-1),checkout=checkouts.get(id.replace('Payment',''));
   const money=options.wrongTotal?{amount:1,currency:'USD'}:checkout.amount_money;
   return Response.json({payment:{id,reference_id:checkout.reference_id,terminal_checkout_id:checkout.id,location_id:locationId,status:'COMPLETED',source_type:'CARD',amount_money:money,total_money:money}});
  }
  const checkout=checkouts.get(path.split('/')[4]);assert.ok(checkout);
  if(path.endsWith('/cancel'))return Response.json({checkout:{...checkout,status:'CANCELED',cancel_reason:'SELLER_CANCELED'}});
  return Response.json({checkout:{...checkout,...(options.approved?{status:'COMPLETED',payment_ids:['Payment'+checkout.id]}:options.timedOut?{status:'CANCELED',cancel_reason:'TIMED_OUT'}:{})}});
 };
 const api=createApi({store,security,registerStore:register,fetchImpl:provider,paymentLedger:fixturePaymentLedger});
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
 return {call,ok,openCart,store,register,options,calls,checkouts,itemId};
}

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
