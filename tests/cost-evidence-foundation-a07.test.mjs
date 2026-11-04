import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createRegisterStore} from '../lib/register-store.mjs';
import {renderRegisterReceiptHtml} from '../lib/receipts.mjs';
import {buildRetailReport} from '../lib/retail-reports.mjs';
import {PRIMARY_STATION_ID as A,SECONDARY_STATION_ID as B} from '../lib/station-context.mjs';
import {COST_EVIDENCE_LIMITS,costEvidenceFingerprint,snapshotNewCatalogCosts,validateCostEvidence,validateCostEvidenceSource,readRecordedCostEvidence,allocateOriginalCostShare,recordedRefundCost} from '../lib/cost-evidence-core.mjs';

const request=extra=>({requestId:randomUUID(),...extra}),rules=Object.fromEntries(['products','packing','postage','services'].map(k=>[k,{exempt:true}]));
const product=extra=>({id:randomUUID(),name:'SYNTHETIC Cost foundation product',barcode:randomUUID(),category:'products',active:true,trackStock:true,stockQuantity:20,reorderPoint:0,unitPriceCents:199,unitCostCents:72,...extra});
const actor={kind:'owner',authenticated:true,name:'SYNTHETIC OWNER'};
const station=id=>({stationId:id,stationName:id===A?'SYNTHETIC Front':'SYNTHETIC Back',counterActor:actor,counterPermissionCheck:async()=>actor,counterPermissionCheckNow:()=>actor});
async function fixture(items=[product()],options={}){
 const register=await createRegisterStore({memory:true,now:()=>Date.UTC(2099,1,1,18),...options});
 await register.configure(request({expectedRevision:0,taxRules:rules}));await register.saveCatalog(request({expectedRevision:0,items}));
 const cart=async(item=items[0],quantity=1,session=station(A))=>{let c=await register.createCart(request(),session);return register.addItem(c.id,request({expectedRevision:c.revision,itemId:item.id,quantity}),session);};
 const pay=async(c,session=station(A))=>register.pay(c.id,request({expectedRevision:c.revision,tenderType:'cash',tenderedCents:c.totalCents}),session);
 const snapshot=sale=>snapshotNewCatalogCosts({kind:'sale',source:register.read().sales[sale.id],catalog:register.catalog({manager:true})});
 return {register,items,cart,pay,snapshot};
}
const invalid=fn=>assert.throws(fn,{code:'COST_EVIDENCE_INVALID'});

test('explicit zero is a known catalog estimate while absent cost stays unknown',async()=>{
 const zero=product({unitCostCents:0}),missing=product();delete missing.unitCostCents;
 const f=await fixture([zero,missing]);let c=await f.cart(zero,2);c=await f.register.addItem(c.id,request({expectedRevision:c.revision,itemId:missing.id,quantity:3}),station(A));const sale=await f.pay(c),record=f.snapshot(sale);
 assert.deepEqual(record.lines[0].cost,{status:'known',basis:'catalog_estimate',unitCostCents:0,totalCostCents:0});
 assert.deepEqual(record.lines[1].cost,{status:'unknown',reason:'catalog_cost_missing'});assert.notEqual(record.id,sale.id);assert.equal(validateCostEvidenceSource(record,{kind:'sale',source:f.register.read().sales[sale.id]}),true);
});

test('recorded cost and original source survive later catalog price, cost and availability edits',async()=>{
 const f=await fixture(),sale=await f.pay(await f.cart(undefined,3)),record=f.snapshot(sale),original=JSON.stringify(record),catalog=f.register.catalog({manager:true});
 await f.register.saveCatalog(request({expectedRevision:catalog.revision,items:catalog.items.map(i=>({...i,unitCostCents:999,unitPriceCents:1299,active:false}))}));
 assert.equal(readRecordedCostEvidence({kind:'sale',source:f.register.read().sales[sale.id],evidence:record}).evidence.lines[0].cost.totalCostCents,216);assert.equal(JSON.stringify(record),original);
 const view=readRecordedCostEvidence({kind:'sale',source:f.register.read().sales[sale.id],evidence:record});view.evidence.lines[0].cost.unitCostCents=1;assert.equal(record.lines[0].cost.unitCostCents,72);
});

