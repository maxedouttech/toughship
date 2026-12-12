import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createCipheriv,createDecipheriv,createHash} from 'node:crypto';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createMemoryStore} from '../lib/store.mjs';
import {validatePackingCatalog,getPackingCatalog,savePackingCatalog,calculatePackingTotals,packingPriceSnapshot,assertPackingSnapshotCurrent} from '../lib/packing.mjs';
import {calculatePackingTotals as clientPacking} from '../dist/packing-core.mjs';
import {packingFingerprint,shippingFingerprint,validateRegisterState} from '../lib/register.mjs';
import {normalizeShipment} from '../lib/shipment.mjs';
import {PRIMARY_STATION_ID as A,SECONDARY_STATION_ID as B} from '../lib/station-context.mjs';
import {createRegisterStore,replayRegisterEvents} from '../lib/register-store.mjs';
import {buildRetailReport} from '../lib/retail-reports.mjs';
import {easyPostApiFixture,settings,packageDetails,recipientContact,boxes} from './easypost-fixture.mjs';

const req=patch=>({requestId:randomUUID(),...patch});
const taxRules={products:{exempt:true},packing:{exempt:true},postage:{exempt:true},services:{exempt:true}};
const product=patch=>({id:randomUUID(),name:'ISOLATED counted boxes',category:'packing',unitPriceCents:999,barcode:'ISOLATED-BOX',trackStock:true,stockQuantity:10,reorderPoint:1,active:true,...patch});
const pack=(inventoryItemId,patch={})=>({id:'small-box',name:'ISOLATED packing charge',unitPriceCents:350,unitCostCents:100,enabled:true,...(inventoryItemId?{inventoryItemId}:{}),...patch});
const payment=cart=>req({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:cart.totalCents});
const ok=response=>{assert.equal(response.status,200,JSON.stringify(response.body));return response.body;};
async function fixture(t,{stock=10,linked=true}={}){
  const f=await easyPostApiFixture(t,{useRealRegister:true});ok(await f.configure());
  ok(await f.request('/api/register/settings',req({expectedRevision:0,taxRules})));
  const supply=product({stockQuantity:stock}),other=product({barcode:'ISOLATED-OTHER',name:'ISOLATED other boxes',stockQuantity:30});
  ok(await f.request('/api/register/catalog',req({expectedRevision:0,items:[supply,other]})));
  ok(await f.request('/api/packing/catalog',{expectedRevision:0,items:[pack(linked?supply.id:undefined)]}));
  const stockNow=async()=>ok(await f.request('/api/register/catalog')).items.find(item=>item.id===supply.id).stockQuantity;
  const auto=async(quantity=2)=>{
    const packingLines=[{itemId:'small-box',quantity}],job=await f.prepare({details:{...packageDetails,packages:boxes},payload:{packingLines,packingCatalogRevision:1,expectedCustomerTotalCents:12000+quantity*350}});
    const created=ok(await f.request('/api/register/carts',req()));
    const cart=ok(await f.request(`/api/register/carts/${created.id}/shipping`,req({expectedRevision:created.revision,quoteId:job.quoteId,shipmentId:job.id,packingLines,packingCatalogRevision:1})));
    return {job,cart,packingLines};
  };
  const manual=async(quantity=2,detailsPatch={})=>{
    const packingLines=[{itemId:'small-box',quantity}],details={...packageDetails,packages:boxes,...detailsPatch},created=ok(await f.request('/api/register/carts',req()));
    const payload={carrier:'ups',serviceName:'Ground',carrierCostCents:10000,shipment:details,packingLines,packingCatalogRevision:1,allBoxesConfirmed:true};
    const cart=ok(await f.request(`/api/register/carts/${created.id}/manual-shipping`,req({expectedRevision:created.revision,...payload})));
    return {cart,payload,packingLines,details};
  };
  return {...f,supply,other,stockNow,auto,manual};
}

