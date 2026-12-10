import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createDhlAutoSync} from '../browser-helper/dhl-auto-sync.mjs';

const carriers=['dhl','fedex','ups','usps'];
const urls={dhl:'https://mydhl.express.dhl/us/en/shipment.html#/rate-and-quote#delivery-options',fedex:'https://www.fedex.com/en-us/online/rating.html',ups:'https://www.ups.com/ship/guest',usps:'https://cns.usps.com/labelInformation.shtml'};
const tabs=Object.fromEntries(carriers.map((carrier,index)=>[carrier,{id:7+index,url:urls[carrier]}]));
const boxes=[{weightLb:2.2,weightOz:0,length:11,width:6,height:6},{weightLb:4,weightOz:0,length:12,width:8,height:7}];
const event=()=>({listeners:[],addListener(fn){this.listeners.push(fn);},emit(...args){for(const fn of this.listeners)fn(...args);}});
const flush=()=>new Promise(resolve=>setTimeout(resolve,25));

function fixture({protocolVersion=2,comparisonReady=true,delayStart}={}){
  let clock=1000,counterIds=[20],number=0,state={protocolVersion,comparisonReady,draftId:'draft-a',connections:[],lease:null,pending:null};
  const calls=[],scripts=[],onConnect=event(),onUpdated=event(),onRemoved=event();
  const chromeApi={runtime:{id:'helper',onConnect},tabs:{query:async()=>counterIds.map(id=>({id,url:'http://127.0.0.1:4173/'})).concat({id:50,url:'http://127.0.0.1:4173/customer-display.html'}),onUpdated,onRemoved},scripting:{executeScript:async request=>{scripts.push(request);return [{documentId:'document-'+request.target.tabId,result:request.args?.[0]?.mode==='watch'?{watching:true}:{packages:boxes}}];}}};
  const latest=()=>{const last=state.connections.at(-1);state.lease=last?.lease||null;state.pending=last?.pending||null;};
  const requestAt=async(id,path,payload)=>{
    calls.push({id,path,payload});
    if(path.endsWith('/start')){
      if(delayStart)await delayStart(payload);
      const carrier=payload.carrier||'dhl';
      state.connections=payload.comparison?state.connections.filter(item=>item.lease.comparison&&item.carrier!==carrier):[];
      const lease={id:'lease-'+(++number),draftId:state.draftId,carrier,expiresAt:601000,...(payload.includeRates?{includeRates:true}:{}) ,...(payload.comparison?{comparison:true}:{})};
      state.connections.push({carrier,lease,pending:null});latest();
    }
    if(path.endsWith('/stop')){state.connections=state.connections.filter(item=>item.lease.id!==payload.leaseId||item.lease.draftId!==payload.draftId);latest();}
    if(path.endsWith('/capture')){const connection=state.connections.find(item=>item.lease.id===payload.leaseId&&item.lease.draftId===payload.draftId);if(connection)connection.pending=structuredClone(payload);latest();}
    return structuredClone(state);
  };
  const controller=createDhlAutoSync({requestAt,chromeApi,now:()=>clock});
  const connect=(carrier,extra={})=>{const port={name:carrier==='dhl'?'shipsimple-dhl-box-sync-v1':'shipsimple-carrier-quote-sync-v1',sender:{id:'helper',tab:tabs[carrier],documentId:'document-'+tabs[carrier].id,...extra},onMessage:event(),onDisconnect:event(),sent:[],disconnected:false,postMessage(value){this.sent.push(value);},disconnect(){if(this.disconnected)return;this.disconnected=true;this.onDisconnect.emit();}};onConnect.emit(port);return port;};
  const capture=(carrier,sequence=1,extra={})=>{const lease=state.connections.find(item=>item.carrier===carrier)?.lease;return {type:'capture',state:'quote',leaseId:lease?.id,draftId:'draft-a',sequence,carrier,pageUrl:urls[carrier],packages:boxes,quote:{scope:'shipment',packageCount:2,candidates:[{serviceName:carrier+' service',baseAmountUSD:'52.29'}]},...extra};};
  const startAll=()=>Promise.all(carriers.map(carrier=>controller.start(tabs[carrier],{includeRates:true})));
  return {controller,calls,scripts,connect,capture,startAll,onUpdated,onRemoved,get state(){return state;},set state(value){state=value;},setClock(value){clock=value;},setCounter(ids){counterIds=ids;}};
}

test('all four explicit carrier starts coexist and status lists all four current connections',async()=>{
  const run=fixture();await run.startAll();
  assert.equal(run.state.connections.length,4);
  for(const carrier of carriers){const status=(await run.controller.status(tabs[carrier])).autoStatus;assert.equal(status.enabled,true);assert.equal(status.includeRates,true);assert.equal(status.otherTabActive,false);assert.deepEqual(status.connectedCarriers,carriers);}
  assert.ok(run.calls.filter(call=>call.path.endsWith('/start')).every(call=>call.payload.comparison===true&&call.payload.includeRates===true));
  assert.equal(run.scripts.length,8);assert.ok(run.scripts.every(script=>script.world==='ISOLATED'));
});

