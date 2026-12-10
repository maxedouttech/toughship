import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {createApi} from '../lib/api.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createSecurity,hashPin} from '../lib/security.mjs';
import {continuityRequestEffects} from '../lib/business-route-effects.mjs';
import {createAppServer} from '../server.mjs';
import {settings,shipping,readyPrinter,testKey,liveKey} from './easypost-fixture.mjs';
import {pngImage} from './ups300-fixture.mjs';

const path='/api/providers/easypost/test/';
const shipmentId='shp_testsample00000001';
const rate={id:'rate_testsample00000001',mode:'test',carrier:'USPS',service:'GroundAdvantage',currency:'USD',rate:'6.65',shipment_id:shipmentId};
const fedex={...rate,id:'rate_testsample00000002',carrier:'FedExDefault',service:'FEDEX_GROUND',rate:'12.98'};
const labelUrl='https://easypost-files.s3.us-west-2.amazonaws.com/files/postage_label/20260501/testsample00000001.png';
const sample={id:shipmentId,mode:'test',rates:[fedex,rate,{...rate,id:'rate_livesample00000001',mode:'production'}]};
const bought={...sample,selected_rate:rate,postage_label:{id:'pl_testsample00000001',label_file_type:'image/png',label_size:'4x6',label_url:labelUrl}};
const png=pngImage({inches:6});
const pin='824691';

async function fixture(t,{dpi=203,configurePrinter=true,quoteResult=sample,labelResult=bought,buyRate=rate.id,labelPng=png,downloadFails=false,printError,rateGate,practice}={}){
  const selected={...readyPrinter,dpi,driverName:`ZDesigner ZD421-${dpi}dpi ZPL`};
  const store=createMemoryStore({settings:{...settings,flatFee:'3.00'},managerPinHash:await hashPin(pin),easypost:{apiKey:liveKey,environment:'production',carrierAccounts:{ups:'ca_isolatedtest00001'},resaleConfirmed:true},...(configurePrinter?{shipping:{...shipping,dpi,verifiedAt:undefined}}:{})});
  const clock={value:Date.now()},now=()=>clock.value,security=createSecurity({store,now}),shipmentStore=createMemoryShipmentStore([], {now}),calls=[],prints=[];
  let failedDownload=false;
  const fetchImpl=async(input,init)=>{
    const url=new URL(input),method=init.method;
    calls.push(method+' '+url.pathname);
    assert.equal(init.redirect,'error');
    if(url.href===labelUrl){
      assert.equal(init.headers?.Authorization,undefined);
      if(downloadFails&&!failedDownload){failedDownload=true;return new Response(null,{status:503});}
      return new Response(labelPng,{headers:{'Content-Type':'image/png'}});
    }
    assert.equal(url.origin,'https://api.easypost.com');
    assert.equal(init.headers.Authorization,'Basic '+Buffer.from(testKey+':').toString('base64'));
    if(url.pathname==='/v2/shipments'){
      assert.equal(method,'POST');
      const {shipment}=JSON.parse(init.body);
      assert.deepEqual(shipment.parcel,{weight:16,length:10,width:8,height:6});
      assert.equal(shipment.carrier_accounts,undefined);
      assert.equal(shipment.from_address.name,'Sample Shipping Desk');
      assert.equal(shipment.options.label_format,'PNG');
      if(rateGate)await rateGate;
      return Response.json(quoteResult);
    }
    if(url.pathname==='/v2/shipments/'+shipmentId+'/buy'){
      assert.equal(method,'POST');
      assert.deepEqual(JSON.parse(init.body),{rate:{id:buyRate}});
      return Response.json(labelResult);
    }
    assert.equal(url.pathname,'/v2/shipments/'+shipmentId);
    assert.equal(method,'GET');
    return Response.json(labelResult);
  };
  const printer={
    listPrinters:async()=>[selected],
    printZpl:async(request,options)=>{
      options.assertCurrent();
      prints.push({request,options});
      if(printError)throw printError;
      return {status:'queued',windowsJobId:91};
    },
  };
  const api=createApi({store,security,shipmentStore,fetchImpl,printer,now,practice});
  const server=await createAppServer({store,security,apiHandler:api});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await api.close();});
  const origin='http://127.0.0.1:'+server.address().port;
  const browser=async()=>{
    let cookie='',csrf='';
    const request=async(route,payload,method=payload===undefined?'GET':'POST',headers={})=>{
      const response=await fetch(origin+route,{method,headers:{cookie,...(method==='GET'?{}:{origin,'content-type':'application/json','x-csrf-token':csrf}),...headers},...(method==='GET'?{}:{body:JSON.stringify(payload)})});
      if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];
      const body=await response.json();
      if(body.csrfToken)csrf=body.csrfToken;
      return {status:response.status,body,cache:response.headers.get('cache-control')};
    };
    await request('/api/session');
    const unlock=async()=>assert.equal((await request('/api/unlock',{pin})).status,200);
    return {request,unlock};
  };
  return {store,clock,shipmentStore,calls,prints,browser};
}

