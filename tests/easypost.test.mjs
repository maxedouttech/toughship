import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {safeEasyPostConfig,easyPostPublicState,listEasyPostAccounts} from '../lib/easypost.mjs';
import {easyPostApiFixture,createEasyPostFixture,liveKey,testKey,accountIds,packageDetails,recipientContact,boxes} from './easypost-fixture.mjs';

const paid=job=>({paymentConfirmed:true,customerTotalCents:job.customerTotalCents,paymentReference:'TEST-SILVER-123'});

test('receipt or ticket number entered at payment is saved before purchase and searchable without entering it again',async t=>{
  const f=await easyPostApiFixture(t,{buyFailureAfterAccepted:true});await f.configure();const job=await f.prepare();
  const result=await f.request(`/api/shipments/${job.id}/purchase`,{...paid(job),ticketNumber:'SILVER-ONE-ENTRY-123'});
  assert.equal(result.body.status,'purchase_unknown');assert.equal(result.body.ticketNumber,'SILVER-ONE-ENTRY-123');assert.equal(f.buyCount(),1);
  const saved=await f.shipmentStore.get(job.id);assert.equal(saved.ticketNumber,'SILVER-ONE-ENTRY-123');assert.equal(result.body.carrierReference,saved.shipment.carrierOptions.remoteId);
  const history=await f.request('/api/shipments?ticket=ONE-ENTRY-123');assert.equal(history.body.shipments.length,1);assert.equal(history.body.shipments[0].id,job.id);
  await f.request(`/api/shipments/${job.id}/recover`,{confirmed:true});
  const receipt=await f.request(`/api/shipments/${job.id}/receipt`);assert.equal(receipt.body.ticketNumber,'SILVER-ONE-ENTRY-123');assert.equal(f.buyCount(),1);
});

test('invalid ticket number fails before postage or a purchase hold, and omitted ticket retains the prepared reference',async t=>{
  const f=await easyPostApiFixture(t);await f.configure();const job=await f.prepare({payload:{ticketNumber:'PREPARED-TICKET'}});
  for(const ticketNumber of ['x'.repeat(65),'bad\nreference']){const result=await f.request(`/api/shipments/${job.id}/purchase`,{...paid(job),ticketNumber});assert.equal(result.body.code,'INVALID_RECORD_FIELD');assert.equal(f.buyCount(),0);assert.equal(f.store.read().shippingHold,undefined);}
  const result=await f.request(`/api/shipments/${job.id}/purchase`,paid(job));assert.equal(result.body.status,'purchased');assert.equal(result.body.ticketNumber,'PREPARED-TICKET');assert.equal(f.buyCount(),1);
});

test('EasyPost connection remains manual until an explicit own account and resale confirmation are saved',()=>{
  assert.equal(easyPostPublicState({}).configured,false);
  for(const configuration of [{apiKey:liveKey,environment:'production',carrierAccounts:{},resaleConfirmed:true},{apiKey:liveKey,environment:'production',carrierAccounts:accountIds,resaleConfirmed:false}])assert.equal(easyPostPublicState({easypost:configuration}).configured,false);
  const c=safeEasyPostConfig({apiKey:liveKey,environment:'production',carrierAccounts:accountIds,resaleConfirmed:true});assert.equal(easyPostPublicState({easypost:c}).configured,true);assert.equal('apiKey' in easyPostPublicState({easypost:c}),false);
});

test('EasyPost settings reject mode mismatches, malformed keys, inactive carriers and repeated account IDs',()=>{
  const c={apiKey:liveKey,environment:'production',carrierAccounts:accountIds,resaleConfirmed:true};
  for(const patch of [{apiKey:testKey},{apiKey:liveKey+'\n'},{environment:'other'},{carrierAccounts:{dhl:'ca_dhlfixture00001'}},{carrierAccounts:{fedex:accountIds.fedex,ups:accountIds.fedex}},{carrierAccounts:{ups:'https://attacker.example'}},{resaleConfirmed:'true'}])assert.throws(()=>safeEasyPostConfig({...c,...patch}),{code:'INVALID_CREDENTIALS'});
  assert.equal(safeEasyPostConfig({...c,apiKey:''},c).apiKey,liveKey);
});

