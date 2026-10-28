import {fixturePaymentLedger} from './register-test-ledger.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {mkdtemp,rm,readFile,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {normalizeSender} from '../dist/sender-core.mjs';
import {normalizeShipment,validateSettings} from '../lib/shipment.mjs';
import {prepareShipment} from '../lib/shipping.mjs';
import {createMemoryStore,createStore} from '../lib/store.mjs';
import {createMemoryShipmentStore,createShipmentStore} from '../lib/shipment-store.mjs';
import {createApi} from '../lib/api.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createAppServer} from '../server.mjs';
import {buildCustomerReceipt,renderReceiptHtml} from '../lib/receipts.mjs';
import {buildReport,reportToCsv} from '../lib/reports.mjs';
import {createBackupService,applyPendingRestore} from '../lib/backups.mjs';

const sender={name:'Private Sender Example',phone:'2095550111',address:{streetLines:['800 Return Street','Apt 7'],city:'Fresno',state:'CA',postalCode:'93722',countryCode:'US'}};
const origin={streetLines:['123 Store Street'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',timeZone:'America/Los_Angeles',contact:{name:'Store Contact',phone:'2095550100'}};
const settings=validateSettings({origin,markupPercent:'20',flatFee:'0'});
const parcel={origin:'99999',country:'US',destination:'10001',destinationStreet:'20 Recipient Street',destinationCity:'New York',destinationState:'NY',weightLb:'2',weightOz:'0',length:'12',width:'9',height:'6',shipDate:'2099-01-01',addressType:'residential',packaging:'own',declaredValue:'',signature:'none',contents:''};
const recipientContact={name:'Different Recipient',phone:'2125550100'};
const manual=()=>({requestId:randomUUID(),carrier:'ups',serviceName:'Fixture Ground',carrierCost:'10.00',expectedCustomerTotalCents:1200,ticketNumber:'SENDER-TEST',trackingNumber:'QA-ONLY-1',paymentConfirmed:true,externalCompletionConfirmed:true,recipientContact,shipment:{...parcel,sender:structuredClone(sender)}});
const noSenderData=value=>{const text=JSON.stringify(value);for(const secret of [sender.name,sender.phone,sender.address.streetLines[0],sender.address.postalCode])assert.equal(text.includes(secret),false,secret);};

async function fixture(t){
  const queue={name:'Fixture ZD421',driverName:'ZDesigner ZD421-203dpi ZPL',dpi:203,isZebra:true,model:'ZD421'},store=createMemoryStore({settings,carriers:{ups:{environment:'production',clientId:'FAKE-ID',clientSecret:'FAKE-SECRET',accountNumber:'FAKE-ACCOUNT'}},shipping:{printerName:queue.name,dpi:203,widthInches:4,heightInches:6,enabledCarriers:['ups'],verifiedAt:'2026-01-01'}}),shipmentStore=createMemoryShipmentStore(),security=createSecurity({store});
  let rateShipment,sideEffects=0;const forbidden=async()=>{sideEffects++;throw Error('No actual purchase, printing or external fetch is allowed in this test.');};
  const api=createApi({paymentLedger:fixturePaymentLedger,store,shipmentStore,security,fetchImpl:forbidden,printer:{listPrinters:async()=>[queue],printZpl:forbidden},shippingAdapters:{ups:{createShipment:forbidden}},adapters:{ups:async shipment=>{rateShipment=structuredClone(shipment);return {rates:[{carrier:'ups',serviceCode:'03',serviceName:'Fixture Ground',baseCents:1000,currency:'USD'}]};}}});
  const server=await createAppServer({store,security,apiHandler:api});server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));
  const base=`http://127.0.0.1:${server.address().port}`;let cookie='',csrf='';
  const request=async(route,payload)=>{const response=await fetch(base+route,{method:payload===undefined?'GET':'POST',headers:{cookie,...(payload===undefined?{}:{origin:base,'content-type':'application/json','x-csrf-token':csrf})},body:payload===undefined?undefined:JSON.stringify(payload)});if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];const body=await response.json();if(body.csrfToken)csrf=body.csrfToken;return {status:response.status,body};};
  await request('/api/session');return {store,shipmentStore,request,rateShipment:()=>rateShipment,sideEffects:()=>sideEffects};
}

