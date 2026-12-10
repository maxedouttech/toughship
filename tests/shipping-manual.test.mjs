import {fixturePaymentLedger} from './register-test-ledger.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {createAppServer} from '../server.mjs';
import {createApi} from '../lib/api.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createSecurity} from '../lib/security.mjs';
import {prepareShipment} from '../lib/shipping.mjs';
import {buildReport} from '../lib/reports.mjs';

const origin={streetLines:['123 Example St'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',timeZone:'America/Los_Angeles',contact:{name:'Example Sender',phone:'2095550100'}};
const parcel={origin:'99999',country:'US',destination:'10001',destinationCity:'New York',destinationState:'NY',destinationStreet:'20 Example St',weightLb:'2',weightOz:'0',length:'12',width:'9',height:'6',shipDate:'2099-01-01',addressType:'residential',packaging:'own',declaredValue:'',signature:'none',contents:''};
const recipientContact={name:'Example Recipient',phone:'2125550100'};
const queue={name:'Fixture ZD421',driverName:'ZDesigner ZD421-203dpi ZPL',portName:'USB001',dpi:203,isZebra:true,model:'ZD421'};
const shipping={printerName:queue.name,dpi:203,widthInches:4,heightInches:6,enabledCarriers:['ups'],verifiedAt:'2026-01-01'};
const manual=overrides=>({requestId:randomUUID(),carrier:'ups',serviceName:'UPS Ground',carrierCost:'10.00',expectedCustomerTotalCents:1200,ticketNumber:'SILVER-123',trackingNumber:'1Z TEST 123',paymentConfirmed:true,externalCompletionConfirmed:true,shipment:structuredClone(parcel),...overrides});

async function fixture(t,{shipmentStore=createMemoryShipmentStore(),flatFee='0.00'}={}){
  const store=createMemoryStore({settings:{origin,markupPercent:'20',flatFee,configured:true,pickupMethod:'dropoff'},carriers:{ups:{environment:'production',clientId:'FAKE_ID',clientSecret:'PRIVATE-SECRET',accountNumber:'FAKE_ACCOUNT'}},shipping});
  const security=createSecurity({store});let sideEffects=0;
  const forbidden=async()=>{sideEffects++;throw new Error('Unexpected real shipment or print action');};
  const printer={listPrinters:async()=>[queue],printZpl:forbidden,createTestLabel:forbidden};
  const api=createApi({paymentLedger:fixturePaymentLedger,store,security,shipmentStore,printer,fetchImpl:forbidden,shippingAdapters:{ups:{createShipment:forbidden,voidShipment:forbidden}},adapters:{ups:async()=>({rates:[{carrier:'ups',serviceCode:'03',serviceName:'Fixture Ground',baseCents:1000,currency:'USD'}]})}});
  const server=await createAppServer({store,security,apiHandler:api});server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));
  const base=`http://127.0.0.1:${server.address().port}`;let cookie='',csrf='';
  const request=async(path,payload)=>{const response=await fetch(base+path,{method:payload===undefined?'GET':'POST',headers:{cookie,...(payload===undefined?{}:{origin:base,'Content-Type':'application/json','X-CSRF-Token':csrf})},body:payload===undefined?undefined:JSON.stringify(payload)});if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];const body=await response.json();if(body.csrfToken)csrf=body.csrfToken;return {status:response.status,body};};
  await request('/api/session');return {request,store,shipmentStore,sideEffects:()=>sideEffects};
}

test('historical shipping guidance displays current wording without changing saved text or identifiers',async t=>{
  const f=await fixture(t);
  const ticket='SILVER-STORE-19',tracking='1Z-SILVER-19';
  const {body:shipment}=await f.request('/api/shipments/manual',manual({ticketNumber:ticket,trackingNumber:tracking}));
  const message='Carrier website purchase and every printed label confirmed by staff. Saved locally with the Silver ticket and customer receipt.';
  const warnings=[
    'Silver payment, carrier purchase, cost and physical printing are confirmed by staff. They are not verified by Silver or a carrier API.',
    'Carrier charge differs from the estimate: estimate $5.00, returned charge $6.25. Reconcile this difference in Silver and the carrier account. Do not buy another label.',
    'Carrier note for Silver Lane.',
  ];
  await f.shipmentStore.update(shipment.id,job=>{job.message=message;job.warnings=warnings;});
  const {status,body}=await f.request(`/api/shipments/${shipment.id}`);
  assert.equal(status,200);
  assert.match(body.message,/receipt or ticket reference/);
  assert.match(body.warnings[0],/original payment receipt/);
  assert.match(body.warnings[1],/estimate \$5\.00, returned charge \$6\.25\. Check the difference/);
  assert.equal(body.warnings[2],warnings[2]);
  assert.equal(body.ticketNumber,ticket);
  assert.equal(body.trackingNumber,tracking);
  const saved=await f.shipmentStore.get(shipment.id);
  assert.equal(saved.message,message);
  assert.deepEqual(saved.warnings,warnings);
  assert.equal(f.sideEffects(),0);
});

