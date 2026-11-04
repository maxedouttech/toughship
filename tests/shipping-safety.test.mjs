import {shippingSourceReview} from '../lib/shipping-source-binding.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createShippingBrowserFixture,QA_PIN} from './shipping-browser-server.mjs';
import {PrintError} from '../lib/printer.mjs';

async function fixture(t) {
  const f=await createShippingBrowserFixture({log:()=>{}});
  f.server.listen(0,'127.0.0.1');await once(f.server,'listening');
  t.after(()=>new Promise(resolve=>{f.server.closeAllConnections();f.server.close(resolve);}));
  const base=`http://127.0.0.1:${f.server.address().port}`;let cookie='',csrf='';
  const request=async(path,payload)=>{
    const response=await fetch(base+path,{method:payload===undefined?'GET':'POST',headers:{cookie,...(payload===undefined?{}:{origin:base,'Content-Type':'application/json','X-CSRF-Token':csrf})},body:payload===undefined?undefined:JSON.stringify(payload)});
    if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];
    const type=response.headers.get('content-type')||'';
    const body=type.includes('json')?await response.json():Buffer.from(await response.arrayBuffer());
    if(body.csrfToken)csrf=body.csrfToken;
    return {status:response.status,body,headers:response.headers};
  };
  await request('/api/session');
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const get=key=>parts.find(p=>p.type===key).value;
  const packageDetails={country:'US',destination:'10001',destinationCity:'New York',destinationState:'NY',destinationStreet:'456 QA Street',weightLb:'2',weightOz:'0',length:'12',width:'9',height:'6',shipDate:`${get('year')}-${get('month')}-${get('day')}`,addressType:'residential',packaging:'own',declaredValue:'',signature:'none',contents:''};
  async function quote(patch={}){const result=await request('/api/rates',{...packageDetails,...patch});assert.equal(result.status,200);return result.body.quotes.find(q=>q.carrier==='ups');}
  async function prepare(patch={}){const q=await quote(patch);const result=await request('/api/shipments/prepare',{quoteId:q.id,contentsAllowed:true,recipientContact:{name:'QA Customer',phone:'+12125550101',email:'customer@example.test'}});assert.equal(result.status,200,JSON.stringify(result.body));return result.body;}
  const purchase=job=>request(`/api/shipments/${job.id}/purchase`,{paymentConfirmed:true,customerTotalCents:job.customerTotalCents,paymentReference:'QA ONLY - NO PAYMENT'});
  return {...f,request,quote,prepare,purchase};
}

test('unsafe post-purchase label retains tracking and global hold; no printing or second purchase',async t=>{
  const f=await fixture(t),original=f.shippingAdapters.ups.createShipment;
  f.shippingAdapters.ups.createShipment=async function(...args){const result=await original.apply(this,args);result.labels[0].dataBase64=Buffer.from('^XA^JUS^XZ').toString('base64');return result;};
  const job=await f.prepare(),result=await f.purchase(job);
  assert.equal(result.status,409);assert.equal(result.body.code,'PURCHASE_CHECK_REQUIRED');
  const saved=await f.shipmentStore.get(job.id);
  assert.equal(saved.status,'purchase_unknown');assert.ok(saved.recovery.trackingNumber.startsWith('ISOLATEDQA-UPS'));
  assert.equal(f.store.read().shippingHold.id,job.id);
  assert.equal(f.counters.purchases,1);assert.equal(f.counters.prints,0);
  assert.equal((await f.purchase(job)).status,409);assert.equal(f.counters.purchases,1);
  const q=await f.quote();
  assert.equal((await f.request('/api/shipments/prepare',{quoteId:q.id})).body.code,'PURCHASE_ON_HOLD');
});