test('manager account discovery filters wallet/default types and exposes no returned credential fields',async()=>{
  const f=createEasyPostFixture(),response=await listEasyPostAccounts({apiKey:liveKey,environment:'production'},f);
  assert.deepEqual(response.accounts.map(a=>a.id),Object.values(accountIds));for(const value of ['VERY_PRIVATE','NEVER EXPOSE','SECRET',liveKey])assert.equal(JSON.stringify(response).includes(value),false);
});

test('provider configuration requires manager and CSRF, excludes secrets from every public response, and invalidates old quotes',async t=>{
  const f=await easyPostApiFixture(t);assert.equal((await f.configure()).status,200);
  for(const response of [await f.request('/api/session'),await f.request('/api/providers/easypost/accounts')])for(const value of [liveKey,'VERY_PRIVATE','NEVER EXPOSE THIS'])assert.equal(JSON.stringify(response.body).includes(value),false);
  const q=(await f.quote()).body.quotes[0];
  const bad=await f.request('/api/providers/easypost',f.configuration,{headers:{'x-csrf-token':''}});assert.equal(bad.status,403);
  assert.equal((await f.request('/api/providers/easypost',{...f.configuration,apiKey:''})).status,200);assert.equal((await f.request('/api/quote',{id:q.id})).body.code,'STALE_QUOTE');
  await f.request('/api/lock',{});assert.equal((await f.configure()).status,401);assert.equal((await f.request('/api/providers/easypost/accounts')).status,401);
});

test('default-account or wrong billing type cannot be saved as an own carrier account',async t=>{
  for(const accountMutation of [a=>{if(a.id===accountIds.ups)a.type='UpsDapAccount';},a=>{if(a.id===accountIds.fedex)a.billing_type='easypost';}]){const f=await easyPostApiFixture(t,{accountMutation});assert.equal((await f.configure()).body.code,'INVALID_CREDENTIALS');assert.equal(f.store.read().easypost,undefined);}
});

test('automatic comparison only uses explicit FedEx/UPS accounts and applies 20 percent once',async t=>{
  const f=await easyPostApiFixture(t);await f.configure();const result=await f.quote();assert.equal(result.body.quotes.length,2);assert.deepEqual(result.body.carriers.map(c=>c.id),['fedex','ups']);
  for(const q of result.body.quotes){assert.equal(q.baseCents,10000);assert.equal(q.totalCents,12000);assert.equal(q.purchaseSupported,true);assert.equal(q.provider,'easypost');assert.equal(q.environment,'production');}
  for(const call of f.calls.filter(c=>['/v2/shipments','/v2/orders'].includes(new URL(c.url).pathname))){const s=call.body.shipment;assert.equal(s.from_address.street1,'1 Test Store Street');assert.equal(s.return_address.street1,'5 Test Return Street');assert.equal(s.to_address.name,recipientContact.name);assert.equal(s.options.label_format,'ZPL');assert.equal(s.options.label_size,'4x6');assert.equal(s.parcel.weight,40);assert.equal(s.carrier_accounts.length,1);}
  assert.equal(JSON.stringify(result.body).includes('remoteId'),false);assert.equal(JSON.stringify(result.body).includes(liveKey),false);assert.equal(f.buyCount(),0);
});

test('unselected accounts, wrong currency, inactive carrier and wrong mode rates never appear',async t=>{
  const f=await easyPostApiFixture(t,{rateMutation:root=>{const valid=root.rates[0];root.rates.push({...valid,id:'rate_defaultfixture1',carrier_account_id:'ca_defaultfixture01'},{...valid,id:'rate_currencyfixture',currency:'EUR'},{...valid,id:'rate_inactivefixture',carrier:'DHL'},{...valid,id:'rate_testfixture000',mode:'test'});}});await f.configure();const response=await f.quote();assert.equal(response.body.quotes.length,2);
});

