// Expected-defect diagnostics only. No production lookup changes in this group.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sourceReferenceFixture} from './source-reference-cases2402-fixture.mjs';
const req=value=>({requestId:randomUUID(),staff:'SYNTHETIC case-diagnosis employee',...value});
const row=(rows,id)=>rows.find(value=>value.id===id);
const report=(kind,requested,returned,details={})=>console.log('SOURCE_REFERENCE_CASE_DIAGNOSTIC '+JSON.stringify({kind,requested,returned,...details,memoryOnly:true,expectedDefect:true}));

test('DIAGNOSTIC actual-main invoice/package/lease/cart detail selects the lower original from an upper UI reference',async t=>{
 const f=await sourceReferenceFixture(t),before=f.snapshot();
 for(const c of [{kind:'invoice',upper:f.cases[1].upper,lower:f.cases[1].lower,path:'/api/customer-accounts/invoices/',field:'invoice'},{kind:'package',upper:f.cases[2].upper,lower:f.cases[2].lower,path:'/api/mail-services/packages/',field:'package'},{kind:'lease',upper:f.cases[3].upper,lower:f.cases[3].lower,path:'/api/mail-services/leases/',field:'lease'},{kind:'cart',upper:f.cartCases.upper,lower:f.cartCases.lower,path:'/api/register/carts/',field:null}]){
  const value=await f.call(c.path+c.upper);assert.equal(value.status,200,JSON.stringify(value));const selected=c.field?value.body[c.field]:value.body;assert.equal(selected.id,c.lower);assert.notEqual(selected.id,c.upper);report(c.kind,c.upper,selected.id);
 }
 assert.deepEqual(f.snapshot(),before);await f.checkUnchanged();
});

test('DIAGNOSTIC invoice payment preparation adopts the lower invoice but never records payment',async t=>{
 const f=await sourceReferenceFixture(t),before=f.snapshot(),c=f.cases[1],payload=req({grossCents:50}),result=await f.call('/api/customer-accounts/invoices/'+c.upper+'/payment',payload);assert.equal(result.status,200,JSON.stringify(result));assert.equal(result.body.charge.invoiceId,c.lower);assert.equal(result.body.charge.status,'pending');assert.equal(result.body.charge.sourceTax.totalCents,50);assert.deepEqual(f.accountsStore.read().invoices,before.billing.invoices);assert.deepEqual(f.register.read(),before.register);assert.deepEqual(f.actualMail.read(),before.custody);const saved=f.snapshot(),again=await f.call('/api/customer-accounts/invoices/'+c.upper+'/payment',payload);assert.equal(again.status,200);assert.equal(again.body.charge.id,result.body.charge.id);assert.deepEqual(f.snapshot(),saved);report('invoice_payment_preparation',c.upper,result.body.charge.invoiceId,{chargeId:result.body.charge.id,status:'pending',paymentRecorded:false});await f.checkUnchanged();
});

test('DIAGNOSTIC owner shelf correction changes only the different lower package',async t=>{
 const f=await sourceReferenceFixture(t),before=f.snapshot(),c=f.cases[2],result=await f.call('/api/mail-services/packages/'+c.upper+'/correct',req({shelf:'SYNTHETIC-WRONG-LOWER-SHELF',reason:'Synthetic case-reference diagnostic'}));assert.equal(result.status,200,JSON.stringify(result));assert.equal(result.body.package.id,c.lower);const after=f.snapshot();assert.deepEqual(row(after.custody.packages,c.upper),row(before.custody.packages,c.upper));assert.equal(row(after.custody.packages,c.lower).shelf,'SYNTHETIC-WRONG-LOWER-SHELF');assert.deepEqual(after.register,before.register);assert.deepEqual(after.billing,before.billing);for(const key of ['settings','mailboxes','leases','ratePlans','charges','notifications'])assert.deepEqual(after.custody[key],before.custody[key]);assert.equal(row(after.custody.packages,c.lower).events.at(-1).staff,'SYNTHETIC case-diagnosis employee');report('package_owner_shelf_correction',c.upper,result.body.package.id);await f.checkUnchanged();
});

test('DIAGNOSTIC explicitly free-plan renewal extends the lower rental instead of the selected upper rental',async t=>{
 const f=await sourceReferenceFixture(t),before=f.snapshot(),c=f.cases[3],payload=req(),result=await f.call('/api/mail-services/leases/'+c.upper+'/renew',payload);assert.equal(result.status,200,JSON.stringify(result));assert.equal(result.body.lease.id,c.lower);assert.equal(result.body.charge.recordId,c.lower);assert.equal(result.body.charge.amountCents,0);assert.equal(result.body.charge.status,'no_charge');const after=f.snapshot();assert.deepEqual(row(after.custody.leases,c.upper),row(before.custody.leases,c.upper));assert.ok(row(after.custody.leases,c.lower).endDate>row(before.custody.leases,c.lower).endDate);assert.deepEqual(after.register,before.register);assert.deepEqual(after.billing,before.billing);const again=await f.call('/api/mail-services/leases/'+c.upper+'/renew',payload);assert.equal(again.status,200);assert.equal(again.body.charge.id,result.body.charge.id);assert.deepEqual(f.snapshot(),after);report('explicit_free_rental_renewal',c.upper,result.body.lease.id,{chargeId:result.body.charge.id,amountCents:0,status:'no_charge'});await f.checkUnchanged();
});

