import test from 'node:test';
import assert from 'node:assert/strict';
import {createDhlAutoSync} from '../browser-helper/dhl-auto-sync.mjs';

const event=()=>({listeners:[],addListener(callback){this.listeners.push(callback);},emit(...args){for(const callback of this.listeners)callback(...args);}});
const tab={id:7,url:'https://mydhl.express.dhl/us/en/home.html#/shipment-type'};
const packages=[{weightLb:3,weightOz:0,length:10.08,width:5.55,height:5.47}];
const flush=()=>new Promise(resolve=>setTimeout(resolve,15));
function fixture(){
  let clock=1000,counterIds=[10],state={draftId:'draft-a',lease:null,pending:null},leaseNumber=0;
  const calls=[],scripts=[],onConnect=event(),onUpdated=event(),onRemoved=event();
  const api={runtime:{id:'extension-a',onConnect},tabs:{query:async()=>counterIds.map(id=>({id,url:'http://127.0.0.1:4173/'})).concat({id:50,url:'http://127.0.0.1:4173/customer-display.html'}),onUpdated,onRemoved},scripting:{executeScript:async request=>{scripts.push(request);return [{documentId:'document-a',result:request.args?.[0]?.mode==='watch'?{watching:true}:{packages}}];}}};
  const requestAt=async(id,path,payload)=>{calls.push({id,path,payload});if(path.endsWith('/start'))state={...state,lease:{id:'lease-'+(++leaseNumber),draftId:state.draftId,expiresAt:clock+600000,carrier:'dhl'}};if(path.endsWith('/stop')&&state.lease?.id===payload.leaseId)state={...state,lease:null};return structuredClone({...state,...(path.endsWith('/capture')?{accepted:true}:{})});};
  const controller=createDhlAutoSync({requestAt,chromeApi:api,now:()=>clock});
  const connect=(extra={})=>{const port={name:'shipsimple-dhl-box-sync-v1',sender:{id:'extension-a',tab:{...tab},documentId:'document-a',...extra},onMessage:event(),onDisconnect:event(),sent:[],disconnected:false,postMessage(value){this.sent.push(value);},disconnect(){if(this.disconnected)return;this.disconnected=true;this.onDisconnect.emit();}};onConnect.emit(port);return port;};
  return {controller,calls,scripts,connect,onUpdated,onRemoved,get state(){return state;},set state(value){state=value;},setCounter(ids){counterIds=ids;},setClock(value){clock=value;}};
}
const message=(state,sequence=1,extra={})=>({type:'capture',leaseId:state.lease.id,draftId:state.draftId,sequence,carrier:'dhl',pageUrl:'https://mydhl.express.dhl/us/en/home.html',packages,...extra});

test('auto consent is off by default and starts on one exact counter and DHL document',async()=>{
  const run=fixture();assert.equal((await run.controller.status(tab)).autoStatus.enabled,false);assert.equal(run.calls.length,0);
  const started=await run.controller.start(tab);assert.equal(started.autoStatus.enabled,true);assert.equal(run.calls[1].path,'/api/helper/box-sync/start');assert.deepEqual(run.calls[1].payload,{draftId:'draft-a'});
  assert.deepEqual(run.scripts[1].target,{tabId:7,documentIds:['document-a']});assert.deepEqual(run.scripts[1].args,[{mode:'watch',leaseId:'lease-1',draftId:'draft-a',expiresAt:601000}]);
});

test('auto port rejects other extensions, carrier tabs, and documents before any capture',async()=>{
  const run=fixture();await run.controller.start(tab);
  for(const sender of [{id:'wrong-extension'},{documentId:'new-document'},{tab:{id:8,url:tab.url}},{tab:{id:7,url:'https://www.fedex.com/ship'}}])assert.equal(run.connect(sender).disconnected,true);
  assert.equal(run.calls.some(call=>call.path.endsWith('/capture')),false);
  const port=run.connect();assert.equal(port.disconnected,false);port.onMessage.emit(message(run.state));await flush();assert.equal(run.calls.filter(call=>call.path.endsWith('/capture')).length,1);
});

