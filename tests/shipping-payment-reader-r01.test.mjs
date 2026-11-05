import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readShippingPaymentStatus} from '../lib/shipping-payment-reader.mjs';
import {createLegacyFinancialReader} from '../lib/financial-reader.mjs';
import {validateRegisterState,MAX_REGISTER_EVENT_BYTES} from '../lib/register.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {paymentFixture,request,trusted,deferred,snapshotSource,oracle,onlyReader} from './shipping-payment-r01-fixture.mjs';

for(const tender of ['cash','check','split'])test('canonical multi-box packing status preserves exact '+tender+' receipt JSON without a full projection',async()=>{
 const f=await paymentFixture({packing:true,retail:true,multi:true,tender}),before=f.register.journal(),result=await readShippingPaymentStatus(onlyReader(f.register),f.job,trusted);
 assert.equal(JSON.stringify(result.payment),JSON.stringify(f.register.shippingPayment(f.job)));assert.equal(result.payment.paid,true);assert.equal(result.assertCurrent(),true);assert.deepEqual(f.register.journal(),before);
});
test('a genuine unpaid complete source returns exactly the legacy false DTO',async()=>{const f=await paymentFixture({paid:false}),result=await readShippingPaymentStatus(onlyReader(f.register),f.job,trusted);assert.deepEqual(result.payment,{paid:false});assert.equal(JSON.stringify(result.payment),JSON.stringify(f.register.shippingPayment(f.job)));});
test('all historical fulfillment statuses retain the old display semantics, including completed and refunded',async()=>{
 const f=await paymentFixture();for(const status of ['paid','reserved','purchased','unknown','rejected','completed','refunded']){const state=f.register.read();state.fulfillments[f.job.id].status=status;const result=await readShippingPaymentStatus(snapshotSource(state),f.job,trusted);assert.equal(JSON.stringify(result.payment),JSON.stringify(oracle(state,f.job)));assert.equal(result.payment.fulfillmentStatus,status);}
});
test('unrelated retail refund preserves paid proof; a partial original packing refund gives the exact legacy false DTO',async()=>{
 const f=await paymentFixture({packing:true,retail:true}),retail=f.sale.lines.find(row=>row.itemId),packing=f.sale.lines.find(row=>row.shippingPart==='packing');
 await f.register.refund(f.sale.id,request({lines:[{lineId:retail.id,quantity:1}],reason:'SYNTHETIC unrelated refund',restock:true}));
 assert.equal((await readShippingPaymentStatus(onlyReader(f.register),f.job,trusted)).payment.paid,true);
 await f.register.refund(f.sale.id,request({lines:[{lineId:packing.id,quantity:1}],reason:'SYNTHETIC original packing refund'}));
 const result=await readShippingPaymentStatus(onlyReader(f.register),f.job,trusted);assert.equal(JSON.stringify(result.payment),JSON.stringify(f.register.shippingPayment(f.job)));assert.deepEqual(result.payment,{paid:false,saleId:f.sale.id,fulfillmentStatus:f.register.read().fulfillments[f.job.id].status});
});
test('valid original group/quote/amount mismatches stay false rather than claiming an unpaid new receipt',async()=>{
 const f=await paymentFixture({multi:true});for(const patch of [job=>job.quoteId=randomUUID(),job=>job.customerTotalCents++,job=>job.shipment.packages[0].weight.pounds++]){const job=structuredClone(f.job);patch(job);assert.equal(JSON.stringify((await readShippingPaymentStatus(onlyReader(f.register),job,trusted)).payment),JSON.stringify(f.register.shippingPayment(job)));}
});
test('a validated uppercase original sale preserves the established false DTO and exact spelling',async()=>{
 const f=await paymentFixture(),state=f.register.read(),upper=f.sale.id.toUpperCase();state.sales[upper]={...state.sales[f.sale.id],id:upper};delete state.sales[f.sale.id];state.carts[f.sale.cartId].saleId=upper;state.fulfillments[f.job.id].saleId=upper;validateRegisterState(state);
 const result=await readShippingPaymentStatus(snapshotSource(state),f.job,trusted);assert.equal(JSON.stringify(result.payment),JSON.stringify(oracle(state,f.job)));assert.deepEqual(result.payment,{paid:false,saleId:upper,fulfillmentStatus:'paid'});
});
test('exact uppercase fulfillment and refund relations do not substitute differently spelled originals',async()=>{
 const f=await paymentFixture(),state=f.register.read(),upper=f.job.id.toUpperCase(),job={...structuredClone(f.job),id:upper};state.fulfillments[upper]={...state.fulfillments[f.job.id],id:upper};delete state.fulfillments[f.job.id];for(const line of state.sales[f.sale.id].lines)if(line.shipping)line.shipping.shipmentId=upper;for(const line of state.carts[f.sale.cartId].lines)if(line.shipping)line.shipping.shipmentId=upper;validateRegisterState(state);
 const result=await readShippingPaymentStatus(snapshotSource(state),job,trusted);assert.equal(JSON.stringify(result.payment),JSON.stringify(oracle(state,job)));assert.equal(result.payment.paid,true);
 const lower={...job,id:f.job.id};assert.deepEqual((await readShippingPaymentStatus(snapshotSource(state),lower,trusted)).payment,{paid:false});
});
test('uppercase original refund IDs retain exact group-refund semantics and cents',async()=>{
 const f=await paymentFixture(),refund=await f.register.refund(f.sale.id,request({lines:[{lineId:f.sale.lines[0].id,quantity:1}],reason:'SYNTHETIC original refund'})),state=f.register.read(),upper=refund.id.toUpperCase();state.refunds[upper]={...state.refunds[refund.id],id:upper};delete state.refunds[refund.id];validateRegisterState(state);
 assert.equal(JSON.stringify((await readShippingPaymentStatus(snapshotSource(state),f.job,trusted)).payment),JSON.stringify(oracle(state,f.job)));assert.equal(state.refunds[upper].totalCents,refund.totalCents);
});
test('validated case-peer receipts never replace the fulfillment’s exact uppercase sale',async()=>{
 const f=await paymentFixture(),state=f.register.read(),upper=f.sale.id.toUpperCase(),peer=structuredClone(state.sales[f.sale.id]);peer.id=upper;peer.requestId=randomUUID();peer.receiptNumber='LEGACY-PEER';state.sales[upper]=peer;state.fulfillments[f.job.id].saleId=upper;validateRegisterState(state);
 const result=await readShippingPaymentStatus(snapshotSource(state),f.job,trusted);assert.equal(JSON.stringify(result.payment),JSON.stringify(oracle(state,f.job)));assert.equal(result.payment.paid,false);assert.equal(result.payment.saleId,upper);
});
test('a schema-valid saved legacy job with an unsupported shipment shape keeps its exact historical false DTO',async()=>{
 const f=await paymentFixture(),jobs=createMemoryShipmentStore([{...f.job,shipment:undefined}]),jobGuard=await jobs.getTrackingReadGuard(f.job.id,trusted),state=f.register.read();validateRegisterState(state);
 const result=await readShippingPaymentStatus(snapshotSource(state),jobGuard.record,{authorizeNow:()=>jobGuard.assertCurrent()});assert.equal(JSON.stringify(result.payment),JSON.stringify(oracle(state,jobGuard.record)));assert.deepEqual(result.payment,{paid:false,saleId:f.sale.id,fulfillmentStatus:'paid'});
});
test('missing mandatory family, point original or bounded capability refuses instead of false unpaid',async()=>{
 const f=await paymentFixture(),reader=await f.register.financialSnapshot(trusted),run=value=>readShippingPaymentStatus(null,f.job,{...trusted,reader:value});
 for(const name of ['sales','refunds','fulfillments'])await assert.rejects(run({...reader,has:async map=>map!==name}),{code:'REGISTER_SHIPPING_PAYMENT_INCOMPLETE'});
 await assert.rejects(run({...reader,get:async(map,id)=>map==='sales'?null:reader.get(map,id)}),{code:'REGISTER_SHIPPING_PAYMENT_INCOMPLETE'});
 await assert.rejects(run({...reader,has:undefined}),{code:'REGISTER_SHIPPING_PAYMENT_INCOMPLETE'});
 let full=0;await assert.rejects(readShippingPaymentStatus({read(){full++;return f.register.read();}},f.job,trusted),{code:'REGISTER_COLD_READER_REQUIRED'});assert.equal(full,0);
});
test('wrong point, malformed/rejected refund page and missing required index cannot masquerade as unpaid',async()=>{
 const f=await paymentFixture(),reader=await f.register.financialSnapshot(trusted),run=value=>readShippingPaymentStatus(null,f.job,{...trusted,reader:value});
 await assert.rejects(run({...reader,get:async(map,id)=>map==='sales'?{...f.sale,id:randomUUID()}:reader.get(map,id)}),{code:'REGISTER_SHIPPING_PAYMENT_INCOMPLETE'});
 await assert.rejects(run({...reader,async *scan(){yield null;}}),{code:'REGISTER_SHIPPING_PAYMENT_INCOMPLETE'});
 for(const code of ['REGISTER_READER_INDEX_REQUIRED','SYNTHETIC_REFUND_PAGE_UNAVAILABLE'])await assert.rejects(run({...reader,async *scan(){throw Object.assign(Error('Synthetic unavailable original page'),{code});}}),{code});
});
test('selected original proof over the existing two-MiB bound refuses without truncation',async()=>{
 const f=await paymentFixture(),reader=await f.register.financialSnapshot(trusted),get=reader.get;
 await assert.rejects(readShippingPaymentStatus(null,f.job,{...trusted,reader:{...reader,get:async(map,id)=>map==='sales'?{...f.sale,syntheticOversize:'x'.repeat(MAX_REGISTER_EVENT_BYTES)}:get(map,id)}}),{code:'REGISTER_SOURCE_PROOF_TOO_LARGE'});
});
test('normal reads use the exact sale relation and never require current catalog or all-state methods',async()=>{
 const f=await paymentFixture(),reader=await f.register.financialSnapshot(trusted),calls=[];
 const wrapped={...reader,working(){throw Error('Current catalog forbidden');},get:async(map,id)=>{calls.push([map,id]);return reader.get(map,id);},async *scan(map,options){assert.equal(map,'refunds');assert.deepEqual(options.where,{saleId:f.sale.id});yield*reader.scan(map,options);}};
 assert.equal((await readShippingPaymentStatus(null,f.job,{...trusted,reader:wrapped})).payment.paid,true);assert.deepEqual(calls,[['fulfillments',f.job.id],['sales',f.sale.id]]);
});
test('empty/refused awaits check original access and never return an old no-fulfillment result',async()=>{
 const f=await paymentFixture({paid:false}),reader=await f.register.financialSnapshot(trusted),gate=deferred(),entered=deferred();let allowed=true;
 const pending=readShippingPaymentStatus(null,f.job,{authorizeNow:()=>allowed,reader:{...reader,get:async(...args)=>{entered.resolve();await gate.promise;return reader.get(...args);}}});await entered.promise;allowed=false;gate.resolve();await assert.rejects(pending,{code:'STAFF_SIGN_IN_CHANGED',status:409});
 let checks=0;await assert.rejects(readShippingPaymentStatus(null,f.job,{authorizeNow:()=>{checks++;return false;},reader}),{code:'STAFF_SIGN_IN_CHANGED',status:409});assert.ok(checks>0);
});
test('a sale/refund read ending under another employee or changed original head refuses; a fresh read retains the same accepted UUID',async()=>{
 const f=await paymentFixture(),reader=await f.register.financialSnapshot(trusted),entered=deferred(),release=deferred(),before=f.register.read();
 const pending=readShippingPaymentStatus(null,f.job,{...trusted,reader:{...reader,async *scan(...args){entered.resolve();await release.promise;yield*reader.scan(...args);}}});await entered.promise;await f.register.refund(f.sale.id,request({lines:[{lineId:f.sale.lines[0].id,quantity:1}],reason:'SYNTHETIC concurrent original refund'}));release.resolve();await assert.rejects(pending,{code:'REGISTER_READER_SOURCE_CHANGED'});
 const latest=await readShippingPaymentStatus(onlyReader(f.register),f.job,trusted);assert.equal(latest.payment.paid,false);assert.equal(latest.payment.saleId,f.sale.id);assert.equal(f.register.read().sales[f.sale.id].requestId,before.sales[f.sale.id].requestId);
});
test('retained final checker refuses after helper completion and asynchronous final checks are never accepted',async()=>{
 const f=await paymentFixture(),result=await readShippingPaymentStatus(onlyReader(f.register),f.job,trusted);await f.register.createCart(request());assert.throws(result.assertCurrent,{code:'REGISTER_READER_SOURCE_CHANGED'});
 const reader=await f.register.financialSnapshot(trusted);await assert.rejects(readShippingPaymentStatus(null,f.job,{...trusted,reader:{...reader,checkCurrent:async()=>true}}),{code:'REGISTER_READER_ACCESS_CHANGED'});
});