test('packing stock links are optional UUIDs and legacy packing fingerprints remain byte-compatible',()=>{
  const id=randomUUID(),legacy={revision:2,items:[pack()]},linked={revision:2,items:[pack(id.toUpperCase())]};
  assert.deepEqual(validatePackingCatalog(legacy),legacy);assert.equal(validatePackingCatalog(linked).items[0].inventoryItemId,id);
  for(const inventoryItemId of ['fake',{},42])assert.throws(()=>validatePackingCatalog({revision:0,items:[pack(undefined,{inventoryItemId})]}),{code:'INVALID_PACKING_STOCK_LINK'});
  for(const inventoryItemId of [null,'',undefined])assert.equal(Object.hasOwn(validatePackingCatalog({revision:0,items:[pack(undefined,{inventoryItemId})]}).items[0],'inventoryItemId'),false);
  const lines=calculatePackingTotals([{itemId:'small-box',quantity:2}],legacy).lines;
  const original=createHash('sha256').update(JSON.stringify(lines.map(({itemId,name,quantity,unitPriceCents,lineTotalCents})=>({itemId,name,quantity,unitPriceCents,lineTotalCents})))).digest('hex');
  assert.equal(packingFingerprint(lines),original);assert.equal('unitCostCents' in getPackingCatalog(linked).items[0],false);
});

test('packing setup accepts only active tracked products or packing items and rejects invalid links without overwriting',async()=>{
  const store=createMemoryStore(),supply=product(),payload={expectedRevision:0,items:[pack(supply.id)]};
  for(const inventoryCatalog of [undefined,{items:[]},...['active','trackStock','category'].map(key=>({items:[{...supply,[key]:key==='category'?'services':false}]}))]){
    await assert.rejects(savePackingCatalog(store,payload,{inventoryCatalog}),{code:'PACKING_STOCK_ITEM_UNAVAILABLE'});assert.equal(getPackingCatalog(store).revision,0);
  }
  const saved=await savePackingCatalog(store,payload,{inventoryCatalog:{items:[supply]}});assert.equal(saved.items[0].inventoryItemId,supply.id);
  await assert.rejects(savePackingCatalog(store,{...payload,items:[pack()]},{inventoryCatalog:{items:[supply]}}),{code:'PACKING_CATALOG_CHANGED'});
  assert.equal(getPackingCatalog(store).items[0].inventoryItemId,supply.id);
});

test('a packing link queued after owner access ends is refused before the saved catalog changes',async()=>{
  const store=createMemoryStore(),supply=product();let release,allowed=true,checks=0;
  const gate=new Promise(resolve=>release=resolve),holding=store.update(async()=>{await gate;});
  const pending=savePackingCatalog(store,{expectedRevision:0,items:[pack(supply.id)]},{inventoryCatalog:{items:[supply]},authorizeNow(){checks++;if(!allowed)throw Object.assign(Error('Owner locked'),{code:'OWNER_LOCKED'});}});
  allowed=false;release();await holding;await assert.rejects(pending,{code:'OWNER_LOCKED'});assert.equal(checks,1);assert.equal(getPackingCatalog(store).revision,0);
});

test('stock links survive canonical packing snapshots and changing only the link invalidates unpaid shipment review',async()=>{
  const supply=product(),catalog={revision:1,items:[pack(supply.id)]},lines=[{itemId:'small-box',quantity:2}],store=createMemoryStore({packingCatalog:catalog});
  const result=calculatePackingTotals(lines,catalog);assert.equal(result.lines[0].inventoryItemId,supply.id);assert.equal(result.packingTotalCents,700);assert.equal(result.lines[0].unitCostCents,100);
  const client=clientPacking(lines,catalog);assert.equal(client.lines[0].inventoryItemId,supply.id);assert.equal(client.packingTotalCents,result.packingTotalCents);
  const job={packingLines:result.lines,packingTotalCents:700};assert.doesNotThrow(()=>assertPackingSnapshotCurrent(job,store));
  await store.update(data=>{data.packingCatalog.items[0].inventoryItemId=randomUUID();});assert.throws(()=>assertPackingSnapshotCurrent(job,store),{code:'PACKING_PRICE_CHANGED'});
  assert.equal(packingPriceSnapshot(lines,store).packingTotalCents,700);
});

