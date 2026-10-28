import {randomUUID,createHash} from 'node:crypto';



export const REGISTER_CATEGORIES=Object.freeze(['products','packing','postage','services']);

export const REGISTER_VERSION=1;

export const MAX_REGISTER_EVENT_BYTES=2*1024*1024;

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const copy=v=>structuredClone(v),object=v=>!!v&&typeof v==='object'&&!Array.isArray(v);

const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');

export class RegisterError extends Error{constructor(code,message,status=400){super(message);this.name='RegisterError';this.code=code;this.status=status;}}

const fail=(code,message,status)=>{throw new RegisterError(code,message,status);};

const text=(v,label,max=100,required=false)=>{if(v===undefined||v===null)v='';if(typeof v!=='string'||v.length>max||/[\u0000-\u001f\u007f-\u009f<>]/.test(v)||required&&!v.trim())fail('REGISTER_INVALID',`Enter ${label} using plain text.`);return v.trim().normalize('NFC');};

const uuid=(v,label='request ID')=>{if(typeof v!=='string'||!UUID.test(v))fail('REGISTER_INVALID',`Use a valid ${label}.`);return v.toLowerCase();};

const money=(v,label,max=100000000)=>{if(!Number.isSafeInteger(v)||v<0||v>max)fail('REGISTER_INVALID_AMOUNT',`Enter a valid ${label}.`);return v;};

const quantity=(v,zero=false)=>{if(!Number.isSafeInteger(v)||v<(zero?0:1)||v>1000000)fail('REGISTER_INVALID_QUANTITY','Use a whole item quantity from 1 to 1,000,000.');return v;};

const add=(a,b)=>money(a+b,'total',1000000000);

const mul=(a,b)=>money(a*b,'line total',1000000000);

const revision=(actual,expected)=>{if(!Number.isSafeInteger(expected)||expected!==actual)fail('REGISTER_CHANGED','This screen changed. Review its latest details before continuing.',409);};

const attempt=(payload,scope)=>{const requestId=uuid(payload.requestId);return {requestId,requestFingerprint:hash({scope,...payload,requestId})};};

const sameAttempt=(saved,own)=>{if(saved.requestFingerprint!==own.requestFingerprint)fail('REGISTER_REQUEST_CONFLICT','This action was already saved with different details. Open the saved receipt before trying again.',409);};



export function initialRegisterState(){return {version:REGISTER_VERSION,settings:{revision:0,configured:false,taxRules:{},acceptChecks:false,receiptFooter:''},catalog:{revision:0,items:[]},carts:{},sales:{},refunds:{},fulfillments:{},settlements:{},stockAdjustments:{}};}



function taxRule(input){

  if(!object(input))fail('REGISTER_TAX_SETUP_REQUIRED','A manager must choose the tax treatment for every sales category.');

  if(input.exempt===true)return {exempt:true,percent:'0',rateMillionths:0};

  if(typeof input.percent!=='string'||!/^\d{1,3}(?:\.\d{1,4})?$/.test(input.percent.trim()))fail('REGISTER_INVALID_TAX','Enter a tax percentage with up to four decimal places, or explicitly choose tax exempt.');

  const parts=input.percent.trim().split('.'),rate=Number(parts[0])*10000+Number((parts[1]||'').padEnd(4,'0'));

  if(!Number.isSafeInteger(rate)||rate>1000000)fail('REGISTER_INVALID_TAX','Use a tax percentage from 0 to 100.');

  return {exempt:false,percent:String(Number(input.percent)),rateMillionths:rate};

}

const tax=(cents,rule)=>Number((BigInt(cents)*BigInt(rule.rateMillionths)+500000n)/1000000n);

const wholeShare=(cents,part,total)=>Number((BigInt(cents)*BigInt(part)+BigInt(Math.floor(total/2)))/BigInt(total));

function requireConfigured(state){if(!state.settings.configured)fail('REGISTER_SETUP_REQUIRED','A manager must finish register and tax setup before taking payment.',409);}

function findCart(state,id){const c=state.carts[uuid(id,'cart ID')];if(!c)fail('REGISTER_CART_NOT_FOUND','This sale was not found.',404);return c;}

function findSale(state,id){const sale=state.sales[uuid(id,'sale ID')];if(!sale)fail('REGISTER_SALE_NOT_FOUND','This saved receipt was not found.',404);return sale;}

function editable(cart){if(cart.status!=='open')fail('REGISTER_CART_CLOSED','This sale is already paid or cancelled. Start a new sale.',409);}

function findItem(state,id){const item=state.catalog.items.find(item=>item.id===id&&item.active);if(!item)fail('REGISTER_ITEM_UNAVAILABLE','This item is no longer available. Remove it or ask a manager to update the catalog.',409);return item;}

function pricedCart(state,cart){

  let subtotalCents=0,taxCents=0;

  const lines=cart.lines.map(line=>{

    const item=line.itemId?state.catalog.items.find(item=>item.id===line.itemId):null,unitPriceCents=item?item.unitPriceCents:line.unitPriceCents,category=item?item.category:line.category,rule=state.settings.taxRules[category];

    const subtotal=mul(unitPriceCents,line.quantity),lineTax=rule?tax(subtotal,rule):0;subtotalCents=add(subtotalCents,subtotal);taxCents=add(taxCents,lineTax);

    return {...copy(line),name:item?item.name:line.name,category,taxCategory:category,kind:line.sourceType?'source':line.shipping?(line.shippingPart==='packing'?'packing':'shipping'):line.itemId?'catalog':'service',unitPriceCents,subtotalCents:subtotal,taxCents:lineTax,totalCents:add(subtotal,lineTax),taxRule:rule?copy(rule):null,inventoryTracked:!!item?.trackStock,unavailable:!!line.itemId&&(!item||!item.active)};

  });

  return {...copy(cart),lines,subtotalCents,taxCents,totalCents:add(subtotalCents,taxCents),currency:'USD',taxConfigured:state.settings.configured,reviewRequired:cart.catalogRevision!==state.catalog.revision||cart.taxRevision!==state.settings.revision,needsReview:cart.catalogRevision!==state.catalog.revision||cart.taxRevision!==state.settings.revision};

}

function assertReviewed(state,cart){requireConfigured(state);if(cart.catalogRevision!==state.catalog.revision||cart.taxRevision!==state.settings.revision)fail('REGISTER_PRICE_REVIEW_REQUIRED','Item prices or tax settings changed. Review the updated sale before taking payment.',409);}

