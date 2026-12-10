import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createDhlAutoSync} from '../browser-helper/dhl-auto-sync.mjs';

const event=()=>({listeners:[],addListener(fn){this.listeners.push(fn);},emit(...args){for(const fn of this.listeners)fn(...args);}});
const tab={id:7,url:'https://mydhl.express.dhl/us/en/shipment.html#/rate-and-quote#delivery-options'};
const packages=[{weightLb:2.2,weightOz:0,length:10.08,width:5.55,height:5.47}];
const quote={origin:{countryName:'United States',postalCode:'95814',city:'Sacramento'},destination:{countryName:'United States',postalCode:'10001',city:'New York'},shipDate:'2026-10-21',goodsValueUSD:'50.00',shipmentProtection:false,scope:'shipment',packageCount:1,pricingBasis:'website',candidates:[{serviceName:'DHL EXPRESS DOMESTIC',baseAmountUSD:'104.73',evidenceText:'DHL EXPRESS DOMESTIC · Whole shipment total 104.73 USD for 1 box.'}]};
const flush=()=>new Promise(resolve=>setTimeout(resolve,20));
function fixture({oldApp=false}={}){
  let state={protocolVersion:oldApp?1:2,comparisonReady:!oldApp,connections:[],draftId:'draft-a',lease:null},number=0;const calls=[],scripts=[],onConnect=event(),onUpdated=event(),onRemoved=event();
  const api={runtime:{id:'extension-a',onConnect},tabs:{query:async()=>[{id:10,url:'http://127.0.0.1:4173/'}],onUpdated,onRemoved},scripting:{executeScript:async request=>{scripts.push(request);return [{documentId:'document-a',result:request.args?.[0]?.mode==='watch'?{watching:true}:request.args?.[0]?.mode==='install'?{installed:true}:{packages}}];}}};
  const requestAt=async(id,path,payload)=>{calls.push({id,path,payload});if(path.endsWith('/start')){const lease={id:'lease-'+(++number),draftId:state.draftId,carrier:'dhl',expiresAt:601000,...(!oldApp&&payload.includeRates?{includeRates:true,comparison:true}:{})};state={...state,lease,connections:[{carrier:'dhl',lease,pending:null}]};}if(path.endsWith('/stop')&&payload.leaseId===state.lease?.id)state={...state,lease:null,connections:[]};return structuredClone(state);};
  const controller=createDhlAutoSync({requestAt,chromeApi:api,now:()=>1000});
  const connect=()=>{const port={name:'shipsimple-dhl-box-sync-v1',sender:{id:'extension-a',tab,documentId:'document-a'},onMessage:event(),onDisconnect:event(),disconnected:false,postMessage(){},disconnect(){if(this.disconnected)return;this.disconnected=true;this.onDisconnect.emit();}};onConnect.emit(port);return port;};
  return{controller,calls,scripts,connect,onUpdated,get state(){return state;}};
}

test('price copying requires a separate explicit lease opt-in and installs only isolated readers',async()=>{
  const run=fixture(),started=await run.controller.start(tab,{includeRates:true});
  assert.equal(started.autoStatus.includeRates,true);assert.deepEqual(run.calls[1].payload,{draftId:'draft-a',includeRates:true,comparison:true});
  assert.deepEqual(run.scripts[0].args,[{mode:'install'}]);assert.equal(run.scripts[1].func.name,'readDhlQuoteDetails');assert.ok(run.scripts.every(script=>script.world==='ISOLATED'));
  const port=run.connect();port.onMessage.emit({type:'capture',state:'quote',leaseId:run.state.lease.id,draftId:run.state.draftId,sequence:1,carrier:'dhl',pageUrl:tab.url,packages,quote,unrelated:'DO NOT COPY'});await flush();
  const capture=run.calls.find(call=>call.path.endsWith('/capture'));assert.equal(capture.payload.state,'quote');assert.deepEqual(capture.payload.quote,quote);assert.doesNotMatch(JSON.stringify(capture),/unrelated|DO NOT COPY/);
});

test('box-only consent cannot silently transport prices and price opt-out issues a fresh lease',async()=>{
  const run=fixture();await run.controller.start(tab);let port=run.connect(),old=run.state.lease.id;
  port.onMessage.emit({type:'capture',state:'quote',leaseId:old,draftId:run.state.draftId,sequence:1,carrier:'dhl',pageUrl:tab.url,packages,quote});await flush();assert.equal(port.disconnected,true);assert.equal(run.calls.filter(call=>call.path.endsWith('/capture')).length,0);
  await run.controller.start(tab,{includeRates:true});port=run.connect();old=run.state.lease.id;await run.controller.start(tab,{includeRates:false});assert.equal(port.disconnected,true);assert.notEqual(run.state.lease.id,old);assert.equal(run.state.lease.includeRates,undefined);assert.equal(run.scripts.at(-1).func.name,'readDhlPackageDetails');
});

test('approved same-document package/result hashes preserve price consent; other routes and reloads stop it',async()=>{
  const run=fixture();await run.controller.start(tab,{includeRates:true});const port=run.connect();
  run.onUpdated.emit(7,{url:tab.url.replace('delivery-options','shipment-type')});await flush();assert.equal(port.disconnected,false);
  run.onUpdated.emit(7,{url:tab.url});await flush();assert.equal(port.disconnected,false);
  run.onUpdated.emit(7,{url:tab.url.replace('delivery-options','address-details')});await flush();assert.equal(port.disconnected,true);
  const reload=fixture();await reload.controller.start(tab,{includeRates:true});const reloaded=reload.connect();reload.onUpdated.emit(7,{status:'loading',url:tab.url});await flush();assert.equal(reloaded.disconnected,true);
});

test('unsupported old app cannot leave a price-enabled helper lease behind',async()=>{
  const run=fixture({oldApp:true});await assert.rejects(run.controller.start(tab,{includeRates:true}),/Update the local ShipSimple app/);assert.equal(run.state.lease,null);assert.equal(run.scripts.length,0);assert.equal(run.calls.filter(call=>call.path.endsWith('/start')).length,0);
});

test('competing price-mode changes cannot create overlapping active leases',async()=>{
  const run=fixture();await run.controller.start(tab);const first=run.controller.start(tab,{includeRates:true});await assert.rejects(run.controller.start(tab,{includeRates:true}),/already starting/);await first;
  assert.equal(run.calls.filter(call=>call.path.endsWith('/start')).length,2);assert.equal((await run.controller.status(tab)).autoStatus.includeRates,true);
});

test('DHL quote reader performs no navigation, submit, network, credential or hidden model access',async()=>{
  const source=await readFile(new URL('../browser-helper/dhl-quote-import.mjs',import.meta.url),'utf8');
  assert.doesNotMatch(source,/^\s*import /m);assert.doesNotMatch(source,/\.click\(|\.submit\(|requestSubmit\(|\bfetch\(|dispatchEvent\(|\.cookie\b|localStorage|sessionStorage|angular\.|\.scope\(|\.value\s*=|document\.body|\.innerHTML|outerHTML|data-tracking|\.getAttribute\('ng-/);
});
