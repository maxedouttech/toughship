import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRegisterStore} from '../lib/register-store.mjs';
import {bindRegisterReadAccess,stocktakeItemProof,RegisterError,initialRegisterState} from '../lib/register.mjs';
import {createFinancialReader,createLegacyFinancialReader} from '../lib/financial-reader.mjs';
import {readPaidSource,readPaidSources,readSourcePayment,readStocktakeItemProof,readCatalogImportReceipt} from '../lib/financial-proofs.mjs';
import {PRIMARY_STATION_ID,SECONDARY_STATION_ID} from '../lib/station-context.mjs';

const request=patch=>({requestId:randomUUID(),...patch});
async function fixture(){
 const source={sourceType:'customer-accounts',sourceId:randomUUID(),name:'SYNTHETIC frozen installment',amountCents:10000,taxCategory:'services',revision:1,sourceTax:{version:1,subtotalCents:10000,taxCents:750,totalCents:10750,taxSnapshotId:randomUUID()}},register=await createRegisterStore({memory:true,resolveSource:async()=>structuredClone(source)});
 await register.configure(request({expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{percent:'8.75'}]))}));
 const item={id:randomUUID(),name:'SYNTHETIC counted item',barcode:'SYNTHETIC-STOCK',category:'products',unitPriceCents:199,unitCostCents:80,active:true,trackStock:true,stockQuantity:20,reorderPoint:0};await register.saveCatalog(request({expectedRevision:0,items:[item]}));
 let cart=await register.createCart(request());cart=await register.addSource(cart.id,request({expectedRevision:cart.revision,sourceType:source.sourceType,sourceId:source.sourceId}));cart=await register.addItem(cart.id,request({expectedRevision:cart.revision,itemId:item.id,quantity:3}));const sale=await register.pay(cart.id,request({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:cart.totalCents}));
 return {register,source,item,sale,expected:{saleId:sale.id,sourceType:source.sourceType,sourceId:source.sourceId,expectedCents:10000,expectedTaxCents:750,expectedTotalCents:10750,taxSnapshotId:source.sourceTax.taxSnapshotId}};
}
function onlyReader(register){return {financialColdStateAvailable:true,financialSnapshot:options=>register.financialSnapshot(options),read(){throw Error('Full financial materialization was used.');},catalogImportReceipt(){throw Error('Legacy receipt lookup was used.');}};}