test('empty sender remains absent for old shipments, with or without blank form fields',()=>{
  for(const input of [undefined,null,{}, {name:' ',phone:'',address:{streetLines:['',' '],city:'',state:'',postalCode:'',countryCode:'US'}}])assert.equal(normalizeSender(input),undefined);
  assert.equal(Object.hasOwn(normalizeShipment(parcel,settings),'sender'),false);
});

test('sender normalizes into an independent allowlisted US return address without mutating input',()=>{
  const input={...structuredClone(sender),name:'  Customer Name  ',secret:'MUST-NOT-SAVE'};input.address.state='ca';input.address.streetLines[0]=' 800 Return Street ';
  const result=normalizeSender(input);assert.equal(result.name,'Customer Name');assert.equal(result.address.state,'CA');assert.equal(result.address.streetLines[0],'800 Return Street');assert.equal(Object.hasOwn(result,'secret'),false);assert.equal(input.address.state,'ca');
  result.address.streetLines[0]='Changed';assert.equal(input.address.streetLines[0],' 800 Return Street ');
});

test('quotes allow unfinished sender details but final completion identifies missing fields',()=>{
  const partial={name:'N',phone:'20',address:{streetLines:[''],state:'C',postalCode:'9'}};assert.equal(normalizeSender(partial,{allowIncomplete:true}).phone,'20');
  assert.throws(()=>normalizeSender(partial),error=>{assert.equal(error.code,'INVALID_SENDER');for(const field of ['name','phone','street','city','state','zip'])assert.ok(error.fields['counter-sender-'+field]);return true;});
  const secondOnly=normalizeSender({address:{streetLines:['','Apt 2']}},{allowIncomplete:true});assert.deepEqual(secondOnly.address.streetLines,['','Apt 2']);assert.throws(()=>normalizeSender(secondOnly),{code:'INVALID_SENDER'});
});

test('sender rejects unexpected structures, oversized fields, control characters and non-US returns',()=>{
  for(const input of [[], 'sender', {name:42},{name:'x'.repeat(71)},{name:'Bad\nName'},{phone:'<script>'},{address:[]},{address:{streetLines:'street'}},{address:{streetLines:[1]}},{address:{streetLines:['A','B','C']}},{address:{city:'x'.repeat(81)}},{address:{state:'California'}},{address:{countryCode:'CA'}}])assert.throws(()=>normalizeSender(input,{allowIncomplete:true}),{code:'INVALID_SENDER'});
  for(const patch of [{phone:'123'},{phone:'209ABC0111'},{name:'X'},{address:{...sender.address,streetLines:['Apt 7']}},{address:{...sender.address,state:'7A'}},{address:{...sender.address,postalCode:'9372'}}])assert.throws(()=>normalizeSender({...sender,...patch}),{code:'INVALID_SENDER'});
});

test('customer return ZIP never replaces the protected physical store origin for a rate',()=>{
  const result=normalizeShipment({...parcel,sender},settings);assert.equal(result.origin.postalCode,'95354');assert.equal(result.origin.streetLines[0],'123 Store Street');assert.deepEqual(result.sender,sender);assert.notEqual(result.sender.address,result.origin);
  const partial=normalizeShipment({...parcel,sender:{name:'New customer'}},settings);assert.equal(partial.sender.name,'New customer');assert.equal(partial.origin.postalCode,'95354');
});

test('automatic rates with a customer sender direct staff to the website and cannot be prepared for purchase',async t=>{
  const f=await fixture(t),rates=await f.request('/api/rates',{...parcel,sender});assert.equal(rates.status,200);const quote=rates.body.quotes[0];assert.equal(quote.purchaseSupported,false);assert.ok(quote.warnings.some(value=>value.includes('customer return address')));assert.equal(f.rateShipment().origin.postalCode,'95354');noSenderData(rates.body);
  const selected=await f.request('/api/quote',{id:quote.id});assert.equal(selected.status,200);assert.equal(selected.body.purchaseSupported,false);noSenderData(selected.body);
  const prepared=await f.request('/api/shipments/prepare',{quoteId:quote.id,recipientContact,contentsAllowed:true});assert.equal(prepared.status,400);assert.equal(prepared.body.code,'SENDER_WEBSITE_REQUIRED');assert.equal((await f.shipmentStore.listAll()).length,0);assert.equal(f.sideEffects(),0);
});