test('a sold-out item can be retired without losing or changing its private original estimate',async()=>{
 const f=await fixture([product({stockQuantity:1})]),sale=await f.pay(await f.cart()),record=f.snapshot(sale);let catalog=f.register.catalog({manager:true});
 await f.register.saveCatalog(request({expectedRevision:catalog.revision,items:catalog.items.map(item=>({...item,active:false}))}));catalog=f.register.catalog({manager:true});
 const owner={catalogAuthorizationCheckNow(){},catalogRetirementCheckNow(){return true;},catalogActorNow:()=>({kind:'staff',staffId:randomUUID(),name:'SYNTHETIC inventory owner',role:'supervisor'})};
 // Use one stable trusted operator for the complete native-save fence.
 const operator=owner.catalogActorNow();owner.catalogActorNow=()=>operator;
 await f.register.retireInventoryItem(request({itemId:f.items[0].id,expectedRevision:catalog.revision,expectedCatalogFingerprint:catalog.fingerprint,reason:'SYNTHETIC empty discontinued shelf',confirmed:true}),owner);
 assert.equal(f.register.catalog().items.length,0);assert.equal(f.register.catalogItemReference(f.items[0].id).retired,true);
 assert.equal(readRecordedCostEvidence({kind:'sale',source:f.register.read().sales[sale.id],evidence:record}).evidence.lines[0].cost.totalCostCents,72);
});

test('a legacy receipt never obtains a cost from current catalog and rejects a catalog fallback argument',async()=>{
 const f=await fixture(),sale=await f.pay(await f.cart()),source=f.register.read().sales[sale.id];
 assert.deepEqual(readRecordedCostEvidence({kind:'sale',source,evidence:undefined}),{recorded:false,reason:'legacy_record_has_no_cost_evidence',evidence:null});
 const catalog=f.register.catalog({manager:true});await f.register.saveCatalog(request({expectedRevision:catalog.revision,items:catalog.items.map(i=>({...i,unitCostCents:12345}))}));
 assert.equal(readRecordedCostEvidence({kind:'sale',source,evidence:null}).recorded,false);invalid(()=>readRecordedCostEvidence({kind:'sale',source,evidence:null,catalog:f.register.catalog({manager:true})}));
});

test('discounts change revenue without rewriting the original catalog-estimate unit cost',async()=>{
 const f=await fixture();let c=await f.cart(undefined,3);c=await f.register.discountLine(c.id,c.lines[0].id,request({expectedRevision:c.revision,unitDiscountCents:30,reason:'SYNTHETIC approved discount'}),station(A));
 const sale=await f.pay(c),record=f.snapshot(sale);assert.equal(sale.subtotalCents,507);assert.equal(record.lines[0].cost.totalCostCents,216);assert.equal(sale.lines[0].unitDiscountCents,30);
});

test('source fingerprints refuse a different receipt, reordered lines or edited original quantities',async()=>{
 const f=await fixture([product(),product()]);let c=await f.cart();c=await f.register.addItem(c.id,request({expectedRevision:c.revision,itemId:f.items[1].id,quantity:1}),station(A));const sale=await f.pay(c),source=f.register.read().sales[sale.id],record=f.snapshot(sale);
 for(const change of [s=>s.id=randomUUID(),s=>s.lines.reverse(),s=>s.lines[0].quantity++,s=>s.stationId=B,s=>s.lines[0].unitPriceCents++]){const altered=structuredClone(source);change(altered);invalid(()=>validateCostEvidenceSource(record,{kind:'sale',source:altered}));}
});

test('shared register sales retain separate source and station identities with the same cost basis',async()=>{
 const f=await fixture(),front=await f.cart(undefined,2,station(A)),back=await f.cart(undefined,3,station(B));const sales=await Promise.all([f.pay(front,station(A)),f.pay(back,station(B))]);
 const records=sales.map(f.snapshot);assert.notEqual(records[0].id,records[1].id);assert.notEqual(records[0].sourceId,records[1].sourceId);assert.equal(records[0].lines[0].cost.totalCostCents,144);assert.equal(records[1].lines[0].cost.totalCostCents,216);assert.equal(sales[0].stationId,A);assert.equal(sales[1].stationId,B);assert.equal(f.register.catalog().items[0].stockQuantity,15);
});

