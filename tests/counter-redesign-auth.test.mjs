// Real HTTP authorization, disposable memory records, controllable clock, no provider or printer.
import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {createMemoryStore} from '../lib/store.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createSecurity,hashPin} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
const own=patch=>({requestId:randomUUID(),...patch});
async function fixture(t){
 let tick=1900000000000,external=0,prints=0;const store=createMemoryStore({settings:{configured:true,businessName:'SAMPLE PASSIVE CART AUTH',origin:{streetLines:['1 Synthetic Street'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',contact:{name:'Sample',phone:'2095550100'}}},managerPinHash:await hashPin('824691')}),security=createSecurity({store,now:()=>tick}),register=await createRegisterStore({memory:true,now:()=>tick,business:()=>store.read().settings}),staff=await createStaffStore({memory:true});
 const deny=async()=>{external++;throw Error('No external calls in authorization QA');},api=createApi({store,security,registerStore:register,staffStore:staff,shipmentStore:createMemoryShipmentStore(),now:()=>tick,fetchImpl:deny,printer:{listPrinters:async()=>{prints++;return [];},printZpl:async()=>{prints++;throw Error('No hardware in authorization QA');}}}),server=await createAppServer({store,security,apiHandler:api,fetchImpl:deny});server.listen(0,'127.0.0.1');await once(server,'listening');assert.ok(![4173,4174].includes(server.address().port));t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));await api.close();assert.equal(external,0);assert.equal(prints,0);});const origin='http://127.0.0.1:'+server.address().port;let cookie='',csrf='';
 const request=async(path,payload)=>{const response=await fetch(origin+path,{method:payload===undefined?'GET':'POST',headers:{...(cookie?{cookie}:{}),...(payload===undefined?{}:{origin,'content-type':'application/json','x-csrf-token':csrf})},...(payload===undefined?{}:{body:JSON.stringify(payload)})});if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];const body=await response.json();if(body.csrfToken)csrf=body.csrfToken;return {status:response.status,body,headers:Object.fromEntries(response.headers)};};
 await request('/api/session');assert.equal((await request('/api/unlock',{pin:'824691'})).status,200);const person=(await request('/api/staff/people',own({name:'SAMPLE CASHIER',role:'counter',active:true,pin:'246810'}))).body;assert.ok(person.id);assert.equal((await request('/api/register/settings',own({expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(k=>[k,{exempt:true}]))}))).status,200);const cart=(await request('/api/register/carts',own({}))).body;assert.ok(cart.id);assert.equal((await request('/api/staff/settings',own({expectedRevision:0,enabled:true,autoLockMinutes:1}))).status,200);await request('/api/lock',{});const signed=await request('/api/staff/sign-in',{staffId:person.id,pin:'246810'});assert.equal(signed.status,200);
 return {request,register,person,cart,signed:signed.body,advance:ms=>tick+=ms,now:()=>tick};
}
test('passive cart previews preserve the original staff idle deadline and expire after one minute',async t=>{
 const f=await fixture(t),initial=f.signed.current.expiresAt,before=f.register.read();for(const step of [20000,20000,19000]){f.advance(step);const preview=await f.request('/api/register/carts/'+f.cart.id+'?preview=1');assert.equal(preview.status,200);assert.equal(Number(preview.headers['x-shipsimple-staff-until']),initial);assert.equal((await f.request('/api/session')).body.staff.current.expiresAt,initial);}assert.deepEqual(f.register.read(),before);f.advance(1001);const expired=await f.request('/api/register/carts/'+f.cart.id+'?preview=1');assert.equal(expired.status,401);assert.equal(expired.body.code,'STAFF_SIGN_IN_REQUIRED');assert.equal((await f.request('/api/session')).body.staff.current,null);assert.deepEqual(f.register.read(),before);
});
test('opening an explicit cart remains real activity and renews the staff deadline',async t=>{
 const f=await fixture(t),initial=f.signed.current.expiresAt;f.advance(30000);const opened=await f.request('/api/register/carts/'+f.cart.id);assert.equal(opened.status,200);assert.equal(Number(opened.headers['x-shipsimple-staff-until']),initial+30000);f.advance(35000);const preview=await f.request('/api/register/carts/'+f.cart.id+'?preview=1');assert.equal(preview.status,200);assert.equal(Number(preview.headers['x-shipsimple-staff-until']),initial+30000);f.advance(25001);assert.equal((await f.request('/api/register/carts/'+f.cart.id+'?preview=1')).status,401);
});
test('missing-cart previews do not keep staff signed in or alter any saved cart',async t=>{
 const f=await fixture(t),before=f.register.read(),initial=f.signed.current.expiresAt;f.advance(30000);const missing=await f.request('/api/register/carts/'+randomUUID()+'?preview=1');assert.equal(missing.status,404);assert.equal((await f.request('/api/session')).body.staff.current.expiresAt,initial);f.advance(30001);assert.equal((await f.request('/api/register/carts/'+f.cart.id+'?preview=1')).status,401);assert.deepEqual(f.register.read(),before);
});