test('returned whole-object environment mismatch is rejected without presenting a live price',async t=>{
  const f=await easyPostApiFixture(t,{rateMutation:root=>{root.mode='test';}});await f.configure();const result=await f.quote();assert.equal(result.body.quotes.length,0);assert.equal(result.body.carriers[0].code,'INVALID_RESPONSE');assert.equal(f.buyCount(),0);
});

test('two unequal boxes use one real multi-package order per carrier, never first-box multiplication',async t=>{
  const f=await easyPostApiFixture(t);await f.configure();const details={...packageDetails,packages:boxes},result=await f.quote(details);assert.equal(result.body.quotes.length,2);
  for(const q of result.body.quotes){assert.equal(q.packageCount,2);assert.equal(q.baseCents,10000);assert.equal(q.totalCents,12000);}
  const calls=f.calls.filter(c=>new URL(c.url).pathname==='/v2/orders');assert.equal(calls.length,2);for(const call of calls){assert.equal(call.body.order.shipments[0].parcel.weight,40);assert.equal(call.body.order.shipments[1].parcel.weight,80);assert.equal(call.body.order.shipments[1].parcel.length,18);assert.notEqual(call.body.order.shipments[0].reference,call.body.order.shipments[1].reference);}
});

test('missing or duplicate child identity rejects rates rather than guessing which box it describes',async t=>{
  for(const mutate of [root=>{if(root.shipments)root.shipments[1].reference=root.shipments[0].reference;},root=>{if(root.shipments)root.shipments[1].parcel.weight=40;}]){const f=await easyPostApiFixture(t,{rateMutation:mutate});await f.configure();assert.equal((await f.quote({...packageDetails,packages:boxes})).body.quotes.length,0);}
});

test('sandbox quotes remain clearly sandbox and cannot prepare or buy customer postage',async t=>{
  const f=await easyPostApiFixture(t,{environment:'sandbox'});await f.configure();const q=(await f.quote()).body.quotes[0];assert.equal(q.environment,'sandbox');assert.equal(q.totalCents,12000);assert.equal((await f.request('/api/quote',{id:q.id})).body.code,'SANDBOX_QUOTE');assert.equal((await f.request('/api/shipments/prepare',{quoteId:q.id,recipientContact,contentsAllowed:true})).body.code,'SANDBOX_QUOTE');assert.equal(f.buyCount(),0);
});

test('recipient contact changes after rate require new rates before any paid shipment is prepared',async t=>{
  const f=await easyPostApiFixture(t);await f.configure();const q=(await f.quote()).body.quotes[0];const changed=await f.request('/api/shipments/prepare',{quoteId:q.id,recipientContact:{...recipientContact,name:'Different Recipient'},contentsAllowed:true});assert.equal(changed.body.code,'STALE_QUOTE');assert.equal(f.buyCount(),0);
});

test('live single-box label requires exact paid total, persists original ZPL and purchases only once',async t=>{
  const f=await easyPostApiFixture(t);await f.configure();const job=await f.prepare();assert.equal(f.buyCount(),0);assert.equal((await f.request(`/api/shipments/${job.id}/purchase`,{paymentConfirmed:false,customerTotalCents:12000})).body.code,'PAYMENT_REQUIRED');
  const purchased=await f.request(`/api/shipments/${job.id}/purchase`,paid(job));assert.equal(purchased.body.status,'purchased',JSON.stringify(purchased.body));assert.equal(purchased.body.printStatus,'queued');assert.equal(f.buyCount(),1);assert.equal(f.prints(),1);assert.equal(f.store.read().shippingHold,undefined);
  await f.request(`/api/shipments/${job.id}/purchase`,paid(job));assert.equal(f.buyCount(),1);assert.equal(f.prints(),1);const saved=await f.shipmentStore.get(job.id);assert.equal(saved.labels.length,1);assert.ok(Buffer.from(saved.labels[0].dataBase64,'base64').toString().includes('ISOLATED TEST'));assert.equal(JSON.stringify(purchased.body).includes(liveKey),false);
});

