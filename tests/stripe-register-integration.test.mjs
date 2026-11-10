import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createRegisterStore} from '../lib/register-store.mjs';
import {RegisterError} from '../lib/register.mjs';
import {createStripeRegisterApi} from '../lib/stripe-register-api.mjs';
import {PRIMARY_STATION_ID,SECONDARY_STATION_ID} from '../lib/station-context.mjs';
import {testCipher} from './cluster-update-r04-fixture.mjs';
import {easyPostApiFixture,packageDetails,boxes} from './easypost-fixture.mjs';

const taxRules=Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]));
const locationId='tml_FixtureLocation',deviceId='tmr_FixtureReader',accessToken='rk_live_FixtureNotARealKey';
const connection=()=>({id:randomUUID(),mode:'production',locationId,locationName:'Fixture store',accessToken,
  devices:{[PRIMARY_STATION_ID]:{deviceId,name:'Front counter reader',deviceType:'stripe_s700'}}});
const startBody=cart=>({requestId:randomUUID(),expectedRevision:cart.revision,expectedTotalCents:cart.totalCents});

function providerFixture(){
  const intents=new Map(),requests=new Map(),posts=[];
  let action=null;
  const options={loseProcess:false,cancelFailures:0,refunded:false,wrongAmount:false,onReaderRead:null};
  async function fetchImpl(input,init){
    const url=new URL(input),{method,headers,body}=init,key=headers['Idempotency-Key'];
    assert.equal(url.origin,'https://api.stripe.com');
    assert.equal(headers.Authorization,'Bearer '+accessToken);
    if(method==='POST')posts.push({path:url.pathname,key});
    if(url.pathname==='/v1/payment_intents'&&method==='POST'){
      const existing=requests.get(key);
      if(existing)return Response.json(existing);
      const intent={object:'payment_intent',id:'pi_Fixture'+(intents.size+1),livemode:true,status:'requires_payment_method',
        currency:'usd',amount:Number(body.get('amount')),amount_received:0,confirmation_method:'automatic',capture_method:'automatic',
        payment_method_types:['card_present'],metadata:Object.fromEntries(['reference','reader','location'].map(label=>{
          const name='shipsimple_'+label;
          return [name,body.get('metadata['+name+']')];
        })),client_secret:'fixture-client-secret'};
      intents.set(intent.id,intent);
      requests.set(key,intent);
      return Response.json(intent);
    }
    const readerPath='/v1/terminal/readers/'+deviceId;
    if(url.pathname.startsWith(readerPath)){
      if(url.pathname===readerPath)options.onReaderRead?.();
      if(url.pathname.endsWith('/process_payment_intent')){
        action={type:'process_payment_intent',status:'in_progress',process_payment_intent:{payment_intent:body.get('payment_intent')}};
        if(options.loseProcess){options.loseProcess=false;throw Error('Fixture lost the Stripe response after reader dispatch');}
      }
      if(url.pathname.endsWith('/cancel_action')){
        if(requests.has(key))return Response.json({}, {status:503});
        if(options.cancelFailures>0){
          options.cancelFailures--;
          requests.set(key,true);
          return Response.json({}, {status:503});
        }
        action=null;
      }
      return Response.json({object:'terminal.reader',id:deviceId,device_type:'stripe_s700',label:'Front counter reader',
        status:'online',livemode:true,location:locationId,action});
    }
    const intent=intents.get(url.pathname.split('/')[3]);
    assert.ok(intent,url.pathname);
    if(url.pathname.endsWith('/cancel')){
      assert.equal(intent.status,'requires_payment_method');
      intent.status='canceled';
    }
    const charge={id:'ch_Fixture',object:'charge',payment_intent:intent.id,amount:intent.amount,amount_captured:intent.amount,
      amount_refunded:options.refunded?1:0,refunded:false,disputed:false,livemode:true,currency:'usd',status:'succeeded',
      paid:true,captured:true,payment_method_details:{type:'card_present',card_present:{last4:'4242'}}};
    return Response.json({...intent,...(options.wrongAmount?{amount:intent.amount+1}:{}),
      ...(url.searchParams.has('expand[]')?{latest_charge:charge}:{})});
  }
  function paid(){
    const intent=intents.get(action.process_payment_intent.payment_intent);
    intent.status='succeeded';
    intent.amount_received=intent.amount;
    action.status='succeeded';
  }
  function declined(){
    action.status='failed';
    action.failure_code='card_declined';
  }
  return {fetchImpl,options,paid,declined,posts,intents};
}

function capture(){
  let value;
  const res={writeHead(status){assert.equal(status,200);},end(json){value=JSON.parse(json);}};
  return {res,get:()=>value};
}

