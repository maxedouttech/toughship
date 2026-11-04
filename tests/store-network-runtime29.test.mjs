// Real HTTP -> pinned loopback TLS -> canonical API. Synthetic memory records only.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {mkdtemp,writeFile,readdir,readFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createAppServer} from '../server.mjs';
import {createApi} from '../lib/api.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {ownerCredentialEpoch} from '../lib/owner-security-format.mjs';
import {createSecurity,hashPin} from '../lib/security.mjs';
import {createStoreNetworkRuntime} from '../lib/store-network-runtime.mjs';
import {createStoreNetworkStore} from '../lib/store-network-store.mjs';
import {createStationPrintStore} from '../lib/station-print-store.mjs';
import {createStoreNetworkIdentity} from '../windows/store-network-certificate.mjs';
import {PRIMARY_STATION_ID as MAIN,SECONDARY_STATION_ID as SECOND} from '../lib/station-context.mjs';
import {settings} from './easypost-fixture.mjs';

const id=()=>randomUUID(),pause=()=>new Promise(resolve=>setImmediate(resolve));
const listen=async server=>{server.listen(0,'127.0.0.1');await once(server,'listening');return server.address().port;};
const rules=Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]));
let identityPromise;
const identity=()=>identityPromise??=createStoreNetworkIdentity({hosts:['127.0.0.1'],allowLoopbackForTests:true});
async function freePort(){const server=http.createServer();const port=await listen(server);await new Promise(resolve=>server.close(resolve));assert.ok(port!==4173&&port!==4174);return port;}

