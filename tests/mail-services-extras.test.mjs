import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createMemoryStore} from '../lib/store.mjs';
import {createMailServices} from '../lib/mail-services.mjs';
import {createMailServicesStore,validateMailServicesSnapshot} from '../lib/mail-services-store.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createMailServicesExtrasStore} from '../lib/mail-services-extras-store.mjs';
import {createMailServicesExtrasApi} from '../lib/mail-services-extras-api.mjs';
import {mailboxForwardingReadiness,renewalWorklist,mailboxCustomerCsv,verifyForwardingShipment,validateMailServicesExtrasSnapshot,validateMailServicesExtrasLinks,extrasDigest} from '../lib/mail-services-extras.mjs';
import {verifyForwardingPayment as originalForwardingPayment} from '../lib/forwarding-payment.mjs';
// Explicit trusted internal fixture access; production uses its original request scope.
const verifyForwardingPayment=options=>originalForwardingPayment({...options,authorizeNow:()=>true});
import {normalizeShipment} from '../lib/shipment.mjs';
import {shippingFingerprint} from '../lib/register.mjs';

const NOW=Date.parse('2026-10-27T20:00:00.000Z'),ORIGIN={streetLines:['123 Synthetic Street'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',timeZone:'America/Los_Angeles',contact:{name:'Synthetic Store',company:'QA only',phone:'2095550100',email:'store@example.test'}};
async function fixture({storageCents=0,monthCents=0,permissionCheck,extraStore,sourceCheck}={}){
  let clock=NOW,service;const jobs=new Map(),quotes=new Map(),raw=await createMailServicesStore({memory:true}),register=await createRegisterStore({memory:true,now:()=>clock,business:()=>({origin:ORIGIN}),resolveSource:payload=>service.getChargeForSale(payload),verifyShipment:async id=>jobs.get(id),verifyQuote:async payload=>quotes.get(payload.quoteId),verifyManualShipping:async payload=>{const shipment=normalizeShipment(payload.shipment,{configured:true,origin:ORIGIN},payload.shipment.shipDate),canonical={carrier:payload.carrier,serviceName:payload.serviceName,carrierCostCents:payload.carrierCostCents,shipment};return {...canonical,shippingCustomerTotalCents:1200,totalCents:1200,packing:{lines:[],catalogRevision:0},canonicalFingerprint:extrasDigest(canonical),shipmentFingerprint:shippingFingerprint(shipment),rawShipment:structuredClone(payload.shipment)};}});
  service=createMailServices(raw,{now:()=>clock,timeZone:()=>ORIGIN.timeZone,validatePaidSource:payload=>register.verifyPaidSource(payload)});
  await register.configure({requestId:randomUUID(),expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]))});
  await service.saveSettings({staff:'Owner',storage:{initialCents:storageCents,dailyCents:0,freeDays:0},signatureRequired:false});
  const box=await service.saveMailbox({staff:'Owner',number:'101',size:'Small',active:true}),plan=await service.saveRatePlan({staff:'Owner',name:'Small monthly',size:'Small',periodUnit:'months',periodCount:1,amountCents:monthCents,enabled:true}),created=await service.createLease({requestId:randomUUID(),staff:'QA',mailboxId:box.id,ratePlanId:plan.id,startDate:'2026-10-01',customer:{name:'Synthetic Tenant',phone:'2095550101',email:'tenant@example.test',address:'10 Customer Lane, Modesto CA 95354'},occupants:['Synthetic Occupant'],authorizedPickup:['Pickup Delegate'],authorizationConfirmed:true});
  async function payCharge(charge){let cart=await register.createCart({requestId:randomUUID()});cart=await register.addSource(cart.id,{requestId:randomUUID(),expectedRevision:0,sourceType:'mail-services',sourceId:charge.id});const sale=await register.pay(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,tenderType:'cash',tenderedCents:cart.totalCents});await service.confirmChargePayment(charge.id,{staff:'QA',saleId:sale.id});return sale;}
  if(monthCents)await payCharge(created.charge);
  await service.saveCompliance(created.lease.id,{staff:'Owner',reason:'Synthetic written authorization checked',agreement:{acknowledged:true,reference:'SYNTHETIC-AGREEMENT',date:'2026-10-01'},identity:{reviewConfirmed:true,form1583Reference:'SYNTHETIC-FORM',form1583Date:'2026-10-01',primaryExpiry:'2027-10-01',secondaryExpiry:'2027-10-01'}});
  const parcels=[];for(let n=0;n<2;n++)parcels.push(await service.receive({requestId:randomUUID(),staff:'QA',trackingNumber:'SYNTHETIC-INCOMING-'+n,carrier:'ups',kind:'mailbox',mailboxId:box.id,shelf:'A-'+n}));
  const extras=extraStore||await createMailServicesExtrasStore({memory:true}),store=createMemoryStore({settings:{configured:true,origin:ORIGIN,markupPercent:'20',flatFee:'0.00'},carriers:{}}),session={managerUnlocked:true,counterActor:{authenticated:true,name:'Signed-in staff'},counterPermissionCheck:permissionCheck,counterPermissionCheckNow:()=>session.counterActor};
  const api=createMailServicesExtrasApi({store,security:{assertMutation(req){if(req.badCSRF)throw Object.assign(Error('CSRF'),{status:403});},rateLimit(){},requireManager(s){if(!s.managerUnlocked)throw Object.assign(Error('Owner required'),{status:401});}},getMailService:async()=>service,verifyPaidShipment:async args=>sourceCheck?sourceCheck(args,{jobs,register,store}):verifyForwardingPayment({job:jobs.get(args.shipmentId),origin:args.origin,settings:store.read().settings,register}),extrasStore:extras,memory:true,now:()=>clock});
  async function request(route,payload,{user=session}={}){let status,body;const res={writeHead(code){status=code;},end(value){body=JSON.parse(value);}};await api.handle({method:payload===undefined?'GET':'POST'},res,new URL('/api/mail-services-extras'+route,'http://127.0.0.1:4173'),user,payload);return {status,body};}
  const draftInput=patch=>({requestId:randomUUID(),leaseId:created.lease.id,packageIds:parcels.map(row=>row.id),destination:{name:'Synthetic Tenant',phone:'2095550101',email:'tenant@example.test',company:'',address:{streetLines:['900 Synthetic Avenue','Apt 2'],city:'Sacramento',state:'CA',postalCode:'95814',countryCode:'US',residential:true}},approvalReference:'Synthetic written forwarding instruction dated October27',customerApproved:true,addressReviewed:true,...patch});
  async function draft(patch){const response=await request('/forwarding',draftInput(patch));assert.equal(response.status,200,response.body.error);return response.body.forwarding;}
  async function purchase(draft,{count=2,patchShipment,patchJob}={}){
    clock++;const packages=Array.from({length:count},(_,index)=>({sequenceNumber:index+1,weight:{pounds:index+1},dimensions:{length:10+index,width:8,height:6,unit:'IN'},declaredValueCents:null}));const shipment={shipDate:'2026-10-27',origin:structuredClone(draft.origin),sender:structuredClone(draft.sender),destination:{...structuredClone(draft.destination.address),contact:{name:draft.destination.name,phone:draft.destination.phone,email:draft.destination.email,company:draft.destination.company}},weight:packages[0].weight,dimensions:packages[0].dimensions,packaging:'CUSTOM',signature:'none',declaredValueCents:null,contents:{description:'',valueCents:0,kind:'goods',countryOfManufacture:''},dutiesPayer:'recipient',pickupMethod:'dropoff',...(count>1?{packages}:{}),...(patchShipment||{})},id=randomUUID(),quoteId=randomUUID(),job={id,quoteId,createdAt:new Date(clock).toISOString(),status:'prepared',carrier:'ups',serviceName:'Synthetic Ground',customerTotalCents:1200,packingLines:[],shipment};jobs.set(id,job);quotes.set(quoteId,{quote:{id:quoteId,carrier:'ups',serviceName:'Synthetic Ground',totalCents:1200},totalCents:1200,packing:{lines:[],catalogRevision:0},expiresAt:clock+600000});let cart=await register.createCart({requestId:randomUUID()});cart=await register.addShipping(cart.id,{requestId:randomUUID(),expectedRevision:0,quoteId,shipmentId:id});const sale=await register.pay(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,tenderType:'cash',tenderedCents:cart.totalCents});Object.assign(job,{status:'purchased',saleId:sale.id,receiptNumber:sale.receiptNumber,paymentSource:'shipsimple_register',packageCount:count,packages:packages.map((row,index)=>({sequenceNumber:index+1,trackingNumber:'SYNTHETIC-OUTGOING-'+index})),labels:packages.map(row=>({format:'ZPL',packageSequenceNumber:row.sequenceNumber,dataBase64:'SYNTHETIC-NOT-POSTAGE'})),physicalLabelConfirmed:true,documentsConfirmed:true,documents:[],...(patchJob||{})});await register.fulfillmentResult(job,'purchased');return job;
  }
  return {service,raw,register,jobs,quotes,extras,store,session,api,request,box,plan,leaseId:created.lease.id,parcels,payCharge,draftInput,draft,purchase,setClock:value=>clock=value,clock:()=>clock};
}
test('renewal worklist uses local dates and current/pending amount basis without creating charges or sent notices',async()=>{const f=await fixture(),before=f.service.snapshot(),list=await f.request('/renewals?days=30');assert.equal(list.body.today,'2026-10-27');assert.equal(list.body.rows[0].dueDate,'2026-11-01');assert.equal(list.body.rows[0].daysUntil,5);assert.equal(list.body.rows[0].amountCents,0);assert.match(list.body.rows[0].amountBasis,/Current rental plan/);assert.equal(list.body.notificationsConnected,false);assert.deepEqual(f.service.snapshot(),before);f.setClock(Date.parse('2026-11-01T08:30:00Z'));assert.equal((await f.request('/renewals?days=0')).body.rows[0].status,'due_today');f.setClock(Date.parse('2026-11-03T20:00:00Z'));assert.equal((await f.request('/renewals?days=7')).body.rows[0].daysUntil,-2);});
test('manual follow-up notes are immutable/idempotent, bind the due period and never claim sent',async()=>{const f=await fixture(),input={requestId:randomUUID(),leaseId:f.leaseId,endDate:'2026-11-01',method:'phone',outcome:'left_message',note:'Synthetic manual call, no account contacted',followUpDate:'2026-10-30'},a=await f.request('/reminder-notes',input),b=await f.request('/reminder-notes',input);assert.equal(a.status,200);assert.deepEqual(a.body,b.body);assert.equal(a.body.note.automaticallySent,false);assert.equal(a.body.note.staff,'Signed-in staff');assert.equal((await f.request('/reminder-notes',{...input,note:'Changed'})).status,409);assert.equal((await f.request('/reminder-notes',{...input,requestId:randomUUID(),endDate:'2026-12-01'})).body.code,'RENEWAL_DATE_CHANGED');assert.equal((await f.request('/renewals')).body.rows[0].lastContact.note,input.note);assert.equal(f.service.snapshot().notifications.some(row=>row.sentAt),false);});
test('customer CSV excludes identity references and prevents spreadsheet formula execution; export needs owner access',async()=>{const f=await fixture();await f.raw.update(state=>{state.leases[0].customer.name='=FORMULA';state.leases[0].customer.phone='+12095550101';});const exported=await f.request('/customers/export');assert.equal(exported.status,200);assert.equal(exported.body.rowCount,1);assert.ok(exported.body.csvText.includes("'=FORMULA"));assert.ok(exported.body.csvText.includes("'+12095550101"));assert.equal(exported.body.csvText.includes('SYNTHETIC-FORM'),false);assert.equal(exported.body.csvText.includes('primaryExpiry'),false);await assert.rejects(f.request('/customers/export',undefined,{user:{managerUnlocked:false}}),e=>e.status===401);});
test('forwarding readiness rejects pickup-only delegates, expired rental/documents and unapproved requests',async()=>{const f=await fixture(),options=await f.request('/leases/'+f.leaseId+'/forwarding');assert.equal(options.body.ready,true);assert.equal(options.body.recipients.includes('Pickup Delegate'),false);const rejected=await f.request('/forwarding',f.draftInput({destination:{...f.draftInput().destination,name:'Pickup Delegate'}}));assert.equal(rejected.body.code,'FORWARDING_RECIPIENT_NOT_AUTHORIZED');assert.equal((await f.request('/forwarding',f.draftInput({customerApproved:false}))).body.code,'FORWARDING_APPROVAL_REQUIRED');f.setClock(Date.parse('2026-11-02T20:00:00Z'));assert.equal((await f.request('/leases/'+f.leaseId+'/forwarding')).body.ready,false);});
test('forwarding history reaches older requests by page, name, mailbox, references and tracking without changing their records',async()=>{
  const f=await fixture(),[parcel]=f.parcels;
  const original=await f.draft({packageIds:[parcel.id],destination:{...f.draftInput().destination,name:'Synthetic Occupant'}});
  await f.extras.update(state=>{
    for(let index=0;index<105;index++){
      const at=original.createdAt+1+Math.floor(index/2);
      state.forwarding.push({...original,id:randomUUID(),status:'cancelled',createdAt:at,updatedAt:at,cancelled:{at,staff:'Synthetic staff',reason:'Synthetic past request'}});
    }
  });
  const history=async options=>{
    const response=await f.request('/forwarding?'+new URLSearchParams(options));
    assert.equal(response.status,200,response.body.error);
    return response.body;
  };
  const saved=f.extras.snapshot(),custody=f.service.snapshot(),payments=f.register.read();
  const recent=await history({limit:'100'}),older=await history({limit:'100',offset:'100'});
  assert.equal(recent.forwarding.length,100);
  assert.equal(recent.total,106);
  assert.equal(recent.hasMore,true);
  assert.equal(older.hasMore,false);
  assert.equal(older.forwarding.at(-1).id,original.id);
  assert.equal(new Set([...recent.forwarding,...older.forwarding].map(row=>row.id)).size,106);
  assert.deepEqual((await history({limit:'100'})).forwarding.map(row=>row.id),recent.forwarding.map(row=>row.id));
  const legacy=(await f.request('/forwarding')).body;
  assert.deepEqual(Object.keys(legacy),['forwarding']);
  assert.equal(legacy.forwarding.length,106);
  assert.equal(legacy.forwarding[0].mailboxNumber,undefined);
  for(const q of ['  SYNTHETIC   tenant ', 'occupant', '101', 'Mailbox 101', 'syntheticincoming0', 'instruction dated october27', original.id, original.id.slice(0,8), parcel.id]){
    const result=await history({status:'open',q});
    assert.deepEqual(result.forwarding.map(row=>row.id),[original.id],q);
    assert.equal(result.forwarding[0].mailboxNumber,'101');
    assert.equal(result.forwarding[0].customerName,'Synthetic Tenant');
    assert.equal(result.forwarding[0].recipient,'Synthetic Occupant');
    assert.equal(result.forwarding[0].destination,undefined);
    assert.equal(result.forwarding[0].approvalReference,undefined);
  }
  assert.equal((await history({status:'open',packageId:parcel.id,leaseId:f.leaseId})).forwarding[0].id,original.id);
  assert.equal((await history({status:'open',packageId:randomUUID()})).total,0);
  assert.equal((await history({status:'open',leaseId:randomUUID()})).total,0);
  assert.equal((await history({status:'cancelled'})).total,105);
  assert.equal((await history({q:'another customer'})).total,0);
  const reopened=await f.request('/forwarding/'+original.id);
  assert.equal(reopened.status,200);
  assert.deepEqual(reopened.body.forwarding,original);
  assert.equal(reopened.body.review.ready,true);
  assert.deepEqual(f.extras.snapshot(),saved);
  assert.deepEqual(f.service.snapshot(),custody);
  assert.deepEqual(f.register.read(),payments);
});

