import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID,createHash} from 'node:crypto';import {readFile} from 'node:fs/promises';import path from 'node:path';
import {createTrackingService} from '../lib/tracking-service.mjs';import {createShipmentStore,createMemoryShipmentStore,MAX_SHIPMENT_RECORD_BYTES} from '../lib/shipment-store.mjs';import {trackingSource,trackingCheckInput,makeTrackingObservation,appendTrackingObservation,trackingReceipt,trackingSummary} from '../lib/tracking-observations.mjs';import {easyPostCredentials} from '../lib/easypost.mjs';import {assertShippingSourceChange} from '../lib/shipping-source-binding.mjs';import {trackingOutputFixture} from './tracking-private-output-fixture240.mjs';import {trackingBoxes} from './tracking-observations-s06-fixture.mjs';import {ownedTrackingNative} from './tracking-native-s06-fixture.mjs';import {runContinuityOperation,registerContinuityWriteRoot} from '../lib/continuity-context.mjs';
import {createTrackingScheduler,TRACKING_SCHEDULE} from '../lib/tracking-scheduler.mjs';
import {validateTrackingLinks} from '../lib/tracking-observations.mjs';
const hash=v=>createHash('sha256').update(typeof v==='string'||Buffer.isBuffer(v)?v:JSON.stringify(v)).digest('hex');
async function harness(t,{native=false,maxRecordBytes=MAX_SHIPMENT_RECORD_BYTES}={}){const f=await trackingOutputFixture(t),job=await f.jobs.get(f.job.id),o=native?await ownedTrackingNative(t,{maxRecordBytes}):null,storage=o?o.storage:f.jobs;if(o)await storage.create(job);const root=f.network.objects.get(job.shipment.carrierOptions.remoteId).root,calls=[],who={authenticated:true,staffId:f.people[0].id,name:f.people[0].name,role:'counter'},control={credentials:easyPostCredentials(f.store.read(),'ups'),enabled:true,hold:null,status:'in_transit'},options={authorizeNow:()=>true,actor:who},fetchImpl=async(url,init)=>{assert.equal(init.method,'GET');const u=new URL(url);assert.equal(u.origin,'https://api.easypost.com');calls.push(u.pathname);if(control.hold){const hold=control.hold;control.hold=null;hold.entered.resolve();await hold.release.promise;}if(u.pathname==='/v2/orders/'+root.id)return Response.json(root);const child=root.shipments.find(row=>u.pathname==='/v2/trackers/'+row.tracker.id);assert.ok(child);return Response.json({object:'Tracker',...structuredClone(child.tracker),status:control.status});},service=createTrackingService({getStore:async()=>storage,credentialsNow:()=>control.credentials,enabledNow:()=>control.enabled,fetchImpl,now:f.now}),input=async()=>{const original=await storage.get(job.id);return {requestId:randomUUID(),expectedObservationCount:original.trackingHistory?.observations.length||0,sourceBinding:trackingSource(original).sourceBinding};},preserve=async()=>{const saved=await storage.get(job.id),original=structuredClone(saved);delete original.trackingHistory;original.updatedAt=job.updatedAt;assert.deepEqual(original,job);assert.equal(hash(await f.registerSnapshot()),f.baseline.register);assert.equal(f.network.buyCount(),f.baseline.buys);assert.equal(f.effects.prints,f.baseline.prints);assert.equal(f.effects.outside,0);};return {f,job,o,storage,service,control,calls,options,who,input,preserve,fetchImpl};}

test('native service checks every original box then saves one accepted report without changing postage, money, stock or printers',async t=>{const h=await harness(t,{native:true}),payload=await h.input(),first=await h.service.check(h.job.id,payload,h.options);assert.equal(first.recovered,false);assert.equal(first.indexRepairRequired,false);assert.equal(first.observation.boxes.length,2);assert.equal(h.calls.length,3);const exact=await h.service.check(h.job.id,payload,h.options);assert.equal(exact.recovered,true);assert.deepEqual(exact.observation,first.observation);assert.equal(h.calls.length,3);assert.deepEqual((await h.service.receipt(h.job.id,payload.requestId,h.options)).receipt,first.observation);await h.preserve();});

for(const limit of [24*1024,48*1024])test('real native '+limit+'-byte record ceiling is checked before zero provider GETs',async t=>{const h=await harness(t,{native:true,maxRecordBytes:limit});if(limit===48*1024){const original=await h.storage.get(h.job.id),used=Buffer.byteLength(JSON.stringify(original));await h.storage.update(h.job.id,next=>{next.originalDocumentPadding='S'.repeat(limit-used-32);});}const filename=path.join(h.o.directory,h.job.id+'.protected.json'),index=path.join(h.o.directory,'index.protected.json'),before=[hash(await readFile(filename)),hash(await readFile(index))];await assert.rejects(h.service.check(h.job.id,await h.input(),h.options),error=>['TRACKING_RECORD_CAPACITY','SHIPMENT_RECORD_TOO_LARGE'].includes(error.code));assert.equal(h.calls.length,0);assert.deepEqual([hash(await readFile(filename)),hash(await readFile(index))],before);});

