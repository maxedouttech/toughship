import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {createMemoryStore} from '../lib/store.mjs';
import {getPackingCatalog,savePackingCatalog,calculatePackingTotals,assertPackingSnapshotCurrent} from '../lib/packing.mjs';
import {calculatePackingTotals as clientTotals} from '../dist/packing-core.mjs';
import {buildCustomerReceipt,renderReceiptHtml,trackingUrl} from '../lib/receipts.mjs';
import {buildReport,reportToCsv,createMemoryReportStore} from '../lib/reports.mjs';
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';

const catalog={revision:1,items:[{id:'box-small',name:'Small box',unitPriceCents:275,unitCostCents:95,enabled:true},{id:'packing-labor',name:'Packing labor',unitPriceCents:425,unitCostCents:null,enabled:true}]};
const lines=[{itemId:'box-small',quantity:2},{itemId:'packing-labor',quantity:1}];
async function fixture(t){
  const f=await createShippingBrowserFixture({log:()=>{}});await f.store.update(data=>{data.packingCatalog=structuredClone(catalog);});
  f.server.listen(0,'127.0.0.1');await once(f.server,'listening');t.after(()=>new Promise(resolve=>{f.server.closeAllConnections();f.server.close(resolve);}));
  const base=`http://127.0.0.1:${f.server.address().port}`;let cookie='',csrf='';
  const request=async(path,payload)=>{const response=await fetch(base+path,{method:payload===undefined?'GET':'POST',headers:{cookie,...(payload===undefined?{}:{origin:base,'Content-Type':'application/json','X-CSRF-Token':csrf})},body:payload===undefined?undefined:JSON.stringify(payload)});if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];const body=(response.headers.get('content-type')||'').includes('json')?await response.json():await response.text();if(body.csrfToken)csrf=body.csrfToken;return {status:response.status,body,headers:response.headers};};
  await request('/api/session');
  const shipDate=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const boxes=[{weightLb:'2',weightOz:'0',length:'12',width:'9',height:'6',declaredValue:''},{weightLb:'3',weightOz:'0',length:'15',width:'10',height:'8',declaredValue:''}];
  const shipment={country:'US',destination:'10001',destinationCity:'New York',destinationState:'NY',destinationStreet:'456 QA Street',...boxes[0],shipDate,addressType:'residential',packaging:'own',signature:'none',contents:'',packages:boxes};
  const quote=async()=>{const r=await request('/api/rates',shipment);assert.equal(r.status,200,JSON.stringify(r.body));return r.body.quotes.find(q=>q.carrier==='ups');};
  const preparePayload=q=>({quoteId:q.id,contentsAllowed:true,recipientContact:{name:'QA Customer',phone:'+12125550101',email:'private-recipient@example.test'},packingLines:lines,packingCatalogRevision:1,expectedCustomerTotalCents:q.totalCents+975,ticketNumber:'SILVER-PACKING-TEST'});
  const manualPayload=()=>({requestId:randomUUID(),carrier:'usps',serviceName:'Ground Advantage',carrierCost:'10.00',expectedCustomerTotalCents:2175,ticketNumber:'SILVER-PACKING-MANUAL',trackingNumber:'QA-BOX-1',packageTrackingNumbers:['QA-BOX-1','QA-BOX-2'],recipientContact:{name:'QA Manual Customer',company:'QA Customer Company',phone:'2125550101',email:'private-manual@example.test'},packingLines:lines,packingCatalogRevision:1,paymentConfirmed:true,externalCompletionConfirmed:true,shipment});
  return {...f,request,shipment,quote,preparePayload,manualPayload};
}
test('starter catalog prices are unset and public catalog never includes store costs',async()=>{
  const store=createMemoryStore(),first=getPackingCatalog(store);assert.equal(first.revision,0);assert.equal(first.items.length,6);assert.ok(first.items.every(item=>item.unitPriceCents===null&&!Object.hasOwn(item,'unitCostCents')));
  assert.throws(()=>calculatePackingTotals([{itemId:'box-small',quantity:1}],getPackingCatalog(store,{includeCosts:true})),error=>error.code==='PACKING_PRICE_UNSET');
  const saved=await savePackingCatalog(store,{...catalog,expectedRevision:0});assert.equal(saved.revision,1);assert.equal(getPackingCatalog(store,{includeCosts:true}).items[0].unitCostCents,95);assert.equal(JSON.stringify(getPackingCatalog(store)).includes('unitCost'),false);
});
test('catalog saves validate exact cents, unique names and stale revisions without overwriting',async()=>{
  const store=createMemoryStore();await savePackingCatalog(store,{...catalog,expectedRevision:0});
  await assert.rejects(savePackingCatalog(store,{...catalog,expectedRevision:0}),error=>error.code==='PACKING_CATALOG_CHANGED');
  for(const price of [-1,1.5,'2.75',NaN,100000001])await assert.rejects(savePackingCatalog(store,{expectedRevision:1,items:[{...catalog.items[0],unitPriceCents:price}]}));
  await assert.rejects(savePackingCatalog(store,{expectedRevision:1,items:[catalog.items[0],catalog.items[0]]}));assert.deepEqual(getPackingCatalog(store,{includeCosts:true}),catalog);
});
test('retail packing calculation is exact, shares client behavior and treats missing costs as unknown',()=>{
  const result=calculatePackingTotals(lines,catalog),publicCatalog={...catalog,items:catalog.items.map(({unitCostCents,...item})=>item)};
  assert.equal(result.packingTotalCents,975);assert.equal(result.packingCostCents,null);assert.deepEqual(clientTotals(lines,publicCatalog).lines,result.lines.map(({unitCostCents,lineCostCents,...line})=>line));
  assert.equal(calculatePackingTotals([lines[0]],catalog).packingCostCents,190);assert.equal(calculatePackingTotals([],catalog).packingCostCents,0);
  for(const invalid of [[{itemId:'box-small',quantity:0}],[{itemId:'box-small',quantity:1.2}],[{itemId:'box-small',quantity:1001}],[lines[0],lines[0]],[{itemId:'unknown',quantity:1}]])assert.throws(()=>calculatePackingTotals(invalid,catalog));
  assert.throws(()=>calculatePackingTotals([lines[0]],{revision:2,items:[{...catalog.items[0],enabled:false}]}));
});
test('two-box website completion charges packing once, persists one ticket and exposes only retail receipt fields',async t=>{
  const f=await fixture(t),payload=f.manualPayload(),saved=await f.request('/api/shipments/manual',payload);assert.equal(saved.status,200,JSON.stringify(saved.body));
  assert.equal(saved.body.customerTotalCents,2175);assert.equal(saved.body.shippingCustomerTotalCents,1200);assert.equal(saved.body.packingTotalCents,975);assert.equal(saved.body.packageCount,2);assert.equal(JSON.stringify(saved.body).includes('unitCostCents'),false);
  const actual=await f.shipmentStore.get(saved.body.id);assert.equal(actual.packingLines[0].unitCostCents,95);assert.equal(actual.packingCostCents,null);
  assert.equal(JSON.stringify((await f.request('/api/shipments')).body).includes('packingCostCents'),false);
  const receipt=await f.request(`/api/shipments/${saved.body.id}/receipt`);assert.equal(receipt.status,200);assert.equal(receipt.body.paymentAttested,true);assert.equal(receipt.body.recipient.name,'QA Manual Customer');assert.equal(receipt.body.packages.length,2);assert.deepEqual(receipt.body.packages.map(box=>box.trackingNumber),['QA-BOX-1','QA-BOX-2']);
  assert.equal(receipt.body.ticketNumber,payload.ticketNumber);
  assert.equal(receipt.body.ticketLabel,'External receipt or ticket');
  assert.match(receipt.body.paymentNotice,/original payment receipt/);
  for(const privateText of ['unitCost','lineCost','packingCost','carrierEstimate','carrierCharge','markup','flatFee','private-manual@example.test','2125550101','dataBase64','managerPin'])assert.equal(JSON.stringify(receipt.body).includes(privateText),false,privateText);
  assert.equal(f.counters.purchases,0);assert.equal(f.counters.prints,0);
  const report=buildReport({records:await f.shipmentStore.listAll()});assert.equal(report.totals.rowCount,1);assert.equal(report.totals.boxCount,2);assert.equal(report.totals.packingRevenueCents,975);assert.equal(report.totals.packingUnknownCostCount,1);assert.equal(report.rows[0].shippingCustomerChargeCents,1200);assert.match(reportToCsv(report),/Packing retail USD/);
});
test('website record retries remain idempotent after catalog edits and different packing cannot reuse a request',async t=>{
  const f=await fixture(t),payload=f.manualPayload(),first=await f.request('/api/shipments/manual',payload);assert.equal(first.status,200);
  await f.store.update(data=>{data.packingCatalog.items=[];data.packingCatalog.revision++;});
  const repeat=await f.request('/api/shipments/manual',payload);assert.equal(repeat.status,200);assert.equal(repeat.body.id,first.body.id);
  const changed=await f.request('/api/shipments/manual',{...payload,packingLines:[{itemId:'box-small',quantity:1}]});assert.equal(changed.status,409);assert.equal(changed.body.code,'MANUAL_REQUEST_CONFLICT');assert.equal((await f.shipmentStore.listAll()).length,1);
});
test('removing every packing item saves an empty catalog and preserves completed receipt and reporting snapshots',async t=>{
  const f=await fixture(t),payload=f.manualPayload(),saved=await f.request('/api/shipments/manual',payload);assert.equal(saved.status,200);
  const recordBefore=await f.shipmentStore.get(saved.body.id),receiptBefore=(await f.request(`/api/shipments/${saved.body.id}/receipt`)).body;
  const removed=await savePackingCatalog(f.store,{expectedRevision:1,items:[]});assert.deepEqual(removed,{revision:2,items:[]});assert.deepEqual(getPackingCatalog(f.store),{revision:2,items:[]});assert.deepEqual(calculatePackingTotals([],getPackingCatalog(f.store,{includeCosts:true})).lines,[]);
  assert.deepEqual(await f.shipmentStore.get(saved.body.id),recordBefore);assert.deepEqual((await f.request(`/api/shipments/${saved.body.id}/receipt`)).body,receiptBefore);
  const report=buildReport({records:await f.shipmentStore.listAll()});assert.equal(report.totals.packingRevenueCents,975);assert.equal(report.rows[0].customerChargeCents,2175);assert.equal(report.rows[0].packingChargeCents,975);assert.equal(receiptBefore.packingLines[0].name,'Small box');
  const repeat=await f.request('/api/shipments/manual',payload);assert.equal(repeat.status,200);assert.equal(repeat.body.id,saved.body.id);assert.equal((await f.shipmentStore.listAll()).length,1);assert.equal(f.counters.purchases,0);assert.equal(f.counters.prints,0);
});
test('removing an item blocks an unpaid prepared purchase until the remaining packing total is reviewed',async t=>{
  const f=await fixture(t),quote=await f.quote(),payload=f.preparePayload(quote),prepared=await f.request('/api/shipments/prepare',payload);assert.equal(prepared.status,200);
  await savePackingCatalog(f.store,{expectedRevision:1,items:[catalog.items[1]]});
  const purchasePath=`/api/shipments/${prepared.body.id}/purchase`,stale=await f.request(purchasePath,{paymentConfirmed:true,customerTotalCents:prepared.body.customerTotalCents});assert.equal(stale.status,409);assert.equal(stale.body.code,'PACKING_ITEM_UNAVAILABLE');assert.equal(f.counters.purchases,0);assert.equal(f.counters.prints,0);assert.equal(f.store.read().shippingHold,undefined);assert.equal((await f.shipmentStore.get(prepared.body.id)).status,'prepared');
  const reviewed=await f.request('/api/shipments/prepare',{...payload,packingLines:[lines[1]],packingCatalogRevision:2,expectedCustomerTotalCents:quote.totalCents+425});assert.equal(reviewed.status,200);assert.equal(reviewed.body.id,prepared.body.id);assert.equal(reviewed.body.customerTotalCents,quote.totalCents+425);assert.equal(reviewed.body.packingLines.length,1);assert.equal(reviewed.body.packingLines[0].name,'Packing labor');
  const purchased=await f.request(purchasePath,{paymentConfirmed:true,customerTotalCents:reviewed.body.customerTotalCents});assert.equal(purchased.body.status,'purchased');assert.equal(f.counters.purchases,1);assert.equal(f.counters.prints,2);
});
test('stale website packing total is rejected before saving a completed record',async t=>{
  const f=await fixture(t);await f.store.update(data=>{data.packingCatalog.items[0].unitPriceCents++;});
  const result=await f.request('/api/shipments/manual',f.manualPayload());assert.equal(result.status,409);assert.equal(result.body.code,'MANUAL_PRICE_CHANGED');assert.equal((await f.shipmentStore.listAll()).length,0);
});
test('two-box API purchase requires the complete retail total, purchases once and prints both original labels',async t=>{
  const f=await fixture(t),quote=await f.quote(),prepared=await f.request('/api/shipments/prepare',f.preparePayload(quote));assert.equal(prepared.status,200,JSON.stringify(prepared.body));assert.equal(prepared.body.customerTotalCents,quote.totalCents+975);
  const path=`/api/shipments/${prepared.body.id}/purchase`;
  const wrong=await f.request(path,{paymentConfirmed:true,customerTotalCents:quote.totalCents});assert.equal(wrong.body.code,'PAYMENT_REQUIRED');assert.equal(f.counters.purchases,0);
  const purchase=await f.request(path,{paymentConfirmed:true,customerTotalCents:prepared.body.customerTotalCents});assert.equal(purchase.body.status,'purchased');assert.equal(f.counters.purchases,1);assert.equal(f.counters.prints,2);
  const receipt=(await f.request(`/api/shipments/${prepared.body.id}/receipt`)).body;assert.equal(receipt.completed,true);assert.equal(receipt.packages.length,2);assert.ok(receipt.packages.every(box=>box.trackingUrl.startsWith('https://www.ups.com/track?')));assert.equal(JSON.stringify(receipt).includes('private-recipient'),false);
  await f.request(path,{paymentConfirmed:true,customerTotalCents:prepared.body.customerTotalCents});assert.equal(f.counters.purchases,1);
});
test('catalog retail changes block an old prepared total and allow explicit preparation review on the same valid carrier quote',async t=>{
  const f=await fixture(t),quote=await f.quote(),payload=f.preparePayload(quote),first=(await f.request('/api/shipments/prepare',payload)).body;
  await f.store.update(data=>{data.packingCatalog.items[0].unitPriceCents=300;data.packingCatalog.revision++;});
  const stale=await f.request(`/api/shipments/${first.id}/purchase`,{paymentConfirmed:true,customerTotalCents:first.customerTotalCents});assert.equal(stale.body.code,'PACKING_PRICE_CHANGED');assert.equal(f.counters.purchases,0);assert.equal(f.store.read().shippingHold,undefined);
  assert.equal((await f.request('/api/shipments/prepare',payload)).body.code,'PACKING_CATALOG_CHANGED');
  const reviewed=await f.request('/api/shipments/prepare',{...payload,packingCatalogRevision:2,expectedCustomerTotalCents:payload.expectedCustomerTotalCents+50});assert.equal(reviewed.status,200);assert.equal(reviewed.body.id,first.id);assert.equal(reviewed.body.customerTotalCents,first.customerTotalCents+50);
  const final=await f.request(`/api/shipments/${first.id}/purchase`,{paymentConfirmed:true,customerTotalCents:reviewed.body.customerTotalCents});assert.equal(final.body.status,'purchased');assert.equal(f.counters.purchases,1);
});
test('a store cost change cannot alter an already prepared packing snapshot or customer quote',async()=>{
  const store=createMemoryStore({packingCatalog:structuredClone(catalog)}),packing=calculatePackingTotals(lines,catalog),job={packingLines:packing.lines,packingTotalCents:packing.packingTotalCents};
  await store.update(data=>{data.packingCatalog.items[0].unitCostCents=999;data.packingCatalog.revision++;});assert.doesNotThrow(()=>assertPackingSnapshotCurrent(job,store));assert.equal(job.packingLines[0].unitCostCents,95);
});
test('restored-account review blocks new preparation and an existing unpaid purchase',async t=>{
  const f=await fixture(t),q=await f.quote(),job=(await f.request('/api/shipments/prepare',f.preparePayload(q))).body;
  await f.store.update(data=>{data.restoreReviewRequired={at:new Date().toISOString()};});
  assert.equal((await f.request(`/api/shipments/${job.id}/purchase`,{paymentConfirmed:true,customerTotalCents:job.customerTotalCents})).body.code,'RESTORE_REVIEW_REQUIRED');
  assert.equal((await f.request('/api/shipments/prepare',f.preparePayload(q))).body.code,'RESTORE_REVIEW_REQUIRED');assert.equal(f.counters.purchases,0);
});
test('receipt renderer escapes user text, whitelists tracking links and distinguishes incomplete and voided records',()=>{
  const job={id:randomUUID(),createdAt:new Date().toISOString(),carrier:'usps',serviceName:'<img src=x onerror=alert(1)>',status:'prepared',customerTotalCents:1200,carrierEstimateCents:1000,payment:{confirmed:true},shipment:{destinationStreet:'<script>alert(1)</script>',destination:'10001',country:'US'},labels:[{dataBase64:'PRIVATE-LABEL'}],secret:'PRIVATE-KEY'};
  const data=buildCustomerReceipt(job,{businessName:'<script>evil()</script>',markupPercent:'20',origin:{streetLines:[]}}),html=renderReceiptHtml(data,{paper:'4x6'});assert.equal(data.paymentAttested,false);assert.match(data.documentTitle,/estimate/);assert.equal(html.includes('<script>'),false);assert.match(html,/&lt;script&gt;/);assert.equal(html.includes('PRIVATE-KEY'),false);assert.match(html,/@page\{size:4in 6in/);assert.equal(trackingUrl('usps','javascript:alert(1)'),null);assert.equal(trackingUrl('unknown','123'),null);
  assert.equal(buildCustomerReceipt({...job,status:'voided'}).paymentAttested,false);assert.throws(()=>renderReceiptHtml(data,{paper:'bad'}));
});
test('new packing reports roundtrip and legacy snapshots migrate without fabricated revenue or costs',async()=>{
  const record={id:randomUUID(),createdAt:new Date().toISOString(),carrier:'ups',status:'purchased',source:'api',serviceName:'Ground',customerTotalCents:2175,shippingCustomerTotalCents:1200,packingTotalCents:975,packingCostCents:190,carrierChargeCents:1000,payment:{confirmed:true}};
  const report=buildReport({records:[record]});assert.equal(report.totals.packingKnownCostCents,190);assert.equal(report.totals.confirmedDifferenceCents,1175);assert.match(report.notice,/packing costs/);
  const store=createMemoryReportStore(),saved=await store.save(report);assert.equal((await store.get(saved.id)).totals.packingRevenueCents,975);
  const legacy=buildReport({records:[{...record,customerTotalCents:1200,shippingCustomerTotalCents:undefined,packingTotalCents:undefined,packingCostCents:undefined}]});for(const key of ['packingRevenueCents','packingKnownCostCents','packingUnknownCostCount'])delete legacy.totals[key];for(const row of legacy.rows)for(const key of ['shippingCustomerChargeCents','packingChargeCents','packingCostCents'])delete row[key];const migrated=await store.save(legacy);assert.equal(migrated.totals.packingRevenueCents,0);assert.equal(migrated.rows[0].packingCostCents,0);
});