function cartAction(state,cart,own,payload,change,at){editable(cart);const old=(cart.requests||[]).find(r=>r.requestId===own.requestId);if(old){sameAttempt(old,own);return pricedCart(state,cart);}revision(cart.revision,payload.expectedRevision);change();cart.catalogRevision=state.catalog.revision;cart.taxRevision=state.settings.revision;cart.revision++;cart.updatedAt=at;cart.requests=[...(cart.requests||[]),{...own}].slice(-200);return pricedCart(state,cart);}



export function validateRegisterState(state){

  const invalid=()=>fail('REGISTER_STORAGE_UNAVAILABLE','The protected register journal needs review. Its saved receipts have not been replaced.',500);

  try{

    if(!object(state)||state.version!==REGISTER_VERSION||!object(state.settings)||!object(state.catalog)||!Array.isArray(state.catalog.items)||state.catalog.items.length>500)invalid();

    if(!Number.isSafeInteger(state.settings.revision)||state.settings.revision<0||typeof state.settings.configured!=='boolean'||typeof state.settings.acceptChecks!=='boolean'||!object(state.settings.taxRules))invalid();

    text(state.settings.receiptFooter,'receipt footer',500);

    if(state.settings.configured)for(const category of REGISTER_CATEGORIES){const rule=state.settings.taxRules[category],checked=taxRule(rule);if(checked.exempt!==rule.exempt||checked.rateMillionths!==rule.rateMillionths||checked.percent!==rule.percent)invalid();}

    if(!Number.isSafeInteger(state.catalog.revision)||state.catalog.revision<0)invalid();

    const itemIds=new Set(),barcodes=new Set();

    for(const item of state.catalog.items){if(!object(item)||!UUID.test(item.id)||itemIds.has(item.id)||!['products','packing','services'].includes(item.category)||typeof item.active!=='boolean'||typeof item.trackStock!=='boolean')invalid();itemIds.add(item.id);text(item.name,'item name',100,true);text(item.barcode,'barcode',80);if(item.barcode){if(barcodes.has(item.barcode))invalid();barcodes.add(item.barcode);}money(item.unitPriceCents,'item price');quantity(item.stockQuantity,true);quantity(item.reorderPoint,true);if(item.unitCostCents!==undefined)money(item.unitCostCents,'item cost');}

    for(const name of ['carts','sales','refunds','fulfillments','settlements','stockAdjustments'])if(!object(state[name]))invalid();

    for(const collection of ['carts','sales','refunds','fulfillments','settlements','stockAdjustments'])for(const [id,value]of Object.entries(state[collection]))if(!UUID.test(id)||!object(value)||value.id!==id)invalid();

    const lineValid=(line,priced)=>{if(!object(line)||!UUID.test(line.id)||!REGISTER_CATEGORIES.includes(line.category))invalid();text(line.name,'sale line name',100,true);money(line.unitPriceCents,'item price');quantity(line.quantity);if(line.itemId&&!itemIds.has(line.itemId))invalid();if(priced){if(line.subtotalCents!==mul(line.unitPriceCents,line.quantity)||!object(line.taxRule)||line.taxCents!==tax(line.subtotalCents,line.taxRule)||line.totalCents!==line.subtotalCents+line.taxCents)invalid();money(line.taxCents,'line tax',1000000000);}};

    const requests=new Set();

    for(const sale of Object.values(state.sales)){

      if(sale.status!=='paid'||!Array.isArray(sale.lines)||!sale.lines.length||sale.lines.length>200||sale.payment?.status!=='paid'||!Number.isSafeInteger(sale.totalCents)||sale.totalCents!==sale.subtotalCents+sale.taxCents||!UUID.test(sale.requestId)||requests.has(sale.requestId)||!/^[a-f0-9]{64}$/.test(sale.requestFingerprint||''))invalid();requests.add(sale.requestId);

      sale.lines.forEach(line=>lineValid(line,true));if(new Set(sale.lines.map(l=>l.id)).size!==sale.lines.length||sale.lines.reduce((n,l)=>n+l.subtotalCents,0)!==sale.subtotalCents||sale.lines.reduce((n,l)=>n+l.taxCents,0)!==sale.taxCents)invalid();

      if(!Array.isArray(sale.tenders)||!sale.tenders.length||sale.tenders.some(t=>!['cash','check'].includes(t.method)||!Number.isSafeInteger(t.amountCents)||t.amountCents<=0))invalid();const cash=sale.tenders.filter(t=>t.method==='cash').reduce((n,t)=>n+t.amountCents,0),checks=sale.tenders.filter(t=>t.method==='check').reduce((n,t)=>n+t.amountCents,0);if(cash+checks!==sale.tenderedCents||sale.changeCents!==sale.tenderedCents-sale.totalCents||sale.changeCents<0||sale.changeCents>cash||sale.payment.cashAppliedCents!==cash-sale.changeCents||sale.payment.checkAppliedCents!==checks)invalid();

    }

    for(const cart of Object.values(state.carts)){if(!['open','paid','cancelled'].includes(cart.status)||!Number.isSafeInteger(cart.revision)||cart.revision<0||!Array.isArray(cart.lines)||cart.lines.length>200||cart.status==='paid'&&!state.sales[cart.saleId])invalid();cart.lines.forEach(line=>lineValid(line,false));}

    const refunded=new Map();for(const refund of Object.values(state.refunds)){const sale=state.sales[refund.saleId];if(!sale||!Array.isArray(refund.lines)||!refund.lines.length||!['cash','check'].includes(refund.method)||!UUID.test(refund.requestId)||requests.has(refund.requestId))invalid();requests.add(refund.requestId);let sub=0,taxes=0;for(const line of refund.lines){const original=sale.lines.find(l=>l.id===line.lineId);if(!original)invalid();quantity(line.quantity);const key=sale.id+':'+line.lineId,old=refunded.get(key)||{quantity:0,tax:0};old.quantity+=line.quantity;old.tax+=line.taxCents;if(old.quantity>original.quantity||old.tax>original.taxCents||line.subtotalCents!==mul(original.unitPriceCents,line.quantity)||!Number.isSafeInteger(line.taxCents)||line.taxCents<0||line.totalCents!==line.subtotalCents+line.taxCents)invalid();refunded.set(key,old);sub+=line.subtotalCents;taxes+=line.taxCents;}if(refund.subtotalCents!==sub||refund.taxCents!==taxes||refund.totalCents!==sub+taxes)invalid();}

    for(const f of Object.values(state.fulfillments)){if(!state.sales[f.saleId]||!['paid','reserved','purchased','unknown','rejected','completed','refunded'].includes(f.status)||!UUID.test(f.quoteId)||!/^[a-f0-9]{64}$/.test(f.shipmentFingerprint||'')||!/^[a-f0-9]{64}$/.test(f.packingFingerprint||''))invalid();money(f.customerTotalCents,'shipping total',1000000000);}

    return state;

  }catch(error){if(error?.code==='REGISTER_STORAGE_UNAVAILABLE')throw error;invalid();}

}



