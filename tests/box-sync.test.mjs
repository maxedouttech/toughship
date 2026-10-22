import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createBoxSync} from '../lib/box-sync.mjs';

const session={id:'auto-session'},other={id:'other-session'},box={weightLb:2.2,weightOz:0,length:12,width:9,height:6};
async function fixture(options={}){const clock={value:1000},service=createBoxSync({now:()=>clock.value,...options}),draftId=randomUUID();await service.register(session,{previousDraftId:null,draftId});return{service,clock,draftId};}
const ready=(lease,sequence=1,packages=[box])=>({leaseId:lease.id,draftId:lease.draftId,sequence,carrier:'dhl',pageUrl:'https://mydhl.express.dhl/us/en/shipment.html?secret=PRIVATE',packages});
test('automatic leases are explicit, current-draft/session bound, expire after ten minutes, and contain only box transport data',async()=>{
  const f=await fixture();assert.deepEqual(await f.service.status(session),{draftId:f.draftId,lease:null,pending:null});assert.deepEqual(await f.service.status(other),{draftId:null,lease:null,pending:null});await assert.rejects(f.service.start(other,{draftId:f.draftId}),{code:'BOX_SYNC_DRAFT_CHANGED'});
  const started=await f.service.start(session,{draftId:f.draftId});assert.equal(started.lease.carrier,'dhl');assert.equal(started.lease.expiresAt,f.clock.value+600000);assert.match(started.lease.id,/^[a-f0-9]{48}$/);const capture=await f.service.capture(session,ready(started.lease));assert.equal(capture.pending.state,'ready');assert.equal(capture.pending.packages[0].weightLb,2.2);assert.equal(capture.pending.pageUrl,'https://mydhl.express.dhl/us/en/shipment.html');assert.ok(!JSON.stringify(capture).includes('PRIVATE'));
  f.clock.value=started.lease.expiresAt;assert.equal((await f.service.status(session)).lease,null);await assert.rejects(f.service.capture(session,ready(started.lease,2)),{code:'BOX_SYNC_CONNECTION_CHANGED'});
});
test('draft registration uses compare-and-swap and old boot/reset requests cannot replace a newer customer',async()=>{
  const f=await fixture(),next=randomUUID(),latest=randomUUID();await f.service.register(session,{previousDraftId:f.draftId,draftId:next});await f.service.register(session,{previousDraftId:next,draftId:latest});await assert.rejects(f.service.register(session,{previousDraftId:f.draftId,draftId:randomUUID()}),{code:'BOX_SYNC_DRAFT_CHANGED'});assert.equal((await f.service.status(session)).draftId,latest);assert.equal((await f.service.register(session,{previousDraftId:next,draftId:latest})).draftId,latest);
});
test('each source start rotates its capability and sequence; old watchers, stops and acknowledgements cannot affect the new connection',async()=>{
  const f=await fixture(),a=(await f.service.start(session,{draftId:f.draftId})).lease,capture=await f.service.capture(session,ready(a,8)),b=(await f.service.start(session,{draftId:f.draftId})).lease;assert.notEqual(a.id,b.id);assert.equal((await f.service.status(session)).pending,null);await assert.rejects(f.service.capture(session,ready(a,9)),{code:'BOX_SYNC_CONNECTION_CHANGED'});await assert.rejects(f.service.ack(session,{leaseId:a.id,draftId:f.draftId,captureId:capture.pending.id}),{code:'BOX_SYNC_CONNECTION_CHANGED'});assert.equal((await f.service.stop(session,{leaseId:a.id,draftId:f.draftId})).stopped,false);assert.equal((await f.service.status(session)).lease.id,b.id);assert.equal((await f.service.capture(session,ready(b,1))).accepted,true);
});
test('strict monotonic latest-only capture acknowledgements discard out-of-order snapshots and incomplete input cancels old ready data',async()=>{
  const f=await fixture(),lease=(await f.service.start(session,{draftId:f.draftId})).lease,first=await f.service.capture(session,ready(lease,1)),latest=await f.service.capture(session,ready(lease,4,[{...box,length:14}]));assert.equal((await f.service.capture(session,ready(lease,3,[{...box,length:13}]))).accepted,false);assert.equal((await f.service.status(session)).pending.id,latest.pending.id);await assert.rejects(f.service.ack(session,{leaseId:lease.id,draftId:f.draftId,captureId:first.pending.id}),{code:'BOX_SYNC_CAPTURE_CHANGED'});
  const incomplete=await f.service.capture(session,{leaseId:lease.id,draftId:f.draftId,sequence:5,state:'incomplete'});assert.equal(incomplete.pending.state,'incomplete');assert.equal(incomplete.pending.packages,undefined);await assert.rejects(f.service.ack(session,{leaseId:lease.id,draftId:f.draftId,captureId:latest.pending.id}),{code:'BOX_SYNC_CAPTURE_CHANGED'});assert.equal((await f.service.ack(session,{leaseId:lease.id,draftId:f.draftId,captureId:incomplete.pending.id})).pending,null);
});
test('paid holds revoke active connections cheaply on status and full policy rejects start/capture/ack without retaining old data',async()=>{
  let held=false,checks=0;const f=await fixture({isHeld:()=>held,assertAllowed:async()=>{checks++;if(held){const e=new Error('paid shipment');e.code='BOX_IMPORT_SHIPMENT_HELD';throw e;}}});for(let i=0;i<20;i++)await f.service.status(session);assert.equal(checks,0,'OFF polls do not scan shipment history');const lease=(await f.service.start(session,{draftId:f.draftId})).lease;await f.service.capture(session,ready(lease));held=true;const state=await f.service.status(session);assert.equal(state.lease,null);assert.equal(state.pending,null);await assert.rejects(f.service.start(session,{draftId:f.draftId}),{code:'BOX_IMPORT_SHIPMENT_HELD'});held=false;assert.equal((await f.service.status(session)).lease,null,'Clearing the hold never resumes automatically');
});
test('expiry during an awaited policy scan cannot publish or acknowledge a stale connection',async()=>{
  let clockValue=1000,advance=false;const service=createBoxSync({now:()=>clockValue,assertAllowed:async()=>{if(advance)clockValue+=600001;}}),draftId=randomUUID();await service.register(session,{previousDraftId:null,draftId});let lease=(await service.start(session,{draftId})).lease;advance=true;await assert.rejects(service.capture(session,ready(lease)),{code:'BOX_SYNC_CONNECTION_CHANGED'});assert.equal((await service.status(session)).pending,null);
  advance=false;lease=(await service.start(session,{draftId})).lease;const capture=await service.capture(session,ready(lease));advance=true;await assert.rejects(service.ack(session,{leaseId:lease.id,draftId,captureId:capture.pending.id}),{code:'BOX_SYNC_CONNECTION_CHANGED'});assert.equal((await service.status(session)).pending,null);
});
test('malformed sync fields never become prepared rates, credentials, unit guesses or unbounded measurements',async()=>{
  const f=await fixture(),lease=(await f.service.start(session,{draftId:f.draftId})).lease;
  for(const payload of [{...ready(lease),sequence:0},{...ready(lease),sequence:1.1},{...ready(lease),recipient:'PRIVATE'},{...ready(lease),packages:[{...box,weightUnit:'kg'}]},{...ready(lease),carrier:'fedex',pageUrl:'https://www.fedex.com/ship'},{...ready(lease),packages:Array(21).fill(box)},{...ready(lease),packages:[{...box,weightLb:-1}]},{leaseId:lease.id,draftId:f.draftId,sequence:2,state:'incomplete',packages:[box]}])await assert.rejects(f.service.capture(session,payload));assert.equal((await f.service.status(session)).pending,null);
});

test('worker heartbeats keep an unchanged source connected but orphaned sources turn OFF after 45 seconds despite app polls',async()=>{
  const f=await fixture(),lease=(await f.service.start(session,{draftId:f.draftId})).lease;
  f.clock.value+=30000;assert.equal((await f.service.status(session)).lease.id,lease.id);await f.service.ping(session,{leaseId:lease.id,draftId:f.draftId});
  f.clock.value+=30000;assert.equal((await f.service.status(session)).lease.id,lease.id);await f.service.capture(session,ready(lease));
  f.clock.value+=30000;assert.equal((await f.service.status(session)).lease.id,lease.id);f.clock.value+=15000;const orphan=await f.service.status(session);assert.equal(orphan.lease,null);assert.equal(orphan.pending,null);await assert.rejects(f.service.ping(session,{leaseId:lease.id,draftId:f.draftId}),{code:'BOX_SYNC_CONNECTION_CHANGED'});
});
