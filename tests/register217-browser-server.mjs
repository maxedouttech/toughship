// Independent register journey: shared canonical memory records and real strict PIN APIs.
// Trusted station identities are injected. Pairing, TLS and physical devices are excluded.
import {once} from 'node:events';
import {randomUUID,createHash} from 'node:crypto';
import {writeFile,mkdir,readdir,readFile} from 'node:fs/promises';
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createSecurity,hashPin} from '../lib/security.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {createCounterData} from '../lib/counter-data.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {PRIMARY_STATION_ID,SECONDARY_STATION_ID} from '../lib/station-context.mjs';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
let offset=0;const now=()=>Date.now()+offset;
const nodes=[],stations=[{id:PRIMARY_STATION_ID,name:'Front counter'},{id:SECONDARY_STATION_ID,name:'Packing desk'},{id:'00000000-0000-4000-8000-000000000003',name:'Side counter'}];
const store=createMemoryStore({managerPinHash:await hashPin('824691'),settings:{configured:true,businessName:'SYNTHETIC register217 QA',markupPercent:'20',flatFee:'0.00',pickupMethod:'dropoff',origin:{streetLines:['123 Synthetic Street'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',timeZone:'America/Los_Angeles',contact:{name:'Synthetic owner',phone:'2095550100'}}}});
await createCounterData({store}).setPreferences({onlineAddressSuggestions:false});
const sourceId=randomUUID(),mixedSourceId=randomUUID(),mixedInvoiceId=randomUUID(),callbackSourceId=randomUUID(),controlledSources=new Map([[sourceId,{sourceType:'mail-services',name:'SYNTHETIC linked mailbox charge',amountCents:250}],[mixedSourceId,{sourceType:'mail-services',name:'SYNTHETIC mixed mailbox charge',amountCents:125}],[mixedInvoiceId,{sourceType:'customer-accounts',name:'SYNTHETIC mixed invoice charge',amountCents:175,sourceTax:{version:1,subtotalCents:175,taxCents:0,totalCents:175,taxSnapshotId:mixedInvoiceId}}],[callbackSourceId,{sourceType:'mail-services',name:'SYNTHETIC callback guard charge',amountCents:300}]]),resolveSource=async({sourceType,sourceId:id})=>{const record=controlledSources.get(id);if(!record||record.sourceType!==sourceType)throw Error('Unknown controlled linked charge');return {...record,sourceType,sourceId:id,id,taxCategory:'services',revision:1};};
const shipmentStore=createMemoryShipmentStore(),register=await createRegisterStore({memory:true,now,business:()=>store.read().settings,resolveSource}),staffStore=await createStaffStore({memory:true}),staff=createStaffService(staffStore,{now,identityRequired:true}),owner={managerUnlocked:true};
for(const person of [{name:'Sample Alex',pin:'246810'},{name:'Sample Blair',pin:'135790'},{name:'Sample Casey',pin:'369852'}])await staff.savePerson(owner,{requestId:randomUUID(),...person,role:'supervisor',active:true});
await staff.configure(owner,{requestId:randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:30});
const itemId=randomUUID(),packingId=randomUUID();
await register.configure({requestId:randomUUID(),expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]))});
await register.saveCatalog({requestId:randomUUID(),expectedRevision:0,items:[{id:itemId,name:'SYNTHETIC tracked tape',category:'products',unitPriceCents:1000,barcode:'QA217-TAPE',trackStock:true,stockQuantity:2,reorderPoint:0,active:true},{id:packingId,name:'SYNTHETIC packing help',category:'packing',unitPriceCents:200,barcode:'QA217-PACK',active:true}]});
const sessionFor=station=>({stationId:station.id,stationName:station.name,sharedStore:true,managerUnlocked:true,counterPermissionCheck:async()=>({kind:'owner',authenticated:true,name:'Synthetic owner'})});
const seeded={};for(const [index,amount]of [[1,300],[2,700]]){const session=sessionFor(stations[index]);let cart=await register.createCart({requestId:randomUUID()},session);cart=await register.addService(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,name:'SYNTHETIC preserved '+stations[index].name,amountCents:amount},session);seeded[stations[index].id]={id:cart.id,hash:hash(register.read().carts[cart.id]),totalCents:cart.totalCents};}
let faultCart=await register.createCart({requestId:randomUUID()},sessionFor(stations[0]));faultCart=await register.addService(faultCart.id,{requestId:randomUUID(),expectedRevision:faultCart.revision,name:'SYNTHETIC competing move',amountCents:400},sessionFor(stations[0]));
let mixedCart=await register.createCart({requestId:randomUUID()},sessionFor(stations[0]));for(const [sourceType,id]of [['mail-services',mixedSourceId],['customer-accounts',mixedInvoiceId]])mixedCart=await register.addSource(mixedCart.id,{requestId:randomUUID(),expectedRevision:mixedCart.revision,sourceType,sourceId:id},sessionFor(stations[0]));
async function sources(){const list=[];async function walk(dir){for(const entry of await readdir(dir,{withFileTypes:true})){const name=dir+'/'+entry.name;if(entry.isDirectory())await walk(name);else if(/\.(mjs|js|css|html|json|ps1)$/.test(name))list.push(name);}}for(const dir of ['dist','lib','windows'])await walk(dir);list.push('server.mjs','package.json');return Object.fromEntries(await Promise.all(list.sort().map(async name=>[name,createHash('sha256').update(await readFile(name)).digest('hex')])));}
const startupSources=await sources(),original={business:hash(store.read()),seeded};
let external=0,deviceCalls=0,smtpCalls=0,nativeWrites=0,stopping=false;
const mutations=[],deniedFetch=async()=>{external++;throw Error('External network forbidden in register217 QA');},printer={listPrinters:async()=>[],createTestLabel:()=>'',printZpl:async()=>{deviceCalls++;throw Error('Physical printing forbidden in register217 QA');}};
const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
async function stop(){if(stopping)return;stopping=true;for(const node of nodes){node.server.closeAllConnections();await new Promise(resolve=>node.server.close(resolve));await node.api.close();}}
for(const station of stations){
 const security=createSecurity({store,now}),originalSession=security.getSession.bind(security);security.getSession=(req,res)=>originalSession(req,res,{stationId:station.id,stationName:station.name,sharedStore:true});
 const storeNetwork = process.argv.includes('--receipt-handoff') ? {
   publicStation: () => ({id: station.id, name: station.name, shared: true, main: station.id === PRIMARY_STATION_ID}),
   changes: () => ({epoch: 'qa', revision: 0, domains: []}),
   handleBusiness: () => false
 } : undefined;
 const api=createApi({store,security,storeNetwork,now,requireStaffIdentity:true,registerStore:register,staffStore,shipmentStore,fetchImpl:deniedFetch,printer,notificationTransport:{mode:'test',verify:async()=>{smtpCalls++;throw Error('SMTP forbidden');},send:async()=>{smtpCalls++;throw Error('SMTP forbidden');}}});
 const handler=async(req,res,url,session)=>{
  if(url.pathname==='/api/qa-register217/status')return send(res,200,{memoryOnly:true,realStoreTouched:false,external,deviceCalls,smtpCalls,nativeWrites,mutations,original,register:register.read(),businessHash:hash(store.read()),seededHashes:Object.fromEntries(Object.entries(seeded).map(([id,c])=>[id,hash(register.read().carts[c.id])])),staff:staffStore.snapshot().people.map(({id,name})=>({id,name})),shifts:staffStore.snapshot().shifts,startupSources,currentSources:await sources(),tick:now()});
  if(url.pathname==='/api/qa-register217/advance'&&req.method==='POST'){const seconds=Number(url.searchParams.get('seconds'));if(!Number.isSafeInteger(seconds)||seconds<1||seconds>7200)throw Error('Invalid QA time advance');offset+=seconds*1000;return send(res,200,{tick:now()});}
  if(url.pathname==='/api/qa-register217/shutdown'&&req.method==='POST'){send(res,200,{closed:true});setTimeout(()=>stop().then(()=>process.exit(0)),30);return true;}
  if(['/api/store-network/local-state','/api/store-network/connection'].includes(url.pathname)&&req.method==='GET')return send(res,200,{mode:'standalone',connected:true,joinAllowed:false,pendingPairing:false,repairRequired:false,csrfToken:'synthetic-register217-local-state'});
  if(url.pathname.startsWith('/api/store-network/')&&req.method!=='GET'){nativeWrites++;return send(res,409,{error:'This memory-only test cannot change Windows networking.',code:'QA_NATIVE_BLOCKED'});}
  if(req.method!=='GET')mutations.push({station:station.id,path:url.pathname});
  return api(req,res,url,session);
 };Object.assign(handler,{emptyStoreGuard:api.emptyStoreGuard,close:api.close});const server=await createAppServer({store,security,apiHandler:handler,fetchImpl:deniedFetch});server.listen(0,'127.0.0.1');await once(server,'listening');if([4173,4174].includes(server.address().port))throw Error('Protected store port forbidden');nodes.push({station,api,server,origin:'http://127.0.0.1:'+server.address().port});
}
const metadata={memoryOnly:true,realStoreTouched:false,fixedTrustedStationIdentities:true,pairingTlsAcceptance:false,pid:process.pid,nodes:nodes.map(({station,origin})=>({...station,origin})),seeded,itemId,packingId,sourceId,callbackSourceId,faultCart:{id:faultCart.id,revision:faultCart.revision,totalCents:faultCart.totalCents},mixedCart:{id:mixedCart.id,totalCents:mixedCart.totalCents}};
await mkdir('output/playwright',{recursive:true});await writeFile('output/playwright/register217-fixture.json',JSON.stringify(metadata,null,2));console.log(JSON.stringify(metadata));
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>stop().then(()=>process.exit(0)));