export function createRegister(storage,{now=Date.now,business=()=>({}),verifyQuote=async()=>{fail('REGISTER_SHIPPING_UNAVAILABLE','Shipping prices are not connected.');},verifyShipment=async()=>null,resolveSource=async()=>{fail('REGISTER_SOURCE_UNAVAILABLE','This service charge is not connected.');},verifyManualShipping=async()=>{fail('REGISTER_SHIPPING_UNAVAILABLE','Carrier website shipping is not connected.');}}={}){

  const act=(...args)=>cartAction(...args,now());

  const receipt=state=>sale=>({...copy(sale),saleId:sale.id,refunds:Object.values(state.refunds).filter(r=>r.saleId===sale.id).map(copy),fulfillments:Object.values(state.fulfillments).filter(f=>f.saleId===sale.id).map(copy)});

  const publicCatalog=state=>({revision:state.catalog.revision,items:state.catalog.items.filter(i=>i.active).map(({unitCostCents,...item})=>copy(item))});

  const stock=(state,itemId,delta,kind,reference,at,force=false)=>{const item=state.catalog.items.find(i=>i.id===itemId);if(!item||!force&&!item.trackStock)return false;if(item.stockQuantity+delta<0)fail('REGISTER_INSUFFICIENT_STOCK',`There is not enough stock of ${item.name}. Ask a manager to correct the count.`,409);item.stockQuantity+=delta;const id=randomUUID();state.stockAdjustments[id]={id,itemId,delta,kind,reference,at};return true;};

  function priorFinancial(state,own){for(const name of ['sales','refunds','settlements']){const previous=Object.values(state[name]).find(r=>r.requestId===own.requestId);if(previous){sameAttempt(previous,own);return previous;}}return null;}

  function resolveLines(state,sale){const previous=Object.values(state.refunds).filter(r=>r.saleId===sale.id);return sale.lines.map(line=>({...line,refundedQuantity:previous.flatMap(r=>r.lines).filter(l=>l.lineId===line.id).reduce((n,l)=>n+l.quantity,0)}));}

  function evidence(state,job,saleId){const sale=findSale(state,saleId),f=state.fulfillments[job.id];if(sale.status!=='paid'||!f||f.saleId!==sale.id||f.quoteId!==job.quoteId||f.customerTotalCents!==job.customerTotalCents||f.shipmentFingerprint!==shippingFingerprint(job.shipment)||f.packingFingerprint!==packingFingerprint(job.packingLines||[]))fail('REGISTER_PAID_SALE_REQUIRED','Complete payment for this exact shipment in the ShipSimple register before buying labels.',409);const group=sale.lines.filter(l=>l.shipping?.shipmentId===job.id),refunded=Object.values(state.refunds).filter(r=>r.saleId===sale.id).flatMap(r=>r.lines);if(!group.length||group.reduce((n,l)=>n+l.subtotalCents,0)!==job.customerTotalCents||refunded.some(l=>group.some(g=>g.id===l.lineId)))fail('REGISTER_SHIPPING_PAYMENT_REFUNDED','This shipping payment was refunded or changed. A manager must reconcile it before buying a label.',409);return {sale,fulfillment:f};}
  function paidManualMatches(state,canonicalFingerprint,{shipmentFingerprint}={}){
    const matches=[];
    for(const fulfillment of Object.values(state.fulfillments)){
      if(!fulfillment.manual||fulfillment.status==='completed'||!shipmentFingerprint&&fulfillment.status==='refunded')continue;
      const sale=state.sales[fulfillment.saleId];if(sale?.status!=='paid')continue;
      const lines=sale.lines.filter(line=>line.shipping?.manualId===fulfillment.manualId),group=lines[0]?.shipping;
      if(!group||(shipmentFingerprint?group.shipmentFingerprint!==shipmentFingerprint:group.canonicalFingerprint!==canonicalFingerprint))continue;
      const refunded=Object.values(state.refunds).filter(refund=>refund.saleId===sale.id).flatMap(refund=>refund.lines);
      const relevantRefunds=refunded.filter(line=>lines.some(original=>original.id===line.lineId));
      if(shipmentFingerprint?lines.every(original=>relevantRefunds.filter(line=>line.lineId===original.id).reduce((total,line)=>total+line.quantity,0)>=original.quantity):relevantRefunds.length)continue;
      matches.push({paid:true,manualId:fulfillment.manualId,saleId:sale.id,receiptNumber:sale.receiptNumber,shippingSubtotalCents:fulfillment.customerTotalCents,fulfillmentStatus:fulfillment.status});
    }
    return matches;
  }

  return {

    ...storage,

    publicState(){const s=storage.read();return {version:1,configured:s.settings.configured,taxConfigured:s.settings.configured,settings:copy(s.settings),catalogRevision:s.catalog.revision,paymentMethods:s.settings.acceptChecks?['cash','check']:['cash'],cardStatus:'not_connected',saleCount:Object.keys(s.sales).length,openCartCount:Object.values(s.carts).filter(c=>c.status==='open').length,unfulfilledShippingCount:Object.values(s.fulfillments).filter(f=>!['purchased','completed'].includes(f.status)).length};},

    catalog({manager=false}={}){const s=storage.read();return manager?{...copy(s.catalog),fingerprint:hash({revision:s.catalog.revision,items:s.catalog.items})}:publicCatalog(s);},

    cart(id){const s=storage.read(),cart=findCart(s,id);if(cart.status==='paid'){const sale=s.sales[cart.saleId];return {...copy(cart),lines:copy(sale.lines),subtotalCents:sale.subtotalCents,taxCents:sale.taxCents,totalCents:sale.totalCents,currency:'USD',needsReview:false,reviewRequired:false,receipt:receipt(s)(sale)};}return pricedCart(s,cart);},

    carts(){const s=storage.read();return {carts:Object.values(s.carts).filter(c=>c.status==='open').sort((a,b)=>b.updatedAt-a.updatedAt).map(c=>pricedCart(s,c))};},

    async configure(payload){const own=attempt(payload,'settings');return storage.update(s=>{const prior=s.settings.requestId===own.requestId?s.settings:null;if(prior){sameAttempt(prior,own);return copy(s.settings);}revision(s.settings.revision,payload.expectedRevision);if(!object(payload.taxRules)||REGISTER_CATEGORIES.some(c=>!Object.hasOwn(payload.taxRules,c)))fail('REGISTER_TAX_SETUP_REQUIRED','Choose a tax rate or tax-exempt treatment for products, packing, postage and services.');const taxRules=Object.fromEntries(REGISTER_CATEGORIES.map(c=>[c,taxRule(payload.taxRules[c])]));s.settings={configured:true,revision:s.settings.revision+1,taxRules,acceptChecks:payload.acceptChecks===true,receiptFooter:text(payload.receiptFooter,'receipt footer',500),...own,updatedAt:now()};return copy(s.settings);});},

    async saveCatalog(payload){const own=attempt(payload,'catalog');return storage.update(s=>{if(s.catalog.requestId===own.requestId){sameAttempt(s.catalog,own);return copy(s.catalog);}revision(s.catalog.revision,payload.expectedRevision);if(payload.expectedCatalogFingerprint!==undefined&&(typeof payload.expectedCatalogFingerprint!=='string'||payload.expectedCatalogFingerprint!==hash({revision:s.catalog.revision,items:s.catalog.items})))fail('REGISTER_CATALOG_CHANGED','Catalog prices or stock counts changed. Reload the catalog before saving so the current stock is preserved.',409);if(!Array.isArray(payload.items)||payload.items.length>500)fail('REGISTER_INVALID_CATALOG','Use up to 500 catalog items.');const ids=new Set(),barcodes=new Set();const items=payload.items.map(raw=>{if(!object(raw))fail('REGISTER_INVALID_CATALOG','Enter a valid catalog item.');const id=raw.id?uuid(raw.id,'item ID'):randomUUID(),name=text(raw.name,'item name',100,true),category=raw.category;if(!['products','packing','services'].includes(category)||ids.has(id))fail('REGISTER_INVALID_CATALOG','Use unique products, packing or service items.');ids.add(id);const barcode=text(raw.barcode,'barcode',80);if(barcode&&(barcodes.has(barcode)||!/^[A-Za-z0-9 _.-]+$/.test(barcode)))fail('REGISTER_INVALID_CATALOG','Use a unique plain-text barcode.');if(barcode)barcodes.add(barcode);const item={id,name,category,unitPriceCents:money(raw.unitPriceCents,'item price'),barcode,trackStock:raw.trackStock===true,stockQuantity:quantity(raw.stockQuantity??0,true),reorderPoint:quantity(raw.reorderPoint??0,true),active:raw.active!==false};if(raw.unitCostCents!==undefined)item.unitCostCents=money(raw.unitCostCents,'item cost');return item;});for(const old of s.catalog.items)if(!items.some(i=>i.id===old.id))items.push({...old,active:false});if(items.length>500)fail('REGISTER_CATALOG_FULL','The catalog has reached 500 saved items. Disable old items instead of deleting their history.',409);s.catalog={revision:s.catalog.revision+1,items,...own,updatedAt:now()};return copy(s.catalog);});},

    async createCart(payload){const own=attempt(payload,'new-cart');return storage.update(s=>{const old=Object.values(s.carts).find(c=>c.requestId===own.requestId);if(old){sameAttempt(old,own);return pricedCart(s,old);}const id=randomUUID(),cart={id,status:'open',revision:0,createdAt:now(),updatedAt:now(),catalogRevision:s.catalog.revision,taxRevision:s.settings.revision,lines:[],requests:[],...own};s.carts[id]=cart;return pricedCart(s,cart);});},

    async addItem(id,payload){const own=attempt(payload,'add-item:'+id);return storage.update(s=>{const cart=findCart(s,id);return act(s,cart,own,payload,()=>{const item=findItem(s,uuid(payload.itemId,'item ID'));cart.lines.push({id:randomUUID(),itemId:item.id,name:item.name,category:item.category,unitPriceCents:item.unitPriceCents,quantity:quantity(payload.quantity??1)});});});},

    async changeLine(id,lineId,payload){const own=attempt(payload,'line:'+id+':'+lineId);return storage.update(s=>{const cart=findCart(s,id);return act(s,cart,own,payload,()=>{const line=cart.lines.find(l=>l.id===uuid(lineId,'line ID'));if(!line)fail('REGISTER_LINE_NOT_FOUND','This sale item was not found.',404);if(line.sourceType&&payload.quantity!==0)fail('REGISTER_SOURCE_LINE_LOCKED','A service charge has one fixed quantity. Remove it and choose its current charge instead.',409);if(line.shipping)fail('REGISTER_SHIPPING_LINE_LOCKED','Remove or review this shipment as a whole, including its packing.',409);const q=quantity(payload.quantity,true);if(q)line.quantity=q;else cart.lines=cart.lines.filter(l=>l!==line);});});},

    async addService(id,payload){const own=attempt(payload,'service:'+id);return storage.update(s=>{const cart=findCart(s,id);return act(s,cart,own,payload,()=>{if(payload.taxCategory!==undefined&&payload.taxCategory!=='services')fail('REGISTER_INVALID_CATEGORY','Manual service charges use the manager’s service tax setting.');cart.lines.push({id:randomUUID(),name:text(payload.name,'service description',100,true),category:'services',unitPriceCents:money(payload.amountCents,'service charge'),quantity:1});});});},

    async reviewCart(id,payload){const own=attempt(payload,'review:'+id);return storage.update(s=>{const cart=findCart(s,id);return act(s,cart,own,payload,()=>{});});},

    async cancelCart(id,payload){const own=attempt(payload,'cancel:'+id);return storage.update(s=>{const cart=findCart(s,id);return act(s,cart,own,payload,()=>{cart.status='cancelled';});});},

    async addShipping(id,payload,session){

      const own=attempt(payload,'shipping:'+id);

      return storage.update(async s=>{

        const cart=findCart(s,id),previous=(cart.requests||[]).find(r=>r.requestId===own.requestId);

        if(previous){sameAttempt(previous,own);return pricedCart(s,cart);}

        editable(cart);revision(cart.revision,payload.expectedRevision);

        const q=await verifyQuote(payload,session),job=await verifyShipment(uuid(payload.shipmentId,'shipment ID'));

        if(!job||job.status!=='prepared'||job.quoteId!==q.quote.id||job.customerTotalCents!==q.totalCents)fail('REGISTER_SHIPPING_NOT_PREPARED','Check this exact shipment before adding it to the sale.',409);

        if(Object.values(s.fulfillments).some(f=>f.quoteId===q.quote.id))fail('REGISTER_SHIPPING_ALREADY_PAID','This shipping quote already belongs to a saved payment. Open that receipt.',409);

        return act(s,cart,own,payload,()=>{

          cart.lines=cart.lines.filter(line=>!line.shipping);

          const shipping={quoteId:q.quote.id,shipmentId:job.id,shipmentFingerprint:shippingFingerprint(job.shipment),packingFingerprint:packingFingerprint(q.packing.lines),customerTotalCents:q.totalCents,expiresAt:q.expiresAt,packingLines:q.packing.lines.map(({itemId,quantity})=>({itemId,quantity})),packingCatalogRevision:q.packing.catalogRevision};

          cart.lines.push({id:randomUUID(),name:`${q.quote.carrier.toUpperCase()} ${q.quote.serviceName}`,category:'postage',unitPriceCents:q.quote.totalCents,quantity:1,shipping,shippingPart:'postage'});

          for(const line of q.packing.lines)cart.lines.push({id:randomUUID(),name:line.name,category:'packing',unitPriceCents:line.unitPriceCents,quantity:line.quantity,shipping,shippingPart:'packing',packingItemId:line.itemId});

        });

      });

    },

    async addManualShipping(id,payload){

      const own=attempt(payload,'manual-shipping:'+id);

      return storage.update(async s=>{

        const cart=findCart(s,id),previous=(cart.requests||[]).find(r=>r.requestId===own.requestId);if(previous){sameAttempt(previous,own);return pricedCart(s,cart);}

        editable(cart);revision(cart.revision,payload.expectedRevision);const q=await verifyManualShipping(payload),manualId=payload.manualId===undefined?randomUUID():uuid(payload.manualId,'manual shipment ID');if(s.fulfillments[manualId]||paidManualMatches(s,undefined,{shipmentFingerprint:q.shipmentFingerprint}).length)fail('REGISTER_MANUAL_SHIPPING_ALREADY_PAID','Payment for this unfinished carrier website shipment is already saved. Open its register receipt and ask a manager to reconcile or refund it before collecting payment again.',409);

        return act(s,cart,own,payload,()=>{

          cart.lines=cart.lines.filter(line=>!line.shipping);

          const shipping={manual:true,manualId,shipmentId:manualId,quoteId:manualId,carrier:q.carrier,serviceName:q.serviceName,carrierCostCents:q.carrierCostCents,shipmentFingerprint:q.shipmentFingerprint,packingFingerprint:packingFingerprint(q.packing.lines),customerTotalCents:q.totalCents,canonicalFingerprint:q.canonicalFingerprint,rawShipment:q.rawShipment,packingLines:q.packing.lines.map(({itemId,quantity})=>({itemId,quantity})),packingCatalogRevision:q.packing.catalogRevision};

          cart.lines.push({id:randomUUID(),name:`${q.carrier.toUpperCase()} ${q.serviceName} · carrier website`,category:'postage',unitPriceCents:q.shippingCustomerTotalCents,quantity:1,shipping,shippingPart:'postage',sourceVerification:'staff_carrier_website'});

          for(const line of q.packing.lines)cart.lines.push({id:randomUUID(),name:line.name,category:'packing',unitPriceCents:line.unitPriceCents,quantity:line.quantity,shipping,shippingPart:'packing',packingItemId:line.itemId,sourceVerification:'staff_carrier_website'});

        });

      });

    },

    async verifyPaidManualShipment(payload){

      if(!UUID.test(payload.saleId||''))fail('REGISTER_PAID_SALE_REQUIRED','Complete payment for this carrier website shipment in the ShipSimple register first.',409);

      const s=storage.read(),sale=findSale(s,payload.saleId),q=await verifyManualShipping({...payload,allBoxesConfirmed:true}),groups=[...new Map(sale.lines.filter(line=>line.shipping?.manual).map(line=>[line.shipping.manualId,line.shipping])).values()],matches=groups.filter(group=>group.canonicalFingerprint===q.canonicalFingerprint);

      if(matches.length!==1)fail('REGISTER_PAID_SALE_REQUIRED','Complete payment for this exact carrier website shipment in the ShipSimple register first.',409);

      const group=matches[0],lines=sale.lines.filter(line=>line.shipping?.manualId===group.manualId),refunds=Object.values(s.refunds).filter(r=>r.saleId===sale.id).flatMap(r=>r.lines);

      if(lines.reduce((n,line)=>n+line.subtotalCents,0)!==q.totalCents||refunds.some(line=>lines.some(original=>original.id===line.lineId)))fail('REGISTER_SHIPPING_PAYMENT_REFUNDED','This carrier website shipping payment was refunded or changed.',409);

      return {saleId:sale.id,receiptNumber:sale.receiptNumber,manualId:group.manualId,shippingSubtotalCents:q.totalCents,paymentSource:'shipsimple_register'};

    },

    async findManualShippingPayment(payload){
      const q=await verifyManualShipping(payload),s=storage.read(),matches=paidManualMatches(s,q.canonicalFingerprint);
      if(matches.length>1)fail('REGISTER_MANUAL_PAYMENT_REVIEW_REQUIRED','More than one saved payment matches this unfinished website shipment. A manager must check Saved sales. Do not collect payment again.',409);
      if(matches[0])return matches[0];
      const pending=paidManualMatches(s,undefined,{shipmentFingerprint:q.shipmentFingerprint});
      if(pending.length>1)fail('REGISTER_MANUAL_PAYMENT_REVIEW_REQUIRED','More than one saved payment matches this unfinished website shipment. A manager must check Saved sales. Do not collect payment again.',409);
      return pending[0]?{...pending[0],paid:false,requiresReview:true}:{paid:false};
    },
    manualShippingPayment(manualId){const s=storage.read(),f=s.fulfillments[uuid(manualId,'manual shipping ID')];if(!f?.manual)return {paid:false};const sale=s.sales[f.saleId],lines=sale?.lines.filter(l=>l.shipping?.manualId===manualId)||[],refunded=Object.values(s.refunds).filter(r=>r.saleId===f.saleId).flatMap(r=>r.lines);return {paid:!!sale&&lines.length>0&&!refunded.some(line=>lines.some(original=>original.id===line.lineId)),saleId:f.saleId,receiptNumber:sale?.receiptNumber||'',manualId,shippingSubtotalCents:f.customerTotalCents,fulfillmentStatus:f.status};},

    async reservePaidManualShipment(recordId,proof){return storage.update(s=>{const f=s.fulfillments[proof.manualId];if(!f||f.saleId!==proof.saleId||!f.manual||!['paid','reserved','completed'].includes(f.status)||f.fulfilledJobId&&f.fulfilledJobId!==recordId)fail('REGISTER_MANUAL_SHIPPING_ALREADY_USED','This paid website shipment is already linked to another completed record.',409);f.status=f.status==='completed'?'completed':'reserved';f.fulfilledJobId=uuid(recordId,'shipment record ID');f.updatedAt=now();return copy(f);});},

    async completePaidManualShipment(recordId,proof){return storage.update(s=>{const f=s.fulfillments[proof.manualId];if(!f||f.fulfilledJobId!==recordId||f.saleId!==proof.saleId)fail('REGISTER_PAID_SALE_REQUIRED','This completed shipment is not linked to its saved register payment.',409);f.status='completed';f.updatedAt=now();return copy(f);});},

    async addSource(id,payload){

      const own=attempt(payload,'source:'+id);

      return storage.update(async s=>{

        const cart=findCart(s,id),previous=(cart.requests||[]).find(r=>r.requestId===own.requestId);

        if(previous){sameAttempt(previous,own);return pricedCart(s,cart);}

        editable(cart);revision(cart.revision,payload.expectedRevision);

        const source=await resolveSource({sourceType:payload.sourceType,sourceId:payload.sourceId});

        if(!source||source.sourceType!==payload.sourceType||source.sourceId!==payload.sourceId||source.taxCategory!=='services')fail('REGISTER_INVALID_SOURCE','This service charge could not be confirmed.');

        money(source.amountCents,'service charge');

        if(Object.values(s.sales).some(sale=>sale.lines.some(line=>line.sourceType===source.sourceType&&line.sourceId===source.sourceId)))fail('REGISTER_SOURCE_ALREADY_PAID','This service charge already has a saved receipt. Open that receipt.',409);

        return act(s,cart,own,payload,()=>{

          cart.lines=cart.lines.filter(line=>!(line.sourceType===source.sourceType&&line.sourceId===source.sourceId));

          cart.lines.push({id:randomUUID(),name:text(source.name,'service charge description',100,true),category:'services',unitPriceCents:source.amountCents,quantity:1,sourceType:source.sourceType,sourceId:source.sourceId,sourceRevision:source.revision});

        });

      });

    },

    verifyPaidSource({saleId,sourceType,sourceId,expectedCents}){

      const s=storage.read(),sale=findSale(s,saleId),lines=sale.lines.filter(l=>l.sourceType===sourceType&&l.sourceId===sourceId);

      if(sale.status!=='paid'||lines.length!==1||lines[0].subtotalCents!==expectedCents)fail('REGISTER_PAID_SOURCE_REQUIRED','This service needs its exact unrefunded paid register receipt.',409);if(Object.values(s.refunds).filter(r=>r.saleId===sale.id).flatMap(r=>r.lines).some(l=>l.lineId===lines[0].id))return {paid:false,refunded:true,saleId:sale.id,sourceType,sourceId,amountCents:expectedCents};

      return {paid:true,saleId:sale.id,sourceType,sourceId,amountCents:expectedCents,refunded:false};

    },

    sourcePayment({sourceType,sourceId}){
      if(sourceType!=='mail-services')fail('REGISTER_INVALID_SOURCE','Choose a supported local service charge.');
      sourceId=uuid(sourceId,'service charge ID');const s=storage.read(),matches=[];
      for(const sale of Object.values(s.sales)){
        const lines=sale.lines.filter(line=>line.sourceType===sourceType&&line.sourceId===sourceId);if(sale.status!=='paid'||!lines.length)continue;
        if(lines.length!==1)fail('REGISTER_SOURCE_PAYMENT_REVIEW_REQUIRED','This service charge has an unclear saved payment. A manager must review Saved sales before collecting payment again.',409);
        const refunded=Object.values(s.refunds).filter(refund=>refund.saleId===sale.id).flatMap(refund=>refund.lines).some(line=>line.lineId===lines[0].id);
        matches.push({paid:!refunded,...(refunded?{requiresReview:true}:{}),saleId:sale.id,receiptNumber:sale.receiptNumber});
      }
      if(matches.length>1)fail('REGISTER_SOURCE_PAYMENT_REVIEW_REQUIRED','This service charge has more than one saved payment. A manager must review Saved sales before collecting payment again.',409);
      return matches[0]||{paid:false};
    },

    shippingPayment(job){const s=storage.read(),f=s.fulfillments[job.id];if(!f)return {paid:false};try{const {sale}=evidence(s,job,f.saleId);return {paid:true,saleId:sale.id,receiptNumber:sale.receiptNumber,shippingSubtotalCents:job.customerTotalCents,paymentSource:'shipsimple_register',fulfillmentStatus:f.status};}catch{return {paid:false,saleId:f.saleId,fulfillmentStatus:f.status};}},

    async removeShipping(id,payload){const own=attempt(payload,'remove-shipping:'+id);return storage.update(s=>{const cart=findCart(s,id);return act(s,cart,own,payload,()=>{const shipmentId=uuid(payload.shipmentId,'shipment ID');cart.lines=cart.lines.filter(l=>l.shipping?.shipmentId!==shipmentId);});});},

    async pay(id,payload,session){const own=attempt(payload,'pay:'+id);return storage.update(async s=>{const previous=priorFinancial(s,own);if(previous)return receipt(s)(previous);const cart=findCart(s,id);editable(cart);revision(cart.revision,payload.expectedRevision);assertReviewed(s,cart);const c=pricedCart(s,cart);if(c.lines.some(line=>line.unavailable))fail('REGISTER_ITEM_UNAVAILABLE','Remove unavailable items before taking payment.',409);for(const line of c.lines.filter(line=>line.sourceType)){if(line.quantity!==1||Object.values(s.sales).some(sale=>sale.lines.some(other=>other.sourceType===line.sourceType&&other.sourceId===line.sourceId)))fail('REGISTER_SOURCE_ALREADY_PAID','This service charge already has a saved receipt. Open that receipt instead of collecting payment again.',409);const source=await resolveSource({sourceType:line.sourceType,sourceId:line.sourceId});if(source.amountCents!==line.unitPriceCents||source.revision!==line.sourceRevision)fail('REGISTER_SOURCE_CHANGED','This service charge changed. Remove it and add its current charge before taking payment.',409);}if(!c.lines.length||c.totalCents<=0)fail('REGISTER_EMPTY_SALE','Add an item with a positive price before taking payment.');const groups=[...new Map(cart.lines.filter(l=>l.shipping).map(l=>[l.shipping.shipmentId,l.shipping])).values()];for(const group of groups){if(group.manual){if(s.fulfillments[group.manualId])fail('REGISTER_MANUAL_SHIPPING_ALREADY_PAID','This carrier website shipment ID already has a saved payment. Open its receipt instead of paying again.',409);const q=await verifyManualShipping({carrier:group.carrier,serviceName:group.serviceName,carrierCostCents:group.carrierCostCents,shipment:group.rawShipment,packingLines:group.packingLines,packingCatalogRevision:group.packingCatalogRevision,allBoxesConfirmed:true});if(q.canonicalFingerprint!==group.canonicalFingerprint)fail('REGISTER_SHIPPING_PRICE_CHANGED','This carrier website shipment or packing price changed. Review it before taking payment.',409);if(paidManualMatches(s,undefined,{shipmentFingerprint:q.shipmentFingerprint}).length)fail('REGISTER_MANUAL_SHIPPING_ALREADY_PAID','This unfinished carrier website shipment already has a saved payment. Open its receipt and ask a manager to reconcile or refund it before collecting any more money.',409);continue;}const q=await verifyQuote({quoteId:group.quoteId,shipmentId:group.shipmentId,packingLines:group.packingLines,packingCatalogRevision:group.packingCatalogRevision},session),job=await verifyShipment(group.shipmentId);if(!job||job.status!=='prepared'||q.totalCents!==group.customerTotalCents||shippingFingerprint(job.shipment)!==group.shipmentFingerprint||packingFingerprint(q.packing.lines)!==group.packingFingerprint)fail('REGISTER_SHIPPING_PRICE_CHANGED','This shipping price changed. Review a fresh price before taking payment.',409);if(Object.values(s.fulfillments).some(f=>f.quoteId===group.quoteId))fail('REGISTER_SHIPPING_ALREADY_PAID','This shipment already has a saved payment. Open its receipt.',409);}

      const raw=payload.tenders??[{method:payload.tenderType||'cash',amountCents:payload.tenderedCents}],tenders=[];if(!Array.isArray(raw)||!raw.length||raw.length>10)fail('REGISTER_INVALID_TENDER','Choose cash or an enabled check payment.');let tenderedCents=0,cashTender=0,checkTender=0;for(const entry of raw){if(!object(entry)||!['cash','check'].includes(entry.method))fail('REGISTER_CARD_NOT_CONNECTED','Card payments are not connected. Use cash, or an enabled check payment.');if(entry.method==='check'&&!s.settings.acceptChecks)fail('REGISTER_CHECKS_DISABLED','Check payments need manager setup first.');const amountCents=money(entry.amountCents,'payment amount'),reference=text(entry.reference,'check number',80,entry.method==='check');if(!amountCents)fail('REGISTER_INVALID_TENDER','Each payment amount must be more than zero.');tenders.push({method:entry.method,amountCents,...(reference?{reference}:{})});tenderedCents=add(tenderedCents,amountCents);if(entry.method==='cash')cashTender=add(cashTender,amountCents);else checkTender=add(checkTender,amountCents);}if(tenderedCents<c.totalCents)fail('REGISTER_PAYMENT_SHORT','The payment is less than the sale total.');const changeCents=tenderedCents-c.totalCents;if(changeCents>cashTender||checkTender>c.totalCents)fail('REGISTER_CHECK_OVERPAYMENT','Checks cannot be exchanged for cash change. Reduce the check amount.');

      const saleId=randomUUID(),at=now(),receiptNumber=`SS-${new Intl.DateTimeFormat('en-CA',{timeZone:business().origin?.timeZone||'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(at).replaceAll('-','')}-${String(Object.keys(s.sales).length+1).padStart(6,'0')}`;for(const line of c.lines)if(line.itemId)stock(s,line.itemId,-line.quantity,'sale',saleId,at);const b=business(),sale={id:saleId,status:'paid',receiptNumber,cartId:cart.id,createdAt:at,currency:'USD',lines:c.lines.map(copy),subtotalCents:c.subtotalCents,taxCents:c.taxCents,totalCents:c.totalCents,tenders,tenderedCents,changeCents,payment:{status:'paid',cashAppliedCents:cashTender-changeCents,checkAppliedCents:checkTender},business:{name:b.businessName||'ShipSimple',address:copy(b.origin||{}),receiptFooter:s.settings.receiptFooter},...own};s.sales[saleId]=sale;cart.status='paid';cart.saleId=saleId;cart.revision++;cart.updatedAt=at;for(const group of groups)s.fulfillments[group.shipmentId]={id:group.shipmentId,saleId,quoteId:group.quoteId,shipmentFingerprint:group.shipmentFingerprint,packingFingerprint:group.packingFingerprint,customerTotalCents:group.customerTotalCents,status:'paid',...(group.manual?{manual:true,manualId:group.manualId,canonicalFingerprint:group.canonicalFingerprint}:{}),createdAt:at,updatedAt:at};return receipt(s)(sale);});},

    sale(id){const s=storage.read();return receipt(s)(findSale(s,id));},

    sales({query='',limit=100}={}){query=text(query,'receipt search',100).toLowerCase();if(!Number.isInteger(limit)||limit<1||limit>500)fail('REGISTER_INVALID','Choose a receipt list limit up to 500.');const s=storage.read();return {sales:Object.values(s.sales).filter(sale=>!query||[sale.id,sale.receiptNumber].join(' ').toLowerCase().includes(query)).sort((a,b)=>b.createdAt-a.createdAt).slice(0,limit).map(sale=>receipt(s)(sale))};},

    async refund(saleId,payload){const own=attempt(payload,'refund:'+saleId);return storage.update(s=>{const previous=priorFinancial(s,own);if(previous)return copy(previous);const sale=findSale(s,saleId);if(!Array.isArray(payload.lines)||!payload.lines.length||payload.lines.length>100)fail('REGISTER_INVALID_REFUND','Choose the items and quantities to refund.');const original=resolveLines(s,sale),seen=new Set(),lines=[];let subtotalCents=0,taxCents=0;for(const item of payload.lines){const line=original.find(l=>l.id===uuid(item.lineId,'sale line ID'));if(!line||seen.has(line.id))fail('REGISTER_INVALID_REFUND','Choose each original sale line once.');seen.add(line.id);const q=quantity(item.quantity);if(q>line.quantity-line.refundedQuantity)fail('REGISTER_REFUND_EXCEEDS_SALE','The refund exceeds the original item quantity.');const fulfillment=line.shipping?s.fulfillments[line.shipping.shipmentId]:null;if(fulfillment&&['reserved','unknown'].includes(fulfillment.status))fail('REGISTER_SHIPPING_CHECK_REQUIRED','A shipping purchase is running or uncertain. Reconcile its carrier status before refunding this payment.',409);const subtotal=mul(line.unitPriceCents,q),lineTax=wholeShare(line.taxCents,line.refundedQuantity+q,line.quantity)-wholeShare(line.taxCents,line.refundedQuantity,line.quantity);subtotalCents=add(subtotalCents,subtotal);taxCents=add(taxCents,lineTax);lines.push({lineId:line.id,name:line.name,quantity:q,subtotalCents:subtotal,taxCents:lineTax,totalCents:add(subtotal,lineTax),restocked:payload.restock===true&&!!line.itemId&&line.inventoryTracked===true});}

      const totalCents=add(subtotalCents,taxCents),method=payload.method||'cash';if(!['cash','check'].includes(method)||method==='check'&&!s.settings.acceptChecks)fail('REGISTER_INVALID_TENDER','Choose cash or enabled check for the recorded refund.');const reference=text(payload.reference,'refund check number',80,method==='check'),reason=text(payload.reason,'refund reason',300,true),id=randomUUID(),at=now();for(const line of lines)if(line.restocked){const originalLine=original.find(l=>l.id===line.lineId);line.restocked=stock(s,originalLine.itemId,line.quantity,'refund',id,at,true);}const refund={id,saleId:sale.id,receiptNumber:sale.receiptNumber,createdAt:at,lines,subtotalCents,taxCents,totalCents,method,reference,reason,...own};s.refunds[id]=refund;for(const line of lines){const source=original.find(l=>l.id===line.lineId),f=source.shipping?s.fulfillments[source.shipping.shipmentId]:null;if(f&&f.status==='paid'){f.status='refunded';f.updatedAt=at;}}return copy(refund);});},

    verifyPaidShipment(job,saleId){if(!UUID.test(saleId||''))fail('REGISTER_PAID_SALE_REQUIRED','Complete payment for this exact shipment in the ShipSimple register before buying labels.',409);const s=storage.read(),{sale,fulfillment}=evidence(s,job,saleId);if(!['paid','reserved','purchased','unknown','rejected'].includes(fulfillment.status))fail('REGISTER_PAID_SALE_REQUIRED','This shipping payment is not available for buying postage.',409);return {saleId:sale.id,receiptNumber:sale.receiptNumber,customerTotalCents:job.customerTotalCents,paymentSource:'shipsimple_register'};},

    async reservePaidShipment(job,saleId){return storage.update(s=>{const {sale,fulfillment:f}=evidence(s,job,saleId);if(f.status==='reserved'&&job.status==='prepared')return {saleId:sale.id,receiptNumber:sale.receiptNumber,customerTotalCents:job.customerTotalCents};if(f.status!=='paid')fail('REGISTER_SHIPPING_ALREADY_RESERVED','This paid shipment already started a label purchase. Check its saved status before continuing.',409);f.status='reserved';f.updatedAt=now();return {saleId:sale.id,receiptNumber:sale.receiptNumber,customerTotalCents:job.customerTotalCents};});},

    async fulfillmentResult(job,status){if(!['purchased','unknown','rejected','completed'].includes(status))fail('REGISTER_INVALID','Choose a valid fulfillment result.');return storage.update(s=>{const f=s.fulfillments[job.id];if(!f)return null;if(f.status==='purchased'&&status!=='purchased')return copy(f);f.status=status;f.updatedAt=now();return copy(f);});},

    report({from='',to='',timeZone=business().origin?.timeZone||'America/Los_Angeles'}={}){const s=storage.read(),validDate=value=>{if(value&&(!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(new Date(value+'T00:00:00Z').getTime())||new Date(value+'T00:00:00Z').toISOString().slice(0,10)!==value))fail('REGISTER_INVALID_DATE','Use a calendar date in YYYY-MM-DD form.');return value;};from=validDate(from);to=validDate(to);if(from&&to&&from>to)fail('REGISTER_INVALID_DATE','The end date must follow the start date.');let formatter;try{formatter=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'});}catch{fail('REGISTER_INVALID_DATE','Choose a valid store time zone.');}const includes=record=>{const date=formatter.format(record.createdAt);return (!from||date>=from)&&(!to||date<=to);},sales=Object.values(s.sales).filter(includes),refunds=Object.values(s.refunds).filter(includes),totals={saleCount:sales.length,refundCount:refunds.length,subtotalCents:0,taxCents:0,grossSalesCents:0,refundSubtotalCents:0,refundTaxCents:0,refundTotalCents:0,netSalesCents:0,cashReceivedCents:0,checkReceivedCents:0,cashRefundedCents:0,checkRefundedCents:0,expectedCashCents:0};for(const sale of sales){totals.subtotalCents=add(totals.subtotalCents,sale.subtotalCents);totals.taxCents=add(totals.taxCents,sale.taxCents);totals.grossSalesCents=add(totals.grossSalesCents,sale.totalCents);totals.cashReceivedCents=add(totals.cashReceivedCents,sale.payment.cashAppliedCents);totals.checkReceivedCents=add(totals.checkReceivedCents,sale.payment.checkAppliedCents);}for(const refund of refunds){totals.refundSubtotalCents=add(totals.refundSubtotalCents,refund.subtotalCents);totals.refundTaxCents=add(totals.refundTaxCents,refund.taxCents);totals.refundTotalCents=add(totals.refundTotalCents,refund.totalCents);if(refund.method==='cash')totals.cashRefundedCents=add(totals.cashRefundedCents,refund.totalCents);else totals.checkRefundedCents=add(totals.checkRefundedCents,refund.totalCents);}totals.netSalesCents=totals.grossSalesCents-totals.refundTotalCents;totals.expectedCashCents=totals.cashReceivedCents-totals.cashRefundedCents;return {from,to,timeZone,totals,sales:sales.map(sale=>({id:sale.id,receiptNumber:sale.receiptNumber,createdAt:sale.createdAt,totalCents:sale.totalCents})),refunds:refunds.map(copy),unfulfilledShipping:Object.values(s.fulfillments).filter(f=>!['purchased','completed','refunded'].includes(f.status)).map(copy),lowStock:s.catalog.items.filter(i=>i.active&&i.trackStock&&i.stockQuantity<=i.reorderPoint).map(({id,name,stockQuantity,reorderPoint})=>({id,name,stockQuantity,reorderPoint}))};},

    async settle(payload){const own=attempt(payload,'settlement');return storage.update(s=>{const previous=priorFinancial(s,own);if(previous)return copy(previous);const report=this.report(payload);const openingCashCents=money(payload.openingCashCents??0,'opening cash'),countedCashCents=money(payload.countedCashCents,'counted cash'),expectedCashCents=openingCashCents+report.totals.expectedCashCents,id=randomUUID(),record={id,createdAt:now(),from:report.from,to:report.to,openingCashCents,countedCashCents,expectedCashCents,differenceCents:countedCashCents-expectedCashCents,note:text(payload.note,'cash count note',500),totals:report.totals,...own};s.settlements[id]=record;return copy(record);});},

  };

}



export function shippingFingerprint(shipment){const s=copy(shipment);delete s.carrierOptions;delete s.reference;delete s.label;return hash(s);}

export function packingFingerprint(lines){return hash(lines.map(line=>({itemId:line.itemId,name:line.name,quantity:line.quantity,unitPriceCents:line.unitPriceCents,lineTotalCents:line.lineTotalCents})));}