test('DIAGNOSTIC matching station/revision lets an upper cart reference add a service to the lower cart',async t=>{
 const f=await sourceReferenceFixture(t),before=f.snapshot(),c=f.cartCases,payload=req({expectedRevision:before.register.carts[c.upper].revision,name:'SYNTHETIC wrong-cart addition',amountCents:999}),result=await f.call('/api/register/carts/'+c.upper+'/service',payload);assert.equal(result.status,200,JSON.stringify(result));assert.equal(result.body.id,c.lower);const after=f.snapshot();assert.deepEqual(after.register.carts[c.upper],before.register.carts[c.upper]);assert.equal(after.register.carts[c.lower].lines.length,before.register.carts[c.lower].lines.length+1);assert.equal(after.register.carts[c.lower].lines.at(-1).name,'SYNTHETIC wrong-cart addition');const again=await f.call('/api/register/carts/'+c.upper+'/service',payload);assert.equal(again.status,200);assert.deepEqual(f.snapshot(),after);report('cart_service_addition',c.upper,result.body.id,{paymentRecorded:false});await f.checkUnchanged();
});

test('DIAGNOSTIC an upper line reference changes the other lower line within the same open cart',async t=>{
 const f=await sourceReferenceFixture(t),before=f.snapshot(),c=f.cartCases,cart=before.register.carts[c.lineCartId],payload=req({expectedRevision:cart.revision,quantity:2}),result=await f.call('/api/register/carts/'+cart.id+'/lines/'+c.lineUpper,payload);assert.equal(result.status,200,JSON.stringify(result));const after=f.snapshot(),lines=after.register.carts[cart.id].lines;assert.deepEqual(row(lines,c.lineUpper),row(cart.lines,c.lineUpper));assert.equal(row(lines,c.lineLower).quantity,2);assert.equal(row(cart.lines,c.lineLower).quantity,1);const again=await f.call('/api/register/carts/'+cart.id+'/lines/'+c.lineUpper,payload);assert.equal(again.status,200);assert.deepEqual(f.snapshot(),after);report('cart_line_quantity',c.lineUpper,c.lineLower,{cartId:cart.id,paymentRecorded:false});await f.checkUnchanged();
});

test('normal unique lowercase records remain selectable and stale revision/ended employee still refuse mutations',async t=>{
 const f=await sourceReferenceFixture(t);for(const [path,id,field]of [['/api/customer-accounts/invoices/',f.uniqueInvoiceId,'invoice'],['/api/mail-services/packages/',f.uniquePackageId,'package'],['/api/mail-services/leases/',f.uniqueLeaseId,'lease'],['/api/register/carts/',f.cartCases.uniqueCartId,null]]){const result=await f.call(path+id);assert.equal(result.status,200,JSON.stringify(result));assert.equal((field?result.body[field]:result.body).id,id);}
 const before=f.snapshot(),cart=before.register.carts[f.cartCases.uniqueCartId],stale=await f.call('/api/register/carts/'+cart.id+'/service',req({expectedRevision:cart.revision+1,name:'Refused stale mutation',amountCents:1}));assert.equal(stale.status,409);assert.equal(stale.body.code,'REGISTER_CHANGED');assert.deepEqual(f.snapshot(),before);assert.equal((await f.call('/api/staff/sign-out',{})).status,200);const denied=await f.call('/api/register/carts/'+cart.id+'/service',req({expectedRevision:cart.revision,name:'Refused signed-out mutation',amountCents:1}));assert.equal(denied.status,401);assert.deepEqual(f.snapshot(),before);await f.checkUnchanged();
});

test('a lower peer at another station remains protected despite the ambiguous upper cart reference',async t=>{
 const f=await sourceReferenceFixture(t,{peerStation:randomUUID()}),before=f.snapshot(),c=f.cartCases,result=await f.call('/api/register/carts/'+c.upper+'/service',req({expectedRevision:before.register.carts[c.upper].revision,name:'Refused cross-station mutation',amountCents:1}));assert.equal(result.status,409,JSON.stringify(result));assert.equal(result.body.code,'REGISTER_CART_OTHER_STATION');assert.deepEqual(f.snapshot(),before);await f.checkUnchanged();
});