test('forwarding history locates current and original mailbox numbers after a renumber',async()=>{
  const f=await fixture(),draft=await f.draft();
  await f.raw.update(state=>{state.mailboxes[0].number='203-A';});
  for(const number of ['101','203-a']){
    const result=await f.request('/forwarding?q='+number);
    assert.equal(result.status,200,result.body.error);
    assert.equal(result.body.forwarding[0].id,draft.id);
    assert.equal(result.body.forwarding[0].mailboxNumber,'101');
  }
});

test('forwarding history recognizes a full supported carrier scan and linked shipment references',async()=>{
  const f=await fixture(),trackingNumber='123456789012';
  await f.raw.update(state=>{
    state.packages[0].carrier='fedex';
    state.packages[0].trackingNumber=trackingNumber;
  });
  const draft=await f.draft(),job=await f.purchase(draft);
  assert.equal((await f.request('/forwarding/'+draft.id+'/link',{shipmentId:job.id})).status,200);
  for(const q of [']C01002826010780003801700'+trackingNumber,'synthetic outgoing 0',job.id,job.receiptNumber]){
    const result=await f.request('/forwarding?'+new URLSearchParams({q,status:'linked'}));
    assert.equal(result.status,200,result.body.error);
    assert.equal(result.body.total,1,q);
    assert.equal(result.body.forwarding[0].id,draft.id);
    assert.equal(result.body.forwarding[0].shipmentId,job.id);
  }
  const done=await f.request('/forwarding/'+draft.id+'/handoff',{requestId:randomUUID(),allBoxesConfirmed:true,handedToCarrier:true});
  assert.equal(done.status,200,done.body.error);
  assert.equal((await f.request('/forwarding?status=open')).body.total,0);
  assert.equal((await f.request('/forwarding?status=forwarded&q='+trackingNumber)).body.forwarding[0].id,draft.id);
});

