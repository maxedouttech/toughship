import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import http from 'node:http';
import {cancellationFixture,deferred} from './cancellation-fixture-s05.mjs';
import {validateCancellationCheckLinks,cancellationPublic,cancellationSource,cancellationCheckInput,cancellationObservation} from '../lib/cancellation-checks.mjs';
import {isReadOnlyBusinessRequest,storeNetworkChangeDomains} from '../lib/business-route-effects.mjs';
const path=f=>'/api/shipments/'+f.job.id+'/cancellation-status';
test('genuine cash-paid two-box shipment records partial, all-refunded, unavailable and contradictory observations without changing money or effects',async t=>{
 const f=await cancellationFixture(t,{refunded:true});assert.equal((await f.ok('/api/shipments/'+f.job.id)).cancellation.reviewRequired,true);
 const held=await f.request('/api/providers/easypost',{...f.configuration,apiKey:'EZAK_SYNTHETIC_REPLACEMENT_KEY'});assert.equal(held.body.code,'CARRIER_SOURCE_IN_USE');
 f.control.statuses=['refunded','submitted'];const firstInput=await f.input(),first=await f.ok(path(f),firstInput);assert.equal(first.status,'void_requested');assert.equal(first.cancellation.latest.aggregate,'partial');assert.equal(first.cancellationObservation.actor.staffId,f.people[0].id);assert.deepEqual(first.cancellation.latest.boxes.map(b=>b.status),f.control.statuses);assert.equal(f.control.calls.length,3);
 const calls=f.control.calls.length,replay=await f.ok(path(f),firstInput);assert.deepEqual(replay.cancellationObservation,first.cancellationObservation);assert.equal(f.control.calls.length,calls);
 f.control.statuses=['refunded','refunded'];const full=await f.ok(path(f),await f.input());assert.equal(full.status,'voided');assert.equal(full.cancellation.groupResolved,true);
 f.control.missing=true;const missing=await f.ok(path(f),await f.input());assert.equal(missing.status,'voided');assert.equal(missing.cancellation.latest.aggregate,'unknown');assert.equal(missing.cancellation.groupResolved,true);f.control.missing=false;
 f.control.statuses=['refunded','rejected'];const conflict=await f.ok(path(f),await f.input());assert.equal(conflict.status,'void_requested');assert.equal(conflict.cancellation.groupResolved,false);assert.equal(conflict.cancellation.reviewRequired,true);assert.ok(conflict.cancellation.conflictingObservationId);
 assert.equal((await f.shipmentStore.get(f.job.id)).voidReview.requestId,f.job.voidReview.requestId);assert.equal(JSON.stringify(conflict).includes('EZAK_'),false);await f.preserved();
});
test('original saved receipt recovery is independent of current credentials and profile availability, and never repeats a GET',async t=>{
 const f=await cancellationFixture(t),input=await f.input(),accepted=await f.ok(path(f),input),calls=f.control.calls.length;
 await f.store.update(s=>{delete s.easypost;s.settings.origin.streetLines=['CHANGED SYNTHETIC LOCATION'];});
 const receipt=await f.ok('/api/shipments/'+f.job.id+'/cancellation-checks/'+input.requestId);assert.deepEqual(receipt.observation,accepted.cancellationObservation);const replay=await f.ok(path(f),input);assert.deepEqual(replay.cancellationObservation,accepted.cancellationObservation);assert.equal(f.control.calls.length,calls);
 const changed=await f.request(path(f),{...input,expectedCheckCount:999});assert.equal(changed.status,400);assert.equal(f.control.calls.length,calls);
 await f.preserved();
});
for(const mode of ['record','credentials'])test('a changed original '+mode+' during a GET discards the read instead of saving a guessed result',async t=>{
 const f=await cancellationFixture(t),input=await f.input(),gate=f.gate(),pending=f.request(path(f),input);pending.catch(()=>{});t.after(()=>gate.release.resolve());await gate.entered.promise;
 if(mode==='record')await f.shipmentStore.update(f.job.id,next=>{next.ticketNumber='SYNTHETIC newer original reference';});else await f.store.update(next=>{next.easypost.apiKey='EZAK_SYNTHETIC_DIFFERENT_SOURCE';});
 gate.release.resolve();const result=await pending;assert.equal(result.status,409,JSON.stringify(result));assert.equal((await f.shipmentStore.get(f.job.id)).cancellationChecks,undefined);assert.equal(result.body.cancellationObservation,undefined);await f.preserved();
});
for(const mode of ['replacement','fresh_pin','owner_reunlock','policy_revision'])test('held GET cannot append or disclose after original '+mode+' changes',async t=>{
 const f=await cancellationFixture(t),before=await f.shipmentStore.get(f.job.id),gate=f.gate(),pending=f.request(path(f),await f.input());t.after(()=>gate.release.resolve());pending.catch(()=>{});await gate.entered.promise;
 if(mode==='replacement')await f.sign(1);else if(mode==='fresh_pin')await f.sign(0);else if(mode==='owner_reunlock'){await f.ok('/api/lock',{});await f.unlock();}else{await f.ok('/api/staff/permissions',{requestId:randomUUID(),expectedRevision:(await f.ok('/api/staff/admin')).settings.revision,enabled:true,confirmed:true,refundApprovalAboveCents:0,discountApprovalAboveCents:0});}
 gate.release.resolve();const result=await pending;assert.ok([401,409].includes(result.status),JSON.stringify(result));assert.equal(result.body.id,undefined);assert.equal(result.body.cancellationObservation,undefined);assert.deepEqual(await f.shipmentStore.get(f.job.id),before);
 if(mode==='policy_revision')await f.sign(0);await f.unlock();await f.preserved();
});
test('an accepted native observation remains under its original employee when authority ends before delivery',async t=>{
 const f=await cancellationFixture(t),input=await f.input(),update=f.shipmentStore.update;let armed=true;
 f.shipmentStore.update=async(...args)=>{const result=await update.apply(f.shipmentStore,args);if(armed&&result.cancellationChecks?.length){armed=false;await f.sign(1);}return result;};
 const result=await f.request(path(f),input);assert.equal(result.status,409);assert.equal(result.body.cancellationObservation,undefined);const saved=await f.shipmentStore.get(f.job.id);assert.equal(saved.cancellationChecks.length,1);assert.equal(saved.cancellationChecks[0].actor.staffId,f.people[0].id);
 await f.unlock();const calls=f.control.calls.length,receipt=await f.ok('/api/shipments/'+f.job.id+'/cancellation-checks/'+input.requestId);assert.equal(receipt.observation.requestId,input.requestId);assert.equal(f.control.calls.length,calls);await f.preserved();
});
test('a split-body request binds its original owner and employee before receiving the POST body',async t=>{
 const f=await cancellationFixture(t),input=await f.input(),auth=f.authHeaders(),payload=JSON.stringify(input),entered=deferred(),result=new Promise((resolve,reject)=>{const req=http.request(f.base+path(f),{method:'POST',headers:{cookie:auth.cookie,origin:f.base,'content-type':'application/json','content-length':Buffer.byteLength(payload),'x-csrf-token':auth.csrf}},res=>{let body='';res.on('data',c=>body+=c);res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(body)}));});req.on('error',reject);req.write(payload.slice(0,1));entered.resolve(req);}),req=await entered.promise;await new Promise(r=>setTimeout(r,20));await f.sign(1);await f.unlock();req.end(payload.slice(1));const response=await result;assert.equal(response.status,409);assert.equal(response.body.id,undefined);assert.equal(f.control.calls.length,0);assert.equal((await f.shipmentStore.get(f.job.id)).cancellationChecks,undefined);await f.preserved();
});
test('receipt GET is exactly read-only and original employee links are retained independently of today’s active status',async t=>{
 const f=await cancellationFixture(t),input=await f.input();await f.ok(path(f),input);const saved=await f.shipmentStore.get(f.job.id),staff={people:f.people.map(p=>({id:p.id,active:false}))};assert.equal(validateCancellationCheckLinks({shipments:[saved],staff}),true);assert.throws(()=>validateCancellationCheckLinks({shipments:[saved],staff:{people:[]}}),{code:'CANCELLATION_CHECK_EMPLOYEE_MISSING'});
 const receipt='/api/shipments/'+f.job.id+'/cancellation-checks/'+input.requestId;assert.equal(isReadOnlyBusinessRequest('GET',receipt),true);assert.equal(isReadOnlyBusinessRequest('POST',receipt),false);assert.equal(isReadOnlyBusinessRequest('GET',receipt+'/extra'),false);assert.deepEqual(storeNetworkChangeDomains('POST',path(f)),['shipments']);assert.equal(cancellationPublic(saved).observationCount,1);
});
test('locked owner access cannot read an original receipt or start any provider lookup',async t=>{
 const f=await cancellationFixture(t),input=await f.input();await f.ok(path(f),input);await f.ok('/api/lock',{});const calls=f.control.calls.length;
 for(const [route,body]of [[path(f),await f.input()],['/api/shipments/'+f.job.id+'/cancellation-checks/'+input.requestId,undefined]]){const result=await f.request(route,body);assert.equal(result.status,401,JSON.stringify(result));assert.equal(result.body.observation,undefined);assert.equal(result.body.cancellationObservation,undefined);}
 assert.equal(f.control.calls.length,calls);
});
test('a full retained observation history stops at the actual main API before any carrier GET and keeps exact old receipts',async t=>{
 const f=await cancellationFixture(t),candidate=await f.shipmentStore.get(f.job.id),actor={staffId:f.people[0].id,name:f.people[0].name,role:'supervisor'},station={id:'00000000-0000-4000-8000-000000000001',name:'Register 1'};
 for(let i=0;i<32;i++){const input=cancellationCheckInput(candidate,{requestId:randomUUID(),expectedCheckCount:i,sourceBinding:cancellationSource(candidate).sourceBinding,confirmed:true}),observation=cancellationObservation(candidate,input,{actor,station,at:f.clock.value+i,boxes:cancellationSource(candidate).boxes.map(box=>({...box,status:'submitted',reason:null,providerUpdatedAt:null}))});candidate.cancellationChecks=[...(candidate.cancellationChecks||[]),observation];}
 await f.shipmentStore.update(f.job.id,next=>{next.cancellationChecks=candidate.cancellationChecks;});const before=await f.shipmentStore.get(f.job.id),result=await f.request(path(f),await f.input());assert.equal(result.status,507);assert.equal(result.body.code,'CANCELLATION_CHECK_CAPACITY');assert.equal(f.control.calls.length,0);assert.deepEqual(await f.shipmentStore.get(f.job.id),before);
 const requestId=before.cancellationChecks[0].requestId,receipt=await f.ok('/api/shipments/'+f.job.id+'/cancellation-checks/'+requestId);assert.deepEqual(receipt.observation,before.cancellationChecks[0]);await f.preserved();
});