test('four document ports forward independent sequences and complete unequal multi-box totals',async()=>{
  const run=fixture();await run.startAll();const ports=Object.fromEntries(carriers.map(carrier=>[carrier,run.connect(carrier)]));
  assert.ok(Object.values(ports).every(port=>!port.disconnected));
  for(const carrier of carriers)ports[carrier].onMessage.emit(run.capture(carrier,1,{password:'PRIVATE',cookie:'SECRET'}));
  await flush();const captures=run.calls.filter(call=>call.path.endsWith('/capture'));
  assert.equal(captures.length,4);assert.deepEqual(new Set(captures.map(call=>call.payload.carrier)),new Set(carriers));
  assert.ok(captures.every(call=>call.payload.sequence===1&&call.payload.packages.length===2&&call.payload.packages[1].weightLb===4&&call.payload.quote.candidates[0].baseAmountUSD==='52.29'));
  assert.doesNotMatch(JSON.stringify(captures),/PRIVATE|SECRET|password|cookie/);
  assert.ok(Object.values(ports).every(port=>!port.disconnected),'Older connections remain valid while the top-level legacy lease points to USPS');
});

test('stopping one carrier keeps the other three ports and leases alive',async()=>{
  const run=fixture();await run.startAll();const ports=Object.fromEntries(carriers.map(carrier=>[carrier,run.connect(carrier)]));
  await run.controller.stop(tabs.fedex);assert.equal(ports.fedex.disconnected,true);assert.deepEqual(run.state.connections.map(item=>item.carrier),['dhl','ups','usps']);
  for(const carrier of ['dhl','ups','usps']){assert.equal(ports[carrier].disconnected,false);ports[carrier].onMessage.emit(run.capture(carrier));}
  await flush();assert.equal(run.calls.filter(call=>call.path.endsWith('/capture')).length,3);
});

test('carrier reload, navigation, port loss and malformed capture each stop only their carrier',async()=>{
  for(const kind of ['reload','navigation','disconnect','malformed']){
    const run=fixture();await run.startAll();const ports=Object.fromEntries(carriers.map(carrier=>[carrier,run.connect(carrier)]));
    if(kind==='reload')run.onUpdated.emit(tabs.dhl.id,{status:'loading'});
    if(kind==='navigation')run.onUpdated.emit(tabs.dhl.id,{url:'https://mydhl.express.dhl/us/en/shipment.html#/payment'});
    if(kind==='disconnect')ports.dhl.disconnect();
    if(kind==='malformed')ports.dhl.onMessage.emit(run.capture('dhl',1,{carrier:'fedex',pageUrl:urls.fedex}));
    await flush();assert.equal(ports.dhl.disconnected,true,kind);assert.equal(run.state.connections.length,3,kind);assert.ok(['fedex','ups','usps'].every(carrier=>!ports[carrier].disconnected),kind);
  }
});

test('same carrier cannot be taken over by a second tab while other carriers can connect',async()=>{
  const run=fixture();await run.controller.start(tabs.dhl,{includeRates:true});await run.controller.start(tabs.fedex,{includeRates:true});
  await assert.rejects(run.controller.start({...tabs.dhl,id:70},{includeRates:true}),/another DHL tab/);
  await assert.rejects(run.controller.stop({...tabs.dhl,id:70}),/where it was started/);
  const status=(await run.controller.status({...tabs.dhl,id:70})).autoStatus;assert.equal(status.enabled,false);assert.equal(status.otherTabActive,true);assert.deepEqual(status.connectedCarriers,['dhl','fedex']);
});

test('counter reload or closure stops all four without retargeting a different counter',async()=>{
  for(const kind of ['reload','closed']){
    const run=fixture();await run.startAll();const ports=carriers.map(carrier=>run.connect(carrier));
    if(kind==='reload')run.onUpdated.emit(20,{status:'loading'});else run.onRemoved.emit(20);
    await flush();assert.ok(ports.every(port=>port.disconnected));assert.equal(run.state.connections.length,0);assert.ok(run.calls.every(call=>call.id===20));
  }
});

test('new customer or duplicate counter tabs revoke all automatic bindings',async()=>{
  for(const kind of ['customer','duplicate']){
    const run=fixture();await run.startAll();const ports=carriers.map(carrier=>run.connect(carrier));
    if(kind==='customer')run.state={protocolVersion:2,draftId:'draft-b',connections:[],lease:null};else run.setCounter([20,21]);
    assert.equal((await run.controller.status(tabs.dhl)).autoStatus.enabled,false);assert.ok(ports.every(port=>port.disconnected));
    assert.ok(run.calls.filter(call=>call.path.endsWith('/stop')).every(call=>call.payload.draftId==='draft-a'));
  }
});

