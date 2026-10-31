import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createRegister,validateRegisterState} from '../lib/register.mjs';
import {buildRetailReport} from '../lib/retail-reports.mjs';
import {renderRegisterReceiptHtml} from '../lib/receipts.mjs';
import {PRIMARY_STATION_ID as A,SECONDARY_STATION_ID as B} from '../lib/station-context.mjs';
import {parseDiscountPercent,calculateUnitDiscount,previewLineDiscount,isDiscountableLine} from '../dist/register-discount-core.mjs';

const own=patch=>({requestId:randomUUID(),...patch}),at=Date.parse('2099-03-07T18:00:00Z');
const rules=Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{percent:'8.75'}]));
const owner={counterActor:{kind:'owner',name:'SYNTHETIC DISCOUNT OWNER'}};
const approved=(stationId=A,name='Synthetic Alex')=>{
 let proof={kind:'staff',authenticated:true,staffId:randomUUID(),name,role:'supervisor',signedInAt:1,authGeneration:1};
 const session={stationId,stationName:stationId===A?'Front counter':'Side counter',sharedStore:true,counterActor:proof,counterPermissionCheck:async()=>proof,counterPermissionCheckNow:()=>proof};
 return {session,set:value=>proof={...proof,...value},get:()=>proof};
};
async function fixture({price=199,quantity=3,category='products',session,source=false}={}){
 const sourceId=randomUUID(),register=await createRegisterStore({memory:true,now:()=>at,business:()=>({businessName:'SYNTHETIC discount fixture',origin:{timeZone:'UTC'}}),...(source?{resolveSource:async()=>({sourceType:'mail-services',sourceId,name:'Synthetic linked charge',amountCents:500,taxCategory:'services',revision:1})}:{})});
 await register.configure(own({expectedRevision:0,taxRules:rules,acceptChecks:true}));
 const item={id:randomUUID(),name:'Synthetic discount item',category,unitPriceCents:price,unitCostCents:50,trackStock:['products','packing'].includes(category),stockQuantity:100,reorderPoint:0,active:true};
 await register.saveCatalog(own({expectedRevision:0,items:[item]}));
 let cart=await register.createCart(own(),session);cart=await register.addItem(cart.id,own({expectedRevision:cart.revision,itemId:item.id,quantity}),session);
 return {register,item,cart,sourceId};
}
const review=(cart,patch={})=>own({expectedRevision:cart.revision,expectedOriginalUnitPriceCents:cart.lines[0].originalUnitPriceCents,expectedCatalogRevision:cart.catalogRevision,expectedTaxRevision:cart.taxRevision,percentBasisPoints:1000,reason:'Loyal customer discount',...patch});
function queuedRegister(snapshot){
 let state=structuredClone(snapshot),queue=Promise.resolve();
 const storage={read:()=>structuredClone(state),update(mutator,{assertWritable}={}){const next=queue.then(async()=>{assertWritable?.();const candidate=structuredClone(state),result=await mutator(candidate);assertWritable?.();validateRegisterState(candidate);state=candidate;return structuredClone(result);});queue=next.catch(()=>{});return next;}};
 return {register:createRegister(storage,{now:()=>at}),storage};
}
const gate=()=>{let release;return {promise:new Promise(resolve=>release=resolve),release:()=>release()};};

test('percent entry accepts exact basis points and refuses exponent, trailing text, negatives and excessive precision',()=>{
 for(const [value,expected] of [['0',0],['5',500],['12.5',1250],['99.99',9999],['100.00',10000],[' 10 ',1000]])assert.equal(parseDiscountPercent(value),expected);
 for(const value of ['',null,10,'-1','100.01','10.001','1e1','10%','5.','Infinity'])assert.equal(parseDiscountPercent(value),null);
});

test('percentage calculations use original integer cents, half-up rounding and one exclusive discount mode',()=>{
 assert.equal(calculateUnitDiscount({originalUnitPriceCents:1,percentBasisPoints:5000}),1);
 assert.equal(calculateUnitDiscount({originalUnitPriceCents:199,percentBasisPoints:1000}),20);
 assert.equal(calculateUnitDiscount({originalUnitPriceCents:10005,percentBasisPoints:500}),500);
 assert.equal(calculateUnitDiscount({originalUnitPriceCents:199,percentBasisPoints:10000}),199);
 for(const patch of [{},{unitDiscountCents:1,percentBasisPoints:1},{percentBasisPoints:10001},{percentBasisPoints:1.1},{percentBasisPoints:'10'},{unitDiscountCents:-1},{unitDiscountCents:200}])assert.throws(()=>calculateUnitDiscount({originalUnitPriceCents:199,...patch}));
});