test('two-box API shipping deducts linked supplies once at saved payment and never again for purchase or replay',async t=>{
  const f=await fixture(t),{cart,job}=await f.auto();assert.equal(await f.stockNow(),10);assert.equal(cart.subtotalCents,12700);assert.equal(cart.lines.find(l=>l.shippingPart==='packing').packingStockItemId,f.supply.id);
  const pay=payment(cart),sale=ok(await f.request(`/api/register/carts/${cart.id}/pay`,pay));assert.equal(await f.stockNow(),8);assert.equal(sale.lines.find(l=>l.shippingPart==='packing').inventoryTracked,true);
  assert.equal(ok(await f.request(`/api/register/carts/${cart.id}/pay`,pay)).id,sale.id);assert.equal(await f.stockNow(),8);
  const bought=ok(await f.request(`/api/shipments/${job.id}/purchase`,{saleId:sale.id,customerTotalCents:12700}));assert.equal(bought.labelCount,2);assert.equal(f.buyCount(),1);
  ok(await f.request(`/api/shipments/${job.id}/purchase`,{saleId:sale.id}));assert.equal(f.buyCount(),1);assert.equal(await f.stockNow(),8);
});

test('two-box carrier-website shipping freezes its original stock link and completion does not deduct twice',async t=>{
  const f=await fixture(t),{cart,packingLines,details}=await f.manual(),sale=ok(await f.request(`/api/register/carts/${cart.id}/pay`,payment(cart)));assert.equal(await f.stockNow(),8);
  const completion={requestId:randomUUID(),saleId:sale.id,carrier:'ups',serviceName:'Ground',carrierCost:'100.00',expectedCustomerTotalCents:12700,externalCompletionConfirmed:true,shipment:details,recipientContact,packingLines,packingCatalogRevision:1,trackingNumber:'ISOLATED-BOX-1',packageTrackingNumbers:['ISOLATED-BOX-1','ISOLATED-BOX-2']};
  const saved=ok(await f.request('/api/shipments/manual',completion));assert.equal(saved.saleId,sale.id);assert.equal(ok(await f.request('/api/shipments/manual',completion)).id,saved.id);assert.equal(await f.stockNow(),8);assert.equal(f.buyCount(),0);assert.equal(f.prints(),0);
});

test('competing checkout requests for the last supplies commit one complete sale and no negative stock',async t=>{
  const f=await fixture(t,{stock:2}),one=await f.manual(),two=await f.manual(2,{destination:'10002'});
  const results=await Promise.all([one,two].map(({cart})=>f.request(`/api/register/carts/${cart.id}/pay`,payment(cart))));
  assert.equal(results.filter(v=>v.status===200).length,1);assert.equal(results.find(v=>v.status!==200).body.code,'REGISTER_INSUFFICIENT_STOCK');assert.equal(await f.stockNow(),0);
  const receipts=ok(await f.request('/api/register/sales')).sales;assert.equal(receipts.length,1);assert.equal(receipts[0].subtotalCents,12700);assert.equal(f.buyCount(),0);
  const loser=[one,two][results.findIndex(v=>v.status!==200)].cart;assert.equal(ok(await f.request(`/api/register/carts/${loser.id}`)).status,'open');
});

