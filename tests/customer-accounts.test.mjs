import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createCustomerAccounts,allocateInvoiceInstallment,initialCustomerAccountsState,COUNTER_SERVICES,validateCustomerAccountsRegisterLinks} from '../lib/customer-accounts.mjs';
import {createCustomerAccountsStore,validateCustomerAccountsSnapshot,MAX_CUSTOMER_ACCOUNTS_PROTECTED_BYTES} from '../lib/customer-accounts-store.mjs';
import {createCustomerAccountsApi} from '../lib/customer-accounts-api.mjs';
import {createLegacyFinancialReader} from '../lib/financial-reader.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createMemoryStore} from '../lib/store.mjs';

const baseTime=Date.UTC(2026,9,28,18),itemId='aaaaaaaa-1111-4111-8111-111111111111';
const customerInput=(extra={})=>({requestId:randomUUID(),staff:'QA',name:'Synthetic Customer',company:'QA Company',phone:'2095550100',email:'synthetic@example.test',address:'123 Example Avenue, Modesto CA95354',consentConfirmed:true,...extra});
const taxRules={products:{percent:'10'},packing:{percent:'5'},postage:{exempt:true},services:{percent:'8.25'}};
async function fixture({unitPriceCents=100,productTax='10',trackStock=false,inventory=false,stockHooks={},sourceGate}={}){
  let clock=baseTime,accounts;
  const register=await createRegisterStore({memory:true,now:()=>clock,business:()=>({businessName:'ISOLATED QA',origin:{timeZone:'America/Los_Angeles'}}),resolveSource:async payload=>{const result=await accounts.getChargeForSale(payload);await sourceGate?.(payload,result);return result;}});
  await register.configure({requestId:randomUUID(),expectedRevision:0,taxRules:{...taxRules,products:{percent:productTax}}});
  await register.saveCatalog({requestId:randomUUID(),expectedRevision:0,items:[{id:itemId,name:'QA Product',category:'products',unitPriceCents,barcode:'ACCOUNT-QA',trackStock,stockQuantity:100,reorderPoint:2,active:true}]});
  const storage=await createCustomerAccountsStore({memory:true});
  accounts=createCustomerAccounts(storage,{now:()=>clock,timeZone:()=> 'America/Los_Angeles',business:()=>({businessName:'FROZEN QA BUSINESS',origin:{streetLines:['100 Original Street'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US'}}),getTaxRules:()=>({configured:register.publicState().configured,revision:register.publicState().settings.revision,taxRules:register.publicState().settings.taxRules}),getCatalog:()=>register.catalog(),lookupSourcePayment:payload=>register.sourcePayment(payload),validatePaidSource:payload=>register.verifyPaidSource(payload),...(inventory?{reserveInvoiceStock:(payload,session)=>stockHooks.reserve?stockHooks.reserve(payload,session,register):register.reserveInvoiceStock(payload,session),lookupInvoiceStock:payload=>register.lookupInvoiceStock(payload),releaseInvoiceStock:(payload,session)=>stockHooks.release?stockHooks.release(payload,session,register):register.releaseInvoiceStock(payload,session)}:{})});
  await accounts.saveServicePrices({requestId:randomUUID(),staff:'Manager',expectedRevision:0,services:COUNTER_SERVICES.map(service=>({id:service.id,enabled:service.id==='print-bw'||service.id==='scan',unitPriceCents:service.id==='print-bw'?25:service.id==='scan'?0:null}))});
  const customer=await accounts.saveCustomer(customerInput());
  const invoice=async(extra={})=>{const input={requestId:randomUUID(),staff:'QA',customerId:customer.id,items:[{catalogItemId:itemId,quantity:1},{serviceId:'print-bw',pages:3,copies:2}],dueDate:'2026-11-28',note:'Synthetic invoice',...extra},preview=await accounts.previewInvoice(input);return accounts.createInvoice({...input,expectedOptionsFingerprint:preview.optionsFingerprint});};
  const payment=(id,grossCents)=>accounts.prepareInvoicePayment(id,{requestId:randomUUID(),staff:'QA',grossCents});
  const cartFor=async (charge,session)=>{let cart=await register.createCart({requestId:randomUUID()},session);return register.addSource(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,sourceType:'customer-accounts',sourceId:charge.id,amountCents:1,sourceTax:{taxCents:0}},session);};
  const payCart=(cart,session)=>register.pay(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,tenderType:'cash',tenderedCents:cart.totalCents},session);
  const pay=async charge=>payCart(await cartFor(charge));
  return {accounts,register,storage,customer,invoice,payment,cartFor,payCart,pay,advance:ms=>clock+=ms,now:()=>clock};
}

test('invoice review follows the exact customer revision and permits only the original successful retry',async()=>{
  const f=await fixture({inventory:true,trackStock:true});
  const other=await f.accounts.saveCustomer(customerInput({company:'Second company',address:'Second address'}));
  const input={requestId:randomUUID(),staff:'QA',customerId:f.customer.id,items:[{catalogItemId:itemId,quantity:1}]};
  const preview=await f.accounts.previewInvoice(input),payload={...input,expectedOptionsFingerprint:preview.optionsFingerprint};
  assert.equal(preview.customer.name,other.name);
  await assert.rejects(f.accounts.createInvoice({...payload,customerId:other.id}),{code:'ACCOUNT_PRICES_CHANGED'});
  const edit=await f.accounts.saveCustomer(customerInput({id:f.customer.id,expectedRevision:f.customer.revision,name:'Corrected customer',address:'New address'}));
  await assert.rejects(f.accounts.createInvoice(payload),/customer.*Review the invoice/);
  assert.equal(f.accounts.snapshot().invoices.length,0);
  assert.equal(f.register.catalog().items[0].stockQuantity,100);
  const reviewed=await f.accounts.previewInvoice(input);
  const confirmed={...input,expectedOptionsFingerprint:reviewed.optionsFingerprint};
  const issued=await f.accounts.createInvoice(confirmed);
  assert.equal(issued.customer.address,edit.address);
  await f.accounts.saveCustomer(customerInput({id:edit.id,expectedRevision:edit.revision,name:'Later name'}));
  assert.deepEqual(await f.accounts.createInvoice(confirmed),issued);
  await assert.rejects(f.accounts.createInvoice(payload),{code:'ACCOUNT_REQUEST_CHANGED'});
  assert.equal(f.accounts.snapshot().invoices.length,1);
  assert.equal(f.register.catalog().items[0].stockQuantity,99);
});

test('invoice write rechecks billing identity when a customer edit is ahead of it in the storage queue',async()=>{
  const f=await fixture();
  const input={requestId:randomUUID(),staff:'QA',customerId:f.customer.id,items:[{catalogItemId:itemId,quantity:1}]};
  const preview=await f.accounts.previewInvoice(input);
  const original=f.storage.update;
  let edit;
  f.storage.update=mutator=>{
    f.storage.update=original;
    edit=f.accounts.saveCustomer(customerInput({id:f.customer.id,expectedRevision:f.customer.revision,address:'Changed in queue'}));
    return original(mutator);
  };
  await assert.rejects(f.accounts.createInvoice({...input,expectedOptionsFingerprint:preview.optionsFingerprint}),{code:'ACCOUNT_CHANGED'});
  assert.equal((await edit).address,'Changed in queue');
  assert.equal(f.accounts.read().invoices.length,0);
});

function dashboardApi(f,openReader){
  const api=createCustomerAccountsApi({store:createMemoryStore(),security:{assertMutation(){},rateLimit(){}},now:f.now,
    getTaxRules:()=>({configured:true,revision:1,taxRules:f.register.publicState().settings.taxRules}),
    getCatalog:()=>f.register.catalog(),
    customerAccountsStore:f.storage,getFinancialReader:openReader});
  const request=async (suffix,payload)=>{
    let body;
    const res={writeHead(status){assert.equal(status,200);},end(text){body=JSON.parse(text);}};
    await api.handle({method:payload?'POST':'GET'},res,new URL('http://localhost/api/customer-accounts'+suffix),{},payload);
    return body;
  };
  return {api,get:suffix=>request(suffix),post:(suffix,payload)=>request(suffix,payload)};
}

test('a pending card refund blocks invoice balances but not customer search, job lookup or service quotes',async()=>{
  const f=await fixture({inventory:true}),invoice=await f.invoice(),charge=await f.payment(invoice.id,272),sale=await f.pay(charge);
  await f.accounts.confirmChargePayment(charge.id,{staff:'QA',saleId:sale.id});
  const other=await f.accounts.saveCustomer(customerInput({name:'Other name',phone:'(415) 555-1234'}));
  await f.accounts.archiveCustomer(other.id,{requestId:randomUUID(),staff:'QA',reason:'Archived contact'});
  const job={serviceId:'print-bw',pages:2,copies:1};
  const preview=await f.accounts.previewService(job);
  const savedJob=await f.accounts.createServiceCharge({...job,requestId:randomUUID(),staff:'QA',expectedOptionsFingerprint:preview.optionsFingerprint});
  const before=f.accounts.read(),state=f.register.read();
  state.sales[sale.id].payment.provider='square';
  state.carts[sale.cartId].squareRefund={status:'pending',record:{lines:[{lineId:sale.lines[0].id,quantity:1}]}};
  let readerCount=0;
  const {get,post,api}=dashboardApi(f,async()=>{
    readerCount++;
    return createLegacyFinancialReader({state});
  });
  await assert.rejects(get(''),{code:'REGISTER_CARD_REFUND_ACTIVE'});
  await assert.rejects(get('?query=missing'),{code:'REGISTER_CARD_REFUND_ACTIVE'});
  await assert.rejects(get('/summary'),{code:'REGISTER_CARD_REFUND_ACTIVE'});
  assert.equal((await api.publicState({})).balancesUnavailable,true);
  const originalReads=readerCount;
  const access=await get('?view=access');
  assert.deepEqual(Object.keys(access).sort(),['asOf','manager']);
  const matches=await get('?query=4155551234&view=customers');
  assert.deepEqual(Object.keys(matches).sort(),['asOf','customers','manager']);
  assert.deepEqual(matches.customers.map(row=>[row.id,row.active]),[[other.id,false]]);
  assert.equal((await get('?view=customers&query=Synthetic%20Customer')).customers[0].id,f.customer.id);
  const services=await get('?view=services');
  assert.deepEqual(Object.keys(services).sort(),['asOf','jobs','manager','pricingRevision','services']);
  assert.deepEqual(services.jobs.map(row=>row.id),[savedJob.id]);
  assert.equal(services.pricingRevision,before.settings.revision);
  assert.equal((await get('/options')).taxConfigured,true);
  assert.equal((await post('/services/preview',job)).preview.totalCents,54);
  await assert.rejects(get('?view=unknown'),{code:'ACCOUNT_INVALID_VIEW'});
  assert.equal(readerCount,originalReads);
  assert.deepEqual(f.accounts.read(),before);
});

test('invoice list, filtered aging, station and A/R use current receipts even when confirmation was interrupted',async()=>{
  const f=await fixture({inventory:true}),invoice=await f.invoice(),charge=await f.payment(invoice.id,272);
  const scans=[];
  const {get,api}=dashboardApi(f,async options=>{
    const reader=await f.register.financialSnapshot(options);
    return {...reader,scan(map,opts){scans.push([map,opts.pageSize]);return reader.scan(map,opts);}};
  });
  const check=async (due,status)=>{
    const before=f.accounts.snapshot(),register=f.register.read();
    const dashboard=await get(''),filtered=await get('?query=missing'),pill=await get('/summary'),station=await api.publicState({});
    assert.deepEqual([dashboard.invoices[0].balanceCents,dashboard.invoices[0].paymentStatus],[due,status]);
    assert.equal(filtered.invoices.length,0);
    assert.equal(filtered.aging.totalOpenCents,due);
    for(const summary of [dashboard.summary,pill,station]){
      assert.equal(summary.balanceCents,due);
      assert.equal(summary.unpaidInvoiceCount,due?1:0);
      assert.equal(Object.hasOwn(summary,'customers'),false);
    }
    assert.deepEqual(f.accounts.snapshot(),before);
    assert.deepEqual(f.register.read(),register);
  };
  await check(272,'unpaid');
  scans.length=0;
  const sale=await f.pay(charge);
  await check(0,'paid');
  assert.deepEqual(scans,[['sales',100],['refunds',100]]);
  assert.equal(f.accounts.read().charges[0].status,'pending');
  await f.accounts.confirmChargePayment(charge.id,{staff:'QA',saleId:sale.id});
  await check(0,'paid');
  await f.register.refund(sale.id,{requestId:randomUUID(),lines:[{lineId:sale.lines[0].id,quantity:1}],method:'cash',reason:'QA'});
  await check(272,'unpaid');
  assert.equal(f.accounts.read().charges[0].status,'paid');
  assert.equal((await f.accounts.invoiceDetail(invoice.id)).invoice.balanceCents,272);
});

test('one bounded register pass attributes a mixed receipt and its refunds to the selected invoice lines only',async()=>{
  const f=await fixture(),first=await f.invoice(),second=await f.invoice();
  const a=await f.payment(first.id,100),b=await f.payment(second.id,272);
  let cart=await f.cartFor(a);
  cart=await f.register.addSource(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,sourceType:'customer-accounts',sourceId:b.id});
  cart=await f.register.addService(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,name:'Other work',amountCents:50,taxCategory:'services'});
  const sale=await f.payCart(cart),scans=[];
  const {get}=dashboardApi(f,async options=>{
    const reader=await f.register.financialSnapshot(options);
    return {...reader,scan(map,opts){scans.push(map);return reader.scan(map,{...opts,pageSize:1});}};
  });
  const refund=async line=>f.register.refund(sale.id,{requestId:randomUUID(),lines:[{lineId:line.id,quantity:1}],method:'cash',reason:'QA'});
  await refund(sale.lines.find(line=>!line.sourceId));
  const firstRead=await get('');
  assert.equal(firstRead.summary.balanceCents,172);
  assert.deepEqual(scans,['sales','refunds']);
  await refund(sale.lines.find(line=>line.sourceId===b.id));
  const dashboard=await get('');
  assert.equal(dashboard.invoices.find(row=>row.id===first.id).balanceCents,172);
  assert.equal(dashboard.invoices.find(row=>row.id===second.id).balanceCents,272);
  assert.equal(dashboard.aging.totalOpenCents,444);
  assert.deepEqual(scans,['sales','refunds','sales','refunds']);
});

test('an expired register read cannot serve a cached balance or prevent station startup',async()=>{
  const f=await fixture(),invoice=await f.invoice(),charge=await f.payment(invoice.id,272);
  await f.pay(charge);
  let expired=false;
  const stale=()=>{if(expired)throw Object.assign(Error('Register changed'),{code:'REGISTER_READER_SOURCE_CHANGED'});};
  const {get,api}=dashboardApi(f,async options=>{
    const reader=await f.register.financialSnapshot(options);
    return {...reader,checkCurrent(){stale();return reader.checkCurrent();}};
  });
  assert.equal((await get('/summary')).balanceCents,0);
  expired=true;
  await assert.rejects(get(''),{code:'REGISTER_READER_SOURCE_CHANGED'});
  const summary=await api.publicState({});
  assert.equal(summary.balancesUnavailable,true);
  assert.equal(summary.balanceCents,null);
});

test('customer accounts start without invented prices and require explicit protected or memory storage',async()=>{
  await assert.rejects(createCustomerAccountsStore(),{code:'STORAGE_DIRECTORY_REQUIRED'});const storage=await createCustomerAccountsStore({memory:true}),accounts=createCustomerAccounts(storage);assert.deepEqual(accounts.snapshot(),initialCustomerAccountsState());assert.equal(accounts.publicState().servicesConfigured,false);await assert.rejects(accounts.previewService({serviceId:'print-bw',pages:1,copies:1}),error=>error.code==='ACCOUNT_SERVICE_UNAVAILABLE');
});
test('customer contact requires consent, validates values, and replays a saved request once',async()=>{
  const accounts=createCustomerAccounts(await createCustomerAccountsStore({memory:true})),input=customerInput();await assert.rejects(accounts.saveCustomer({...input,consentConfirmed:false}),error=>error.code==='ACCOUNT_CUSTOMER_CONSENT_REQUIRED');await assert.rejects(accounts.saveCustomer({...input,email:'not-an-email'}));await assert.rejects(accounts.saveCustomer({...input,name:'<script>'}));const[a,b]=await Promise.all([accounts.saveCustomer(input),accounts.saveCustomer(input)]);assert.equal(a.id,b.id);assert.equal(accounts.snapshot().customers.length,1);await assert.rejects(accounts.saveCustomer({...input,name:'Changed'}),error=>error.code==='ACCOUNT_REQUEST_CHANGED');assert.equal(a.consent.purpose,'local-customer-records');
});
test('invoice preview does not persist or claim payment; issued totals and approved tax are frozen',async()=>{
  const f=await fixture(),input={customerId:f.customer.id,items:[{catalogItemId:itemId,quantity:1},{serviceId:'print-bw',pages:3,copies:2}]};const preview=await f.accounts.previewInvoice(input);assert.equal(f.accounts.snapshot().invoices.length,0);assert.deepEqual([preview.subtotalCents,preview.taxCents,preview.totalCents],[250,22,272]);const invoice=await f.invoice();assert.deepEqual([invoice.paidCents,invoice.balanceCents,invoice.paymentStatus],[0,272,'unpaid']);assert.equal(Object.keys(f.register.read().sales).length,0);await f.register.configure({requestId:randomUUID(),expectedRevision:1,taxRules:Object.fromEntries(Object.keys(taxRules).map(key=>[key,{exempt:true}]))});const charge=await f.payment(invoice.id,272),sale=await f.pay(charge);assert.deepEqual([sale.subtotalCents,sale.taxCents,sale.totalCents],[250,22,272]);assert.deepEqual(sale.lines[0].taxRule,{kind:'source_snapshot',taxSnapshotId:invoice.taxSnapshotId});
});
test('invoice issuing rejects stale prices and recovers a lost accepted create after later tax changes',async()=>{
  const f=await fixture(),input={requestId:randomUUID(),staff:'QA',customerId:f.customer.id,items:[{catalogItemId:itemId,quantity:1}]},preview=await f.accounts.previewInvoice(input),payload={...input,expectedOptionsFingerprint:preview.optionsFingerprint};const invoice=await f.accounts.createInvoice(payload);await f.register.configure({requestId:randomUUID(),expectedRevision:1,taxRules:Object.fromEntries(Object.keys(taxRules).map(key=>[key,{exempt:true}]))});assert.equal((await f.accounts.createInvoice(payload)).id,invoice.id);assert.equal(f.accounts.snapshot().invoices.length,1);await assert.rejects(f.accounts.createInvoice({...payload,requestId:randomUUID()}),error=>error.code==='ACCOUNT_PRICES_CHANGED');
});
test('postage and stock-tracked products stay on the exact shipment or stock-aware register flow',async()=>{
  const f=await fixture({trackStock:true});await assert.rejects(f.invoice({items:[{catalogItemId:itemId,quantity:1}]}),error=>error.code==='ACCOUNT_TRACKED_ITEM_REGISTER_REQUIRED');await assert.rejects(f.invoice({items:[{catalogItemId:randomUUID(),quantity:1}]}),error=>error.code==='ACCOUNT_ITEM_UNAVAILABLE');assert.equal(Object.keys(f.register.read().sales).length,0);assert.equal(f.accounts.snapshot().invoices.length,0);
});

test('tracked invoice aggregates stock once at issue and installments never deduct it twice',async()=>{
  const f=await fixture({trackStock:true,inventory:true}),invoice=await f.invoice({items:[{catalogItemId:itemId,quantity:2},{catalogItemId:itemId,quantity:3}]});
  assert.equal(invoice.status,'issued');assert.equal(invoice.inventoryProof.items.length,1);assert.equal(invoice.inventoryProof.items[0].quantity,5);assert.equal(f.register.catalog().items[0].stockQuantity,95);
  assert.equal((await f.accounts.getChargeForSale({sourceType:'customer-accounts',sourceId:(await f.payment(invoice.id,100)).id})).invoiceFingerprint,invoice.invoiceFingerprint);
  await f.pay(await f.payment(invoice.id,100));await f.pay(await f.payment(invoice.id,450));assert.equal((await f.accounts.invoiceDetail(invoice.id)).invoice.balanceCents,0);assert.equal(f.register.catalog().items[0].stockQuantity,95);assert.equal(Object.keys(f.register.read().invoiceStockReservations||{}).length,1);
  assert.doesNotThrow(()=>validateCustomerAccountsRegisterLinks(f.accounts.snapshot(),f.register.read()));
});

test('stock commit lost response is recovered by read-only detail and create replay cannot reserve again',async()=>{
  let fail=true,reserveCalls=0;const f=await fixture({trackStock:true,inventory:true,stockHooks:{reserve:async(payload,session,register)=>{reserveCalls++;const proof=await register.reserveInvoiceStock(payload,session);if(fail){fail=false;throw Error('Synthetic lost reserve response');}return proof;}}});
  await assert.rejects(f.invoice({items:[{catalogItemId:itemId,quantity:4}]}),/lost reserve response/);const staged=f.accounts.snapshot().invoices[0];assert.equal(staged.status,'issuing');assert.equal(f.accounts.publicState().balanceCents,0);assert.equal(f.register.catalog().items[0].stockQuantity,96);
  assert.doesNotThrow(()=>validateCustomerAccountsRegisterLinks(f.accounts.snapshot(),f.register.read()));
  const recovered=(await f.accounts.invoiceDetail(staged.id)).invoice;assert.equal(recovered.status,'issued');assert.equal(recovered.balanceCents,440);assert.equal(reserveCalls,1);await f.accounts.resumeInvoice(staged.id,{staff:'QA'});assert.equal(reserveCalls,1);assert.equal(f.register.catalog().items[0].stockQuantity,96);
});

test('an insufficient-stock issuing intent is not an invoice owed and GET cannot retry mutations',async()=>{
  let calls=0;const f=await fixture({trackStock:true,inventory:true,stockHooks:{reserve:(payload,session,register)=>{calls++;return register.reserveInvoiceStock(payload,session);}}});
  await assert.rejects(f.invoice({items:[{catalogItemId:itemId,quantity:101}]}),error=>error.code==='REGISTER_INSUFFICIENT_STOCK');const id=f.accounts.snapshot().invoices[0].id;
  assert.equal((await f.accounts.invoiceDetail(id)).invoice.status,'issuing');assert.equal(calls,1);assert.equal((await f.accounts.statement(f.customer.id)).closingBalanceCents,0);await assert.rejects(f.payment(id,10),error=>error.code==='ACCOUNT_INVOICE_VOID');assert.equal(f.register.catalog().items[0].stockQuantity,100);
  const cancelled=await f.accounts.voidInvoice(id,{requestId:randomUUID(),staff:'Manager',reason:'Cannot fulfill quantity'});assert.equal(cancelled.status,'void');assert.equal(cancelled.inventoryProof.stockReserved,false);assert.equal((await f.accounts.statement(f.customer.id)).entries.length,0);
});

test('release lost response recovers once and restores original tracked stock after tracking is disabled',async()=>{
  let calls=0;const f=await fixture({trackStock:true,inventory:true,stockHooks:{release:async(payload,session,register)=>{calls++;await register.releaseInvoiceStock(payload,session);throw Error('Synthetic lost release response');}}}),invoice=await f.invoice({items:[{catalogItemId:itemId,quantity:3}]});
  const catalog=f.register.catalog();await f.register.saveCatalog({requestId:randomUUID(),expectedRevision:catalog.revision,items:catalog.items.map(row=>({...row,trackStock:false}))});
  await assert.rejects(f.accounts.voidInvoice(invoice.id,{requestId:randomUUID(),staff:'Manager',reason:'Cancelled order'}),/lost release response/);assert.equal(f.accounts.snapshot().invoices[0].status,'voiding');assert.equal(f.register.catalog().items[0].stockQuantity,100);
  assert.doesNotThrow(()=>validateCustomerAccountsRegisterLinks(f.accounts.snapshot(),f.register.read()));const recovered=(await f.accounts.invoiceDetail(invoice.id)).invoice;assert.equal(recovered.status,'void');assert.equal(recovered.inventoryProof.status,'released');await f.accounts.resumeInvoice(invoice.id,{staff:'Manager'});assert.equal(calls,1);assert.equal(f.register.catalog().items[0].stockQuantity,100);
});

test('a paid invoice cannot release stock until its exact register installment is fully refunded',async()=>{
  const f=await fixture({trackStock:true,inventory:true}),invoice=await f.invoice({items:[{catalogItemId:itemId,quantity:2}]}),charge=await f.payment(invoice.id,100),sale=await f.pay(charge);
  await assert.rejects(f.accounts.voidInvoice(invoice.id,{requestId:randomUUID(),staff:'Manager',reason:'Customer cancelled'}),error=>error.code==='REGISTER_INVOICE_ALREADY_PAID');assert.equal(f.accounts.snapshot().invoices[0].status,'voiding');assert.equal(f.register.catalog().items[0].stockQuantity,98);await assert.rejects(f.payment(invoice.id,120),error=>error.code==='ACCOUNT_INVOICE_VOID');
  await f.register.refund(sale.id,{requestId:randomUUID(),lines:[{lineId:sale.lines[0].id,quantity:1}],reason:'Cancel invoice',method:'cash'});const cancelled=await f.accounts.resumeInvoice(invoice.id,{staff:'Manager'});assert.equal(cancelled.status,'void');assert.equal(f.register.catalog().items[0].stockQuantity,100);await f.accounts.invoiceDetail(invoice.id);assert.doesNotThrow(()=>validateCustomerAccountsRegisterLinks(f.accounts.snapshot(),f.register.read()));
});

test('a durable cancellation tombstone wins against a reserve request that has not committed',async()=>{
  let entered,proceed;const ready=new Promise(resolve=>entered=resolve),gate=new Promise(resolve=>proceed=resolve);
  const f=await fixture({trackStock:true,inventory:true,stockHooks:{reserve:async(payload,session,register)=>{entered();await gate;return register.reserveInvoiceStock(payload,session);}}});
  const creating=f.invoice({items:[{catalogItemId:itemId,quantity:5}]});await ready;const staged=f.accounts.snapshot().invoices[0];
  const cancelled=await f.accounts.voidInvoice(staged.id,{requestId:randomUUID(),staff:'Manager',reason:'Cancel before stock commit'});assert.equal(cancelled.status,'void');assert.equal(cancelled.inventoryProof.stockReserved,false);proceed();assert.equal((await creating).status,'void');assert.equal(f.register.catalog().items[0].stockQuantity,100);assert.equal(Object.keys(f.register.read().invoiceStockReservations||{}).length,0);assert.equal(Object.keys(f.register.read().invoiceStockReleases||{}).length,1);assert.doesNotThrow(()=>validateCustomerAccountsRegisterLinks(f.accounts.snapshot(),f.register.read()));
});

test('a local write failure after reserve commit leaves recoverable issuing state',async()=>{
  let failNext=false;const f=await fixture({trackStock:true,inventory:true,stockHooks:{reserve:async(payload,session,register)=>{const result=await register.reserveInvoiceStock(payload,session);failNext=true;return result;}}}),original=f.storage.update;
  f.storage.update=(mutator)=>{if(failNext){failNext=false;throw Error('Synthetic customer disk failure');}return original(mutator);};
  await assert.rejects(f.invoice({items:[{catalogItemId:itemId,quantity:4}]}),/customer disk failure/);const staged=f.accounts.snapshot().invoices[0];assert.equal(staged.status,'issuing');assert.equal(f.register.catalog().items[0].stockQuantity,96);assert.equal((await f.accounts.invoiceDetail(staged.id)).invoice.status,'issued');assert.equal(f.register.catalog().items[0].stockQuantity,96);
});

test('trusted stock session is passed separately and a rejected reservation remains unissued',async()=>{
  const trusted={testMarker:'trusted-session'},seen=[];let reject=true;const f=await fixture({trackStock:true,inventory:true,stockHooks:{reserve:(payload,session,register)=>{seen.push({payload,session});if(reject)throw Error('Synthetic expired session');return register.reserveInvoiceStock(payload,session);}}}),input={requestId:randomUUID(),staff:'QA',customerId:f.customer.id,items:[{catalogItemId:itemId,quantity:2}]},preview=await f.accounts.previewInvoice(input);
  await assert.rejects(f.accounts.createInvoice({...input,expectedOptionsFingerprint:preview.optionsFingerprint},trusted),/expired session/);const staged=f.accounts.snapshot().invoices[0];assert.equal(staged.status,'issuing');assert.equal(f.register.catalog().items[0].stockQuantity,100);assert.equal(seen[0].session,trusted);assert.equal(JSON.stringify(f.accounts.snapshot()).includes('trusted-session'),false);assert.equal('session' in seen[0].payload,false);reject=false;assert.equal((await f.accounts.resumeInvoice(staged.id,{staff:'QA'},trusted)).status,'issued');assert.equal(f.register.catalog().items[0].stockQuantity,98);
});

test('an already-quoted cart cannot pay after invoice cancellation releases stock',async()=>{
  const f=await fixture({trackStock:true,inventory:true}),invoice=await f.invoice({items:[{catalogItemId:itemId,quantity:2}]}),cart=await f.cartFor(await f.payment(invoice.id,100));
  await f.accounts.voidInvoice(invoice.id,{requestId:randomUUID(),staff:'Manager',reason:'Cancel before payment'});await assert.rejects(f.payCart(cart));assert.equal(Object.keys(f.register.read().sales).length,0);assert.equal(f.register.catalog().items[0].stockQuantity,100);
});

test('a payment already inside register queue wins before release and the saved sale blocks stock return',async()=>{
  let pause=false,entered,proceed;const ready=new Promise(resolve=>entered=resolve),gate=new Promise(resolve=>proceed=resolve);
  const f=await fixture({trackStock:true,inventory:true,sourceGate:async()=>{if(pause){entered();await gate;}}}),invoice=await f.invoice({items:[{catalogItemId:itemId,quantity:2}]}),cart=await f.cartFor(await f.payment(invoice.id,100));pause=true;
  const paying=f.payCart(cart);await ready;const cancelling=f.accounts.voidInvoice(invoice.id,{requestId:randomUUID(),staff:'Manager',reason:'Race payment'});while(f.accounts.snapshot().invoices[0].status!=='voiding')await new Promise(resolve=>setImmediate(resolve));proceed();const sale=await paying;await assert.rejects(cancelling,error=>error.code==='REGISTER_INVOICE_ALREADY_PAID');assert.equal(sale.totalCents,100);assert.equal(Object.keys(f.register.read().sales).length,1);assert.equal(f.register.catalog().items[0].stockQuantity,98);assert.equal(Object.keys(f.register.read().invoiceStockReleases||{}).length,0);
});

test('stock backup crosslinks reject missing, forged or unrelated reservations but allow unreconciled proofs',async()=>{
  const f=await fixture({trackStock:true,inventory:true}),invoice=await f.invoice({items:[{catalogItemId:itemId,quantity:2}]});const snapshot=f.accounts.snapshot(),register=f.register.read();assert.doesNotThrow(()=>validateCustomerAccountsRegisterLinks(snapshot,register));
  const missing=structuredClone(register);missing.invoiceStockReservations={};assert.throws(()=>validateCustomerAccountsRegisterLinks(snapshot,missing),error=>error.code==='ACCOUNT_REGISTER_LINK_INVALID');const forged=structuredClone(snapshot);forged.invoices[0].inventoryProof.items[0].quantity=3;assert.throws(()=>validateCustomerAccountsRegisterLinks(forged,register));const orphan=structuredClone(register);const row=structuredClone(register.invoiceStockReservations[invoice.id]);row.invoiceId=randomUUID();orphan.invoiceStockReservations[row.invoiceId]=row;assert.throws(()=>validateCustomerAccountsRegisterLinks(snapshot,orphan),error=>error.code==='ACCOUNT_REGISTER_LINK_INVALID');
});
test('gross installments allocate integer tax cumulatively and balance only from saved receipts',async()=>{
  const f=await fixture(),invoice=await f.invoice(),a=await f.payment(invoice.id,100);assert.deepEqual(a.sourceTax,{version:1,subtotalCents:92,taxCents:8,totalCents:100,taxSnapshotId:invoice.taxSnapshotId});assert.equal((await f.accounts.invoiceDetail(invoice.id)).invoice.balanceCents,272);const sale=await f.pay(a);await f.accounts.confirmChargePayment(a.id,{staff:'QA',saleId:sale.id});const detail=await f.accounts.invoiceDetail(invoice.id);assert.equal(detail.invoice.balanceCents,172);const b=await f.payment(invoice.id,172);assert.deepEqual([b.subtotalCents,b.taxCents,b.totalCents],[158,14,172]);await f.pay(b);assert.equal((await f.accounts.invoiceDetail(invoice.id)).invoice.balanceCents,0);assert.equal((await f.accounts.invoiceDetail(invoice.id)).invoice.paymentStatus,'paid');
});
test('one-cent tax-only installment is preserved without floating point or fake tax percentages',async()=>{
  const f=await fixture({unitPriceCents:1,productTax:'100'}),invoice=await f.invoice({items:[{catalogItemId:itemId,quantity:1}]}),a=await f.payment(invoice.id,1);assert.deepEqual([a.subtotalCents,a.taxCents,a.totalCents],[0,1,1]);const first=await f.pay(a);assert.equal(first.totalCents,1);const b=await f.payment(invoice.id,1);assert.deepEqual([b.subtotalCents,b.taxCents,b.totalCents],[1,0,1]);await f.pay(b);assert.equal((await f.accounts.invoiceDetail(invoice.id)).invoice.balanceCents,0);
});
test('an arbitrary checkbox, mismatched receipt or unpaid invoice cannot act as payment proof',async()=>{
  const f=await fixture(),invoice=await f.invoice(),charge=await f.payment(invoice.id,100);await assert.rejects(f.accounts.confirmChargePayment(charge.id,{staff:'QA',saleId:randomUUID(),paid:true}));assert.equal((await f.accounts.invoiceDetail(invoice.id)).invoice.balanceCents,272);let cart=await f.register.createCart({requestId:randomUUID()});cart=await f.register.addService(cart.id,{requestId:randomUUID(),expectedRevision:0,name:'Unrelated',amountCents:100,taxCategory:'services'});const unrelated=await f.payCart(cart);await assert.rejects(f.accounts.confirmChargePayment(charge.id,{staff:'QA',saleId:unrelated.id}));assert.equal(f.accounts.snapshot().charges[0].status,'pending');
});
test('lost payment callback is recovered authoritatively and cannot make another source sale',async()=>{
  const f=await fixture(),invoice=await f.invoice(),charge=await f.payment(invoice.id,100),sale=await f.pay(charge);assert.equal(f.accounts.snapshot().charges[0].status,'pending');const known=f.register.sourcePayment({sourceType:'customer-accounts',sourceId:charge.id});assert.equal(known.saleId,sale.id);assert.equal((await f.accounts.invoiceDetail(invoice.id)).invoice.paidCents,100);await assert.rejects(f.cartFor(charge),error=>error.code==='ACCOUNT_CHARGE_NOT_PAYABLE'||error.code==='REGISTER_SOURCE_ALREADY_PAID');assert.equal(Object.keys(f.register.read().sales).length,1);
});
test('two already-open installment carts cannot overcollect an invoice',async()=>{
  const f=await fixture(),invoice=await f.invoice(),a=await f.payment(invoice.id,200),b=await f.payment(invoice.id,100),cartA=await f.cartFor(a),cartB=await f.cartFor(b);const results=await Promise.allSettled([f.payCart(cartA),f.payCart(cartB)]);assert.equal(results.filter(row=>row.status==='fulfilled').length,1);assert.equal(Object.keys(f.register.read().sales).length,1);assert.equal((await f.accounts.invoiceDetail(invoice.id)).invoice.balanceCents,72);
});

test('a pending Square installment holds the invoice across registers until its exact receipt is saved',async()=>{
  const f=await fixture({inventory:true}),invoice=await f.invoice();
  const charge=await f.payment(invoice.id,100),other=await f.payment(invoice.id,200);
  const secondary={stationId:randomUUID(),stationName:'Packing register'};
  const cart=await f.cartFor(charge),otherCart=await f.cartFor(other,secondary);
  const binding={connectionId:randomUUID(),deviceId:'Terminal',locationId:'Location'};
  const pending=await f.register.reserveSquare(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision},undefined,{binding});
  await f.register.claimSquareDispatch(cart.id,pending.id);
  assert.equal(f.register.squareInvoicePending(invoice.id),true);
  await assert.rejects(f.payCart(otherCart,secondary),{code:'REGISTER_SOURCE_PAYMENT_PENDING'});
  await assert.rejects(f.register.reserveSquare(otherCart.id,{requestId:randomUUID(),expectedRevision:otherCart.revision},secondary,{binding:{...binding,deviceId:'OtherTerminal'}}),{code:'REGISTER_SOURCE_PAYMENT_PENDING'});
  assert.equal((await f.accounts.invoiceDetail(invoice.id)).invoice.paidCents,0);
  const saved=await f.register.reconcileSquare(cart.id,pending.id,{status:'paid',checkoutId:'ExactCheckout',payment:{id:'ExactPayment',status:'COMPLETED',amountCents:100,locationId:binding.locationId}});
  assert.equal(saved.receipt.lines[0].sourceId,charge.id);
  assert.equal(f.register.squareInvoicePending(invoice.id),false);
  assert.equal((await f.accounts.invoiceDetail(invoice.id)).invoice.paidCents,100);
  await assert.rejects(f.payCart(otherCart,secondary),{code:'ACCOUNT_PAYMENT_CHANGED'});
});
test('correcting an invoice amount replaces its older source in the same cart without losing unrelated work',async()=>{
  const f=await fixture(),invoice=await f.invoice(),old=await f.payment(invoice.id,100),corrected=await f.payment(invoice.id,200);let cart=await f.cartFor(old);cart=await f.register.addService(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,name:'Other counter work',amountCents:13,taxCategory:'services'});cart=await f.register.addSource(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,sourceType:'customer-accounts',sourceId:corrected.id,sourceInvoiceId:randomUUID()});assert.equal(cart.lines.filter(row=>row.sourceInvoiceId===invoice.id).length,1);assert.equal(cart.lines.find(row=>row.sourceType==='customer-accounts').sourceId,corrected.id);assert.ok(cart.lines.some(row=>row.name==='Other counter work'));assert.equal(cart.totalCents,214);await f.payCart(cart);assert.equal((await f.accounts.invoiceDetail(invoice.id)).invoice.balanceCents,72);assert.equal(Object.keys(f.register.read().sales).length,1);
});
test('mixed-case UUID routes reconcile the same invoice and cannot split its paid balance',async()=>{
  const f=await fixture(),invoice=await f.invoice(),charge=await f.payment(invoice.id.toUpperCase(),100);assert.equal(charge.invoiceId,invoice.id);await f.pay(charge);assert.equal((await f.accounts.invoiceDetail(invoice.id.toUpperCase())).invoice.balanceCents,172);const final=await f.payment(invoice.id.toUpperCase(),172);await f.pay(final);assert.equal((await f.accounts.customerDetail(f.customer.id.toUpperCase())).invoices[0].balanceCents,0);await assert.rejects(f.payment(invoice.id.toUpperCase(),1));assert.equal(Object.keys(f.register.read().sales).length,2);
});
test('a corrected unpaid installment has a fresh immutable source and stale tax splits are rejected',async()=>{
  const f=await fixture(),invoice=await f.invoice(),a=await f.payment(invoice.id,100),same=await f.payment(invoice.id,100),b=await f.payment(invoice.id,6);assert.equal(a.id,same.id);assert.notEqual(a.id,b.id);await f.pay(b);await assert.rejects(f.accounts.getChargeForSale({sourceType:'customer-accounts',sourceId:a.id}),error=>error.code==='ACCOUNT_PAYMENT_CHANGED');assert.equal(f.accounts.snapshot().charges.find(row=>row.id===a.id).sourceTax.taxCents,8);assert.equal((await f.accounts.invoiceDetail(invoice.id)).invoice.balanceCents,266);
});
test('refunding an installment restores exact invoice base/tax balance and dated statement entries',async()=>{
  const f=await fixture(),invoice=await f.invoice(),charge=await f.payment(invoice.id,100),sale=await f.pay(charge);f.advance(86400000);const refund=await f.register.refund(sale.id,{requestId:randomUUID(),lines:[{lineId:sale.lines[0].id,quantity:1}],reason:'QA returned installment',method:'cash'});const detail=await f.accounts.invoiceDetail(invoice.id);assert.equal(detail.invoice.paidCents,0);assert.equal(detail.invoice.balanceCents,272);assert.equal(detail.charges[0].status,'refunded');const statement=await f.accounts.statement(f.customer.id);assert.deepEqual(statement.entries.map(row=>row.kind),['invoice','payment','refund']);assert.equal(statement.entries.find(row=>row.kind==='refund').at,refund.createdAt);assert.equal(statement.closingBalanceCents,272);const second=await f.payment(invoice.id,272);await f.pay(second);assert.equal((await f.accounts.invoiceDetail(invoice.id)).invoice.balanceCents,0);
});
test('unrelated service refunds in the same receipt do not reduce invoice payments',async()=>{
  const f=await fixture(),invoice=await f.invoice(),charge=await f.payment(invoice.id,100);let cart=await f.cartFor(charge);cart=await f.register.addService(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,name:'Other work',amountCents:50,taxCategory:'services'});const sale=await f.payCart(cart),other=sale.lines.find(row=>!row.sourceId);await f.register.refund(sale.id,{requestId:randomUUID(),lines:[{lineId:other.id,quantity:1}],reason:'QA other service'});assert.equal((await f.accounts.invoiceDetail(invoice.id)).invoice.paidCents,100);assert.equal(f.accounts.snapshot().charges[0].proof.refunds.length,0);
});
test('statements use actual register payment/refund dates for opening and closing balances',async()=>{
  const f=await fixture(),invoice=await f.invoice();f.advance(86400000);const charge=await f.payment(invoice.id,100),sale=await f.pay(charge);f.advance(86400000);await f.register.refund(sale.id,{requestId:randomUUID(),lines:[{lineId:sale.lines[0].id,quantity:1}],reason:'QA refund'});const statement=await f.accounts.statement(f.customer.id,{from:'2026-10-29',to:'2026-10-29'});assert.equal(statement.openingBalanceCents,272);assert.equal(statement.entries.length,1);assert.equal(statement.entries[0].kind,'payment');assert.equal(statement.closingBalanceCents,172);
});
test('customer consent withdrawal stops new work but keeps original invoice and settlement history',async()=>{
  const f=await fixture(),invoice=await f.invoice();await f.accounts.archiveCustomer(f.customer.id,{requestId:randomUUID(),staff:'Manager',reason:'Customer withdrew permission for future use'});await assert.rejects(f.invoice(),error=>error.code==='ACCOUNT_CUSTOMER_CONSENT_REQUIRED');const charge=await f.payment(invoice.id,272);await f.pay(charge);const detail=await f.accounts.customerDetail(f.customer.id);assert.equal(detail.customer.active,false);assert.equal(detail.invoices[0].balanceCents,0);assert.equal(detail.invoices[0].customer.name,'Synthetic Customer');
});
test('an invoice may be voided before payment attempts; issued and void events remain in statements',async()=>{
  const f=await fixture(),invoice=await f.invoice();f.advance(86400000);await f.accounts.voidInvoice(invoice.id,{requestId:randomUUID(),staff:'Manager',reason:'QA invoice entered twice'});const historical=await f.accounts.statement(f.customer.id,{to:'2026-10-28'});assert.equal(historical.closingBalanceCents,272);const current=await f.accounts.statement(f.customer.id);assert.equal(current.closingBalanceCents,0);assert.deepEqual(current.entries.map(row=>row.kind),['invoice','void']);await assert.rejects(f.payment(invoice.id,100),error=>error.code==='ACCOUNT_INVOICE_VOID');const second=await f.invoice();await f.payment(second.id,100);await assert.rejects(f.accounts.voidInvoice(second.id,{requestId:randomUUID(),staff:'Manager',reason:'Attempt to race an open register source'}),error=>error.code==='ACCOUNT_INVOICE_REVIEW_REQUIRED');
});
test('print/copy/scan prices are canonical, exact, and require fresh review after setup changes',async()=>{
  const f=await fixture(),input={requestId:randomUUID(),staff:'QA',serviceId:'print-bw',pages:3,copies:2,unitPriceCents:1},preview=await f.accounts.previewService(input);assert.deepEqual([preview.subtotalCents,preview.taxCents,preview.totalCents],[150,12,162]);const charge=await f.accounts.createServiceCharge({...input,expectedOptionsFingerprint:preview.optionsFingerprint});assert.equal(charge.totalCents,162);await assert.rejects(f.accounts.completeService(charge.id,{requestId:randomUUID(),staff:'QA',completedConfirmed:true}),error=>error.code==='ACCOUNT_SERVICE_PAYMENT_REQUIRED');const sale=await f.pay(charge);await f.accounts.confirmChargePayment(charge.id,{staff:'QA',saleId:sale.id});const done=await f.accounts.completeService(charge.id,{requestId:randomUUID(),staff:'QA',completedConfirmed:true});assert.equal(done.completedBy,'QA');assert.equal(done.sourceTax.totalCents,162);assert.equal(Object.keys(f.register.read().sales).length,1);
});
test('explicit free scanning does not invent a paid receipt or send files anywhere',async()=>{
  const f=await fixture(),input={requestId:randomUUID(),staff:'QA',serviceId:'scan',pages:10,copies:99},preview=await f.accounts.previewService(input),charge=await f.accounts.createServiceCharge({...input,expectedOptionsFingerprint:preview.optionsFingerprint});assert.equal(charge.service.copies,1);assert.equal(charge.totalCents,0);assert.equal(charge.status,'no_charge');await assert.rejects(f.accounts.getChargeForSale({sourceType:'customer-accounts',sourceId:charge.id}),error=>error.code==='ACCOUNT_CHARGE_NOT_PAYABLE');assert.equal((await f.accounts.completeService(charge.id,{requestId:randomUUID(),staff:'QA',completedConfirmed:true})).saleId,null);assert.equal(Object.keys(f.register.read().sales).length,0);
});
test('expired or changed service-price sources cannot be paid, but lost accepted creation is recoverable',async()=>{
  const f=await fixture(),input={requestId:randomUUID(),staff:'QA',serviceId:'print-bw',pages:1,copies:1},preview=await f.accounts.previewService(input),payload={...input,expectedOptionsFingerprint:preview.optionsFingerprint},charge=await f.accounts.createServiceCharge(payload);f.advance(21*60000);await assert.rejects(f.cartFor(charge),error=>error.code==='ACCOUNT_SERVICE_PRICE_EXPIRED');await f.accounts.saveServicePrices({requestId:randomUUID(),staff:'Manager',expectedRevision:1,services:COUNTER_SERVICES.map(row=>({id:row.id,enabled:row.id==='print-bw',unitPriceCents:row.id==='print-bw'?50:null}))});assert.equal((await f.accounts.createServiceCharge(payload)).id,charge.id);await assert.rejects(f.accounts.createServiceCharge({...payload,requestId:randomUUID()}),error=>error.code==='ACCOUNT_PRICES_CHANGED');
});
test('allocation preserves every cent through tax/base remainders after prior full-source refunds',()=>{
  const invoice={subtotalCents:7,taxCents:3,totalCents:10,taxSnapshotId:randomUUID()};for(let paidBase=0;paidBase<=7;paidBase++)for(let paidTax=0;paidTax<=3;paidTax++){const remaining=10-paidBase-paidTax;if(!remaining)continue;for(let gross=1;gross<=remaining;gross++){const split=allocateInvoiceInstallment(invoice,{subtotalCents:paidBase,taxCents:paidTax},gross);assert.equal(split.totalCents,gross);assert.ok(split.subtotalCents<=7-paidBase);assert.ok(split.taxCents<=3-paidTax);if(gross===remaining)assert.deepEqual([split.subtotalCents,split.taxCents],[7-paidBase,3-paidTax]);}}
});

