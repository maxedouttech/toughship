// Device-screen QA only: one disposable loopback server, memory records and fake devices.
import {writeFile} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createApi} from '../lib/api.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {readFile} from 'node:fs/promises';
import {createAppServer} from '../server.mjs';
import {runWithStation,currentStation,PRIMARY_STATION_ID,SECONDARY_STATION_ID} from '../lib/station-context.mjs';
const base=await createShippingBrowserFixture({log:()=>{}}),register=await createRegisterStore({memory:true,business:()=>base.store.read().settings}),stations=[{id:PRIMARY_STATION_ID,name:'Front counter'},{id:SECONDARY_STATION_ID,name:'Packing counter'}];
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
await register.configure({requestId:randomUUID(),expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]))});
await register.saveCatalog({requestId:randomUUID(),expectedRevision:0,items:[{id:randomUUID(),name:'SYNTHETIC scanner barcode item',category:'products',unitPriceCents:249,barcode:'00077',trackStock:true,stockQuantity:4,reorderPoint:0,active:true}]});
const preserved=await runWithStation({stationId:PRIMARY_STATION_ID,stationName:stations[0].name},async()=>{let cart=await register.createCart({requestId:randomUUID()});return register.addService(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,name:'SYNTHETIC preserved unpaid service',amountCents:500});});
const staffStore=await createStaffStore({memory:true}),staff=createStaffService(staffStore,{identityRequired:true}),people=[];for(const[name,pin,role]of [['Equipment Clerk','246810','counter'],['Equipment Supervisor','135790','supervisor']]){const person=await staff.savePerson({managerUnlocked:true},{requestId:randomUUID(),name,pin,role,active:true});people.push({id:person.id,name,pin,role});}await staff.configure({managerUnlocked:true},{requestId:randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:30});
const sourceFiles=['dist/device-check-ui.mjs','dist/device-check-ui.css','dist/staff-entry.mjs','dist/staff-policy-core.mjs','dist/counter.mjs','dist/settings-navigation.mjs','dist/register-ui.mjs','dist/register-ui.css','dist/connected.mjs','dist/counter-shell.mjs','dist/counter-shell.css','lib/staff-permissions.mjs','lib/shipping.mjs','lib/api.mjs','package.json','server.mjs'],hashes=async()=>Object.fromEntries(await Promise.all(sourceFiles.map(async p=>[p,createHash('sha256').update(await readFile(p)).digest('hex')]))),startupSources=await hashes();
let printerEnumerations=0,deviceCalls=0,externalRequests=0,selectedStation=stations[0];const mutations=[],printerRequests=[],samples=[];
const printerName=()=>currentStation().stationId===SECONDARY_STATION_ID?'ISOLATED Packing Zebra ZD421 - NO DEVICE':'ISOLATED Front Zebra ZD421 - NO DEVICE';
const printer={shippingConfig:config=>({...config,printerName:printerName()}),listPrinters:async()=>{printerEnumerations++;return [{name:printerName(),driverName:'ZDesigner ZD421-203dpi ZPL',portName:'SYNTHETIC_NO_DEVICE',dpi:203,isZebra:true,model:'ZD421',status:'SYNTHETIC ONLY'}];},async printZpl(request,options){
 if(request.documentName!=='ShipSimple equipment sample - TEST ONLY'){deviceCalls++;throw Error('Device QA never prints');}
 options.assertCurrent();
 samples.push({printerName:request.printerName,dpi:options.expectedDpi,stationId:currentStation().stationId});
 return {status:'queued',windowsJobId:9010};
},createTestLabel:base.printer.createTestLabel};
const blockedFetch=async()=>{externalRequests++;throw Error('DEVICE QA BLOCKED EXTERNAL REQUEST');},api=createApi({requireStaffIdentity:true,staffStore,store:base.store,security:base.security,registerStore:register,shipmentStore:base.shipmentStore,adapters:base.adapters,shippingAdapters:base.shippingAdapters,printer,fetchImpl:blockedFetch});
const originalStoreHash=hash(base.store.read()),originalRegisterHash=hash(register.read());
const send=(res,value)=>{res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
const runtime={localContext:()=>({stationId:selectedStation.id,stationName:selectedStation.name,sharedStore:false}),async handleLocal(){return false;},async forwardIfClient(){return false;},async close(){}};
const server=await createAppServer({store:base.store,security:base.security,storeNetworkRuntime:runtime,fetchImpl:blockedFetch,apiHandler:async(req,res,url,context)=>{
 const session=context.session,selected=stations.find(value=>value.id===session.stationId)||stations[0];
 if(['/api/store-network/local-state','/api/store-network/connection'].includes(url.pathname)&&req.method==='GET')return send(res,{mode:'standalone',connected:true,pendingPairing:false,repairRequired:false});
 if(url.pathname==='/api/device-qa/status')return send(res,{isolated:true,memoryOnly:true,storeHash:hash(base.store.read()),originalStoreHash,registerHash:hash(register.read()),originalRegisterHash,preservedCart:register.read().carts[preserved.id],printerEnumerations,printerRequests,samples,deviceCalls,externalRequests,mutations,counters:base.counters,startupSources,currentSources:await hashes(),staff:staffStore.snapshot()});
 if(url.pathname==='/api/device-qa/use-station'&&req.method==='POST'){const next=stations.find(value=>value.id===url.searchParams.get('id'));if(!next)throw Error('Unknown fixed synthetic station');selectedStation=next;return send(res,{isolated:true,station:next});}
 if(url.pathname==='/api/device-qa/expire'&&req.method==='POST'){session.managerUntil=Date.now()-1;return send(res,{isolated:true,expired:true});}
 if(url.pathname==='/api/device-qa/shutdown'&&req.method==='POST'){send(res,{isolated:true});setTimeout(async()=>{await api.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));process.exit(0);},25);return true;}
 if(req.method!=='GET')mutations.push(url.pathname);if(url.pathname==='/api/printers')printerRequests.push({stationId:selected.id,owner:session.managerUnlocked});
 return runWithStation({stationId:selected.id,stationName:selected.name},()=>api(req,res,url,context));
}});
server.listen(0,'127.0.0.1');await once(server,'listening');const metadata={isolated:true,memoryOnly:true,pid:process.pid,port:server.address().port,origin:'http://127.0.0.1:'+server.address().port,stations,people,ownerPin:'824691',requireStaffIdentity:true};if([4173,4174].includes(metadata.port))throw Error('Protected port forbidden');await writeFile('output/device220-equipment-fixture.json',JSON.stringify(metadata));console.log(JSON.stringify(metadata));