test('live multi-box order buys once and maps every original label to its correct unequal box',async t=>{
  const f=await easyPostApiFixture(t);await f.configure();const job=await f.prepare({details:{...packageDetails,packages:boxes}});const response=await f.request(`/api/shipments/${job.id}/purchase`,paid(job));assert.equal(response.body.status,'purchased',JSON.stringify(response.body));assert.equal(response.body.labelCount,2);assert.deepEqual(response.body.trackingNumbers,['TEST-UPS-BOX-1','TEST-UPS-BOX-2']);assert.equal(f.buyCount(),1);assert.equal(f.prints(),2);const buy=f.calls.find(call=>new URL(call.url).pathname.endsWith('/buy'));assert.deepEqual(buy.body,{carrier:'UPS',service:'Ground'});
  await f.request(`/api/shipments/${job.id}/purchase`,paid(job));assert.equal(f.buyCount(),1);assert.equal(f.prints(),2);
});

test('ambiguous purchase response holds durable job, blocks repeat purchase and changing provider credentials',async t=>{
  const f=await easyPostApiFixture(t,{buyFailure:true});await f.configure();const job=await f.prepare();const response=await f.request(`/api/shipments/${job.id}/purchase`,paid(job));assert.equal(response.body.status,'purchase_unknown');assert.equal(f.store.read().shippingHold.id,job.id);assert.equal(f.prints(),0);assert.equal((await f.request(`/api/shipments/${job.id}/purchase`,paid(job))).body.code,'PURCHASE_CHECK_REQUIRED');assert.equal((await f.configure()).status,200,'Re-entering the exact original connection remains available for recovery');assert.equal((await f.request('/api/providers/easypost',{}, {method:'DELETE'})).body.code,'CARRIER_SOURCE_IN_USE');assert.equal(f.buyCount(),1);
});

test('lost label download and unsafe label hosts keep purchase uncertain without leaking authentication',async t=>{
  for(const options of [{labelFailure:true},{purchaseMutation:root=>{root.postage_label.label_zpl_url='https://attacker.example/label.zpl';}}]){const f=await easyPostApiFixture(t,options);await f.configure();const job=await f.prepare();const response=await f.request(`/api/shipments/${job.id}/purchase`,paid(job));assert.equal(response.body.status,'purchase_unknown');assert.equal(f.store.read().shippingHold.id,job.id);assert.equal(f.prints(),0);assert.equal(f.calls.some(c=>c.url.includes('attacker.example')),false);assert.equal(f.buyCount(),1);}
});

test('non-UPS 300 DPI and unconfirmed physical printer cannot buy EasyPost labels',async t=>{
  for(const mutate of [d=>{d.shipping.dpi=300;},d=>{delete d.shipping.verifiedAt;}]){const f=await easyPostApiFixture(t);await f.configure();const q=(await f.quote()).body.quotes.find(q=>q.carrier==='fedex');await f.store.update(mutate);const response=await f.request('/api/shipments/prepare',{quoteId:q.id,recipientContact,contentsAllowed:true});assert.ok(['UNSUPPORTED_DPI','SHIPPING_SETUP_REQUIRED'].includes(response.body.code));assert.equal(f.buyCount(),0);}
});

test('international, declared value and missing recipient identity stop automatic pricing explicitly',async t=>{
  const f=await easyPostApiFixture(t);await f.configure();for(const patch of [{country:'CA',destination:'M5V 2T6',destinationCity:'Toronto',destinationState:'ON',contents:'Test goods',customsValue:'10.00',manufactureCountry:'US',customsConfirmed:true},{declaredValue:'100.00'}]){const result=await f.quote({...packageDetails,...patch});assert.equal(result.body.quotes.length,0);assert.ok(['EASYPOST_INTERNATIONAL_REQUIRES_WEBSITE','UNSUPPORTED_OPTION'].includes(result.body.carriers[0].code));}
  const incomplete=await f.request('/api/rates',{...packageDetails,recipientContact:{name:'',phone:''}});assert.equal(incomplete.status,400);assert.equal(f.buyCount(),0);
});

