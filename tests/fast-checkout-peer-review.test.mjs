import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {normalizeShipment} from '../lib/shipment.mjs';
import {createFastCheckout} from '../lib/fast-checkout.mjs';
import {easyPostApiFixture,settings,packageDetails} from './easypost-fixture.mjs';
const own=value=>({requestId:randomUUID(),...value}),rules=Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]));
const command=(job,view)=>own({action:'pay',shipmentId:job.id,cartId:view.cart.id,expectedRevision:view.cart.revision,expectedSubtotalCents:view.cart.subtotalCents,expectedTaxCents:view.cart.taxCents,expectedTotalCents:view.cart.totalCents,checkoutSnapshot:view.checkoutSnapshot,tenderedCents:view.cart.totalCents});
for(const change of ['configuration','latest_quote','expiry','packing_catalog'])test(`independent final cash boundary rejects ${change} change after the last async source check`,async()=>{
 let clock=Date.UTC(2099,0,2,16),armed=false,reads=0,activeQuote=true,pending;const now=()=>clock,raw=normalizeShipment(packageDetails,settings,'2099-01-02'),job={id:randomUUID(),quoteId:randomUUID(),status:'prepared',shipment:{...raw,serviceCode:'Ground',label:{format:'ZPL',dpi:203,widthInches:4,heightInches:6}},packingLines:[],packingCatalogRevision:0,customerTotalCents:12000,configFingerprint:'a'.repeat(64)},store=createMemoryStore({settings:structuredClone(settings)}),session={managerUnlocked:true,counterActor:{kind:'owner',authenticated:true,name:'SYNTHETIC OWNER'},async counterPermissionCheck(){return this.counterActor;},counterPermissionCheckNow(){return this.counterActor;}},security={requireManager(){}},expiry=clock+600000;
 const verifyShipment=async()=>{if(armed&&++reads===3)queueMicrotask(()=>{if(change==='latest_quote')activeQuote=false;else if(change==='expiry')clock+=16*60000;else pending=store.update(s=>{if(change==='configuration')s.settings.flatFee='25.00';else s.packingCatalog={revision:1,items:[]};});});return structuredClone(job);},verifyQuote=async()=>({quote:{id:job.quoteId,carrier:'ups',serviceCode:'Ground',serviceName:'UPS Ground',totalCents:12000},shipment:raw,packing:{lines:[]},totalCents:12000,expiresAt:expiry,assertCurrent(){if(!activeQuote||clock>=expiry)throw Object.assign(Error('Original quote changed'),{code:'STALE_QUOTE'});}}),register=await createRegisterStore({memory:true,now,business:()=>store.read().settings,verifyQuote,verifyShipment});await register.configure(own({expectedRevision:0,taxRules:rules}));const fast=createFastCheckout({store,security,getRegister:async()=>register,verifyQuote,verifyShipment,withShipmentLock:(_id,action)=>action(),assertPreparedCurrent:()=>true,now}),view=await fast.execute({action:'begin',shipmentId:job.id},session);armed=true;
 await assert.rejects(fast.execute(command(job,view),session));await pending;assert.equal(Object.keys(register.read().sales).length,0);assert.equal(register.read().fulfillments[job.id],undefined);
});
test('actual main fast cash holds the prepared job lock through payment and refuses a concurrent same-price source replacement',async t=>{
 const f=await easyPostApiFixture(t,{useRealRegister:true});await f.configure();await f.request('/api/register/settings',own({expectedRevision:0,taxRules:rules}));await f.request('/api/packing/catalog',{expectedRevision:0,items:[{id:'pack-a',name:'Synthetic box A',unitPriceCents:300,enabled:true},{id:'pack-b',name:'Synthetic box B',unitPriceCents:300,enabled:true}]});const job=await f.prepare({payload:{packingLines:[{itemId:'pack-a',quantity:1}],packingCatalogRevision:1,expectedCustomerTotalCents:12300}}),view=(await f.request('/api/register/shipping-checkout',{action:'begin',shipmentId:job.id})).body;assert.equal(view.cashReady,true);
 let entered,release,armed=true;const started=new Promise(resolve=>entered=resolve),gate=new Promise(resolve=>release=resolve),original=f.shipmentStore.get.bind(f.shipmentStore);f.shipmentStore.get=async id=>{const value=await original(id);if(armed&&id===job.id){armed=false;entered();await gate;}return value;};const pay=f.request('/api/register/shipping-checkout',command(job,view));await started;
 const changed=await f.request('/api/shipments/prepare',{quoteId:job.quoteId,recipientContact:packageDetails.recipientContact,contentsAllowed:true,packingLines:[{itemId:'pack-b',quantity:1}],packingCatalogRevision:1,expectedCustomerTotalCents:12300});release();const paid=await pay;assert.equal(changed.body.code,'SHIPMENT_BUSY');assert.equal(paid.status,200,JSON.stringify(paid.body));assert.equal(paid.body.receipt.totalCents,12300);assert.equal((await original(job.id)).packingLines[0].itemId,'pack-a');assert.equal((await f.request('/api/register/sales')).body.sales.length,1);assert.equal(f.buyCount(),0);assert.equal(f.prints(),0);
});
test('actual owner disabling carrier purchases after preparation blocks new cash both before and after its preview',async t=>{
 for(const timing of ['before_begin','after_begin']){const f=await easyPostApiFixture(t,{useRealRegister:true});await f.configure();await f.request('/api/register/settings',own({expectedRevision:0,taxRules:rules}));const job=await f.prepare();let view;if(timing==='after_begin'){const initial=await f.request('/api/register/shipping-checkout',{action:'begin',shipmentId:job.id});assert.equal(initial.body.cashReady,true);view=initial.body;}
  const setup=await f.request('/api/shipping/setup',{printerName:f.store.read().shipping.printerName,dpi:203,widthInches:4,heightInches:6,enabledCarriers:[],dhl4x6Validated:false,uspsUntracked4x6Validated:false});assert.equal(setup.status,200,JSON.stringify(setup.body));const result=await f.request('/api/register/shipping-checkout',view?command(job,view):{action:'begin',shipmentId:job.id});assert.equal(result.status,409,JSON.stringify(result.body));assert.equal((await f.request('/api/register/sales')).body.sales.length,0);assert.equal(f.buyCount(),0);assert.equal(f.prints(),0);
 }
});
test('saved prepared payment eligibility rejects loss of printer acceptance or an otherwise valid changed configuration before new cash',async t=>{
 for(const change of [s=>{delete s.shipping.verifiedAt;},s=>{s.shipping.printerName='Other reviewed queue';},s=>{s.shipping.uspsUntracked4x6Validated=true;}]){const f=await easyPostApiFixture(t,{useRealRegister:true});await f.configure();await f.request('/api/register/settings',own({expectedRevision:0,taxRules:rules}));const job=await f.prepare();await f.store.update(change);const result=await f.request('/api/register/shipping-checkout',{action:'begin',shipmentId:job.id});assert.equal(result.status,409,JSON.stringify(result.body));assert.equal((await f.request('/api/register/sales')).body.sales.length,0);assert.equal(f.buyCount(),0);}
});