test('retail and shipping charges use the same supply count and shortage rolls back the entire payment',async t=>{
  const f=await fixture(t,{stock:2}),{cart}=await f.auto();
  const combined=ok(await f.request(`/api/register/carts/${cart.id}/lines`,req({expectedRevision:cart.revision,itemId:f.supply.id,quantity:1})));
  const failed=await f.request(`/api/register/carts/${combined.id}/pay`,payment(combined));assert.equal(failed.body.code,'REGISTER_INSUFFICIENT_STOCK');assert.equal(await f.stockNow(),2);assert.equal(ok(await f.request('/api/register/sales')).sales.length,0);
  ok(await f.request(`/api/register/carts/${combined.id}/abandon`,req({expectedRevision:combined.revision})));assert.equal(await f.stockNow(),2);
});

test('an unavailable or no-longer-tracked linked item blocks payment without silently skipping stock',async t=>{
  for(const patch of [{active:false},{trackStock:false}]){
    const f=await fixture(t),{cart}=await f.auto(),catalog=ok(await f.request('/api/register/catalog'));
    ok(await f.request('/api/register/catalog',req({expectedRevision:catalog.revision,items:catalog.items.map(item=>item.id===f.supply.id?{...item,...patch}:item)})));
    const refreshed=ok(await f.request(`/api/register/carts/${cart.id}/review`,req({expectedRevision:cart.revision})));
    const response=await f.request(`/api/register/carts/${cart.id}/pay`,payment(refreshed));assert.equal(response.body.code,'REGISTER_ITEM_UNAVAILABLE');assert.equal(ok(await f.request('/api/register/sales')).sales.length,0);
    const all=ok(await f.request('/api/register/catalog?costs=1'));assert.equal(all.items.find(item=>item.id===f.supply.id).stockQuantity,10);
  }
});

test('packing sale keeps its packing price when linked retail price changes and still requires review',async t=>{
  const f=await fixture(t),{cart}=await f.auto(),catalog=ok(await f.request('/api/register/catalog'));
  ok(await f.request('/api/register/catalog',req({expectedRevision:catalog.revision,items:catalog.items.map(item=>item.id===f.supply.id?{...item,unitPriceCents:12345}:item)})));
  assert.equal((await f.request(`/api/register/carts/${cart.id}/pay`,payment(cart))).body.code,'REGISTER_PRICE_REVIEW_REQUIRED');
  const reviewed=ok(await f.request(`/api/register/carts/${cart.id}/review`,req({expectedRevision:cart.revision})));assert.equal(reviewed.lines.find(line=>line.shippingPart==='packing').unitPriceCents,350);
  const sale=ok(await f.request(`/api/register/carts/${cart.id}/pay`,payment(reviewed)));assert.equal(sale.subtotalCents,12700);assert.equal(await f.stockNow(),8);
});

test('refunds restore only explicitly returned supplies to the original item even after a new stock link is chosen',async t=>{
  const f=await fixture(t),{cart}=await f.auto(),sale=ok(await f.request(`/api/register/carts/${cart.id}/pay`,payment(cart))),line=sale.lines.find(value=>value.shippingPart==='packing');
  ok(await f.request('/api/packing/catalog',{expectedRevision:1,items:[pack(f.other.id)]}));
  ok(await f.request(`/api/register/sales/${sale.id}/refunds`,req({lines:[{lineId:line.id,quantity:1}],reason:'ISOLATED used supply refund',restock:false})));assert.equal(await f.stockNow(),8);
  const request=req({lines:[{lineId:line.id,quantity:1}],reason:'ISOLATED unused supply returned',restock:true}),refund=ok(await f.request(`/api/register/sales/${sale.id}/refunds`,request));assert.equal(refund.lines[0].restocked,true);assert.equal(await f.stockNow(),9);
  assert.equal(ok(await f.request(`/api/register/sales/${sale.id}/refunds`,request)).id,refund.id);assert.equal(await f.stockNow(),9);assert.equal(ok(await f.request('/api/register/catalog')).items.find(item=>item.id===f.other.id).stockQuantity,30);
  assert.equal((await f.request(`/api/register/sales/${sale.id}/refunds`,req({lines:[{lineId:line.id,quantity:1}],reason:'ISOLATED extra refund',restock:true}))).body.code,'REGISTER_REFUND_EXCEEDS_SALE');assert.equal(await f.stockNow(),9);
});

