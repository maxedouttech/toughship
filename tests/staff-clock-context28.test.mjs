import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';

const gate=()=>{let resolve;const promise=new Promise(done=>resolve=done);return {promise,release:()=>resolve()};};
async function fixture(){
 let tick=Date.UTC(2099,0,2,16),holdNext=false;const storage=await createStaffStore({memory:true}),held=gate(),resume=gate();
 // Delay acceptance of one clock write, while leaving the canonical memory store intact.
 const delayed={read:()=>storage.read(),update:async work=>{if(holdNext){holdNext=false;held.release();await resume.promise;}return storage.update(work);}};
 const service=createStaffService(delayed,{now:()=>tick}),owner={managerUnlocked:true},session={expiresAt:tick+8*3600000};
 const people=await Promise.all(['SYNTHETIC Alex','SYNTHETIC Blair'].map(name=>service.savePerson(owner,{requestId:randomUUID(),name,role:'counter',active:true,pin:'654321'})));
 const sign=person=>service.signIn(session,{staffId:person.id,pin:'654321'}),context=()=>{const current=service.publicState(session).current;return {expectedStaffId:current.id,expectedShiftId:current.shift?.id||null};},clock=(action,extra={})=>service.clock(session,{requestId:randomUUID(),action,...context(),...extra});
 return {storage,service,session,people,sign,context,clock,advance:()=>tick+=1000,hold:()=>{holdNext=true;return {held:held.promise,resume:resume.release};}};
}
const rejected=(code)=>error=>error.code===code&&error.status===409;
const clockAudit=storage=>storage.read().audit.filter(event=>event.action.startsWith('clock_'));

test('a clock still showing Alex cannot clock out Blair after another tab changes the shared sign-in',async()=>{
 const f=await fixture(),[alex,blair]=f.people;await f.sign(alex);await f.clock('in');const stale=f.context();f.advance();await f.sign(blair);await f.clock('in');f.advance();const before=f.storage.read().shifts,audits=clockAudit(f.storage).length;
 await assert.rejects(f.service.clock(f.session,{requestId:randomUUID(),action:'out',...stale}),rejected('STAFF_CLOCK_CHANGED'));
 assert.deepEqual(f.storage.read().shifts,before);assert.equal(clockAudit(f.storage).length,audits);assert.equal(f.service.publicState(f.session).current.id,blair.id);
});

test('a stale clock-out button cannot end a newer shift for the same person',async()=>{
 const f=await fixture();await f.sign(f.people[0]);await f.clock('in');const stale=f.context();f.advance();await f.clock('out');f.advance();await f.clock('in');f.advance();const before=f.storage.read().shifts,currentId=f.context().expectedShiftId;
 assert.notEqual(currentId,stale.expectedShiftId);await assert.rejects(f.service.clock(f.session,{requestId:randomUUID(),action:'out',...stale}),rejected('STAFF_CLOCK_CHANGED'));
 assert.deepEqual(f.storage.read().shifts,before);assert.equal(f.service.publicState(f.session).current.shift.id,currentId);
});

test('a delayed clock commit rechecks the authenticated person after a shared-session sign-in changes',async()=>{
 const f=await fixture(),[alex,blair]=f.people;await f.sign(alex);await f.clock('in');f.advance();await f.sign(blair);await f.clock('in');f.advance();await f.sign(alex);const stale=f.context(),control=f.hold(),pending=f.service.clock(f.session,{requestId:randomUUID(),action:'out',...stale});
 await control.held;await f.sign(blair);const before=f.storage.read().shifts,audits=clockAudit(f.storage).length;const rejection=assert.rejects(pending,rejected('STAFF_SIGN_IN_CHANGED'));control.resume();await rejection;
 assert.deepEqual(f.storage.read().shifts,before);assert.equal(clockAudit(f.storage).length,audits);assert.equal(f.service.publicState(f.session).current.id,blair.id);
});

test('an exact successful clock-out retry returns current status without ending a later shift',async()=>{
 const f=await fixture();await f.sign(f.people[0]);await f.clock('in');f.advance();const payload={requestId:randomUUID(),action:'out',...f.context()};await f.service.clock(f.session,payload);f.advance();await f.clock('in');f.advance();const before=f.storage.read().shifts,audits=clockAudit(f.storage).length,currentId=f.context().expectedShiftId;
 const recovered=await f.service.clock(f.session,payload);assert.equal(recovered.current.shift.id,currentId);assert.deepEqual(f.storage.read().shifts,before);assert.equal(clockAudit(f.storage).length,audits);
});

test('clock writes require both the displayed person and shift context, including explicit null before clock-in',async()=>{
 const f=await fixture();await f.sign(f.people[0]);const expected=f.context();for(const context of [{},{expectedStaffId:expected.expectedStaffId},{expectedShiftId:null}])await assert.rejects(f.service.clock(f.session,{requestId:randomUUID(),action:'in',...context}),rejected('STAFF_CLOCK_CONTEXT_REQUIRED'));
 assert.equal(f.storage.read().shifts.length,0);await f.clock('in');assert.equal(f.storage.read().shifts.length,1);
});

test('a saved clock request cannot be replayed with a different displayed shift',async()=>{
 const f=await fixture();await f.sign(f.people[0]);await f.clock('in');f.advance();const payload={requestId:randomUUID(),action:'out',...f.context()};await f.service.clock(f.session,payload);const before=f.storage.read().shifts;
 await assert.rejects(f.service.clock(f.session,{...payload,expectedShiftId:null}),rejected('STAFF_REQUEST_CONFLICT'));assert.deepEqual(f.storage.read().shifts,before);
});