function browser(base){
 const cookies=new Map();let csrf='',localCsrf='';
 return {base,cookies,
  async request(route,body,options={}){
   const method=options.method||(body===undefined?'GET':'POST'),local=/^\/api\/store-network\/(?:join|resume|repair)$/.test(route);
   const headers={cookie:[...cookies].map(([key,value])=>key+'='+value).join('; '),...(!['GET','HEAD'].includes(method)?{'content-type':'application/json','x-csrf-token':local?localCsrf:csrf,origin:base}:{}),...options.headers};
   for(const key of Object.keys(headers))if(headers[key]===null)delete headers[key];
   const response=await fetch(base+route,{method,headers,...(body!==undefined?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(15000)});
   for(const value of response.headers.getSetCookie()){
    const [cookie]=value.split(';'),index=cookie.indexOf('=');cookies.set(cookie.slice(0,index),cookie.slice(index+1));
   }
   const text=await response.text();let value;try{value=JSON.parse(text);}catch{value=text;}
   if(route==='/api/session'&&value.csrfToken)csrf=value.csrfToken;
   if(route==='/api/store-network/local-state'&&value.csrfToken)localCsrf=value.csrfToken;
   return {status:response.status,body:value,headers:Object.fromEntries(response.headers)};
  },
  async ok(route,body,options){const reply=await this.request(route,body,options);assert.equal(reply.status,200,route+': '+JSON.stringify(reply.body));return reply.body;}
 };
}

async function fixture(t,options={}){
 const nodes=[],firewalls=[],workers=[],trace=[],certificate=await identity(),tlsPort=await freePort();
 let attempts=0;
 async function node(name,store=createMemoryStore(),runtimeOptions={}){
  const security=createSecurity({store});let bound=false;
  const workerFactory=async input=>{
   const attempt=++attempts,entry={name,attempt,input,started:false,stopped:false};workers.push(entry);
   const originalClose=input.transport.close;input.transport.close=()=>{trace.push('transport-close-'+attempt);originalClose();};
   return {async start(){assert.equal(bound,true,'print worker starts only after local listener binds');trace.push('start-'+attempt);if(options.failWorkerStart&&attempt===1)throw Error('Synthetic worker start interruption');entry.started=true;},async stop(){trace.push('stop-enter-'+attempt);await pause();entry.stopped=true;trace.push('stop-done-'+attempt);},publicState:()=>({running:entry.started&&!entry.stopped})};
  };
  const runtime=await createStoreNetworkRuntime({store,security,memory:true,allowLoopbackForTests:true,createIdentity:async()=>certificate,hosts:()=>[{name:'Synthetic test loopback',host:'127.0.0.1'}],allowFirewall:async value=>{firewalls.push(value);if(options.failFirewallOnce&&firewalls.length===1)throw Error('Synthetic Windows approval cancellation');return {configured:true};},workerFactory,printer:{listPrinters:async()=>[],printZpl:async()=>{throw Error('Physical printing is excluded from runtime QA');}},...runtimeOptions});
  if(name==='main'&&runtime.service){const original=runtime.service.configureHub;runtime.service.configureHub=(session,payload)=>original(session,{...payload,port:tlsPort});}
  const api=createApi({store,security,printer:runtime.printer,storeNetwork:runtime,fetchImpl:async()=>{throw Error('External account/network access is excluded from runtime QA');}});
  // Exercise afterRestore while its own remote TLS request remains open, without
  // staging a real backup or replacing any business files.
  const handler=options.remoteRestore?Object.assign(async(req,res,url,session)=>{
   if(url.pathname==='/api/qa-runtime/restore'&&req.method==='POST'){
    security.assertMutation(req,session.session);security.requireManager(session.session);
    await store.update(state=>{state.restoreReviewRequired=true;});await runtime.afterRestore();
    res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({memoryOnly:true,mode:runtime.service.publicState().mode}));return true;
   }
   return api(req,res,url,session);
  },{emptyStoreGuard:api.emptyStoreGuard,close:api.close}):api;
  const server=await createAppServer({store,security,apiHandler:handler,storeNetworkRuntime:runtime}),port=await listen(server);
  bound=true;assert.ok(port!==4173&&port!==4174);await runtime.onListening();
  const result={name,store,security,runtime,api,server,port,browser:browser('http://127.0.0.1:'+port),closed:false};nodes.push(result);return result;
 }
 async function closeNode(value){if(value.closed)return;value.closed=true;await value.runtime.close();value.server.closeAllConnections();await new Promise(resolve=>value.server.close(resolve));await value.api.close();assert.equal(value.server.listening,false);}
 t.after(async()=>{for(const value of [...nodes].reverse())await closeNode(value);});
 const main=await node('main'),client=await node('client');
 async function prepare(){
  await main.browser.ok('/api/session');await main.browser.ok('/api/setup',{pin:'824691',settings});await main.browser.ok('/api/session');
  const staff=await main.browser.ok('/api/staff/people',{requestId:id(),name:'Synthetic supervisor',role:'supervisor',active:true,pin:'654321'});
  await main.browser.ok('/api/register/settings',{requestId:id(),expectedRevision:0,taxRules:rules});
  return staff;
 }
 async function setup(){const person=await prepare();await main.browser.ok('/api/store-network/configure',{host:'127.0.0.1',requestId:id()});return person;}
 async function pair({signIn=true,expectStatus=200}={}){
  const staff=await setup(),grant=await main.browser.ok('/api/store-network/pair',{requestId:id()});
  const local=await client.browser.ok('/api/store-network/local-state');assert.equal(local.joinAllowed,true);
  const reply=await client.browser.request('/api/store-network/join',{requestId:id(),pairingCode:grant.pairingCode});assert.equal(reply.status,expectStatus,JSON.stringify(reply.body));
  if(reply.status===200&&signIn){await client.browser.ok('/api/session');await client.browser.ok('/api/staff/sign-in',{staffId:staff.id,pin:'654321'});}
  return {staff,grant,reply};
 }
 return {nodes,main,client,node,closeNode,prepare,setup,pair,firewalls,workers,trace,tlsPort};
}

test('two counter servers pair through TLS, share canonical records and never write business records to the client store',async t=>{
 const f=await fixture(t),{staff}=await f.pair(),session=await f.client.browser.ok('/api/session');
 assert.ok(f.main.runtime.changes(-1).domains.includes('connection'));
 assert.deepEqual(session.station,{id:SECOND,name:'Register 2',shared:true,main:false});assert.equal(session.manager.unlocked,false);assert.equal(session.staff.current.id,staff.id);
 assert.equal((await f.main.browser.ok('/api/session')).station.id,MAIN);assert.equal(f.firewalls.length,0);
 const item={id:id(),name:'Synthetic shared tape',category:'products',unitPriceCents:150,unitCostCents:25,active:true,trackStock:true,stockQuantity:3,reorderPoint:1,barcode:'SYNTHETIC-TAPE'};
 await f.main.browser.ok('/api/register/catalog',{requestId:id(),expectedRevision:0,items:[item]});
 const publicCatalog=await f.client.browser.ok('/api/register/catalog');assert.equal(publicCatalog.items[0].id,item.id);assert.equal(publicCatalog.items[0].unitCostCents,undefined);
 assert.equal((await f.client.browser.request('/api/register/catalog?costs=1')).status,401);
 const local=f.client.store.read();assert.equal(local.managerPinHash,null);assert.equal(local.settings.configured,false);assert.equal(local.counterData,undefined);
 assert.equal(f.workers.length,1);assert.equal(f.workers[0].started,true);
 const connection=await f.client.browser.ok('/api/store-network/connection');assert.equal(connection.connected,true);
 assert.equal(JSON.stringify(await f.client.browser.ok('/api/store-network/local-state')).includes(f.client.runtime.service.getRuntimeConfig().client.token),false);
});