test('forwarding readiness and concurrent create conflicts point to the original request',async()=>{
  const f=await fixture(),[parcel,other]=f.parcels;
  const firstInput=f.draftInput({packageIds:[parcel.id]}),secondInput=f.draftInput({packageIds:[parcel.id]});
  const [first,second]=await Promise.all([f.request('/forwarding',firstInput),f.request('/forwarding',secondInput)]);
  const success=[first,second].find(row=>row.status===200),conflict=[first,second].find(row=>row.status===409);
  const original=success.body.forwarding;
  assert.equal(conflict.body.code,'FORWARDING_ALREADY_PREPARED');
  assert.equal(conflict.body.fields.forwardingId,original.id);
  const ready=(await f.request('/leases/'+f.leaseId+'/forwarding')).body;
  assert.equal(ready.packages.find(row=>row.id===parcel.id).openForwardingId,original.id);
  assert.equal(ready.packages.find(row=>row.id===other.id).openForwardingId,undefined);
  await f.draft({packageIds:[other.id]});
  const multi=await f.request('/forwarding',f.draftInput());
  assert.equal(multi.body.code,'FORWARDING_ALREADY_PREPARED');
  assert.equal(multi.body.fields,undefined);
  assert.equal(f.extras.snapshot().forwarding.length,2);
  assert.equal(f.service.publicState().receivedCount,2);
});