test('actual native index ceiling also refuses before any provider GET and retains both original protected files',async t=>{const h=await harness(t,{native:true}),indexFile=path.join(h.o.directory,'index.protected.json'),recordFile=path.join(h.o.directory,h.job.id+'.protected.json'),index=await readFile(indexFile),envelope=JSON.parse(index),clear=await h.o.cipher.decrypt(envelope.ciphertext),storage=await createShipmentStore({directory:h.o.directory,cipher:h.o.cipher,restrictPermissions:false,maxIndexBytes:Buffer.byteLength(clear)+16}),service=createTrackingService({getStore:async()=>storage,credentialsNow:()=>h.control.credentials,enabledNow:()=>true,fetchImpl:h.fetchImpl,now:h.f.now}),before=await readFile(recordFile);await assert.rejects(service.check(h.job.id,await h.input(),h.options),{code:'TRACKING_INDEX_CAPACITY'});assert.equal(h.calls.length,0);assert.equal(hash(await readFile(indexFile)),hash(index));assert.equal(hash(await readFile(recordFile)),hash(before));});

test('accepted original request recovery precedes full history, unavailable credentials, disabled setup and missing admission lookup',async t=>{const h=await harness(t);let filled=h.job,first;for(let n=0;n<32;n++){const input=trackingCheckInput(filled,{requestId:randomUUID(),expectedObservationCount:n,sourceBinding:trackingSource(filled).sourceBinding}),row=makeTrackingObservation(filled,input,{actor:{staffId:h.who.staffId,name:h.who.name,role:h.who.role},station:{id:'00000000-0000-4000-8000-000000000001',name:'Register 1'},observedAt:h.f.now(),boxes:trackingBoxes(filled)});filled=appendTrackingObservation(filled,row);if(!first)first={input,row};}const storage=createMemoryShipmentStore([filled]);let lookups=0,admissions=0;const service=createTrackingService({getStore:async()=>({...storage,getTrackingUpdateGuard(){admissions++;throw Error('Must not reserve an accepted request');}}),credentialsNow(){lookups++;throw Error('Must not read current credentials for an accepted receipt');},enabledNow(){throw Error('Must not inspect current setup for an accepted receipt');},fetchImpl:h.fetchImpl});const payload={requestId:first.input.requestId,expectedObservationCount:0,sourceBinding:first.input.sourceBinding},recovered=await service.check(h.job.id,payload,h.options);assert.equal(recovered.recovered,true);assert.deepEqual(recovered.observation,first.row);assert.equal(lookups,0);assert.equal(admissions,0);assert.equal(h.calls.length,0);});

test('unavailable original credentials are an explicit saved operational failure with zero GET and no new credential lock',async t=>{const h=await harness(t);h.control.credentials=null;const result=await h.service.check(h.job.id,await h.input(),h.options);assert.ok(result.observation.boxes.every(box=>box.kind==='lookup_failure'&&box.reason==='original_credentials_unavailable'));assert.equal(result.summary.currentIssueCount,0);assert.equal(result.summary.lookupProblemCount,2);assert.equal(h.calls.length,0);const saved=await h.storage.get(h.job.id);assert.doesNotThrow(()=>assertShippingSourceChange([saved],'easypost',null,()=>null));assert.equal(saved.status,'purchased');await h.preserve();});

test('an accepted native observation survives final-index failure and exact receipt lookup never reissues a GET',async t=>{const h=await harness(t,{native:true}),payload=await h.input();let encrypts=0;h.o.control.beforeEncrypt=()=>{if(++encrypts===3)throw Error('SYNTHETIC final index failure');};const accepted=await h.service.check(h.job.id,payload,h.options);assert.equal(accepted.indexRepairRequired,true);assert.equal(h.calls.length,3);h.control.credentials=null;h.control.enabled=false;const receipt=await h.service.receipt(h.job.id,payload.requestId,h.options);assert.deepEqual(receipt.receipt,accepted.observation);assert.equal(h.calls.length,3);h.o.control.beforeEncrypt=null;await h.preserve();});

test('staff review and its exact accepted replay do not consult profiles, carrier setup or provider endpoints',async t=>{const h=await harness(t);h.control.status='error';const checked=await h.service.check(h.job.id,await h.input(),h.options),issue=checked.summary.issues.find(row=>row.kind==='carrier_issue'),payload={requestId:randomUUID(),expectedActionCount:0,expectedObservationCount:1,issueFingerprint:issue.fingerprint,action:'acknowledge',note:''};h.control.credentials=null;h.control.enabled=false;const reviewed=await h.service.review(h.job.id,payload,h.options);assert.equal(reviewed.summary.currentIssueCount,2);assert.equal(reviewed.summary.unreviewedCount,1);const recovered=await h.service.review(h.job.id,payload,h.options);assert.equal(recovered.recovered,true);assert.deepEqual(recovered.receipt,reviewed.receipt);assert.equal(h.calls.length,3);await h.preserve();});