test('the preview includes quantity and exact tax, supports removal and cannot substitute the original item price',async()=>{
 const f=await fixture(),before=structuredClone(f.cart),p=previewLineDiscount(f.cart,f.cart.lines[0].id,{percentBasisPoints:1000,originalUnitPriceCents:1});
 assert.deepEqual(p,{unitDiscountCents:20,unitPriceCents:179,quantity:3,lineSubtotalCents:537,lineTaxCents:47,lineTotalCents:584,discountTotalCents:60,subtotalCents:537,taxCents:47,totalCents:584,zeroTotalUnsupported:false});assert.deepEqual(f.cart,before);
 const discounted=await f.register.discountLine(f.cart.id,f.cart.lines[0].id,review(f.cart),owner),removed=previewLineDiscount(discounted,discounted.lines[0].id,{unitDiscountCents:0});assert.equal(removed.totalCents,649);
 const tiny=await fixture({price:1,quantity:1});assert.equal(previewLineDiscount(tiny.cart,tiny.cart.lines[0].id,{percentBasisPoints:5000}).zeroTotalUnsupported,true);
});

test('percent approval persists the legacy fixed-cent audit and replaces an earlier discount rather than compounding it',async()=>{
 const f=await fixture();let cart=await f.register.discountLine(f.cart.id,f.cart.lines[0].id,review(f.cart),owner);assert.equal(cart.lines[0].unitDiscountCents,20);assert.equal(cart.totalCents,584);assert.deepEqual(Object.keys(cart.lines[0].discount).sort(),['actor','approvedAt','authorization','reason','unitDiscountCents']);assert.equal(cart.lines[0].discount.actor.name,owner.counterActor.name);
 cart=await f.register.discountLine(cart.id,cart.lines[0].id,review(cart),owner);assert.equal(cart.lines[0].unitDiscountCents,20);assert.equal(cart.totalCents,584);
 cart=await f.register.discountLine(cart.id,cart.lines[0].id,own({expectedRevision:cart.revision,unitDiscountCents:0,reason:'Discount removed'}),owner);assert.equal(cart.totalCents,649);assert.equal(cart.lines[0].discount,undefined);validateRegisterState(f.register.read());
});

test('new percentage requests require the complete reviewed price/catalog/tax snapshot and invalid attempts leave no discount',async()=>{
 const f=await fixture(),before=f.register.read();for(const key of ['expectedOriginalUnitPriceCents','expectedCatalogRevision','expectedTaxRevision']){const payload=review(f.cart);delete payload[key];await assert.rejects(f.register.discountLine(f.cart.id,f.cart.lines[0].id,payload,owner),{code:'REGISTER_DISCOUNT_REVIEW_REQUIRED'});}
 for(const patch of [{expectedOriginalUnitPriceCents:198},{expectedCatalogRevision:999},{expectedTaxRevision:999},{unitDiscountCents:1},{percentBasisPoints:-1},{percentBasisPoints:10001},{reason:''}])await assert.rejects(f.register.discountLine(f.cart.id,f.cart.lines[0].id,review(f.cart,patch),owner));assert.deepEqual(f.register.read(),before);
});

test('a newly reviewed lower price can remove an invalid old discount without trusting an inactive catalog item',async()=>{
 const f=await fixture({quantity:1});let cart=await f.register.discountLine(f.cart.id,f.cart.lines[0].id,review(f.cart,{unitDiscountCents:150,percentBasisPoints:undefined}),owner);
 await f.register.saveCatalog(own({expectedRevision:1,items:[{...f.item,unitPriceCents:100}]}));
 cart=f.register.cart(cart.id);assert.equal(cart.lines[0].discountInvalid,true);assert.equal(cart.lines[0].unavailable,true);assert.equal(isDiscountableLine(cart.lines[0]),true);
 await assert.rejects(f.register.discountLine(cart.id,cart.lines[0].id,review(cart,{unitDiscountCents:0,percentBasisPoints:undefined}),owner),{code:'REGISTER_DISCOUNT_REVIEW_REQUIRED'});
 cart=await f.register.reviewCart(cart.id,own({expectedRevision:cart.revision}));assert.equal(previewLineDiscount(cart,cart.lines[0].id,{unitDiscountCents:0}).totalCents,109);
 cart=await f.register.discountLine(cart.id,cart.lines[0].id,review(cart,{unitDiscountCents:0,percentBasisPoints:undefined,reason:'Remove after price review'}),owner);assert.equal(cart.totalCents,109);assert.equal(cart.lines[0].discountInvalid,false);assert.equal(cart.lines[0].discount,undefined);
 await f.register.saveCatalog(own({expectedRevision:2,items:[{...f.item,unitPriceCents:100,active:false}]}));
 await assert.rejects(f.register.discountLine(cart.id,cart.lines[0].id,review(cart,{unitDiscountCents:0,percentBasisPoints:undefined}),owner),{code:'REGISTER_ITEM_UNAVAILABLE'});assert.equal(f.register.read().sales&&Object.keys(f.register.read().sales).length,0);
});