test('invoice reservation freezes its grouped material estimate but installment recognition remains unknown',async()=>{
 let binding;const f=await fixture([product()],{resolveSource:async({sourceId})=>({sourceType:'customer-accounts',sourceId,invoiceId:binding.invoiceId,invoiceFingerprint:binding.invoiceFingerprint,name:'SYNTHETIC invoice installment',amountCents:100,taxCategory:'services',revision:1,sourceTax:{version:1,subtotalCents:100,taxCents:0,totalCents:100,taxSnapshotId:binding.taxSnapshotId}})});
 binding={invoiceId:randomUUID(),invoiceFingerprint:createHash('sha256').update('SYNTHETIC invoice').digest('hex'),taxSnapshotId:randomUUID(),items:[{itemId:f.items[0].id,quantity:3,unitPriceCents:199,trackStock:true}],expectedCatalogRevision:1,staff:'SYNTHETIC ISSUE'};
 await f.register.reserveInvoiceStock(request(binding));const source=f.register.read().invoiceStockReservations[binding.invoiceId],invoice=snapshotNewCatalogCosts({kind:'invoice_reservation',source,catalog:f.register.catalog({manager:true})});
 assert.equal(invoice.lines[0].cost.totalCostCents,216);assert.equal(validateCostEvidenceSource(invoice,{kind:'invoice_reservation',source}),true);
 const catalog=f.register.catalog({manager:true});await f.register.saveCatalog(request({expectedRevision:catalog.revision,items:catalog.items.map(i=>({...i,unitCostCents:800}))}));
 for(let i=0;i<2;i++){let c=await f.register.createCart(request(),station(A));c=await f.register.addSource(c.id,request({expectedRevision:c.revision,sourceType:'customer-accounts',sourceId:randomUUID()}),station(A));const sale=await f.pay(c),record=f.snapshot(sale);assert.deepEqual(record.lines[0].cost,{status:'unknown',reason:'invoice_recognition_deferred'});}
 assert.equal(invoice.lines[0].cost.totalCostCents,216);assert.equal(f.register.catalog().items[0].stockQuantity,17);
});

test('actual partial refunds credit only the quantities that the canonical result restocked',async()=>{
 const f=await fixture(),sale=await f.pay(await f.cart(undefined,3)),record=f.snapshot(sale),costs=[];
 for(const [i,restock]of [true,false,true].entries()){
  const refund=await f.register.refund(sale.id,request({lines:[{lineId:sale.lines[0].id,quantity:1}],restock,reason:restock?'SYNTHETIC good return':'SYNTHETIC damaged return'}),station(A));
  costs.push(recordedRefundCost({line:record.lines[0],alreadyReturnedQuantity:i,returnedQuantity:refund.lines[0].quantity,restocked:refund.lines[0].restocked}));
 }
 assert.deepEqual(costs.map(c=>c.allocatedCostCents),[72,72,72]);assert.deepEqual(costs.map(c=>c.restockCreditCents),[72,0,72]);assert.equal(f.register.catalog().items[0].stockQuantity,19);assert.equal(record.lines[0].cost.totalCostCents,216);
});

test('unknown original costs stay unknown for restocked and damaged refund quantities',async()=>{
 const missing=product();delete missing.unitCostCents;const f=await fixture([missing]),sale=await f.pay(await f.cart(undefined,2)),record=f.snapshot(sale);
 for(const restocked of [true,false]){const result=recordedRefundCost({line:record.lines[0],alreadyReturnedQuantity:0,returnedQuantity:1,restocked});assert.equal(result.status,'unknown');assert.equal(result.reason,'original_cost_unknown');assert.equal(Object.hasOwn(result,'allocatedCostCents'),false);assert.equal(Object.hasOwn(result,'restockCreditCents'),false);}
});