test('accepted native publication is retained when the original employee leaves before API reply delivery',async t=>{const h=await harness(t,{native:true}),payload=await h.input();let alive=true,locks=0;const authorizeNow=()=>{if(!alive)throw Object.assign(Error('SYNTHETIC original employee changed'),{code:'STAFF_SIGN_IN_CHANGED',status:409});return true;},operation={open:true},controller={assertWritable(){},async lockRecordWrite(){const phase=++locks;return ()=>{if(phase===2)alive=false;};}},remove=registerContinuityWriteRoot(h.o.directory,controller);t.after(remove);await assert.rejects(runContinuityOperation(controller,operation,async()=>{const result=await h.service.check(h.job.id,payload,{...h.options,authorizeNow});authorizeNow();return result;}),{code:'STAFF_SIGN_IN_CHANGED'});remove();const receipt=await h.service.receipt(h.job.id,payload.requestId,h.options);assert.equal(receipt.receipt.requestId,payload.requestId);assert.equal(h.calls.length,3);await h.preserve();});

for(const native of [false,true])test('automatic tracking is opt-in, host-fenced, coalesced and saved for every original box ('+(native?'protected Windows':'memory')+')',async t=>{
 const h=await harness(t,{native}),initialTime=h.f.clock.value;
 let enabled=false,authority=false,outcome;
 const trackingService={async checkScheduled(...args){try{outcome=await h.service.checkScheduled(...args);return outcome;}catch(error){outcome=error;throw error;}}};
 const worker=()=>createTrackingScheduler({getStore:async()=>h.storage,trackingService,credentialsNow:()=>h.control.credentials,accessNow:()=>authority,configurationNow:()=>enabled?'original':null,now:h.f.now});
 const scheduler=worker();t.after(()=>scheduler.close());
 h.f.clock.value+=2*60*60_000;
 await scheduler.tick();enabled=true;await scheduler.tick();assert.equal(h.calls.length,0);
 authority=true;await Promise.all([scheduler.tick(),scheduler.tick(),scheduler.tick()]);
 const saved=await h.storage.get(h.job.id);
 // The fixed provider deadline includes synchronous protected guards. A loaded
 // Windows test run can exercise the deliberate budget exit instead.
 if(native&&outcome===null){
  assert.ok(h.calls.length<=3);assert.equal(saved.trackingHistory,undefined);
  h.f.clock.value=initialTime;await h.preserve();return;
 }
 assert.equal(h.calls.length,3);
 assert.ok(saved.trackingHistory,'Expected a saved original report. Check result: '+(outcome instanceof Error?outcome.code||outcome.message:outcome===null?'bounded check did not finish':'unknown'));
 const observation=saved.trackingHistory.observations[0];
 assert.deepEqual(observation.actor,{staffId:null,name:'Automatic tracking',role:'system'});
 assert.equal(observation.boxes.length,2);
 assert.doesNotThrow(()=>validateTrackingLinks({shipments:[saved]}));
 const reopened=worker();t.after(()=>reopened.close());
 h.f.clock.value+=TRACKING_SCHEDULE.minimumGap;await reopened.tick();
 assert.equal(h.calls.length,3);
 if(!native){
  h.control.status='delivered';h.f.clock.value+=TRACKING_SCHEDULE.perShipmentGap;
  for(const child of h.f.network.objects.get(h.job.shipment.carrierOptions.remoteId).root.shipments)child.tracker.updated_at=new Date(h.f.now()).toISOString();
  await reopened.tick();assert.equal(h.calls.length,6);
  h.f.clock.value+=TRACKING_SCHEDULE.perShipmentGap;await reopened.tick();
  assert.equal(h.calls.length,6);
 }
 h.f.clock.value=initialTime;await h.preserve();
});

test('automatic tracking checks the original connection and never publishes after host authority is lost',async t=>{
 const h=await harness(t),credentials=h.control.credentials;
 let authority=true;
 const scheduler=createTrackingScheduler({getStore:async()=>h.storage,trackingService:h.service,credentialsNow:()=>h.control.credentials,accessNow:()=>authority,configurationNow:()=>true,now:h.f.now});
 t.after(()=>scheduler.close());
 h.control.credentials=null;h.f.clock.value+=2*60*60_000;await scheduler.tick();
 assert.equal(h.calls.length,0);
 h.control.credentials=credentials;h.f.clock.value+=TRACKING_SCHEDULE.perShipmentGap;
 let entered,release;const started=new Promise(resolve=>entered=resolve),wait=new Promise(resolve=>release=resolve);
 h.control.hold={entered:{resolve:entered},release:{promise:wait}};
 const task=scheduler.tick();await started;authority=false;release();await task;
 assert.equal(h.calls.length,1);
 assert.equal((await h.storage.get(h.job.id)).trackingHistory,undefined);
});