test('changing a packing stock link on an unpaid quote stops checkout with both original counts untouched',async t=>{
  const f=await fixture(t),{cart}=await f.auto();ok(await f.request('/api/packing/catalog',{expectedRevision:1,items:[pack(f.other.id)]}));
  const response=await f.request(`/api/register/carts/${cart.id}/pay`,payment(cart));assert.notEqual(response.status,200);assert.ok(['PACKING_PRICE_CHANGED','PACKING_CATALOG_CHANGED'].includes(response.body.code),JSON.stringify(response.body));assert.equal(await f.stockNow(),10);assert.equal(ok(await f.request('/api/register/sales')).sales.length,0);
});

test('unlinked legacy packing charges keep working without touching a matching inventory name or stock',async t=>{
  const f=await fixture(t,{linked:false}),{cart}=await f.auto();assert.equal('packingStockItemId' in cart.lines.find(line=>line.shippingPart==='packing'),false);
  const sale=ok(await f.request(`/api/register/carts/${cart.id}/pay`,payment(cart)));assert.equal(sale.subtotalCents,12700);assert.equal(await f.stockNow(),10);
  const line=sale.lines.find(value=>value.shippingPart==='packing'),refund=ok(await f.request(`/api/register/sales/${sale.id}/refunds`,req({lines:[{lineId:line.id,quantity:2}],reason:'ISOLATED unlinked refund',restock:true})));assert.equal(refund.lines[0].restocked,false);assert.equal(await f.stockNow(),10);
});

test('packing-link setup retains the actual API owner and CSRF gates',async t=>{
  const f=await fixture(t),payload={expectedRevision:1,items:[pack(f.other.id)]};
  assert.equal((await f.request('/api/packing/catalog',payload,{headers:{'x-csrf-token':''}})).status,403);await f.request('/api/lock',{});assert.equal((await f.request('/api/packing/catalog',payload)).status,401);
  assert.equal(getPackingCatalog(f.store).revision,1);assert.equal(getPackingCatalog(f.store).items[0].inventoryItemId,f.supply.id);
});

test('per-item reports include original linked packing revenue, units, refunds and stock changes exactly once',async t=>{
  const f=await fixture(t),{cart}=await f.auto(),sale=ok(await f.request(`/api/register/carts/${cart.id}/pay`,payment(cart)));
  let retail=ok(await f.request('/api/register/carts',req()));retail=ok(await f.request(`/api/register/carts/${retail.id}/lines`,req({expectedRevision:retail.revision,itemId:f.supply.id,quantity:1})));const retailSale=ok(await f.request(`/api/register/carts/${retail.id}/pay`,payment(retail)));
  const packingLine=sale.lines.find(line=>line.shippingPart==='packing'),refund=ok(await f.request(`/api/register/sales/${sale.id}/refunds`,req({lines:[{lineId:packingLine.id,quantity:1}],reason:'ISOLATED report refund',restock:false})));
  ok(await f.request('/api/packing/catalog',{expectedRevision:1,items:[pack(f.other.id)]}));
  const report=kind=>f.request(`/api/register/retail-reports?kind=${kind}&from=2099-01-02&to=2099-01-02&itemId=${f.supply.id}`),detail=ok(await report('item'));
  assert.equal(detail.summary.unitsSold,3);assert.equal(detail.summary.unitsRefunded,1);assert.equal(detail.summary.soldSubtotalCents,1699);assert.equal(detail.summary.refundedSubtotalCents,350);assert.equal(detail.summary.netSalesCents,1349);assert.ok(detail.rows.some(row=>row.nameAtSale==='ISOLATED packing charge'&&row.subtotalCents===700));
  const items=ok(await report('items'));assert.equal(items.rows.length,1);assert.equal(items.rows[0].id,f.supply.id);assert.equal(items.rows[0].netSalesCents,1349);
  const refunds=ok(await report('refunds'));assert.equal(refunds.rows.length,1);assert.equal(refunds.rows[0].subtotalCents,350);
  const movements=ok(await report('movements')),saleMovements=movements.rows.filter(row=>row.kind==='sale');assert.equal(saleMovements.length,2);assert.equal(saleMovements.reduce((n,row)=>n+row.quantityDelta,0),-3);assert.equal(movements.rows.find(row=>row.kind==='opening_stock').quantityDelta,10);assert.ok(movements.rows.every(row=>row.stationId!=='unassigned'));
  const overview=ok(await f.request('/api/register/retail-reports?kind=overview&from=2099-01-02&to=2099-01-02'));assert.equal(overview.summary.soldSubtotalCents,13699);assert.equal(overview.summary.netSalesCents,13349);
  const historic=buildRetailReport({catalog:{items:[]},sales:{[sale.id]:sale,[retailSale.id]:retailSale},refunds:{[refund.id]:refund}},{kind:'item',from:'2099-01-02',to:'2099-01-02',itemId:f.supply.id},{capturedAt:f.clock.value});assert.equal(historic.item.historicalOnly,true);assert.equal(historic.summary.netSalesCents,1349);
});