test('lost-response retries retain exactly one approval while a changed request conflicts',async()=>{
 const f=await fixture(),payload=review(f.cart),saved=await f.register.discountLine(f.cart.id,f.cart.lines[0].id,payload,owner),journal=f.register.journal();assert.deepEqual(await f.register.discountLine(f.cart.id,f.cart.lines[0].id,payload,owner),saved);assert.deepEqual(f.register.journal(),journal);
 await assert.rejects(f.register.discountLine(f.cart.id,f.cart.lines[0].id,{...payload,percentBasisPoints:2000},owner),{code:'REGISTER_REQUEST_CONFLICT'});assert.equal(f.register.cart(saved.id).totalCents,584);
});

test('a catalog price changing before a queued approval invalidates the displayed dollar or percentage preview',async()=>{
 for(const input of [{percentBasisPoints:1000},{unitDiscountCents:20,percentBasisPoints:undefined}]){const f=await fixture(),q=queuedRegister(f.register.read()),g=gate(),block=q.storage.update(async state=>{await g.promise;state.catalog.revision++;state.catalog.items[0].unitPriceCents=299;}),pending=q.register.discountLine(f.cart.id,f.cart.lines[0].id,review(f.cart,input),owner);g.release();await block;await assert.rejects(pending,{code:'REGISTER_DISCOUNT_REVIEW_REQUIRED'});assert.equal(q.register.cart(f.cart.id).lines[0].unitDiscountCents,0);}
});

test('tax changes while approval is queued require a new reviewed sale instead of silently clearing review',async()=>{
 const f=await fixture(),q=queuedRegister(f.register.read()),g=gate(),block=q.storage.update(async state=>{await g.promise;state.settings.revision++;}),pending=q.register.discountLine(f.cart.id,f.cart.lines[0].id,review(f.cart),owner);g.release();await block;await assert.rejects(pending,{code:'REGISTER_DISCOUNT_REVIEW_REQUIRED'});assert.equal(q.register.cart(f.cart.id).reviewRequired,true);
});

test('queued percentage approvals recheck authority and employee identity before any saved change',async()=>{
 for(const change of [{role:'cashier'},{staffId:randomUUID(),name:'Synthetic Blair',authGeneration:2}]){const actor=approved(),f=await fixture({session:actor.session}),q=queuedRegister(f.register.read()),g=gate(),block=q.storage.update(async()=>g.promise),pending=q.register.discountLine(f.cart.id,f.cart.lines[0].id,review(f.cart),actor.session);actor.set(change);g.release();await block;await assert.rejects(pending,{code:change.role?'REGISTER_FINANCIAL_ACCESS_REQUIRED':'STAFF_SIGN_IN_CHANGED'});assert.equal(q.register.cart(f.cart.id,actor.session).lines[0].unitDiscountCents,0);}
});

test('postage and canonical linked charges remain ineligible for percentage discounts',async()=>{
 const p=await fixture({quantity:1}),legacy=p.register.read(),legacyLine=legacy.carts[p.cart.id].lines[0];delete legacyLine.itemId;legacyLine.category='postage';const q=queuedRegister(legacy);assert.equal(isDiscountableLine({...p.cart.lines[0],category:'postage'}),false);await assert.rejects(q.register.discountLine(p.cart.id,p.cart.lines[0].id,review(p.cart),owner),{code:'REGISTER_DISCOUNT_NOT_ALLOWED'});
 const f=await fixture({source:true});let cart=await f.register.createCart(own());cart=await f.register.addSource(cart.id,own({expectedRevision:cart.revision,sourceType:'mail-services',sourceId:f.sourceId}));assert.equal(isDiscountableLine(cart.lines[0]),false);await assert.rejects(f.register.discountLine(cart.id,cart.lines[0].id,review(cart),owner),{code:'REGISTER_DISCOUNT_NOT_ALLOWED'});
 assert.equal(isDiscountableLine({...f.cart.lines[0],shipping:{shipmentId:randomUUID()},shippingPart:'packing'}),false);
});