async function readerCheckoutFixture(){
 const now=()=>Date.UTC(2099,0,2,16),raw=normalizeShipment(packageDetails,settings,'2099-01-02'),job={id:randomUUID(),quoteId:randomUUID(),status:'prepared',shipment:{...raw,serviceCode:'Ground',label:{format:'ZPL',dpi:203,widthInches:4,heightInches:6}},packingLines:[],packingCatalogRevision:0,customerTotalCents:12000,configFingerprint:'a'.repeat(64)},store=createMemoryStore({settings:structuredClone(settings)});let allowed=true;
 const session={counterActor:{kind:'staff',authenticated:true,name:'SYNTHETIC FIRST EMPLOYEE'},counterPermissionCheckNow(){if(!allowed)throw Object.assign(Error('Original employee changed'),{code:'STAFF_SIGN_IN_CHANGED'});return this.counterActor;},async counterPermissionCheck(){return this.counterPermissionCheckNow();}},security={requireManager(){}},verifyShipment=async()=>structuredClone(job),verifyQuote=async()=>({quote:{id:job.quoteId,carrier:'ups',serviceCode:'Ground',serviceName:'UPS Ground',totalCents:12000},shipment:raw,packing:{lines:[]},totalCents:12000,expiresAt:now()+600000,assertCurrent(){return true;}}),register=await createRegisterStore({memory:true,now,business:()=>store.read().settings,verifyQuote,verifyShipment});
 await register.configure(own({expectedRevision:0,taxRules:rules}));const fast=createFastCheckout({store,security,getRegister:async()=>register,verifyQuote,verifyShipment,withShipmentLock:(_id,action)=>action(),assertPreparedCurrent:()=>true,now});return {register,fast,job,session,signOut(){allowed=false;},begin:()=>fast.execute({action:'begin',shipmentId:job.id},session)};
}

