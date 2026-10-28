/** ISOLATED QA ONLY: synthetic custody, real local register logic, fake carriers/Zebra. */
import {randomUUID} from 'node:crypto';
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {createMailServicesStore} from '../lib/mail-services-store.mjs';
import {createMailServices} from '../lib/mail-services.mjs';
import {createMailServicesExtrasStore} from '../lib/mail-services-extras-store.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
const base=await createShippingBrowserFixture({log:()=>{}}),raw=await createMailServicesStore({memory:true}),extras=await createMailServicesExtrasStore({memory:true}),mail=createMailServices(raw),info={leaseIds:[],packageIds:[]};
await mail.saveSettings({staff:'QA owner',storage:{initialCents:0,dailyCents:0,freeDays:0},signatureRequired:false});
const plan=await mail.saveRatePlan({staff:'QA owner',name:'Synthetic explicit free monthly plan',size:'Small',periodUnit:'months',periodCount:1,amountCents:0,enabled:true});
for(const [number,startDate,name]of [['101','2026-10-01','Forwarding Synthetic Tenant'],['102','2026-09-01','Overdue Synthetic Tenant'],['103','2026-09-27','Today Synthetic Tenant']]){
  const box=await mail.saveMailbox({staff:'QA owner',number,size:'Small',active:true}),{lease}=await mail.createLease({requestId:randomUUID(),staff:'QA owner',mailboxId:box.id,ratePlanId:plan.id,startDate,customer:{name,phone:'2095550101',email:'synthetic@example.test',address:'10 Synthetic Customer Lane'},occupants:['Synthetic Occupant'],authorizedPickup:['Pickup Delegate'],authorizationConfirmed:true});info.leaseIds.push(lease.id);
  await mail.saveCompliance(lease.id,{staff:'QA owner',reason:'Synthetic document reference checklist only',agreement:{acknowledged:true,reference:'SYNTHETIC-AGREEMENT',date:startDate},identity:{reviewConfirmed:true,form1583Reference:'SYNTHETIC-FORM',form1583Date:startDate,primaryExpiry:'2027-10-01',secondaryExpiry:'2027-10-01'}});
  if(number==='101')for(let n=1;n<=2;n++){const parcel=await mail.receive({requestId:randomUUID(),staff:'QA owner',trackingNumber:'SYNTHETIC-INCOMING-'+n,carrier:'ups',kind:'mailbox',mailboxId:box.id,shelf:'A-'+n});info.packageIds.push(parcel.id);}
}
const generic=createApi({store:base.store,security:base.security,shipmentStore:base.shipmentStore,mailServicesStore:raw,mailExtrasStore:extras,adapters:base.adapters,shippingAdapters:base.shippingAdapters,printer:base.printer,fetchImpl:async()=>{throw Error('ISOLATED MAIL EXTRAS QA BLOCKED EXTERNAL NETWORK');}});
const server=await createAppServer({store:base.store,security:base.security,apiHandler:async(req,res,url,context)=>{if(url.pathname==='/api/mail-extras-qa'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({isolated:true,info,mail:raw.snapshot(),extras:extras.snapshot(),counters:base.counters,shipments:await base.shipmentStore.listAll()}));return true;}return generic(req,res,url,context);}});
server.listen(4216,'127.0.0.1',()=>console.log('ISOLATED MAIL EXTRAS QA4216: memory-only, fake provider/printer, no real funds or custody.'));
