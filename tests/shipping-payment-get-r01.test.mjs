import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRegisterApi} from '../lib/register-api.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {capturePaymentAccess,runWithPaymentAccess} from '../lib/payment-access-context.mjs';
import {PRIMARY_STATION_ID,SECONDARY_STATION_ID,runWithStation} from '../lib/station-context.mjs';
import {paymentFixture,request,deferred,onlyReader} from './shipping-payment-r01-fixture.mjs';

async function fixture({paid=true,guard=true}={}){
 const f=await paymentFixture({paid,multi:true,packing:true}),jobs=createMemoryShipmentStore([f.job]);
 let person={id:randomUUID(),name:'SYNTHETIC A',role:'supervisor',signInKey:'original-pin',signedInAt:1},policyRevision=0,stationAllowed=true;
 const session={stationId:PRIMARY_STATION_ID,stationName:'Register 1',managerLeaseId:'original-lease',managerCredentialEpoch:'original-epoch',counterPermissionCheckNow:()=>({kind:'staff',authenticated:true,staffId:person.id,name:person.name,role:person.role,authGeneration:person.signInKey}),stationAuthorizationCheckNow:()=>stationAllowed},security={requireManager(){},rateLimit(){}},register=onlyReader(f.register),control={getGuard:undefined};
 const api=createRegisterApi({store:{read:()=>({settings:{}})},security,registerStore:register,...(guard?{getShipmentPaymentReadGuard:async(id,options)=>control.getGuard?control.getGuard(id,options):jobs.getTrackingReadGuard(id,options)}:{}),verifyShipment(){throw Error('Unguarded shipment fallback forbidden');}});
 const access=()=>capturePaymentAccess({session,security,staffEngineNow:()=>({publicState:()=>({current:person,permissionPolicy:{revision:policyRevision}})})});
 const invoke=async({id=f.job.id,beforeEnd}={})=>{let response=null,writes=0;const scope=access();await runWithPaymentAccess(scope,()=>api.handle({method:'GET'},{writeHead(status){writes++;assert.equal(status,200);},end(text){beforeEnd?.();response=JSON.parse(text);}},new URL('/api/register/shipping/'+id+'/payment','http://127.0.0.1:43019'),session));return {body:response,writes};};
 return {...f,engine:f.register,jobs,register,session,control,invoke,access,api,change(kind){if(kind==='employee')person={...person,id:randomUUID(),name:'SYNTHETIC B'};if(kind==='pin')person={...person,signInKey:'fresh-pin'};if(kind==='policy')policyRevision++;if(kind==='station')session.stationId=SECONDARY_STATION_ID;if(kind==='device')stationAllowed=false;if(kind==='owner')session.managerLeaseId='new-lease';if(kind==='deadline')session.staffExpiresAt=Date.now()+999999;}};
}
test('actual register GET uses the explicit original job guard, returns unchanged JSON and records no new money',async()=>{
 const f=await fixture(),before=f.engine.journal(),original=f.jobs.getTrackingReadGuard.bind(f.jobs);let guards=0;f.control.getGuard=(...args)=>{guards++;return original(...args);};
 const result=await f.invoke();assert.equal(JSON.stringify(result.body),JSON.stringify(f.engine.shippingPayment(f.job)));assert.equal(guards,1);assert.equal(result.writes,1);assert.deepEqual(f.engine.journal(),before);
});
test('unpaid untracked/website jobs use a point proof without new tracking eligibility',async()=>{
 const f=await fixture({paid:false});await f.jobs.update(f.job.id,row=>({...row,source:'website',trackingNumber:undefined,labels:[]}));assert.deepEqual((await f.invoke()).body,{paid:false});
});
test('genuine missing job keeps the existing404; missing guard capability never falls back to verifyShipment',async()=>{
 const f=await fixture();await assert.rejects(f.invoke({id:randomUUID()}),{code:'REGISTER_SHIPMENT_NOT_FOUND',status:404});const missing=await fixture({guard:false});await assert.rejects(missing.invoke(),{code:'REGISTER_SHIPPING_PAYMENT_INCOMPLETE',status:503});
});
test('the target GET binds its original employee before a lazy register-service await',async()=>{
 const f=await fixture(),service=deferred(),api=createRegisterApi({store:{read:()=>({settings:{}})},security:{requireManager(){},rateLimit(){}},registerStore:service.promise,getShipmentPaymentReadGuard:(id,options)=>f.jobs.getTrackingReadGuard(id,options)});let sent=false;
 const pending=api.handle({method:'GET'},{writeHead(){sent=true;},end(){sent=true;}},new URL('/api/register/shipping/'+f.job.id+'/payment','http://127.0.0.1:43019'),f.session);f.change('employee');service.resolve(f.register);await assert.rejects(pending,{code:'STAFF_SIGN_IN_CHANGED'});assert.equal(sent,false);
});
for(const kind of ['employee','pin','policy','station','device','owner'])test('held original job hydration refuses late '+kind+' replacement and preserves the accepted sale',async()=>{
 const f=await fixture(),entered=deferred(),release=deferred(),original=f.jobs.getTrackingReadGuard.bind(f.jobs),saleId=f.sale.id,requestId=f.sale.requestId;
 f.control.getGuard=async(...args)=>{const result=await original(...args);entered.resolve();await release.promise;return result;};
 const pending=f.invoke();await entered.promise;f.change(kind);release.resolve();await assert.rejects(pending,error=>['STAFF_SIGN_IN_CHANGED','REGISTER_READER_STATION_CHANGED','REGISTER_READER_ACCESS_CHANGED','STATION_REVOKED'].includes(error.code));assert.equal(f.sale.id,saleId);assert.equal(f.sale.requestId,requestId);
});
test('same-identity deadline extension remains valid and cannot create a replacement source',async()=>{
 const f=await fixture(),entered=deferred(),release=deferred(),original=f.jobs.getTrackingReadGuard.bind(f.jobs);f.control.getGuard=async(...args)=>{const result=await original(...args);entered.resolve();await release.promise;return result;};const pending=f.invoke();await entered.promise;f.change('deadline');release.resolve();assert.equal((await pending).body.saleId,f.sale.id);
});
test('changed selected job during the original financial await refuses; an unrelated job does not invalidate the memory point proof',async()=>{
 for(const selected of [true,false]){const f=await fixture(),entered=deferred(),release=deferred(),original=f.register.financialSnapshot;let armed=true;
  f.register.financialSnapshot=async options=>{const reader=await original(options);if(armed){armed=false;entered.resolve();await release.promise;}return reader;};
  const pending=f.invoke();await entered.promise;if(selected)await f.jobs.update(f.job.id,row=>({...row,customerTotalCents:row.customerTotalCents+1}));else await f.jobs.create({...f.job,id:randomUUID(),quoteId:randomUUID()});release.resolve();if(selected)await assert.rejects(pending,{code:'TRACKING_SOURCE_CHANGED'});else assert.equal((await pending).body.saleId,f.sale.id);
 }
});
test('a changed financial head after refund-page preparation refuses at the route and retains original payment UUID',async()=>{
 const f=await fixture(),entered=deferred(),release=deferred(),original=f.register.financialSnapshot;f.register.financialSnapshot=async options=>{const reader=await original(options);return {...reader,async *scan(...args){entered.resolve();await release.promise;yield*reader.scan(...args);}};};
 const pending=f.invoke();await entered.promise;const requestId=f.sale.requestId;await f.engine.createCart(request());release.resolve();await assert.rejects(pending,{code:'REGISTER_READER_SOURCE_CHANGED'});assert.equal(f.engine.read().sales[f.sale.id].requestId,requestId);
});
test('no-fulfillment final delivery still checks the selected job and physical station',async()=>{
 const f=await fixture({paid:false}),original=f.register.financialSnapshot;let changed=false;
 f.register.financialSnapshot=async options=>{const reader=await original(options);return {...reader,get:async(...args)=>{const row=await reader.get(...args);if(!changed){changed=true;f.change('device');}return row;}};};await assert.rejects(f.invoke(),{code:'STATION_REVOKED'});
});
test('a captured physical-station revocation refuses the same pending read without adopting a new station',async()=>{
 const f=await fixture(),entered=deferred(),release=deferred(),original=f.jobs.getTrackingReadGuard.bind(f.jobs);let active=true;
 f.control.getGuard=async(...args)=>{const result=await original(...args);entered.resolve();await release.promise;return result;};
 await runWithStation({stationId:PRIMARY_STATION_ID,stationName:'Register 1',assertCurrent:()=>active},async()=>{const pending=f.invoke();await entered.promise;active=false;release.resolve();await assert.rejects(pending,{code:'STATION_REVOKED'});});
});
