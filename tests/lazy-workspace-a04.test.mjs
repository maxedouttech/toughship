import test from 'node:test';
import assert from 'node:assert/strict';
import {createLazyWorkspace} from '../dist/lazy-workspace.mjs';
const deferred=()=>Promise.withResolvers(),tick=()=>new Promise(resolve=>setImmediate(resolve));
class Button{constructor(){this.attributes=new Map();}getAttribute(key){return this.attributes.get(key)??null;}setAttribute(key,value){this.attributes.set(key,String(value));}removeAttribute(key){this.attributes.delete(key);}closest(){return this;}}
class Document extends EventTarget{constructor(){super();this.body={dataset:{staffEntryRequired:'false'}};this.activeElement=new Button();}fire(type,values={}){const event=new Event(type);for(const[key,value]of Object.entries(values))Object.defineProperty(event,key,{value});this.dispatchEvent(event);}}
const state=()=>({manager:{configured:true,unlocked:true,expiresAt:Date.now()+60000,leaseId:'SYNTHETIC-lease',credentialEpoch:'SYNTHETIC-public-epoch'},staff:{enabled:true,signInRequired:false,ownerUnlocked:true,current:{id:'SYNTHETIC-A',name:'Synthetic A',role:'supervisor',signInKey:'SYNTHETIC-original-PIN',authVersion:1,expiresAt:Date.now()+60000},permissionPolicy:{revision:1},permissions:['counter','cost_view']},station:{id:'SYNTHETIC-register',deviceId:'SYNTHETIC-device',authGeneration:1},settings:{configured:true,origin:{postalCode:'95354'}}});
function fixture(options={}){const doc=new Document();let current=state(),loads=0,inits=0;const opens=[],errors=[],gate=deferred();const create=extra=>createLazyWorkspace({document:doc,name:'Synthetic tool',module:'./synthetic-tool.mjs',dialogId:'synthetic-dialog',getContext:()=>({state:current}),announce:text=>errors.push(text),importModule:async()=>{loads++;return gate.promise;},initialize:()=>{inits++;return {open:async value=>{opens.push(value);return 'opened';}};},...options,...extra});return{doc,gate,opens,errors,create,read:()=>current,write:s=>current=s,counts:()=>({loads,inits})};}
test('local loader retains one original controller and forwards existing options without copying form contents',async()=>{
 const f=fixture(),tool=f.create(),pending=tool.open({recordId:'SYNTHETIC-original'});assert.equal(f.doc.activeElement.getAttribute('aria-busy'),'true');f.gate.resolve({});assert.equal(await pending,'opened');assert.equal(await tool.open({recordId:'SYNTHETIC-second'}),'opened');assert.deepEqual(f.counts(),{loads:1,inits:1});assert.deepEqual(f.opens,[{recordId:'SYNTHETIC-original'},{recordId:'SYNTHETIC-second'}]);assert.equal(f.doc.activeElement.getAttribute('aria-busy'),null);
});
test('original public context is captured before the first import await; later actor/PIN/policy/station/location cannot open or initialize',async()=>{
 for(const change of [s=>s.staff.current.id='SYNTHETIC-B',s=>s.staff.current.signInKey='SYNTHETIC-fresh-PIN',s=>s.staff.permissionPolicy.revision++,s=>s.staff.permissions=[],s=>s.station.id='SYNTHETIC-other-register',s=>s.station.deviceId='SYNTHETIC-other-device',s=>s.station.authGeneration++,s=>s.settings.origin.postalCode='10001',s=>s.manager.leaseId='SYNTHETIC-new-lease',s=>s.manager.credentialEpoch='SYNTHETIC-new-epoch',s=>s.manager.unlocked=false,s=>s.staff.current.expiresAt=Date.now()-1,s=>s.manager.expiresAt=Date.now()-1]){
  const f=fixture(),tool=f.create(),pending=tool.open();change(f.read());f.gate.resolve({});assert.equal(await pending,false);assert.equal(f.counts().inits,0);assert.equal(f.opens.length,0);assert.equal(f.errors.length,0);assert.equal(f.doc.activeElement.getAttribute('aria-busy'),null);
 }
});
test('staff event and entry gate mask the pending opening immediately even before connected state catches up',async()=>{
 for(const type of ['shipsimple:staff','shipsimple:staff-entry']){const f=fixture(),pending=f.create().open();f.doc.fire(type,{detail:type==='shipsimple:staff'?{...f.read().staff,current:{...f.read().staff.current,signInKey:'SYNTHETIC-new-PIN'}}:{required:true}});assert.equal(f.doc.activeElement.getAttribute('aria-busy'),null);f.gate.resolve({});assert.equal(await pending,false);assert.equal(f.counts().inits,0);}
});
test('still-valid deadline extension and irrelevant live durations keep a legitimate pending opening',async()=>{
 const f=fixture(),pending=f.create().open();f.read().staff.current.expiresAt+=60000;f.read().manager.expiresAt+=60000;f.read().staff.shifts={duration:123};f.read().asOf='SYNTHETIC-live-time';f.doc.fire('shipsimple:state');f.gate.resolve({});assert.equal(await pending,'opened');assert.equal(f.opens.length,1);
});
test('new navigation, Escape or another modal cancels a held module without changing that replacement',async()=>{
 for(const[type,values]of [['click',{target:new Button()}],['keydown',{key:'Escape'}],['beforetoggle',{target:{id:'replacement-dialog'},newState:'open'}]]){const f=fixture(),pending=f.create().open();f.doc.fire(type,values);f.gate.resolve({});assert.equal(await pending,false);assert.equal(f.opens.length,0);assert.equal(f.errors.length,0);}
});
test('stale finalizers cannot clear another pending action on the same existing button',async()=>{
 const f=fixture(),first=f.create(),nextGate=deferred(),second=f.create({module:'./second-tool.mjs',importModule:()=>nextGate.promise}),old=first.open(),next=second.open();f.gate.resolve({});assert.equal(await old,false);assert.equal(f.doc.activeElement.getAttribute('aria-busy'),'true');nextGate.resolve({});assert.equal(await next,'opened');assert.equal(f.doc.activeElement.getAttribute('aria-busy'),null);assert.equal(f.opens.length,1);
});