test('partial multi-label printing requires queue inspection and never repurchases saved labels',async t=>{
  const f=await fixture(t),originalCreate=f.shippingAdapters.ups.createShipment,originalPrint=f.printer.printZpl;
  f.shippingAdapters.ups.createShipment=async function(...args){const result=await originalCreate.apply(this,args);result.packageCount=2;result.packages=[{sequenceNumber:1,trackingNumber:'QA-BOX-ONE'},{sequenceNumber:2,trackingNumber:'QA-BOX-TWO'}];result.labels=result.packages.map(box=>({...structuredClone(result.labels[0]),packageSequenceNumber:box.sequenceNumber,trackingNumber:box.trackingNumber,dataBase64:Buffer.from(Buffer.from(result.labels[0].dataBase64,'base64').toString().replace('^FD',`^FDQA BOX ${box.sequenceNumber} `)).toString('base64')}));return result;};
  let attempts=0;
  f.printer.printZpl=async request=>{attempts++;if(attempts===2)throw new PrintError('PRINT_UNCONFIRMED','QA interrupted second page',{needsManualCheck:true,windowsJobId:9002});return originalPrint(request);};
  const job=await f.prepare({packages:[{weightLb:'2',weightOz:'0',length:'12',width:'9',height:'6',declaredValue:''},{weightLb:'3',weightOz:'0',length:'15',width:'10',height:'8',declaredValue:''}]}),result=await f.purchase(job);
  assert.equal(result.body.status,'purchased');assert.equal(result.body.printStatus,'print_unknown');assert.equal(attempts,2);
  assert.equal((await f.request(`/api/shipments/${job.id}/print`,{})).body.code,'CHECK_PRINTER_FIRST');assert.equal(attempts,2);
  await f.purchase(job);assert.equal(f.counters.purchases,1);assert.equal(attempts,2);
  const reprint=await f.request(`/api/shipments/${job.id}/print`,{confirmed:true,printerChecked:true});
  assert.equal(reprint.body.printStatus,'queued');assert.equal(attempts,4);assert.equal(f.counters.purchases,1);
});

test('carrier PDF documents remain separate and require explicit staff document confirmation',async t=>{
  const f=await fixture(t),original=f.shippingAdapters.ups.createShipment;
  const pdf=Buffer.from('%PDF-1.4\nQA carrier document fixture\n%%EOF');
  f.shippingAdapters.ups.createShipment=async function(...args){const result=await original.apply(this,args);result.documents=[{format:'PDF',type:'Invoice',dataBase64:pdf.toString('base64')}];return result;};
  const job=await f.prepare(),result=await f.purchase(job);
  assert.equal(result.body.status,'purchased');assert.deepEqual(result.body.documents,[{index:0,type:'Invoice',format:'PDF'}]);
  assert.equal(JSON.stringify(result.body).includes(pdf.toString('base64')),false);
  const download=await f.request(`/api/shipments/${job.id}/documents/0`);
  assert.equal(download.status,200);assert.equal(download.headers.get('content-type'),'application/pdf');assert.ok(download.body.equals(pdf));
  assert.equal((await f.request(`/api/shipments/${job.id}/confirm`,{physicalLabelConfirmed:true})).body.code,'INSPECT_SHIPMENT');
  const confirmed=await f.request(`/api/shipments/${job.id}/confirm`,{physicalLabelConfirmed:true,documentsConfirmed:true});
  assert.equal(confirmed.body.physicalLabelConfirmed,true);assert.equal(confirmed.body.documentsConfirmed,true);
  assert.equal(f.counters.purchases,1);assert.equal(f.counters.prints,1);
});

test('manager recovery of a residual hold preserves an already purchased job and its original label',async t=>{
  let verificationClock=Date.now();t.mock.method(Date,'now',()=>verificationClock+=10);
  const f=await fixture(t),job=await f.prepare();await f.purchase(job);
  const before=await f.shipmentStore.get(job.id);
  await f.store.update(data=>{data.shippingHold={id:job.id,carrier:'ups',at:new Date().toISOString()};});
  const locked=await f.request(`/api/shipments/${job.id}/resolve`,{confirmed:true,outcome:'handled_on_carrier',note:'Checked isolated carrier fixture'});
  assert.equal(locked.status,401);
  assert.equal((await f.request('/api/unlock',{pin:QA_PIN})).status,200);
  const invalid=await f.request(`/api/shipments/${job.id}/resolve`,{confirmed:true,outcome:'not_created',note:'Incorrect outcome test only'});
  assert.equal(invalid.body.code,'PURCHASE_EXISTS');assert.equal(f.store.read().shippingHold.id,job.id);
  const resolved=await f.request(`/api/shipments/${job.id}/resolve`,{originalSourceBinding:shippingSourceReview(await f.shipmentStore.get(job.id)).sourceBinding,originalAccountChecked:true,allBoxesAndTrackingChecked:true,newKeyLookupIsNotProof:true,confirmed:true,outcome:'handled_on_carrier',note:'Checked isolated account and saved carrier label'});
  assert.equal(resolved.body.status,'purchased',JSON.stringify(resolved.body));assert.equal(f.store.read().shippingHold,undefined);
  const after=await f.shipmentStore.get(job.id);assert.deepEqual(after.labels,before.labels);
  await f.purchase(job);assert.equal(f.counters.purchases,1);assert.equal(f.counters.prints,1);
});