test('malformed sender rate requests return precise field errors and no raw identity data',async t=>{
  const f=await fixture(t),result=await f.request('/api/rates',{...parcel,sender:{name:'Bad\nName'}});assert.equal(result.status,400);assert.equal(result.body.code,'INVALID_SENDER');assert.ok(result.body.fields['counter-sender-name']);assert.equal(f.rateShipment(),undefined);
});

test('server preparation blocks sender added at preparation as well as sender saved in the quote',()=>{
  const record={shipment:normalizeShipment(parcel,settings),quote:{carrier:'ups',serviceCode:'03'}},payload={recipientContact,contentsAllowed:true,sender};
  assert.throws(()=>prepareShipment(record,payload,{dpi:203},randomUUID()),{code:'SENDER_WEBSITE_REQUIRED'});
  assert.ok(prepareShipment(record,{recipientContact,contentsAllowed:true},{dpi:203},randomUUID()).origin.contact.name);
});

test('website completion saves sender separately, enforces replay identity and keeps lists and reports private',async t=>{
  const f=await fixture(t),payload=manual(),saved=await f.request('/api/shipments/manual',payload);assert.equal(saved.status,200,JSON.stringify(saved.body));noSenderData(saved.body);
  const record=await f.shipmentStore.get(saved.body.id);assert.deepEqual(record.shipment.sender,sender);assert.equal(record.shipment.origin,'95354');assert.equal(record.recipientContact.name,'Different Recipient');assert.equal(record.shipment.destination,'10001');
  const retry=await f.request('/api/shipments/manual',payload);assert.equal(retry.body.id,saved.body.id);
  const changed=structuredClone(payload);changed.shipment.sender.address.postalCode='93723';const conflict=await f.request('/api/shipments/manual',changed);assert.equal(conflict.status,409);assert.equal(conflict.body.code,'MANUAL_REQUEST_CONFLICT');
  noSenderData((await f.request('/api/shipments')).body);const report=buildReport({records:await f.shipmentStore.listAll()});noSenderData(report);noSenderData(reportToCsv(report));assert.equal((await f.shipmentStore.listAll()).length,1);assert.equal(f.sideEffects(),0);
  const search=await f.request('/api/shipments?query='+encodeURIComponent(sender.name));assert.equal(search.status,200);assert.equal(search.body.shipments[0].senderName,sender.name);assert.equal(search.body.shipments[0].recipientName,recipientContact.name);for(const secret of [sender.phone,sender.address.streetLines[0],sender.address.postalCode])assert.equal(JSON.stringify(search.body).includes(secret),false,'Enhanced search exposes names without contact details');
});

test('partially entered customer sender cannot be recorded as a completed website shipment',async t=>{
  const f=await fixture(t),payload=manual();payload.shipment.sender={name:'Only a name'};const rejected=await f.request('/api/shipments/manual',payload);assert.equal(rejected.status,400);assert.equal(rejected.body.code,'INVALID_SENDER');assert.ok(rejected.body.fields['counter-sender-phone']);assert.equal((await f.shipmentStore.listAll()).length,0);
  delete payload.shipment.sender;assert.equal((await f.request('/api/shipments/manual',payload)).status,200);
});

