import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {websiteWorkflowStatus,readPurchasedConfirmation} from '../browser-helper/website-tools.mjs';

const hosts={ups:'www.ups.com',fedex:'www.fedex.com',dhl:'mydhl.express.dhl',usps:'cns.usps.com'};
const tracking={ups:['1Z999AA10123456784','1Z999AA10123456785'],fedex:['123456789012','123456789013'],dhl:['1234567890','1234567891'],usps:['9400111899560000000000','9400111899560000000001']};
const packet=(extra={})=>({workflowId:'paid-workflow-1',revision:1,carrier:'ups',phase:'review',packageCount:2,shippingMode:'separate',purchasedSequenceNumbers:[],shipment:{packages:[{weightLb:'2'},{weightLb:'7'}]},...extra});
const fixture=(carrier,blocks)=>({pageUrl:'https://'+hosts[carrier]+'/confirm?account=PRIVATE#token',blocks});

test('paid helper rejects carrier mismatch, invalid lifecycle and contradictory box counts',()=>{
  assert.throws(()=>websiteWorkflowStatus(packet(),'usps'),/confirm the customer payment/);
  for(const phase of ['draft','unpaid','purchased','purchase_unknown','printed','completed'])assert.throws(()=>websiteWorkflowStatus(packet({phase}),'ups'),/customer payment/);
  assert.throws(()=>websiteWorkflowStatus(packet({packageCount:3}),'ups'),/box count/);
  assert.throws(()=>websiteWorkflowStatus(packet({purchasedSequenceNumbers:[0]}),'ups'),/purchased box list/);
});

test('remaining separate boxes are explicit and USPS never defaults a multi-box purchase to a grouped form',()=>{
  const status=websiteWorkflowStatus(packet({phase:'ready_to_buy',purchasedSequenceNumbers:[1]}),'ups');
  assert.deepEqual(status.targets,[{scope:'box',packageSequenceNumber:2}]);
  assert.throws(()=>websiteWorkflowStatus(packet({purchasedSequenceNumbers:[1,2]}),'ups'),/already recorded as purchased/);
  assert.deepEqual(websiteWorkflowStatus(packet({carrier:'usps',shippingMode:null}),'usps').targets,[{scope:'box',packageSequenceNumber:1},{scope:'box',packageSequenceNumber:2}]);
  assert.deepEqual(websiteWorkflowStatus(packet({shippingMode:'together'}),'ups').targets,[{scope:'shipment'}]);
});

test('four carriers yield only labeled confirmation tracking and a single explicit USD total',()=>{
  for(const carrier of Object.keys(hosts)){
    const value=readPurchasedConfirmation({carrier,packageCount:1},fixture(carrier,['Shipment confirmation','Recipient PRIVATE NAME, 12 Private Lane','Tracking number: '+tracking[carrier][0],'Amount paid USD 12.34']));
    assert.deepEqual(value.trackingNumbers,[tracking[carrier][0]]);assert.equal(value.totalUSD,'12.34');
    assert.equal(value.pageUrl,'https://'+hosts[carrier]+'/confirm');
    assert.doesNotMatch(JSON.stringify(value),/PRIVATE|Private Lane|account=|token|Recipient/);
  }
});

