import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {breakElapsedMs,formatBreakDuration} from '../dist/staff-break-clock.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';

test('a break display starts from the recorded server duration and advances without using the register wall clock',()=>{
  const start=1900000000000,sample=start+12*60000+34000,shift={onBreak:true,breakStartedAt:start,breakMs:99*60000};
  assert.equal(formatBreakDuration(breakElapsedMs(shift,sample)),'12 min 34 sec');
  assert.equal(formatBreakDuration(breakElapsedMs(shift,sample,2100)),'12 min 36 sec');
  assert.equal(formatBreakDuration(breakElapsedMs(shift,sample+60000,100)),'13 min 34 sec');
  assert.equal(breakElapsedMs(shift,sample,-20000),754000);
});

test('elapsed break text remains clear through second, minute, hour and overnight boundaries',()=>{
  assert.equal(formatBreakDuration(0),'0 min 00 sec');
  assert.equal(formatBreakDuration(59000),'0 min 59 sec');
  assert.equal(formatBreakDuration(60000),'1 min 00 sec');
  assert.equal(formatBreakDuration(3600000),'1 hr 00 min 00 sec');
  assert.equal(formatBreakDuration(27*3600000+62000),'27 hr 01 min 02 sec');
  assert.equal(formatBreakDuration(-1),'0 min 00 sec');
});

test('an ended break or unavailable canonical start never invents a new timer',()=>{
  const start=1900000000000;
  for(const shift of [null,{}, {onBreak:false,breakStartedAt:start},{onBreak:true,breakStartedAt:null},{onBreak:true,breakStartedAt:NaN}])assert.equal(breakElapsedMs(shift,start+1000),null);
  assert.equal(breakElapsedMs({onBreak:true,breakStartedAt:start},undefined),null);
  assert.equal(breakElapsedMs({onBreak:true,breakStartedAt:start},start,NaN),null);
  assert.equal(breakElapsedMs({onBreak:true,breakStartedAt:start},start-1000),0);
});

test('canonical staff state exposes only the current break start, survives another register sign-in and clears it after break end or clock-out',async()=>{
  let tick=1900000000000;
  const store=await createStaffStore({memory:true}),service=createStaffService(store,{now:()=>tick}),owner={managerUnlocked:true},one={expiresAt:tick+8*3600000},two={expiresAt:tick+8*3600000};
  const person=await service.savePerson(owner,{requestId:randomUUID(),name:'SYNTHETIC BREAK TIMER',pin:'654321',role:'counter',active:true});
  const clock=async(action,session=one)=>{const current=service.publicState(session).current;return service.clock(session,{requestId:randomUUID(),action,expectedStaffId:current.id,expectedShiftId:current.shift?.id||null});};
  await service.signIn(one,{staffId:person.id,pin:'654321'});await clock('in');tick+=60000;
  const first=await clock('break_start'),firstStart=tick;assert.equal(first.asOf,tick);assert.equal(first.current.shift.breakStartedAt,firstStart);tick+=15*60000;await clock('break_end');
  assert.equal(service.publicState(one).current.shift.breakStartedAt,null);tick+=60000;await clock('break_start');const currentStart=tick;tick+=1234;
  await service.signIn(two,{staffId:person.id,pin:'654321'});const second=service.publicState(two),before=store.snapshot();
  assert.equal(second.current.shift.breakStartedAt,currentStart);assert.equal(second.current.shift.onBreak,true);assert.equal(second.current.shift.breakMs,15*60000+1234);assert.equal(breakElapsedMs(second.current.shift,second.asOf),1234);
  service.publicState(two);assert.deepEqual(store.snapshot(),before);assert.equal(second.current.shift.breaks,undefined);assert.equal(JSON.stringify(second).includes('654321'),false);
  tick+=1000;await clock('break_end',two);assert.equal(service.publicState(one).current.shift.breakStartedAt,null);tick+=1000;await clock('break_start');tick+=1000;await clock('out',two);assert.equal(service.publicState(one).current.shift,null);
});

test('signed-out or expired staff state never exposes the running private break timestamp',async()=>{
  let tick=1900000000000;
  const store=await createStaffStore({memory:true}),service=createStaffService(store,{now:()=>tick}),owner={managerUnlocked:true},session={expiresAt:tick+3600000};
  const person=await service.savePerson(owner,{requestId:randomUUID(),name:'SYNTHETIC PRIVATE BREAK',pin:'654321',role:'counter',active:true});await service.signIn(session,{staffId:person.id,pin:'654321'});
  const clock=async action=>{const current=service.publicState(session).current;return service.clock(session,{requestId:randomUUID(),action,expectedStaffId:current.id,expectedShiftId:current.shift?.id||null});};
  await clock('in');tick+=1000;await clock('break_start');assert.equal(service.publicState({}).current,null);tick+=3600000;const expired=service.publicState(session);assert.equal(expired.current,null);assert.equal(JSON.stringify(expired).includes('breakStartedAt'),false);assert.equal(store.snapshot().shifts[0].breaks[0].endedAt,null);
});