test('Stripe restores a lost reader result after a protected journal restart and saves it once for the original employee',async t=>{
  const temp=path.resolve(os.tmpdir()),directory=await mkdtemp(path.join(temp,'shipsimple-stripe-reopen-'));
  t.after(async()=>{
    assert.equal(path.dirname(path.resolve(directory)),temp);
    assert.ok(path.basename(directory).startsWith('shipsimple-stripe-reopen-'));
    await rm(directory,{recursive:true,force:true});
  });
  const storage={directory,cipher:testCipher(),restrictPermissions:false};
  let register=await createRegisterStore(storage);
  await register.configure({requestId:randomUUID(),expectedRevision:0,taxRules});
  const employee={kind:'staff',staffId:randomUUID(),name:'Alex Fixture',role:'cashier'};
  const original={stationId:PRIMARY_STATION_ID,stationName:'Front counter',counterActor:employee,counterPermissionCheckNow:()=>employee};
  const other={stationId:SECONDARY_STATION_ID,stationName:'Packing counter'};
  const owner={kind:'owner',name:'Fixture owner',authenticated:true};
  const recovery={...other,counterActor:owner,counterPermissionCheckNow:()=>owner};
  const config=connection(),provider=providerFixture();
  const app=()=>createStripeRegisterApi({getConfig:()=>config,getRegister:async()=>register,fetchImpl:provider.fetchImpl,
    canOperate(){},requireOwner(session){assert.equal(session,recovery);},withConfiguration:work=>work(),security:{rateLimit(){}}});
  let api=app();
  const itemId=randomUUID();
  await register.saveCatalog({requestId:randomUUID(),expectedRevision:0,items:[{id:itemId,name:'Example carton',category:'products',
    unitPriceCents:790,trackStock:true,stockQuantity:1,active:true}]});
  async function open(){
    const empty=await register.createCart({requestId:randomUUID()},original);
    return register.addItem(empty.id,{requestId:randomUUID(),expectedRevision:empty.revision,itemId,quantity:1},original);
  }
  const cart=await open(),duplicate=await open(),input=startBody(cart),attemptUrl=new URL('http://127.0.0.1/api/register/carts/'+cart.id+'/stripe/start');
  const started=capture();
  provider.options.loseProcess=true;
  await api.cart({method:'POST'},started.res,attemptUrl,original,input);
  const {stripePayment}=started.get();
  assert.equal(stripePayment.status,'review');
  assert.equal(started.get().cart.stripeAttempt,undefined);
  assert.ok(!JSON.stringify(started.get()).includes('fixture-client-secret'));
  const proof=register.readStripe(cart.id,original);
  assert.ok(proof.intentId);
  assert.equal(proof.effects.process,1);
  register=await createRegisterStore(storage);
  api=app();
  assert.equal(register.readStripe(cart.id,original).id,proof.id);
  const pending=register.cart(cart.id,original);
  await assert.rejects(register.pay(cart.id,{...startBody(pending),tenderedCents:790},original),{code:'REGISTER_STRIPE_PAYMENT_ACTIVE'});
  await assert.rejects(register.pay(duplicate.id,{...startBody(duplicate),tenderedCents:790},original),{code:'REGISTER_STRIPE_STOCK_RESERVED'});
  await assert.rejects(register.resumeUnpaidCart(cart.id,{requestId:randomUUID(),expectedRevision:pending.revision},other),{code:'REGISTER_STRIPE_PAYMENT_ACTIVE'});
  const verify=capture();
  provider.paid();
  provider.options.wrongAmount=true;
  await api.recover(verify.res,{cartId:cart.id,attemptId:stripePayment.id},recovery);
  assert.equal(verify.get().stripePayment.status,'review');
  provider.options.wrongAmount=false;
  const paid=capture();
  await api.recover(paid.res,{cartId:cart.id,attemptId:stripePayment.id},recovery);
  const {receipt}=paid.get();
  assert.equal(receipt.stationId,PRIMARY_STATION_ID);
  assert.equal(receipt.actor.name,employee.name);
  assert.equal(receipt.payment.provider,'stripe');
  assert.equal(receipt.payment.cardAppliedCents,790);
  assert.equal(register.catalog().items[0].stockQuantity,0);
  const repeated=capture();
  await api.cart({method:'POST'},repeated.res,attemptUrl,original,input);
  assert.equal(repeated.get().receipt.id,receipt.id);
  const reopened=await createRegisterStore(storage);
  assert.equal(reopened.publicState().saleCount,1);
  assert.equal(reopened.report().totals.cardReceivedCents,790);
  assert.equal(reopened.report().totals.expectedCashCents,0);
  assert.equal(provider.posts.length,2);
  await assert.rejects(register.refund(receipt.id,{requestId:randomUUID(),method:'cash'}),{code:'REGISTER_STRIPE_REFUND_REQUIRED'});
});