test('quotes, unlabeled account numbers, spoof hosts and contradictory totals never become purchased data',()=>{
  for(const blocks of [['FedEx Ground USD 12.34','Tracking number: 123456789012'],['Shipment confirmed','Account number: 123456789012'],['Shipment confirmed','Reference: 123456789012']])assert.equal(readPurchasedConfirmation({carrier:'fedex',packageCount:1},fixture('fedex',blocks)).trackingNumbers.length,0);
  const bad=readPurchasedConfirmation({carrier:'fedex',packageCount:1},{pageUrl:'https://www.fedex.com.evil.example/confirm',blocks:['Shipment confirmed','Tracking number: 123456789012']});assert.match(bad.error,/official confirmation/);
  const total=readPurchasedConfirmation({carrier:'fedex',packageCount:1},fixture('fedex',['Shipment confirmed','Tracking number: 123456789012','Shipment total USD 12.34','Grand total USD 14.34']));assert.equal(total.totalUSD,undefined);
  const foreign=readPurchasedConfirmation({carrier:'fedex',packageCount:1},fixture('fedex',['Shipment confirmed','Tracking number: 123456789012','Shipment total CAD 12.34 USD 12.34']));assert.equal(foreign.totalUSD,undefined);
  for(const total of ['Shipment total - USD 12.34','Amount paid USD -12.34'])assert.equal(readPurchasedConfirmation({carrier:'fedex',packageCount:1},fixture('fedex',['Shipment confirmed','Tracking number: 123456789012',total])).totalUSD,undefined);
  assert.match(readPurchasedConfirmation({carrier:'fedex',packageCount:1},fixture('fedex',['Shipment confirmed','Tracking number: 123456789012','Label was voided'])).error,/void/);
});

test('grouped confirmation requires every exact box number and one tracking number per box',()=>{
  for(const carrier of Object.keys(hosts)){
    const result=readPurchasedConfirmation({carrier,packageCount:2},fixture(carrier,['Labels ready','Package 2 Tracking number: '+tracking[carrier][1],'Package 1 Tracking number: '+tracking[carrier][0],'Shipment total USD 30.00']));
    assert.deepEqual(result.trackingNumbers,tracking[carrier]);assert.equal(result.totalUSD,'30.00');
    for(const blocks of [['Labels ready','Tracking number: '+tracking[carrier][0]],['Labels ready','Tracking number: '+tracking[carrier][0],'Tracking number: '+tracking[carrier][1]],['Labels ready','Package 1 Tracking number: '+tracking[carrier][0],'Package 1 Tracking number: '+tracking[carrier][1]]])assert.equal(readPurchasedConfirmation({carrier,packageCount:2},fixture(carrier,blocks)).trackingNumbers.length,0);
  }
});

test('separate box confirmation allows one tracking candidate only and bounds long/untrusted text',()=>{
  const context={carrier:'usps',packageCount:2,target:{scope:'box',packageSequenceNumber:2}};
  assert.deepEqual(readPurchasedConfirmation(context,fixture('usps',['Label purchased','Tracking number: '+tracking.usps[1]])).trackingNumbers,[tracking.usps[1]]);
  assert.equal(readPurchasedConfirmation(context,fixture('usps',['Label purchased',...tracking.usps.map(number=>'Tracking number: '+number)])).trackingNumbers.length,0);
  assert.equal(readPurchasedConfirmation(context,fixture('usps',['Label purchased','Tracking number: '+tracking.usps[1]+'A'.repeat(1300)])).trackingNumbers.length,0);
});

