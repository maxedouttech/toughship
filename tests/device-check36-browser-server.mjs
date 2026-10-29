// Device-screen QA only: one disposable loopback server, memory records and fake devices.
import {writeFile} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {runWithStation,currentStation,PRIMARY_STATION_ID,SECONDARY_STATION_ID} from '../lib/station-context.mjs';
const base=await createShippingBrowserFixture({log:()=>{}}),register=await createRegisterStore({memory:true,business:()=>base.store.read().settings}),stations=[{id:PRIMARY_STATION_ID,name:'Front counter'},{id:SECONDARY_STATION_ID,name:'Packing counter'}];
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
await register.configure({requestId:randomUUID(),expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]))});
await register.saveCatalog({requestId:randomUUID(),expectedRevision:0,items:[{id:randomUUID(),name:'SYNTHETIC scanner barcode item',category:'products',unitPriceCents:249,barcode:'00077',trackStock:true,stockQuantity:4,reorderPoint:0,active:true}]});
const preserved=await runWithStation({stationId:PRIMARY_STATION_ID,stationName:stations[0].name},async()=>{let cart=await register.createCart({requestId:randomUUID()});return register.addService(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,name:'SYNTHETIC preserved unpaid service',amountCents:500});});
let printerEnumerations=0,deviceCalls=0,externalRequests=0,selectedStation=stations[0];const mutations=[],printerRequests=[];
const printerName=()=>currentStation().stationId===SECONDARY_STATION_ID?'ISOLATED Packing Zebra ZD421 - NO DEVICE':'ISOLATED Front Zebra ZD421 - NO DEVICE';
const printer={shippingConfig:config=>({...config,printerName:printerName()}),listPrinters:async()=>{printerEnumerations++;return [{name:printerName(),driverName:'ZDesigner ZD421-203dpi ZPL',portName:'SYNTHETIC_NO_DEVICE',dpi:203,isZebra:true,model:'ZD421',status:'SYNTHETIC ONLY'}];},printZpl:async()=>{deviceCalls++;throw Error('Device QA never prints');},createTestLabel:base.printer.createTestLabel};
const blockedFetch=async()=>{externalRequests++;throw Error('DEVICE QA BLOCKED EXTERNAL REQUEST');},api=createApi({store:base.store,security:base.security,registerStore:register,shipmentStore:base.shipmentStore,adapters:base.adapters,shippingAdapters:base.shippingAdapters,printer,fetchImpl:blockedFetch});
const originalStoreHash=hash(base.store.read()),originalRegisterHash=hash(register.read());
const send=(res,value)=>{res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
const runtime={localContext:()=>({stationId:selectedStation.id,stationName:selectedStation.name,sharedStore:false}),async handleLocal(){return false;},async forwardIfClient(){return false;},async close(){}};
const server=await createAppServer({store:base.store,security:base.security,storeNetworkRuntime:runtime,fetchImpl:blockedFetch,apiHandler:async(req,res,url,context)=>{
 const session=context.session,selected=stations.find(value=>value.id===session.stationId)||stations[0];
 if(['/api/store-network/local-state','/api/store-network/connection'].includes(url.pathname)&&req.method==='GET')return send(res,{mode:'standalone',connected:true,pendingPairing:false,repairRequired:false});
 if(url.pathname==='/api/device-qa/status')return send(res,{isolated:true,memoryOnly:true,storeHash:hash(base.store.read()),originalStoreHash,registerHash:hash(register.read()),originalRegisterHash,preservedCart:register.read().carts[preserved.id],printerEnumerations,printerRequests,deviceCalls,externalRequests,mutations,counters:base.counters});
 if(url.pathname==='/api/device-qa/use-station'&&req.method==='POST'){const next=stations.find(value=>value.id===url.searchParams.get('id'));if(!next)throw Error('Unknown fixed synthetic station');selectedStation=next;return send(res,{isolated:true,station:next});}
 if(url.pathname==='/api/device-qa/expire'&&req.method==='POST'){session.managerUntil=Date.now()-1;return send(res,{isolated:true,expired:true});}
 if(url.pathname==='/api/device-qa/shutdown'&&req.method==='POST'){send(res,{isolated:true});setTimeout(async()=>{await api.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));process.exit(0);},25);return true;}
 if(req.method!=='GET')mutations.push(url.pathname);if(url.pathname==='/api/printers')printerRequests.push({stationId:selected.id,owner:session.managerUnlocked});
 return runWithStation({stationId:selected.id,stationName:selected.name},()=>api(req,res,url,context));
}});
server.listen(0,'127.0.0.1');await once(server,'listening');const metadata={isolated:true,memoryOnly:true,pid:process.pid,port:server.address().port,origin:'http://127.0.0.1:'+server.address().port,stations};await writeFile('output/device-check36-fixture.json',JSON.stringify(metadata));console.log(JSON.stringify(metadata));