test('Stripe refuses to dispatch to the reader when the employee changes during provider preflight',async()=>{
  const register=await createRegisterStore({memory:true});
  await register.configure({requestId:randomUUID(),expectedRevision:0,taxRules});
  const config=connection(),provider=providerFixture();
  let originalEmployee=true;
  const original={counterPermissionCheckNow(){
    if(!originalEmployee)throw new RegisterError('STAFF_SIGN_IN_CHANGED','Employee changed.');
    return {kind:'disabled'};
  }};
  const replacement={counterPermissionCheckNow:()=>({kind:'disabled'})};
  const empty=await register.createCart({requestId:randomUUID()},original);
  const cart=await register.addService(empty.id,{requestId:randomUUID(),expectedRevision:empty.revision,name:'Box packing',amountCents:650},original);
  const api=createStripeRegisterApi({getConfig:()=>config,getRegister:async()=>register,fetchImpl:provider.fetchImpl,
    canOperate(){},withConfiguration:work=>work(),security:{rateLimit(){}}});
  const route=action=>new URL('http://127.0.0.1/api/register/carts/'+cart.id+'/stripe/'+action);
  provider.options.onReaderRead=()=>{originalEmployee=false;};
  await assert.rejects(api.cart({method:'POST'},capture().res,route('start'),original,startBody(cart)),{code:'STAFF_SIGN_IN_CHANGED'});
  assert.equal(provider.posts.length,1,'Only the uncharged intent was created');
  assert.equal(provider.posts[0].path,'/v1/payment_intents');
  const row=register.readStripe(cart.id,replacement);
  const canceled=capture();
  await api.cart({method:'POST'},canceled.res,route('cancel'),replacement,{attemptId:row.id});
  assert.equal(canceled.get().stripePayment.status,'canceled');
  assert.equal(register.publicState().saleCount,0);
  assert.ok(!provider.posts.some(post=>post.path.endsWith('/process_payment_intent')));
});

test('Stripe keeps shipping on hold through a decline and repeated cancellation errors, then checks the paid two-box sale before postage',async t=>{
  const provider=providerFixture();
  const f=await easyPostApiFixture(t,{useRealRegister:true,providerFetch:carrier=>async(input,init)=>
    new URL(input).origin==='https://api.stripe.com'?provider.fetchImpl(input,init):carrier.fetchImpl(input,init)});
  await f.store.update(data=>{data.stripeTerminal=connection();});
  async function ok(route,body){
    const response=await f.request(route,body);
    assert.equal(response.status,200,JSON.stringify(response.body));
    return response.body;
  }
  assert.equal((await f.configure()).status,200);
  const reg='/api/register/';
  await ok(reg+'settings',{requestId:randomUUID(),expectedRevision:0,taxRules});
  const job=await f.prepare({details:{...packageDetails,packages:boxes}});
  const empty=await ok(reg+'carts',{requestId:randomUUID()}),root=reg+'carts/'+empty.id;
  const cart=await ok(root+'/shipping',{requestId:randomUUID(),expectedRevision:empty.revision,quoteId:job.quoteId,
    shipmentId:job.id,packingLines:[],packingCatalogRevision:0});
  assert.equal((await ok(reg+'state')).stripeTerminal.available,true);
  const first=await ok(root+'/stripe/start',startBody(cart));
  const attempt={attemptId:first.stripePayment.id};
  assert.equal(first.stripePayment.status,'in_progress');
  const fast=await ok(reg+'shipping-checkout',{action:'begin',shipmentId:job.id});
  assert.equal(fast.phase,'review');
  assert.equal(fast.cashReady,false);
  assert.equal((await ok(reg+'shipping/'+job.id+'/payment')).paid,false);
  provider.options.cancelFailures=3;
  for(let i=0;i<3;i++)assert.equal((await ok(root+'/stripe/cancel',attempt)).stripePayment.status,'review');
  const canceled=await ok(root+'/stripe/cancel',attempt);
  assert.equal(canceled.stripePayment.status,'canceled');
  assert.equal(new Set(provider.posts.filter(row=>row.path.endsWith('/cancel_action')).map(row=>row.key)).size,4);
  assert.equal(provider.posts.filter(row=>row.path==='/v1/payment_intents').length,1);
  const second=await ok(root+'/stripe/start',startBody(canceled.cart));
  provider.declined();
  assert.equal((await ok(root+'/stripe/status',{attemptId:second.stripePayment.id})).stripePayment.reviewReason,'card_declined');
  // A later successful reader result must win over any stale browser review.
  provider.paid();
  const {receipt}=await ok(root+'/stripe/status',{attemptId:second.stripePayment.id});
  assert.equal(receipt.payment.cardAppliedCents,12000);
  assert.equal((await ok(reg+'sales/'+receipt.id+'/refunds')).status,'external_required');
  assert.equal((await ok(reg+'shipping/'+job.id+'/payment')).saleId,receipt.id);
  const purchase='/api/shipments/'+job.id+'/purchase';
  await f.store.update(data=>{data.stripeTerminal=connection();});
  provider.options.refunded=true;
  assert.equal((await f.request(purchase,{saleId:receipt.id})).body.code,'STRIPE_PAYMENT_REVIEW');
  assert.equal(f.buyCount(),0);
  provider.options.refunded=false;
  assert.equal((await ok(purchase,{saleId:receipt.id})).labelCount,2);
  assert.equal(f.buyCount(),1);
});