for(const dpi of [203,300])test(`test quotes, label and one local Zebra spool at ${dpi} DPI leave store data unchanged`,async t=>{
  const f=await fixture(t,{dpi});
  const {request,unlock}=await f.browser();
  await unlock();
  const before=f.store.read();
  const result=await request(path+'rates',{apiKey:testKey});
  assert.equal(result.status,200,JSON.stringify(result.body));
  assert.equal(result.cache,'no-store');
  assert.equal(result.body.markupPercent,'20');
  assert.deepEqual(result.body.quotes.map(({carrier,serviceName,baseCents,markupCents,totalCents})=>({carrier,serviceName,baseCents,markupCents,totalCents})),[
    {carrier:'USPS',serviceName:'Ground Advantage',baseCents:665,markupCents:133,totalCents:798},
    {carrier:'FedEx',serviceName:'Ground',baseCents:1298,markupCents:260,totalCents:1558},
  ]);
  assert.doesNotMatch(JSON.stringify(result.body),/EZTK|rate_testsample|shp_testsample/);
  const {runId,quotes}=result.body;
  const selected={runId,quoteId:quotes[0].id};
  assert.equal((await request('/api/shipments/prepare',{quoteId:selected.quoteId})).status>=400,true);
  assert.equal((await request(path+'label',{runId,quoteId:randomUUID()})).status,400);
  assert.equal((await request(path+'label',selected)).body.status,'ready');
  const preview=await request(path+'preview/'+runId);
  assert.equal(preview.status,200);
  assert.equal(preview.cache,'no-store');
  assert.equal(preview.body.kind,'test');
  assert.equal(Buffer.from(preview.body.image,'base64').readUInt32BE(16),384);
  assert.equal((await request(path+'label',selected)).body.status,'ready');
  assert.equal((await request(path+'print',{runId})).status,400);
  const print={runId,confirmed:true};
  assert.deepEqual((await request(path+'print',print)).body,{status:'queued',windowsJobId:91});
  assert.deepEqual((await request(path+'print',print)).body,{status:'queued',windowsJobId:91});
  assert.equal(f.prints.length,1);
  const {request:spooled,options}=f.prints[0];
  assert.equal(spooled.printerName,readyPrinter.name);
  assert.equal(options.operation.sourceKind,'test');
  assert.equal(options.expectedPrinter.dpi,dpi);
  const zpl=Buffer.from(spooled.dataBase64,'base64').toString('ascii');
  assert.match(zpl,new RegExp('\\^PW'+4*dpi+'\\b'));
  assert.match(zpl,new RegExp('\\^LL'+6*dpi+'\\b'));
  assert.match(zpl,/TEST ONLY - NOT POSTAGE/);
  assert.deepEqual(f.calls,['POST /v2/shipments','POST /v2/shipments/'+shipmentId+'/buy','GET '+new URL(labelUrl).pathname]);
  assert.deepEqual(f.store.read(),before);
  assert.deepEqual(await f.shipmentStore.listAll(),[]);
});

