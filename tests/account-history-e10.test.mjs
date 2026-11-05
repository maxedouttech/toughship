// SOURCE DEFINITIONS ONLY until the parent reviews this exact constructor list.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {accountHistoryFixture,accountHistoryMainFixture,at,req,hash,gate} from './account-history-e10-fixture.mjs';
import {accountHistoryRange,readAccountCustomerHistory} from '../lib/account-customer-history-reader.mjs';
import {captureAccountHistorySource} from '../lib/account-history-capture.mjs';
import {createCustomerAccountsStore} from '../lib/customer-accounts-store.mjs';
import {validateCustomerAccountsSnapshot,validateCustomerAccountsRegisterLinks,validateCustomerAccountsRegisterLinksReader,customerInvoiceFingerprint} from '../lib/customer-accounts.mjs';
import {createLegacyFinancialReader} from '../lib/financial-reader.mjs';
import {validateRegisterState} from '../lib/register.mjs';

const code=value=>error=>error.code===value;
const replace=(value,pairs)=>Array.isArray(value)?value.map(row=>replace(row,pairs)):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([k,v])=>[pairs.get(k)||k,replace(v,pairs)])):typeof value==='string'&&pairs.has(value)?pairs.get(value):value;

test('account history keeps same-phone people and mixed receipt lines separate',async()=>{
 const f=await accountHistoryFixture(),before=hash({a:f.storage.read(),r:f.register.read()}),result=await f.read();
 assert.equal(result.customer.id,f.customers[0].id);assert.equal(result.coverage.kind,'explicit_account_links');assert.equal(result.rows.filter(r=>r.kind==='payment').length,1);
 assert.equal(result.rows.find(r=>r.kind==='payment').amountCents,f.charges[0].sourceTax.totalCents);assert.ok(!JSON.stringify(result).includes(f.customers[1].name));assert.ok(!JSON.stringify(result).includes('unrelated retail service'));
 assert.equal(hash({a:f.storage.read(),r:f.register.read()}),before);f.validate();
});
test('accepted but unconfirmed payment is recorded without confirming or creating another charge',async()=>{
 const f=await accountHistoryFixture(),result=await f.read();assert.equal(result.rows.find(r=>r.kind==='payment').status,'confirmation_pending');assert.equal(f.storage.read().charges[0].status,'pending');assert.equal(Object.keys(f.register.read().sales).length,1);
});
const selectedJoinCases=[
 {name:'different source revision',invoiceStock:false,change:({charge})=>{charge.revision++;}},
 {name:'missing invoice ID',invoiceStock:false,change:({line})=>{delete line.sourceInvoiceId;}},
 {name:'different invoice ID',invoiceStock:false,change:({line,f})=>{line.sourceInvoiceId=f.invoices[1].id;}},
 {name:'missing required invoice fingerprint',invoiceStock:true,change:({line})=>{delete line.sourceInvoiceFingerprint;}},
 {name:'different invoice fingerprint',invoiceStock:true,change:({billing,charge,line})=>{const invoice=billing.invoices.find(row=>row.id===charge.invoiceId);invoice.note='SYNTHETIC separate account snapshot';invoice.invoiceFingerprint=customerInvoiceFingerprint(invoice);invoice.inventoryProof.invoiceFingerprint=invoice.invoiceFingerprint;assert.notEqual(invoice.invoiceFingerprint,line.sourceInvoiceFingerprint);}},
 {name:'unexpected invoice fingerprint',invoiceStock:true,change:({billing,charge})=>{const invoice=billing.invoices.find(row=>row.id===charge.invoiceId);for(const field of ['invoiceFingerprint','catalogRevision','preparedDate','reserveRequestId','reserveStaff','inventoryProof','issuedAt'])delete invoice[field];assert.equal(invoice.status,'issued');}}
];
for(const scenario of selectedJoinCases)test('individually valid sources refuse '+scenario.name+' before selected history adoption',async()=>{
 const f=await accountHistoryFixture({invoiceStock:scenario.invoiceStock}),billing=f.storage.read(),graph=f.register.read(),charge=billing.charges.find(row=>row.id===f.charges[0].id),line=graph.sales[f.sale.id].lines.find(row=>row.sourceId===charge.id);
 assert.equal(charge.status,'pending');assert.equal(charge.saleId,null);assert.equal(line.sourceRevision,charge.revision);assert.equal(line.sourceInvoiceId,f.invoices[0].id);
 if(scenario.invoiceStock){assert.match(f.invoices[0].invoiceFingerprint,/^[a-f0-9]{64}$/);assert.equal(line.sourceInvoiceFingerprint,f.invoices[0].invoiceFingerprint);}else assert.equal(line.sourceInvoiceFingerprint,undefined);
 const reader=()=>createLegacyFinancialReader({state:graph,authorizeNow:()=>true,assertCurrent:()=>true});await validateCustomerAccountsRegisterLinksReader({snapshot:billing,registerReader:reader()});const originalFinancialFingerprint=hash(graph);scenario.change({line,charge,f,billing});if(['different invoice fingerprint','unexpected invoice fingerprint'].includes(scenario.name)){assert.equal(hash(graph),originalFinancialFingerprint,'The genuine financial line and reservation remain unchanged together.');assert.equal(graph.invoiceStockReservations[line.sourceInvoiceId].invoiceFingerprint,line.sourceInvoiceFingerprint);assert.equal(graph.invoiceStockReservations[line.sourceInvoiceId].taxSnapshotId,line.sourceTax.taxSnapshotId);}
 // These are complete individually valid families, not malformed partial state.
 assert.doesNotThrow(()=>validateRegisterState(graph));assert.doesNotThrow(()=>validateCustomerAccountsSnapshot(billing));assert.throws(()=>validateCustomerAccountsRegisterLinks(billing,graph),code('ACCOUNT_REGISTER_LINK_INVALID'));await assert.rejects(validateCustomerAccountsRegisterLinksReader({snapshot:billing,registerReader:reader()}),code('ACCOUNT_REGISTER_LINK_INVALID'));
 const store=await createCustomerAccountsStore({memory:true});await store.update(state=>Object.assign(state,billing));const before=hash({billing,graph});await assert.rejects(readAccountCustomerHistory({accountSource:store.captureHistoryReadGuard({authorizeNow:()=>true}),registerReader:reader(),customerId:f.customers[0].id,range:accountHistoryRange({},'America/Los_Angeles',at),authorizeNow:()=>true}),code('ACCOUNT_HISTORY_LINK_REVIEW'));assert.equal(hash({billing,graph}),before);f.validate();
});
test('original mixed receipt is explicit and carries only this customer linked charge evidence',async()=>{
 const f=await accountHistoryFixture(),result=await f.read({originalKind:'receipt',originalId:f.sale.id});assert.equal(result.detail.id,f.sale.id);assert.equal(result.detail.totalCents,f.sale.totalCents);assert.equal(result.detail.lines.length,3);assert.equal(result.detail.linkedCharges.length,1);assert.equal(result.detail.linkedCharges[0].chargeId,f.charges[0].id);
 assert.ok(!JSON.stringify(result).includes('sourceTax'));assert.ok(!JSON.stringify(result).includes('requestFingerprint'));assert.ok(!JSON.stringify(result).includes('email'));assert.ok(!JSON.stringify(result).includes('unitCostCents'));
});
test('foreign invoice and service originals cannot be adopted through a customer history',async()=>{
 const f=await accountHistoryFixture();await assert.rejects(f.read({originalKind:'invoice',originalId:f.invoices[1].id}),code('ACCOUNT_HISTORY_ORIGINAL_FORBIDDEN'));await assert.rejects(f.read({originalKind:'service',originalId:f.charges[1].id}),code('ACCOUNT_HISTORY_ORIGINAL_FORBIDDEN'));
});
test('genuine source refund retains exact original tax pennies and charge line identity',async()=>{
 const f=await accountHistoryFixture(),line=f.sale.lines.find(l=>l.sourceId===f.charges[0].id),refund=await f.register.refund(f.sale.id,req({lines:[{lineId:line.id,quantity:1}],method:'cash',reason:'Synthetic exact source refund'}),f.session);f.validate();const result=await f.read({originalKind:'receipt',originalId:f.sale.id});assert.equal(result.rows.find(r=>r.kind==='refund').amountCents,line.totalCents);assert.equal(result.detail.refunds[0].id,refund.id);assert.equal(result.detail.refunds[0].lines[0].taxCents,line.taxCents);assert.equal(result.detail.linkedCharges[0].lineId,line.id);
});
test('canonical installment payments and one refunded installment retain original tax allocation',async()=>{
 const f=await accountHistoryFixture(),input={customerId:f.customers[0].id,items:[{serviceId:'print-bw',pages:5,copies:1}]},preview=await f.accounts.previewInvoice(input),invoice=await f.accounts.createInvoice(req({...input,staff:'Synthetic owner',expectedOptionsFingerprint:preview.optionsFingerprint})),sales=[];
 for(const grossCents of [100,invoice.totalCents-100]){const charge=await f.accounts.prepareInvoicePayment(invoice.id,req({staff:'Synthetic owner',grossCents}));let cart=await f.register.createCart(req());cart=await f.register.addSource(cart.id,req({expectedRevision:0,sourceType:'customer-accounts',sourceId:charge.id}));const sale=await f.register.pay(cart.id,req({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:cart.totalCents}));await f.accounts.confirmChargePayment(charge.id,{staff:'Synthetic owner',saleId:sale.id});sales.push(sale);}
 const confirmed=f.storage.read().charges.find(charge=>charge.saleId===sales[0].id);assert.equal(confirmed.status,'paid');assert.deepEqual(confirmed.proof.refunds,[]);
 const refund=await f.register.refund(sales[0].id,req({lines:[{lineId:sales[0].lines[0].id,quantity:1}],method:'cash',reason:'Synthetic refunded first installment'}),f.session),afterRefund=f.storage.read().charges.find(charge=>charge.id===confirmed.id);assert.equal(afterRefund.status,'paid');assert.deepEqual(afterRefund.proof,confirmed.proof,'The original acknowledged proof remains a historical prefix.');const result=await f.read(),payments=result.rows.filter(r=>r.kind==='payment'&&sales.some(s=>s.id===r.saleId));assert.equal(payments.reduce((n,r)=>n+r.amountCents,0),invoice.totalCents);assert.equal(result.rows.find(r=>r.refundId===refund.id).amountCents,100);assert.equal(sales[0].taxCents+sales[1].taxCents,invoice.taxCents);assert.deepEqual(f.storage.read().charges.find(charge=>charge.id===confirmed.id).proof,confirmed.proof,'History does not reconcile or rewrite the saved proof.');f.validate();
});
test('archived customer historical evidence stays separate from permission for new work',async()=>{
 const f=await accountHistoryFixture();await f.accounts.archiveCustomer(f.customers[0].id,req({staff:'Synthetic owner',reason:'Synthetic permission stopped'}));const result=await f.read();assert.equal(result.customer.active,false);assert.equal(result.rows.filter(r=>r.kind==='payment').length,1);assert.equal(f.storage.read().customers[0].consent.granted,false);
});
test('tiny pages are stable and source-bound, with no omitted page called complete history',async()=>{
 const f=await accountHistoryFixture(),first=await f.read({}, {limits:{pageRows:2}});assert.equal(first.rows.length,2);assert.equal(first.page.hasMore,true);const next=await f.read({offset:first.page.nextOffset,source:first.source},{limits:{pageRows:2}});assert.equal(next.source,first.source);assert.equal(new Set([...first.rows,...next.rows].map(r=>r.id)).size,first.page.total);await assert.rejects(f.read({source:'0'.repeat(64)}),code('ACCOUNT_HISTORY_CHANGED'));
});
for(const limit of ['selected','inputBytes','pageBytes'])test('downward '+limit+' request bound refuses the whole history',async()=>{const f=await accountHistoryFixture();await assert.rejects(f.read({}, {limits:{[limit]:1}}),code('ACCOUNT_HISTORY_LIMIT'));});
test('range defaults to90days and rejects invalid or greater-than366day requests',()=>{
 const range=accountHistoryRange({},'America/Los_Angeles',at);assert.equal((Date.parse(range.to)-Date.parse(range.from))/86400000+1,90);assert.throws(()=>accountHistoryRange({from:'2025-01-01',to:'2026-01-02'},'America/Los_Angeles',at),code('ACCOUNT_HISTORY_RANGE'));assert.throws(()=>accountHistoryRange({from:'2026-02-30'},'America/Los_Angeles',at),code('ACCOUNT_HISTORY_RANGE'));
});
test('complete valid customer case peers refuse both selection spellings',async()=>{
 const f=await accountHistoryFixture(),lower='abcdefab-cdef-4abc-8def-abcdefabcdef',upper=lower.toUpperCase(),state=replace(f.storage.read(),new Map([[f.customers[0].id,upper],[f.customers[1].id,lower]]));validateCustomerAccountsSnapshot(state);validateCustomerAccountsRegisterLinks(state,f.register.read());const store=await createCustomerAccountsStore({memory:true});await store.update(s=>Object.assign(s,state));
 for(const customerId of [lower,upper])await assert.rejects(readAccountCustomerHistory({accountSource:store.captureHistoryReadGuard({authorizeNow:()=>true}),registerReader:await f.register.financialSnapshot({session:f.session}),customerId,range:accountHistoryRange({},'America/Los_Angeles',at),authorizeNow:()=>true}),code('ACCOUNT_HISTORY_REFERENCE_AMBIGUOUS'));
});
test('complete valid original sale case peers refuse rather than opening the other receipt',async()=>{
 const f=await accountHistoryFixture();let cart=await f.register.createCart(req());cart=await f.register.addService(cart.id,req({expectedRevision:0,name:'SYNTHETIC unrelated second receipt',amountCents:5}));const second=await f.register.pay(cart.id,req({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:cart.totalCents}));const lower='bcdefabc-defa-4bcd-8efa-bcdefabcdefa',upper=lower.toUpperCase(),graph=replace(f.register.read(),new Map([[f.sale.id,upper],[second.id,lower]]));validateRegisterState(graph);validateCustomerAccountsRegisterLinks(f.storage.read(),graph);const reader=createLegacyFinancialReader({state:graph,authorizeNow:()=>true,assertCurrent:()=>true});await assert.rejects(f.read({}, {reader}),code('ACCOUNT_HISTORY_REFERENCE_AMBIGUOUS'));
});
test('financial head changed during scan fails final delivery, preserving original business outcomes',async()=>{
 const f=await accountHistoryFixture(),reader=await f.register.financialSnapshot({session:f.session});let changed=false;const wrapped={...reader,async *scan(...args){for await(const page of reader.scan(...args)){yield page;if(!changed){changed=true;await f.register.createCart(req());}}}};await assert.rejects(f.read({}, {reader:wrapped}),error=>/CHANGED/.test(error.code));assert.equal(Object.keys(f.register.read().sales).length,1);f.validate();
});
test('ended original access during streamed read is not adopted by a later view',async()=>{
 const f=await accountHistoryFixture(),reader=await f.register.financialSnapshot({session:f.session});let allowed=true;const wrapped={...reader,async *scan(...args){for await(const page of reader.scan(...args)){yield page;allowed=false;}}};await assert.rejects(f.read({}, {reader:wrapped,authorizeNow:()=>{if(!allowed)throw Object.assign(Error('Original person ended'),{code:'SYNTHETIC_ENDED'});return true;}}),code('SYNTHETIC_ENDED'));
});
test('memory account capture fences queued update and ABA without changing accepted result',async()=>{
 const f=await accountHistoryFixture(),capture=f.storage.captureHistoryReadGuard({authorizeNow:()=>true}),old=f.storage.read().customers[0].name;await f.storage.update(s=>{s.customers[0].name='SYNTHETIC temporary';return 'accepted';});await f.storage.update(s=>{s.customers[0].name=old;});assert.throws(capture.assertCurrent,code('ACCOUNT_HISTORY_SOURCE_CHANGED'));f.storage.captureHistoryReadGuard({authorizeNow:()=>true}).assertDeliveryCurrent();
});
test('native capture refuses pending encryption then accepts the exact known publication',async()=>{
 const f=await accountHistoryFixture({disk:true}),held=f.holdEncryption(),pending=f.storage.update(s=>{s.customers[0].company='SYNTHETIC accepted new company';return 'accepted';});await held.entered;assert.throws(()=>f.storage.captureHistoryReadGuard({authorizeNow:()=>true}),code('ACCOUNT_HISTORY_SOURCE_CHANGED'));held.release();assert.equal(await pending,'accepted');f.storage.captureHistoryReadGuard({authorizeNow:()=>true}).assertDeliveryCurrent();f.validate();
});
test('native external bytes before capture or after capture never bless stale cached state',async()=>{
 const f=await accountHistoryFixture({disk:true}),file=path.join(f.root,'accounts','state.protected.json'),capture=f.storage.captureHistoryReadGuard({authorizeNow:()=>true}),bytes=await readFile(file);await writeFile(file,Buffer.concat([bytes,Buffer.from(' ')]));assert.throws(capture.assertDeliveryCurrent,code('ACCOUNT_HISTORY_SOURCE_CHANGED'));assert.throws(()=>f.storage.captureHistoryReadGuard({authorizeNow:()=>true}),code('ACCOUNT_HISTORY_SOURCE_CHANGED'));
});
test('native complete original byte budget has exact-boundary positive and downward refusal',async()=>{
 const f=await accountHistoryFixture({disk:true}),filename=path.join(f.root,'accounts','state.protected.json'),bytes=await readFile(filename),state=f.storage.read(),options={filename,getState:()=>state,getRevision:()=>0,getPending:()=>0,getProtectedDigest:()=>createHash('sha256').update(bytes).digest('hex'),authorizeNow:()=>true};captureAccountHistorySource({...options,maxProtectedBytes:bytes.length}).assertDeliveryCurrent();assert.throws(()=>captureAccountHistorySource({...options,maxProtectedBytes:bytes.length-1}),code('ACCOUNT_HISTORY_SOURCE_CHANGED'));
});
test('actual-main History and original receipt are read-only under real employee/session/build admission',async t=>{
 const f=await accountHistoryMainFixture(t),before=hash({a:f.storage.read(),r:f.register.read()}),result=await f.call(f.path);assert.equal(result.status,200,JSON.stringify(result));const detail=await f.call(f.path+'?originalKind=receipt&originalId='+f.sale.id);assert.equal(detail.status,200,JSON.stringify(detail));assert.equal(detail.body.detail.id,f.sale.id);assert.equal(hash({a:f.storage.read(),r:f.register.read()}),before);assert.equal(f.register.read().carts[f.unfinished.id].status,'open');
});
test('actual-main ended employee, write attempt, duplicate filters and bad CSRF cannot mutate history',async t=>{
 const f=await accountHistoryMainFixture(t),before=hash({a:f.storage.read(),r:f.register.read()});assert.equal((await f.call(f.path,{})).status,405);assert.equal((await f.call(f.path+'?from=2026-10-01&from=2026-10-02')).status,400);assert.equal((await f.call(f.path,{}, {'x-csrf-token':'wrong'})).status,403);assert.equal((await f.call('/api/staff/sign-out',{})).status,200);assert.equal((await f.call(f.path)).status,401);assert.equal(hash({a:f.storage.read(),r:f.register.read()}),before);
});
test('actual-main original employee ending during lazy financial read masks the late result',async t=>{
 const f=await accountHistoryMainFixture(t),held=gate(),original=f.register.financialSnapshot.bind(f.register),before=hash({a:f.storage.read(),r:f.register.read()});f.register.financialSnapshot=async options=>{held.start();await held.wait;return original(options);};
 const pending=f.call(f.path);try{await held.entered;assert.equal((await f.call('/api/staff/sign-out',{})).status,200);held.release();const result=await pending;assert.ok([401,409].includes(result.status),JSON.stringify(result));assert.equal(result.body.customer,undefined);assert.equal(hash({a:f.storage.read(),r:f.register.read()}),before);}finally{held.release();await pending.catch(()=>{});}
});
test('actual-main Bookkeeper and Receiving-only do not gain customer PII from an owner unlock',async t=>{
 const f=await accountHistoryMainFixture(t),owner={managerUnlocked:true};await f.staff.configurePermissions(owner,req({expectedRevision:f.staffStore.read().settings.revision,enabled:true,confirmed:true,refundApprovalAboveCents:1000,discountApprovalAboveCents:1000}));
 for(const role of ['bookkeeper','receiving']){const person=await f.staff.savePerson(owner,req({name:'SYNTHETIC '+role,pin:'357913',role,active:true}));assert.equal((await f.call('/api/staff/sign-in',{staffId:person.id,pin:'357913'})).status,200);assert.equal((await f.call('/api/unlock',{pin:'824691'})).status,200);const result=await f.call(f.path);assert.equal(result.status,403,JSON.stringify(result));assert.equal(result.body.customer,undefined);}f.validate();
});