test('serialized auto messages retain draft nonce, increasing sequence and only measurement payload',async()=>{
  const run=fixture();await run.controller.start(tab);const port=run.connect();
  port.onMessage.emit(message(run.state,2,{unrelated:'PRIVATE ADDRESS'}));port.onMessage.emit(message(run.state,1));port.onMessage.emit(message(run.state,3,{state:'incomplete'}));await flush();
  const captures=run.calls.filter(call=>call.path.endsWith('/capture'));assert.equal(captures.length,2);assert.equal(captures[0].id,10);assert.equal(captures[0].payload.sequence,2);assert.doesNotMatch(JSON.stringify(captures),/PRIVATE ADDRESS|unrelated/);
  assert.deepEqual(captures[1].payload,{leaseId:'lease-1',draftId:'draft-a',sequence:3,state:'incomplete'});
});

test('new customer, hold-revoked lease or expiry stops auto without retargeting the new draft',async()=>{
  for(const change of ['draft','lease','expiry']){
    const run=fixture();await run.controller.start(tab);const port=run.connect(),old=structuredClone(run.state);
    if(change==='draft')run.state={draftId:'draft-b',lease:null,pending:null};if(change==='lease')run.state={...run.state,lease:null};if(change==='expiry')run.setClock(601001);
    port.onMessage.emit({...message(old),type:'heartbeat'});await flush();assert.equal(port.disconnected,true);assert.equal((await run.controller.status(tab)).autoStatus.enabled,false);
    port.onMessage.emit(message(old,4));await flush();assert.equal(run.calls.filter(call=>call.path.endsWith('/capture')).length,0);
    assert.ok(run.calls.filter(call=>call.path.endsWith('/stop')).every(call=>call.payload.draftId==='draft-a'&&call.payload.leaseId==='lease-1'));
  }
});

test('closing/reloading the source document or exact counter stops the memory-only session',async()=>{
  for(const kind of ['carrier-reload','counter-reload','closed']){
    const run=fixture();await run.controller.start(tab);const port=run.connect();
    if(kind==='carrier-reload')run.onUpdated.emit(7,{status:'loading'});if(kind==='counter-reload')run.onUpdated.emit(10,{status:'loading'});if(kind==='closed')run.onRemoved.emit(7);
    await flush();assert.equal(port.disconnected,true);assert.equal((await run.controller.status(tab)).autoStatus.enabled,false);
  }
});

test('a different or duplicate counter tab cannot receive an automatic update',async()=>{
  for(const ids of [[11],[10,11],[]]){
    const run=fixture();await run.controller.start(tab);const port=run.connect(),old=structuredClone(run.state);run.setCounter(ids);port.onMessage.emit(message(old));await flush();assert.equal(port.disconnected,true);assert.equal(run.calls.filter(call=>call.path.endsWith('/capture')).length,0);assert.ok(run.calls.every(call=>call.id===10));
  }
});

test('stop and worker restart require a fresh explicit start instead of retaining consent',async()=>{
  const run=fixture();await run.controller.start(tab);const port=run.connect();await run.controller.stop(tab);assert.equal(port.disconnected,true);assert.equal((await run.controller.status(tab)).autoStatus.enabled,false);
  const restarted=fixture();assert.equal(restarted.connect().disconnected,true);assert.equal((await restarted.controller.status(tab)).autoStatus.enabled,false);
});

test('competing starts are blocked and another carrier tab cannot steal the active session',async()=>{
  const run=fixture(),first=run.controller.start(tab);await assert.rejects(run.controller.start(tab),/already starting/);await first;
  await assert.rejects(run.controller.start({...tab,id:8}),/another DHL tab/);await assert.rejects(run.controller.stop({...tab,id:8}),/where it was started/);assert.equal((await run.controller.status(tab)).autoStatus.enabled,true);
});

test('watcher heartbeat pings only its exact bound lease and leaves the ten-minute deadline unchanged',async()=>{
  const run=fixture();await run.controller.start(tab);const expiry=run.state.lease.expiresAt,port=run.connect();
  port.onMessage.emit({type:'heartbeat',leaseId:run.state.lease.id,draftId:run.state.draftId});await flush();
  const ping=run.calls.find(call=>call.path.endsWith('/ping'));assert.deepEqual(ping,{id:10,path:'/api/helper/box-sync/ping',payload:{leaseId:'lease-1',draftId:'draft-a'}});
  assert.equal(run.state.lease.expiresAt,expiry);assert.equal(run.calls.filter(call=>call.path.endsWith('/capture')).length,0);
});
