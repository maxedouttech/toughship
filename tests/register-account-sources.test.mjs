import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRegisterStore} from '../lib/register-store.mjs';
import {validateRegisterState} from '../lib/register.mjs';

const request=value=>({requestId:randomUUID(),...value}),rules=Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{percent:'8.75'}]));
async function fixture(patch={}){
  let source={sourceType:'customer-accounts',sourceId:randomUUID(),name:'ISOLATED FROZEN INVOICE INSTALLMENT',amountCents:10000,taxCategory:'services',revision:1,sourceTax:{version:1,subtotalCents:10000,taxCents:750,totalCents:10750,taxSnapshotId:randomUUID()},...patch};
  const register=await createRegisterStore({memory:true,resolveSource:async()=>structuredClone(source)});await register.configure(request({expectedRevision:0,taxRules:rules,acceptChecks:true}));
  const add=async(extra={})=>{let cart=await register.createCart(request());return register.addSource(cart.id,request({expectedRevision:cart.revision,sourceType:source.sourceType,sourceId:source.sourceId,...extra}));};return {register,add,getSource:()=>structuredClone(source),setSource:value=>{source=structuredClone(value);}};
}
const cash=cart=>request({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:cart.totalCents});

test('canonical customer-account tax snapshots are applied once and remain frozen when current register tax changes',async()=>{
  const f=await fixture();let cart=await f.add({sourceTax:{taxCents:1},amountCents:1});assert.equal(cart.subtotalCents,10000);assert.equal(cart.taxCents,750);assert.equal(cart.totalCents,10750);assert.deepEqual(cart.lines[0].taxRule,{kind:'source_snapshot',taxSnapshotId:f.getSource().sourceTax.taxSnapshotId});
  await f.register.configure(request({expectedRevision:1,taxRules:Object.fromEntries(Object.keys(rules).map(key=>[key,{percent:'99'}])),acceptChecks:true}));cart=await f.register.reviewCart(cart.id,request({expectedRevision:cart.revision}));assert.equal(cart.taxCents,750);const sale=await f.register.pay(cart.id,cash(cart));assert.equal(sale.totalCents,10750);assert.equal(sale.lines[0].sourceTax.taxCents,750);assert.equal(f.register.sourcePayment({sourceType:'customer-accounts',sourceId:f.getSource().sourceId}).saleId,sale.id);
});

test('source tax proof checks exact subtotal, tax, gross and snapshot identity, and reports actual refund allocations',async()=>{
  const f=await fixture(),cart=await f.add(),sale=await f.register.pay(cart.id,cash(cart)),source=f.getSource(),expected={saleId:sale.id,sourceType:source.sourceType,sourceId:source.sourceId,expectedCents:10000,expectedTaxCents:750,expectedTotalCents:10750,taxSnapshotId:source.sourceTax.taxSnapshotId};
  const proof=f.register.verifyPaidSource(expected);assert.equal(proof.paid,true);assert.equal(proof.subtotalCents,10000);assert.equal(proof.taxCents,750);assert.equal(proof.totalCents,10750);assert.equal(proof.refundedTotalCents,0);
  for(const change of [{expectedCents:9999},{expectedTaxCents:749},{expectedTotalCents:10749},{taxSnapshotId:randomUUID()}])assert.throws(()=>f.register.verifyPaidSource({...expected,...change}),{code:'REGISTER_PAID_SOURCE_REQUIRED'});
  const refunded=await f.register.refund(sale.id,request({lines:[{lineId:sale.lines[0].id,quantity:1}],reason:'ISOLATED invoice installment refund'}));assert.equal(refunded.subtotalCents,10000);assert.equal(refunded.taxCents,750);const reversed=f.register.verifyPaidSource(expected);assert.equal(reversed.paid,false);assert.equal(reversed.refunded,true);assert.equal(reversed.refundedSubtotalCents,10000);assert.equal(reversed.refundedTaxCents,750);assert.equal(reversed.refundedTotalCents,10750);assert.equal(f.register.sourcePayment({sourceType:source.sourceType,sourceId:source.sourceId}).requiresReview,true);
});

test('a changed resolver snapshot, even with unchanged amount and revision, blocks payment; sources cannot be multiplied or discounted',async()=>{
  const f=await fixture(),cart=await f.add();await assert.rejects(f.register.changeLine(cart.id,cart.lines[0].id,request({expectedRevision:cart.revision,quantity:2})),{code:'REGISTER_SOURCE_LINE_LOCKED'});await assert.rejects(f.register.discountLine(cart.id,cart.lines[0].id,request({expectedRevision:cart.revision,unitDiscountCents:1,reason:'Unsafe linked-source discount'})),{code:'REGISTER_DISCOUNT_NOT_ALLOWED'});
  const source=f.getSource();source.sourceTax.taxSnapshotId=randomUUID();f.setSource(source);await assert.rejects(f.register.pay(cart.id,cash(cart)),{code:'REGISTER_SOURCE_CHANGED'});assert.equal(f.register.sales().sales.length,0);
});

test('invalid or noncanonical fixed source tax is rejected before a sale is funded',async()=>{
  for(const modify of [source=>{delete source.sourceTax;},source=>{source.sourceTax.version=2;},source=>{source.sourceTax.subtotalCents=9999;},source=>{source.sourceTax.totalCents=1;},source=>{source.sourceTax.taxSnapshotId='unverified';},source=>{source.sourceTax.extra='untrusted';}]){const f=await fixture(),source=f.getSource();modify(source);f.setSource(source);await assert.rejects(f.add(),error=>['REGISTER_INVALID_SOURCE','REGISTER_INVALID'].includes(error.code));assert.equal(f.register.sales().sales.length,0);}
});

