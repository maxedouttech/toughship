// Three fixed, trusted fixture identities share one in-memory canonical register.
// This UI fixture does not model pairing/TLS acceptance and never uses live store files.
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createSecurity,hashPin} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {PRIMARY_STATION_ID,SECONDARY_STATION_ID} from '../lib/station-context.mjs';

const nodes=[],stations=[{id:PRIMARY_STATION_ID,name:'Front counter'},{id:SECONDARY_STATION_ID,name:'Packing desk'},{id:'00000000-0000-4000-8000-000000000003',name:'Side counter'}],store=createMemoryStore({managerPinHash:await hashPin('824691'),settings:{configured:true,businessName:'SYNTHETIC growing-register UI fixture',markupPercent:'20',flatFee:'0.00',pickupMethod:'dropoff',origin:{streetLines:['123 Synthetic Street'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',timeZone:'America/Los_Angeles',contact:{name:'Synthetic owner',phone:'2095550100'}}}}),shipmentStore=createMemoryShipmentStore(),register=await createRegisterStore({memory:true,business:()=>store.read().settings}),itemId=randomUUID();let external=0,deviceCalls=0;
await register.configure({requestId:randomUUID(),expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]))});
await register.saveCatalog({requestId:randomUUID(),expectedRevision:0,items:[{id:itemId,name:'SYNTHETIC last packing tape',category:'products',unitPriceCents:1000,barcode:'LAST-TAPE',trackStock:true,stockQuantity:1,reorderPoint:0,active:true}]});
const sessionFor=station=>({stationId:station.id,stationName:station.name,sharedStore:true,managerUnlocked:true,counterPermissionCheck:async()=>({kind:'owner',authenticated:true,name:'Synthetic owner'})});
const seeded={};for(const [index,amount]of [[1,300],[2,700]]){const session=sessionFor(stations[index]);let cart=await register.createCart({requestId:randomUUID()},session);cart=await register.addService(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,name:'SYNTHETIC saved '+stations[index].name,amountCents:amount},session);seeded[stations[index].id]=cart;}
const deniedFetch=async()=>{external++;throw Error('External network forbidden in register UI fixture');},printer={listPrinters:async()=>[],createTestLabel:()=>'',printZpl:async()=>{deviceCalls++;throw Error('Physical printing forbidden');}};
async function stop(){for(const node of nodes){node.server.closeAllConnections();await new Promise(resolve=>node.server.close(resolve));await node.api.close();}}
for(const station of stations){
 const security=createSecurity({store}),original=security.getSession.bind(security);security.getSession=(req,res)=>original(req,res,{stationId:station.id,stationName:station.name,sharedStore:true});
 const api=createApi({store,security,registerStore:register,shipmentStore,fetchImpl:deniedFetch,printer}),handler=async(req,res,url,context)=>{
  if(url.pathname==='/api/store-network/connection'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({mode:'standalone',connected:true,shared:false}));return true;}if(url.pathname.startsWith('/api/qa-growing/')){if(url.pathname.endsWith('/shutdown')&&req.method==='POST')setTimeout(()=>stop().then(()=>process.exit(0)),30);res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({memoryOnly:true,external,deviceCalls,register:register.read(),seeded,itemId,stations}));return true;}
  return api(req,res,url,context);
 };Object.assign(handler,{emptyStoreGuard:api.emptyStoreGuard,close:api.close});const server=await createAppServer({store,security,apiHandler:handler,fetchImpl:deniedFetch});server.listen(0,'127.0.0.1');await once(server,'listening');nodes.push({station,api,server,origin:'http://127.0.0.1:'+server.address().port});
}
const metadata={memoryOnly:true,realStoreTouched:false,tlsAcceptance:false,pid:process.pid,nodes:nodes.map(({station,origin})=>({...station,origin})),seeded:Object.fromEntries(Object.entries(seeded).map(([id,cart])=>[id,{id:cart.id,totalCents:cart.totalCents}])),itemId};await writeFile('output/ui-walk-daily-growing-fixture.json',JSON.stringify(metadata,null,2));console.log(JSON.stringify(metadata));
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>stop().then(()=>process.exit(0)));
