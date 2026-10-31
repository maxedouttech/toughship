import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtemp,writeFile,rm,mkdir,readdir} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createAppServer} from '../server.mjs';
import {createApi} from '../lib/api.mjs';
import {createMemoryStore,createStore} from '../lib/store.mjs';
import {createSecurity,hashPin} from '../lib/security.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createCounterApi} from '../lib/counter-api.mjs';
import {createShippingService} from '../lib/shipping.mjs';
import {randomUUID} from 'node:crypto';

const cipher={id:'synthetic-api-runtime222',encrypt:async text=>Buffer.from(text).toString('base64'),decrypt:async text=>Buffer.from(text,'base64').toString()};
const forbiddenFetch=async()=>{throw Error('Real network and account access are excluded from this fixture.');};
async function listen(t,options){const server=await createAppServer({fetchImpl:forbiddenFetch,...options});server.listen(0,'127.0.0.1');await once(server,'listening');await server.startupPromise;t.after(async()=>{await new Promise(resolve=>{server.closeAllConnections();server.close(resolve);});await server.closeResources();});return {server,base:'http://127.0.0.1:'+server.address().port};}
function browser(base){let cookie='',csrf='';return {async request(route,payload){const response=await fetch(base+route,{method:payload===undefined?'GET':'POST',headers:{cookie,...(payload===undefined?{}:{origin:base,'content-type':'application/json','x-csrf-token':csrf})},...(payload===undefined?{}:{body:JSON.stringify(payload)}),signal:AbortSignal.timeout(10000)});if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];const body=await response.json();if(body.csrfToken)csrf=body.csrfToken;return {status:response.status,body};}};}

test('actual app exposes only safe continuity status before mandatory employee sign-in and preserves normal gates',async t=>{
 const {base}=await listen(t,{store:createMemoryStore(),apiOptions:{requireStaffIdentity:true}}),client=browser(base),status=await client.request('/api/continuity/status');assert.equal(status.status,200);assert.equal(status.body.available,false);assert.equal(status.body.configured,false);assert.equal((await client.request('/api/session')).status,200);assert.equal((await client.request('/api/register/catalog')).body.code,'STAFF_SETUP_REQUIRED');assert.equal((await client.request('/api/carrier-billing')).status,401);assert.ok(!JSON.stringify(status.body).includes('csrfToken'));
});

test('actual carrier-invoice routes use the owner gate and wire preview and commit without live accounts',async t=>{
 const store=createMemoryStore({managerPinHash:await hashPin('824691')}),{base}=await listen(t,{store,apiOptions:{requireStaffIdentity:true}}),client=browser(base);await client.request('/api/session');assert.equal((await client.request('/api/carrier-billing')).status,401);assert.equal((await client.request('/api/unlock',{pin:'824691'})).status,200);assert.equal((await client.request('/api/carrier-billing')).status,200);const review=await client.request('/api/carrier-billing/preview',{carrier:'ups',invoiceNumber:'SYNTHETIC-API-001',invoiceDate:'2099-01-01',currency:'USD',csv:'tracking_number,description,charge_type,amount_usd\r\nSYNTHETIC123,Review fixture charge,charge,1.00\r\n'});assert.equal(review.status,200,JSON.stringify(review.body));const saved=await client.request('/api/carrier-billing/commit',{requestId:randomUUID(),previewToken:review.body.previewToken,confirmed:true,reviewedUnmatched:true,matches:{}});assert.equal(saved.status,200,JSON.stringify(saved.body));assert.equal(saved.body.bill.totals.netCents,100);assert.equal(saved.body.bill.actor.kind,'owner');assert.equal((await client.request('/api/carrier-billing')).body.bills.length,1);assert.equal(Object.keys(store.read().carriers).length,0);
});

