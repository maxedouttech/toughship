import {storeDate} from '../lib/store-date.mjs';
// Three trusted station identities share real memory-only mail/register services.
// This does not simulate pairing/TLS or physical printers; no installed store is read.
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createMailServicesStore} from '../lib/mail-services-store.mjs';
import {createMailServices} from '../lib/mail-services.mjs';
import {createMailServicesExtrasStore} from '../lib/mail-services-extras-store.mjs';
import {createCustomerAccountsStore} from '../lib/customer-accounts-store.mjs';
import {createCustomerAccounts} from '../lib/customer-accounts.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {createSecurity,hashPin} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {PRIMARY_STATION_ID,SECONDARY_STATION_ID} from '../lib/station-context.mjs';
export async function createAuditMailFixture({withShelfLabels=false,storePrices}={}){
 const ownerPin='824691',staffStore=await createStaffStore({memory:true}),staff=createStaffService(staffStore,{identityRequired:true}),owner={managerUnlocked:true},people=[];
 for(const [name,pin]of [['Sample Alex','246810'],['Sample Blair','135790'],['Sample Casey','369852']])people.push({...await staff.savePerson(owner,{requestId:randomUUID(),name,pin,role:'supervisor',active:true}),pin});
 await staff.configure(owner,{requestId:randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:30});
 const store=createMemoryStore({managerPinHash:await hashPin(ownerPin),settings:{configured:true,businessName:'SYNTHETIC mailbox handoff',markupPercent:'20',flatFee:'0.00',pickupMethod:'dropoff',origin:{streetLines:['123 Synthetic Street'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',timeZone:'America/Los_Angeles',contact:{name:'Synthetic owner',phone:'2095550100'}}}}),mailStore=await createMailServicesStore({memory:true});
 let mail,accounts;const accountsRaw=await createCustomerAccountsStore({memory:true}),register=await createRegisterStore({memory:true,business:()=>store.read().settings,resolveSource:payload=>payload.sourceType==='customer-accounts'?accounts.getChargeForSale(payload):mail.getChargeForSale(payload)});mail=createMailServices(mailStore,{validatePaidSource:payload=>register.verifyPaidSource(payload),validatePaidSources:payload=>register.verifyPaidSources(payload)});accounts=createCustomerAccounts(accountsRaw,{business:()=>store.read().settings,getTaxRules:()=>({configured:true,revision:register.publicState().settings.revision,taxRules:register.publicState().settings.taxRules}),getCatalog:()=>register.catalog(),reserveInvoiceStock:(p,s)=>register.reserveInvoiceStock(p,s),lookupInvoiceStock:p=>register.lookupInvoiceStock(p),releaseInvoiceStock:(p,s)=>register.releaseInvoiceStock(p,s),lookupSourcePayment:p=>register.sourcePayment(p),validatePaidSource:p=>register.verifyPaidSource(p)});
 await register.configure({requestId:randomUUID(),expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(k=>[k,{exempt:true}]))});
 const box=await mail.saveMailbox({staff:'Synthetic setup',number:'901',size:'Small',active:true}),otherBox=await mail.saveMailbox({staff:'Synthetic setup',number:'902',size:'Small',active:true}),plan=await mail.saveRatePlan({staff:'Synthetic setup',name:'Small monthly',size:'Small',periodUnit:'months',periodCount:1,amountCents:1200,enabled:true});
 await mail.saveSettings({staff:'Synthetic setup',storage:{configured:true,initialCents:0,dailyCents:0,freeDays:0},signatureRequired:false});
 const extrasRaw=await createMailServicesExtrasStore({memory:true}),extraInfo={leaseIds:[],packageIds:[]};
 if(process.env.AUDIT270_MAIL_MODE?.startsWith('extras')){
  const zone=store.read().settings.origin.timeZone, now=Date.now();
  const startDate=storeDate(now,zone),expiry=storeDate(now+365*86400000,zone),free=await mail.saveRatePlan({staff:'Synthetic setup',name:'Synthetic explicit free one-day',size:'Small',periodUnit:'days',periodCount:1,amountCents:0,enabled:true});
  for(const [i,mailbox]of [box,otherBox].entries()){
   const {lease}=await mail.createLease({requestId:randomUUID(),staff:'Synthetic setup',mailboxId:mailbox.id,ratePlanId:free.id,startDate,customer:{name:'Synthetic forwarding '+i,phone:'2095550101',email:'synthetic@example.test',address:'10 Synthetic Customer Lane'},occupants:['Synthetic Occupant'],authorizedPickup:['Pickup Delegate'],authorizationConfirmed:true});extraInfo.leaseIds.push(lease.id);
   await mail.saveCompliance(lease.id,{staff:'Synthetic setup',reason:'Synthetic document reference checklist only',agreement:{acknowledged:true,reference:'SYNTHETIC-AGREEMENT',date:startDate},identity:{reviewConfirmed:true,form1583Reference:'SYNTHETIC-FORM',form1583Date:startDate,primaryExpiry:expiry,secondaryExpiry:expiry}});
   if(i===0)for(let n=1;n<=2;n++){const parcel=await mail.receive({requestId:randomUUID(),staff:'Synthetic setup',trackingNumber:'SYNTHETIC-INCOMING-'+n,carrier:'ups',kind:'mailbox',mailboxId:mailbox.id,shelf:'A-'+n});extraInfo.packageIds.push(parcel.id);}
  }
 }
 if(storePrices)await store.update(data=>{data.settings.markupPercent=storePrices.markupPercent;data.settings.flatFee=storePrices.flatFee;});
 const shelf=withShelfLabels?await (await import('./package-shelf-labels-fixtures.mjs')).shelfFixture({store,raw:mailStore}):null;
 const nodes=[],stations=[{id:PRIMARY_STATION_ID,name:'Front counter'},{id:SECONDARY_STATION_ID,name:'Packing desk'},{id:'00000000-0000-4000-8000-000000000003',name:'Side counter'}],effects={external:0,devices:0,email:0};let stopping=false;
 const close=async()=>{if(stopping)return;stopping=true;for(const n of nodes){n.server.closeAllConnections();await new Promise(r=>n.server.close(r));await n.api.close();}};
 for(const station of stations){
  const security=createSecurity({store}),get=security.getSession.bind(security);security.getSession=(req,res)=>get(req,res,{stationId:station.id,stationName:station.name,sharedStore:true});
  const deny=async()=>{effects.external++;throw Error('External request forbidden in mailbox218 fixture');};
  const api=createApi({store,security,requireStaffIdentity:true,registerStore:register,mailServicesStore:mailStore,mailExtrasStore:extrasRaw,customerAccountsStore:accountsRaw,staffStore,shipmentStore:createMemoryShipmentStore(),fetchImpl:deny,shelfLabelsStore:shelf?.records,printer:shelf?.printer??{listPrinters:async()=>[],printZpl:async()=>{effects.devices++;throw Error('Physical printing forbidden');},createTestLabel:()=>''},notificationTransport:{mode:'test',verify:async()=>{effects.email++;throw Error('Email forbidden');},send:async()=>{effects.email++;throw Error('Email forbidden');}}});
  const handler=Object.assign(async(req,res,url,session)=>{
   if(shelf&&url.pathname==='/api/qa-shelf/status'){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({fakePrints:shelf.count(),jobs:shelf.records.snapshot().jobs.length}));return true;}
   if(url.pathname==='/api/qa-mailbox218/status'){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({memoryOnly:true,mail:mailStore.snapshot(),register:register.read(),staff:staffStore.snapshot().people.map(({id,name})=>({id,name})),effects,shifts:staffStore.snapshot().shifts}));return true;}
   if(url.pathname==='/api/qa-mailbox218/shutdown'&&req.method==='POST'){res.writeHead(200,{'content-type':'application/json'});res.end('{"closed":true}');setTimeout(()=>close().then(()=>process.exit(0)),25);return true;}
   if(['/api/store-network/local-state','/api/store-network/connection'].includes(url.pathname)&&req.method==='GET'){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({mode:'standalone',connected:true,joinAllowed:false,pendingPairing:false,repairRequired:false,csrfToken:'synthetic-mailbox218'}));return true;}
   if(url.pathname.startsWith('/api/store-network/')&&req.method!=='GET')throw Error('Networking writes forbidden in mailbox218 fixture');
   return api(req,res,url,session);
  },{emptyStoreGuard:api.emptyStoreGuard,close:api.close});
  const server=await createAppServer({store,security,apiHandler:handler,fetchImpl:deny});server.listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;if([4173,4174].includes(port))throw Error('Installed store port forbidden');nodes.push({...station,origin:'http://127.0.0.1:'+port,api,server});
 }
 return {nodes,store,mailStore,mail,register,accountsRaw,accounts,extrasRaw,staffStore,effects,close,metadata:{memoryOnly:true,realStoreTouched:false,pid:process.pid,nodes:nodes.map(({id,name,origin})=>({id,name,origin})),people,ownerPin,boxId:box.id,otherBoxId:otherBox.id,planId:plan.id,extraInfo}};
}