test('a copied owner cookie and spoofed station headers cannot grant the second counter owner authority',async t=>{
 const f=await fixture(t);await f.pair();const cookie=f.main.browser.cookies.get('shipsimple_session');assert.ok(cookie);
 const isolated=browser(f.client.browser.base),session=await isolated.ok('/api/session',undefined,{headers:{cookie:'shipsimple_session='+cookie,'x-shipsimple-device-id':id(),'x-station-id':MAIN,'x-forwarded-host':'127.0.0.1:4173',authorization:'Bearer spoof'}});
 assert.equal(session.station.id,SECOND);assert.equal(session.manager.unlocked,false);assert.equal(session.staff.signInRequired,true);
 assert.notEqual(isolated.cookies.get('shipsimple_session'),cookie);
 assert.equal((await isolated.request('/api/store-network/state')).status,401);
 assert.equal((await f.client.browser.request('/api/station-print/pull',{})).body.code,'NETWORK_INTERNAL_ROUTE');
 await f.client.browser.ok('/api/unlock',{pin:'824691'});await f.client.browser.ok('/api/session');
 assert.equal((await f.client.browser.request('/api/store-network/state')).body.code,'NETWORK_MAIN_REGISTER_REQUIRED');
 assert.equal((await f.client.browser.request('/api/store-network/pair',{requestId:id()})).body.code,'NETWORK_MAIN_REGISTER_REQUIRED');
});