test('reader source proofs preserve frozen cents, tax and refunds without full financial projections',async()=>{
 const f=await fixture(),engine=onlyReader(f.register);assert.deepEqual(await readPaidSource(engine,f.expected),f.register.verifyPaidSource(f.expected));assert.deepEqual(await readSourcePayment(engine,f.source),f.register.sourcePayment(f.source));
 await f.register.refund(f.sale.id,request({lines:[{lineId:f.sale.lines[1].id,quantity:1}],reason:'SYNTHETIC unrelated retail refund',restock:true}));assert.equal((await readPaidSource(engine,f.expected)).paid,true);
 await f.register.refund(f.sale.id,request({lines:[{lineId:f.sale.lines[0].id,quantity:1}],reason:'SYNTHETIC installment refund'}));assert.deepEqual(await readPaidSource(engine,f.expected),f.register.verifyPaidSource(f.expected));assert.deepEqual(await readSourcePayment(engine,f.source),{paid:false,requiresReview:true,saleId:f.sale.id,receiptNumber:f.sale.receiptNumber});assert.equal((await readPaidSource(engine,f.expected)).refundedTotalCents,10750);
});
test('unavailable or unauthorized original data is never interpreted as an unpaid or absent service',async()=>{
 const f=await fixture();assert.deepEqual(await readPaidSources(onlyReader(f.register),[{...f.expected,saleId:randomUUID()},f.expected]),[null,f.register.verifyPaidSource(f.expected)]);
 const failure=new RegisterError('REGISTER_READER_SOURCE_INVALID','SYNTHETIC source unavailable',503),broken={financialSnapshot:async()=>{throw failure;}};await assert.rejects(readPaidSources(broken,[f.expected]),error=>error===failure);await assert.rejects(readSourcePayment(broken,f.source),error=>error===failure);
 let allowed=true;const reader=createLegacyFinancialReader({state:f.register.read(),authorizeNow:()=>allowed}),engine={financialSnapshot:async()=>reader};allowed=false;await assert.rejects(readPaidSources(engine,[f.expected]),{code:'REGISTER_READER_ACCESS_CHANGED'});
});
test('ambiguous repeated payments fail review rather than suggesting another charge',async()=>{
 const f=await fixture(),state=f.register.read(),duplicate=structuredClone(state.sales[f.sale.id]);duplicate.id=randomUUID();state.sales[duplicate.id]=duplicate;const engine={financialSnapshot:async()=>createLegacyFinancialReader({state})};await assert.rejects(readSourcePayment(engine,f.source),{code:'REGISTER_SOURCE_PAYMENT_REVIEW_REQUIRED'});
});
test('streamed stock proof matches original exact sorted UUID hash and detects sale-refund ABA',async()=>{
 const f=await fixture(),before=await readStocktakeItemProof(onlyReader(f.register),f.item.id);assert.deepEqual(before,stocktakeItemProof(f.register.read(),f.item.id));assert.equal(Object.keys(before).includes('assertCurrent'),false);
 let cart=await f.register.createCart(request());cart=await f.register.addItem(cart.id,request({expectedRevision:cart.revision,itemId:f.item.id,quantity:1}));const sale=await f.register.pay(cart.id,request({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:cart.totalCents}));await f.register.refund(sale.id,request({lines:[{lineId:sale.lines[0].id,quantity:1}],reason:'SYNTHETIC ABA count',restock:true}));
 const after=await readStocktakeItemProof(onlyReader(f.register),f.item.id);assert.equal(after.stockQuantity,before.stockQuantity);assert.notEqual(after.stockFingerprint,before.stockFingerprint);assert.deepEqual(after,stocktakeItemProof(f.register.read(),f.item.id));assert.throws(()=>before.assertCurrent(),{code:'REGISTER_READER_SOURCE_CHANGED'});assert.equal(after.assertCurrent(),true);
});
test('original typed receipt lookup stays available for minimal legacy providers but is refused after cold activation',async()=>{
 const id=randomUUID(),record={requestId:id,summary:{added:1}};let calls=0;const legacy={catalogImportReceipt:()=>{calls++;return record;}};assert.deepEqual(await readCatalogImportReceipt(legacy,{requestId:id}),record);assert.equal(calls,1);await assert.rejects(readCatalogImportReceipt({...legacy,financialColdStateAvailable:true},{requestId:id}),{code:'REGISTER_COLD_READER_REQUIRED'});assert.equal(calls,1);
 const state=initialRegisterState();state.catalogImportReceipts={[id]:{id,requestId:id,summary:{added:1}}};const reader=createLegacyFinancialReader({state});assert.deepEqual(await readCatalogImportReceipt({financialSnapshot:async()=>reader,read(){throw Error('Unsafe projection');},catalogImportReceipt(){throw Error('Unsafe old lookup');}},{requestId:id}),state.catalogImportReceipts[id]);
});
test('access binding retains original employee generation, owner lease and station across an awaited source',async()=>{
 for(const change of ['employee','generation','owner','station']){
  let actor={kind:'owner',authenticated:true,staffId:randomUUID(),name:'SYNTHETIC original owner',role:'supervisor',authVersion:1,authGeneration:randomUUID(),policyRevision:1};const session={stationId:PRIMARY_STATION_ID,stationName:'Synthetic first register',managerLeaseId:randomUUID(),managerCredentialEpoch:1,counterPermissionCheckNow:()=>actor},access=bindRegisterReadAccess(session,'owner');let release,enter;const wait=new Promise(resolve=>release=resolve),started=new Promise(resolve=>enter=resolve),id=randomUUID();const reader=createFinancialReader({head:{sequence:0,hash:''},authorizeNow:access.check,source:{has:()=>true,working:()=>({settings:{},catalog:{}}),async *scan(){},async get(){enter();await wait;return {id};}}}),pending=reader.get('catalogImportReceipts',id);await started;
  if(change==='employee')actor={...actor,staffId:randomUUID()};if(change==='generation')actor={...actor,authGeneration:randomUUID()};if(change==='owner')session.managerLeaseId=randomUUID();if(change==='station')session.stationId=SECONDARY_STATION_ID;release();await assert.rejects(pending,error=>['STAFF_SIGN_IN_CHANGED','REGISTER_READER_ACCESS_CHANGED','REGISTER_READER_STATION_CHANGED'].includes(error.code));
 }
});