test('explicit empty backup-device guard permits PIN-only setup but default joining remains strict',async t=>{
 const store=createMemoryStore(),security=createSecurity({store}),api=createApi({store,security,fetchImpl:forbiddenFetch});t.after(()=>api.close());assert.equal((await api.emptyStoreGuard())(),true);await store.update(value=>{value.managerPinHash='synthetic-owner-proof';});assert.throws(await api.emptyStoreGuard(),{code:'NETWORK_LOCAL_RECORDS_EXIST'});assert.equal((await api.emptyStoreGuard({allowOwnerSetup:true}))(),true);await store.update(value=>{value.counterData={contacts:[],presets:[],preferences:{}};});assert.throws(await api.emptyStoreGuard({allowOwnerSetup:true}),{code:'NETWORK_LOCAL_RECORDS_EXIST'});
});

test('backup-device conversion refuses configured register settings even without sales',async t=>{
 const store=createMemoryStore(),security=createSecurity({store}),register=await createRegisterStore({memory:true}),shipments=createMemoryShipmentStore(),api=createApi({store,security,registerStore:register,shipmentStore:shipments,fetchImpl:forbiddenFetch});t.after(()=>api.close());assert.equal((await api.emptyStoreGuard({allowOwnerSetup:true}))(),true);await register.configure({requestId:randomUUID(),expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}])),acceptChecks:false,requireOpenTill:false,receiptFooter:'SYNTHETIC business setup'});assert.throws(await api.emptyStoreGuard({allowOwnerSetup:true}),{code:'NETWORK_LOCAL_RECORDS_EXIST'});
});

test('backup-device conversion refuses every existing side-record file and shared connection mode',async t=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'shipsimple-empty-authority222-'));t.after(()=>rm(directory,{recursive:true,force:true}));const store=await createStore({directory,cipher,restrictPermissions:false}),security=createSecurity({store}),api=createApi({store,security,storageCipher:cipher,restrictPermissions:false,coordinatedBackground:true,fetchImpl:forbiddenFetch});t.after(()=>api.close());assert.equal((await api.emptyStoreGuard({allowOwnerSetup:true}))(),true);await mkdir(path.join(directory,'saved-side-record'));await writeFile(path.join(directory,'saved-side-record','original.protected.json'),'SYNTHETIC existing record');assert.throws(await api.emptyStoreGuard({allowOwnerSetup:true}),{code:'NETWORK_LOCAL_RECORDS_EXIST'});const mem=createMemoryStore(),shared=createApi({store:mem,security:createSecurity({store:mem}),storeNetwork:{continuityInfo:()=>({mode:'client'})}});t.after(()=>shared.close());assert.throws(await shared.emptyStoreGuard({allowOwnerSetup:true}),{code:'NETWORK_LOCAL_RECORDS_EXIST'});
});

test('server uses the checked response object and waits for continuity confirmation before sending success',async t=>{
 let release,entered;const ready=new Promise(resolve=>{entered=resolve;}),gate=new Promise(resolve=>{release=resolve;});let wrapped=0;const continuity={backendMode:()=> 'data',handleLocal:async()=>false,async wrapBusiness(req,res,url,work){wrapped++;const chunks=[];let status;const buffered={setHeader:(...values)=>res.setHeader(...values),getHeader:(...values)=>res.getHeader(...values),writeHead:value=>{status=value;},end:value=>chunks.push(Buffer.from(value)),once:()=>buffered};const result=await work(buffered);entered();await gate;res.writeHead(status);res.end(Buffer.concat(chunks));return result;},setBusiness(){},setBackgroundHooks(){},async close(){},async onListening(){}};const apiHandler=async(_req,res)=>{res.writeHead(200);res.end(JSON.stringify({synthetic:true}));return true;};const {base}=await listen(t,{store:createMemoryStore(),apiHandler,continuityRuntime:continuity});let settled=false;const response=fetch(base+'/api/synthetic-boundary').then(value=>{settled=true;return value;});await ready;await new Promise(resolve=>setTimeout(resolve,20));assert.equal(settled,false);release();assert.equal((await response).status,200);assert.equal(wrapped,1);
});

