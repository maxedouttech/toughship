import test from 'node:test';import assert from 'node:assert/strict';
import {initShippingOverview} from '../dist/shipping-overview-ui.mjs';

// A small event/DOM adapter runs the actual shipped workspace, not a parallel
// controller. Full markup, rendering and transport are checked by the TLS run.
function dom(){const events=new Map();class Node{constructor(tag){this.tagName=tag;this.children=[];this.attributes=new Map();this.events=new Map();this.disabled=false;this.hidden=false;this.open=false;this._text='';}set textContent(v){this._text=String(v);this.children=[];}get textContent(){return this._text+this.children.map(n=>n.textContent).join('');}append(...nodes){for(const n of nodes){n.parentNode=this;this.children.push(n);}}replaceChildren(...nodes){for(const n of this.children)n.parentNode=null;this.children=[];this._text='';this.append(...nodes);}setAttribute(k,v){this.attributes.set(k,String(v));}getAttribute(k){return this.attributes.get(k)||null;}get isConnected(){return this===body||this===head||!!this.parentNode?.isConnected;}querySelectorAll(selector){const selectors=selector.split(','),found=[];const walk=n=>{for(const child of n.children){if(selectors.some(s=>s.startsWith('#')?child.id===s.slice(1):child.tagName===s))found.push(child);walk(child);}};walk(this);return found;}querySelector(s){return this.querySelectorAll(s)[0]||null;}addEventListener(k,fn){if(!this.events.has(k))this.events.set(k,[]);this.events.get(k).push(fn);}async emit(k){for(const fn of this.events.get(k)||[])await fn({preventDefault(){}});}focus(){document.activeElement=this;}
  scrollIntoView(){}
  removeAttribute(name){this.attributes.delete(name);}
  get childElementCount(){return this.children.length;}
  get valueAsNumber(){return this.type==='date'?Date.parse(this.value):NaN;}
  showModal(){this.open=true;}close(){this.open=false;void this.emit('close');}remove(){if(this.parentNode){this.parentNode.children=this.parentNode.children.filter(n=>n!==this);this.parentNode=null;}}click(){if(this.disabled)return;void this.emit('click');}}
 const body=new Node('body'),head=new Node('head'),document={body,head,createElement:t=>new Node(t),getElementById:id=>body.querySelector('#'+id),addEventListener(k,fn){if(!events.has(k))events.set(k,[]);events.get(k).push(fn);},emit(k,detail){for(const fn of events.get(k)||[])fn({detail});}};return document;}
