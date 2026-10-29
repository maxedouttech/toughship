// Disposable two-station returns QA. No real store, accounts, carrier calls or devices.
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

const digest=value=>createHash('sha256').update(Buffer.isBuffer(value)||typeof value==='string'?value:JSON.stringify(value)).digest('hex');
const tracked=['dist/returns-ui.mjs','dist/returns-ui.css','dist/return-labels-core.mjs','dist/counter.mjs','lib/return-labels.mjs','lib/operations.mjs','lib/operations-api.mjs','lib/api.mjs','lib/staff-permissions.mjs'];
const hashes=async()=>Object.fromEntries(await Promise.all(tracked.map(async file=>{try{return [file,digest(await readFile(file))];}catch{return [file,null];}})));
const sourceHashes=await hashes(),settings={configured:true,businessName:'SYNTHETIC RETURNS STORE',markupPercent:'20',flatFee:'0.00',pickupMethod:'dropoff',origin:{streetLines:['123 Synthetic Street'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',timeZone:'America/Los_Angeles',contact:{name:'Synthetic Returns Owner',phone:'2095550100'}}},store=createMemoryStore({settings,managerPinHash:await hashPin('824691')}),register=await createRegisterStore({memory:true,business:()=>store.read().settings}),shipments=createMemoryShipmentStore(),security=createSecurity({store});
await register.configure({requestId:randomUUID(),expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]))});
let cart=await register.createCart({requestId:randomUUID()});cart=await register.addService(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,name:'Subscription',amountCents:500});
const savedCartId=cart.id,baseline={register:digest(register.read()),cart:digest(register.read().carts[savedCartId])},counters={external:0,printers:0,prints:0,returnAttempts:0,networkWrites:0,backupWrites:0},requests=[],results=[],servers=[],stations=new Map();let loseNext=false,holdNext=false,heldReply=null;
const originalSession=security.getSession.bind(security);security.getSession=(req,res)=>{const station=stations.get(req.socket.localPort)||{stationId:PRIMARY_STATION_ID,stationName:'Synthetic front counter',sharedStore:true};return originalSession(req,res,station);};
const originalRead=security.readJson.bind(security);security.readJson=async(req,...rest)=>{const value=await originalRead(req,...rest);if(req.url?.split('?')[0]==='/api/operations/returns'){counters.returnAttempts++;requests.push(structuredClone(value));}return value;};
const deniedFetch=async()=>{counters.external++;throw Error('External services disabled in returns QA');},printer={listPrinters:async()=>{counters.printers++;return [];},printZpl:async()=>{counters.prints++;throw Error('No physical printer in returns QA');}},api=createApi({store,security,registerStore:register,shipmentStore:shipments,fetchImpl:deniedFetch,printer});
const handler=async(req,res,url,context)=>{
 const send=value=>{res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
 if(req.method==='GET'&&['/api/store-network/connection','/api/store-network/local-state'].includes(url.pathname))return send({mode:'standalone',connected:true,shared:false,joinAllowed:false,pendingPairing:false,repairRequired:false,memoryOnly:true,csrfToken:context.session.csrfToken});
 if(url.pathname==='/api/qa-returns/status')return send({memoryOnly:true,realStoreTouched:false,pid:process.pid,...counters,requests,results,heldReply:!!heldReply,sourceHashes,currentSourceHashes:await hashes(),baseline,savedCartId,cartHash:digest(register.read().carts[savedCartId]),registerHash:digest(register.read()),sales:Object.keys(register.read().sales).length,refunds:Object.keys(register.read().refunds).length,tills:Object.keys(register.read().tillShifts).length,shipmentCount:(await shipments.listAll()).length});
 if(url.pathname==='/api/qa-returns/lose-next-reply'&&req.method==='POST'){loseNext=true;return send({memoryOnly:true,armed:true});}
 if(url.pathname==='/api/qa-returns/hold-next-reply'&&req.method==='POST'){holdNext=true;return send({memoryOnly:true,armed:true});}
 if(url.pathname==='/api/qa-returns/release-reply'&&req.method==='POST'){const release=heldReply;heldReply=null;release?.();return send({memoryOnly:true,released:!!release});}
 if(url.pathname==='/api/qa-returns/recovery'&&req.method==='POST'){await store.update(data=>{data.restoreReviewRequired=url.searchParams.get('enabled')==='1';});return send({memoryOnly:true,blocked:store.read().restoreReviewRequired});}
 if(url.pathname==='/api/qa-returns/shutdown'&&req.method==='POST'){setTimeout(()=>stop().then(()=>process.exit(0)),50);return send({memoryOnly:true});}
 if(!['GET','HEAD'].includes(req.method)){if(url.pathname.startsWith('/api/store-network/'))counters.networkWrites++;if(url.pathname.startsWith('/api/backups/'))counters.backupWrites++;}
 if(url.pathname==='/api/operations/returns'&&req.method==='POST'){const originalEnd=res.end.bind(res),originalHead=res.writeHead.bind(res);let intendedStatus;res.writeHead=(status,...rest)=>{intendedStatus=status;return originalHead(loseNext&&status>=200&&status<300?500:status,...rest);};res.end=(body,...rest)=>{let data;try{data=JSON.parse(String(body));}catch{}if(data)results.push({status:intendedStatus||res.statusCode,transportStatus:res.statusCode,body:data});if(loseNext&&intendedStatus>=200&&intendedStatus<300&&data?.record){loseNext=false;return originalEnd(JSON.stringify({error:'Synthetic receive reply interrupted after saved work',code:'QA_REPLY_INTERRUPTED'}),...rest);}if(holdNext&&intendedStatus>=200&&intendedStatus<300&&data?.record){holdNext=false;heldReply=()=>originalEnd(body,...rest);return res;}return originalEnd(body,...rest);};}
 return api(req,res,url,context);
};
for(const[kind,stationId,name]of [['front',PRIMARY_STATION_ID,'Synthetic front counter'],['packing',SECONDARY_STATION_ID,'Synthetic packing desk']]){const server=await createAppServer({store,security,apiHandler:handler,fetchImpl:deniedFetch});server.listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;if([4173,4174].includes(port))throw Error('Real counter ports forbidden in QA');stations.set(port,{stationId,stationName:name,sharedStore:true});servers.push({server,kind,stationId,stationName:name,port,origin:'http://127.0.0.1:'+port});}
let stopping;async function stop(){return stopping??=(async()=>{for(const{server}of servers){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}await api.close();})();}
await mkdir('output/playwright',{recursive:true});const metadata={memoryOnly:true,realStoreTouched:false,pid:process.pid,savedCartId,nodes:servers.map(({server,...value})=>value),sourceHashes};await writeFile('output/returns-browser-fixture.json',JSON.stringify(metadata,null,2));console.log(JSON.stringify(metadata));
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>stop().then(()=>process.exit(0)));
