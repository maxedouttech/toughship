import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStaffService,validateStaffSnapshot} from '../lib/staff.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {PRIMARY_STATION_ID, SECONDARY_STATION_ID} from '../lib/station-context.mjs';
import {validateRegisterState} from '../lib/register.mjs';
import {staffPermission} from '../lib/staff-permissions.mjs';
import {employeeRequestScope} from '../lib/employee-request-scope.mjs';
import {validateActionApprovalLinks,validateActionApprovalLinksReader} from '../lib/action-approvals.mjs';
import {isReadOnlyBusinessRequest,continuityRequestEffects,storeNetworkChangeDomains} from '../lib/business-route-effects.mjs';
import {createInventoryPurchasingApi} from '../lib/inventory-purchasing-api.mjs';
import {createInventoryPurchasingStore} from '../lib/inventory-purchasing-store.mjs';
import {createRegisterApi} from '../lib/register-api.mjs';
import {createRegisterRefundRequest} from '../dist/register-refund-request.mjs';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
const own=value=>({requestId:randomUUID(),...value});
export async function permissionFixture(){let tick=Date.now();const storage=await createStaffStore({memory:true}),owner={managerUnlocked:true,managerLeaseId:'ORIGINAL-OWNER-LEASE',expiresAt:tick+86400000},service=createStaffService(storage,{now:()=>tick});const add=(name,role='counter',permissions)=>service.savePerson(owner,own({name,role,active:true,pin:'123456',...(permissions?{permissions}:{})}));const counter=await add('Synthetic Counter'),lead=await add('Synthetic Lead','supervisor');await service.configure(owner,own({enabled:true,autoLockMinutes:0,expectedRevision:0}));const policy=limits=>service.configurePermissions(owner,own({enabled:true,confirmed:true,expectedRevision:storage.read().settings.revision,refundApprovalAboveCents:0,discountApprovalAboveCents:0,...limits}));const sign=async person=>{const session={managerUnlocked:false,expiresAt:tick+86400000};await service.signIn(session,{staffId:person.id,pin:'123456'});session.counterPermissionCheck=async permission=>service.authorize(session,permission);session.counterPermissionCheckNow=permission=>service.authorize(session,permission,{touch:false});session.businessPolicyNow=service.permissionPolicyNow;session.approverNow=service.approverNow;session.verifyBusinessApprover=payload=>service.verifyApprover(session,payload);return session;};return {storage,owner,service,add,counter,lead,policy,sign,advance:ms=>tick+=ms,now:()=>tick};}
async function financialFixture(){const f=await permissionFixture();await f.policy();const session=await f.sign(f.counter),register=await createRegisterStore({memory:true,now:f.now});await register.configure(own({expectedRevision:0,taxRules:Object.fromEntries(['products','packing','services','postage'].map(k=>[k,{exempt:true}]))}));const item={id:randomUUID(),name:'Synthetic Item',category:'products',unitPriceCents:1000,unitCostCents:77,trackStock:true,stockQuantity:10,reorderPoint:0,active:true};await register.saveCatalog(own({expectedRevision:0,items:[item]}));let cart=await register.createCart(own({}),session);cart=await register.addItem(cart.id,own({expectedRevision:cart.revision,itemId:item.id,quantity:2}),session);return {...f,session,register,item,cart};}
const discount=f=>own({expectedRevision:f.cart.revision,unitDiscountCents:100,reason:'Synthetic reviewed discount'});

test('disconnected registers reject reads synchronously and writes through the payment promise', async () => {
  const {register, session, cart} = await financialFixture();
  const before = register.read();
  session.stationAuthorizationCheckNow = () => false;
  assert.throws(() => register.cart(cart.id, session), {code: 'STATION_REVOKED'});
  assert.throws(() => register.report({}, session), {code: 'STATION_REVOKED'});
  const payment = register.pay(cart.id, own({expectedRevision: cart.revision, tenderedCents: 2000}), session);
  await assert.rejects(payment, {code: 'STATION_REVOKED'});
  assert.deepEqual(register.read(), before);
});