test('second-counter DELETE requests preserve strict origin and CSRF and forward renewed staff touch headers',async t=>{
 const f=await fixture(t),{staff}=await f.pair();await f.client.browser.ok('/api/unlock',{pin:'824691'});await f.client.browser.ok('/api/session');
 const contact=await f.client.browser.ok('/api/counter/contacts',{name:'Synthetic saved customer',phone:'2095550101',address:{streetLines:['2 Test Street'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',residential:true}}),route='/api/counter/contacts/'+contact.contact.id;
 assert.equal((await f.client.browser.request(route,{}, {method:'DELETE',headers:{origin:'https://untrusted.invalid'}})).body.code,'NETWORK_ORIGIN_REJECTED');
 assert.equal((await f.client.browser.request(route,{}, {method:'DELETE',headers:{'x-csrf-token':null}})).body.code,'NETWORK_CSRF_REQUIRED');
 assert.equal((await f.client.browser.request(route,{}, {method:'DELETE',headers:{'x-csrf-token':'a'.repeat(64)}})).status,403);
 assert.equal((await f.client.browser.request(route,{oversized:'x'.repeat(65537)}, {method:'DELETE'})).status,413);
 const before=f.main.store.read().counterData.contacts.length;assert.equal(before,1);
 assert.equal((await f.client.browser.request(route,{}, {method:'DELETE'})).status,200);assert.equal(f.main.store.read().counterData.contacts.length,0);
 await f.client.browser.ok('/api/lock',{});await f.client.browser.ok('/api/staff/sign-in',{staffId:staff.id,pin:'654321'});
 const touched=await f.client.browser.request('/api/register/catalog');assert.equal(touched.headers['x-shipsimple-staff'],staff.id);assert.ok(Number(touched.headers['x-shipsimple-staff-until'])>Date.now());
 assert.equal((await f.client.browser.request('/api/register/catalog',{}, {method:'PUT'})).status,405);
});

test('unfinished sales and cash drawers stay bound to the authenticated counter over the actual proxy',async t=>{
 const f=await fixture(t);await f.pair();const mainCart=await f.main.browser.ok('/api/register/carts',{requestId:id(),stationId:SECOND});
 const filled=await f.main.browser.ok('/api/register/carts/'+mainCart.id+'/service',{requestId:id(),expectedRevision:mainCart.revision,name:'Synthetic private draft',amountCents:500});
 assert.equal(filled.stationId,MAIN);
 const foreign=await f.client.browser.request('/api/register/carts/'+filled.id);assert.equal(foreign.status,409);assert.equal(foreign.body.code,'REGISTER_CART_OTHER_STATION');assert.equal(JSON.stringify(foreign.body).includes('Synthetic private draft'),false);
 assert.equal((await f.client.browser.ok('/api/register/carts')).carts.length,0);
 const clientCart=await f.client.browser.ok('/api/register/carts',{requestId:id(),stationId:MAIN}),clientFilled=await f.client.browser.ok('/api/register/carts/'+clientCart.id+'/service',{requestId:id(),expectedRevision:clientCart.revision,name:'Synthetic second sale',amountCents:700});assert.equal(clientFilled.stationId,SECOND);
 const rejected=await f.client.browser.request('/api/register/carts/'+clientCart.id+'/pay',{requestId:id(),expectedRevision:clientFilled.revision,tenderType:'cash',tenderedCents:700});assert.equal(rejected.body.code,'REGISTER_TILL_REQUIRED');
 const mainTill=await f.main.browser.ok('/api/register/till/open',{requestId:id(),openingCashCents:1000});
 const secondTill=await f.client.browser.ok('/api/register/till/open',{requestId:id(),openingCashCents:2000});assert.notEqual(mainTill.id,secondTill.id);assert.equal(secondTill.stationId,SECOND);
 const payment={requestId:id(),expectedRevision:clientFilled.revision,tenderType:'cash',tenderedCents:700},sale=await f.client.browser.ok('/api/register/carts/'+clientCart.id+'/pay',payment);assert.equal(sale.stationId,SECOND);assert.equal(sale.shiftId,secondTill.id);
 assert.equal((await f.client.browser.ok('/api/register/carts/'+clientCart.id+'/pay',payment)).id,sale.id);
 assert.equal((await f.main.browser.ok('/api/register/till')).current.expectedCashCents,1000);assert.equal((await f.client.browser.ok('/api/register/till')).current.expectedCashCents,2700);
 assert.equal((await f.main.browser.ok('/api/register/carts/'+filled.id)).totalCents,500);
});

test('the same incoming-package charge cannot be collected twice at different counter servers',async t=>{
 const f=await fixture(t);await f.pair();await f.main.browser.ok('/api/mail-services/settings',{storage:{initialCents:200,dailyCents:100,freeDays:1},signatureRequired:false});
 const received=await f.main.browser.ok('/api/mail-services/packages',{requestId:id(),trackingNumber:'SYNTHETIC-SHARED-SOURCE',carrier:'ups',kind:'hold',customerName:'Synthetic Customer',customerPhone:'2095550101',shelf:'QA1',authorizedPickup:['Synthetic Customer'],authorizationConfirmed:true});
 const prepared=await f.main.browser.ok('/api/mail-services/packages/'+received.package.id+'/prepare-pickup',{}),source=prepared.charge;assert.ok(source.id);
 const carts=[];
 for(const node of [f.main,f.client]){await node.browser.ok('/api/register/till/open',{requestId:id(),openingCashCents:0});let cart=await node.browser.ok('/api/register/carts',{requestId:id()});cart=await node.browser.ok('/api/register/carts/'+cart.id+'/source',{requestId:id(),expectedRevision:cart.revision,sourceType:'mail-services',sourceId:source.id});carts.push(cart);}
 const results=await Promise.all([f.main,f.client].map((node,index)=>node.browser.request('/api/register/carts/'+carts[index].id+'/pay',{requestId:id(),expectedRevision:carts[index].revision,tenderType:'cash',tenderedCents:carts[index].totalCents})));
 assert.equal(results.filter(row=>row.status===200).length,1);assert.equal(results.find(row=>row.status!==200).body.code,'REGISTER_SOURCE_ALREADY_PAID');
 const shared=await f.client.browser.ok('/api/register/source/mail-services/'+source.id+'/payment');assert.equal(shared.paid,true);assert.equal((await f.main.browser.ok('/api/register/sales')).sales.length,1);
});

test('an unavailable hub refuses business actions while local setup and static UI remain reachable',async t=>{
 const f=await fixture(t);await f.pair();const localBefore=f.client.store.read();
 await f.main.runtime.storage.update(state=>{state.hub.enabled=false;});await f.main.runtime.onListening();
 assert.equal((await f.client.browser.ok('/api/store-network/connection')).connected,false);
 assert.equal((await f.client.browser.request('/api/register/carts',{requestId:id()})).status,503);
 assert.equal((await f.client.browser.request('/api/session')).status,503);
 assert.equal((await f.client.browser.request('/')).status,200);assert.equal((await f.client.browser.ok('/api/store-network/local-state')).mode,'client');assert.deepEqual(f.client.store.read(),localBefore);
 await f.main.runtime.storage.update(state=>{state.hub.enabled=true;});await f.main.runtime.onListening();assert.equal((await f.client.browser.ok('/api/store-network/connection')).connected,true);
});

test('revocation invalidates the paired station and all its existing cookies without local fallback',async t=>{
 const f=await fixture(t);await f.pair();const config=f.client.runtime.service.getRuntimeConfig().client;
 await f.main.browser.ok('/api/store-network/revoke',{deviceId:config.deviceId});
 assert.equal((await f.client.browser.request('/api/register/catalog')).status,401);assert.equal((await f.client.browser.ok('/api/store-network/connection')).connected,false);
 assert.throws(()=>f.main.runtime.service.authenticateDevice({deviceId:config.deviceId,token:config.token}),{code:'NETWORK_DEVICE_UNAUTHORIZED'});
 assert.equal(f.client.store.read().settings.configured,false);
 assert.equal((await f.client.browser.request('/api/store-network/resume',{})).status,200);assert.equal((await f.client.browser.ok('/api/store-network/connection')).connected,false);
});

test('restore review immediately invalidates old device proof and resets the pairing authority',async t=>{
 const f=await fixture(t);await f.pair();const config=f.client.runtime.service.getRuntimeConfig().client;
 await f.main.store.update(state=>{state.restoreReviewRequired=true;});
 assert.throws(()=>f.main.runtime.service.authenticateDevice({deviceId:config.deviceId,token:config.token}),{code:'NETWORK_STATION_UNAVAILABLE'});
 await f.main.runtime.afterRestore();await f.main.runtime.onListening();assert.equal(f.main.runtime.service.publicState().mode,'standalone');
 assert.equal((await f.client.browser.request('/api/register/catalog')).status,503);
 await f.main.store.update(state=>{state.restoreReviewRequired=false;});
 await f.main.browser.ok('/api/store-network/configure',{host:'127.0.0.1',requestId:id()});
 assert.throws(()=>f.main.runtime.service.authenticateDevice({deviceId:config.deviceId,token:config.token}),{code:'NETWORK_DEVICE_UNAUTHORIZED'});assert.equal(f.main.store.read().settings.configured,true);
 assert.equal((await f.client.browser.ok('/api/store-network/connection')).connected,false);
});

test('a remote restore reset returns its response before closing that same TLS listener',async t=>{
 const f=await fixture(t,{remoteRestore:true});await f.pair();await f.client.browser.ok('/api/unlock',{pin:'824691'});await f.client.browser.ok('/api/session');
 const reply=await f.client.browser.ok('/api/qa-runtime/restore',{});assert.deepEqual(reply,{memoryOnly:true,mode:'standalone'});
 assert.equal(f.main.store.read().restoreReviewRequired,true);assert.equal(f.main.runtime.service.publicState().mode,'standalone');
 await f.main.runtime.onListening();assert.equal((await f.client.browser.request('/api/register/catalog')).status,503);
});

test('a failed print-worker start is stopped before transport close and can be retried safely',async t=>{
 const f=await fixture(t,{failWorkerStart:true});await f.pair({signIn:false,expectStatus:500});
 assert.equal(f.workers[0].stopped,true);assert.ok(f.trace.indexOf('stop-done-1')<f.trace.indexOf('transport-close-1'));
 assert.equal((await f.client.browser.ok('/api/store-network/connection')).connected,true);assert.equal(f.workers.length,2);assert.equal(f.workers[1].started,true);
 await f.closeNode(f.client);assert.ok(f.trace.indexOf('stop-done-2')<f.trace.indexOf('transport-close-2'));
});

test('an expired protected client at restart stays in client mode and never opens independent business data',async t=>{
 const f=await fixture(t);await f.pair();const initialData=f.client.runtime.storage.snapshot();await f.closeNode(f.client);initialData.client.expiresAt=Date.now()-1;
 const networkStore=await createStoreNetworkStore({memory:true,initialData}),reopened=await f.node('expired',createMemoryStore(),{networkStore});
 const state=await reopened.browser.ok('/api/store-network/local-state');assert.equal(state.mode,'client');assert.equal(state.connected,false);assert.ok(state.error);
 assert.equal((await reopened.browser.ok('/api/store-network/connection')).connected,false);assert.equal((await reopened.browser.request('/api/register/carts',{requestId:id()})).status,401);assert.equal(reopened.store.read().settings.configured,false);
 assert.equal(f.workers.filter(row=>row.name==='expired').length,0);
});

test('network owner actions reject asynchronous or unauthenticated permission callbacks',async t=>{
 const f=await fixture(t);await f.pair();
 for(const proof of [()=>Promise.resolve({kind:'owner',authenticated:true}),()=>false,()=>({kind:'staff',authenticated:true}),()=>({kind:'owner',authenticated:false})]){
  const session={managerUnlocked:true,managerUntil:Date.now()+60000,managerCredentialEpoch:ownerCredentialEpoch(f.main.store.read()),counterPermissionCheckNow:proof};
  await assert.rejects(f.main.runtime.service.createPairing(session,{requestId:id(),stationId:SECOND,stationName:'Register 2'}),{code:'NETWORK_OWNER_REQUIRED'});
 }
});

test('nonempty local records prevent pairing before contacting or replacing the main store',async t=>{
 const f=await fixture(t);await f.setup();const grant=await f.main.browser.ok('/api/store-network/pair',{requestId:id()});
 await f.client.store.update(state=>{state.managerPinHash='SYNTHETIC-PRESERVED-OWNER-RECORD';});const before=f.client.store.read();
 const local=await f.client.browser.ok('/api/store-network/local-state');assert.equal(local.joinAllowed,false);
 const response=await f.client.browser.request('/api/store-network/join',{requestId:id(),pairingCode:grant.pairingCode});assert.equal(response.body.code,'NETWORK_LOCAL_RECORDS_EXIST');assert.deepEqual(f.client.store.read(),before);assert.equal(f.main.runtime.service.publicState().devices.length,0);
});

test('corrupt protected connection opens only repair UI and preserves original bytes during explicit empty-store repair',async t=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'shipsimple-network-runtime29-')),resolved=path.resolve(directory),prefix=path.resolve(os.tmpdir())+path.sep;assert.ok(resolved.startsWith(prefix)&&path.basename(resolved).startsWith('shipsimple-network-runtime29-'));
 t.after(async()=>{await rm(resolved,{recursive:true,force:true});});const original=Buffer.from('SYNTHETIC CORRUPT CONNECTION - KEEP ORIGINAL');await writeFile(path.join(directory,'network.protected.json'),original);
 const f=await fixture(t),queueStore=await createStationPrintStore({memory:true}),damaged=await f.node('damaged',createMemoryStore(),{memory:false,directory,queueStore});
 const state=await damaged.browser.ok('/api/store-network/local-state');assert.equal(state.repairRequired,true);assert.equal(state.joinAllowed,false);assert.equal(state.ownerPinRequired,false);
 assert.equal((await damaged.browser.request('/')).status,200);assert.equal((await damaged.browser.request('/api/session')).status,503);assert.equal((await damaged.browser.request('/api/register/carts',{requestId:id()})).body.code,'NETWORK_CONNECTION_REPAIR_REQUIRED');
 assert.equal((await damaged.browser.request('/api/store-network/repair',{confirmed:true},{headers:{'x-csrf-token':'wrong'}})).status,403);assert.deepEqual(await readFile(path.join(directory,'network.protected.json')),original);
 assert.equal((await damaged.browser.request('/api/store-network/repair',{})).body.code,'NETWORK_REPAIR_CONFIRMATION_REQUIRED');
 const repaired=await damaged.browser.ok('/api/store-network/repair',{confirmed:true});assert.equal(repaired.repaired,true);const files=await readdir(directory),kept=files.filter(name=>/^network-before-repair-[a-f0-9-]+\.protected\.json$/.test(name));assert.equal(kept.length,1);assert.deepEqual(await readFile(path.join(directory,kept[0])),original);
 assert.equal((await damaged.browser.ok('/api/store-network/local-state')).mode,'standalone');assert.equal(damaged.store.read().settings.configured,false);
});

test('repairing a corrupt main-register connection requires the original owner PIN',async t=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'shipsimple-network-runtime29-')),resolved=path.resolve(directory);assert.ok(resolved.startsWith(path.resolve(os.tmpdir())+path.sep)&&path.basename(resolved).startsWith('shipsimple-network-runtime29-'));t.after(async()=>{await rm(resolved,{recursive:true,force:true});});
 const original=Buffer.from('SYNTHETIC OWNER CONNECTION TO PRESERVE');await writeFile(path.join(directory,'network.protected.json'),original);
 const f=await fixture(t),store=createMemoryStore({managerPinHash:await hashPin('824691'),settings}),queueStore=await createStationPrintStore({memory:true}),damaged=await f.node('damaged-owner',store,{memory:false,directory,queueStore});
 assert.equal((await damaged.browser.ok('/api/store-network/local-state')).ownerPinRequired,true);
 assert.equal((await damaged.browser.request('/api/store-network/repair',{confirmed:true,pin:'000000'})).status,401);assert.deepEqual(await readFile(path.join(directory,'network.protected.json')),original);assert.equal((await damaged.browser.request('/api/session')).status,503);
 const before=store.read();assert.equal((await damaged.browser.ok('/api/store-network/repair',{confirmed:true,pin:'824691'})).repaired,true);assert.deepEqual(store.read().settings,before.settings);assert.equal(store.read().managerPinHash,before.managerPinHash);assert.equal(store.read().managerAuth.failedAttempts,0);assert.equal((await damaged.browser.ok('/api/session')).manager.unlocked,false);
});

