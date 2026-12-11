import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createMailbox218Fixture} from './register218-mailbox-fixture.mjs';
import {linkCurrentRentalPayments} from '../dist/mail-services-ui.mjs';
import {rentalPeriod,rentalReview} from '../dist/mailbox-rental.mjs';

test('an intake keeps its original tenant across retries and refuses a reassigned mailbox', async t => {
  const f = await setup(t), [clerk, owner] = f.clients;
  await owner.ok('/api/unlock', {pin:f.metadata.ownerPin});
  const {ratePlan} = await owner.ok('/api/mail-services/rate-plans', {
    name:'Synthetic complimentary month',size:'Small',periodUnit:'months',periodCount:1,
    amountCents:0,enabled:true,staff:'QA',
  });
  const rent = name => owner.ok('/api/mail-services/leases', {
    ...rental(f), ratePlanId:ratePlan.id, customer:{name,email:name+'@example.test'},
  });
  const {lease} = await rent('Alpha');
  const route = '/api/mail-services/packages';
  const intake = {
    requestId:randomUUID(),kind:'mailbox',mailboxId:f.metadata.boxId,expectedLeaseId:lease.id,
    customerName:'Alpha',carrier:'ups',trackingNumber:'SYNTHETIC-FIRST',shelf:'C1',
  };
  const original = (await clerk.ok(route,intake)).package;
  await clerk.ok(route+'/'+original.id+'/pickup', {
    requestId:randomUUID(),pickedUpBy:'Alpha',identityChecked:true,
  });
  await owner.ok('/api/mail-services/leases/'+lease.id+'/close',{reason:'Synthetic reassignment'});
  const replacement = (await rent('Beta')).lease;
  const before = f.mailStore.snapshot();
  const retry = (await clerk.ok(route,intake)).package;
  assert.equal(retry.id,original.id);
  assert.equal(retry.leaseId,lease.id);
  const changed = await clerk.call(route,{...intake,expectedLeaseId:replacement.id});
  assert.equal(changed.body.code,'MAIL_SERVICE_REQUEST_CHANGED');
  const next = {...intake,requestId:randomUUID(),trackingNumber:'SYNTHETIC-NEXT'};
  for (const expectedLeaseId of [lease.id,undefined]) {
    const rejected = await clerk.call(route,{...next,expectedLeaseId});
    assert.equal(rejected.status,409);
    assert.equal(rejected.body.code,'MAILBOX_RENTAL_CHANGED');
  }
  assert.deepEqual(f.mailStore.snapshot(),before);
  const saved = (await clerk.ok(route,{...next,expectedLeaseId:replacement.id,customerName:'Beta'})).package;
  assert.equal(saved.customerName,'Beta');
  assert.equal(saved.leaseId,replacement.id);
});

