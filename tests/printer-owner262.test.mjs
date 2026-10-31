import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {createAppServer} from '../server.mjs';
import {createApi} from '../lib/api.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {settings} from './easypost-fixture.mjs';

const QUEUE=Object.freeze({name:'Synthetic setup Zebra',driverName:'ZDesigner ZD421-203dpi ZPL',portName:'SYNTHETIC-USB',model:'ZD421',isZebra:true,dpi:203,status:'ready'});
const request=body=>({requestId:randomUUID(),...body});

async function fixture(t){
  const store=createMemoryStore(),staffStore=await createStaffStore({memory:true}),register=await createRegisterStore({memory:true}),security=createSecurity({store}),calls={lists:0,prints:0,outside:0};
  const printer={async listPrinters(){calls.lists++;return [structuredClone(QUEUE)];},async printZpl(){calls.prints++;throw Error('Physical printing is forbidden in this authorization regression.');},async printRaw(){calls.prints++;throw Error('Physical printing is forbidden in this authorization regression.');}};
  const api=createApi({store,security,staffStore,registerStore:register,printer,requireStaffIdentity:true,postageReferenceAutoRefresh:false,localAddressDirectory:null,fetchImpl:async()=>{calls.outside++;throw Error('Outside requests are forbidden in this authorization regression.');}});
  const server=await createAppServer({store,security,apiHandler:api});server.listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;
  assert.ok(![4173,4174,4175].includes(port),'The regression must never use a store port.');
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await api.close();});
  const origin='http://127.0.0.1:'+port;let cookie='',csrf='';
  async function call(route,payload){
    const response=await fetch(origin+route,{method:payload===undefined?'GET':'POST',headers:{cookie,...(payload===undefined?{}:{origin,'Content-Type':'application/json','X-CSRF-Token':csrf})},...(payload===undefined?{}:{body:JSON.stringify(payload)})}),body=await response.json();
    if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];if(body.csrfToken)csrf=body.csrfToken;return {status:response.status,body};
  }
  await call('/api/session');
  async function ownerSetup(){const result=await call('/api/setup',{pin:'824691',settings:{...settings,businessName:'Synthetic owner printer setup'}});assert.equal(result.status,200,JSON.stringify(result.body));return result.body;}
  return {call,ownerSetup,calls,store,staffStore,register};
}

test('a first-run owner can list printers without an employee, while anonymous access, counter work and printing stay blocked',async t=>{
  const f=await fixture(t),anonymous=(await f.call('/api/session')).body;
  assert.equal(anonymous.staff.identityRequired,true);assert.equal(anonymous.staff.enabled,false);assert.equal(anonymous.staff.current,null);
  const denied=await f.call('/api/printers');assert.equal(denied.status,401);assert.equal(f.calls.lists,0);
  await f.ownerSetup();const staffBefore=f.staffStore.read(),registerBefore=f.register.read(),storeBefore=f.store.read();
  const listed=await f.call('/api/printers');assert.equal(listed.status,200,JSON.stringify(listed.body));assert.deepEqual(listed.body.printers,[QUEUE]);
  const state=(await f.call('/api/session')).body;assert.equal(state.manager.unlocked,true);assert.equal(state.staff.enabled,false);assert.equal(state.staff.current,null);assert.equal(state.staff.signInRequired,true);
  const register=await f.call('/api/register/state');assert.equal(register.status,409);assert.equal(register.body.code,'STAFF_SETUP_REQUIRED');
  const print=await f.call('/api/printer/test',request({confirmed:true}));assert.equal(print.status,409);assert.equal(print.body.code,'STAFF_SETUP_REQUIRED');
  assert.deepEqual(f.staffStore.read(),staffBefore);assert.deepEqual(f.register.read(),registerBefore);assert.deepEqual(f.store.read(),storeBefore);
  await f.call('/api/lock',{});const relocked=await f.call('/api/printers');assert.equal(relocked.status,401);assert.equal(f.calls.lists,1);
  assert.deepEqual(f.calls,{lists:1,prints:0,outside:0});
});

test('an employee sign-in does not authorize owner-only printer discovery and owner lock revokes discovery without losing employee identity',async t=>{
  const f=await fixture(t);await f.ownerSetup();
  const created=await f.call('/api/staff/people',request({name:'Synthetic counter employee',role:'counter',active:true,pin:'246810'}));assert.equal(created.status,200,JSON.stringify(created.body));
  assert.equal((await f.call('/api/staff/settings',request({expectedRevision:0,enabled:true,autoLockMinutes:0}))).status,200);
  const signIn=await f.call('/api/staff/sign-in',{staffId:created.body.id,pin:'246810'});assert.equal(signIn.status,200);
  await f.call('/api/lock',{});assert.equal((await f.call('/api/session')).body.staff.current.id,created.body.id);
  assert.equal((await f.call('/api/register/state')).status,200);
  assert.equal((await f.call('/api/printers')).status,401);assert.equal(f.calls.lists,0);
  assert.equal((await f.call('/api/unlock',{pin:'824691'})).status,200);
  assert.equal((await f.call('/api/printers')).status,200);assert.equal(f.calls.lists,1);
  await f.call('/api/lock',{});assert.equal((await f.call('/api/printers')).status,401);
  assert.equal((await f.call('/api/session')).body.staff.current.id,created.body.id);
  assert.deepEqual(f.calls,{lists:1,prints:0,outside:0});
});

test('the printer-inventory setup exception is read-only and does not permit mutations before employee setup',async t=>{
  const f=await fixture(t);await f.ownerSetup();
  const catalogBefore=f.register.read(),staffBefore=f.staffStore.read();
  const mutation=await f.call('/api/printers',request({confirmed:true}));assert.equal(mutation.status,409);assert.equal(mutation.body.code,'STAFF_SETUP_REQUIRED');
  const sale=await f.call('/api/register/carts',request({}));assert.equal(sale.status,409);assert.equal(sale.body.code,'STAFF_SETUP_REQUIRED');
  assert.deepEqual(f.register.read(),catalogBefore);assert.deepEqual(f.staffStore.read(),staffBefore);assert.deepEqual(f.calls,{lists:0,prints:0,outside:0});
});