function cipher(){const key=randomBytes(32);return {id:'accounts-test-aes-gcm',async encrypt(plain){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(plain),c.final(),c.getAuthTag()]).toString('base64');},async decrypt(value){const bytes=Buffer.from(value,'base64'),d=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));d.setAuthTag(bytes.subarray(-16));return Buffer.concat([d.update(bytes.subarray(12,-16)),d.final()]).toString('utf8');}};}
test('customer data stays encrypted on disk and a failed write preserves the prior protected record',async t=>{
  const directory=await mkdtemp(path.join(tmpdir(),'ShipSimple-accounts-'));t.after(()=>{assert.equal(path.dirname(path.resolve(directory)),path.resolve(tmpdir()));assert.ok(path.basename(directory).startsWith('ShipSimple-accounts-'));return rm(directory,{recursive:true,force:true});});const secure=cipher();let failing=false;const custom={...secure,async encrypt(value){if(failing)throw Error('QA disk failure');return secure.encrypt(value);}},storage=await createCustomerAccountsStore({directory,cipher:custom,restrictPermissions:false}),accounts=createCustomerAccounts(storage);await accounts.saveCustomer(customerInput());const filename=path.join(directory,'state.protected.json'),bytes=await readFile(filename,'utf8');assert.equal(bytes.includes('Synthetic Customer'),false);const reopened=await createCustomerAccountsStore({directory,cipher:secure,restrictPermissions:false});assert.equal(reopened.snapshot().customers.length,1);failing=true;await assert.rejects(accounts.saveCustomer(customerInput({name:'Unsaved'})),error=>error.code==='ACCOUNT_STORAGE_UNAVAILABLE');assert.equal(await readFile(filename,'utf8'),bytes);assert.equal(accounts.snapshot().customers.length,1);await assert.rejects(createCustomerAccountsStore({directory,cipher:cipher(),restrictPermissions:false}),error=>error.code==='ACCOUNT_STORAGE_UNAVAILABLE');await writeFile(filename,'{"format":"broken"}');await assert.rejects(createCustomerAccountsStore({directory,cipher:secure,restrictPermissions:false}),error=>error.code==='ACCOUNT_STORAGE_UNAVAILABLE');
});
test('plaintext capacity fails clearly before changing the in-memory customer records',async()=>{
  const storage=await createCustomerAccountsStore({memory:true}),before=storage.snapshot();const events=Array.from({length:25000},()=>({id:randomUUID(),action:'customer_saved_with_consent',staff:'QA',recordId:null,at:0,note:'x'.repeat(500)}));await assert.rejects(storage.update(state=>{state.audit=events;}),error=>error.code==='ACCOUNT_STORAGE_FULL'&&/Existing records were kept/.test(error.message));assert.deepEqual(storage.snapshot(),before);
});
test('customer archive checks the employee again after protecting the new record', async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'ShipSimple-accounts-archive-'));
  t.after(async () => {
    assert.equal(path.dirname(path.resolve(directory)), path.resolve(tmpdir()));
    assert.ok(path.basename(directory).startsWith('ShipSimple-accounts-archive-'));
    await rm(directory, {recursive: true, force: true});
  });
  const secure = cipher();
  const encryptStarted = Promise.withResolvers(), continueEncrypt = Promise.withResolvers();
  let pause = false, revoked = false;
  const controlled = {...secure, async encrypt(value) {
    if (pause) {
      encryptStarted.resolve();
      await continueEncrypt.promise;
    }
    return secure.encrypt(value);
  }};
  const storage = await createCustomerAccountsStore({directory, cipher: controlled, restrictPermissions: false});
  const accounts = createCustomerAccounts(storage);
  const customer = await accounts.saveCustomer(customerInput());
  const filename = path.join(directory, 'state.protected.json');
  const before = await readFile(filename, 'utf8');
  const authorizeNow = () => {
    if (revoked) throw Object.assign(new Error('The employee’s permission changed.'), {code: 'STAFF_PERMISSION_DENIED'});
  };
  pause = true;
  const pending = assert.rejects(accounts.archiveCustomer(customer.id, {
    requestId: randomUUID(), expectedRevision: customer.revision, staff: 'QA', reason: 'Synthetic consent withdrawal',
  }, {authorizeNow}), {code: 'STAFF_PERMISSION_DENIED'});
  await encryptStarted.promise;
  revoked = true;
  continueEncrypt.resolve();
  await pending;
  assert.equal(await readFile(filename, 'utf8'), before);
  assert.deepEqual(accounts.snapshot().customers, [customer]);
});
test('protected envelope cannot exceed portable16MiB capacity and previous disk data is retained',async t=>{
  const directory=await mkdtemp(path.join(tmpdir(),'ShipSimple-accounts-capacity-'));t.after(()=>{assert.equal(path.dirname(path.resolve(directory)),path.resolve(tmpdir()));assert.ok(path.basename(directory).startsWith('ShipSimple-accounts-'));return rm(directory,{recursive:true,force:true});});const secure=cipher();let inflate=false;const storage=await createCustomerAccountsStore({directory,cipher:{...secure,async encrypt(value){return inflate?'X'.repeat(MAX_CUSTOMER_ACCOUNTS_PROTECTED_BYTES):secure.encrypt(value);}},restrictPermissions:false}),accounts=createCustomerAccounts(storage);await accounts.saveCustomer(customerInput());const file=path.join(directory,'state.protected.json'),before=await readFile(file,'utf8');inflate=true;await assert.rejects(accounts.saveCustomer(customerInput({name:'Too large after encryption'})),error=>error.code==='ACCOUNT_STORAGE_FULL');assert.equal(await readFile(file,'utf8'),before);assert.equal(storage.snapshot().customers.length,1);
});
test('restore rejects forged paid balances, altered frozen tax and unknown sensitive snapshot fields',async()=>{
  const f=await fixture(),invoice=await f.invoice(),charge=await f.payment(invoice.id,100);await f.pay(charge);await f.accounts.invoiceDetail(invoice.id);const valid=f.accounts.snapshot();assert.doesNotThrow(()=>validateCustomerAccountsSnapshot(valid));for(const change of [state=>state.rawCardNumbers=[],state=>state.invoices[0].taxCents++,state=>state.charges[0].proof.totalCents++,state=>state.charges[0].status='refunded']){const bad=structuredClone(valid);change(bad);assert.throws(()=>validateCustomerAccountsSnapshot(bad),error=>error.code==='ACCOUNT_STORAGE_UNAVAILABLE');}
});
test('portable backup crosslinks reject forged paid receipts but accept durable lost callbacks',async()=>{
  const f=await fixture(),invoice=await f.invoice(),charge=await f.payment(invoice.id,100),pending=f.accounts.snapshot(),sale=await f.pay(charge);assert.doesNotThrow(()=>validateCustomerAccountsRegisterLinks(pending,f.register.read()));await f.accounts.invoiceDetail(invoice.id);const paid=f.accounts.snapshot();assert.doesNotThrow(()=>validateCustomerAccountsRegisterLinks(paid,f.register.read()));for(const change of [state=>delete state.sales[sale.id],state=>state.sales[sale.id].lines[0].sourceTax.taxCents++,state=>state.sales[sale.id].receiptNumber='FAKE',state=>state.sales[sale.id].createdAt++]){const bad=structuredClone(f.register.read());change(bad);assert.throws(()=>validateCustomerAccountsRegisterLinks(paid,bad),error=>error.code==='ACCOUNT_REGISTER_LINK_INVALID');}const missingCharge=structuredClone(pending);missingCharge.charges=[];missingCharge.actions=missingCharge.actions.filter(row=>row.scope!=='payment');assert.throws(()=>validateCustomerAccountsRegisterLinks(missingCharge,f.register.read()),error=>error.code==='ACCOUNT_REGISTER_LINK_INVALID');
});
test('backup crosslinks allow newer real refunds and require every recorded refund to exist',async()=>{
  const f=await fixture(),invoice=await f.invoice(),charge=await f.payment(invoice.id,100),sale=await f.pay(charge);await f.accounts.invoiceDetail(invoice.id);const beforeRefund=f.accounts.snapshot();await f.register.refund(sale.id,{requestId:randomUUID(),lines:[{lineId:sale.lines[0].id,quantity:1}],reason:'QA refund after account snapshot'});assert.doesNotThrow(()=>validateCustomerAccountsRegisterLinks(beforeRefund,f.register.read()));await f.accounts.invoiceDetail(invoice.id);const after=f.accounts.snapshot();assert.doesNotThrow(()=>validateCustomerAccountsRegisterLinks(after,f.register.read()));const missing=structuredClone(f.register.read());missing.refunds={};assert.throws(()=>validateCustomerAccountsRegisterLinks(after,missing),error=>error.code==='ACCOUNT_REGISTER_LINK_INVALID');
});
test('customer API checks mutation and manager permission and refuses writes during restore review',async()=>{
  const raw=await createCustomerAccountsStore({memory:true}),base=createMemoryStore(),calls=[],security={assertMutation(req){calls.push('csrf');if(req.badCSRF)throw Object.assign(new Error('CSRF'),{status:403});},rateLimit(){},requireManager(session){if(!session.managerUnlocked)throw Object.assign(new Error('Manager'),{status:403});}},api=createCustomerAccountsApi({store:base,security,customerAccountsStore:raw}),res={writeHead(){},end(){}},locked={managerUnlocked:false};await assert.rejects(api.handle({method:'POST'},res,new URL('http://127.0.0.1:4173/api/customer-accounts/prices'),locked,{}),error=>error.status===403);await assert.rejects(api.handle({method:'POST',badCSRF:true},res,new URL('http://127.0.0.1:4173/api/customer-accounts/customers'),locked,customerInput()),error=>error.status===403);await base.update(state=>{state.restoreReviewRequired=true;});await assert.rejects(api.handle({method:'POST'},res,new URL('http://127.0.0.1:4173/api/customer-accounts/customers'),locked,customerInput()),error=>error.code==='RESTORE_REVIEW_REQUIRED');assert.equal(raw.snapshot().customers.length,0);assert.ok(calls.length>=3);assert.equal(await api.handle({method:'GET'},res,new URL('http://127.0.0.1:4173/api/elsewhere'),locked),false);
});
test('restore review permits only authoritative reconciliation of an already committed register payment',async()=>{
  const f=await fixture(),invoice=await f.invoice(),charge=await f.payment(invoice.id,100),sale=await f.pay(charge),base=createMemoryStore({restoreReviewRequired:true}),security={assertMutation(){},rateLimit(){},requireManager(){throw Error('Not needed');}},api=createCustomerAccountsApi({store:base,security,customerAccountsStore:f.storage,validatePaidSource:payload=>f.register.verifyPaidSource(payload)}),response={writeHead(status){this.status=status;},end(text){this.body=JSON.parse(text);}};await api.handle({method:'POST'},response,new URL('http://127.0.0.1:4173/api/customer-accounts/charges/'+charge.id+'/confirm-payment'),{}, {staff:'QA',saleId:sale.id,paid:false});assert.equal(response.status,200);assert.equal(response.body.charge.status,'paid');assert.equal(Object.keys(f.register.read().sales).length,1);await assert.rejects(api.handle({method:'POST'},response,new URL('http://127.0.0.1:4173/api/customer-accounts/invoices/'+invoice.id+'/payment'),{},{requestId:randomUUID(),staff:'QA',grossCents:1}),error=>error.code==='RESTORE_REVIEW_REQUIRED');
});