test('changing protected EasyPost key after prepare blocks purchase without an outgoing buy',async t=>{
  const f=await easyPostApiFixture(t);await f.configure();const job=await f.prepare();await f.store.update(d=>{d.easypost.apiKey='EZAK_SYNTHETIC_OTHER_LIVE_KEY_ONLY';});assert.equal((await f.request(`/api/shipments/${job.id}/purchase`,paid(job))).body.code,'STALE_SHIPMENT');assert.equal(f.buyCount(),0);
});

test('manager recovery retrieves original accepted labels after a lost response without purchasing or printing again',async t=>{
  const f=await easyPostApiFixture(t,{buyFailureAfterAccepted:true});await f.configure();const job=await f.prepare({details:{...packageDetails,packages:boxes}});assert.equal((await f.request(`/api/shipments/${job.id}/purchase`,paid(job))).body.status,'purchase_unknown');assert.equal(f.buyCount(),1);assert.equal(f.prints(),0);
  const before=f.calls.length;const recovered=await f.request(`/api/shipments/${job.id}/recover`,{confirmed:true});assert.equal(recovered.body.status,'purchased',JSON.stringify(recovered.body));assert.equal(recovered.body.printStatus,'not_printed');assert.equal(recovered.body.labelCount,2);assert.equal(f.store.read().shippingHold,undefined);assert.equal(f.buyCount(),1);assert.equal(f.prints(),0);assert.ok(f.calls.slice(before).every(c=>c.method==='GET'));assert.equal((await f.shipmentStore.get(job.id)).labels.length,2);
});

test('recovery requires manager and retains the hold when no complete original purchase exists',async t=>{
  const f=await easyPostApiFixture(t,{buyFailure:true});await f.configure();const job=await f.prepare();await f.request(`/api/shipments/${job.id}/purchase`,paid(job));const recovery=await f.request(`/api/shipments/${job.id}/recover`,{confirmed:true});assert.equal(recovery.body.code,'RECOVERY_NOT_READY');assert.equal(f.store.read().shippingHold.id,job.id);assert.equal(f.buyCount(),1);await f.request('/api/lock',{});assert.equal((await f.request(`/api/shipments/${job.id}/recover`,{confirmed:true})).status,401);assert.equal(f.buyCount(),1);
});

test('fractional measurements round up for pricing and still buy the same immutable measured parcel',async t=>{
  const f=await easyPostApiFixture(t);await f.configure();const details={...packageDetails,length:'12.01',width:'9.02',height:'6.03',weightLb:'0',weightOz:'1.01'},job=await f.prepare({details});const creation=f.calls.find(c=>new URL(c.url).pathname==='/v2/shipments');assert.deepEqual(creation.body.shipment.parcel,{length:12.1,width:9.1,height:6.1,weight:1.1});assert.equal((await f.request(`/api/shipments/${job.id}/purchase`,paid(job))).body.status,'purchased');
});

test('refund of a multi-box order checks every pre-transit tracker, targets only its first saved child and leaves approval pending',async t=>{
  const f=await easyPostApiFixture(t,{purchaseMutation(root,carrier){for(const child of root.shipments||[root])child.tracker={id:'trk_'+child.id.slice(4),mode:'production',carrier:carrier==='ups'?'UPS':'FedEx',shipment_id:child.id,tracking_code:child.tracking_code,status:'pre_transit',updated_at:'2099-01-02T16:00:00Z',tracking_details:[]};}});await f.configure();const job=await f.prepare({details:{...packageDetails,packages:boxes}});await f.request(`/api/shipments/${job.id}/purchase`,paid(job));const saved=await f.shipmentStore.get(job.id),response=await f.request(`/api/shipments/${job.id}/void`,{requestId:randomUUID(),confirmed:true,unusedConfirmed:true,labelsRemovedConfirmed:true,carrierAccountChecked:true,reason:'Synthetic customer cancelled before carrier pickup'});assert.equal(response.body.status,'void_requested',JSON.stringify(response));const refunds=f.calls.filter(c=>c.url.endsWith('/refund'));assert.equal(refunds.length,1);assert.ok(refunds[0].url.includes(saved.shipment.carrierOptions.children[0].id));assert.ok(response.body.message.includes('pending'));assert.deepEqual((await f.shipmentStore.get(job.id)).labels,saved.labels);
});