test('discounted receipts, partial refunds and item reports reconcile without adding stock twice',async()=>{
 const f=await fixture(),cart=await f.register.discountLine(f.cart.id,f.cart.lines[0].id,review(f.cart),owner),sale=await f.register.pay(cart.id,own({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:cart.totalCents}));const first=await f.register.refund(sale.id,own({lines:[{lineId:sale.lines[0].id,quantity:1}],reason:'Synthetic first item returned',restock:true}),owner);
 const report=buildRetailReport(f.register.read(),{from:'2099-03-07',to:'2099-03-07',kind:'item',itemId:f.item.id},{capturedAt:at,timeZone:'UTC'});assert.equal(report.summary.discountCents,60);assert.equal(report.summary.refundDiscountCents,20);assert.equal(report.summary.netDiscountCents,40);assert.equal(report.summary.netSalesCents,358);
 const rest=await f.register.refund(sale.id,own({lines:[{lineId:sale.lines[0].id,quantity:2}],reason:'Synthetic remaining items returned',restock:true}),owner);assert.equal(first.subtotalCents,179);assert.equal(first.totalCents+rest.totalCents,sale.totalCents);assert.equal(first.taxCents+rest.taxCents,47);assert.equal(f.register.catalog().items[0].stockQuantity,100);
});

test('100 percent line approval preserves the positive-payment requirement for an entirely free sale',async()=>{
 const f=await fixture({quantity:1}),cart=await f.register.discountLine(f.cart.id,f.cart.lines[0].id,review(f.cart,{percentBasisPoints:10000}),owner);assert.equal(cart.totalCents,0);await assert.rejects(f.register.pay(cart.id,own({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:0})),{code:'REGISTER_EMPTY_SALE'});assert.equal(f.register.sales().sales.length,0);assert.equal(f.register.catalog().items[0].stockQuantity,100);
});

test('moving the unpaid sale preserves approval, records the finishing employee and keeps each drawer local',async()=>{
 const alex=approved(A,'Synthetic Alex'),blair=approved(B,'Synthetic Blair'),f=await fixture({session:alex.session}),front=await f.register.openTill(own({openingCashCents:1000}),alex.session),side=await f.register.openTill(own({openingCashCents:2000}),blair.session),discounted=await f.register.discountLine(f.cart.id,f.cart.lines[0].id,review(f.cart),alex.session),beforeMove=f.register.read();
 await assert.rejects(f.register.discountLine(f.cart.id,f.cart.lines[0].id,review(discounted),blair.session),{code:'REGISTER_CART_OTHER_STATION'});assert.deepEqual(f.register.read(),beforeMove);
 const moved=await f.register.transferUnpaidCart(discounted.id,own({expectedRevision:discounted.revision}),blair.session);assert.equal(moved.lines[0].unitDiscountCents,20);assert.equal(moved.lines[0].discount.actor.name,'Synthetic Alex');
 const payment=own({expectedRevision:moved.revision,tenderType:'cash',tenderedCents:moved.totalCents}),sale=await f.register.pay(moved.id,payment,blair.session);assert.equal(sale.actor.name,'Synthetic Blair');assert.equal(sale.stationId,B);assert.equal(sale.shiftId,side.id);assert.equal(f.register.till({},alex.session).current.id,front.id);assert.equal(f.register.till({},alex.session).current.expectedCashCents,1000);assert.equal(f.register.till({},blair.session).current.expectedCashCents,2584);assert.equal((await f.register.pay(moved.id,payment,blair.session)).id,sale.id);assert.equal(f.register.catalog().items[0].stockQuantity,97);
});

test('downloaded receipts show original savings once on every paper size and retain them after refunds',async()=>{
 const f=await fixture(),cart=await f.register.discountLine(f.cart.id,f.cart.lines[0].id,review(f.cart,{reason:'PRIVATE approval reason'}),owner),sale=await f.register.pay(cart.id,own({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:cart.totalCents}));
 const frozen=structuredClone(sale),refund=await f.register.refund(sale.id,own({lines:[{lineId:sale.lines[0].id,quantity:1}],reason:'Synthetic receipt refund'}),owner);assert.equal(refund.subtotalCents,179);
 for(const paper of ['letter','4x6','80mm','58mm']){const html=renderRegisterReceiptHtml(f.register.sale(sale.id),{paper});assert.match(html,/Subtotal before discounts<\/td><td>\$5\.97/);assert.match(html,/Discounts<\/td><td>−\$0\.60/);assert.match(html,/Subtotal<\/td><td>\$5\.37/);assert.match(html,/Total paid<\/td><td>\$5\.84/);assert.match(html,/Original price \$1\.99 each/);assert.match(html,/Discount \$0\.20 each/);assert.equal(html.includes('PRIVATE approval'),false);assert.equal(html.includes('SYNTHETIC DISCOUNT OWNER'),false);}
 assert.deepEqual(f.register.sale(sale.id).lines,frozen.lines);assert.equal(f.register.sale(sale.id).totalCents,frozen.totalCents);
 const escaped=renderRegisterReceiptHtml({...sale,business:{...sale.business,name:'Store <script>'},lines:sale.lines.map(line=>({...line,name:'Name <script>'}))});assert.match(escaped,/Store &lt;script&gt;/);assert.match(escaped,/Name &lt;script&gt;/);assert.equal(escaped.includes('<script>'),false);
});
