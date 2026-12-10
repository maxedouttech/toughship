import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {createQuoteRunner,safeQuoteUrl} from '../browser-helper/quote-runner.mjs';
import {validQuoteEntryAction,validQuoteRunnerCheck,publicQuoteEntryStatus,isCounterUrl,ENTER_ONCE_ORIGINS,quoteEntryOrigins} from '../browser-helper/quote-entry-protocol.mjs';

const planId='a'.repeat(48),draftId='ffffffff-ffff-4fff-8fff-ffffffffffff',requestId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',carriers=['dhl','fedex','ups','usps'];
const urls={dhl:'https://mydhl.express.dhl/us/en/home.html#/rate-and-quote#shipment-type',fedex:'https://www.fedex.com/en-us/online/rating.html',ups:'https://www.ups.com/ship/basic',usps:'https://cns.usps.com/labelInformation.shtml'};
const event=()=>({listeners:[],addListener(listener){this.listeners.push(listener);},emit(...args){for(const listener of this.listeners)listener(...args);}});
const settle=async()=>{for(let i=0;i<50;i++)await new Promise(resolve=>setImmediate(resolve));};
function fixture({grant=true,grantedOrigins,count=2,unsupported=[],adapterMessages={},duplicates=[],absent=[],stale=[],noQuote=[],dhlFillProgress=0,dhlFinalizeWaits=0,dhlFinalizeAttention=false,beforeScript,beforePlan,afterPermission,afterFill,afterSubmit}={}){
  const onUpdated=event(),onRemoved=event(),calls=[],scripts=[],stops=[],starts=[],created=[],permissionChecks=[],submitted=new Set(),filled=new Set();let time=1000,valid=true,permissions=grant;
  const tabs=new Map([[10,{id:10,url:'http://127.0.0.1:4173/',status:'complete'}],...carriers.filter(carrier=>!absent.includes(carrier)).map((carrier,index)=>[index+20,{id:index+20,url:urls[carrier],status:'complete'}])]);
  for(const carrier of duplicates)tabs.set(50+carriers.indexOf(carrier),{id:50+carriers.indexOf(carrier),url:urls[carrier],status:'complete'});
  const plan={id:planId,draftId,snapshotId:'b'.repeat(48),packageCount:count,createdAt:1000,expiresAt:601000,shipment:{originPostalCode:'95324',destinationPostalCode:'68134',recipientContact:{name:'PRIVATE CUSTOMER',phone:'PRIVATE PHONE'},packages:Array.from({length:count},(_,i)=>({sequenceNumber:i+1,weightLb:i+2,weightOz:0,length:i+11,width:i+6,height:i+5}))}};
  const quote=carrier=>({carrier,pageUrl:urls[carrier],packages:structuredClone(plan.shipment.packages),quote:{candidates:[{serviceName:'PRIVATE SERVICE',baseAmountUSD:'52.29'}]}});
  const state={protocolVersion:2,comparisonReady:true,draftId,connections:[]};
  const requestAt=async(id,path)=>{calls.push({id,path});assert.equal(id,10);if(path.includes('quote-entry')){await beforePlan?.();if(!valid)throw Error('PRIVATE BACKEND ERROR');return structuredClone(plan);}return structuredClone(state);};
  const autoSync={stop:async tab=>{stops.push(tab.id);return {ok:true};},start:async(tab,options)=>{const carrier=carriers.find(id=>urls[id]===tab.url);starts.push({tab:tab.id,carrier,options});state.connections.push({carrier,lease:{id:carrier},pending:{state:'quote',carrier,packageCount:count}});return {ok:true,autoStatus:{enabled:true}};},receipt:async()=>null};
  const chromeApi={permissions:{contains:async options=>{assert.ok(options.origins.length>0&&options.origins.every(origin=>ENTER_ONCE_ORIGINS.includes(origin)));permissionChecks.push(options.origins);afterPermission?.({invalidate(){valid=false;}});return permissions&&(!grantedOrigins||options.origins.every(origin=>grantedOrigins.includes(origin)));}},tabs:{onUpdated,onRemoved,query:async query=>{if(typeof query.url==='string')return [...tabs.values()].filter(tab=>tab.url.startsWith(query.url.replace('*','')));return [...tabs.values()].filter(tab=>query.url.some(pattern=>tab.url.startsWith(pattern.replace('*',''))));},get:async id=>{if(!tabs.has(id))throw Error('closed');return {...tabs.get(id)};},create:async options=>{created.push(options);const id=100+created.length,tab={id,url:options.url,status:'complete'};tabs.set(id,tab);return tab;}},scripting:{executeScript:async request=>{
    const tab=tabs.get(request.target.tabId),documentId=tab.documentId||'doc-'+tab.id,carrier=carriers.find(id=>tab.url===urls[id])||carriers.find(id=>safeQuoteUrl(tab.url,id));if(request.target.documentIds)assert.equal(request.target.documentIds[0],documentId,'scripts stay bound to the current exact carrier document');scripts.push({carrier,request,planReads:calls.filter(call=>call.path.includes('quote-entry')).length});await beforeScript?.({carrier,request,invalidate(){valid=false;},onUpdated,tabs});
    if(request.args?.[1]?.phase==='fill'){
      if(carrier==='dhl'&&dhlFillProgress-->0)return [{documentId,result:{state:'progress',stage:'address-details',complete:false}}];
      filled.add(carrier);afterFill?.({carrier,invalidate(){valid=false;},onUpdated,tabs});
      return [{documentId,result:unsupported.includes(carrier)?{state:'needs_attention',complete:false,message:adapterMessages[carrier]}:{state:'filled',complete:true}}];
    }
    if(request.args?.[1]?.phase==='submit'){
      submitted.add(carrier);afterSubmit?.({carrier,invalidate(){valid=false;},onUpdated,tabs});
      return [{documentId,result:{state:'waiting',complete:true,submitted:true}}];
    }
    if(request.args?.[1]?.phase==='finalize')return [{documentId,result:dhlFinalizeAttention?{state:'needs_attention',complete:false,message:'Check the shipping date in ShipSimple.'}:dhlFinalizeWaits-->0?{state:'waiting',stage:'delivery-options',complete:false}:{state:'filled',stage:'delivery-options',complete:true}}];
    return [{documentId,result:(submitted.has(carrier)&&!noQuote.includes(carrier)||stale.includes(carrier))?quote(carrier):{error:'Not ready'}}];
  }}};
  const runner=createQuoteRunner({requestAt,autoSync,chromeApi,now:()=>time,sleep:async()=>{time+=10;await new Promise(resolve=>setImmediate(resolve));},uuid:()=>requestId,maxWaitMs:100,stepDelay:10});
  return {runner,calls,scripts,stops,starts,created,permissionChecks,tabs,onUpdated,onRemoved,plan,state,filled,submitted,invalidate(){valid=false;},permissions(value){permissions=value;},advance(ms){time+=ms;}};
}
const start=(run,carrier)=>run.runner.start({action:'quote-all-start',requestId,planId,draftId,...(carrier?{carrier}:{})},10);

