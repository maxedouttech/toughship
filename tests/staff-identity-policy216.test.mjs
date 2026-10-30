import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {createMemoryStore,createStore} from '../lib/store.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createCustomerAccountsStore} from '../lib/customer-accounts-store.mjs';
import {createNotificationsStore} from '../lib/notifications-store.mjs';
import {settings} from './easypost-fixture.mjs';

const request=body=>({requestId:randomUUID(),...body}),rules=Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]));
function testCipher(){const key=randomBytes(32);return {id:'staff-policy-fixture-aes-gcm',async encrypt(text){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(text),c.final(),c.getAuthTag()]).toString('base64');},async decrypt(text){const bytes=Buffer.from(text,'base64'),c=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));c.setAuthTag(bytes.subarray(-16));return Buffer.concat([c.update(bytes.subarray(12,-16)),c.final()]).toString('utf8');}};}

async function fixture(t,options={}){
  const {protectedStore=false}=options,requireStaffIdentity=Object.hasOwn(options,'requireStaffIdentity')?options.requireStaffIdentity:true;
  const cipher=testCipher(),clock={value:Date.now()};let store,directory;
  if(protectedStore){directory=await mkdtemp(path.join(tmpdir(),'ShipSimple-staff-policy-'));store=await createStore({directory,cipher,restrictPermissions:false});await store.update(data=>{data.managerPinHash=null;data.settings.businessName='Synthetic identity policy';});}
  else store=createMemoryStore();
  const staffStore=await createStaffStore({memory:true}),register=await createRegisterStore({memory:true}),accounts=await createCustomerAccountsStore({memory:true}),notifications=await createNotificationsStore({memory:true}),security=createSecurity({store,now:()=>clock.value}),api=createApi({store,security,now:()=>clock.value,staffStore,registerStore:register,customerAccountsStore:accounts,notificationsStore:notifications,backupCipher:cipher,...(requireStaffIdentity===undefined?{}:{requireStaffIdentity}),fetchImpl:async()=>{throw Error('External requests are forbidden in identity policy QA');}}),server=await createAppServer({store,security,apiHandler:api});server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await api.close();if(directory){assert.equal(path.dirname(directory),path.resolve(tmpdir()));assert.ok(path.basename(directory).startsWith('ShipSimple-staff-policy-'));await rm(directory,{recursive:true,force:true});}});
  let cookie='',csrf='';const call=async(route,payload)=>{const response=await fetch(origin+route,{method:payload===undefined?'GET':'POST',headers:{cookie,...(payload===undefined?{}:{origin,'content-type':'application/json','x-csrf-token':csrf})},...(payload===undefined?{}:{body:JSON.stringify(payload)})}),body=await response.json();if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];if(body.csrfToken)csrf=body.csrfToken;return {status:response.status,body};};
  await call('/api/session');return {store,staffStore,register,call,clock,directory};
}

test('required identity blocks anonymous sales and returns while disabled without inventing staff or changing saved data',async t=>{
  const f=await fixture(t),initial=structuredClone(f.store.read()),before=f.register.read(),staffBefore=f.staffStore.read(),state=(await f.call('/api/session')).body;assert.equal(state.staff.identityRequired,true);assert.equal(state.staff.signInRequired,true);assert.equal(state.staff.enabled,false);assert.equal(state.staff.current,null);
  for(const [route,payload]of [['/api/register/carts',request({})],['/api/operations/returns',{requestKey:randomUUID(),retailer:'amazon',carrier:'ups',trackingNumbers:['1Z999AA10123456784'],packageCount:1,staff:'SPOOF',returnLabelConfirmed:true}],['/api/rates',{}]]){const result=await f.call(route,payload);assert.equal(result.status,409,JSON.stringify(result.body));assert.equal(result.body.code,'STAFF_SETUP_REQUIRED');}
  assert.deepEqual(f.store.read(),initial);assert.deepEqual(f.register.read(),before);assert.deepEqual(f.staffStore.read(),staffBefore);
});

test('owner can configure and enable named staff but unlocking alone cannot bypass the required counter identity',async t=>{
  const f=await fixture(t),setup=await f.call('/api/setup',{pin:'824691',settings:{...settings,businessName:'Synthetic store'}});assert.equal(setup.status,200,JSON.stringify(setup.body));let state=(await f.call('/api/session')).body;assert.equal(state.manager.unlocked,true);assert.equal(state.staff.signInRequired,true);assert.equal((await f.call('/api/register/carts',request({}))).body.code,'STAFF_SETUP_REQUIRED');
  assert.equal((await f.call('/api/register/settings',request({expectedRevision:0,taxRules:rules}))).status,200);const item={id:randomUUID(),name:'Synthetic tape',category:'products',unitPriceCents:100,active:true};assert.equal((await f.call('/api/register/catalog',request({expectedRevision:0,items:[item]}))).status,200);
  const person=(await f.call('/api/staff/people',request({name:'Synthetic Named Staff',role:'counter',active:true,pin:'246810'}))).body;assert.ok(person.id);assert.equal((await f.call('/api/staff/settings',request({expectedRevision:0,enabled:true,autoLockMinutes:1}))).status,200);state=(await f.call('/api/session')).body;assert.equal(state.staff.enabled,true);assert.equal(state.staff.current,null);assert.equal(state.staff.signInRequired,true);assert.equal((await f.call('/api/register/carts',request({}))).body.code,'STAFF_SIGN_IN_REQUIRED');
  const signed=await f.call('/api/staff/sign-in',{staffId:person.id,pin:'246810'});assert.equal(signed.status,200);assert.equal(signed.body.identityRequired,true);assert.equal(signed.body.signInRequired,false);let cart=(await f.call('/api/register/carts',request({}))).body;cart=(await f.call(`/api/register/carts/${cart.id}/lines`,request({expectedRevision:cart.revision,itemId:item.id,quantity:1}))).body;const paid=await f.call(`/api/register/carts/${cart.id}/pay`,request({expectedRevision:cart.revision,tenderedCents:100,actor:{kind:'owner',name:'SPOOF'}}));assert.equal(paid.status,200,JSON.stringify(paid.body));assert.equal(paid.body.actor.staffId,person.id);
  assert.equal((await f.call('/api/staff/lock',{})).body.signInRequired,true);assert.equal((await f.call('/api/unlock',{pin:'824691'})).status,200);assert.equal((await f.call('/api/register/carts',request({}))).body.code,'STAFF_SIGN_IN_REQUIRED');assert.equal((await f.call('/api/staff/admin')).status,200);
});

test('a protected store defaults to required identity and startup checks preserve its exact protected bytes',async t=>{
  const f=await fixture(t,{protectedStore:true,requireStaffIdentity:undefined}),filename=path.join(f.directory,'settings.protected.json'),source=await readFile(filename,'utf8'),state=(await f.call('/api/session')).body;assert.equal(state.staff.identityRequired,true);assert.equal((await f.call('/api/register/carts',request({}))).body.code,'STAFF_SETUP_REQUIRED');assert.equal(await readFile(filename,'utf8'),source);assert.equal(f.staffStore.read().people.length,0);assert.equal(f.staffStore.read().settings.enabled,false);
});

test('explicit legacy policy opt-out preserves optional memory-fixture behavior',async t=>{
  const f=await fixture(t,{requireStaffIdentity:false}),state=(await f.call('/api/session')).body;assert.equal(state.staff.identityRequired,false);assert.equal(state.staff.signInRequired,false);assert.equal((await f.call('/api/register/carts',request({}))).status,200);assert.equal(f.staffStore.read().settings.enabled,false);
});