test('arbiter landing page and route boundary use the separate-device screen',async t=>{
 const continuity={backendMode:()=> 'arbiter',async handleLocal(_req,res,url){if(url.pathname==='/api/register/catalog'){res.writeHead(503,{'Content-Type':'application/json'});res.end(JSON.stringify({code:'CONTINUITY_BACKUP_DEVICE_ONLY'}));return true;}return false;},wrapBusiness:(_req,res,_url,work)=>work(res),setBusiness(){},setBackgroundHooks(){},async onListening(){},async close(){}};const {base}=await listen(t,{store:createMemoryStore(),apiHandler:async()=>false,continuityRuntime:continuity});const page=await fetch(base);assert.equal(page.status,200);assert.match(await page.text(),/witness-status\.mjs/);assert.equal((await browser(base).request('/api/register/catalog')).body.code,'CONTINUITY_BACKUP_DEVICE_ONLY');
});

test('fresh business generation owns shipping and saved report files rather than a default earlier directory',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'shipsimple-generation-path222-'));t.after(()=>rm(root,{recursive:true,force:true}));const directory=path.join(root,'new-generation'),store=await createStore({directory,cipher,restrictPermissions:false}),security={requireManager(){},rateLimit(){}},shipping=createShippingService({store,security,shipmentCipher:cipher,restrictPermissions:false});assert.equal((await shipping.getStore()).directory,path.join(directory,'shipments'));const counter=createCounterApi({store,security,fetchImpl:forbiddenFetch,getShipmentStore:shipping.getStore,reportCipher:cipher,restrictPermissions:false});let status,body;const res={writeHead(value){status=value;},end(value){body=JSON.parse(value);}};assert.equal(await counter.handle({method:'POST'},res,new URL('http://synthetic.invalid/api/reports/save'),{},{}),true);assert.equal(status,200);assert.ok(body.id);assert.deepEqual(await readdir(path.join(directory,'reports')),[body.id+'.protected.json']);
});

test('activation drain waits only for active native work while preserving pending print evidence',async t=>{
 let active=false;const store=createMemoryStore(),api=createApi({store,security:createSecurity({store}),printer:{busy:()=>true,activeWorkBusy:()=>active}});t.after(()=>api.close());await api.drain();active=true;const finished=api.drain();setTimeout(()=>{active=false;},10);await finished;
});

test('trusted employee and physical-register intent facts are awaited before any register mutation',async t=>{
 const store=createMemoryStore({managerPinHash:await hashPin('824691')}),security=createSecurity({store}),register=await createRegisterStore({memory:true});let fail=true,facts;const api=createApi({store,security,registerStore:register,continuityRuntime:{async bindOperationActor(value){facts=value;if(fail)throw Object.assign(Error('Synthetic authority unavailable'),{name:'ContinuityError',code:'CONTINUITY_TEST_UNAVAILABLE',status:503});}},fetchImpl:forbiddenFetch}),{base}=await listen(t,{store,security,apiHandler:api}),client=browser(base);await client.request('/api/session');await client.request('/api/unlock',{pin:'824691'});const payload={requestId:randomUUID(),expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}])),acceptChecks:false,requireOpenTill:false,receiptFooter:'SYNTHETIC'};assert.equal((await client.request('/api/register/settings',payload)).body.code,'CONTINUITY_TEST_UNAVAILABLE');assert.equal(register.read().settings.revision,0);assert.equal(facts.actor.kind,'owner');assert.equal(facts.actor.authenticated,true);assert.match(facts.station.stationId,/^[a-f0-9-]{36}$/);assert.ok(!('assertCurrent'in facts.station));fail=false;assert.equal((await client.request('/api/register/settings',payload)).status,200);assert.equal(register.read().settings.revision,1);
});