test('owner setup shows staff readiness before sharing and a missing staff PIN never enables the hub',async t=>{
 const f=await fixture(t);await f.main.browser.ok('/api/session');await f.main.browser.ok('/api/setup',{pin:'824691',settings});await f.main.browser.ok('/api/session');const state=await f.main.browser.ok('/api/store-network/state');assert.equal(state.setup.staffReady,false);assert.equal(state.hubReady,false);const refused=await f.main.browser.request('/api/store-network/configure',{host:'127.0.0.1',requestId:id()});assert.equal(refused.body.code,'NETWORK_STAFF_REQUIRED');assert.equal(f.main.runtime.service.publicState().mode,'standalone');
});
test('cancelled Windows approval leaves the saved hub visible with a clear finish-approval action',async t=>{
 const f=await fixture(t,{failFirewallOnce:true});await f.prepare();const reply=await f.main.browser.request('/api/store-network/configure',{host:'127.0.0.1',requestId:id(),allowWindowsConnection:true});assert.equal(reply.status,409);assert.equal(reply.body.code,'NETWORK_WINDOWS_APPROVAL_REQUIRED');assert.equal(f.main.runtime.service.publicState().mode,'hub');const state=await f.main.browser.ok('/api/store-network/state');assert.equal(state.hubReady,true);assert.equal(state.setup.staffReady,true);await f.main.browser.ok('/api/store-network/firewall',{confirmed:true});assert.equal(f.firewalls.length,2);assert.equal(f.main.runtime.service.publicState().devices.length,0);
});
test('a main hub that cannot bind does not falsely report a working store connection',async t=>{
 const f=await fixture(t),occupied=http.createServer();occupied.listen(f.tlsPort,'127.0.0.1');await once(occupied,'listening');t.after(()=>new Promise(resolve=>occupied.close(resolve)));await f.prepare();assert.equal((await f.main.browser.request('/api/store-network/configure',{host:'127.0.0.1',requestId:id()})).status,500);const connection=await f.main.browser.ok('/api/store-network/connection');assert.equal(connection.mode,'hub');assert.equal(connection.connected,false);assert.ok(connection.message.includes('Register 2'));assert.equal(f.main.store.read().settings.configured,true);
});