test('reopening a paid quote keeps its original packing, receipt and payment proof',async t=>{
 const f=await easyPostApiFixture(t,{useRealRegister:true});
 await f.configure();
 await f.request('/api/register/settings',own({expectedRevision:0,taxRules:rules}));
 const items=['box-a','box-b'].map(id=>({id,name:'Synthetic '+id,unitPriceCents:275,enabled:true}));
 assert.equal((await f.request('/api/packing/catalog',{expectedRevision:0,items})).status,200);
 const original={packingLines:[{itemId:'box-a',quantity:1}],packingCatalogRevision:1,expectedCustomerTotalCents:12275};
 const job=await f.prepare({payload:original});
 const checkout=payload=>f.request('/api/register/shipping-checkout',payload);
 const start=await checkout({action:'begin',shipmentId:job.id});
 const paid=await checkout(command(job,start.body));
 assert.equal(paid.status,200,JSON.stringify(paid.body));
 const payment=async()=>(await f.request('/api/register/shipping/'+job.id+'/payment')).body;
 const proof=await payment();
 assert.equal(proof.paid,true);
 assert.equal(proof.saleId,paid.body.receipt.id);
 const before=await f.shipmentStore.get(job.id),sales=(await f.request('/api/register/sales')).body;
 const prepare=patch=>f.request('/api/shipments/prepare',{
  quoteId:job.quoteId,recipientContact:packageDetails.recipientContact,contentsAllowed:true,...original,...patch,
 });
 const again=await prepare({});
 assert.equal(again.status,200);assert.equal(again.body.id,job.id);
 for(const patch of [
  {packingLines:[{itemId:'box-a',quantity:2}],expectedCustomerTotalCents:12550},
  {packingLines:[{itemId:'box-b',quantity:1}]},
  {packingLines:[],expectedCustomerTotalCents:12000},
 ]){
  const changed=await prepare(patch);
  assert.equal(changed.status,409);
  assert.equal(changed.body.code,'REGISTER_SHIPPING_PAYMENT_REVIEW');
  assert.equal(changed.body.shipmentId,job.id);
  assert.deepEqual(await f.shipmentStore.get(job.id),before);
  assert.deepEqual(await payment(),proof);
 }
 assert.deepEqual((await f.request('/api/register/sales')).body,sales);
 assert.equal(f.buyCount(),0);assert.equal(f.prints(),0);
});

