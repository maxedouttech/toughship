// Real local API and UI; disposable memory records, two canonical stations, no accounts/devices.
import {once} from 'node:events';
import {randomUUID,createHash} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createMemoryStore} from '../lib/store.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createReturnChargesStore} from '../lib/return-charges-store.mjs';
import {createSecurity,hashPin} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {runWithStation,PRIMARY_STATION_ID,SECONDARY_STATION_ID} from '../lib/station-context.mjs';

const digest=v=>createHash('sha256').update(typeof v==='string'||Buffer.isBuffer(v)?v:JSON.stringify(v)).digest('hex');
const files=['dist/counter.mjs','dist/counter-guide.mjs','dist/connected.mjs','dist/customer-accounts-ui.mjs','dist/counter-shell.mjs','dist/counter-shell.css','dist/counter-icons.mjs','dist/counter-icons.css','dist/returns-ui.mjs','dist/returns-ui.css','dist/return-charges-ui.mjs','dist/return-charges-ui.css','dist/register-ui.mjs','dist/register-ui.css','dist/money-fields.mjs','dist/money-fields.css','dist/index.html','dist/simple-counter.mjs','dist/operations.mjs','dist/operations.css','lib/api.mjs','lib/return-charges.mjs','lib/return-charges-api.mjs','lib/return-charges-store.mjs','lib/register.mjs','lib/staff.mjs'];
const hashes=async()=>Object.fromEntries(await Promise.all(files.map(async p=>[p,digest(await readFile(p))]))),sourceHashes=await hashes();
let offset=0;const now=()=>Date.now()+offset;
const settings={configured:true,businessName:'SAMPLE REDESIGN STORE',markupPercent:'20',flatFee:'0.00',pickupMethod:'dropoff',origin:{streetLines:['123 Synthetic Street'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',timeZone:'America/Los_Angeles',contact:{name:'Synthetic Store Owner',phone:'2095550100'}}};
const store=createMemoryStore({settings,managerPinHash:await hashPin('824691')}),security=createSecurity({store,now}),register=await createRegisterStore({memory:true,now,business:()=>store.read().settings}),shipments=createMemoryShipmentStore(),fees=await createReturnChargesStore({memory:true}),front={stationId:PRIMARY_STATION_ID,stationName:'Sample front register',sharedStore:true},packing={stationId:SECONDARY_STATION_ID,stationName:'Sample packing register',sharedStore:true};
const own=patch=>({requestId:randomUUID(),...patch}),items={box:{id:randomUUID(),name:'SAMPLE medium box',barcode:'SAMPLE-BOX',category:'products',unitPriceCents:300,active:true,trackStock:true,stockQuantity:10,reorderPoint:2},tape:{id:randomUUID(),name:'SAMPLE retail tape',barcode:'SAMPLE-TAPE',category:'products',unitPriceCents:250,active:true,trackStock:true,stockQuantity:20,reorderPoint:2},stamp:{id:randomUUID(),name:'SAMPLE postage stamp',barcode:'SAMPLE-STAMP',category:'products',unitPriceCents:100,active:true,trackStock:true,stockQuantity:50,reorderPoint:5}};
await register.configure(own({expectedRevision:0,taxRules:{products:{percent:'8.75'},packing:{percent:'8.75'},postage:{exempt:true},services:{exempt:true}}}));await register.saveCatalog(own({expectedRevision:0,items:Object.values(items)}));
const oldCart=await runWithStation(front,async()=>{let c=await register.createCart(own());return register.addService(c.id,own({expectedRevision:c.revision,name:'Subscription',amountCents:500}));});
const baseline={cart:digest(register.read().carts[oldCart.id]),carts:Object.keys(register.read().carts).length,stock:Object.fromEntries(register.catalog().items.map(i=>[i.id,i.stockQuantity]))},counters={external:0,printers:0,prints:0,networkWrites:0,backupWrites:0},calls=[],nodes=[],stations=new Map();let lostFee=false,holdFee=false,heldFee=null,ready=false;
const originalSession=security.getSession.bind(security);security.getSession=(req,res)=>originalSession(req,res,stations.get(req.socket.localPort)||front);
const denied=async()=>{counters.external++;throw Error('External accounts disabled in counter redesign QA');};
const api=createApi({store,security,now,requireStaffIdentity:true,registerStore:register,shipmentStore:shipments,returnChargesStore:fees,fetchImpl:denied,printer:{listPrinters:async()=>{counters.printers++;return [];},printZpl:async()=>{counters.prints++;throw Error('No physical printer in counter redesign QA');}}});
const snapshots=()=>{const r=register.read();return {register:r,carts:Object.values(r.carts),sales:Object.values(r.sales),refunds:Object.values(r.refunds),tills:Object.values(r.tillShifts),catalog:register.catalog(),fees:fees.read(),cartHash:digest(r.carts[oldCart.id])};};
const handler=async(req,res,url,context)=>{
 const send=(value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
 if(req.method==='GET'&&['/api/store-network/connection','/api/store-network/local-state'].includes(url.pathname))return send({mode:'standalone',connected:true,shared:false,joinAllowed:false,memoryOnly:true,csrfToken:context.session.csrfToken});
 if(url.pathname==='/api/qa-redesign/status')return send({memoryOnly:true,realStoreTouched:false,staffIdentityRequired:true,ready,pid:process.pid,now:now(),...counters,calls,baseline,savedCartId:oldCart.id,...snapshots(),sourceHashes,currentSourceHashes:await hashes()});
 if(url.pathname==='/api/qa-redesign/lose-fee'&&req.method==='POST'){lostFee=true;return send({armed:true});}
 if(url.pathname==='/api/qa-redesign/hold-fee'&&req.method==='POST'){holdFee=true;return send({armed:true});}
 if(url.pathname==='/api/qa-redesign/release-fee'&&req.method==='POST'){const held=heldFee;heldFee=null;held?.();return send({released:!!held});}
 if(url.pathname==='/api/qa-redesign/advance'&&req.method==='POST'){const value=Number(url.searchParams.get('ms'));if(!Number.isInteger(value)||Math.abs(value)>3600000)return send({error:'Invalid sample clock change'},400);offset+=value;return send({now:now(),offset});}
 if(url.pathname==='/api/qa-redesign/shutdown'&&req.method==='POST'){setTimeout(()=>stop().then(()=>process.exit(0)),40);return send({memoryOnly:true});}
 if(!['GET','HEAD'].includes(req.method)){if(url.pathname.startsWith('/api/store-network/'))counters.networkWrites++;if(url.pathname.startsWith('/api/backups/'))counters.backupWrites++;}
 if(ready&&req.method!=='HEAD')calls.push({method:req.method,path:url.pathname+url.search});
 if(req.method==='POST'&&/^\/api\/return-charges\/[a-f0-9-]+\/prepare$/.test(url.pathname)){
  const head=res.writeHead.bind(res),end=res.end.bind(res);let intended;
  res.writeHead=(status,...args)=>{intended=status;return head(lostFee&&status>=200&&status<300?500:status,...args);};
  res.end=(body,...args)=>{let result;try{result=JSON.parse(String(body));}catch{}if(lostFee&&intended>=200&&intended<300&&result?.cartId){lostFee=false;return end(JSON.stringify({code:'QA_FEE_REPLY_LOST',error:'Sample successful fee reply interrupted'}),...args);}if(holdFee&&intended>=200&&intended<300&&result?.cartId){holdFee=false;heldFee=()=>end(body,...args);return res;}return end(body,...args);};
 }
 return api(req,res,url,context);
};
for(const[kind,station]of [['front',front],['packing',packing]]){const server=await createAppServer({store,security,apiHandler:handler,fetchImpl:denied});server.listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;if([4173,4174].includes(port))throw Error('Real store ports forbidden');stations.set(port,station);nodes.push({server,kind,stationId:station.stationId,stationName:station.stationName,port,origin:'http://127.0.0.1:'+port});}
const origin=nodes[0].origin;let cookie='',csrf='';
async function seed(path,payload){const response=await fetch(origin+path,{method:payload===undefined?'GET':'POST',headers:{...(cookie?{cookie}:{}),...(payload===undefined?{}:{origin,'content-type':'application/json','x-csrf-token':csrf})},...(payload===undefined?{}:{body:JSON.stringify(payload)})});if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];const body=await response.json();if(body.csrfToken)csrf=body.csrfToken;if(!response.ok)throw Error('Seed '+path+' '+JSON.stringify(body));return body;}
await seed('/api/session');await seed('/api/unlock',{pin:'824691'});
const people=[];for(const[name,pin]of [['SAMPLE Front Supervisor','246810'],['SAMPLE Packing Supervisor','135790']]){const person=await seed('/api/staff/people',own({name,pin,role:'supervisor',active:true}));if(!person?.id)throw Error('Synthetic staff was not created through the owner staff API');people.push({id:person.id,name:person.name,role:person.role,pin});}await seed('/api/staff/settings',own({expectedRevision:0,enabled:true,autoLockMinutes:30}));await seed('/api/staff/sign-in',{staffId:people[0].id,pin:people[0].pin});await seed('/api/return-charges/settings',own({expectedRevision:0,printingUnitPriceCents:100,packingLaborCents:500}));await seed('/api/register/till/open',own({openingCashCents:0,note:'SAMPLE memory-only counted empty drawer for synthetic cash-payment QA'}));
const returns={};for(const[name,base]of [['existing',100],['lost',200],['move',300]]){const result=await seed('/api/operations/returns',{requestKey:randomUUID(),retailer:'amazon',carrier:'ups',packageCount:2,trackingNumbers:['1ZREDESIGN00000'+String(base).padStart(3,'0'),'1ZREDESIGN00000'+String(base+1).padStart(3,'0')],customerName:'SAMPLE '+name+' return',staff:'SAMPLE',returnLabelConfirmed:true});returns[name]=result.record;}
await seed('/api/lock',{});ready=true;
let stopping;async function stop(){return stopping??=(async()=>{for(const{server}of nodes){server.closeAllConnections();await new Promise(r=>server.close(r));}await api.close();})();}
await mkdir('output/playwright',{recursive:true});const metadata={memoryOnly:true,realStoreTouched:false,staffIdentityRequired:true,staffSeedViaOwnerApi:true,people,pid:process.pid,savedCartId:oldCart.id,items:Object.fromEntries(Object.entries(items).map(([k,v])=>[k,{id:v.id,name:v.name,barcode:v.barcode}])),returns,nodes:nodes.map(({server,...v})=>({...v,employeeId:people[v.kind==='front'?0:1].id})),sourceHashes};await writeFile('output/counter-redesign-fixture.json',JSON.stringify(metadata,null,2));console.log(JSON.stringify(metadata));
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>stop().then(()=>process.exit(0)));

