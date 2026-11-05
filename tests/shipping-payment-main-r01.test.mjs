import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {releaseToken} from '../lib/release-compatibility.mjs';
import {settings} from './easypost-fixture.mjs';
import {paymentFixture,request,deferred} from './shipping-payment-r01-fixture.mjs';

// Existing app/server, genuine canonical memory register and original memory
// job guard. Bind only an OS-assigned numeric loopback port. All outside/native
// effect callbacks fail; t.after owns shutdown even if setup/assertions fail.
async function fixture(t,{staffEnabled=true,paid=true}={}){
 const f=await paymentFixture({multi:true,packing:true,paid}),store=createMemoryStore({settings}),jobs=createMemoryShipmentStore([f.job]),staffStore=await createStaffStore({memory:true}),staff=createStaffService(staffStore),security=createSecurity({store}),people=[];
 if(staffEnabled){for(const [name,pin]of [['SYNTHETIC A','246810'],['SYNTHETIC B','369852']])people.push({...await staff.savePerson({managerUnlocked:true},request({name,pin,role:'supervisor',active:true})),pin});await staff.configure({managerUnlocked:true},request({expectedRevision:0,enabled:true,autoLockMinutes:0}));}
 const effects={outside:0,native:0},deny=()=>{effects.native++;throw Error('Native effect forbidden');},api=createApi({store,security,staffStore,registerStore:f.register,shipmentStore:jobs,requireStaffIdentity:staffEnabled,coordinatedBackground:true,fetchImpl:async()=>{effects.outside++;throw Error('Outside request forbidden');},adapters:{},shippingAdapters:{},printer:{listPrinters:deny,printZpl:deny}});
 let server;const gates=[];t.after(async()=>{for(const gate of gates)gate.resolve();if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}await api.close();assert.equal(effects.outside,0);assert.equal(effects.native,0);});
 server=await createAppServer({store,security,apiHandler:api,releaseOptions:{enforceBrowser:true}});server.listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;assert.ok(![4173,4174,4175,4188].includes(port));const origin='http://127.0.0.1:'+port,initial=await fetch(origin+'/api/session'),cookie=initial.headers.get('set-cookie').split(';')[0],csrf=(await initial.json()).csrfToken;
 const call=async(path,input)=>{const response=await fetch(origin+path,{method:input===undefined?'GET':'POST',headers:{cookie,origin,'content-type':'application/json','x-csrf-token':csrf,'x-shipsimple-browser-release':releaseToken(server.releaseIdentity)},...(input===undefined?{}:{body:JSON.stringify(input)}),signal:AbortSignal.timeout(15000)});return {status:response.status,body:await response.json()};},ok=async(path,input)=>{const response=await call(path,input);assert.equal(response.status,200,JSON.stringify(response));return response.body;},sign=index=>ok('/api/staff/sign-in',{staffId:people[index].id,pin:people[index].pin});if(staffEnabled)await sign(0);
 const hold=()=>{const entered=deferred(),release=deferred();gates.push(release);return {entered,release};};
 return {...f,store,jobs,people,effects,call,ok,sign,hold,path:'/api/register/shipping/'+f.job.id+'/payment'};
}
test('actual main GET returns the original paid JSON under counter access without requiring owner unlock or producing effects',async t=>{
 const f=await fixture(t),before=f.register.journal(),result=await f.call(f.path);assert.equal(result.status,200,JSON.stringify(result));assert.equal(JSON.stringify(result.body),JSON.stringify(f.register.shippingPayment(f.job)));assert.deepEqual(f.register.journal(),before);assert.equal(result.body.saleId,f.sale.id);
});
test('the intentional disabled-staff setup mode still returns a genuine unpaid result with the original point guard',async t=>{
 const f=await fixture(t,{staffEnabled:false,paid:false}),result=await f.call(f.path);assert.equal(result.status,200,JSON.stringify(result));assert.deepEqual(result.body,{paid:false});
});
for(const samePerson of [false,true])test('main GET held selected-job reply cannot disclose to '+(samePerson?'a fresh same-person PIN':'another employee'),async t=>{
 const f=await fixture(t),gate=f.hold(),original=f.jobs.getTrackingReadGuard.bind(f.jobs),before=f.register.read();let armed=true;
 f.jobs.getTrackingReadGuard=async(...args)=>{const result=await original(...args);if(armed){armed=false;gate.entered.resolve();await gate.release.promise;}return result;};
 const pending=f.call(f.path);await gate.entered.promise;await f.sign(samePerson?0:1);gate.release.resolve();const result=await pending;assert.equal(result.status,409,JSON.stringify(result));assert.equal(result.body.code,'STAFF_SIGN_IN_CHANGED');assert.equal(result.body.saleId,undefined);assert.deepEqual(f.register.read(),before);assert.equal((await f.ok(f.path)).saleId,f.sale.id);
});
test('main GET rejects a changed selected job across the financial snapshot await and a fresh read preserves false legacy DTO',async t=>{
 const f=await fixture(t),gate=f.hold(),original=f.register.financialSnapshot.bind(f.register);let armed=true;
 f.register.financialSnapshot=async options=>{const reader=await original(options);if(armed){armed=false;gate.entered.resolve();await gate.release.promise;}return reader;};
 const pending=f.call(f.path);await gate.entered.promise;await f.jobs.update(f.job.id,row=>({...row,customerTotalCents:row.customerTotalCents+1}));gate.release.resolve();const result=await pending;assert.equal(result.status,409,JSON.stringify(result));assert.equal(result.body.code,'TRACKING_SOURCE_CHANGED');assert.equal(result.body.paid,undefined);
 const current=await f.jobs.get(f.job.id);assert.deepEqual(await f.ok(f.path),f.register.shippingPayment(current));assert.equal(f.register.read().sales[f.sale.id].requestId,f.sale.requestId);
});
test('main GET refuses missing original financial family and missing native point capability without returning false unpaid',async t=>{
 const f=await fixture(t),original=f.register.financialSnapshot.bind(f.register);f.register.financialSnapshot=async options=>{const reader=await original(options);return {...reader,has:async map=>map!=='refunds'};};const result=await f.call(f.path);assert.equal(result.status,503,JSON.stringify(result));assert.equal(result.body.code,'REGISTER_SHIPPING_PAYMENT_INCOMPLETE');assert.equal(result.body.paid,undefined);
 f.register.financialSnapshot=original;f.jobs.getTrackingReadGuard=undefined;const missing=await f.call(f.path);assert.equal(missing.status,503,JSON.stringify(missing));assert.equal(missing.body.paid,undefined);assert.equal(f.register.read().sales[f.sale.id].requestId,f.sale.requestId);
});
test('actual missing authoritative shipment alone retains the original404 response',async t=>{
 const f=await fixture(t),result=await f.call('/api/register/shipping/'+randomUUID()+'/payment');assert.equal(result.status,404,JSON.stringify(result));assert.equal(result.body.code,'REGISTER_SHIPMENT_NOT_FOUND');assert.equal(result.body.paid,undefined);
});