test('forwarding history refuses malformed filters and suppresses a private reply after staff access changes',async()=>{
  let revokeOnRead=false,revoked=false;
  const original=await createMailServicesExtrasStore({memory:true});
  const f=await fixture({extraStore:{...original,read(){if(revokeOnRead)revoked=true;return original.read();}}});
  await f.draft();
  for(const query of ['limit=101','limit=-1','offset=5001','offset=0.5','status=lost','leaseId=invalid','packageId=invalid','q=%3Cscript%3E','q='+('a'.repeat(151))]){
    assert.equal((await f.request('/forwarding?'+query)).status,400,query);
  }
  revokeOnRead=true;
  const user={...f.session,privateOutputAssertNow(){if(revoked)throw Object.assign(Error('Employee changed'),{status:401});}};
  await assert.rejects(f.request('/forwarding?limit=1',undefined,{user}),{status:401});
});
test('approved forwarding saves reviewed parties with PMB return, but no weights/prices/payment/custody changes',async()=>{const f=await fixture(),input=f.draftInput(),a=await f.request('/forwarding',input),b=await f.request('/forwarding',input);assert.equal(a.status,200);assert.deepEqual(a.body,b.body);assert.equal(a.body.prefill.sender.name,'Synthetic Tenant');assert.deepEqual(a.body.prefill.sender.address.streetLines,['123 Synthetic Street','PMB 101']);assert.deepEqual(a.body.prefill.origin,ORIGIN);assert.equal(a.body.prefill.packages,undefined);assert.equal(a.body.prefill.weight,undefined);assert.equal(a.body.prefill.price,undefined);assert.equal(a.body.forwarding.link,undefined);assert.equal(f.service.snapshot().packages.every(row=>row.status==='received'),true);assert.equal(Object.keys(f.register.read().sales).length,0);assert.equal((await f.request('/forwarding',f.draftInput())).body.code,'FORWARDING_ALREADY_PREPARED');});
test('pre-quote forwarding guard accepts exact ZIP+4/residential refinement and rejects a changed street or apartment',async()=>{const f=await fixture(),draft=await f.draft(),raw={sender:draft.sender,recipientContact:{name:draft.destination.name,phone:draft.destination.phone,email:draft.destination.email,company:''},destinationStreet:'900 Synthetic Avenue',destinationStreet2:'Apt 2',destinationCity:'Sacramento',destinationState:'CA',destination:'95814-1234',country:'US'};assert.equal((await f.request('/forwarding/'+draft.id+'/check-details',{shipment:raw})).body.ready,true);for(const patch of [{destinationStreet:'900 Different Avenue'},{destinationStreet2:'Apt 3'},{destination:'95815-1234'}])assert.equal((await f.request('/forwarding/'+draft.id+'/check-details',{shipment:{...raw,...patch}})).body.code,'FORWARDING_SHIPMENT_MISMATCH');const job=await f.purchase(draft,{patchShipment:{destination:{...draft.destination.address,postalCode:'95814-1234',residential:false,contact:{name:draft.destination.name,phone:draft.destination.phone,email:draft.destination.email,company:''}}}});assert.equal((await f.request('/forwarding/'+draft.id+'/link',{shipmentId:job.id})).status,200);});
test('only exact fresh paid source for all boxes can be linked; label purchase does not release incoming custody',async()=>{const f=await fixture(),draft=await f.draft(),job=await f.purchase(draft),linked=await f.request('/forwarding/'+draft.id+'/link',{shipmentId:job.id});assert.equal(linked.status,200,linked.body.error);assert.equal(linked.body.forwarding.link.packageCount,2);assert.equal(linked.body.forwarding.link.packages[1].weight.pounds,2);assert.equal(f.service.snapshot().packages.every(row=>row.status==='received'),true);assert.equal((await f.request('/forwarding/'+draft.id+'/link',{shipmentId:job.id})).status,200);assert.equal(f.extras.snapshot().forwarding.length,1);});
test('older label, unrelated sender/destination, missing physical review or repeated tracking cannot link',async()=>{for(const kind of ['old','sender','street','physical','tracking']){const f=await fixture(),draft=await f.draft(),job=await f.purchase(draft);if(kind==='old')job.createdAt=new Date(draft.createdAt-1).toISOString();if(kind==='sender')job.shipment.sender.name='Another Customer';if(kind==='street')job.shipment.destination.streetLines[1]='Apt 99';if(kind==='physical')job.physicalLabelConfirmed=false;if(kind==='tracking')job.packages[1].trackingNumber=job.packages[0].trackingNumber;let status;try{status=(await f.request('/forwarding/'+draft.id+'/link',{shipmentId:job.id})).status;}catch(error){status=error.status;}assert.equal(status,409,kind);assert.equal(f.extras.snapshot().forwarding[0].status,'draft');assert.equal(f.service.publicState().receivedCount,2);}});
test('separate explicit outgoing handoff changes every selected custody record exactly once and stops storage time',async()=>{const f=await fixture(),draft=await f.draft(),job=await f.purchase(draft);await f.request('/forwarding/'+draft.id+'/link',{shipmentId:job.id});const input={requestId:randomUUID(),allBoxesConfirmed:true,handedToCarrier:true};assert.equal((await f.request('/forwarding/'+draft.id+'/handoff',{...input,handedToCarrier:false})).status,400);const done=await f.request('/forwarding/'+draft.id+'/handoff',input);assert.equal(done.status,200,done.body.error);assert.equal(done.body.forwarding.status,'forwarded');assert.equal(done.body.forwarding.handoff.carrierAcceptanceConfirmed,false);const before=f.service.snapshot();assert.equal(before.packages.every(row=>row.status==='forwarded'),true);assert.equal(before.packages.every(row=>row.events.at(-1).action==='package_forwarded'),true);assert.equal((await f.request('/forwarding/'+draft.id+'/handoff',input)).status,200);assert.deepEqual(f.service.snapshot(),before);f.setClock(NOW+3*86400000);assert.equal(f.service.packageDetail(f.parcels[0].id).fees.elapsedDays,0);await assert.rejects(f.service.pickup(f.parcels[0].id,{requestId:randomUUID(),staff:'QA',pickedUpBy:'Synthetic Tenant',identityChecked:true}),e=>e.code==='PACKAGE_NOT_IN_CUSTODY');});
test('fresh register postage refund after link blocks handoff and never reopens or releases incoming packages',async()=>{const f=await fixture(),draft=await f.draft(),job=await f.purchase(draft);await f.request('/forwarding/'+draft.id+'/link',{shipmentId:job.id});const sale=f.register.sale(job.saleId);await f.register.refund(job.saleId,{requestId:randomUUID(),lines:[{lineId:sale.lines[0].id,quantity:1}],reason:'Synthetic refund before handoff'});await assert.rejects(f.request('/forwarding/'+draft.id+'/handoff',{requestId:randomUUID(),allBoxesConfirmed:true,handedToCarrier:true}),e=>e.code==='REGISTER_SHIPPING_PAYMENT_REFUNDED');assert.equal(f.service.publicState().receivedCount,2);});
test('storage and rental payments are rechecked, with refunded charges retained for reconciliation',async()=>{const f=await fixture({storageCents:200,monthCents:3000}),draft=await f.draft(),job=await f.purchase(draft);await f.request('/forwarding/'+draft.id+'/link',{shipmentId:job.id});await assert.rejects(f.request('/forwarding/'+draft.id+'/handoff',{requestId:randomUUID(),allBoxesConfirmed:true,handedToCarrier:true}),e=>e.code==='MAIL_SERVICE_PAYMENT_REQUIRED');const storageSales=[];for(const parcel of f.parcels){const {charge}=await f.service.preparePickup(parcel.id,{staff:'QA'});storageSales.push(await f.payCharge(charge));}await f.register.refund(storageSales[0].id,{requestId:randomUUID(),lines:[{lineId:storageSales[0].lines[0].id,quantity:1}],reason:'Synthetic storage refund'});await assert.rejects(f.request('/forwarding/'+draft.id+'/handoff',{requestId:randomUUID(),allBoxesConfirmed:true,handedToCarrier:true}),e=>e.code==='MAIL_SERVICE_PAYMENT_REQUIRED');assert.equal(f.service.snapshot().charges.some(row=>row.status==='payment_reversed'),true);assert.equal(f.service.publicState().receivedCount,2);const fresh=await f.service.preparePickup(f.parcels[0].id,{staff:'QA'});await f.payCharge(fresh.charge);const done=await f.request('/forwarding/'+draft.id+'/handoff',{requestId:randomUUID(),allBoxesConfirmed:true,handedToCarrier:true});assert.equal(done.body.forwarding.status,'forwarded');});
test('custody/authorization changes and staff expiry during source checks fail before handoff',async()=>{let expire=false;const f=await fixture({permissionCheck:async()=>{if(expire)throw Object.assign(Error('Sign in required'),{status:401});return {authenticated:true,name:'Current verified staff'};}}),draft=await f.draft(),job=await f.purchase(draft);await f.request('/forwarding/'+draft.id+'/link',{shipmentId:job.id});expire=true;await assert.rejects(f.request('/forwarding/'+draft.id+'/handoff',{requestId:randomUUID(),allBoxesConfirmed:true,handedToCarrier:true}),e=>e.status===401);assert.equal(f.service.publicState().receivedCount,2);expire=false;await f.raw.update(state=>state.leases[0].occupants.push('New authorized occupant'));assert.equal((await f.request('/forwarding/'+draft.id+'/handoff',{requestId:randomUUID(),allBoxesConfirmed:true,handedToCarrier:true})).body.code,'FORWARDING_DETAILS_CHANGED');});
test('a completed mail handoff with a lost extras save recovers without another release or fresh paid claim',async()=>{let fail=false;const rawExtras=await createMailServicesExtrasStore({memory:true}),wrapped={...rawExtras,update(mutator){return rawExtras.update(async state=>{const result=await mutator(state);if(fail&&state.forwarding.some(row=>row.status==='forwarded')){fail=false;throw Error('Synthetic lost extras save');}return result;});}},f=await fixture({extraStore:wrapped}),draft=await f.draft(),job=await f.purchase(draft);await f.request('/forwarding/'+draft.id+'/link',{shipmentId:job.id});const input={requestId:randomUUID(),allBoxesConfirmed:true,handedToCarrier:true};fail=true;await assert.rejects(f.request('/forwarding/'+draft.id+'/handoff',input),/lost extras save/);assert.equal(rawExtras.snapshot().forwarding[0].status,'linked');assert.equal(f.service.publicState().receivedCount,0);const events=f.service.snapshot().audit.length;const recovered=await f.request('/forwarding/'+draft.id);assert.equal(recovered.body.forwarding.status,'forwarded');assert.equal(f.service.snapshot().audit.length,events);});
test('pure backup cross-validator verifies original register/box/custody links and permits historical refunds only',async()=>{const f=await fixture(),draft=await f.draft(),job=await f.purchase(draft);await f.request('/forwarding/'+draft.id+'/link',{shipmentId:job.id});const bundle=()=>({extras:f.extras.snapshot(),mailServices:f.service.snapshot(),shipments:f.jobs,registerState:f.register.read()});assert.equal(validateMailServicesExtrasLinks(bundle()),true);await f.request('/forwarding/'+draft.id+'/handoff',{requestId:randomUUID(),allBoxesConfirmed:true,handedToCarrier:true});assert.equal(validateMailServicesExtrasLinks(bundle()),true);const lost=bundle();lost.extras.forwarding[0].status='linked';delete lost.extras.forwarding[0].handoff;assert.equal(validateMailServicesExtrasLinks(lost),true);const sale=f.register.sale(job.saleId);await f.register.refund(job.saleId,{requestId:randomUUID(),lines:[{lineId:sale.lines[0].id,quantity:1}],reason:'Synthetic historical refund after handoff'});assert.equal(validateMailServicesExtrasLinks(bundle()),true);for(const mutate of [b=>b.extras=undefined,b=>b.shipments=new Map(),b=>b.registerState.sales={},b=>b.extras.forwarding[0].link.saleId=randomUUID(),b=>b.mailServices.packages.pop()]){const bad=bundle();mutate(bad);assert.throws(()=>validateMailServicesExtrasLinks(bad),e=>e.code==='MAIL_EXTRAS_LINK_INVALID');}});
test('owner cancellation preserves custody and cannot undo a completed physical handoff',async()=>{const f=await fixture(),draft=await f.draft(),cancel=await f.request('/forwarding/'+draft.id+'/cancel',{reason:'Customer cancelled written instruction'});assert.equal(cancel.body.forwarding.status,'cancelled');assert.equal(f.service.publicState().receivedCount,2);assert.equal((await f.request('/forwarding/'+draft.id+'/prefill',{})).status,409);});
test('delegated forwarding cancellation cannot touch an existing paid shipment link', async () => {
  const f = await fixture();
  const draft = await f.draft();
  const job = await f.purchase(draft);
  const route = '/forwarding/' + draft.id;
  assert.equal((await f.request(route + '/link', {shipmentId: job.id})).status, 200);
  const custody = f.service.snapshot();
  const linked = f.extras.snapshot();
  const delegate = {
    ...f.session,
    managerUnlocked: false,
    delegatedTaskAssertNow: () => ({delegated: true, staff: 'Signed-in staff'}),
  };
  const input = {requestId: randomUUID(), reason: 'Customer requested cancellation'};
  const refusal = await f.request(route + '/cancel', input, {user: delegate});
  assert.equal(refusal.status, 403);
  assert.equal(refusal.body.code, 'FORWARDING_OWNER_REQUIRED');
  assert.deepEqual(f.extras.snapshot(), linked);
  assert.deepEqual(f.service.snapshot(), custody);
  assert.equal(f.register.sale(job.saleId).id, job.saleId);
  const cancelled = await f.request(route + '/cancel', input);
  assert.equal(cancelled.body.forwarding.status, 'cancelled');
  assert.equal(cancelled.body.forwarding.link.saleId, job.saleId);
});
test('a pending shipment link cannot reopen a forwarding draft cancelled on another register', async () => {
  let entered, release, hold = false;
  const waiting = new Promise(resolve => { entered = resolve; });
  const resume = new Promise(resolve => { release = resolve; });
  const f = await fixture({permissionCheck: async () => {
    if (hold) {
      entered();
      await resume;
    }
    return {authenticated: true, name: 'Linking employee'};
  }});
  const draft = await f.draft();
  const job = await f.purchase(draft);
  const route = '/forwarding/' + draft.id;
  hold = true;
  const pending = f.request(route + '/link', {shipmentId: job.id});
  await waiting;
  try {
    const user = {...f.session, managerUnlocked: false, delegatedTaskAssertNow: () => ({delegated: true, staff: 'Other employee'})};
    const cancelled = await f.request(route + '/cancel', {reason: 'Customer cancelled forwarding'}, {user});
    assert.equal(cancelled.body.forwarding.status, 'cancelled');
  } finally {
    release();
  }
  const linked = await pending;
  assert.equal(linked.body.code, 'FORWARDING_CLOSED');
  const saved = f.extras.snapshot().forwarding.find(row => row.id === draft.id);
  assert.equal(saved.status, 'cancelled');
  assert.equal(saved.link, draft.link);
  assert.equal(f.service.publicState().receivedCount, 2);
  assert.equal(f.register.sale(job.saleId).id, job.saleId);
});
test('protected extras persistence retains original notes and refuses tampered false-sent state',async t=>{const directory=await mkdtemp(path.join(tmpdir(),'shipsimple-mail-extras-'));t.after(async()=>{assert.ok(path.basename(directory).startsWith('shipsimple-mail-extras-'));await rm(directory,{recursive:true,force:true});});const key=randomBytes(32),cipher={id:'explicit-extras-test',encrypt:async text=>{const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(text),c.final(),c.getAuthTag()]).toString('base64');},decrypt:async value=>{const b=Buffer.from(value,'base64'),c=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));c.setAuthTag(b.subarray(-16));return Buffer.concat([c.update(b.subarray(12,-16)),c.final()]).toString('utf8');}};const raw=await createMailServicesExtrasStore({directory,cipher,restrictPermissions:false}),f=await fixture({extraStore:raw});await f.request('/reminder-notes',{requestId:randomUUID(),leaseId:f.leaseId,endDate:'2026-11-01',method:'other',outcome:'note',note:'PRIVATE SYNTHETIC REMINDER',followUpDate:''});const filename=path.join(directory,'state.protected.json'),bytes=await readFile(filename,'utf8');assert.equal(bytes.includes('PRIVATE SYNTHETIC'),false);const reopened=await createMailServicesExtrasStore({directory,cipher,restrictPermissions:false});assert.equal(reopened.snapshot().reminderNotes.length,1);const envelope=JSON.parse(bytes),snapshot=JSON.parse(await cipher.decrypt(envelope.ciphertext));snapshot.reminderNotes[0].sentAt=NOW;envelope.ciphertext=await cipher.encrypt(JSON.stringify(snapshot));await writeFile(filename,JSON.stringify(envelope));await assert.rejects(createMailServicesExtrasStore({directory,cipher,restrictPermissions:false}),e=>e.code==='MAIL_EXTRAS_STORAGE_UNAVAILABLE');});
test('queued postage, storage and rental refunds during awaited authorization cannot release any parcel',async()=>{for(const kind of ['postage','storage','rental']){let gated=false,enteredResolve,releaseResolve;const entered=new Promise(resolve=>enteredResolve=resolve),release=new Promise(resolve=>releaseResolve=resolve),f=await fixture({storageCents:kind==='storage'?200:0,monthCents:kind==='rental'?3000:0,permissionCheck:async()=>{if(gated){enteredResolve();await release;}return {authenticated:true,name:'Verified synthetic staff'};}});let storageSale;if(kind==='storage')for(const parcel of f.parcels){const {charge}=await f.service.preparePickup(parcel.id,{staff:'QA'});const sale=await f.payCharge(charge);storageSale??=sale;}const draft=await f.draft(),job=await f.purchase(draft);await f.request('/forwarding/'+draft.id+'/link',{shipmentId:job.id});gated=true;const pending=f.request('/forwarding/'+draft.id+'/handoff',{requestId:randomUUID(),allBoxesConfirmed:true,handedToCarrier:true});await entered;const saleId=kind==='postage'?job.saleId:kind==='storage'?storageSale.id:f.service.snapshot().charges.find(charge=>charge.kind==='rental').saleId,sale=f.register.sale(saleId);await f.register.refund(saleId,{requestId:randomUUID(),lines:[{lineId:sale.lines[0].id,quantity:1}],reason:'Synthetic queued '+kind+' refund'});releaseResolve();let rejected=false;try{const result=await pending;rejected=result.status>=400;}catch(error){rejected=error.status>=400;}assert.equal(rejected,true,kind);assert.equal(f.service.publicState().receivedCount,2,kind);assert.equal(f.service.snapshot().audit.some(event=>event.action==='package_forwarded'),false,kind);}});
test('synchronous final money guard catches postage refunded after an earlier async proof returned',async()=>{let refundAfterRead=false;const f=await fixture({sourceCheck:async(args,{jobs,register,store})=>{const job=jobs.get(args.shipmentId),result=await verifyForwardingPayment({job,origin:args.origin,settings:store.read().settings,register});if(refundAfterRead){refundAfterRead=false;const sale=register.sale(job.saleId);await register.refund(job.saleId,{requestId:randomUUID(),lines:[{lineId:sale.lines[0].id,quantity:1}],reason:'Synthetic refund after proof read'});}return result;}}),draft=await f.draft(),job=await f.purchase(draft);await f.request('/forwarding/'+draft.id+'/link',{shipmentId:job.id});refundAfterRead=true;await assert.rejects(f.request('/forwarding/'+draft.id+'/handoff',{requestId:randomUUID(),allBoxesConfirmed:true,handedToCarrier:true}),e=>e.status===409);assert.equal(f.service.publicState().receivedCount,2);assert.equal(JSON.stringify(f.extras.snapshot()).includes('assertPaymentsCurrent'),false);});
test('a changed voided job during authorization is reloaded and cannot release its incoming group',async()=>{let gated=false,enteredResolve,releaseResolve;const entered=new Promise(resolve=>enteredResolve=resolve),release=new Promise(resolve=>releaseResolve=resolve),f=await fixture({permissionCheck:async()=>{if(gated){enteredResolve();await release;}return {authenticated:true,name:'Verified synthetic staff'};}}),draft=await f.draft(),job=await f.purchase(draft);await f.request('/forwarding/'+draft.id+'/link',{shipmentId:job.id});gated=true;const pending=f.request('/forwarding/'+draft.id+'/handoff',{requestId:randomUUID(),allBoxesConfirmed:true,handedToCarrier:true});await entered;f.jobs.set(job.id,{...job,status:'voided'});releaseResolve();await assert.rejects(pending,e=>e.status===409);assert.equal(f.service.publicState().receivedCount,2);});
test('an asynchronous final guard is rejected and never serialized as payment evidence',async()=>{const f=await fixture({sourceCheck:async(args,{jobs,register,store})=>({...await verifyForwardingPayment({job:jobs.get(args.shipmentId),origin:args.origin,settings:store.read().settings,register}),assertPaymentsCurrent:async()=>true})}),draft=await f.draft(),job=await f.purchase(draft);await f.request('/forwarding/'+draft.id+'/link',{shipmentId:job.id});await assert.rejects(f.request('/forwarding/'+draft.id+'/handoff',{requestId:randomUUID(),allBoxesConfirmed:true,handedToCarrier:true}),e=>e.code==='FORWARDING_CHECKS_REQUIRED');assert.equal(f.service.publicState().receivedCount,2);assert.equal(JSON.stringify(f.extras.snapshot()).includes('assertPaymentsCurrent'),false);});
test('synchronous final staff check catches access ending during async source validation',async()=>{let expire=false;const f=await fixture({sourceCheck:async(args,{jobs,register,store})=>{const result=await verifyForwardingPayment({job:jobs.get(args.shipmentId),origin:args.origin,settings:store.read().settings,register});if(expire)f.session.counterPermissionCheckNow=()=>{throw Object.assign(Error('Synthetic staff expired'),{status:401});};return result;}}),draft=await f.draft(),job=await f.purchase(draft);await f.request('/forwarding/'+draft.id+'/link',{shipmentId:job.id});expire=true;await assert.rejects(f.request('/forwarding/'+draft.id+'/handoff',{requestId:randomUUID(),allBoxesConfirmed:true,handedToCarrier:true}),e=>e.status===401);assert.equal(f.service.publicState().receivedCount,2);});
test('website forwarding backup links retain the original canonical source and fulfilled job, including historical refunds',async()=>{const f=await fixture(),draft=await f.draft(),manualId=randomUUID(),recipientContact={name:draft.destination.name,phone:draft.destination.phone,email:draft.destination.email,company:''},raw={origin:'95354',destination:'95814',country:'US',weightLb:'2',weightOz:'0',length:'12',width:'9',height:'6',shipDate:'2026-10-27',addressType:'residential',packaging:'own',signature:'none',declaredValue:'',destinationStreet:'900 Synthetic Avenue',destinationStreet2:'Apt 2',destinationCity:'Sacramento',destinationState:'CA',sender:draft.sender,recipientContact,packages:[{weightLb:'2',weightOz:'0',length:'12',width:'9',height:'6',declaredValue:''},{weightLb:'5',weightOz:'4',length:'14',width:'10',height:'8',declaredValue:''}]},input={manualId,carrier:'ups',serviceName:'UPS Ground',carrierCostCents:1000,shipment:raw,allBoxesConfirmed:true};let cart=await f.register.createCart({requestId:randomUUID()});cart=await f.register.addManualShipping(cart.id,{requestId:randomUUID(),expectedRevision:0,...input});const sale=await f.register.pay(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,tenderType:'cash',tenderedCents:1200}),proof=await f.register.verifyPaidManualShipment({...input,saleId:sale.id}),job={id:randomUUID(),createdAt:new Date(NOW+1).toISOString(),status:'external_completed',carrier:'ups',serviceName:'UPS Ground',saleId:sale.id,receiptNumber:sale.receiptNumber,paymentSource:'shipsimple_register',manualShippingId:manualId,customerTotalCents:1200,staffReportedCarrierCostCents:1000,packingLines:[],shipment:raw,recipientContact,packageCount:2,packages:[{sequenceNumber:1,trackingNumber:'SYNTHETIC-WEBSITE-1'},{sequenceNumber:2,trackingNumber:'SYNTHETIC-WEBSITE-2'}],labels:[],externalCompletionConfirmed:true};await f.register.reservePaidManualShipment(job.id,proof);await f.register.completePaidManualShipment(job.id,proof);f.jobs.set(job.id,job);const linked=await f.request('/forwarding/'+draft.id+'/link',{shipmentId:job.id});assert.equal(linked.status,200,linked.body.error);const done=await f.request('/forwarding/'+draft.id+'/handoff',{requestId:randomUUID(),allBoxesConfirmed:true,handedToCarrier:true});assert.equal(done.status,200,done.body.error);const bundle=()=>({extras:f.extras.snapshot(),mailServices:f.service.snapshot(),shipments:f.jobs,registerState:f.register.read()});assert.equal(validateMailServicesExtrasLinks(bundle()),true);const changed=bundle();changed.registerState.fulfillments[manualId].fulfilledJobId=randomUUID();assert.throws(()=>validateMailServicesExtrasLinks(changed),e=>e.code==='MAIL_EXTRAS_LINK_INVALID');await f.register.refund(sale.id,{requestId:randomUUID(),lines:[{lineId:sale.lines[0].id,quantity:1}],reason:'Synthetic historical website refund'});assert.equal(validateMailServicesExtrasLinks(bundle()),true);});
