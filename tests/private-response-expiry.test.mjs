import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {createSecurity,hashPin} from '../lib/security.mjs';
import {createNotificationsStore} from '../lib/notifications-store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {closeoutFixture} from './carrier-closeout-fixture.mjs';
import {smtp} from './notifications-fixture.mjs';

// The actual main API, canonical paid register and synthetic carrier are used.
// All data is memory-only, all network targets below are the new random local port,
// and the only send implementation is this deliberately inert test transport.
async function fixture(t,{sendStatus='accepted'}={}){
  let advanceDuringPost=false;
  const f=await closeoutFixture({beforePost:async()=>{if(advanceDuringPost)f.clock.value+=61000;}}),job=await f.addJob({count:2}),notificationsStore=await createNotificationsStore({memory:true});
  await f.store.update(s=>{s.managerPinHash=awaitedPin;});
  let expireOnList=false,expireOnSend=false,sends=0;
  const originalShipments=createMemoryShipmentStore(f.jobs,{now:f.now}),shipmentStore={...originalShipments,async listAll(){if(expireOnList){expireOnList=false;f.clock.value+=61000;}return originalShipments.listAll();}},security=createSecurity({store:f.store,now:f.now});
  const api=createApi({store:f.store,security,now:f.now,registerStore:f.register,shipmentStore,carrierCloseoutStore:f.storage,notificationsStore,fetchImpl:f.fetchImpl,notificationTransport:{mode:'test',async verify(_s,g){await g?.beforeConnect?.();return {verified:true};},async send(_s,_m,g){await g?.beforeConnect?.();sends++;if(expireOnSend)f.clock.value+=61000;return {status:sendStatus,code:sendStatus==='accepted'?'TEST_ACCEPTED':'TEST_UNCERTAIN',responseCode:sendStatus==='accepted'?250:null};}},printer:{listPrinters:async()=>[],printZpl:async()=>{throw Error('Physical printing is forbidden');}}});
  const server=await createAppServer({store:f.store,security,apiHandler:api,fetchImpl:async()=>{throw Error('External network access is forbidden');}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{await api.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
  const base='http://127.0.0.1:'+server.address().port;let cookie='',csrf='';
  const request=async(route,payload)=>{const method=payload===undefined?'GET':'POST',response=await fetch(base+route,{method,headers:{cookie,...(method==='POST'?{origin:base,'content-type':'application/json','x-csrf-token':csrf}:{})},...(method==='POST'?{body:JSON.stringify(payload)}:{})});if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];const body=await response.json();if(body.csrfToken)csrf=body.csrfToken;return {status:response.status,body};};
  await request('/api/session');assert.equal((await request('/api/unlock',{pin:'824691'})).status,200);
  const person=(await request('/api/staff/people',{requestId:randomUUID(),name:'SYNTHETIC EXPIRY STAFF',role:'counter',active:true,pin:'246810'})).body;
  assert.ok(person.id);
  assert.equal((await request('/api/staff/settings',{requestId:randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:1})).status,200);
  const signIn=async()=>{assert.equal((await request('/api/staff/sign-in',{staffId:person.id,pin:'246810'})).status,200);};
  return {...f,api,job,originalShipments,notificationsStore,request,signIn,sends:()=>sends,expireList:()=>expireOnList=true,expireSend:()=>expireOnSend=true,expirePost:()=>advanceDuringPost=true};
}
const awaitedPin=await hashPin('824691');

test('main closeout dashboard reads canonical originals when the shipment index contains only metadata',async t=>{
  const f=await fixture(t),index=await f.originalShipments.listAll();assert.equal(index[0].shipment,undefined);
  const result=await f.request('/api/carrier-closeout');assert.equal(result.status,200);
  assert.equal(result.body.eligible.length,1,JSON.stringify(result.body));
  assert.equal(result.body.eligible[0].jobId,f.job.id);assert.equal(result.body.eligible[0].packageCount,2);
  assert.deepEqual(result.body.eligible[0].trackingNumbers,f.job.packages.map(p=>p.trackingNumber));assert.equal(f.posts(),0);
});

test('main API redacts closeout history if staff expires while the shipment list is loading',async t=>{
  const f=await fixture(t),form=await f.service.createForm({requestId:randomUUID(),jobIds:[f.job.id],confirmed:true},f.session);
  assert.equal(form.status,'ready');await f.request('/api/lock',{});await f.signIn();
  assert.equal((await f.request('/api/carrier-closeout')).body.forms[0].id,form.id);
  f.expireList();const result=await f.request('/api/carrier-closeout');
  assert.equal(result.status,401,JSON.stringify(result.body));
  assert.equal(result.body.code,'STAFF_SIGN_IN_REQUIRED');
  assert.equal(JSON.stringify(result.body).includes(f.job.packages[0].trackingNumber),false);
  assert.equal(f.storage.read().forms[0].status,'ready');
});

test('main API preserves original created carrier paperwork but redacts the response after staff expires',async t=>{
  const f=await fixture(t);await f.request('/api/lock',{});await f.signIn();f.expirePost();
  const payload={requestId:randomUUID(),jobIds:[f.job.id],confirmed:true},result=await f.request('/api/carrier-closeout/forms',payload);
  assert.equal(result.status,401,JSON.stringify(result.body));
  assert.equal(result.body.code,'STAFF_SIGN_IN_REQUIRED');assert.equal(f.posts(),1);assert.equal(f.storage.read().forms[0].status,'ready');
  await f.signIn();const recovered=await f.request('/api/carrier-closeout/forms',payload);
  assert.equal(recovered.status,200);assert.equal(recovered.body.form.id,payload.requestId);assert.equal(f.posts(),1);
});

for(const sendStatus of ['accepted','uncertain'])test(`main API saves ${sendStatus} email evidence without revealing the response after staff expiry or repeating the send`,async t=>{
  const f=await fixture(t,{sendStatus});
  assert.equal((await f.request('/api/notifications/settings',{requestId:randomUUID(),expectedRevision:0,smtp})).status,200);
  assert.equal((await f.request('/api/notifications/verify',{confirmed:true})).status,200);
  assert.equal((await f.request('/api/notifications/policy',{requestId:randomUUID(),expectedRevision:2,enabled:true,automaticKinds:[],approvedTemplates:['receipt'],renewalDaysBefore:7,confirmed:true})).status,200);
  await f.request('/api/lock',{});await f.signIn();
  const preview=await f.request('/api/notifications/preview',{source:{kind:'receipt',id:f.job.saleId},recipient:'synthetic-private-customer@example.com'});
  assert.equal(preview.status,200,JSON.stringify(preview.body));
  const queued=await f.request('/api/notifications/queue',{requestId:randomUUID(),previewId:preview.body.previewId,sourceFingerprint:preview.body.sourceFingerprint,permissionConfirmed:true});
  assert.equal(queued.status,200,JSON.stringify(queued.body));f.expireSend();
  const payload={requestId:randomUUID(),reviewed:true},route='/api/notifications/messages/'+queued.body.message.id+'/send',result=await f.request(route,payload);
  assert.equal(result.status,401,JSON.stringify(result.body));assert.equal(result.body.code,'STAFF_SIGN_IN_REQUIRED');
  assert.equal(JSON.stringify(result.body).includes('synthetic-private-customer'),false);
  const saved=f.notificationsStore.read().messages[0];assert.equal(saved.status,sendStatus==='accepted'?'sent':'delivery_uncertain');assert.equal(saved.attempts.length,1);assert.equal(saved.attempts[0].status,sendStatus);assert.equal(f.sends(),1);
  await f.signIn();const recovered=await f.request(route,payload);assert.equal(recovered.status,200);assert.equal(recovered.body.message.status,saved.status);assert.equal(f.sends(),1);assert.equal(f.notificationsStore.read().messages[0].attempts.length,1);
});
