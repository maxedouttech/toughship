// Disposable, loopback-only actual-app QA. All saved facts are synthetic memory records.
import {once} from 'node:events';
import {randomUUID,createHash} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createMailServicesStore} from '../lib/mail-services-store.mjs';
import {createMailServices} from '../lib/mail-services.mjs';
import {createMailServicesExtrasStore} from '../lib/mail-services-extras-store.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createSecurity,hashPin} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';

const empty=process.argv.includes('--empty'),noPrices=process.argv.includes('--no-prices'),forwarding=process.argv.includes('--forwarding'),digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex'),request=extra=>({requestId:randomUUID(),staff:'Synthetic owner',...extra});
const sourceFiles=['dist/mailbox-wall-ui.mjs','dist/mailbox-wall-ui.css','dist/mail-services-ui.mjs','dist/mail-services-ui.css','lib/mailbox-wall.mjs','lib/mail-services.mjs','lib/mail-services-api.mjs','lib/register.mjs','lib/api.mjs','server.mjs','windows/launcher.mjs','package.json'];
if(forwarding)sourceFiles.push('dist/mail-services-extras-ui.mjs','dist/mail-services-extras-ui.css','lib/mail-services-extras.mjs','lib/mail-services-extras-api.mjs','lib/mail-services-extras-store.mjs');
const hashes=async()=>Object.fromEntries(await Promise.all(sourceFiles.map(async file=>[file,createHash('sha256').update(await readFile(file)).digest('hex')])));const sourceHashes=await hashes();
const timeZone='America/Los_Angeles',parts=new Intl.DateTimeFormat('en-US',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()),today=['year','month','day'].map(type=>parts.find(p=>p.type===type).value).join('-'),shift=days=>new Date(Date.parse(today+'T12:00:00Z')+days*86400000).toISOString().slice(0,10);
const store=createMemoryStore({managerPinHash:await hashPin('824691'),settings:{configured:true,businessName:'Synthetic mailbox store',markupPercent:'20',flatFee:'0.00',pickupMethod:'dropoff',origin:{streetLines:['123 Synthetic Street'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',timeZone,contact:{name:'Synthetic owner',phone:'2095550100'}}}}),raw=await createMailServicesStore({memory:true}),shipmentStore=createMemoryShipmentStore(),security=createSecurity({store});
let mail;
const register=await createRegisterStore({memory:true,business:()=>store.read().settings,resolveSource:async payload=>{const charge=mail.snapshot().charges.find(c=>c.id===payload.sourceId);if(charge&&charge.kind!=='storage')await mail.reconcileLeasePayments(charge.recordId);return mail.getChargeForSale(payload);}});
mail=createMailServices(raw,{timeZone:()=>timeZone,validatePaidSource:payload=>register.verifyPaidSource(payload)});
await register.configure(request({expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(k=>[k,{exempt:true}]))}));
const staffStore=await createStaffStore({memory:true}),staff=createStaffService(staffStore,{identityRequired:true}),people=[];for(const[name,pin,role]of [['Synthetic Counter Alex','246810','supervisor'],['Synthetic Counter Blair','135790','counter']])people.push({...await staff.savePerson({managerUnlocked:true},{requestId:randomUUID(),name,pin,role,active:true}),pin});await staff.configure({managerUnlocked:true},{requestId:randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:30});
if(forwarding){
 const owner={managerUnlocked:true};
 await staff.configurePermissions(owner,{requestId:randomUUID(),expectedRevision:1,enabled:true,confirmed:true,refundApprovalAboveCents:0,discountApprovalAboveCents:0});
 const {id,name,role}=people[0];
 await staff.savePerson(owner,{requestId:randomUUID(),id,name,role,active:true,permissions:['counter','customer_admin']});
}
const info={boxes:{},leases:{},packages:{},today,empty,noPrices};
if(!empty){
 await mail.saveSettings(request({storage:{initialCents:0,dailyCents:0,freeDays:0},signatureRequired:false}));
 const free=await mail.saveRatePlan(request({name:'Synthetic no-charge monthly plan',size:'Small',periodUnit:'months',periodCount:1,amountCents:0,enabled:true})),day=await mail.saveRatePlan(request({name:'Synthetic no-charge daily plan',size:'Small',periodUnit:'days',periodCount:1,amountCents:0,enabled:true})),paid=await mail.saveRatePlan(request({name:'Small monthly',size:'Small',periodUnit:'months',periodCount:1,amountCents:2000,enabled:true}));
 info.paidPlan=paid.id;
 for(let n=1;n<=24;n++){const number=String(n).padStart(3,'0');info.boxes[number]=(await mail.saveMailbox(request({number,size:n<=16?'Small':'Medium',active:n!==7}))).id;}
 async function rent(number,name,plan=free,startDate=today){const result=await mail.createLease(request({mailboxId:info.boxes[number],ratePlanId:plan.id,startDate,customer:{name,phone:'2095550100',email:number+'@example.test',address:'123 Synthetic Lane'},occupants:[],authorizedPickup:[],authorizationConfirmed:true}));info.leases[number]=result.lease.id;return result;}
 await rent('002','Synthetic current renter');
 await mail.saveCompliance(info.leases['002'],request({reason:'Synthetic private reference fixture',agreement:{acknowledged:true,reference:'PRIVATE-SYNTHETIC-AGREEMENT',date:today},identity:{reviewConfirmed:true,form1583Reference:'PRIVATE-SYNTHETIC-FORM',form1583Date:today,primaryExpiry:shift(400),secondaryExpiry:shift(400)}}));
 await rent('003','Synthetic overdue renter',day,shift(-8));
 await rent('004','Synthetic due today',day,shift(-1));
 await rent('005','Synthetic payment needed',paid);
 const refunded=await rent('006','Synthetic refunded rental',paid);
 let cart=await register.createCart(request());cart=await register.addSource(cart.id,request({expectedRevision:cart.revision,sourceType:'mail-services',sourceId:refunded.charge.id}));
 const sale=await register.pay(cart.id,request({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:cart.totalCents}));await mail.confirmChargePayment(refunded.charge.id,request({saleId:sale.id}));
 await register.refund(sale.id,request({lines:[{lineId:sale.lines[0].id,quantity:1}],reason:'Synthetic pre-existing refunded rental'}));await mail.reconcileLeasePayments(refunded.lease.id);
 const closed=await rent('008','Synthetic former tenant');await mail.closeLease(closed.lease.id,request({reason:'Synthetic closed rental'}));
 const renewing=await rent('009','Synthetic renewal payment');await mail.renewLease(renewing.lease.id,request({ratePlanId:paid.id}));
 await rent('010','Synthetic package renter');
 const retiredMedium=await mail.saveRatePlan(request({name:'Retired medium price',size:'Medium',periodUnit:'months',periodCount:1,amountCents:0,enabled:true}));
 await rent('018','Synthetic renter with retired price',retiredMedium);
 await mail.saveRatePlan(request({...retiredMedium,enabled:false}));
 const seven=await mail.saveRatePlan(request({name:'Synthetic seven-day plan',size:'Small',periodUnit:'days',periodCount:7,amountCents:0,enabled:true})),eight=await mail.saveRatePlan(request({name:'Synthetic eight-day plan',size:'Small',periodUnit:'days',periodCount:8,amountCents:0,enabled:true}));
 await rent('011','Synthetic due tomorrow',day);await rent('012','Synthetic due in seven days',seven);await rent('013','Synthetic due in eight days',eight);const soonPending=await rent('014','Synthetic upcoming payment needed',seven);await mail.renewLease(soonPending.lease.id,request({ratePlanId:paid.id}));
 for(let n=1;n<=2;n++)info.packages[n]=(await mail.receive(request({trackingNumber:'SYNTHETIC-WALL-PACKAGE-'+n,carrier:'ups',kind:'mailbox',mailboxId:info.boxes['010'],shelf:'Synthetic shelf A',authorizedPickup:[],authorizationConfirmed:true}))).id;
}
if(noPrices)for(const plan of mail.snapshot().ratePlans)await mail.saveRatePlan(request({...plan,enabled:false}));
let extras;
if(forwarding){
 extras=await createMailServicesExtrasStore({memory:true});
 const {seedForwardingHistory}=await import('./mailbox-forwarding-history-seed.mjs');
 info.forwarding=await seedForwardingHistory({store,mail,extras,shift});
}
const businessFacts=()=>{const state=raw.snapshot();return {packages:state.packages,mailboxes:state.mailboxes,leases:state.leases,ratePlans:state.ratePlans,charges:state.charges,notifications:state.notifications};},originalMailHash=digest(businessFacts()),originalRegisterHash=digest(register.read()),originalSettingsHash=digest(store.read().settings);
const originalForwarding=extras?digest(extras.snapshot()):null;
const forwardingExceptExpired=state=>digest({...state,forwarding:state.forwarding.filter(row=>row.id!==info.forwarding.expired.id)});
const originalOtherForwarding=extras?forwardingExceptExpired(extras.snapshot()):null;
let external=0,deviceCalls=0,mutations=0,wallWrites=0,server;
const deniedFetch=async()=>{external++;throw Error('External network forbidden in mailbox-wall QA');},printer={listPrinters:async()=>[],printZpl:async()=>{deviceCalls++;throw Error('Printing forbidden in mailbox-wall QA');},createTestLabel:()=>{deviceCalls++;throw Error('Printing forbidden in mailbox-wall QA');}};
const api=createApi({requireStaffIdentity:true,staffStore,store,security,registerStore:register,mailServicesStore:raw,mailExtrasStore:extras,shipmentStore,fetchImpl:deniedFetch,printer});
async function stop(){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await api.close();}
const handler=async(req,res,url,context)=>{
 if(req.method==='GET'&&['/api/store-network/connection','/api/store-network/changes'].includes(url.pathname)){const value=url.pathname.endsWith('/connection')?{mode:'hub',connected:true,memoryOnly:true}:{epoch:'synthetic-mailbox-wall-hub',revision:0,domains:[],memoryOnly:true};res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;}
 if(url.pathname.startsWith('/api/mailbox253/')){
  const value={memoryOnly:true,realStoreTouched:false,actualFullApp:true,empty,noPrices,info,startupSources:sourceHashes,currentSources:await hashes(),original:{mail:originalMailHash,register:originalRegisterHash,settings:originalSettingsHash},preserved:{mail:digest(businessFacts()),register:digest(register.read()),settings:digest(store.read().settings)},originalMailHash,mailHash:digest(businessFacts()),originalRegisterHash,registerHash:digest(register.read()),originalSettingsHash,settingsHash:digest(store.read().settings),external,deviceCalls,mutations,wallWrites,mail:raw.snapshot()};
  if(extras){
   const snapshot=extras.snapshot();
   value.original.forwarding=originalForwarding;
   value.preserved.forwarding=digest(snapshot);
   value.forwarding=snapshot.forwarding;
   value.original.otherForwarding=originalOtherForwarding;
   value.preserved.otherForwarding=forwardingExceptExpired(snapshot);
  }
  if(url.pathname.endsWith('/shutdown')&&req.method==='POST')setTimeout(()=>stop().then(()=>process.exit(0)),30);
  res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;
 }
 if(!['GET','HEAD'].includes(req.method)&&!['/api/unlock','/api/lock','/api/mail-services/search'].includes(url.pathname)){if(url.pathname==='/api/mail-services/mailbox-wall')wallWrites++;else mutations++;}
 return api(req,res,url,context);
};Object.assign(handler,{emptyStoreGuard:api.emptyStoreGuard,close:api.close});
server=await createAppServer({store,security,apiHandler:handler,fetchImpl:deniedFetch});server.listen(0,'127.0.0.1');await once(server,'listening');
await mkdir('output/playwright',{recursive:true});const metadata={memoryOnly:true,realStoreTouched:false,actualFullApp:true,requireStaffIdentity:true,people:people.map(({id,name,pin,role})=>({id,name,pin,role})),pid:process.pid,port:server.address().port,origin:'http://127.0.0.1:'+server.address().port,empty,noPrices,info,sourceHashes};if([4173,4174,4175].includes(metadata.port))throw Error('Fixture must use a fresh allocated port');await writeFile('output/playwright/mailbox253-fixture.json',JSON.stringify(metadata,null,2));console.log(JSON.stringify(metadata));
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>stop().then(()=>process.exit(0)));
