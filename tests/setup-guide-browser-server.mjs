// Actual app setup-guide QA. Every business record lives in a disposable memory store.
import {once} from 'node:events';
import {createHash,randomUUID} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createSecurity,hashPin} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {PRIMARY_STATION_ID,SECONDARY_STATION_ID} from '../lib/station-context.mjs';

const syntheticPrinterDiscovery=Object.freeze({format:'shipsimple-synthetic-printer-discovery-v1',synthetic:true,readOnly:true,nativePrinterAccess:false,returnedPrinterCount:0});
const digest=value=>createHash('sha256').update(Buffer.isBuffer(value)||typeof value==='string'?value:JSON.stringify(value)).digest('hex'),nodes=[];
const business={configured:true,businessName:'SYNTHETIC SETUP STORE',markupPercent:'20',flatFee:'0.00',pickupMethod:'dropoff',origin:{streetLines:['123 Synthetic Street'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',timeZone:'America/Los_Angeles',contact:{name:'Synthetic Owner',phone:'2095550100',email:'owner@example.test'}}};
const trackedSources=['dist/setup-guide-ui.mjs','dist/setup-guide-ui.css','dist/setup-guide-content.mjs','dist/counter.mjs','dist/counter-guide.mjs','dist/connected.mjs','dist/customer-accounts-ui.mjs','lib/setup-guide.mjs','lib/setup-guide-api.mjs',...['welcome','store','prices','shipping','printer','extras','backups','registers'].map(name=>'dist/setup-art/'+name+'.svg')];
const hashes=async()=>Object.fromEntries(await Promise.all(trackedSources.map(async file=>{try{return [file,digest(await readFile(file))];}catch{return [file,null];}})));
const sourceHashes=await hashes();
for(const kind of ['fresh','legacy','client','blocked','join','lost','partial']){
 const initial=kind==='legacy'?{settings:structuredClone(business),managerPinHash:await hashPin('824691')}:kind==='partial'?{managerPinHash:await hashPin('824691')}:kind==='blocked'?{restoreReviewRequired:true}:{},store=createMemoryStore(initial),register=await createRegisterStore({memory:true,business:()=>store.read().settings}),shipments=createMemoryShipmentStore();
 let savedCartId=null;
 if(kind==='legacy'){
  await register.configure({requestId:randomUUID(),expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]))});
  let cart=await register.createCart({requestId:randomUUID()});cart=await register.addService(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,name:'Subscription',amountCents:500});savedCartId=cart.id;
 }
 const baseline={store:digest(store.read()),register:digest(register.read()),cart:savedCartId?digest(register.read().carts[savedCartId]):null},counters={external:0,printers:0,prints:0,networkWrites:0,backupWrites:0,setupWrites:0,progressWrites:0,businessWrites:0},mutations=[],printerReadbacks=[];
 const deniedFetch=async()=>{counters.external++;throw Error('External services are disabled in setup-guide QA');},printer={listPrinters:async()=>{counters.printers++;printerReadbacks.push({sequence:counters.printers,operation:'listPrinters',synthetic:true,readOnly:true,nativePrinterAccess:false,returnedPrinterCount:0});return [];},printZpl:async()=>{counters.prints++;throw Error('No physical printing in setup-guide QA');}},security=createSecurity({store});
 if(kind==='client'){const original=security.getSession.bind(security);security.getSession=(req,res)=>original(req,res,{stationId:SECONDARY_STATION_ID,stationName:'Synthetic connected register',sharedStore:true});}
 const api=createApi({store,security,registerStore:register,shipmentStore:shipments,fetchImpl:deniedFetch,printer,requireStaffIdentity:kind==='fresh'}),handler=async(req,res,url,context)=>{
  const send=value=>{res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
  if(req.method==='GET'&&['/api/store-network/connection','/api/store-network/local-state'].includes(url.pathname))return send({mode:kind==='client'?'client':'standalone',connected:true,joinAllowed:['fresh','join','lost'].includes(kind),pendingPairing:false,repairRequired:false,memoryOnly:true,csrfToken:context.session.csrfToken});
  if(url.pathname==='/api/qa-setup-guide/status')return send({memoryOnly:true,realStoreTouched:false,kind,pid:process.pid,...counters,syntheticPrinterDiscovery,printerReadbacks,mutations,sourceHashes,currentSourceHashes:await hashes(),baseline,storeHash:digest(store.read()),registerHash:digest(register.read()),cartHash:savedCartId?digest(register.read().carts[savedCartId]):null,savedCartId,cart:savedCartId?register.read().carts[savedCartId]:null,progress:store.read().setupGuide||null,configured:store.read().settings.configured,hasPin:!!store.read().managerPinHash,sales:Object.keys(register.read().sales).length,refunds:Object.keys(register.read().refunds).length,tills:Object.keys(register.read().tillShifts).length});
  if(url.pathname==='/api/qa-setup-guide/expire'&&req.method==='POST'){context.session.managerUntil=Date.now()-1;return send({memoryOnly:true,expired:true});}
  if(url.pathname==='/api/qa-setup-guide/shutdown'&&req.method==='POST'){setTimeout(()=>stop().then(()=>process.exit(0)),50);return send({memoryOnly:true});}
  if(!['GET','HEAD'].includes(req.method)&&!['/api/unlock','/api/lock'].includes(url.pathname)){
   mutations.push(url.pathname);if(url.pathname==='/api/setup-guide/progress')counters.progressWrites++;else if(url.pathname==='/api/setup')counters.setupWrites++;else if(url.pathname.startsWith('/api/store-network/'))counters.networkWrites++;else if(url.pathname.startsWith('/api/backups/'))counters.backupWrites++;else counters.businessWrites++;
  }
  return api(req,res,url,context);
 };Object.assign(handler,{emptyStoreGuard:api.emptyStoreGuard,close:api.close});
 const server=await createAppServer({store,security,apiHandler:handler,fetchImpl:deniedFetch});server.listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;if([4173,4174].includes(port))throw Error('Store ports forbidden in QA');nodes.push({kind,server,api,syntheticPrinterDiscovery,origin:'http://127.0.0.1:'+port,port,savedCartId,stationId:kind==='client'?SECONDARY_STATION_ID:PRIMARY_STATION_ID});
}
async function stop(){for(const node of nodes){node.server.closeAllConnections();await new Promise(resolve=>node.server.close(resolve));await node.api.close();}}
await mkdir('output/playwright',{recursive:true});const metadata={memoryOnly:true,realStoreTouched:false,syntheticPrinterDiscovery,pid:process.pid,nodes:nodes.map(({server,api,...value})=>value),sourceHashes};await writeFile('output/setup-guide-fixture.json',JSON.stringify(metadata,null,2));console.log(JSON.stringify(metadata));
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>stop().then(()=>process.exit(0)));

