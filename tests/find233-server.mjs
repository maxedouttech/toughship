// Real three-register TLS app. Synthetic records and fake devices only.
import http from 'node:http';
import {once} from 'node:events';
import {createHash,randomUUID} from 'node:crypto';
import {createMultiRegister233Fixture} from './multi-register233-fixture.mjs';
const app=await createMultiRegister233Fixture(),{request}=app,staff=app.metadata.people[0].name;
let control;
try{
 const customer=(await request(0,'/api/customer-accounts/customers',{requestId:randomUUID(),staff,name:'Synthetic Find Customer',company:'Find233 shared account',phone:'2095550142',email:'find233@example.test',address:'123 Synthetic Lane',consentConfirmed:true})).customer;
 const recipient=(await request(0,'/api/counter/contacts',{name:'Synthetic Find Recipient',phone:'2095550143',email:'recipient233@example.test',consentConfirmed:true,address:{streetLines:['88 Synthetic Recipient Court'],city:'Boston',state:'MA',postalCode:'02108',countryCode:'US',residential:true}})).contact;
 await request(0,'/api/mail-services/settings',{staff,storage:{initialCents:0,dailyCents:0,freeDays:0},signatureRequired:false});
 const plan=(await request(0,'/api/mail-services/rate-plans',{staff,name:'Synthetic free monthly plan',size:'Small',periodUnit:'months',periodCount:1,amountCents:0,enabled:true})).ratePlan;
 const mailbox=(await request(0,'/api/mail-services/mailboxes',{staff,number:'233',size:'Small',active:true})).mailbox;
 const availableMailbox=(await request(0,'/api/mail-services/mailboxes',{staff,number:'234',size:'Small',active:true})).mailbox;
 const rental=await request(0,'/api/mail-services/leases',{requestId:randomUUID(),staff,mailboxId:mailbox.id,ratePlanId:plan.id,startDate:'2026-11-01',customer:{name:'Synthetic Rental Customer',phone:'2095550145',email:'rental233@example.test',address:'123 Synthetic Lane'},occupants:[],authorizedPickup:[],authorizationConfirmed:true});
 const held=(await request(0,'/api/mail-services/packages',{requestId:randomUUID(),staff,kind:'hold',carrier:'ups',trackingNumber:'FIND233-HELD-BOX',customerName:'Synthetic Find Held Customer',customerPhone:'2095550146',shelf:'Shelf 233'})).package;
 const operation=(await request(0,'/api/operations/intakes',{requestKey:randomUUID(),type:'dropoff',customerName:'Synthetic Find Two Box Return',customerPhone:'2095550144',carrier:'ups',packageCount:2,trackingNumbers:['FIND233-RETURN-ONE','FIND233-RETURN-TWO'],staff})).record;
 for(let i=0;i<3;i++)await request(i,'/api/register/till/open',{requestId:randomUUID(),openingCashCents:[2000,3000,4000][i]});
 let cart=await request(0,'/api/register/carts',{requestId:randomUUID()});
 cart=await request(0,'/api/register/carts/'+cart.id+'/service',{requestId:randomUUID(),expectedRevision:cart.revision,name:'Synthetic Find prior receipt',amountCents:646});
 const receipt=await request(0,'/api/register/carts/'+cart.id+'/pay',{requestId:randomUUID(),expectedRevision:cart.revision,tenderType:'cash',tenderedCents:1000});
 const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
 const hash=v=>createHash('sha256').update(JSON.stringify(canonical(v))).digest('hex');
 const baseline={business:hash(app.fixture.main.store.read()),customer:hash((await request(0,'/api/customer-accounts/customers/'+customer.id)).customer),recipient:hash((await request(0,'/api/counter/contacts/'+recipient.id)).contact),held:hash((await request(0,'/api/mail-services/packages/'+held.id)).package),operation:hash((await request(0,'/api/operations/search',{query:operation.id,includeClosed:true})).records[0])};
 const metadata={...app.metadata,commonControlOrigin:app.metadata.controlOrigin,pid:process.pid,customerId:customer.id,recipientId:recipient.id,heldId:held.id,mailboxId:mailbox.id,availableMailboxId:availableMailbox.id,leaseId:rental.lease?.id||rental.id,operationId:operation.id,receiptNumber:receipt.receiptNumber,saleId:receipt.id,baseline};
 async function status(){const shared=await app.status();return {...shared,baseline,preserved:{business:hash(app.fixture.main.store.read()),customer:hash((await request(0,'/api/customer-accounts/customers/'+customer.id)).customer),recipient:hash((await request(0,'/api/counter/contacts/'+recipient.id)).contact),held:hash((await request(0,'/api/mail-services/packages/'+held.id)).package),operation:hash((await request(0,'/api/operations/search',{query:operation.id,includeClosed:true})).records[0])},drawers:await Promise.all([0,1,2].map(i=>request(i,'/api/register/till')))};}
 async function stop(){control?.closeAllConnections();if(control?.listening)await new Promise(r=>control.close(r));await app.stop();}
 control=http.createServer(async(req,res)=>{try{if(req.url==='/shutdown'&&req.method==='POST'){res.end('{}');setTimeout(()=>stop().then(()=>process.exit(0)),20);return;}res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(await status()));}catch(error){res.writeHead(500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:error.stack}));}});
 control.listen(0,'127.0.0.1');await once(control,'listening');metadata.controlOrigin='http://127.0.0.1:'+control.address().port;
 console.log(JSON.stringify(metadata));
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>stop().then(()=>process.exit(0)));
}catch(error){control?.close();await app.stop();throw error;}