test('cumulative rounded allocation conserves fractional pennies for every partition',()=>{
 for(const total of [0,1,2,100,101,1001,Number.MAX_SAFE_INTEGER])for(const quantity of [1,2,3,7,99,1000000]){
  const parts=quantity>100?[1,quantity-2,1]:Array(quantity).fill(1);let before=0;let sum=0n;
  for(const returnedQuantity of parts){const value=allocateOriginalCostShare({totalCostCents:total,quantity,alreadyReturnedQuantity:before,returnedQuantity});sum+=BigInt(value);before+=returnedQuantity;}
  assert.equal(sum,BigInt(total));
 }
 assert.deepEqual([0,1,2].map(alreadyReturnedQuantity=>allocateOriginalCostShare({totalCostCents:100,quantity:3,alreadyReturnedQuantity,returnedQuantity:1})),[33,34,33]);
});

test('invalid amounts, unknown fields, false bases and excessive quantities fail without coercion',async()=>{
 const f=await fixture(),sale=await f.pay(await f.cart()),record=f.snapshot(sale);
 for(const change of [r=>r.extra=true,r=>r.lines[0].cost.estimate=true,r=>r.lines[0].cost.basis='landed_cogs',r=>r.lines[0].cost.unitCostCents='72',r=>r.lines[0].cost.unitCostCents=-1,r=>r.lines[0].cost.totalCostCents++,r=>r.lines[0].quantity=COST_EVIDENCE_LIMITS.quantity+1,r=>r.id=r.sourceId,r=>r.lines.push(structuredClone(r.lines[0]))]){const bad=structuredClone(record);change(bad);invalid(()=>validateCostEvidence(bad));}
 const unknown=structuredClone(record);unknown.lines[0].cost={status:'unknown',reason:'catalog_cost_missing',unitCostCents:0};invalid(()=>validateCostEvidence(unknown));
 for(const restocked of [undefined,1,'true'])invalid(()=>recordedRefundCost({line:record.lines[0],alreadyReturnedQuantity:0,returnedQuantity:1,restocked}));
 invalid(()=>allocateOriginalCostShare({totalCostCents:100,quantity:3,alreadyReturnedQuantity:3,returnedQuantity:1}));
 invalid(()=>allocateOriginalCostShare({totalCostCents:1.2,quantity:3,alreadyReturnedQuantity:0,returnedQuantity:1}));
 const coercible=structuredClone(record);coercible.id={toString:()=>record.id};invalid(()=>validateCostEvidence(coercible));
});

test('bounded evidence rejects excessive lines, source bytes and catalog entries before construction',async()=>{
 const f=await fixture(),sale=await f.pay(await f.cart()),source=f.register.read().sales[sale.id],catalog=f.register.catalog({manager:true});
 const tooMany=structuredClone(source);tooMany.lines=Array.from({length:COST_EVIDENCE_LIMITS.lines+1},()=>({...source.lines[0],id:randomUUID()}));invalid(()=>snapshotNewCatalogCosts({kind:'sale',source:tooMany,catalog}));
 invalid(()=>snapshotNewCatalogCosts({kind:'sale',source:{...source,note:'x'.repeat(COST_EVIDENCE_LIMITS.sourceBytes)},catalog}));
 invalid(()=>snapshotNewCatalogCosts({kind:'sale',source,catalog:{revision:1,items:Array.from({length:501},()=>product())}}));
 invalid(()=>snapshotNewCatalogCosts({kind:'sale',source,catalog:{revision:1,items:[{...catalog.items[0],unitCostCents:null}]}}));
 const maxSource={...source,lines:[{...source.lines[0],quantity:1000000}]},max=snapshotNewCatalogCosts({kind:'sale',source:maxSource,catalog:{revision:1,items:[{...catalog.items[0],unitCostCents:100000000}]}});
 assert.equal(max.lines[0].cost.totalCostCents,100000000000000);assert.equal(validateCostEvidenceSource(max,{kind:'sale',source:maxSource}),true);
});

