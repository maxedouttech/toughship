// Full application, disposable memory records, synthetic devices, no live accounts.
import {randomUUID,createHash} from 'node:crypto';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {productionSources} from '../scripts/release/release-proof.mjs';
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
const base=await createShippingBrowserFixture({log:()=>{}}),staffStore=await createStaffStore({memory:true}),now=()=>Date.now(),seed=createStaffService(staffStore,{now}),owner={managerUnlocked:true};let externalRequests=0;
const person=await seed.savePerson(owner,{requestId:randomUUID(),name:'SYNTHETIC Capacity Staff',pin:'246810',role:'supervisor',active:true});await seed.configure(owner,{requestId:randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:0});
await staffStore.update(state=>{state.audit=Array.from({length:25000},()=>({id:randomUUID(),at:now(),action:'synthetic_capacity_probe',actor:{kind:'owner',authenticated:true,name:'Owner',verifiedAt:now()}}));});
const sourceVersion=JSON.parse(await readFile('package.json','utf8')).version,sourceFiles=await productionSources(process.cwd(),sourceVersion,{includeDocumentation:false}),sources=async()=>Object.fromEntries(await Promise.all([...sourceFiles.values()].map(async name=>[name,createHash('sha256').update(await readFile(name)).digest('hex')]))),startupSources=await sources();
const browserTestFiles=['tests/capacity234-run.mjs','tests/capacity234-browser-flow.mjs','tests/capacity234-browser-server.mjs','tests/capacity234.test.mjs','tests/shipping-browser-server.mjs'],testSources=async()=>Object.fromEntries(await Promise.all(browserTestFiles.map(async name=>[name,createHash('sha256').update(await readFile(name)).digest('hex')]))),startupTests=await testSources();
const digest=()=>createHash('sha256').update(JSON.stringify(staffStore.snapshot())).digest('hex'),original=digest(),blockedFetch=async()=>{externalRequests++;throw Error('Capacity fixture blocks all external requests');},security=createSecurity({store:base.store,now}),api=createApi({store:base.store,security,now,staffStore,requireStaffIdentity:true,shipmentStore:base.shipmentStore,adapters:base.adapters,shippingAdapters:base.shippingAdapters,printer:base.printer,fetchImpl:blockedFetch});
const server=await createAppServer({store:base.store,security,fetchImpl:blockedFetch,apiHandler:async(req,res,url,context)=>{
  if(['/api/store-network/local-state','/api/store-network/connection'].includes(url.pathname)&&req.method==='GET'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({mode:'standalone',connected:true,pendingPairing:false,repairRequired:false}));return true;}
  if(url.pathname==='/api/capacity234/status'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({isolated:true,memoryOnly:true,startupSources,currentSources:await sources(),startupTests,currentTests:await testSources(),unchanged:original===digest(),auditEntries:staffStore.storageMetrics().audit.count,externalRequests,counters:base.counters}));return true;}
  if(url.pathname==='/api/capacity234/shutdown'&&req.method==='POST'){res.writeHead(200,{'Content-Type':'application/json'});res.end('{"isolated":true}');setTimeout(async()=>{await api.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));process.exit(0);},20);return true;}
  return api(req,res,url,context);
}});server.listen(0,'127.0.0.1');await once(server,'listening');console.log(JSON.stringify({isolated:true,memoryOnly:true,actualFullApp:true,personId:person.id,pid:process.pid,port:server.address().port,origin:'http://127.0.0.1:'+server.address().port}));