test('customer HTTP routes forward only trusted sessions to stock commits and GET never reserves',async()=>{
  const f=await fixture({trackStock:true}),base=createMemoryStore(),sessions=[],counter={managerUnlocked:false,marker:'trusted counter'},owner={managerUnlocked:true,marker:'trusted owner'};let rejectReserve=true;
  const api=createCustomerAccountsApi({store:base,now:f.now,security:{assertMutation(){},rateLimit(){},requireManager(session){if(!session.managerUnlocked)throw Object.assign(Error('Manager access required'),{status:403});}},customerAccountsStore:f.storage,getTaxRules:()=>({configured:true,revision:1,taxRules}),getCatalog:()=>f.register.catalog(),lookupSourcePayment:payload=>f.register.sourcePayment(payload),validatePaidSource:payload=>f.register.verifyPaidSource(payload),lookupInvoiceStock:payload=>f.register.lookupInvoiceStock(payload),reserveInvoiceStock:async(payload,session)=>{sessions.push(session);if(rejectReserve)throw Error('Synthetic authorization expired');return f.register.reserveInvoiceStock(payload);},releaseInvoiceStock:async(payload,session)=>{sessions.push(session);return f.register.releaseInvoiceStock(payload);}}),service=await api.getStore(),payload={requestId:randomUUID(),staff:'QA',customerId:f.customer.id,items:[{catalogItemId:itemId,quantity:2}]},preview=await service.previewInvoice(payload),response={writeHead(status){this.status=status;},end(text){this.body=JSON.parse(text);}},url=path=>new URL('http://127.0.0.1:4173/api/customer-accounts'+path);
  await assert.rejects(api.handle({method:'POST'},response,url('/invoices'),counter,{...payload,expectedOptionsFingerprint:preview.optionsFingerprint}),/authorization expired/);assert.equal(sessions[0],counter);const staged=f.storage.snapshot().invoices[0];await api.handle({method:'GET'},response,url('/invoices/'+staged.id),counter);assert.equal(response.body.invoice.status,'issuing');assert.equal(sessions.length,1);rejectReserve=false;await api.handle({method:'POST'},response,url('/invoices/'+staged.id+'/resume'),counter,{staff:'QA'});assert.equal(response.body.invoice.status,'issued');assert.equal(sessions[1],counter);await assert.rejects(api.handle({method:'POST'},response,url('/invoices/'+staged.id+'/void'),counter,{requestId:randomUUID(),staff:'QA',reason:'Synthetic cancel'}),error=>error.status===403);await api.handle({method:'POST'},response,url('/invoices/'+staged.id+'/void'),owner,{requestId:randomUUID(),staff:'Owner',reason:'Synthetic cancel'});assert.equal(response.body.invoice.status,'void');assert.equal(sessions[2],owner);assert.equal(JSON.stringify(f.storage.snapshot()).includes('trusted counter'),false);assert.equal(f.register.catalog().items[0].stockQuantity,100);
});