test('a revised plan requires a fresh price review for new rentals and renewals', async t => {
  const f = await setup(t), [clerk, owner] = f.clients;
  await owner.ok('/api/unlock',{pin:f.metadata.ownerPin});
  const update = async amountCents => (await owner.ok('/api/mail-services/rate-plans', {
    id:f.metadata.planId,name:'Small monthly',size:'Small',periodUnit:'months',periodCount:1,
    amountCents,enabled:true,staff:'QA',
  })).ratePlan;
  const route = '/api/mail-services/leases';
  const startDate = '2026-12-11', prorateUntilDate = '2026-12-21';
  const review = plan => rentalReview(plan,rentalPeriod(plan,startDate,prorateUntilDate));
  const original = await update(3100);
  const first = {...rental(f),startDate,prorateUntilDate,expectedPeriod:review(original)};
  assert.equal(first.expectedPeriod.amountCents,1000);
  const revised = await update(6200), before = f.mailStore.snapshot();
  const stale = await clerk.call(route,first);
  assert.equal(stale.body.code,'RENTAL_PRICE_CHANGED');
  assert.equal(stale.status,409);
  assert.deepEqual(f.mailStore.snapshot(),before);
  const accepted = {...first,expectedPeriod:review(revised)};
  const {charge,lease} = await clerk.ok(route,accepted);
  assert.equal(charge.amountCents,2000);
  const cart = await sourceCart(clerk,charge.id);
  await clerk.ok('/api/register/carts/'+cart.id+'/pay',{
    requestId:randomUUID(),expectedRevision:cart.revision,tenderedCents:2000,
  });
  const detail = await clerk.ok(route+'/'+lease.id);
  await linkCurrentRentalPayments((path,payload)=>clerk.ok(path,payload),detail,'QA');
  const renewal = {
    requestId:randomUUID(),ratePlanId:revised.id,startDate:prorateUntilDate,
    expectedPeriod:rentalReview(revised,rentalPeriod(revised,prorateUntilDate)),
  };
  const changed = await update(3100), after = f.mailStore.snapshot();
  assert.equal((await clerk.ok(route,accepted)).charge.id,charge.id);
  const renew = route+'/'+lease.id+'/renew';
  assert.equal((await clerk.call(renew,renewal)).body.code,'RENTAL_PRICE_CHANGED');
  assert.deepEqual(f.mailStore.snapshot(),after);
  renewal.expectedPeriod = rentalReview(changed,rentalPeriod(changed,prorateUntilDate));
  const fresh = await clerk.ok(renew,renewal);
  assert.equal(fresh.charge.amountCents,3100);
  await update(6200);
  assert.equal((await clerk.ok(renew,renewal)).charge.id,fresh.charge.id);
});
function client(origin){const cookies=new Map();let csrf;return {async call(route,payload){const r=await fetch(origin+route,{method:payload===undefined?'GET':'POST',headers:{cookie:[...cookies].map(([k,v])=>k+'='+v).join('; '),...(payload===undefined?{}:{origin,'content-type':'application/json','x-csrf-token':csrf})},...(payload===undefined?{}:{body:JSON.stringify(payload)})});for(const raw of r.headers.getSetCookie()){const pair=raw.split(';')[0],at=pair.indexOf('=');cookies.set(pair.slice(0,at),pair.slice(at+1));}const body=await r.json();if(route==='/api/session')csrf=body.csrfToken;return {status:r.status,body};},async ok(route,payload){const r=await this.call(route,payload);assert.equal(r.status,200,route+' '+JSON.stringify(r.body));return r.body;}};}
async function setup(t){const f=await createMailbox218Fixture();t.after(()=>f.close());const clients=f.nodes.map(n=>client(n.origin));for(const[c,i]of clients.map((c,i)=>[c,i])){await c.ok('/api/session');assert.equal((await c.call('/api/mail-services')).status,401);await c.ok('/api/staff/sign-in',{staffId:f.metadata.people[i].id,pin:f.metadata.people[i].pin});await c.ok('/api/register/till/open',{requestId:randomUUID(),openingCashCents:1000*(i+1)});}return {...f,clients};}
const rental=f=>({requestId:randomUUID(),staff:'Forged legacy operator',mailboxId:f.metadata.boxId,ratePlanId:f.metadata.planId,startDate:'2026-10-30',customer:{name:'SYNTHETIC shared tenant',phone:'2095550123',email:'tenant@example.test',address:'901 Synthetic Street'},occupants:[],authorizedPickup:[],authorizationConfirmed:true});
async function sourceCart(client,sourceId){let cart=await client.ok('/api/register/carts',{requestId:randomUUID()});return client.ok('/api/register/carts/'+cart.id+'/source',{requestId:randomUUID(),expectedRevision:cart.revision,sourceType:'mail-services',sourceId});}
test('mailbox rent and renewal keep exact charge across three registers, correct completing actor and separate drawers',async t=>{
 const f=await setup(t),[a,b,c]=f.clients,created=await a.ok('/api/mail-services/leases',rental(f)),lease=created.lease,charge=created.charge||created.charges?.[0]||f.mailStore.snapshot().charges[0];
 assert.equal(lease.events[0].staff,'Sample Alex');assert.equal((await b.ok('/api/mail-services')).mailboxes.find(box=>box.id===f.metadata.boxId).occupancy,'reserved');
 let cart=await sourceCart(a,charge.id);const original=structuredClone(cart),route='/api/register/carts/'+cart.id;
 await a.ok('/api/staff/sign-out',{});assert.equal((await a.call(route+'/pay',{requestId:randomUUID(),expectedRevision:cart.revision,tenderedCents:1200})).status,401);await a.ok('/api/staff/sign-in',{staffId:f.metadata.people[2].id,pin:f.metadata.people[2].pin});assert.deepEqual((await a.ok(route)).lines,original.lines);
 cart=await b.ok(route+'/resume',{requestId:randomUUID(),expectedRevision:cart.revision});assert.deepEqual(cart.lines,original.lines);assert.equal(cart.totalCents,1200);assert.equal((await a.call(route)).body.code,'REGISTER_CART_OTHER_STATION');
 const request={requestId:randomUUID(),expectedRevision:cart.revision,tenderedCents:2000},sale=await b.ok(route+'/pay',request);assert.equal((await b.ok(route+'/pay',request)).id,sale.id);assert.equal(sale.actor.staffId,f.metadata.people[1].id);assert.equal(sale.stationId,f.nodes[1].id);assert.equal(sale.changeCents,800);
 await b.ok('/api/mail-services/charges/'+charge.id+'/confirm-payment',{saleId:sale.id,staff:'Forged legacy operator'});let detail=await c.ok('/api/mail-services/leases/'+lease.id);assert.equal(detail.lease.status,'active');assert.equal(detail.charges[0].saleId,sale.id);assert.equal(detail.lease.events.find(e=>e.action==='charge_paid_from_register').staff,'Sample Blair');
 const beforeEnd=detail.lease.endDate,renew=await c.ok('/api/mail-services/leases/'+lease.id+'/renew',{requestId:randomUUID(),ratePlanId:f.metadata.planId,staff:'Wrong actor'}),renewCharge=renew.charge||f.mailStore.snapshot().charges.find(r=>r.kind==='renewal');cart=await sourceCart(c,renewCharge.id);let moved=await a.ok('/api/register/carts/'+cart.id+'/resume',{requestId:randomUUID(),expectedRevision:cart.revision});const renewalSale=await a.ok('/api/register/carts/'+cart.id+'/pay',{requestId:randomUUID(),expectedRevision:moved.revision,tenderedCents:1200});assert.equal(renewalSale.actor.staffId,f.metadata.people[2].id);await a.ok('/api/mail-services/charges/'+renewCharge.id+'/confirm-payment',{saleId:renewalSale.id,staff:'Wrong actor'});detail=await b.ok('/api/mail-services/leases/'+lease.id);assert.ok(detail.lease.endDate>beforeEnd);assert.equal(detail.lease.events.findLast(e=>e.action==='charge_paid_from_register').staff,'Sample Casey');
 const drawers=await Promise.all(f.clients.map(c=>c.ok('/api/register/till')));assert.deepEqual(drawers.map(d=>d.current.expectedCashCents),[2200,3200,3000]);assert.equal((await c.ok('/api/register/sales')).sales.length,2);assert.equal(f.mailStore.snapshot().charges.length,2);assert.deepEqual(f.effects,{external:0,devices:0,email:0});assert.equal(f.staffStore.snapshot().shifts.length,0);
});
test('simultaneous mailbox reservation has one canonical rental and one charge',async t=>{
 const f=await setup(t),[a,b]=f.clients,payload=rental(f),replies=await Promise.all([a.call('/api/mail-services/leases',payload),b.call('/api/mail-services/leases',{...payload,requestId:randomUUID(),customer:{...payload.customer,name:'SYNTHETIC competing tenant'}})]);assert.equal(replies.filter(r=>r.status===200).length,1);assert.equal(replies.filter(r=>r.status===400&&r.body.code==='MAILBOX_UNAVAILABLE').length,1);assert.equal(f.mailStore.snapshot().leases.length,1);assert.equal(f.mailStore.snapshot().charges.length,1);assert.equal(Object.keys(f.register.read().sales).length,0);assert.deepEqual(f.effects,{external:0,devices:0,email:0});
});
test('package receive and pickup after employee switch record current employee without changing another drawer',async t=>{
 const f=await setup(t),[a,b,c]=f.clients,record=(await a.ok('/api/mail-services/packages',{requestId:randomUUID(),staff:'Spoof',trackingNumber:'SYNTHETIC-MAILBOX218',carrier:'ups',kind:'hold',customerName:'SYNTHETIC pickup customer',customerPhone:'2095550100',shelf:'A1',authorizedPickup:[]})).package;assert.equal(record.events[0].staff,'Sample Alex');assert.equal((await c.ok('/api/mail-services/packages/'+record.id)).package.id,record.id);await b.ok('/api/staff/sign-out',{});await b.ok('/api/staff/sign-in',{staffId:f.metadata.people[2].id,pin:f.metadata.people[2].pin});const done=(await b.ok('/api/mail-services/packages/'+record.id+'/pickup',{requestId:randomUUID(),staff:'Spoof',pickedUpBy:'SYNTHETIC pickup customer',identityChecked:true})).package;assert.equal(done.pickup.staff,'Sample Casey');assert.equal((await a.ok('/api/mail-services/packages/'+record.id)).package.status,'picked_up');assert.equal((await c.ok('/api/mail-services')).summary.receivedCount,0);assert.deepEqual((await Promise.all(f.clients.map(client=>client.ok('/api/register/till')))).map(d=>d.current.expectedCashCents),[1000,2000,3000]);assert.deepEqual(f.effects,{external:0,devices:0,email:0});
});
test('opening a moved rental links one exact existing receipt even with two simultaneous viewers',async t=>{
 const f=await setup(t),[a,b,c]=f.clients,created=await a.ok('/api/mail-services/leases',rental(f));let cart=await sourceCart(a,created.charge.id),route='/api/register/carts/'+cart.id;cart=await b.ok(route+'/resume',{requestId:randomUUID(),expectedRevision:cart.revision});const sale=await b.ok(route+'/pay',{requestId:randomUUID(),expectedRevision:cart.revision,tenderedCents:1200}),detail=await a.ok('/api/mail-services/leases/'+created.lease.id),adapter=client=>async(path,payload)=>client.ok(path,payload);
 assert.deepEqual(await Promise.all([linkCurrentRentalPayments(adapter(b),detail,'Spoof'),linkCurrentRentalPayments(adapter(c),detail,'Spoof')]),[true,true]);const saved=f.mailStore.snapshot();assert.equal(saved.leases[0].status,'active');assert.equal(saved.charges[0].saleId,sale.id);assert.equal(saved.leases[0].events.filter(e=>e.action==='charge_paid_from_register').length,1);assert.ok(['Sample Blair','Sample Casey'].includes(saved.leases[0].events.find(e=>e.action==='charge_paid_from_register').staff));assert.equal(Object.keys(f.register.read().sales).length,1);assert.equal(Object.keys(f.register.read().carts).length,1);
});
test('automatic rental linking refuses a refunded source and keeps an accepted source protected from closure',async t=>{
 const f=await setup(t),[a,b]=f.clients,created=await a.ok('/api/mail-services/leases',rental(f));let cart=await sourceCart(a,created.charge.id);const sale=await a.ok('/api/register/carts/'+cart.id+'/pay',{requestId:randomUUID(),expectedRevision:cart.revision,tenderedCents:1200}),detail=await a.ok('/api/mail-services/leases/'+created.lease.id);await a.ok('/api/unlock',{pin:f.metadata.ownerPin});await a.ok('/api/register/sales/'+sale.id+'/refunds',{requestId:randomUUID(),lines:[{lineId:sale.lines[0].id,quantity:1}],reason:'Synthetic source refunded before rental linking'});let posts=0;const api=async(path,payload)=>{if(payload)posts++;return b.ok(path,payload);};assert.equal(await linkCurrentRentalPayments(api,detail,'Spoof'),false);assert.equal(posts,0);assert.equal(f.mailStore.snapshot().leases[0].status,'pending_payment');assert.equal(f.mailStore.snapshot().charges[0].status,'pending');
 const next=await b.ok('/api/mail-services/leases',{...rental(f),mailboxId:f.metadata.otherBoxId});cart=await sourceCart(b,next.charge.id);const nextSale=await b.ok('/api/register/carts/'+cart.id+'/pay',{requestId:randomUUID(),expectedRevision:cart.revision,tenderedCents:1200}),stale=await b.ok('/api/mail-services/leases/'+next.lease.id);let closureReviewed=false;const changed=async(path,payload)=>{if(payload&&!closureReviewed){closureReviewed=true;const refused=await a.call('/api/mail-services/leases/'+next.lease.id+'/close',{staff:'Spoof',reason:'Synthetic conflicting closure before original linking'});assert.equal(refused.status,409);assert.equal(refused.body.code,'MAIL_SERVICE_SOURCE_HAS_RECEIPT');assert.equal(f.mailStore.snapshot().charges.find(c=>c.id===next.charge.id).status,'pending');}const result=await b.call(path,payload);if(result.status!==200)throw Object.assign(Error(result.body.error),{code:result.body.code});return result.body;};assert.equal(await linkCurrentRentalPayments(changed,stale,'Spoof'),true);assert.equal(closureReviewed,true);const saved=f.mailStore.snapshot();assert.equal(saved.leases.find(l=>l.id===next.lease.id).status,'active');assert.equal(saved.charges.find(c=>c.id===next.charge.id).status,'paid');assert.equal(saved.charges.find(c=>c.id===next.charge.id).saleId,nextSale.id);assert.equal(saved.leases.find(l=>l.id===next.lease.id).events.filter(e=>e.action==='charge_paid_from_register').length,1);assert.equal(Object.keys(f.register.read().sales).length,2);assert.equal(Object.keys(f.register.read().refunds).length,1);assert.ok(f.register.read().sales[nextSale.id]);assert.deepEqual(f.effects,{external:0,devices:0,email:0});
});


test('an original unpaid rental can still close without taking payment or changing a drawer',async t=>{
 const f=await setup(t),[a,b]=f.clients,created=await a.ok('/api/mail-services/leases',rental(f)),detail=await b.ok('/api/mail-services/leases/'+created.lease.id);await a.ok('/api/unlock',{pin:f.metadata.ownerPin});const closed=await a.ok('/api/mail-services/leases/'+created.lease.id+'/close',{reason:'Synthetic never-paid rental cancellation'});assert.equal(closed.lease.status,'closed');let posts=0;assert.equal(await linkCurrentRentalPayments(async(path,payload)=>{if(payload)posts++;return b.ok(path,payload);},detail,'Spoof'),false);assert.equal(posts,0);const saved=f.mailStore.snapshot();assert.equal(saved.charges.find(c=>c.id===created.charge.id).status,'superseded');assert.equal(Object.keys(f.register.read().sales).length,0);assert.equal(Object.keys(f.register.read().refunds).length,0);assert.deepEqual((await Promise.all(f.clients.map(c=>c.ok('/api/register/till')))).map(row=>row.current.expectedCashCents),[1000,2000,3000]);assert.deepEqual(f.effects,{external:0,devices:0,email:0});
});