test('a one-cent gross installment may consist entirely of frozen tax and refunds that same tax cent',async()=>{
  const f=await fixture({amountCents:0,sourceTax:{version:1,subtotalCents:0,taxCents:1,totalCents:1,taxSnapshotId:randomUUID()}}),cart=await f.add();assert.equal(cart.subtotalCents,0);assert.equal(cart.taxCents,1);assert.equal(cart.totalCents,1);const sale=await f.register.pay(cart.id,cash(cart)),refund=await f.register.refund(sale.id,request({lines:[{lineId:sale.lines[0].id,quantity:1}],reason:'ISOLATED tax-only installment refund'}));assert.equal(refund.subtotalCents,0);assert.equal(refund.taxCents,1);assert.equal(refund.totalCents,1);
});

test('saved account-source lines are validated against their frozen totals without inventing a tax percentage',async()=>{
  const f=await fixture(),cart=await f.add(),sale=await f.register.pay(cart.id,cash(cart)),state=f.register.read();assert.doesNotThrow(()=>validateRegisterState(state));state.sales[sale.id].lines[0].sourceTax.taxCents++;assert.throws(()=>validateRegisterState(state),{code:'REGISTER_STORAGE_UNAVAILABLE'});
});

test('customer source proof dates and refund event references come from the ledger and exclude unrelated sale refunds',async()=>{
  const f=await fixture();let cart=await f.add();cart=await f.register.addService(cart.id,request({expectedRevision:cart.revision,name:'ISOLATED UNRELATED SERVICE',amountCents:100}));const sale=await f.register.pay(cart.id,cash(cart)),source=f.getSource(),linked=sale.lines.find(line=>line.sourceType),other=sale.lines.find(line=>!line.sourceType),expected={saleId:sale.id,sourceType:source.sourceType,sourceId:source.sourceId,expectedCents:10000,expectedTaxCents:750,expectedTotalCents:10750,taxSnapshotId:source.sourceTax.taxSnapshotId};
  await f.register.refund(sale.id,request({lines:[{lineId:other.id,quantity:1}],reason:'ISOLATED unrelated refund'}));const before=f.register.verifyPaidSource(expected);assert.equal(before.receiptNumber,sale.receiptNumber);assert.equal(before.paidAt,sale.createdAt);assert.deepEqual(before.refunds,[]);
  const refund=await f.register.refund(sale.id,request({lines:[{lineId:linked.id,quantity:1}],reason:'ISOLATED linked installment refund'})),after=f.register.verifyPaidSource(expected);assert.deepEqual(after.refunds,[{id:refund.id,createdAt:refund.createdAt,subtotalCents:10000,taxCents:750,totalCents:10750}]);
});

test('a corrected installment replaces only the earlier source for the same invoice in one unpaid cart',async()=>{
  const invoiceId=randomUUID(),otherInvoiceId=randomUUID(),taxSnapshotId=randomUUID(),charges=new Map();
  for(const [amount,group]of [[100,invoiceId],[200,invoiceId],[50,otherInvoiceId]]){const sourceId=randomUUID();charges.set(sourceId,{sourceType:'customer-accounts',sourceId,invoiceId:group,name:'ISOLATED INVOICE PAYMENT '+amount,amountCents:amount,taxCategory:'services',revision:1,sourceTax:{version:1,subtotalCents:amount,taxCents:0,totalCents:amount,taxSnapshotId}});}
  const ids=[...charges.keys()],register=await createRegisterStore({memory:true,resolveSource:async({sourceId})=>structuredClone(charges.get(sourceId))});await register.configure(request({expectedRevision:0,taxRules:rules,acceptChecks:true}));let cart=await register.createCart(request());for(const sourceId of [ids[0],ids[2]])cart=await register.addSource(cart.id,request({expectedRevision:cart.revision,sourceType:'customer-accounts',sourceId}));cart=await register.addService(cart.id,request({expectedRevision:cart.revision,name:'ISOLATED UNRELATED CHARGE',amountCents:40}));cart=await register.addSource(cart.id,request({expectedRevision:cart.revision,sourceType:'customer-accounts',sourceId:ids[1],invoiceId:randomUUID()}));
  assert.equal(cart.lines.length,3);assert.equal(cart.lines.some(line=>line.sourceId===ids[0]),false);assert.equal(cart.lines.find(line=>line.sourceId===ids[1]).sourceInvoiceId,invoiceId);assert.ok(cart.lines.find(line=>line.sourceId===ids[2]));assert.ok(cart.lines.find(line=>line.name==='ISOLATED UNRELATED CHARGE'));const sale=await register.pay(cart.id,cash(cart));assert.equal(sale.subtotalCents,290);assert.equal(sale.taxCents,4);assert.equal(sale.lines.filter(line=>line.sourceInvoiceId===invoiceId).length,1);
});

test('legacy duplicate invoice groups and changed resolver invoice identity cannot be paid',async()=>{
  const invoiceId=randomUUID(),f=await fixture({invoiceId}),cart=await f.add(),source=f.getSource();await f.register.update(state=>{const raw=state.carts[cart.id].lines[0];state.carts[cart.id].lines.push({...structuredClone(raw),id:randomUUID(),sourceId:randomUUID()});});const duplicate=f.register.cart(cart.id);await assert.rejects(f.register.pay(cart.id,cash(duplicate)),{code:'REGISTER_DUPLICATE_INVOICE_PAYMENT'});assert.equal(f.register.sales().sales.length,0);
  const other=await fixture({invoiceId}),single=await other.add(),changed=other.getSource();changed.invoiceId=randomUUID();other.setSource(changed);await assert.rejects(other.register.pay(single.id,cash(single)),{code:'REGISTER_SOURCE_CHANGED'});assert.equal(other.register.sales().sales.length,0);
});