test('changing a settings topic cancels an opening that is still loading',async()=>{
 const f=fixture(),pending=f.create().open(),topic={closest:selector=>selector==='#settings-topic-select'?topic:null};
 f.doc.fire('change',{target:topic});
 assert.equal(f.doc.activeElement.getAttribute('aria-busy'),null);
 f.gate.resolve({});assert.equal(await pending,false);assert.equal(f.opens.length,0);assert.equal(f.counts().inits,0);
});
test('repeated same-workspace actions share one load while only the newest original options open',async()=>{
 const f=fixture(),tool=f.create(),first=tool.open({recordId:'SYNTHETIC-old'}),second=tool.open({recordId:'SYNTHETIC-new'});f.gate.resolve({});assert.equal(await first,false);assert.equal(await second,'opened');assert.deepEqual(f.counts(),{loads:1,inits:1});assert.deepEqual(f.opens,[{recordId:'SYNTHETIC-new'}]);
});
test('the existing pre-open close callback cannot carry an opening into a new employee context',async()=>{
 const f=fixture(),tool=f.create(),pending=tool.open({}, {beforeOpen:()=>{f.read().staff.current.id='SYNTHETIC-B';}});f.gate.resolve({});assert.equal(await pending,false);assert.equal(f.opens.length,0);assert.equal(f.doc.activeElement.getAttribute('aria-busy'),null);
});
test('temporary import failure retries on the original action and installs one controller with bounded URL variants',async()=>{
 const f=fixture(),urls=[];let fail=true;const tool=f.create({importModule:async url=>{urls.push(url);if(fail)throw Error('SYNTHETIC local unavailable');return {};}});assert.equal(await tool.open(),false);assert.equal(f.errors.length,1);assert.match(f.errors[0],/Select Synthetic tool again to retry/);assert.equal(f.counts().inits,0);fail=false;assert.equal(await tool.open(),'opened');assert.equal(await tool.open(),'opened');assert.equal(urls.length,2);assert.equal(new URL(urls[1]).search,'?workspaceRetry=1');assert.equal(f.counts().inits,1);
});
test('retries never loop automatically or create an unbounded module-URL cache',async()=>{
 const f=fixture(),urls=[],tool=f.create({importModule:async url=>{urls.push(url);throw Error('SYNTHETIC unavailable');}});for(let i=0;i<6;i++)assert.equal(await tool.open(),false);assert.equal(urls.length,6);assert.equal(new Set(urls).size,3);assert.equal(f.counts().inits,0);
});
test('stylesheet failure keeps the initialized controller and retries styles without duplicated listeners',async()=>{
 const f=fixture();let fail=true,styles=0;const tool=f.create({readyStyles:async()=>{styles++;if(fail)throw Error('SYNTHETIC missing local CSS');}});f.gate.resolve({});assert.equal(await tool.open(),false);fail=false;assert.equal(await tool.open(),'opened');assert.deepEqual(f.counts(),{loads:1,inits:1});assert.equal(styles,2);assert.equal(f.opens.length,1);
});
test('identity change while styles are held prevents open; the original controller remains reusable for a deliberate new action',async()=>{
 const f=fixture(),styleGate=deferred(),tool=f.create({readyStyles:()=>styleGate.promise}),pending=tool.open();f.gate.resolve({});await tick();f.read().staff.current.id='SYNTHETIC-B';f.doc.fire('shipsimple:state');styleGate.resolve();assert.equal(await pending,false);assert.equal(f.opens.length,0);assert.equal(await tool.open(),'opened');assert.deepEqual(f.counts(),{loads:1,inits:1});
});
test('existing first-sign-in and locked-owner guidance stays owned by the original workspace controller',async()=>{
 const f=fixture();f.read().manager.unlocked=false;f.read().staff.current=null;f.read().staff.signInRequired=true;f.doc.body.dataset.staffEntryRequired='true';const pending=f.create().open();f.gate.resolve({});assert.equal(await pending,'opened');assert.equal(f.opens.length,1);
});
test('loader rejects nonlocal source and stylesheet configuration',()=>{
 const f=fixture();for(const extra of [{module:'https://outside.invalid/tool.mjs'},{module:'./tool.mjs?arbitrary=1'},{module:'../tool.mjs'},{styles:['https://outside.invalid/theme.css']}])assert.throws(()=>f.create(extra),/local workspace/);
});