test('moving an unpaid linked packing sale to another register preserves supplies and records the employee and drawer that collect payment',async()=>{
  const supply=product(),catalog={revision:1,items:[pack(supply.id)]},packing=calculatePackingTotals([{itemId:'small-box',quantity:2}],catalog),rawShipment={...packageDetails,packages:boxes},shipment=normalizeShipment(rawShipment,settings,'2099-01-02');
  const quote=async()=>({carrier:'ups',serviceName:'Ground',shipment,rawShipment,shippingCustomerTotalCents:12000,packing,totalCents:12700,shipmentFingerprint:shippingFingerprint(shipment),canonicalFingerprint:'c'.repeat(64)}),register=await createRegisterStore({memory:true,business:()=>settings,verifyManualShipping:quote});
  const employee=(stationId,name)=>{const actor={kind:'staff',staffId:randomUUID(),name,role:'supervisor',authenticated:true};return {stationId,stationName:stationId===A?'ISOLATED front counter':'ISOLATED back counter',sharedStore:true,stationAuthorizationCheckNow:()=>true,counterActor:actor,counterPermissionCheckNow:()=>actor,counterPermissionCheck:async()=>actor};},alice=employee(A,'ISOLATED Alice'),bob=employee(B,'ISOLATED Bob');
  await register.configure(req({expectedRevision:0,taxRules}));await register.saveCatalog(req({expectedRevision:0,items:[supply]}));await register.openTill(req({openingCashCents:1000}),alice);await register.openTill(req({openingCashCents:2000}),bob);
  let cart=await register.createCart(req(),alice);cart=await register.addManualShipping(cart.id,req({expectedRevision:cart.revision,carrier:'ups',serviceName:'Ground',carrierCostCents:10000,shipment:rawShipment,packingLines:[{itemId:'small-box',quantity:2}],packingCatalogRevision:1,allBoxesConfirmed:true}),alice);
  const before=structuredClone(cart.lines),moved=await register.resumeUnpaidCart(cart.id,req({expectedRevision:cart.revision}),bob);assert.deepEqual(moved.lines,before);assert.equal(register.catalog().items[0].stockQuantity,10);assert.equal(moved.transfers[0].actor.staffId,bob.counterActor.staffId);
  await assert.rejects(register.pay(cart.id,payment(cart),alice),{code:'REGISTER_CART_OTHER_STATION'});
  const request=payment(moved),sale=await register.pay(moved.id,request,bob);assert.equal(sale.stationId,B);assert.equal(sale.actor.staffId,bob.counterActor.staffId);assert.equal(register.catalog().items[0].stockQuantity,8);assert.equal(register.till({},alice).current.expectedCashCents,1000);assert.equal(register.till({},bob).current.expectedCashCents,14700);assert.equal((await register.pay(moved.id,request,bob)).id,sale.id);assert.equal(register.catalog().items[0].stockQuantity,8);
  const group=sale.lines.find(line=>line.shippingPart==='packing'),proof=register.paidManualContinuation(sale.id,group.shipping.manualId,bob);assert.equal(proof.packingLines[0].inventoryItemId,supply.id);assert.equal(proof.stationId,B);
});