test('owner, CSRF, strict Test key and original browser session are required',async t=>{
  const f=await fixture(t);
  const a=await f.browser(),b=await f.browser();
  assert.equal((await a.request(path+'rates',{apiKey:testKey})).status,401);
  await a.unlock();
  assert.equal((await a.request(path+'rates',{apiKey:testKey},'POST',{'x-csrf-token':'bad'})).status,403);
  const rejected=await a.request(path+'rates',{apiKey:liveKey});
  assert.equal(rejected.body.code,'EASYPOST_TEST_KEY_REQUIRED');
  assert.doesNotMatch(JSON.stringify(rejected.body),/EZAK/);
  assert.equal(f.calls.length,0);
  const {runId,quotes}=((await a.request(path+'rates',{apiKey:testKey})).body);
  const selected={runId,quoteId:quotes[0].id};
  await b.unlock();
  assert.equal((await b.request(path+'label',selected)).body.code,'EASYPOST_TEST_EXPIRED');
  assert.equal((await a.request(path+'run',{runId},'DELETE')).body.ended,true);
  assert.equal((await a.request(path+'label',selected)).body.code,'EASYPOST_TEST_EXPIRED');
  assert.equal(f.calls.length,1);
});

test('unexpected EasyPost production shipment and untrusted label host are blocked',async t=>{
  const production=await fixture(t,{quoteResult:{...sample,mode:'production'}});
  const a=await production.browser();
  await a.unlock();
  assert.equal((await a.request(path+'rates',{apiKey:testKey})).body.code,'EASYPOST_TEST_UNCONFIRMED');
  assert.equal(production.calls.length,1);
  const tampered=await fixture(t,{labelResult:{...bought,postage_label:{...bought.postage_label,label_url:'https://attacker.example/sample.png'}}});
  const b=await tampered.browser();
  await b.unlock();
  const {runId,quotes}=((await b.request(path+'rates',{apiKey:testKey})).body);
  assert.equal((await b.request(path+'label',{runId,quoteId:quotes[0].id})).body.code,'EASYPOST_TEST_LABEL_UNCONFIRMED');
  assert.equal(tampered.calls.length,2);
  assert.equal(tampered.prints.length,0);
});

test('a matching UPS 4 × 7 test image fits the 4 × 6 Zebra, with no allowance for unrelated rates or carriers',async t=>{
  const ups={...rate,carrier:'UPSDAP',service:'Ground'};
  const upsLabel={...bought.postage_label,label_size:'4x7'};
  const f=await fixture(t,{dpi:300,quoteResult:{...sample,rates:[ups]},labelResult:{...bought,selected_rate:ups,postage_label:upsLabel},labelPng:pngImage({inches:7})});
  const {request,unlock}=await f.browser();
  await unlock();
  const {runId,quotes}=((await request(path+'rates',{apiKey:testKey})).body);
  assert.equal(quotes[0].carrier,'UPS');
  assert.equal((await request(path+'label',{runId,quoteId:quotes[0].id})).body.status,'ready');
  assert.equal((await request(path+'print',{runId,confirmed:true})).body.status,'queued');
  const zpl=Buffer.from(f.prints[0].request.dataBase64,'base64').toString('ascii');
  assert.match(zpl,/\^PW1200\b/);
  assert.match(zpl,/\^LL1800\b/);
  assert.match(zpl,/TEST ONLY - NOT POSTAGE/);

  for(const [labelResult,code] of [
    [{...bought,postage_label:upsLabel},'EASYPOST_TEST_LABEL_SIZE'],
    [{...bought,selected_rate:fedex},'EASYPOST_TEST_RATE_UNCONFIRMED'],
  ]){
    const blocked=await fixture(t,{labelResult});
    const b=await blocked.browser();
    await b.unlock();
    const {runId,quotes}=((await b.request(path+'rates',{apiKey:testKey})).body);
    assert.equal((await b.request(path+'label',{runId,quoteId:quotes[0].id})).body.code,code);
    assert.equal(blocked.calls.length,2);
  }
});