const tick=async()=>{for(let i=0;i<30;i++)await Promise.resolve();},deferred=()=>{let resolve,reject;return {promise:new Promise((a,b)=>{resolve=a;reject=b;}),resolve,reject};};
test('a report for another range cannot replace the selected dates or enable CSV', async t => {
  const f = fixture(t);
  await f.ui.open();
  const pending = f.hold();
  await f.d.getElementById('so-view').parentNode.emit('submit');
  pending.resolve({...report(), from:'2026-11-04'});
  await tick();
  assert.equal(f.d.getElementById('so-results').textContent, '');
  assert.equal(f.d.getElementById('so-download'), null);
  assert.match(f.d.getElementById('so-error').textContent, /dates changed/);
  assert.equal(f.d.activeElement, f.d.getElementById('so-view'));
});
test('an invalid date range clears previous results and points to the end date', async t => {
  const f = fixture(t);
  await f.view();
  const to = f.d.getElementById('so-to');
  to.value = '2026-10-31';
  await f.d.getElementById('so-view').parentNode.emit('submit');
  assert.equal(f.d.activeElement, to);
  assert.equal(to.getAttribute('aria-invalid'), 'true');
  assert.equal(f.d.getElementById('so-download'), null);
  to.value = '2026-11-04';
  await f.d.getElementById('so-view').parentNode.emit('input');
  assert.equal(to.getAttribute('aria-invalid'), null);
});
const state=()=>({manager:{unlocked:true,leaseId:'original-owner',credentialEpoch:'original-credential',expiresAt:Date.now()+60000},station:{id:'original-register',shared:true},staff:{enabled:true,signInRequired:false,ownerUnlocked:true,permissionPolicy:{revision:1},permissions:['owner','cost_view'],current:{id:'employee-a',role:'supervisor',signInKey:'original-signin',signedInAt:1,expiresAt:Date.now()+60000}}});
const report=()=>({generatedAt:1,from:'2026-11-01',to:'2026-11-04',timeZone:'America/Los_Angeles',captureFingerprint:'a'.repeat(64),totals:{saleCount:0,shipmentCount:0,boxCount:0,shippingNetCents:0,shippingGrossCents:0,shippingRefundedCents:0,packingNetCents:0,packingGrossCents:0,packingRefundedCents:0,taxNetCents:0,carrierResponseCostCents:0,carrierResponseCostCount:0,staffReportedCostCents:0,staffReportedCostCount:0,missingCostCount:0,unresolvedCount:0,unfulfilledPaidCount:0,comparableDifferenceCents:0,comparableCount:0,comparableShippingNetCents:0,comparableCarrierCostCents:0},rows:[],byCarrier:[],notices:[]});
function fixture(t){const originalDocument=globalThis.document,originalCreate=URL.createObjectURL,originalRevoke=URL.revokeObjectURL;globalThis.document=dom();const d=document;let current=state(),hold,sessionHold,created=0,revoked=0;URL.createObjectURL=()=>{created++;return 'blob:synthetic-'+created;};URL.revokeObjectURL=()=>revoked++;
 const api=async path=>{if(path==='/api/session')return sessionHold?sessionHold.promise:structuredClone(current);if(path.endsWith('/options'))return {businessName:'SYNTHETIC',timeZone:'America/Los_Angeles',today:'2026-11-04'};if(path.includes('/export?'))return hold?hold.promise:{csv:'SYNTHETIC original bytes',filename:'ShipSimple-shipping-original.csv',captureFingerprint:'a'.repeat(64)};return hold?hold.promise:report();};
 const ui=initShippingOverview({api,getContext:()=>({state:current})});t.after(()=>{d.getElementById('so-close').click();URL.createObjectURL=originalCreate;URL.revokeObjectURL=originalRevoke;globalThis.document=originalDocument;});
 return {d,ui,get state(){return current;},set state(v){current=v;},get created(){return created;},get revoked(){return revoked;},hold(){return hold=deferred();},holdSession(){return sessionHold=deferred();},clearHold(){hold=null;sessionHold=null;},event(){d.emit('shipsimple:state');},async view(){await ui.open();d.getElementById('so-view').parentNode.emit('submit');await tick();},async download(){d.getElementById('so-download').click();await tick();}};
}
for(const [name,change]of [['employee',s=>s.staff.current.id='employee-b'],['fresh PIN',s=>s.staff.current.signInKey='new-auth'],['policy',s=>s.staff.permissionPolicy.revision++],['owner lease',s=>s.manager.leaseId='new-owner'],['station',s=>s.station.id='new-register']])test('actual overview body masks immediately on '+name+' change even with an accepted reply pending',async t=>{const f=fixture(t);await f.view();assert.ok(f.d.getElementById('so-download'));const hold=f.hold();f.d.getElementById('so-view').parentNode.emit('submit');await tick();assert.equal(f.d.getElementById('shipping-overview-dialog').getAttribute('aria-busy'),'true');change(f.state);f.event();assert.equal(f.d.getElementById('so-body').textContent,'');f.clearHold();await f.ui.open();const second=f.hold();f.d.getElementById('so-view').parentNode.emit('submit');await tick();hold.resolve(report());await tick();assert.equal(f.d.getElementById('so-view').disabled,true);assert.equal(f.d.getElementById('so-results').textContent,'');second.resolve(report());await tick();assert.ok(f.d.getElementById('so-download'));assert.equal(f.d.getElementById('so-view').disabled,false);});
test('raw current session refuses silent fresh PIN before Blob without applying global state',async t=>{const f=fixture(t);await f.view();const key=f.state.staff.current.signInKey,hold=f.holdSession();await f.download();const newer=structuredClone(f.state);newer.staff.current.signInKey='silent-new-signin';hold.resolve(newer);await tick();assert.equal(f.created,0);assert.equal(f.state.staff.current.signInKey,key);assert.equal(f.d.getElementById('so-body').textContent,'');});
test('current original actor can explicitly download identical CSV and close revokes its URL immediately',async t=>{const f=fixture(t);await f.view();await f.download();assert.equal(f.created,1);f.d.getElementById('so-close').click();assert.equal(f.revoked,1);assert.equal(f.d.getElementById('so-body').textContent,'');});
test('cost permission is separate from owner setup approval, and denied UI makes no report controls',async t=>{const f=fixture(t);f.state.staff.permissions=['owner'];await f.ui.open();assert.equal(f.d.getElementById('so-view'),null);assert.equal(f.d.getElementById('so-body').textContent,'');});
test('failed final session check hides old amounts, creates no file and supports deliberate reopen',async t=>{const f=fixture(t);await f.view();const hold=f.holdSession();await f.download();hold.reject(Object.assign(Error('SYNTHETIC session unavailable'),{status:503}));await tick();assert.equal(f.created,0);assert.equal(f.d.getElementById('so-body').textContent,'');f.clearHold();await f.view();assert.ok(f.d.getElementById('so-download'));});
test('plain date filters stay with their original employee across explicit reopen without carrying reports',async t=>{const f=fixture(t);await f.ui.open();f.d.getElementById('so-from').value='2026-10-02';f.d.getElementById('so-to').value='2026-11-03';await f.d.getElementById('so-from').parentNode.parentNode.parentNode.emit('input');f.state.staff.current.id='employee-b';f.state.staff.current.signInKey='employee-b-auth';f.event();await f.ui.open();assert.equal(f.d.getElementById('so-from').value,'2026-11-01');f.d.getElementById('so-from').value='2026-10-15';f.state.staff.current.id='employee-a';f.state.staff.current.signInKey='original-employee-fresh-pin';f.event();await f.ui.open();assert.equal(f.d.getElementById('so-from').value,'2026-10-02');assert.equal(f.d.getElementById('so-to').value,'2026-11-03');assert.equal(f.d.getElementById('so-results').textContent,'');});
test('employee access change immediately revokes a current temporary CSV URL',async t=>{const f=fixture(t);await f.view();await f.download();assert.equal(f.created,1);f.state.staff.current.id='employee-b';f.event();assert.equal(f.revoked,1);assert.equal(f.d.getElementById('so-body').textContent,'');});
