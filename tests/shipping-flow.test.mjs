import {fixturePaymentLedger} from './register-test-ledger.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createAppServer} from '../server.mjs';
import {createApi} from '../lib/api.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createSecurity} from '../lib/security.mjs';
import {CarrierError} from '../lib/carriers/common.mjs';
import {PrintError} from '../lib/printer.mjs';
import {prepareShipment} from '../lib/shipping.mjs';

const origin={streetLines:['123 Example St'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',timeZone:'America/Los_Angeles',contact:{name:'Example Sender',phone:'2095550100',email:'sender@example.test'}};
const packageDetails={country:'US',destination:'10001',destinationCity:'New York',destinationState:'NY',destinationStreet:'20 Example St',weightLb:'2',weightOz:'0',length:'12',width:'9',height:'6',shipDate:'2099-01-01',addressType:'residential',packaging:'own',declaredValue:'',signature:'none',contents:''};
const recipientContact={name:'Example Recipient',phone:'2125550100',email:'recipient@example.test'};
const label=Buffer.from('^XA^FO20,20^FDTEST ONLY - NOT POSTAGE^FS^PQ1^XZ').toString('base64');
const readyPrinter={name:'Fixture ZD421',driverName:'ZDesigner ZD421-203dpi ZPL',portName:'USB001',dpi:203,isZebra:true,model:'ZD421'};
const shipping={printerName:readyPrinter.name,dpi:203,widthInches:4,heightInches:6,enabledCarriers:['ups','fedex','usps','dhl'],verifiedAt:'2026-01-01',dhl4x6Validated:true};
async function fixture(t,options={}){
  const store=options.store||createMemoryStore({settings:{origin,markupPercent:'20',flatFee:'0.00',configured:true,pickupMethod:'dropoff'},carriers:{ups:{environment:'production',clientId:'FAKE_ID',clientSecret:'FAKE_SECRET',accountNumber:'FAKE_ACCOUNT'}},shipping});
  const shipmentStore=options.shipmentStore||createMemoryShipmentStore();const security=createSecurity({store});let purchases=0,prints=0;
  const printer={listPrinters:async()=>[readyPrinter],createTestLabel:()=>label,printZpl:async request=>{prints++;assert.equal(request.dataBase64,label);if(options.printError)throw options.printError;return {status:'queued',windowsJobId:31};}};
  const adapter={createShipment:async(s,c)=>{purchases++;assert.equal(c.clientSecret,'FAKE_SECRET');if(options.purchase) return options.purchase(s,c);return {carrier:'ups',trackingNumber:'1Z-TEST-NOT-POSTAGE',shipmentId:'SHIP_TEST',labels:[{format:'ZPL',dataBase64:label,widthInches:4,heightInches:6,dpi:203}],documents:[],carrierChargeCents:1005,currency:'USD',warnings:[]};},voidShipment:async()=>({status:'void_requested',warnings:['Refund is pending approval.']})};
  const api=createApi({paymentLedger:fixturePaymentLedger,store,security,shipmentStore,printer,shippingAdapters:{ups:adapter},fetchImpl:async()=>{throw Error('NO REAL CARRIER NETWORK IN TESTS');},adapters:{ups:async()=>({rates:[{carrier:'ups',serviceCode:'03',serviceName:'Fixture Ground',baseCents:1000,currency:'USD',carrierOptions:{privateIngredient:'test'}}]})}});
  const server=await createAppServer({store,security,apiHandler:api});server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));const base=`http://127.0.0.1:${server.address().port}`;let cookie='',csrf='';
  const request=async(path,payload)=>{const method=payload===undefined?'GET':'POST';const r=await fetch(base+path,{method,headers:{cookie,...(payload===undefined?{}:{origin:base,'Content-Type':'application/json','X-CSRF-Token':csrf})},body:payload===undefined?undefined:JSON.stringify(payload)});if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];const body=await r.json();if(body.csrfToken)csrf=body.csrfToken;return {status:r.status,body};};
  await request('/api/session');const quote=async(details=packageDetails)=>{const r=await request('/api/rates',details);assert.equal(r.status,200);assert.equal(JSON.stringify(r.body).includes('privateIngredient'),false);return r.body.quotes[0];};
  const prepare=async()=>{const q=await quote();const r=await request('/api/shipments/prepare',{quoteId:q.id,recipientContact,contentsAllowed:true});assert.equal(r.status,200,JSON.stringify(r.body));return r.body;};
  return {store,shipmentStore,request,quote,prepare,purchases:()=>purchases,prints:()=>prints,security};
}
const pay=job=>({paymentConfirmed:true,customerTotalCents:job.customerTotalCents,paymentReference:'SILVER-TEST-123'});
test('payment attestation and exact protected total required; repeated purchase returns saved label without another charge or print',async t=>{
  const f=await fixture(t),job=await f.prepare();
  for(const p of [{},{paymentConfirmed:true,customerTotalCents:1},{paymentConfirmed:false,customerTotalCents:1200}])assert.equal((await f.request(`/api/shipments/${job.id}/purchase`,p)).status,400);
  assert.equal(f.purchases(),0);const bought=await f.request(`/api/shipments/${job.id}/purchase`,pay(job));assert.equal(bought.body.status,'purchased');assert.equal(bought.body.printStatus,'queued');assert.equal(bought.body.carrierChargeCents,1005);assert.equal(bought.body.customerTotalCents,1200);assert.equal(f.purchases(),1);assert.equal(f.prints(),1);
  const again=await f.request(`/api/shipments/${job.id}/purchase`,pay(job));assert.equal(again.body.trackingNumber,bought.body.trackingNumber);assert.equal(f.purchases(),1);assert.equal(f.prints(),1);assert.equal(f.store.read().shippingHold,undefined);
  const saved=await f.shipmentStore.get(job.id);assert.equal(saved.shipment.carrierOptions.privateIngredient,'test');assert.equal(saved.configFingerprint.includes('FAKE_SECRET'),false);
});
test('uncertain carrier purchase stays on a durable hold across service restart; no retry and no printer job',async t=>{
  const error=new CarrierError('PURCHASE_UNKNOWN','Check account');error.recovery={trackingNumber:'RECOVERED_TEST',shipmentId:'RECOVERED_SHIP'};const f=await fixture(t,{purchase:async()=>{throw error;}}),job=await f.prepare();
  const r=await f.request(`/api/shipments/${job.id}/purchase`,pay(job));assert.equal(r.body.status,'purchase_unknown');assert.equal(r.body.trackingNumber,'RECOVERED_TEST');assert.equal(f.prints(),0);assert.equal(f.store.read().shippingHold.id,job.id);
  assert.equal((await f.request(`/api/shipments/${job.id}/purchase`,pay(job))).status,409);assert.equal(f.purchases(),1);
  const restarted=await fixture(t,{store:f.store,shipmentStore:f.shipmentStore}),q=await restarted.quote();assert.equal((await restarted.request('/api/shipments/prepare',{quoteId:q.id,recipientContact})).body.code,'PURCHASE_ON_HOLD');
});
test('ambiguous printer result preserves the purchase and requires an explicit queue check for reprint',async t=>{
  const f=await fixture(t,{printError:new PrintError('PRINT_UNCONFIRMED','Check queue',{needsManualCheck:true})}),job=await f.prepare();const r=await f.request(`/api/shipments/${job.id}/purchase`,pay(job));assert.equal(r.body.status,'purchased');assert.equal(r.body.printStatus,'print_unknown');assert.equal(f.purchases(),1);
  assert.equal((await f.request(`/api/shipments/${job.id}/print`,{})).body.code,'CHECK_PRINTER_FIRST');assert.equal(f.prints(),1);
  await f.request(`/api/shipments/${job.id}/print`,{confirmed:true,printerChecked:true});assert.equal(f.prints(),2);assert.equal(f.purchases(),1);
});
test('double-click concurrent purchases cannot charge a carrier twice',async t=>{
  let release;const gate=new Promise(resolve=>release=resolve);const f=await fixture(t,{purchase:async()=>{await gate;throw new CarrierError('PURCHASE_UNKNOWN','Check account');}}),job=await f.prepare();const first=f.request(`/api/shipments/${job.id}/purchase`,pay(job));while(f.purchases()===0)await new Promise(resolve=>setTimeout(resolve,5));const second=await f.request(`/api/shipments/${job.id}/purchase`,pay(job));assert.equal(second.body.code,'SHIPMENT_BUSY');release();await first;assert.equal(f.purchases(),1);
});
test('changed credentials or disabled carrier after prepare cannot purchase a saved quote',async t=>{
  const f=await fixture(t),job=await f.prepare();await f.store.update(d=>{d.carriers.ups.clientSecret='ROTATED_SECRET';});const r=await f.request(`/api/shipments/${job.id}/purchase`,pay(job));assert.equal(r.body.code,'STALE_SHIPMENT');assert.equal(f.purchases(),0);
});
test('shipment history never returns saved address, credentials or label bytes; void and recovery require manager',async t=>{
  const f=await fixture(t),job=await f.prepare();await f.request(`/api/shipments/${job.id}/purchase`,pay(job));const history=await f.request('/api/shipments'),json=JSON.stringify(history.body);for(const secret of ['Example St','FAKE_SECRET',label,'recipient@example.test'])assert.equal(json.includes(secret),false);
  assert.equal((await f.request(`/api/shipments/${job.id}/void`,{confirmed:true})).status,401);assert.equal((await f.request(`/api/shipments/${job.id}/resolve`,{confirmed:true,outcome:'not_created',note:'Checked carrier account'})).status,401);
});