test('provider reconciliation requires owner authority only for recovery and keeps the original rejection', async () => {
  const {register, cart} = await financialFixture();
  const before = register.read();
  const denied = new Error('Access revoked before payment reconciliation');
  const requests = [];
  const session = {
    counterPermissionCheckNow(permission) {
      requests.push(permission);
      throw denied;
    }
  };
  for (const reconcile of [register.reconcileSquare, register.reconcileStripe]) {
    const attemptId = randomUUID();
    await assert.rejects(reconcile(cart.id, attemptId, {}, session), error => error === denied);
    await assert.rejects(reconcile(cart.id, attemptId, {}, session, {recover: true}), error => error === denied);
  }
  assert.deepEqual(requests, ['counter', 'owner', 'counter', 'owner']);
  assert.deepEqual(register.read(), before);
});

test('opening, closing and settling a drawer recheck permissions on retries and retain the station', async () => {
  const f = await financialFixture();
  const {register} = f;
  const lead = Object.assign(await f.sign(f.lead), {
    stationId: SECONDARY_STATION_ID, stationName: 'Back counter', sharedStore: true
  });
  const clerk = Object.assign(f.session, {
    stationId: lead.stationId, stationName: lead.stationName, sharedStore: true
  });
  const opening = own({openingCashCents: 2500});
  const shift = await register.openTill(opening, lead);
  const closing = own({shiftId: shift.id, countedCashCents: 2500});
  const close = await register.closeTill(closing, lead);
  const count = own({openingCashCents: 2500, countedCashCents: 2500});
  const {settle} = register;
  const settlement = await settle(count, lead);
  const saved = register.read();
  assert.equal(settlement.differenceCents, 0);
  for (const [save, request, result] of [
    [register.openTill, opening, shift],
    [register.closeTill, closing, close],
    [settle, count, settlement]
  ]) {
    assert.equal(result.stationId, SECONDARY_STATION_ID);
    assert.equal(result.actor.staffId, f.lead.id);
    await assert.rejects(save(request, clerk), {code: 'STAFF_PERMISSION_DENIED'});
    assert.deepEqual(await save(request, lead), result);
  }
  assert.deepEqual(register.read(), saved);
});

test('drawer cash uses the signed-in employee and register on new movements and retries', async () => {
  const f = await financialFixture();
  const front = {stationId: PRIMARY_STATION_ID, stationName: 'Front counter', sharedStore: true};
  const back = {stationId: SECONDARY_STATION_ID, stationName: 'Back counter', sharedStore: true};
  const frontLead = Object.assign(await f.sign(f.lead), front);
  const backPerson = await f.add('Synthetic Back Lead', 'supervisor');
  const backLead = Object.assign(await f.sign(backPerson), back);
  const frontCashier = Object.assign(f.session, front);
  const {register} = f;
  const frontTill = await register.openTill(own({openingCashCents: 1500}), frontLead);
  const backTill = await register.openTill(own({openingCashCents: 5000}), backLead);
  const sale = await register.pay(f.cart.id, own({expectedRevision: f.cart.revision, tenderedCents: 2000}), frontCashier);
  const savedSale = register.read().sales[sale.id];
  assert.equal(savedSale.actor.staffId, f.counter.id);
  assert.equal(savedSale.stationId, front.stationId);
  assert.equal(savedSale.shiftId, frontTill.id);

  const request = own({shiftId: backTill.id, direction: 'out', amountCents: 300, reason: 'Bank deposit'});
  const backCashier = Object.assign(await f.sign(f.counter), back);
  await assert.rejects(register.moveCash(request, backCashier), {code: 'STAFF_PERMISSION_DENIED'});
  const movement = await register.moveCash(request, backLead);
  assert.equal(movement.actor.staffId, backPerson.id);
  assert.equal(movement.stationId, back.stationId);
  assert.equal(movement.shiftId, backTill.id);
  assert.deepEqual(await register.moveCash(request, backLead), movement);
  await assert.rejects(register.moveCash(request, backCashier), {code: 'STAFF_PERMISSION_DENIED'});
  await assert.rejects(register.moveCash(request, frontLead), {code: 'REGISTER_OTHER_STATION'});
  assert.deepEqual(Object.keys(register.read().cashMovements), [movement.id]);
  assert.deepEqual(register.read().sales[sale.id], savedSale);
  assert.equal(register.till({}, frontLead).current.expectedCashCents, 3500);
  assert.equal(register.till({}, backLead).current.expectedCashCents, 4700);
});

