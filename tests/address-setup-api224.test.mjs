import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createMemoryStore} from '../lib/store.mjs';
import {createSecurity,hashPin} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {isReadOnlyAddressRequest} from '../lib/address-request-policy.mjs';
import {staffPermission} from '../lib/staff-permissions.mjs';

async function fixture(t,{deferredSetup}={}){
 const clock={value:Date.now()},calls={start:0,suggest:0},store=createMemoryStore({managerPinHash:await hashPin('824691')}),security=createSecurity({store,now:()=>clock.value});
 const setup={status:()=>({phase:'idle',running:false,installed:false,totalBytes:4624534677}),start:()=>{calls.start++;return {phase:'downloading',running:true};},close(){}};
 const local={status:async()=>({installed:false,available:false}),suggest:async()=>{calls.suggest++;return {available:false,suggestions:[]};},invalidate:async()=>{},withReplacement:work=>work(),close:async()=>{}};
 const api=createApi({store,security,requireStaffIdentity:false,now:()=>clock.value,localAddressService:local,addressDatabaseSetupService:deferredSetup||setup,fetchImpl:async()=>{throw Error('Outside network forbidden');}}),server=await createAppServer({store,security,apiHandler:api});
 server.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+server.address().port;let cookie='',csrf='';
 t.after(async()=>{await api.close();server.closeAllConnections();await new Promise(r=>server.close(r));});
 async function request(route,payload){const r=await fetch(base+route,{method:payload===undefined?'GET':'POST',headers:{cookie,...(payload===undefined?{}:{origin:base,'content-type':'application/json','x-csrf-token':csrf})},...(payload===undefined?{}:{body:JSON.stringify(payload)})});const c=r.headers.get('set-cookie');if(c)cookie=c.split(';')[0];const body=await r.json();if(body.csrfToken)csrf=body.csrfToken;return {status:r.status,body};}
 await request('/api/session');return {store,clock,calls,request,unlock:()=>request('/api/unlock',{pin:'824691'})};
}

test('setup needs owner access and exact confirmation while address lookup keeps counter access',async t=>{
 const f=await fixture(t);assert.equal((await f.request('/api/address-database/status')).status,401);assert.equal((await f.request('/api/address-database/install',{confirmed:true})).status,401);assert.equal(f.calls.start,0);
 assert.equal((await f.unlock()).status,200);const before=JSON.stringify(f.store.read());const s=await f.request('/api/address-database/status');assert.equal(s.status,200);assert.equal(s.body.lookup.available,false);
 for(const body of [{},{confirmed:false},{confirmed:true,url:'https://other.invalid'},{confirmed:true,path:'untrusted'}])assert.equal((await f.request('/api/address-database/install',body)).status,400);
 assert.equal(f.calls.start,0);assert.equal((await f.request('/api/address-database/install',{confirmed:true})).status,202);assert.equal(f.calls.start,1);assert.equal(JSON.stringify(f.store.read()),before);
 await f.request('/api/lock',{});assert.equal((await f.request('/api/address-database/status')).status,401);assert.equal((await f.request('/api/address/local-suggest',{query:'100 Main',country:'US',postalCode:'95354'})).status,200);assert.equal(f.calls.suggest,1);
});

test('expiry during service opening prevents starting a download',async t=>{
 let release;const wait=new Promise(r=>release=r),f=await fixture(t,{deferredSetup:wait});await f.unlock();const pending=f.request('/api/address-database/install',{confirmed:true});await new Promise(r=>setTimeout(r,40));f.clock.value+=60*60*1000;
 release({status:()=>({}),start:()=>{f.calls.start++;return {};},close(){}});assert.equal((await pending).status,401);assert.equal(f.calls.start,0);
});

test('finite address read routes avoid per-keystroke snapshots while writes retain protection',()=>{
 for(const route of ['/api/counter/suggest','/api/address/local-suggest','/api/address/postal/local','/api/address/suggest','/api/address/postal'])assert.equal(isReadOnlyAddressRequest('POST',route),true);
 for(const route of ['/api/address/local-status','/api/address-database/status'])assert.equal(isReadOnlyAddressRequest('GET',route),true);
 for(const route of ['/api/address-database/install','/api/counter/contacts','/api/register/carts/x/pay','/api/backups/restore','/api/addresses/verify','/api/address/local-suggest/extra'])for(const method of ['GET','POST','DELETE'])assert.equal(isReadOnlyAddressRequest(method,route),false);
 assert.equal(isReadOnlyAddressRequest('DELETE','/api/address/local-suggest'),false);assert.equal(staffPermission('GET',new URL('http://local/api/address-database/status')),'owner');assert.equal(staffPermission('POST',new URL('http://local/api/address/local-suggest')),'counter');
});