function testCipher(){const key=randomBytes(32);return {id:'packing-stock-isolated-aes',async encrypt(text){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(text,'utf8'),c.final(),c.getAuthTag()]).toString('base64');},async decrypt(value){const b=Buffer.from(value,'base64'),d=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));d.setAuthTag(b.subarray(-16));return Buffer.concat([d.update(b.subarray(12,-16)),d.final()]).toString('utf8');}};}
test('failed encrypted payment writes preserve supplies and the protected journal reopens with one original stock movement',async t=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'shipsimple-packing-stock-'));t.after(()=>rm(directory,{recursive:true,force:true}));const base=testCipher();let failWrite=false;
  const cipher={...base,async encrypt(value){if(failWrite)throw Error('ISOLATED interrupted secure write');return base.encrypt(value);}},supply=product(),quoteId=randomUUID(),jobId=randomUUID(),catalog={revision:1,items:[pack(supply.id)]},packing=calculatePackingTotals([{itemId:'small-box',quantity:2}],catalog),job={id:jobId,status:'prepared',quoteId,customerTotalCents:12700,packingLines:packing.lines,shipment:{packages:[{weightOunces:16}]}};
  const options={directory,cipher,restrictPermissions:false,business:()=>settings,verifyShipment:async()=>structuredClone(job),verifyQuote:async()=>({quote:{id:quoteId,carrier:'ups',serviceName:'Ground',totalCents:12000},packing,totalCents:12700,expiresAt:Date.now()+600000})},register=await createRegisterStore(options);
  await register.configure(req({expectedRevision:0,taxRules}));await register.saveCatalog(req({expectedRevision:0,items:[supply]}));let cart=await register.createCart(req());cart=await register.addShipping(cart.id,req({expectedRevision:cart.revision,quoteId,shipmentId:jobId}));const pay=payment(cart);
  failWrite=true;await assert.rejects(register.pay(cart.id,pay),{code:'REGISTER_STORAGE_UNAVAILABLE'});assert.equal(register.catalog().items[0].stockQuantity,10);assert.equal(register.cart(cart.id).status,'open');assert.equal(Object.keys(register.read().stockAdjustments).length,0);
  failWrite=false;const sale=await register.pay(cart.id,pay);assert.equal((await register.pay(cart.id,pay)).id,sale.id);const reopened=await createRegisterStore(options),state=reopened.read();assert.equal(state.catalog.items[0].stockQuantity,8);assert.equal(Object.keys(state.sales).length,1);assert.equal(Object.values(state.stockAdjustments).length,1);assert.equal(Object.values(state.stockAdjustments)[0].delta,-2);
  const eventFolder=path.join(directory,'events'),events=await Promise.all((await readdir(eventFolder)).map(async file=>JSON.parse(await cipher.decrypt(JSON.parse(await readFile(path.join(eventFolder,file),'utf8')).ciphertext))));assert.equal(replayRegisterEvents(events).state.sales[sale.id].lines.find(line=>line.shippingPart==='packing').packingStockItemId,supply.id);
  const malformed=structuredClone(state);malformed.sales[sale.id].lines.find(line=>line.shippingPart==='packing').packingStockItemId='invalid';assert.throws(()=>validateRegisterState(malformed),{code:'REGISTER_STORAGE_UNAVAILABLE'});
});