test('changing the signed-in employee or disconnecting the register during a cash movement preserves the drawer', async () => {
  const f = await financialFixture();
  const nextLead = await f.add('Synthetic Relief Lead', 'supervisor');
  let connected = true;
  const session = Object.assign(await f.sign(f.lead), {
    stationId: SECONDARY_STATION_ID, stationName: 'Back counter', sharedStore: true,
    stationAuthorizationCheckNow: () => connected
  });
  const shift = await f.register.openTill(own({openingCashCents: 5000}), session);
  const before = f.register.read();
  const authorize = session.counterPermissionCheck;
  for (const change of ['switch employee', 'disconnect register']) {
    const entered = Promise.withResolvers();
    const release = Promise.withResolvers();
    session.counterPermissionCheck = async permission => {
      const actor = await authorize(permission);
      entered.resolve();
      await release.promise;
      return actor;
    };
    const request = own({shiftId: shift.id, direction: 'in', amountCents: 400, reason: 'Extra change'});
    const movement = f.register.moveCash(request, session);
    await entered.promise;
    try {
      if (change === 'switch employee') await f.service.signIn(session, {staffId: nextLead.id, pin: '123456'});
      else connected = false;
    } finally {
      release.resolve();
    }
    const code = change === 'switch employee' ? 'STAFF_SIGN_IN_CHANGED' : 'STATION_REVOKED';
    await assert.rejects(movement, {code});
    assert.deepEqual(f.register.read(), before);
  }
});
const grant=(f,action,sourceId,payload,lineId=null,extra={})=>f.register.grantActionApproval(own({action,sourceId,lineId,actionPayload:payload,approverStaffId:f.lead.id,pin:'123456',...extra}),f.session);

test('an expired cash refund approval allows a fresh review and exactly one payout', async () => {
  const f = await financialFixture();
  const sale = await f.register.pay(f.cart.id, own({expectedRevision:f.cart.revision,tenderedCents:2000}), f.session);
  const payload = {
    lines: [{lineId: sale.lines[0].id, quantity: 1}], reason: 'Synthetic return', method: 'cash', restock: true,
  };
  const reviews = [];
  const controller = createRegisterRefundRequest({
    requestId: randomUUID,
    async submit(attempt, value) {
      const body = {...value, requestId: attempt.requestId};
      if (!attempt.approvalId) {
        await assert.rejects(f.register.refund(sale.id, body, f.session), {code: 'REGISTER_APPROVAL_REQUIRED'});
        const review = await grant(f, 'refund', sale.id, body);
        reviews.push(review.id);
        attempt.approvalId = review.id;
        if (reviews.length === 1) f.advance(120000);
      }
      return f.register.refund(sale.id, {...body, approvalId: attempt.approvalId}, f.session);
    },
    read: async () => null,
  });
  await assert.rejects(controller.save(sale, payload, () => true), {code: 'REGISTER_APPROVAL_CHANGED', status: 409});
  assert.equal(Object.keys(f.register.read().refunds).length, 0);
  assert.equal(f.register.read().catalog.items[0].stockQuantity, 8);
  const saved = await controller.save(sale, payload, () => true);
  assert.equal(new Set(reviews).size, 2);
  assert.equal(saved.approvalId, reviews[1]);
  assert.equal(saved.totalCents, 1000);
  assert.equal(Object.keys(f.register.read().refunds).length, 1);
  assert.equal(f.register.read().catalog.items[0].stockQuantity, 9);
  validateRegisterState(f.register.read());
});