test('unknown catalog items and nonmerchandise sources never invent a zero cost',async()=>{
 const f=await fixture();let c=await f.cart();c=await f.register.addService(c.id,request({expectedRevision:c.revision,name:'SYNTHETIC printing service',amountCents:100}),station(A));const sale=await f.pay(c),source=f.register.read().sales[sale.id],record=snapshotNewCatalogCosts({kind:'sale',source,catalog:{revision:1,items:[]}});
 assert.deepEqual(record.lines[0].cost,{status:'unknown',reason:'catalog_item_unavailable'});assert.deepEqual(record.lines[1].cost,{status:'unknown',reason:'unsupported_source'});
 const mismatched=structuredClone(record);mismatched.lines[1].cost.reason='catalog_cost_missing';invalid(()=>validateCostEvidenceSource(mismatched,{kind:'sale',source}));
});

test('an actual catalog service cannot become known merchandise cost by replacing only its evidence claim',async()=>{
 const service=product({category:'services',trackStock:false,unitCostCents:77}),f=await fixture([service]),sale=await f.pay(await f.cart()),source=f.register.read().sales[sale.id],record=f.snapshot(sale);
 assert.equal(source.lines[0].itemId,service.id);assert.equal(source.lines[0].category,'services');assert.deepEqual(record.lines[0].cost,{status:'unknown',reason:'unsupported_source'});
 const forged=structuredClone(record);forged.lines[0].cost={status:'known',basis:'catalog_estimate',unitCostCents:77,totalCostCents:77};
 assert.equal(validateCostEvidence(forged),true);invalid(()=>validateCostEvidenceSource(forged,{kind:'sale',source}));invalid(()=>readRecordedCostEvidence({kind:'sale',source,evidence:forged}));
 // Original category wins even if a caller supplies a later/mismatched catalog.
 const catalog=f.register.catalog({manager:true});catalog.items[0].category='products';const mismatched=snapshotNewCatalogCosts({kind:'sale',source,catalog});assert.deepEqual(mismatched.lines[0].cost,{status:'unknown',reason:'unsupported_source'});
});

test('serialized snapshots retain the exact source basis and refuse silent truncated evidence',async()=>{
 const f=await fixture(),sale=await f.pay(await f.cart(undefined,3)),record=f.snapshot(sale),serialized=JSON.stringify(record),restored=JSON.parse(serialized),source=f.register.read().sales[sale.id];
 assert.equal(validateCostEvidenceSource(restored,{kind:'sale',source}),true);assert.equal(costEvidenceFingerprint(restored),costEvidenceFingerprint(record));
 restored.lines=[];invalid(()=>validateCostEvidenceSource(restored,{kind:'sale',source}));assert.ok(Buffer.byteLength(serialized)<COST_EVIDENCE_LIMITS.recordBytes);
});

test('foundation neither activates canonical maps nor exposes costs through current receipt and retail reports',async()=>{
 const f=await fixture(),sale=await f.pay(await f.cart(undefined,2)),before=f.register.read(),journal=f.register.journal();f.snapshot(sale);readRecordedCostEvidence({kind:'sale',source:before.sales[sale.id],evidence:null});
 assert.deepEqual(f.register.read(),before);assert.deepEqual(f.register.journal(),journal);for(const name of ['saleCostEvidence','refundCostEvidence','invoiceCostEvidence'])assert.equal(Object.hasOwn(before,name),false);
 const receipt=f.register.sale(sale.id,station(A)),html=renderRegisterReceiptHtml(receipt),report=buildRetailReport(before,{}, {capturedAt:Date.UTC(2099,1,1,18),timeZone:'America/Los_Angeles',businessName:'SYNTHETIC',station:{id:A,name:'SYNTHETIC'}});
 assert.equal(JSON.stringify(receipt).includes('unitCostCents'),false);assert.equal(html.includes('catalog_estimate'),false);assert.equal(report.costBasis,'not_reported');assert.equal(JSON.stringify(report).includes('unitCostCents'),false);
 const entry=await readFile(new URL('../lib/api.mjs',import.meta.url),'utf8');assert.equal(entry.includes('cost-evidence-core'),false);
});
