import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStaffService} from '../lib/staff.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffApi} from '../lib/staff-api.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createSecurity} from '../lib/security.mjs';
const id=()=>randomUUID();
async function fixture(){
  let tick=1900000000000,gate,afterStart;
  const base=await createStaffStore({memory:true}),storage={read:base.read,update:mutator=>base.update(async state=>{const pending=gate;gate=null;if(pending){pending.enter();await pending.wait;}const result=mutator(state),callback=afterStart;afterStart=null;callback?.();return result;})};
  const owner={managerUnlocked:true,managerUntil:tick+300000,expiresAt:tick+3600000},session={managerUnlocked:false,managerUntil:0,expiresAt:tick+3600000};
  const service=createStaffService(storage,{now:()=>tick,isOwner:s=>s.managerUnlocked===true&&s.managerUntil>tick,onLock:s=>{s.managerUnlocked=false;s.managerUntil=0;}});
  const person=await service.savePerson(owner,{requestId:id(),name:'ISOLATED OWNER EXPIRY',role:'supervisor',active:true,pin:'654321'});
  await service.configure(owner,{requestId:id(),expectedRevision:0,enabled:true,autoLockMinutes:1});await service.signIn(session,{staffId:person.id,pin:'654321'});session.managerUnlocked=true;session.managerUntil=tick+300000;
  return {base,storage,service,person,owner,session,now:()=>tick,advance:ms=>tick+=ms,afterMutationStarted:callback=>afterStart=callback,block(){let enter,release;const entered=new Promise(resolve=>enter=resolve),wait=new Promise(resolve=>release=resolve);gate={enter,wait};return {entered,release};}};
}
test('direct owner authorization expires idle or revoked staff before a still-valid owner override can reveal admin data',async()=>{
  for(const revoked of [false,true]){const f=await fixture();if(revoked)await f.base.update(s=>{s.people[0].authVersion++;});else f.advance(60001);assert.throws(()=>f.service.admin(f.session),{code:'STAFF_OWNER_REQUIRED'});assert.equal(f.session.managerUnlocked,false);assert.throws(()=>f.service.authorize(f.session,'owner'),{code:'STAFF_OWNER_REQUIRED'});assert.ok(f.service.admin(f.owner).people.length);}
});
test('queued owner settings and time corrections recheck staff expiry inside the serialized mutation',async()=>{
  for(const kind of ['settings','correction']){const f=await fixture(),before=f.storage.read(),hold=f.block();const pending=kind==='settings'?f.service.configure(f.session,{requestId:id(),expectedRevision:1,enabled:true,autoLockMinutes:2}):f.service.correctShift(f.session,{requestId:id(),staffId:f.person.id,startedAt:f.now()-60000,endedAt:f.now()-1000,breaks:[],reason:'ISOLATED REVIEWED MISSED SHIFT'});await hold.entered;f.advance(60001);hold.release();await assert.rejects(pending,{code:'STAFF_OWNER_REQUIRED'});assert.deepEqual(f.storage.read(),before);assert.equal(f.session.managerUnlocked,false);}
});
test('owner access is checked again after asynchronous PIN hashing before a new staff person is saved',async()=>{
  const f=await fixture(),before=f.storage.read();const pending=f.service.savePerson(f.session,{requestId:id(),name:'MUST NOT BE SAVED',role:'counter',active:true,pin:'765432'});f.advance(60001);await assert.rejects(pending,{code:'STAFF_OWNER_REQUIRED'});assert.deepEqual(f.storage.read(),before);assert.equal(f.session.managerUnlocked,false);
});
test('an idempotent person-save retry cannot reveal its result after owner access expires during PIN verification',async()=>{
  const f=await fixture(),payload={requestId:id(),name:'ISOLATED RETRIED PERSON',role:'counter',active:true,pin:'765432'};await f.service.savePerson(f.session,payload);const before=f.storage.read();f.afterMutationStarted(()=>f.advance(60001));await assert.rejects(f.service.savePerson(f.session,payload),{code:'STAFF_OWNER_REQUIRED'});assert.deepEqual(f.storage.read(),before);assert.equal(f.session.managerUnlocked,false);
});
test('direct staff admin and report HTTP routes clear idle staff owner access without needing a prior session request',async()=>{
  const main=createMemoryStore(),storage=await createStaffStore({memory:true});let tick=1900000000000;const security=createSecurity({store:main,now:()=>tick}),session=security.getSession({headers:{}},{setHeader(){}}),api=createStaffApi({store:main,security,staffStore:storage,now:()=>tick});
  const invoke=async(route,payload={},method='POST')=>{let body;const req={method,headers:{host:'127.0.0.1:4219',origin:'http://127.0.0.1:4219','x-csrf-token':session.csrfToken}},res={writeHead(){},end(value){body=JSON.parse(value);}};await api.handle(req,res,new URL(route,'http://127.0.0.1:4219'),session,payload);return body;};
  await security.setupManager('824691');await security.unlock(session,'824691');const person=await invoke('/api/staff/people',{requestId:id(),name:'ISOLATED DIRECT ROUTE',role:'counter',active:true,pin:'654321'});await invoke('/api/staff/settings',{requestId:id(),expectedRevision:0,enabled:true,autoLockMinutes:1});await invoke('/api/staff/sign-in',{staffId:person.id,pin:'654321'});tick+=60001;await assert.rejects(invoke('/api/staff/admin',{},'GET'),{code:'STAFF_OWNER_REQUIRED'});assert.equal(session.managerUnlocked,false);
  await security.unlock(session,'824691');assert.equal((await invoke('/api/staff/admin',{},'GET')).people.length,1);await invoke('/api/staff/sign-in',{staffId:person.id,pin:'654321'});tick+=60001;await assert.rejects(invoke('/api/staff/report?from=2030-03-17&to=2030-03-17',{},'GET'),{code:'STAFF_OWNER_REQUIRED'});assert.equal(session.managerUnlocked,false);
});