test('legacy people, owner overrides and actor bytes stay unchanged before explicit opt-in',async()=>{const f=await permissionFixture(),s=await f.sign(f.counter);assert.throws(()=>f.service.authorize(s,'refunds'),{code:'STAFF_PERMISSION_DENIED'});s.managerUnlocked=true;assert.equal(f.service.authorize(s,'refunds').ownerApproved,true);assert.equal(f.storage.read().settings.permissionPolicy,undefined);await assert.rejects(f.add('Not migrated','bookkeeper'),{code:'STAFF_POLICY_REQUIRED'});});
test('explicit migration revokes sessions and separates jobs; settings unlock cannot grant business powers',async()=>{const f=await permissionFixture(),s=await f.sign(f.counter);await f.policy();assert.equal(f.service.publicState(s).current,null);const book=await f.add('Synthetic Books','bookkeeper'),b=await f.sign(book);assert.equal(f.service.authorize(b,'reports').role,'bookkeeper');b.managerUnlocked=true;for(const permission of ['refunds','discounts','catalog','counter','cash_management','cost_view'])assert.throws(()=>f.service.authorize(b,permission),{code:'STAFF_PERMISSION_DENIED'});assert.equal(f.service.authorize(b,'owner').kind,'owner');await assert.rejects(f.service.configure(f.owner,own({enabled:false,autoLockMinutes:0,expectedRevision:f.storage.read().settings.revision})),{code:'STAFF_POLICY_SIGN_IN_REQUIRED'});});
test('owner-controlled overrides are strict and PIN/role/grant changes revoke queued identities',async()=>{const f=await permissionFixture();await f.policy();const p=await f.add('Synthetic Receiver','receiving'),s=await f.sign(p);assert.equal(f.service.authorize(s,'inventory_receive').staffId,p.id);for(const permission of ['refunds','cash_management','cost_view','catalog'])assert.throws(()=>f.service.authorize(s,permission),{code:'STAFF_PERMISSION_DENIED'});await f.service.savePerson(f.owner,own({...p,active:true,permissions:['inventory_receive','cost_view']}));assert.equal(f.service.publicState(s).current,null);const next=await f.sign(p);assert.equal(f.service.authorize(next,'cost_view').staffId,p.id);await assert.rejects(f.service.savePerson(f.owner,own({...p,active:true,permissions:['owner']})),{code:'STAFF_INVALID'});const bad=f.storage.read();bad.settings.permissionPolicy.extra='untrusted';assert.throws(()=>validateStaffSnapshot(bad));});
test('route gates separate report reads, costs, receiving and direct price/refund/cash writes',()=>{const gate=(method,p)=>staffPermission(method,new URL('http://fixture'+p));assert.equal(gate('GET','/api/register/reports'),'reports');assert.equal(gate('GET','/api/register/catalog?costs=1'),'cost_view');assert.equal(gate('POST','/api/register/catalog'),'owner');assert.equal(gate('POST','/api/register/sales/a/refunds'),'refunds');assert.equal(gate('POST','/api/register/till/movements'),'cash_management');assert.equal(gate('POST','/api/inventory-purchasing/orders/a/receive'),'inventory_receive');assert.equal(gate('POST','/api/inventory-purchasing/orders'),'catalog');});
test('original request scope rejects another employee or same-person reauthentication before body adoption',async()=>{const f=await permissionFixture();await f.policy();const s=await f.sign(f.counter),check=employeeRequestScope({session:s,staffEngine:f.service,security:{requireManager(){}}});await f.service.signIn(s,{staffId:f.lead.id,pin:'123456'});assert.throws(check,{code:'STAFF_SIGN_IN_CHANGED'});const next=employeeRequestScope({session:s,staffEngine:f.service,security:{requireManager(){}}});await f.service.signIn(s,{staffId:f.lead.id,pin:'123456'});assert.throws(next,{code:'STAFF_SIGN_IN_CHANGED'});});
test('above-threshold discount needs a different named approver and consumes one exact grant atomically',async()=>{const f=await financialFixture(),payload=discount(f),line=f.cart.lines[0].id;await assert.rejects(f.register.discountLine(f.cart.id,line,payload,f.session),{code:'REGISTER_APPROVAL_REQUIRED'});await assert.rejects(grant(f,'discount',f.cart.id,payload,line,{approverStaffId:f.counter.id}),{code:'STAFF_OTHER_APPROVER_REQUIRED'});const approved=await grant(f,'discount',f.cart.id,payload,line);assert.equal(approved.amountCents,200);const result=await f.register.discountLine(f.cart.id,line,{...payload,approvalId:approved.id},f.session);assert.equal(result.totalCents,1800);const state=f.register.read();assert.equal(Object.keys(state.actionApprovalUses).length,1);assert.equal(state.actionApprovalGrants[approved.id].operator.staffId,f.counter.id);assert.equal(state.actionApprovalGrants[approved.id].approver.staffId,f.lead.id);assert.equal(JSON.stringify(state).includes('123456'),false);validateRegisterState(state);validateActionApprovalLinks(state,f.storage.read());assert.deepEqual(await f.register.discountLine(f.cart.id,line,{...payload,approvalId:approved.id},f.session),result);await assert.rejects(f.register.discountLine(f.cart.id,line,{...payload,requestId:randomUUID(),expectedRevision:result.revision,approvalId:approved.id},f.session),{code:'REGISTER_APPROVAL_CHANGED'});});
test('threshold compares actual total savings rather than one unit or browser amount',async()=>{const f=await financialFixture();await f.policy({discountApprovalAboveCents:150});f.session=await f.sign(f.counter);const payload=discount(f);await assert.rejects(f.register.discountLine(f.cart.id,f.cart.lines[0].id,payload,f.session),{code:'REGISTER_APPROVAL_REQUIRED'});});
test('streamed approval links keep original inactive employee identities without recreating current authority',async()=>{const f=await financialFixture(),payload=discount(f),approved=await grant(f,'discount',f.cart.id,payload,f.cart.lines[0].id);await f.register.discountLine(f.cart.id,f.cart.lines[0].id,{...payload,approvalId:approved.id},f.session);const staff=f.storage.read();for(const person of staff.people)person.active=false;const reader=await f.register.financialSnapshot();assert.equal(validateActionApprovalLinks(f.register.read(),staff),true);assert.equal(await validateActionApprovalLinksReader({registerReader:reader,staff}),true);assert.throws(()=>validateActionApprovalLinks(f.register.read(),{people:[]}));await assert.rejects(validateActionApprovalLinksReader({registerReader:reader,staff:{people:[]}}),/Original approval employees/);assert.equal(Object.keys(f.register.read().actionApprovalUses).length,1);});
test('projection request matches retain used approval fences after the recent cart window but explicitly do not claim complete journal recovery',async()=>{const f=await financialFixture(),payload=discount(f),lineId=f.cart.lines[0].id,approved=await grant(f,'discount',f.cart.id,payload,lineId);let cart=await f.register.discountLine(f.cart.id,lineId,{...payload,approvalId:approved.id},f.session);for(let i=0;i<205;i++)cart=await f.register.changeLine(cart.id,lineId,own({expectedRevision:cart.revision,quantity:i%2?2:1}),f.session);const reader=await f.register.financialSnapshot();assert.equal(await reader.cartRequest(cart.id,payload.requestId),null);const used=await reader.requestReceipt(payload.requestId);assert.equal(used.complete,false);assert.equal(used.coverage,'current_projection');assert.deepEqual(used.records.map(row=>row.map),['actionApprovalUses']);assert.equal(used.records[0].record.id,approved.id);const original=await reader.requestReceipt(approved.id);assert.deepEqual(original.records.map(row=>row.map),['actionApprovalGrants','actionApprovalUses']);assert.equal(original.records[1].record.requestId,payload.requestId);assert.equal(Object.keys(f.register.read().actionApprovalUses).length,1);});
test('changed price/source/amount/employee or expiry cannot reuse approval and cart remains intact',async()=>{for(const change of ['amount','source','expiry','employee']){const f=await financialFixture(),payload=discount(f),line=f.cart.lines[0].id,approved=await grant(f,'discount',f.cart.id,payload,line);let source=f.cart.id;if(change==='amount')payload.unitDiscountCents=101;if(change==='source'){let other=await f.register.createCart(own({}),f.session);other=await f.register.addItem(other.id,own({expectedRevision:other.revision,itemId:f.item.id,quantity:2}),f.session);source=other.id;}if(change==='expiry')f.advance(120000);if(change==='employee')await f.service.signIn(f.session,{staffId:f.lead.id,pin:'123456'});await assert.rejects(f.register.discountLine(source,line,{...payload,approvalId:approved.id},f.session));assert.equal(Object.keys(f.register.read().actionApprovalUses||{}).length,0);assert.equal(f.register.read().carts[f.cart.id].lines[0].discount,undefined);}});
test('approver PIN reset or role reduction after approval blocks final action',async()=>{for(const change of ['pin','role']){const f=await financialFixture(),payload=discount(f),line=f.cart.lines[0].id,approved=await grant(f,'discount',f.cart.id,payload,line);await f.service.savePerson(f.owner,own({...f.lead,active:true,...(change==='pin'?{pin:'654321'}:{role:'counter'})}));await assert.rejects(f.register.discountLine(f.cart.id,line,{...payload,approvalId:approved.id},f.session),{code:'STAFF_APPROVER_CHANGED'});assert.equal(Object.keys(f.register.read().actionApprovalUses||{}).length,0);}});
test('refund approval binds original sale/line/actual tax and original financial request receipt',async()=>{const f=await financialFixture();const sale=await f.register.pay(f.cart.id,own({expectedRevision:f.cart.revision,tenderedCents:2000}),f.session),payload=own({lines:[{lineId:sale.lines[0].id,quantity:1}],reason:'Synthetic return',method:'cash',restock:true});await assert.rejects(f.register.refund(sale.id,payload,f.session),{code:'REGISTER_APPROVAL_REQUIRED'});const approved=await grant(f,'refund',sale.id,payload);const result=await f.register.refund(sale.id,{...payload,approvalId:approved.id},f.session);assert.equal(result.totalCents,1000);assert.equal(result.actor.staffId,f.counter.id);assert.equal(result.approver.staffId,f.lead.id);assert.deepEqual(await f.register.refund(sale.id,{...payload,approvalId:approved.id},f.session),result);assert.equal(f.register.read().catalog.items[0].stockQuantity,9);validateRegisterState(f.register.read());});
test('lost approval reply is privately looked up and exact retries retain original receipt',async()=>{const f=await financialFixture(),payload=discount(f),line=f.cart.lines[0].id,request=own({action:'discount',sourceId:f.cart.id,lineId:line,actionPayload:payload,approverStaffId:f.lead.id,pin:'123456'}),saved=await f.register.grantActionApproval(request,f.session);assert.equal(f.register.actionApproval(saved.id,f.session).id,saved.id);assert.deepEqual(await f.register.grantActionApproval(request,f.session),saved);const other=await f.sign(f.lead);assert.throws(()=>f.register.actionApproval(saved.id,other),{code:'REGISTER_APPROVAL_NOT_FOUND'});assert.equal(Object.keys(f.register.read().actionApprovalGrants).length,1);});
test('approval amount review is read-only and a changed reviewed digest cannot mint a grant',async()=>{const f=await financialFixture(),payload=discount(f),input={action:'discount',sourceId:f.cart.id,lineId:f.cart.lines[0].id,actionPayload:payload},before=f.register.read(),review=await f.register.reviewActionApproval(input,f.session);assert.equal(review.amountCents,200);assert.deepEqual(f.register.read(),before);await assert.rejects(f.register.grantActionApproval(own({...input,expectedBindingHash:'0'.repeat(64),approverStaffId:f.lead.id,pin:'123456'}),f.session),{code:'REGISTER_APPROVAL_SOURCE_CHANGED'});assert.equal(Object.keys(f.register.read().actionApprovalGrants||{}).length,0);assert.equal(isReadOnlyBusinessRequest('POST','/api/register/approvals/review'),true);assert.equal(continuityRequestEffects('POST','/api/register/approvals/review').recordIntent,false);assert.deepEqual(storeNetworkChangeDomains('POST','/api/register/approvals/review'),[]);assert.equal(isReadOnlyBusinessRequest('POST','/api/register/approvals'),false);});
test('receiving-only counts an approved delivery with hidden costs and cannot draft/approve/export',async()=>{const f=await financialFixture(),receiver=await f.add('Synthetic Receiving','receiving'),session=await f.sign(receiver),storage=await createInventoryPurchasingStore({memory:true}),security={requireManager(s){if(!s.managerUnlocked)throw Object.assign(Error('Owner required'),{status:401});},assertMutation(){},rateLimit(){}},api=createInventoryPurchasingApi({store:{read:()=>({})},security,getRegisterStore:()=>f.register,purchasingStore:storage,now:f.now});let active={managerUnlocked:true};async function call(route,payload,method=payload===undefined?'GET':'POST'){let status,value;try{await api.handle({method},{writeHead(code){status=code;},end(raw){value=JSON.parse(raw);}},new URL('http://fixture/api/inventory-purchasing'+route),active,payload);return {status,...value};}catch(e){return {status:e.status||500,code:e.code};}}const supplier=await call('/suppliers',own({name:'Synthetic supplier',active:true})),draft=await call('/orders',own({supplierId:supplier.supplier.id,lines:[{itemId:f.item.id,quantity:3,unitCostCents:211}],note:'Synthetic delivery'})),order=await call('/orders/'+draft.order.id+'/approve',own({expectedRevision:draft.order.revision,confirmed:true}));assert.equal(order.status,200);active=session;const list=await call('');assert.equal(list.status,200);for(const text of ['unitCostCents','totalCostCents','orderFingerprint','receiptFingerprint'])assert.equal(JSON.stringify(list).includes(text),false);assert.equal((await call('/orders',own({}))).status,403);assert.notEqual((await call('/export/orders')).status,200);assert.notEqual((await call('/orders/'+draft.order.id+'/approve',own({confirmed:true,expectedRevision:1}))).status,200);const counted=await call('/orders/'+draft.order.id+'/receive',own({expectedRevision:order.order.revision,items:[{itemId:f.item.id,quantity:2,damagedQuantity:1}],countedConfirmed:true}));assert.equal(counted.status,200,JSON.stringify(counted));assert.equal(f.register.read().catalog.items[0].stockQuantity,12);assert.equal(JSON.stringify(counted).includes('unitCostCents'),false);});
test('Bookkeeper can open sales reports but direct refund/price/cash/cost routes remain denied',async()=>{const f=await financialFixture(),book=await f.add('Synthetic Bookkeeping','bookkeeper'),session=await f.sign(book),security={requireManager(s){if(!s.managerUnlocked)throw Object.assign(Error('Owner required'),{status:401});},rateLimit(){}},api=createRegisterApi({store:{read:()=>({settings:{origin:{timeZone:'UTC'}}})},security,registerStore:f.register});for(const[route,payload]of [['/reports',undefined],['/catalog?costs=1',undefined],['/till/movements',own({amountCents:100})]]){const url=new URL('http://fixture/api/register'+route),permission=staffPermission(payload?'POST':'GET',url);if(route==='/reports'){session.counterActor=f.service.authorize(session,permission);let value;await api.handle({method:'GET'},{writeHead(){},end(raw){value=JSON.parse(raw);}},url,session);assert.equal(value.totals.saleCount,0);}else assert.throws(()=>f.service.authorize(session,permission),{code:'STAFF_PERMISSION_DENIED'});}});
test('protected financial commit rechecks approver after encryption and retains original cart on refusal',async()=>{const f=await financialFixture(),dir=await mkdtemp(path.join(os.tmpdir(),'shipsimple-r07-'));let hold=false,release,entered;const enteredPromise=new Promise(r=>entered=r),cipher={id:'synthetic-r07',async encrypt(text){if(hold){hold=false;entered();await new Promise(r=>release=r);}return Buffer.from(text).toString('base64');},async decrypt(text){return Buffer.from(text,'base64').toString();}};try{const register=await createRegisterStore({directory:dir,cipher,restrictPermissions:false,now:f.now});await register.configure(own({expectedRevision:0,taxRules:Object.fromEntries(['products','packing','services','postage'].map(k=>[k,{exempt:true}]))}));await register.saveCatalog(own({expectedRevision:0,items:[f.item]}));let cart=await register.createCart(own({}),f.session);cart=await register.addItem(cart.id,own({expectedRevision:cart.revision,itemId:f.item.id,quantity:2}),f.session);f.register=register;f.cart=cart;const payload=discount(f),line=cart.lines[0].id,approved=await grant(f,'discount',cart.id,payload,line);hold=true;const save=register.discountLine(cart.id,line,{...payload,approvalId:approved.id},f.session);await enteredPromise;await f.service.savePerson(f.owner,own({...f.lead,active:true,pin:'654321'}));release();await assert.rejects(save,{code:'STAFF_APPROVER_CHANGED'});assert.equal(register.read().carts[cart.id].lines[0].discount,undefined);const reopened=await createRegisterStore({directory:dir,cipher,restrictPermissions:false,now:f.now});assert.equal(reopened.read().carts[cart.id].lines[0].discount,undefined);assert.equal(Object.keys(reopened.read().actionApprovalUses||{}).length,0);}finally{await rm(dir,{recursive:true,force:true});}});
test('owner lease change after staff encryption cannot commit role or PIN edits',async()=>{const directory=await mkdtemp(path.join(os.tmpdir(),'shipsimple-r07-staff-')),owner={managerUnlocked:true,managerLeaseId:'original'},cipher={id:'synthetic-r07',encrypt:async text=>Buffer.from(text).toString('base64'),decrypt:async text=>Buffer.from(text,'base64').toString()};try{const storage=await createStaffStore({directory,cipher,restrictPermissions:false}),staff=createStaffService(storage);await staff.savePerson(owner,own({name:'Synthetic original',role:'counter',active:true,pin:'123456'}));const before=storage.read(),original=cipher.encrypt;cipher.encrypt=async text=>{owner.managerLeaseId='replacement';return original(text);};await assert.rejects(staff.savePerson(owner,own({id:before.people[0].id,name:'Synthetic changed',role:'supervisor',active:true,pin:'654321'})),{code:'STAFF_SIGN_IN_CHANGED'});assert.deepEqual(storage.read(),before);const reopened=await createStaffStore({directory,cipher,restrictPermissions:false});assert.deepEqual(reopened.read(),before);}finally{assert.ok(path.resolve(directory).startsWith(path.join(os.tmpdir(),'shipsimple-r07-staff-')));await rm(directory,{recursive:true,force:true});}});
