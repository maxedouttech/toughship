import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parseRateBlocks} from '../browser-helper/rate-parser.mjs';
import {createTabBindings} from '../browser-helper/tab-bindings.mjs';
const all={scope:'shipment',packageCount:2},box={scope:'box',packageCount:2,packageSequenceNumber:2};
test('all-box parser accepts four carrier service totals only with explicit matching box count',()=>{
 for(const [carrier,name] of [['fedex','FedEx Ground'],['ups','UPS Ground'],['dhl','DHL EXPRESS WORLDWIDE'],['usps','USPS Ground Advantage']]){
  const rates=parseRateBlocks([name+' Shipment total for 2 packages USD 28.17'],carrier,all);assert.equal(rates.length,1);assert.equal(rates[0].scope,'shipment');assert.equal(rates[0].packageCount,2);assert.equal(rates[0].baseAmountUSD,'28.17');
 }
});
test('all-box parser refuses first-box totals, missing counts, contradictory counts, per-box pricing and currencies',()=>{
 for(const text of ['Final total USD 28.17','Shipment total USD 28.17','2 boxes USD 28.17','Shipment total for 3 packages USD 28.17','Shipment total for 2 packages Package count 3 USD 28.17','Box 1 total for 2 packages USD 28.17','Shipment total for 2 packages USD 28.17 per box','2 packages Shipment total CAD 28.17 USD 28.17','2 packages Shipment total USD 28.17 Surcharge $2.00','2 packages Shipment total $28.17']){
  assert.deepEqual(parseRateBlocks(['FedEx Ground '+text],'fedex',all),[],text);
 }
});
test('box parser records chosen sequence and refuses explicit combined or multi-package prices',()=>{
 const result=parseRateBlocks(['FedEx Ground Final total USD 8.50'],'fedex',box);assert.equal(result.length,1);assert.equal(result[0].scope,'box');assert.equal(result[0].packageSequenceNumber,2);assert.equal(result[0].packageCount,2);
 for(const value of ['Shipment total for 2 packages','Grand total','2 packages Total'])assert.deepEqual(parseRateBlocks(['FedEx Ground '+value+' USD 8.50'],'fedex',box),[]);
 assert.equal(parseRateBlocks(['FedEx Ground Shipment total for 1 package USD 8.50'],'fedex',box).length,1);
 assert.deepEqual(parseRateBlocks(['FedEx Ground USD 8.50'],'fedex',{...box,packageSequenceNumber:3}),[]);
});
test('signed or accounting amounts cannot turn negative prices into positive captured rates',()=>{
 for(const amount of ['-12.34 USD','−12.34 USD','(12.34 USD)','($12.34 USD)','USD -12.34','-USD 12.34','+12.34 USD'])assert.deepEqual(parseRateBlocks(['FedEx Ground Shipment total for 2 packages '+amount],'fedex',all),[],amount);
});
test('mixed explicit currency codes cannot be mistaken for an all-box USD quote',()=>{
 for(const amount of ['USD 12.34 JPY 12.34','CHF 12.34 USD 12.34','12.34 INR USD 12.34','USD 12.34 ¥12.34'])assert.deepEqual(parseRateBlocks(['FedEx Ground Shipment total for 2 packages '+amount],'fedex',all),[],amount);
});
test('tab bindings include selected scope and sequence, restore current target, and clear mismatched selections',()=>{
 let now=100;const bindings=createTabBindings({now:()=>now}),snapshot={snapshotId:'group-a',expiresAt:1000};
 bindings.bind(1,'usps',snapshot,{scope:'box',packageSequenceNumber:2});assert.deepEqual(bindings.current(1,'usps',snapshot),{scope:'box',packageSequenceNumber:2});assert.equal(bindings.require(1,'usps',snapshot,{scope:'box',packageSequenceNumber:2}).targetKey,'box:2');
 assert.throws(()=>bindings.require(1,'usps',snapshot,{scope:'box',packageSequenceNumber:1}),{code:'HELPER_TAB_TARGET_CHANGED'});assert.equal(bindings.current(1,'usps',snapshot),null);
 bindings.bind(1,'usps',snapshot);assert.deepEqual(bindings.current(1,'usps',snapshot),{scope:'shipment'});assert.throws(()=>bindings.require(1,'usps',snapshot,{scope:'box',packageSequenceNumber:1}),{code:'HELPER_TAB_TARGET_CHANGED'});
 bindings.bind(1,'usps',snapshot);assert.equal(bindings.current(1,'fedex',snapshot),null);now=1000;assert.equal(bindings.current(1,'usps',snapshot),null);
});
test('isolated-world functions stay self contained and never click, submit, fetch, or access credentials',async()=>{
 const text=await readFile(new URL('../browser-helper/page-tools.mjs',import.meta.url),'utf8');assert.doesNotMatch(text,/\.click\(|\.submit\(|requestSubmit\(|\bfetch\(|\.cookie\b|chrome\.cookies/);assert.doesNotMatch(text,/^\s*import /m);
});
test('background binds only complete grouped fills and passes exact target and coverage to capture',async()=>{
 const snapshot={snapshotId:'mock-group',expiresAt:Date.now()+600000,shipment:{customReturnAddress:true,packages:[{weightLb:'2'},{weightLb:'7'}]}},calls=[],listeners=[];
 const returnWarning='Enter/check store ship-from and customer return address separately on carrier website.';let complete=false;const coverage={packageCount:2,matchedSequenceNumbers:[2]};
 globalThis.chrome={tabs:{query:async query=>query.url?[{id:2,url:'http://127.0.0.1:4173/'}]:[{id:1,url:'https://cns.usps.com/label-manager'}],onRemoved:{addListener(){}}},scripting:{executeScript:async request=>{
  calls.push(request);
  if(request.world==='MAIN')return [{result:request.args[0]==='/api/helper/package'?snapshot:{message:'Captured'} }];
  return [{result:request.func.name==='fillQuoteFields'?{filled:['Box 2 weight'],complete,coverage,message:'Filled'}:{blocks:['USPS Ground Advantage Final total USD 8.50'],pageUrl:'https://cns.usps.com/label-manager',complete,coverage,message:returnWarning}}];
 }},runtime:{id:'mock-extension',onConnect:{addListener(){}},onMessage:{addListener(listener){listeners.push(listener);}}}};
 try{
  await import('../browser-helper/background.mjs?multi-test='+Date.now());const send=message=>new Promise(resolve=>listeners[0](message,{id:'mock-extension'},resolve));
  const first=await send({action:'fill',scope:'box',packageSequenceNumber:2});assert.equal(first.ok,false);assert.match(first.message,/Every selected box/);
  const unpaired=await send({action:'read',scope:'box',packageSequenceNumber:2});assert.equal(unpaired.ok,false);assert.match(unpaired.message,/Fill package details/);
  complete=true;assert.equal((await send({action:'fill',scope:'box',packageSequenceNumber:2})).ok,true);const status=await send({action:'status'});assert.deepEqual(status.status.activeTarget,{scope:'box',packageSequenceNumber:2});assert.equal(status.status.targets.length,3);
  const read=await send({action:'read',scope:'box',packageSequenceNumber:2});assert.equal(read.ok,true);assert.match(read.message,/Enter\/check store ship-from and customer return address separately/);assert.equal(calls.filter(call=>call.world==='ISOLATED').every(call=>call.args[0].customReturnAddress===true),true);
  const capture=calls.find(call=>call.world==='MAIN'&&call.args[0]==='/api/helper/capture').args[1];assert.equal(capture.scope,'box');assert.equal(capture.packageSequenceNumber,2);assert.deepEqual(capture.coverage,coverage);assert.equal(capture.candidates[0].packageSequenceNumber,2);
  assert.equal((await send({action:'read',scope:'shipment'})).ok,false);
 }finally{delete globalThis.chrome;}
});

test('new helper announces separate-sender capability before any carrier fields can be filled',async()=>{
 const listeners=[],requests=[],snapshot={snapshotId:'sender-capability',expiresAt:Date.now()+600000,shipment:{customReturnAddress:true,weightLb:'2'}};
 const originalFetch=globalThis.fetch,originalLocation=globalThis.location;let carrierExecutions=0;
 globalThis.location=new URL('http://127.0.0.1:4173/');
 globalThis.fetch=async(path,options)=>{
  requests.push({path,options});
  if(path==='/api/session')return new Response(JSON.stringify({csrfToken:'fixture-token'}),{headers:{'Content-Type':'application/json'}});
  if(path==='/api/helper/package?senderSafety=separate-v1')return new Response(JSON.stringify(snapshot),{headers:{'Content-Type':'application/json'}});
  return new Response(JSON.stringify({error:'Reload or update ShipSimple Carrier Helper to version 0.2.1.'}),{status:409,headers:{'Content-Type':'application/json'}});
 };
 globalThis.chrome={tabs:{query:async query=>query.url?[{id:2,url:'http://127.0.0.1:4173/'}]:[{id:1,url:'https://cns.usps.com/label-manager'}],onRemoved:{addListener(){}}},scripting:{executeScript:async request=>{
  if(request.world==='MAIN')return [{result:await request.func(...request.args)}];
  carrierExecutions++;assert.equal(request.args[0].customReturnAddress,true);
  return [{result:{filled:['Box 1 weight'],complete:true,message:'Enter/check store ship-from and customer return address separately on carrier website.'}}];
 }},runtime:{id:'sender-capability-extension',onConnect:{addListener(){}},onMessage:{addListener(listener){listeners.push(listener);}}}};
 try{
  await import('../browser-helper/background.mjs?sender-capability='+Date.now());const send=message=>new Promise(resolve=>listeners[0](message,{id:'sender-capability-extension'},resolve));
  assert.equal((await send({action:'fill'})).ok,true);assert.equal(carrierExecutions,1);
  assert.deepEqual(requests.map(request=>request.path),['/api/session','/api/helper/package?senderSafety=separate-v1']);
  assert.equal(requests[1].options.method,'GET');assert.equal(requests[1].options.body,undefined);
  // The tab can navigate after the tabs query but before the main-world script starts.
  globalThis.location = new URL('http://127.0.0.1:4173/customer-display.html');
  const changedPage = await send({action:'fill'});
  assert.equal(changedPage.ok, false);
  assert.match(changedPage.message, /Open the local ToughShip register/);
  assert.equal(requests.length, 2);
  assert.equal(carrierExecutions, 1);
 }finally{globalThis.fetch=originalFetch;if(originalLocation===undefined)delete globalThis.location;else globalThis.location=originalLocation;delete globalThis.chrome;}
});