test('completed website records use protected markup and preserve staff reported cost separately from confirmed carrier charges',async t=>{
  const f=await fixture(t),result=await f.request('/api/shipments/manual',manual());
  assert.equal(result.status,200,JSON.stringify(result.body));assert.equal(result.body.status,'external_completed');assert.equal(result.body.source,'website');assert.equal(result.body.ticketNumber,'SILVER-123');
  assert.equal(result.body.customerTotalCents,1200);assert.equal(result.body.carrierEstimateCents,1000);assert.equal(result.body.staffReportedCarrierCostCents,1000);assert.equal(result.body.carrierChargeCents,null);assert.equal(result.body.externalCompletionConfirmed,true);
  const saved=await f.shipmentStore.get(result.body.id);assert.equal(saved.shipment.origin,'95354');assert.deepEqual(saved.payment,{confirmed:true,source:'test_fixture',saleId:null});assert.deepEqual(saved.labels,[]);assert.deepEqual(saved.documents,[]);
  assert.equal(saved.pricingRule.markupPercent,'20');assert.equal(saved.manualInputFingerprint.length,64);assert.equal(JSON.stringify(result.body).includes('Example St'),false);
  const report=buildReport({records:await f.shipmentStore.listAll()});assert.equal(report.totals.confirmedCount,0);assert.equal(report.totals.staffReportedCount,1);assert.equal(report.totals.staffReportedDifferenceCents,200);
  for(const action of ['purchase','print'])assert.equal((await f.request(`/api/shipments/${result.body.id}/${action}`,{paymentConfirmed:true,customerTotalCents:1200,confirmed:true,printerChecked:true})).status,409);
  assert.equal(f.sideEffects(),0);
});

test('completed website prices reject client markup and cost tampering while including the protected handling fee',async t=>{
  const f=await fixture(t,{flatFee:'2.35'});
  for(const payload of [manual({expectedCustomerTotalCents:1000,markupPercent:'0',flatFee:'0.00'}),manual({carrierCost:'20.00',expectedCustomerTotalCents:1200})]){
    const response=await f.request('/api/shipments/manual',payload);assert.equal(response.status,409);assert.equal(response.body.code,'MANUAL_PRICE_CHANGED');
  }
  for(const cost of ['1e2','-1','10.001','0','999999999999999999',10])assert.equal((await f.request('/api/shipments/manual',manual({carrierCost:cost}))).status,400);
  assert.equal((await f.shipmentStore.listAll()).length,0);
  const saved=await f.request('/api/shipments/manual',manual({expectedCustomerTotalCents:1435}));assert.equal(saved.status,200);assert.equal(saved.body.customerTotalCents,1435);assert.equal(f.sideEffects(),0);
});

test('completed website records require both explicit attestations and valid package details before persistence',async t=>{
  const f=await fixture(t);
  for(const patch of [{paymentConfirmed:false},{externalCompletionConfirmed:false},{paymentConfirmed:'true'},{externalCompletionConfirmed:null},{expectedCustomerTotalCents:'1200'},{serviceName:'X'.repeat(101)},{serviceName:''},{trackingNumber:'<script>'},{trackingNumber:'TRACK\nNEXT'},{requestId:'not-a-uuid'},{carrier:'other'},{shipment:{...parcel,weightLb:'0',weightOz:'0'}},{shipment:{...parcel,length:'0'}},{shipment:{...parcel,shipDate:'2020-01-01'}},{shipment:{...parcel,destination:'abc'}}]){
    const response=await f.request('/api/shipments/manual',manual(patch));assert.equal(response.status,400,JSON.stringify(patch));
  }
  const missing=manual();delete missing.paymentConfirmed;assert.equal((await f.request('/api/shipments/manual',missing)).status,400);
  assert.equal((await f.shipmentStore.listAll()).length,0);assert.equal(f.sideEffects(),0);
});

test('stable manual request IDs return the saved record after pricing changes and reject changed details',async t=>{
  const f=await fixture(t),payload=manual(),first=await f.request('/api/shipments/manual',payload);assert.equal(first.status,200);
  await f.store.update(data=>{data.settings.markupPercent='25';});
  const again=await f.request('/api/shipments/manual',structuredClone(payload));assert.equal(again.status,200);assert.equal(again.body.id,first.body.id);assert.equal(again.body.customerTotalCents,1200);
  for(const patch of [{carrierCost:'11.00'},{ticketNumber:'DIFFERENT'},{trackingNumber:'OTHER'},{shipment:{...parcel,weightLb:'3'}}]){
    const conflict=await f.request('/api/shipments/manual',{...payload,...patch});assert.equal(conflict.status,409);assert.equal(conflict.body.code,'MANUAL_REQUEST_CONFLICT');
  }
  assert.equal((await f.shipmentStore.listAll()).length,1);assert.equal(f.sideEffects(),0);
});