test('register payments and packing edits serialize in either order, including equal-price changes',async()=>{
 const pay=(f,cart)=>f.register.pay(cart.id,own({
  expectedRevision:cart.revision,tenderType:'cash',tenderedCents:cart.totalCents,
 }),f.session);
 const f=await readerCheckoutFixture(),first=await f.begin();
 const [sale,edit]=await Promise.all([
  pay(f,first.cart),f.register.withUnpaidShipmentEdit(f.job,()=>assert.fail('edited after payment')),
 ]);
 assert.equal(edit,null);
 assert.equal(f.register.shippingPayment(f.job).saleId,sale.id);

 const g=await readerCheckoutFixture(),second=await g.begin();
 const update=g.register.withUnpaidShipmentEdit(g.job,async()=>{
  await Promise.resolve();
  g.job.packingLines=[{itemId:'free-box',name:'Synthetic box',quantity:1,unitPriceCents:0,lineTotalCents:0}];
  return g.job;
 });
 await assert.rejects(pay(g,second.cart),{code:'REGISTER_SHIPPING_PRICE_CHANGED'});
 assert.equal((await update).id,g.job.id);
 assert.deepEqual(g.register.snapshot().sales,{});
 assert.deepEqual(g.register.snapshot().fulfillments,{});
});

test('quick shipping reuses its exact unfinished cart without requesting a full financial projection',async()=>{
 const f=await readerCheckoutFixture();f.register.read=()=>{throw Error('A full financial projection must not be requested');};const first=await f.begin(),again=await f.begin();assert.equal(first.cart.id,again.cart.id);assert.equal(again.cart.totalCents,12000);assert.equal(Object.keys(f.register.snapshot().carts).length,1);assert.equal(Object.keys(f.register.snapshot().sales).length,0);
});

test('quick shipping opens the existing Stripe payment without offering a second tender', async () => {
 const f = await readerCheckoutFixture();
 const original = await f.begin();
 await f.register.reserveStripe(original.cart.id, own({
  expectedRevision: original.cart.revision, expectedTotalCents: original.cart.totalCents,
 }), f.session, {
  binding: {connectionId: randomUUID(), deviceId: 'tmr_FixtureA', locationId: 'tml_FixtureA'},
 });
 assert.equal(await f.register.withUnpaidShipmentEdit(f.job,()=>assert.fail('changed a card reservation')),null);
 const view = await f.begin();
 assert.equal(view.cart.id, original.cart.id);
 assert.equal(view.phase, 'review');
 assert.equal(view.cashReady, false);
 assert.match(view.message, /original Stripe payment/);
 await assert.rejects(f.fast.execute(command(f.job, original), f.session), {code: 'FAST_CHECKOUT_NOT_READY'});
 assert.equal(Object.keys(f.register.snapshot().sales).length, 0);
});

test('an empty quick-checkout cart search rechecks original employee after its final asynchronous source wait',async()=>{
 const f=await readerCheckoutFixture(),original=f.register.financialSnapshot.bind(f.register);let arrived,release;const started=new Promise(resolve=>arrived=resolve),held=new Promise(resolve=>release=resolve);f.register.financialSnapshot=async options=>{const reader=await original(options);return {...reader,async *scan(...args){yield* reader.scan(...args);arrived();await held;}};};const pending=f.begin();await started;f.signOut();release();await assert.rejects(pending,{code:'STAFF_SIGN_IN_CHANGED'});assert.deepEqual(f.register.snapshot().carts,{});assert.deepEqual(f.register.snapshot().sales,{});
});

test('an original financial head changed after a quick-checkout search cannot create a second cart',async()=>{
 const f=await readerCheckoutFixture(),original=f.register.financialSnapshot.bind(f.register);let changed;f.register.financialSnapshot=async options=>{const reader=await original(options);return {...reader,async *scan(...args){yield* reader.scan(...args);changed=await f.register.createCart(own());}};};await assert.rejects(f.begin(),{code:'REGISTER_READER_SOURCE_CHANGED'});assert.deepEqual(Object.keys(f.register.snapshot().carts),[changed.id]);assert.deepEqual(f.register.snapshot().sales,{});
});