test('guided isolated-world functions never click, submit, print, download, fetch, or read credentials',async()=>{
  const source=await readFile(new URL('../browser-helper/website-tools.mjs',import.meta.url),'utf8');
  assert.doesNotMatch(source,/\.click\(|\.submit\(|requestSubmit\(|\bfetch\(|\.print\(|chrome\.(?:downloads|cookies)|\.cookie\b/);
  assert.doesNotMatch(source,/^\s*import /m);
  const manifest=JSON.parse(await readFile(new URL('../browser-helper/manifest.json',import.meta.url),'utf8'));
  assert.equal(manifest.version,'0.9.1');assert.deepEqual(manifest.permissions,['activeTab','scripting']);assert.deepEqual(manifest.host_permissions,['http://127.0.0.1:4173/*']);
});

async function workerFixture({value=packet(),failPaid=false,race=false}={}){
  const listeners=[],calls=[];let reads=0;
  globalThis.chrome={tabs:{query:async query=>query.url?[{id:2,url:'http://127.0.0.1:4173/'}]:[{id:1,url:'https://www.ups.com/ship'}],onRemoved:{addListener(){}}},scripting:{executeScript:async request=>{
    calls.push(request);
    if(request.world==='MAIN'){
      if(request.args[0].includes('/helper?')){reads++;if(failPaid)throw Error('Confirm customer payment first.');return [{result:{...value,...(race&&reads>1?{revision:2}:{})}}];}
      return [{result:{workflow:{revision:2}}}];
    }
    const name=request.func.name;
    if(name==='checkWebsiteFillPage')return [{result:{ok:true}}];
    if(name==='readPurchasedConfirmation')return [{result:{pageUrl:'https://www.ups.com/confirmation',trackingNumbers:[tracking.ups[1]],totalUSD:'15.00',evidenceText:'Visible carrier confirmation.'}}];
    return [{result:{filled:['Box 2 weight'],complete:true,message:'Details filled.'}}];
  }},runtime:{id:'guided-fixture',onConnect:{addListener(){}},onMessage:{addListener(listener){listeners.push(listener);}}}};
  await import('../browser-helper/background.mjs?guided-test='+Date.now()+'-'+Math.random());
  return {calls,send:message=>new Promise(resolve=>listeners[0](message,{id:'guided-fixture'},resolve)),finish:()=>{delete globalThis.chrome;}};
}

test('background refuses carrier filling before durable payment confirmation or after packet mismatch',async()=>{
  const fixture=await workerFixture({failPaid:true});
  try{const result=await fixture.send({action:'website-fill',scope:'box',packageSequenceNumber:2});assert.equal(result.ok,false);assert.match(result.message,/customer payment/);assert.equal(fixture.calls.filter(call=>call.world==='ISOLATED').length,0);}finally{fixture.finish();}
  const mismatch=await workerFixture({value:packet({carrier:'usps'})});
  try{assert.equal((await mismatch.send({action:'website-fill',scope:'box',packageSequenceNumber:2})).ok,false);assert.equal(mismatch.calls.filter(call=>call.world==='ISOLATED').length,0);}finally{mismatch.finish();}
});

test('worker pairs exact paid box, sends candidates only, and prevents rebuying purchased boxes',async()=>{
  const fixture=await workerFixture({value:packet({phase:'ready_to_buy',purchasedSequenceNumbers:[1]})});
  try{
    assert.equal((await fixture.send({action:'website-read',scope:'box',packageSequenceNumber:2})).ok,false);
    assert.equal((await fixture.send({action:'website-fill',scope:'box',packageSequenceNumber:1})).ok,false);
    assert.equal((await fixture.send({action:'website-fill',scope:'box',packageSequenceNumber:2})).ok,true);
    const status=await fixture.send({action:'website-status'});assert.deepEqual(status.status.activeTarget,{scope:'box',packageSequenceNumber:2});
    assert.equal((await fixture.send({action:'website-read',scope:'box',packageSequenceNumber:2})).ok,true);
    const capture=fixture.calls.find(call=>call.world==='MAIN'&&call.args[0].endsWith('/capture'));
    assert.deepEqual(capture.args[1],{expectedRevision:1,carrier:'ups',scope:'box',packageSequenceNumber:2,pageUrl:'https://www.ups.com/confirmation',trackingNumbers:[tracking.ups[1]],totalUSD:'15.00',evidenceText:'Visible carrier confirmation.'});
    assert.equal(fixture.calls.some(call=>call.args?.[0]?.action==='purchase_box'||call.args?.[0]?.action==='purchase'),false);
    assert.equal(fixture.calls.find(call=>call.func.name==='fillQuoteFields').args[0].customReturnAddress,true);
  }finally{fixture.finish();}
});

test('paid workflow revision change during fill cannot leave a readable carrier pairing',async()=>{
  const fixture=await workerFixture({race:true});
  try{const result=await fixture.send({action:'website-fill',scope:'box',packageSequenceNumber:2});assert.equal(result.ok,false);assert.match(result.message,/changed while filling/);assert.equal((await fixture.send({action:'website-read',scope:'box',packageSequenceNumber:2})).ok,false);assert.equal(fixture.calls.some(call=>call.func.name==='readPurchasedConfirmation'),false);}finally{fixture.finish();}
});