test('concurrent completed website saves create one durable record and multiple packages may share a ticket number',async t=>{
  const f=await fixture(t),payload=manual();
  const results=await Promise.all([f.request('/api/shipments/manual',payload),f.request('/api/shipments/manual',payload)]);
  assert.ok(results.some(result=>result.status===200));assert.ok(results.every(result=>result.status===200||result.body.code==='SHIPMENT_BUSY'));
  const retry=await f.request('/api/shipments/manual',payload);assert.equal(retry.status,200);assert.equal((await f.shipmentStore.listAll()).length,1);
  const second=await f.request('/api/shipments/manual',{...payload,requestId:randomUUID()});assert.equal(second.status,200);assert.notEqual(second.body.id,retry.body.id);assert.equal((await f.shipmentStore.listAll()).length,2);assert.equal(f.sideEffects(),0);
});

test('ticket number edits validate without truncation, preserve legacy references privately, and record an audit event',async t=>{
  const f=await fixture(t),saved=await f.request('/api/shipments/manual',manual()),id=saved.body.id;
  await f.shipmentStore.update(id,record=>{record.payment.reference='PRIVATE-LEGACY-PAYMENT-REFERENCE';});
  for(const patch of [{ticketNumber:'X'.repeat(65)},{ticketNumber:123},{ticketNumber:'TICKET\nNEXT'},{}])assert.equal((await f.request(`/api/shipments/${id}/ticket`,patch)).status,400);
  assert.equal((await f.shipmentStore.get(id)).ticketNumber,'SILVER-123');
  const value='T'.repeat(64),updated=await f.request(`/api/shipments/${id}/ticket`,{ticketNumber:value});assert.equal(updated.status,200);assert.equal(updated.body.ticketNumber,value);assert.equal(JSON.stringify(updated.body).includes('PRIVATE-LEGACY'),false);
  const record=await f.shipmentStore.get(id);assert.equal(record.payment.reference,'PRIVATE-LEGACY-PAYMENT-REFERENCE');assert.equal(record.events.at(-1).action,'ticket_updated');
  const cleared=await f.request(`/api/shipments/${id}/ticket`,{ticketNumber:''});assert.equal(cleared.body.ticketNumber,'');
  assert.equal((await f.request('/api/shipments?ticket=PRIVATE-LEGACY')).body.totalMatches,0);assert.equal(f.sideEffects(),0);
});

test('ticket history searches all saved jobs beyond the latest hundred and reports the fifty result display limit',async t=>{
  const records=Array.from({length:125},(_,i)=>({id:randomUUID(),quoteId:randomUUID(),createdAt:new Date(2026,0,i+1).toISOString(),carrier:'ups',status:'purchased',ticketNumber:i===0?'OLDEST-ONLY':i<65?'COMMON-RECEIPT':`TICKET-${i}`,payment:{confirmed:true,reference:'PRIVATE-LEGACY'},shipment:{recipient:{name:'PRIVATE-RECIPIENT'}},labels:[{dataBase64:'PRIVATE-LABEL'}]}));
  const f=await fixture(t,{shipmentStore:createMemoryShipmentStore(records)});
  const found=await f.request('/api/shipments?ticket=oldest-only');assert.equal(found.status,200);assert.equal(found.body.totalMatches,1);assert.equal(found.body.shipments[0].id,records[0].id);
  const limited=await f.request('/api/shipments?ticket=common');assert.equal(limited.body.shipments.length,50);assert.equal(limited.body.totalMatches,64);assert.equal(limited.body.limited,true);
  const json=JSON.stringify(limited.body);for(const secret of ['PRIVATE-LEGACY','PRIVATE-RECIPIENT','PRIVATE-LABEL'])assert.equal(json.includes(secret),false);
  assert.equal((await f.request(`/api/shipments?ticket=${'x'.repeat(65)}`)).status,400);assert.equal(f.sideEffects(),0);
});

test('API preparations persist the entered ticket number and reject an apartment or suite as the only street',async t=>{
  const f=await fixture(t);const quoted=await f.request('/api/rates',parcel);assert.equal(quoted.status,200);const quoteId=quoted.body.quotes[0].id;
  const prepared=await f.request('/api/shipments/prepare',{quoteId,recipientContact,contentsAllowed:true,ticketNumber:'API-SILVER-456'});assert.equal(prepared.status,200,JSON.stringify(prepared.body));assert.equal(prepared.body.source,'api');assert.equal(prepared.body.ticketNumber,'API-SILVER-456');assert.equal((await f.shipmentStore.get(prepared.body.id)).ticketNumber,'API-SILVER-456');
  const shipment={origin,destination:{streetLines:['20 Example St','Apt 2'],city:'New York',state:'NY',postalCode:'10001',countryCode:'US'},weight:{pounds:2},contents:{kind:'goods',description:'Test goods',valueCents:0}};
  for(const line of ['Apt 2','Suite #12','Unit2','#2','2nd floor',''])assert.throws(()=>prepareShipment({shipment:{...shipment,destination:{...shipment.destination,streetLines:[line,'Apt 2']}},quote:{carrier:'ups',serviceCode:'03'}},{recipientContact,contentsAllowed:true},shipping,randomUUID()),{code:'ADDRESS_REQUIRED'},line);
  assert.deepEqual(prepareShipment({shipment,quote:{carrier:'ups',serviceCode:'03'}},{recipientContact,contentsAllowed:true},shipping,randomUUID()).destination.streetLines,['20 Example St','Apt 2']);assert.equal(f.sideEffects(),0);
});
