// ISOLATED TEST ONLY. Explicit memory stores and fake carrier/printer adapters.
import {randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {createMailServices,calculateRentalPeriod} from '../lib/mail-services.mjs';
import {createMailServicesStore} from '../lib/mail-services-store.mjs';
import {createMailServicesExtrasStore} from '../lib/mail-services-extras-store.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
const base=await createShippingBrowserFixture({log:()=>{}}),raw=await createMailServicesStore({memory:true}),extras=await createMailServicesExtrasStore({memory:true}),mail=createMailServices(raw),info={boxes:{},leases:{},packages:{}};
const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()),date=key=>parts.find(p=>p.type===key).value,today=[date('year'),date('month'),date('day')].join('-'),shift=n=>new Date(Date.parse(today+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
info.today=today;
const receive=extra=>mail.receive({requestId:randomUUID(),staff:'QA owner',trackingNumber:'SYNTHETIC-MISSING-PRICES',carrier:'ups',kind:'hold',customerName:'Synthetic Missing Prices',customerPhone:'2095550199',shelf:'A1',authorizedPickup:[],authorizationConfirmed:false,...extra});
info.packages.missing=(await receive()).id;
await mail.saveSettings({staff:'QA owner',storage:{initialCents:0,dailyCents:0,freeDays:0},signatureRequired:false});
const free=await mail.saveRatePlan({staff:'QA owner',name:'Synthetic explicitly free day',size:'Small',periodUnit:'days',periodCount:1,amountCents:0,enabled:true}),paid=await mail.saveRatePlan({staff:'QA owner',name:'Small monthly',size:'Small',periodUnit:'months',periodCount:1,amountCents:2000,enabled:true});info.paidPlanId=paid.id;
for(const number of ['101','102','103','104','105','106'])info.boxes[number]=(await mail.saveMailbox({staff:'QA owner',number,size:'Small',active:true})).id;
for(const [number,name,startDate,plan]of [['101','Synthetic Alpha Tenant',today,free],['102','Synthetic Overdue Tenant',shift(-5),free],['103','Synthetic Due Today',shift(-1),free],['104','Synthetic Closed Tenant',shift(-10),free],['105','Synthetic Pending Tenant',today,paid]]){
 const {lease}=await mail.createLease({requestId:randomUUID(),staff:'QA owner',mailboxId:info.boxes[number],ratePlanId:plan.id,startDate,customer:{name,phone:'2095550'+number,email:'tenant'+number+'@example.test',address:'123 Synthetic Lane'},occupants:[],authorizedPickup:[],authorizationConfirmed:true});info.leases[number]=lease.id;
 if(number==='104')await mail.closeLease(lease.id,{staff:'QA owner',reason:'Synthetic closed-rental search fixture'});
 if(number==='101')await mail.saveCompliance(lease.id,{staff:'QA owner',reason:'Synthetic document references only',agreement:{acknowledged:true,reference:'SYNTHETIC-AGREEMENT',date:today},identity:{reviewConfirmed:true,form1583Reference:'SYNTHETIC-FORM',form1583Date:today,primaryExpiry:shift(730),secondaryExpiry:shift(730)}});
}
info.packages.alpha=(await receive({trackingNumber:'SYNTHETIC-ZERO-STORAGE',kind:'mailbox',mailboxId:info.boxes['101']})).id;
await mail.saveSettings({staff:'QA owner',storage:{initialCents:500,dailyCents:0,freeDays:0},signatureRequired:false});
info.packages.fee=(await receive({trackingNumber:'SYNTHETIC-STORAGE-PAYMENT',customerName:'Synthetic Storage Customer'})).id;
await mail.saveSettings({staff:'QA owner',storage:{initialCents:0,dailyCents:0,freeDays:0},signatureRequired:false});
const api=createApi({store:base.store,security:base.security,shipmentStore:base.shipmentStore,mailServicesStore:raw,mailExtrasStore:extras,adapters:base.adapters,shippingAdapters:base.shippingAdapters,printer:base.printer,fetchImpl:async()=>{throw Error('PHASE27 MAIL QA BLOCKS EXTERNAL NETWORK');}});
const server=await createAppServer({store:base.store,security:base.security,apiHandler:async(req,res,url,context)=>{if(url.pathname==='/api/mail27-qa'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({isolated:true,info,mail:raw.snapshot(),extras:extras.snapshot(),counters:base.counters}));return true;}return api(req,res,url,context);}});
server.listen(Number(process.env.MAIL28_QA_PORT||0),'127.0.0.1',async()=>{const port=server.address().port;await writeFile('output/phase28-mailbox-fixture.json',JSON.stringify({port,pid:process.pid,isolated:true}));console.log('PHASE28 mailbox QA '+port+' memory-only, no real accounts, funds or printer.');});