test('label download retry reads only the same test shipment and missing Zebra keeps the test printable',async t=>{
  const f=await fixture(t,{downloadFails:true,configurePrinter:false});
  const {request,unlock}=await f.browser();
  await unlock();
  const {runId,quotes,printer}=((await request(path+'rates',{apiKey:testKey})).body);
  assert.equal(printer,null);
  const selected={runId,quoteId:quotes[0].id};
  assert.equal((await request(path+'label',selected)).body.code,'EASYPOST_TEST_LABEL_UNAVAILABLE');
  assert.equal((await request(path+'label',{runId,quoteId:quotes[1].id})).body.code,'EASYPOST_TEST_QUOTE_CHANGED');
  assert.equal((await request(path+'label',selected)).body.status,'ready');
  const print={runId,confirmed:true};
  assert.equal((await request(path+'print',print)).body.code,'EASYPOST_TEST_PRINTER_REQUIRED');
  assert.equal(f.prints.length,0);
  await f.store.update(value=>{value.shipping=shipping;});
  assert.equal((await request(path+'print',print)).body.status,'queued');
  assert.equal(f.calls.filter(call=>call.endsWith('/buy')).length,1);
  assert.equal(f.calls.filter(call=>call==='GET /v2/shipments/'+shipmentId).length,1);
});

test('ambiguous Zebra queue result blocks resubmission for the same test',async t=>{
  const f=await fixture(t,{printError:new Error('Synthetic print response interrupted')});
  const {request,unlock}=await f.browser();
  await unlock();
  const {runId,quotes}=((await request(path+'rates',{apiKey:testKey})).body);
  await request(path+'label',{runId,quoteId:quotes[0].id});
  const print={runId,confirmed:true};
  assert.equal((await request(path+'print',print)).body.code,'EASYPOST_TEST_PRINT_UNKNOWN');
  assert.equal((await request(path+'print',print)).body.code,'EASYPOST_TEST_PRINT_UNKNOWN');
  assert.equal(f.prints.length,1);
});

test('expired test, changed owner lease and Practice prevent new EasyPost actions',async t=>{
  const f=await fixture(t);
  const {request,unlock}=await f.browser();
  await unlock();
  const {runId,quotes}=((await request(path+'rates',{apiKey:testKey})).body);
  f.clock.value+=15*60*1000+1;
  await unlock();
  assert.equal((await request(path+'label',{runId,quoteId:quotes[0].id})).body.code,'EASYPOST_TEST_EXPIRED');
  assert.equal(f.calls.length,1);
  const practice=await fixture(t,{practice:{active:true}});
  const p=await practice.browser();
  await p.unlock();
  assert.equal((await p.request(path+'rates',{apiKey:testKey})).body.code,'EASYPOST_TEST_PRACTICE');
  assert.equal(practice.calls.length,0);
});

test('locking the owner during a rate request discards its original test',async t=>{
  let finish;
  const rateGate=new Promise(resolve=>{finish=resolve;});
  const f=await fixture(t,{rateGate});
  const {request,unlock}=await f.browser();
  await unlock();
  const requestRates=request(path+'rates',{apiKey:testKey});
  try{
    await oncePoll(()=>f.calls.length===1);
    assert.equal((await request('/api/lock',{})).status,200);
  }finally{finish();}
  assert.equal((await requestRates).status,401);
  assert.equal(f.calls.length,1);
});

async function oncePoll(check){
  for(let i=0;i<100;i++){
    if(check())return;
    await new Promise(resolve=>setTimeout(resolve,10));
  }
  assert.fail('The expected synthetic provider call was not made.');
}

test('test objects do not enter the shared write journal; physical print retains write fencing',()=>{
  for(const [method,action] of [['GET','status'],['POST','rates'],['POST','label'],['DELETE','run']])assert.deepEqual(continuityRequestEffects(method,path+action),{capture:false,recordIntent:false});
  assert.deepEqual(continuityRequestEffects('POST',path+'print'),{capture:true,recordIntent:true});
});