test('customer receipt projects sender and recipient separately, escapes output, and preserves legacy records',()=>{
  const job={id:randomUUID(),createdAt:'2026-10-21T18:00:00Z',source:'website',status:'external_completed',externalCompletionConfirmed:true,carrier:'ups',serviceName:'Ground',customerTotalCents:1200,shipment:{...parcel,sender:{...sender,secret:'DO-NOT-PRINT'}},recipientContact,payment:{confirmed:true}};
  const receipt=buildCustomerReceipt(job,settings);assert.equal(receipt.sender.name,sender.name);assert.equal(receipt.sender.phone,sender.phone);assert.equal(receipt.sender.postalCode,'93722');assert.equal(receipt.recipient.name,'Different Recipient');assert.equal(receipt.recipient.postalCode,'10001');assert.equal(receipt.businessAddress.postalCode,'95354');assert.equal(JSON.stringify(receipt).includes('DO-NOT-PRINT'),false);
  const html=renderReceiptHtml(receipt);assert.ok(html.indexOf('Customer / sender')<html.indexOf('Ship to'));assert.ok(html.includes('Return address:'));assert.ok(html.includes('800 Return Street'));receipt.sender.name='<b>Unsafe</b>';assert.ok(renderReceiptHtml(receipt).includes('&lt;b&gt;Unsafe&lt;/b&gt;'));
  delete job.shipment.sender;const legacy=buildCustomerReceipt(job,settings);assert.equal(Object.hasOwn(legacy,'sender'),false);assert.equal(renderReceiptHtml(legacy).includes('Customer / sender'),false);
});

function testCipher(id){const key=randomBytes(32);return {id,async encrypt(value){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,cipher.update(value,'utf8'),cipher.final(),cipher.getAuthTag()]).toString('base64');},async decrypt(value){const bytes=Buffer.from(value,'base64'),decipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));decipher.setAuthTag(bytes.subarray(-16));return Buffer.concat([decipher.update(bytes.subarray(12,-16)),decipher.final()]).toString('utf8');}};}

test('sender stays encrypted on disk and survives reopen and portable backup recovery',async t=>{
  const root=await mkdtemp(path.join(tmpdir(),'shipsimple-sender-test-'));t.after(async()=>{const absolute=path.resolve(root);if(!absolute.startsWith(path.join(path.resolve(tmpdir()),'shipsimple-sender-test-')))throw Error('Unexpected test cleanup path');await rm(absolute,{recursive:true,force:true});});
  const directory=path.join(root,'Data'),cipher=testCipher('sender-fixture-A'),store=await createStore({directory,cipher,restrictPermissions:false});await store.update(value=>{value.settings=settings;});
  const directoryJobs=path.join(directory,'shipments'),jobs=await createShipmentStore({directory:directoryJobs,cipher,restrictPermissions:false}),created=await jobs.create({quoteId:randomUUID(),createdAt:'2026-10-21T18:00:00Z',carrier:'ups',status:'external_completed',shipment:{...parcel,origin:'95354',sender}});
  const reopened=await createShipmentStore({directory:directoryJobs,cipher,restrictPermissions:false});assert.deepEqual((await reopened.get(created.id)).shipment.sender,sender);noSenderData(await reopened.list());
  for(const file of await readdir(directoryJobs))noSenderData(await readFile(path.join(directoryJobs,file),'utf8'));
  const backups=await createBackupService({store,cipher,restrictPermissions:false}),passphrase='Only a sender fixture recovery phrase';await backups.setup({folder:path.join(root,'Backups'),passphrase,automatic:false});const metadata=await backups.create(),download=await backups.download(metadata.id),backup=download.bytes.toString('utf8');noSenderData(backup);
  const target=path.join(root,'Restored'),otherCipher=testCipher('sender-fixture-B'),otherStore=await createStore({directory:target,cipher:otherCipher,restrictPermissions:false}),recovery=await createBackupService({store:otherStore,cipher:otherCipher,restrictPermissions:false}),inspection=await recovery.inspect({backup,passphrase});
  await recovery.stageRestore({backup,passphrase,confirmed:true,inspectionDigest:inspection.inspectionDigest});await applyPendingRestore({directory:target,cipher:otherCipher,restrictPermissions:false});
  const restored=await createShipmentStore({directory:path.join(target,'shipments'),cipher:otherCipher,restrictPermissions:false});assert.deepEqual((await restored.get(created.id)).shipment.sender,sender);noSenderData(await restored.list());
});
