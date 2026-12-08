import {createDisposableBrowserEvidence,confirmDisposableBrowserEvidence} from '../scripts/release/browser-isolation.mjs';
// Disposable full application. Only synthetic drafts touch a task-owned temp
// directory; carrier, register, staff and printer state are fake or in memory.
import {randomUUID,randomBytes,createCipheriv,createDecipheriv,createHash} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createWorkDraftsStore} from '../lib/work-drafts-store.mjs';
import {PRIMARY_STATION_ID,SECONDARY_STATION_ID} from '../lib/station-context.mjs';
const base=await createShippingBrowserFixture({log:()=>{}}),staffStore=await createStaffStore({memory:true}),seed=createStaffService(staffStore),owner={managerUnlocked:true},people=[];
for(const[name,pin]of [['SYNTHETIC Draft Employee A','246810'],['SYNTHETIC Draft Employee B','369852']])people.push(await seed.savePerson(owner,{requestId:randomUUID(),name,pin,role:'supervisor',active:true}));await seed.configure(owner,{requestId:randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:0});
const registerStore=await createRegisterStore({memory:true});await registerStore.configure({requestId:randomUUID(),expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]))});const originalRegister=JSON.stringify(registerStore.read()),tempRoot=await mkdtemp(path.join(os.tmpdir(),'shipsimple-shipment-draft236-')),directory=path.join(tempRoot,'work-drafts'),key=randomBytes(32),cipher={id:'synthetic-draft236-'+randomUUID(),async encrypt(text){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(text),c.final(),c.getAuthTag()]).toString('base64');},async decrypt(text){const b=Buffer.from(text,'base64'),d=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));d.setAuthTag(b.subarray(-16));return Buffer.concat([d.update(b.subarray(12,-16)),d.final()]).toString();}};
const knownJob=await base.shipmentStore.create({id:randomUUID(),quoteId:'SYNTHETIC-ORIGINAL-SAVED-JOB-'+randomUUID(),carrier:'ups',source:'website',status:'external_completed',serviceName:'UPS Ground',customerTotalCents:1200,carrierEstimateCents:1000,printStatus:'external',externalCompletionConfirmed:true,shipment:{shipDate:'2099-01-02',destination:'93710',country:'US',weightLb:'1',weightOz:'0',length:'12',width:'10',height:'8',addressType:'residential',packaging:'own',signature:'none'},labels:[],documents:[],packingLines:[],warnings:['ISOLATED QA historical record only. No live payment or postage exists.']});
const isolation=await createDisposableBrowserEvidence(tempRoot);
let externalRequests=0,reopens=0,storage=await createWorkDraftsStore({directory,cipher,restrictPermissions:false}),security=createSecurity({store:base.store}),api;
const blockedFetch=async()=>{externalRequests++;throw Error('External requests disabled in shipment draft fixture');};
function build(){api=createApi({store:base.store,security,staffStore,registerStore,requireStaffIdentity:true,shipmentStore:base.shipmentStore,adapters:base.adapters,shippingAdapters:base.shippingAdapters,printer:base.printer,workDraftsStore:storage,fetchImpl:blockedFetch});}build();
const fixtureFiles=['dist/shipment-draft-core.mjs','dist/shipment-draft-ui.mjs','dist/staff-policy-core.mjs','dist/shipment-draft-ui.css','dist/simple-counter.mjs','dist/simple-counter.css','dist/counter-shell.mjs','dist/counter-shell.css','dist/staff-entry.mjs','dist/app.mjs','dist/connected.mjs','dist/packages-ui.mjs','dist/customs-entry.mjs','dist/packaging-ui.mjs','dist/contents-safety-ui.mjs','dist/address-fields.mjs','dist/counter.mjs','dist/work-drafts-client.mjs','lib/work-drafts.mjs','lib/work-drafts-api.mjs','lib/work-drafts-store.mjs','lib/work-drafts-format.mjs','lib/work-draft-context.mjs','tests/shipment-draft236-browser-server.mjs','tests/shipment-draft236-browser-flow.mjs','tests/shipment-draft236-run.mjs'],sources=async()=>Object.fromEntries(await Promise.all(fixtureFiles.map(async file=>[file,createHash('sha256').update(await readFile(file)).digest('hex')]))),startupSources=await sources();
const send=(res,value)=>{res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(value));};
async function cleanup(){const target=path.resolve(tempRoot);if(path.dirname(target)!==path.resolve(os.tmpdir())||!path.basename(target).startsWith('shipsimple-shipment-draft236-'))throw Error('Refuse cleanup outside the owned temporary fixture');await confirmDisposableBrowserEvidence(isolation);await rm(target,{recursive:true,force:true});}
const stations=[
 {stationId:PRIMARY_STATION_ID,stationName:'Test front counter',sharedStore:true},
 {stationId:SECONDARY_STATION_ID,stationName:'Test packing register',sharedStore:true},
];
const servers=[];
let closing=false;
async function handle(req,res,url,context){
 if(url.pathname==='/api/shipment-draft236/enable-job-permissions'&&req.method==='POST'){
  await seed.configurePermissions(owner,{requestId:randomUUID(),expectedRevision:staffStore.read().settings.revision,enabled:true,confirmed:true,refundApprovalAboveCents:0,discountApprovalAboveCents:0});
  const receiver=await seed.savePerson(owner,{requestId:randomUUID(),name:'SYNTHETIC Receiving Employee',pin:'482691',role:'receiving',active:true});
  send(res,{receiverId:receiver.id});return true;
 }
 if(['/api/store-network/local-state','/api/store-network/connection'].includes(url.pathname)&&req.method==='GET'){send(res,{mode:'standalone',connected:true,pendingPairing:false,repairRequired:false});return true;}
 if(url.pathname==='/api/shipment-draft236/status'){let ciphertext='';try{ciphertext=await readFile(path.join(directory,'state.protected.json'),'utf8');}catch{}send(res,{isolated:true,isolation,protectedDraftsOnly:true,realStoreTouched:false,rows:storage.read().drafts,closed:storage.read().closed,reopens,protectedBytes:ciphertext.length,plaintextLeaked:/SYNTHETIC Recipient|SYNTHETIC Sender|Example Street/.test(ciphertext),knownJobId:knownJob.id,knownJobPreserved:JSON.stringify(await base.shipmentStore.get(knownJob.id))===JSON.stringify(knownJob),unchanged:originalRegister===JSON.stringify(registerStore.read()),counters:base.counters,externalRequests,startupSources,currentSources:await sources()});return true;}
 if(url.pathname==='/api/shipment-draft236/axe.js'){res.writeHead(200,{'content-type':'application/javascript','cache-control':'no-store'});res.end(await readFile('tests/qa-vendor/axe-core/axe.min.js'));return true;}
 if(url.pathname==='/api/shipment-draft236/reopen'&&req.method==='POST'){await storage.idle();await api.close();storage=await createWorkDraftsStore({directory,cipher,restrictPermissions:false});security=createSecurity({store:base.store});build();reopens++;send(res,{isolated:true,reopened:true});return true;}
 if(url.pathname==='/api/shipment-draft236/shutdown'&&req.method==='POST'){
  send(res,{isolated:true});
  if(!closing){
   closing=true;
   setTimeout(async()=>{
    await api.close();
    for(const server of servers){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
    await cleanup();process.exit(0);
   },20);
  }
  return true;
 }
 return api(req,res,url,context);
}
const nodes=[];
for(const station of stations){
 const server=await createAppServer({store:base.store,security:{getSession:(req,res)=>security.getSession(req,res,station)},fetchImpl:blockedFetch,apiHandler:handle});
 server.listen(0,'127.0.0.1');await once(server,'listening');servers.push(server);
 const port=server.address().port;
 nodes.push({id:station.stationId,name:station.stationName,port,origin:'http://127.0.0.1:'+port});
}
console.log(JSON.stringify({isolated:true,isolation,protectedDraftsOnly:true,realStoreTouched:false,actualFullApp:true,personId:people[0].id,secondId:people[1].id,pid:process.pid,nodes,port:nodes[0].port,origin:nodes[0].origin}));