test('automatic quotes require the original register even with customer-facing screens open', async () => {
  const local = 'http://127.0.0.1:4173';
  const run = fixture();
  run.tabs.set(70, {id:70, url:local + '/customer-display.html'});
  run.tabs.set(71, {id:71, url:local + '/kiosk.html'});
  assert.equal((await start(run, 'ups')).ok, true);
  await settle();
  assert.equal(run.starts.length, 1);
  for (const extraRegister of [false, true]) {
    const other = fixture();
    other.tabs.set(70, {id:70, url:local + '/kiosk.html'});
    if (extraRegister) other.tabs.set(71, {id:71, url:local + '/index.html'});
    else other.tabs.delete(10);
    assert.equal((await start(other, 'ups')).ok, false);
    assert.equal(other.calls.length, 0);
    assert.equal(other.scripts.length, 0);
  }
});

test('all four quote forms run concurrently for unequal boxes, then strict captures prove copied',async()=>{
  const run=fixture(),started=await start(run);assert.equal(started.ok,true);assert.equal(started.status.phase,'running');await settle();
  const status=(await run.runner.status(10)).status;assert.equal(status.phase,'finished');assert.equal(status.permissionsReady,true);assert.equal(status.helperVersion,'0.9.1');assert.deepEqual(status.carriers.map(item=>item.state),Array(4).fill('copied'));
  assert.equal(run.starts.length,4);assert.equal(run.submitted.size,4);assert.ok(run.scripts.filter(item=>item.request.args?.[1]).every(item=>item.request.world==='ISOLATED'));
  for(const carrier of carriers){const mutation=run.scripts.filter(item=>item.carrier===carrier&&item.request.args?.[1]);assert.deepEqual(mutation.map(item=>item.request.args[1].phase),carrier==='dhl'?['fill','submit','finalize']:['fill','submit']);assert.ok(mutation[1].planReads>mutation[0].planReads);assert.deepEqual(mutation[0].request.args[0].packages,run.plan.shipment.packages);assert.equal(mutation[1].request.target.documentIds[0],mutation[0].request.target.documentIds?.[0]||'doc-'+mutation[0].request.target.tabId);}
  assert.doesNotMatch(JSON.stringify(status),/PRIVATE|originPostalCode|destinationPostalCode|recipientContact|baseAmount|pageUrl|snapshotId|draftId|planId/);
});
test('missing optional permissions opens or mutates no carrier and keeps manual access available',async()=>{const run=fixture({grant:false}),result=await start(run);assert.equal(result.ok,false);assert.equal(result.status.phase,'setup_needed');assert.equal(run.calls.length,0);assert.equal(run.scripts.length,0);assert.equal(run.created.length,0);assert.equal(run.starts.length,0);});
test('DHL-only requests use only its website permission and never inspect or modify another carrier tab',async()=>{
  const run=fixture({grantedOrigins:quoteEntryOrigins('dhl')});
  const ping=await run.runner.status(10,'dhl');assert.equal(ping.status.permissionsReady,true);assert.equal(ping.status.carriers[0].state,'waiting');assert.ok(ping.status.carriers.slice(1).every(row=>row.state==='stopped'&&row.message==='Not selected for this request.'));
  assert.equal((await start(run,'dhl')).ok,true);await settle();const status=(await run.runner.status(10,'dhl')).status;
  assert.equal(status.phase,'finished');assert.equal(status.carriers[0].state,'copied');assert.ok(status.carriers.slice(1).every(row=>row.state==='stopped'&&row.message==='Not selected for this request.'));
  assert.deepEqual([...run.submitted],['dhl']);assert.deepEqual(run.starts.map(item=>item.carrier),['dhl']);assert.ok(run.scripts.every(item=>item.carrier==='dhl'));assert.ok(run.permissionChecks.every(origins=>origins.length===1&&origins[0]===ENTER_ONCE_ORIGINS[0]));
  const allView=await run.runner.status(10);assert.equal(allView.status.permissionsReady,false);assert.equal(allView.status.phase,'finished','checking all-carrier setup cannot stop a DHL-only run');
});
test('scoped carrier starts create only that official tab and reject invalid scope without page access',async()=>{
  const run=fixture({absent:carriers,grantedOrigins:quoteEntryOrigins('dhl')});assert.equal((await start(run,'dhl')).ok,true);await settle();assert.equal(run.created.length,1);assert.equal(new URL(run.created[0].url).hostname,'mydhl.express.dhl');assert.ok(run.scripts.every(item=>item.carrier==='dhl'));
  const invalid=fixture();assert.equal((await start(invalid,'other')).ok,false);assert.equal(invalid.scripts.length,0);assert.equal(invalid.created.length,0);assert.equal(invalid.permissionChecks.length,0);
});
test('DHL progresses through its quote wizard, submits once and finalizes shipping date before collection',async()=>{
  const run=fixture({dhlFillProgress:2,dhlFinalizeWaits:2});await start(run,'dhl');await settle();assert.equal((await run.runner.status(10,'dhl')).status.carriers[0].state,'copied');
  const phases=run.scripts.filter(item=>item.request.args?.[1]).map(item=>item.request.args[1].phase);assert.deepEqual(phases,['fill','fill','fill','submit','finalize','finalize','finalize']);assert.equal(run.starts.length,1);assert.deepEqual([...run.submitted],['dhl']);
  const mutations=run.scripts.filter(item=>item.request.args?.[1]);assert.ok(mutations.every((item,index)=>index===0||item.planReads>mutations[index-1].planReads),'every wizard/date step gets a new exact plan read');
});
test('DHL unready wizard or shipping date cannot loop indefinitely or report a copied quote',async()=>{
  for(const options of [{dhlFillProgress:100},{dhlFinalizeWaits:100},{dhlFinalizeAttention:true}]){
    const run=fixture(options);await start(run,'dhl');await settle();const row=(await run.runner.status(10,'dhl')).status.carriers[0];assert.equal(row.state,'needs_attention');assert.equal(run.starts.length,0);assert.ok(run.scripts.filter(item=>item.request.args?.[1]).length<=24);assert.ok(run.scripts.filter(item=>item.request.args?.[1]?.phase==='submit').length<=1);
  }
});
test('DHL owned quote navigation binds the new exact document before the next guarded write',async()=>{
  let changed=false;const run=fixture({dhlFillProgress:1,beforeScript:({carrier,request,onUpdated,tabs})=>{if(!changed&&carrier==='dhl'&&request.args?.[1]?.phase==='fill'){changed=true;tabs.get(20).documentId='new-dhl-document';onUpdated.emit(20,{status:'loading'});}}});
  await start(run,'dhl');await settle();assert.equal((await run.runner.status(10,'dhl')).status.carriers[0].state,'copied');const writes=run.scripts.filter(item=>item.request.args?.[1]);assert.equal(writes[0].request.target.documentIds[0],'doc-20');assert.ok(writes.slice(1).every(item=>item.request.target.documentIds[0]==='new-dhl-document'));
});
test('the two-minute carrier workflow deadline prevents another write or quote submit',async()=>{
  let run;run=fixture({afterFill:()=>run.advance(120001)});await start(run,'dhl');await settle();assert.equal(run.submitted.size,0);assert.equal(run.starts.length,0);assert.equal((await run.runner.status(10,'dhl')).status.carriers[0].state,'needs_attention');
});
test('multiple tabs for one carrier pause it without choosing an arbitrary account tab',async()=>{const run=fixture({duplicates:['ups']});await start(run);await settle();const status=(await run.runner.status(10)).status;assert.equal(status.carriers[2].state,'needs_attention');assert.match(status.carriers[2].message,/More than one UPS tab/);assert.ok(!run.scripts.some(item=>item.carrier==='ups'));assert.equal(run.starts.length,3);});
test('missing carrier tabs open official quote URLs without putting shipment details in URLs',async()=>{const run=fixture({absent:carriers});await start(run);await settle();assert.equal(run.created.length,4);for(const tab of run.created){assert.equal(tab.active,false);assert.ok(carriers.some(carrier=>safeQuoteUrl(tab.url,carrier))||tab.url==='https://cns.usps.com/');assert.doesNotMatch(tab.url,/95324|68134|PRIVATE/);}assert.equal((await run.runner.status(10)).status.carriers[3].state,'needs_attention');});
test('login, payment, spoof and unsupported paths are never quote automation targets',async()=>{for(const carrier of carriers){assert.equal(safeQuoteUrl(urls[carrier],carrier),true);assert.equal(safeQuoteUrl(urls[carrier]+'#/payment',carrier),false);assert.equal(safeQuoteUrl(urls[carrier].replace('https:','http:'),carrier),false);assert.equal(safeQuoteUrl('https://example.com/ship/basic',carrier),false);}assert.equal(safeQuoteUrl('https://www.fedex.com/login','fedex'),false);assert.equal(safeQuoteUrl('https://www.ups.com/ship/basic/payment','ups'),false);});
test('an unsupported single-box carrier form is not auto-repeated or multiplied for multiple boxes',async()=>{const run=fixture({unsupported:['usps']});await start(run);await settle();assert.equal((await run.runner.status(10)).status.carriers[3].state,'needs_attention');assert.ok(!run.submitted.has('usps'));assert.ok(!run.starts.some(item=>item.carrier==='usps'));assert.equal(run.scripts.filter(item=>item.carrier==='usps'&&item.request.args?.[1]?.phase==='fill').length,1);});
test('trusted adapter attention explains the exact next step while malformed messages use a safe fallback',async()=>{const run=fixture({unsupported:carriers,adapterMessages:{dhl:'Choose a valid shipping date in ShipSimple.',fedex:'bad\ntext',ups:'<script>',usps:'x'.repeat(241)}});await start(run);await settle();const status=(await run.runner.status(10)).status;assert.equal(status.carriers[0].message,'Choose a valid shipping date in ShipSimple.');assert.ok(status.carriers.slice(1).every(item=>item.message.includes('form needs a check')));});
test('stale visible quotes after fill cannot be submitted or copied as fresh quotes',async()=>{const run=fixture({stale:['fedex']});await start(run);await settle();const row=(await run.runner.status(10)).status.carriers[1];assert.equal(row.state,'needs_attention');assert.match(row.message,/earlier quote/);assert.ok(!run.submitted.has('fedex'));assert.ok(!run.starts.some(item=>item.carrier==='fedex'));});
test('shipment edits during filling prevent every later quote submission and stop the full run',async()=>{const run=fixture({afterFill:({invalidate})=>invalidate()});await start(run);await settle();assert.equal(run.submitted.size,0);assert.equal(run.starts.length,0);assert.equal((await run.runner.status(10)).status.phase,'stopped');});
test('plan invalidation during permission check is rechecked immediately before a carrier mutation',async()=>{let reads=0;const run=fixture({afterPermission:({invalidate})=>{if(++reads>1)invalidate();}});await start(run);await settle();assert.equal(run.scripts.length,0);assert.equal(run.submitted.size,0);});
test('counter reload cancels all workers and carrier navigation cancels only that carrier',async()=>{
  const run=fixture({afterFill:({carrier,onUpdated})=>{if(carrier==='fedex')onUpdated.emit(21,{url:'https://www.fedex.com/login'});}});await start(run);await settle();assert.ok(!run.submitted.has('fedex'));assert.equal((await run.runner.status(10)).status.carriers[1].state,'stopped');assert.equal(run.starts.length,3);
  const second=fixture({afterFill:({onUpdated})=>onUpdated.emit(10,{status:'loading'})});await start(second);await settle();assert.equal(second.submitted.size,0);assert.equal((await second.runner.status(10)).status.phase,'stopped');
});
test('fresh quotes time out safely with no repeated submit or fake copied status',async()=>{const run=fixture({noQuote:['ups']});await start(run);await settle();const status=(await run.runner.status(10)).status;assert.equal(status.carriers[2].state,'needs_attention');assert.equal(run.scripts.filter(item=>item.carrier==='ups'&&item.request.args?.[1]?.phase==='submit').length,1);assert.ok(!run.starts.some(item=>item.carrier==='ups'));});
test('explicit stop, removed tabs, permission revocation and expiry stop readers and cannot resume',async()=>{
  const run=fixture();await start(run);await settle();run.onRemoved.emit(21);await settle();assert.equal((await run.runner.status(10)).status.carriers[1].state,'stopped');await run.runner.stop(10);assert.equal((await run.runner.status(10)).status.phase,'stopped');assert.equal(run.starts.length,4);
  const revoked=fixture();await start(revoked);await settle();revoked.permissions(false);assert.equal((await revoked.runner.status(10)).status.phase,'stopped');
  const expired=fixture();await start(expired);await settle();expired.advance(600001);assert.equal((await expired.runner.status(10)).status.phase,'stopped');
});
test('a run cannot retarget another counter or start against an old draft/protocol',async()=>{const run=fixture();assert.equal((await run.runner.start({planId,draftId:'other'},10)).ok,false);assert.equal(run.scripts.length,0);run.state.protocolVersion=1;assert.equal((await start(run)).ok,false);assert.equal(run.scripts.length,0);const second=fixture();await start(second);assert.equal((await second.runner.stop(999)).ok,false);assert.equal((await second.runner.status(999)).ok,false);await settle();assert.equal(second.starts.length,4);});
test('stop, counter reload or close during a pending start prevents its late plan response from opening tabs',async()=>{
  for(const cancel of [run=>run.runner.stop(10),run=>run.onUpdated.emit(10,{status:'loading'}),run=>run.onRemoved.emit(10)]){
    let release,started=false;const blocked=new Promise(resolve=>{release=resolve;}),run=fixture({absent:carriers,beforePlan:async()=>{if(!started){started=true;await blocked;}}}),pending=start(run);
    while(!started)await new Promise(resolve=>setImmediate(resolve));await cancel(run);release();assert.equal((await pending).ok,false);await settle();assert.equal(run.created.length,0);assert.equal(run.scripts.length,0);assert.equal(run.starts.length,0);
    assert.equal((await start(run)).ok,true);await settle();assert.equal(run.created.length,4,'a later explicit retry can start cleanly');
  }
});
test('each private mutation guard is bound to exact run, carrier tab and document and rechecks the local plan',async()=>{
  let release,waiting=false;const blocked=new Promise(resolve=>{release=resolve;}),run=fixture({beforeScript:async({carrier,request})=>{if(carrier==='fedex'&&request.args?.[1]?.phase==='fill'){waiting=true;await blocked;}}});
  await start(run);while(!waiting)await new Promise(resolve=>setImmediate(resolve));const message={action:'quote-runner-check',runId:requestId,carrier:'fedex'},sender={frameId:0,documentId:'doc-21',url:urls.fedex,tab:{id:21,url:urls.fedex}},before=run.calls.length;
  assert.deepEqual(await run.runner.authorizeMutation(message,sender),{ok:true});assert.ok(run.calls.length>before,'approval must perform a new live plan read');
  for(const bad of [{...sender,documentId:'old'}, {...sender,frameId:1}, {...sender,tab:{id:22,url:urls.fedex}}, {...sender,url:'https://www.fedex.com/login'}])assert.deepEqual(await run.runner.authorizeMutation(message,bad),{ok:false});
  assert.deepEqual(await run.runner.authorizeMutation({...message,runId:draftId},sender),{ok:false});assert.deepEqual(await run.runner.authorizeMutation({...message,carrier:'ups'},sender),{ok:false});run.invalidate();assert.deepEqual(await run.runner.authorizeMutation(message,sender),{ok:false});release();await settle();assert.ok(!run.submitted.has('fedex'));assert.equal((await run.runner.status(10)).status.phase,'stopped');
});
test('exact-loopback protocol rejects extra fields, spoof roots, reused types and malformed identifiers',()=>{
  assert.equal(isCounterUrl('http://127.0.0.1:4173/'),true);for(const url of ['https://127.0.0.1:4173/','http://localhost:4173/','http://127.0.0.1:4174/','http://127.0.0.1:4173/api/helper/package','http://user@127.0.0.1:4173/'])assert.equal(isCounterUrl(url),false,url);
  const valid={action:'quote-all-start',requestId,planId,draftId};assert.equal(validQuoteEntryAction(valid),true);for(const changed of [{password:'PRIVATE'}, {shipment:{}},{planId:'x'},{draftId:'not-a-uuid'},{requestId:'not-a-uuid'},{action:'website-fill'}])assert.equal(validQuoteEntryAction({...valid,...changed}),false);assert.equal(validQuoteEntryAction({action:'quote-all-ping',requestId}),true);assert.equal(validQuoteEntryAction({action:'quote-all-ping',requestId,planId}),false);
  const check={action:'quote-runner-check',runId:requestId,carrier:'fedex'};assert.equal(validQuoteRunnerCheck(check),true);for(const change of [{shipment:{}},{carrier:'other'},{runId:'bad'},{action:'auto-start'}])assert.equal(validQuoteRunnerCheck({...check,...change}),false);
});
test('carrier scope is optional only on start, ping and status, and uses exact official origin subsets',()=>{
  for(const carrier of carriers){
    for(const message of [{action:'quote-all-start',requestId,planId,draftId},{action:'quote-all-ping',requestId},{action:'quote-all-status',requestId}])assert.equal(validQuoteEntryAction({...message,carrier}),true);
    assert.equal(validQuoteEntryAction({action:'quote-all-stop',requestId,carrier}),false);
    const expected={dhl:[ENTER_ONCE_ORIGINS[0]],fedex:[ENTER_ONCE_ORIGINS[1]],ups:ENTER_ONCE_ORIGINS.slice(2,4),usps:ENTER_ONCE_ORIGINS.slice(4,6)};assert.deepEqual(quoteEntryOrigins(carrier),expected[carrier]);
  }
  for(const carrier of [undefined,null,'all','DHL','https://example.com/*','__proto__',{},[]])assert.equal(validQuoteEntryAction({action:'quote-all-ping',requestId,carrier}),false);
  assert.deepEqual(quoteEntryOrigins('other'),[]);assert.deepEqual(quoteEntryOrigins(),[...ENTER_ONCE_ORIGINS]);
});
test('public progress strips every internal identifier, price and shipment field',()=>{const input={helperVersion:'0.9.1',permissionsReady:true,runId:requestId,phase:'running',expiresAt:99,shipment:{private:true},carriers:carriers.map(carrier=>({carrier,state:'waiting',message:'Waiting.',baseAmountUSD:'25',pageUrl:'PRIVATE'}))};const output=publicQuoteEntryStatus(input);assert.doesNotMatch(JSON.stringify(output),/shipment|baseAmount|PRIVATE|pageUrl/);assert.equal(publicQuoteEntryStatus({...input,carriers:[...input.carriers].reverse()}),null);assert.equal(publicQuoteEntryStatus({...input,carriers:input.carriers.map(item=>({...item,message:'bad\ntext'}))}),null);});
test('loopback content bridge accepts only exact sender, origin, identifiers and public response fields',async()=>{
  const source=await readFile(new URL('../browser-helper/counter-bridge.js',import.meta.url),'utf8'),listeners=[],sent=[],out=[];const window={addEventListener:(name,fn)=>listeners.push(fn),postMessage:(data,origin)=>out.push({data,origin})};
  vm.runInNewContext(source,{location:{origin:'http://127.0.0.1:4173',pathname:'/'},window,chrome:{runtime:{sendMessage:async message=>{sent.push(message);return {ok:true,status:{helperVersion:'0.9.1',permissionsReady:true,runId:requestId,phase:'running',expiresAt:99,shipment:'PRIVATE',carriers:carriers.map(carrier=>({carrier,state:'waiting',message:'Waiting.',private:'PRIVATE'}))},message:'Ready.',private:'PRIVATE'};}}}});
  const message={source:'shipsimple-counter',type:'quote-entry-start',requestId,planId,draftId},emit=(data=message,extra={})=>listeners[0]({source:window,origin:'http://127.0.0.1:4173',data,...extra});
  await emit(message,{origin:'https://example.com'});await emit(message,{source:{}});await emit({...message,shipment:{private:true}});await emit({...message,requestId:'bad'});assert.equal(sent.length,0);
  await emit();await emit();assert.equal(sent.length,1);assert.equal(sent[0].action,'quote-all-start');assert.equal(out.length,1);assert.equal(out[0].origin,'http://127.0.0.1:4173');assert.equal(out[0].data.requestId,requestId);assert.doesNotMatch(JSON.stringify(out),/PRIVATE|shipment|pageUrl|baseAmount/);
});
test('loopback content bridge forwards an explicit single carrier but rejects unsupported or stop scopes',async()=>{
  const source=await readFile(new URL('../browser-helper/counter-bridge.js',import.meta.url),'utf8'),listeners=[],sent=[];const window={addEventListener:(name,fn)=>listeners.push(fn),postMessage:()=>{}};
  vm.runInNewContext(source,{location:{origin:'http://127.0.0.1:4173',pathname:'/'},window,chrome:{runtime:{sendMessage:async message=>{sent.push(message);return {ok:true};}}}});
  const emit=data=>listeners[0]({source:window,origin:'http://127.0.0.1:4173',data}),base={source:'shipsimple-counter',type:'quote-entry-ping',requestId};
  for(const carrier of [undefined,null,'all','DHL','__proto__'])await emit({...base,carrier});await emit({...base,type:'quote-entry-stop',carrier:'dhl'});assert.equal(sent.length,0);
  await emit({...base,carrier:'dhl'});assert.equal(sent.length,1);assert.equal(sent[0].carrier,'dhl');assert.equal(sent[0].action,'quote-all-ping');assert.deepEqual(Object.keys(sent[0]).sort(),['action','carrier','requestId']);
});
test('manifest makes all carrier access optional and installs only a local counter bridge',async()=>{const manifest=JSON.parse(await readFile(new URL('../browser-helper/manifest.json',import.meta.url),'utf8'));assert.equal(manifest.version,'0.9.1');assert.deepEqual(manifest.permissions,['activeTab','scripting']);assert.deepEqual(manifest.host_permissions,['http://127.0.0.1:4173/*']);assert.deepEqual(manifest.optional_host_permissions,[...ENTER_ONCE_ORIGINS]);assert.deepEqual(manifest.content_scripts,[{matches:['http://127.0.0.1:4173/*'],js:['counter-bridge.js'],run_at:'document_idle'}]);});
test('background accepts quote-entry messages only from its own exact local top-level content script',async()=>{
  const listeners=[],calls=[];globalThis.chrome={runtime:{id:'helper',onConnect:event(),onMessage:{addListener:fn=>listeners.push(fn)}},permissions:{contains:async()=>false},tabs:{onUpdated:event(),onRemoved:event(),query:async()=>{calls.push('tabs');return [];}}};
  try{
    await import('../browser-helper/background.mjs?entry-sender-test='+Date.now());const sender={id:'helper',url:'http://127.0.0.1:4173/',tab:{id:10,url:'http://127.0.0.1:4173/'},frameId:0},message={action:'quote-all-ping',requestId};
    for(const bad of [{...sender,id:'other'}, {...sender,tab:undefined}, {...sender,frameId:1}, {...sender,url:'https://www.fedex.com/'}, {...sender,tab:{id:10,url:'http://localhost:4173/'}}, {...sender,url:'http://127.0.0.1:4173/api/helper/package'}])assert.equal(listeners[0](message,bad,()=>assert.fail('invalid sender response')),false);
    assert.equal(listeners[0]({...message,shipment:{private:true}},sender,()=>assert.fail('extra payload response')),false);
    const result=await new Promise(resolve=>assert.equal(listeners[0](message,sender,resolve),true));assert.equal(result.status.phase,'setup_needed');assert.equal(result.status.helperVersion,'0.9.1');assert.equal(calls.length,0);
  }finally{delete globalThis.chrome;}
});