test('international documents keep their true zero value and never become invented goods',()=>{
  const shipment={origin,destination:{streetLines:['20 Example St'],city:'Toronto',state:'ON',postalCode:'M5V 2T6',countryCode:'CA'},weight:{pounds:1},contents:{kind:'documents',description:'Legal documents',valueCents:0}};
  for(const carrier of ['fedex','ups','dhl']){const s=prepareShipment({shipment,quote:{carrier,serviceCode:'TEST'}},{recipientContact,contentsAllowed:true,customs:{confirmed:true}},shipping,'72771d5c-37bc-46ee-a387-f47a726b3524');assert.equal(s.contents.valueCents,0);assert.deepEqual(s.customs.items,[]);}
  assert.throws(()=>prepareShipment({shipment,quote:{carrier:'usps',serviceCode:'TEST'}},{recipientContact,contentsAllowed:true,customs:{confirmed:true}},shipping,'72771d5c-37bc-46ee-a387-f47a726b3524'),{code:'UNSUPPORTED_SHIPMENT'});
});
test('customs totals and restricted-content attestation fail before any prepared financial action',()=>{
  const shipment={origin,destination:{streetLines:['20 Example St'],city:'Toronto',state:'ON',postalCode:'M5V 2T6',countryCode:'CA'},weight:{pounds:1},contents:{kind:'goods',description:'Cotton shirt',valueCents:1000}};
  const record={shipment,quote:{carrier:'fedex',serviceCode:'TEST'}};
  assert.throws(()=>prepareShipment(record,{recipientContact},shipping,'72771d5c-37bc-46ee-a387-f47a726b3524'),{code:'CONTENTS_CHECK_REQUIRED'});
  const customs={confirmed:true,reason:'SALE',exportComplianceStatement:'ACTUAL_TEST_STATEMENT',items:[{description:'Cotton shirt',hsCode:'610910',countryOfManufacture:'US',quantity:1,unitValue:'9.99',unitWeightPounds:0.5}]};
  assert.throws(()=>prepareShipment(record,{recipientContact,contentsAllowed:true,customs},shipping,'72771d5c-37bc-46ee-a387-f47a726b3524'),{code:'CUSTOMS_MISMATCH'});
  customs.items[0].unitValue='10.00';const prepared=prepareShipment(record,{recipientContact,contentsAllowed:true,customs},shipping,'72771d5c-37bc-46ee-a387-f47a726b3524');assert.equal(prepared.customs.items[0].unitValueCents,1000);assert.equal(prepared.customs.exportComplianceStatement,'ACTUAL_TEST_STATEMENT');
});

test('reopening identical international preparation preserves its generated invoice and carrier reference',async t=>{
  const f=await fixture(t),q=await f.quote({...packageDetails,country:'CA',destination:'M5V 2T6',destinationCity:'Toronto',destinationState:'ON',contents:'Cotton shirt',customsValue:'10.00',manufactureCountry:'US',customsConfirmed:true});
  const payload={quoteId:q.id,recipientContact,contentsAllowed:true,customs:{confirmed:true,reason:'SALE',items:[{description:'Cotton shirt',hsCode:'610910',countryOfManufacture:'US',quantity:1,unitValue:'10.00',unitWeightPounds:0.5}]}};
  const first=await f.request('/api/shipments/prepare',payload),again=await f.request('/api/shipments/prepare',payload);assert.equal(first.status,200);assert.equal(again.status,200);assert.equal(first.body.id,again.body.id);assert.equal(first.body.carrierReference,again.body.carrierReference);assert.equal(first.body.carrierReference.length,30);assert.equal(f.purchases(),0);
});