test('wrong carrier, document and extension ports cannot attach to any of four bindings',async()=>{
  const run=fixture();await run.startAll();
  for(const carrier of carriers)for(const extra of [{id:'other-helper'},{documentId:'document-stale'},{tab:{...tabs[carrier],id:100}},{tab:{...tabs[carrier],url:'https://example.com/'}}])assert.equal(run.connect(carrier,extra).disconnected,true);
  assert.equal(run.calls.filter(call=>call.path.endsWith('/capture')).length,0);assert.equal(run.state.connections.length,4);
});

test('box-only downgrade never silently revokes other connected carriers',async()=>{
  const run=fixture();await run.startAll();const ports=Object.fromEntries(carriers.map(carrier=>[carrier,run.connect(carrier)]));
  await assert.rejects(run.controller.start(tabs.dhl,{includeRates:false}),/Keep automatic prices on/);
  assert.equal(run.state.connections.length,4);assert.ok(Object.values(ports).every(port=>!port.disconnected));assert.equal((await run.controller.status(tabs.dhl)).autoStatus.includeRates,true);
});

test('first comparison connection retires legacy box copying before preserving common shipment boxes',async()=>{
  const run=fixture();await run.controller.start(tabs.dhl);const legacy=run.connect('dhl');
  await run.controller.start(tabs.fedex,{includeRates:true});assert.equal(legacy.disconnected,true);assert.deepEqual(run.state.connections.map(item=>item.carrier),['fedex']);
  const stop=run.calls.findIndex(call=>call.path.endsWith('/stop')),priceStart=run.calls.findIndex(call=>call.path.endsWith('/start')&&call.payload.comparison);assert.ok(stop>=0&&stop<priceStart);
  assert.deepEqual((await run.controller.status(tabs.dhl)).autoStatus.connectedCarriers,['fedex']);
});

test('a single expired carrier does not remove newer comparison connections',async()=>{
  const run=fixture();await run.startAll();const ports=Object.fromEntries(carriers.map(carrier=>[carrier,run.connect(carrier)]));run.state.connections[0].lease.expiresAt=1500;run.setClock(2000);
  const status=(await run.controller.status(tabs.usps)).autoStatus;assert.equal(ports.dhl.disconnected,true);assert.equal(status.enabled,true);assert.deepEqual(status.connectedCarriers,['fedex','ups','usps']);
});

test('counter document changing during a slow start cancels only the issued lease',async()=>{
  let release;const gate=new Promise(resolve=>{release=resolve;}),run=fixture({delayStart:()=>gate});
  const started=run.controller.start(tabs.dhl,{includeRates:true});await flush();run.onUpdated.emit(20,{status:'loading'});release();await assert.rejects(started,/tab changed/);
  assert.equal(run.state.connections.length,0);assert.equal(run.scripts.length,0);assert.equal((await run.controller.status(tabs.dhl)).autoStatus.enabled,false);
});

test('protocol one cannot start a comparison or disturb any preexisting backend connection',async()=>{
  const run=fixture({protocolVersion:1});await assert.rejects(run.controller.start(tabs.dhl,{includeRates:true}),/Update the local ShipSimple app/);
  assert.equal(run.calls.filter(call=>call.path.endsWith('/start')).length,0);assert.equal(run.scripts.length,0);
});

test('protocol two with an old counter UI refuses comparison without disturbing legacy box copying',async()=>{
  for(const readiness of [false,undefined])for(const targetCarrier of ['dhl','fedex']){
    const run=fixture();run.state.comparisonReady=readiness;
    await run.controller.start(tabs.dhl);const legacy=run.connect('dhl'),before=structuredClone(run.state),scriptCount=run.scripts.length,callCount=run.calls.length;
    await assert.rejects(run.controller.start(tabs[targetCarrier],{includeRates:true}),/Reload the ShipSimple counter tab before comparing carriers together/);
    assert.deepEqual(run.state,before);assert.equal(legacy.disconnected,false);assert.equal(run.scripts.length,scriptCount);
    assert.ok(run.calls.slice(callCount).every(call=>call.path.endsWith('/status')),'No start, stop, capture, or injection is issued before the UI capability is confirmed');
    assert.equal((await run.controller.status(tabs.dhl)).autoStatus.enabled,true);
  }
});

test('comparison readiness is checked on every current-lease update',async()=>{
  const run=fixture();await run.startAll();const ports=Object.fromEntries(carriers.map(carrier=>[carrier,run.connect(carrier)]));
  run.state.comparisonReady=false;ports.dhl.onMessage.emit(run.capture('dhl'));await flush();
  assert.equal(ports.dhl.disconnected,true);assert.equal(run.calls.filter(call=>call.path.endsWith('/capture')).length,0);
});

test('helper keeps the existing least-privilege extension permissions',async()=>{
  const manifest=JSON.parse(await readFile(new URL('../browser-helper/manifest.json',import.meta.url),'utf8'));
  assert.deepEqual(manifest.permissions,['activeTab','scripting']);assert.deepEqual(manifest.host_permissions,['http://127.0.0.1:4173/*']);
});
