import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,scryptSync,createDecipheriv} from 'node:crypto';
import path from 'node:path';
import {createCancellationBrowserFixture} from './cancellation-s05-browser-server.mjs';
import {createBackupService,applyPendingRestore,validatePortableBusinessEntries} from '../lib/backups.mjs';
import {createShipmentStore} from '../lib/shipment-store.mjs';
import {createStore} from '../lib/store.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createCancellationService} from '../lib/cancellation-service.mjs';
const phrase='SYNTHETIC separate recovery phrase S05';
function portable(bytes){
 const value=JSON.parse(bytes),key=scryptSync(phrase,Buffer.from(value.salt,'base64'),32,{N:32768,r:8,p:1,maxmem:64*1024*1024}),header={format:value.format,createdAt:value.createdAt,cipher:value.cipher,kdf:value.kdf,salt:value.salt,iv:value.iv},decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(value.iv,'base64'));decipher.setAAD(Buffer.from(JSON.stringify(header)));decipher.setAuthTag(Buffer.from(value.tag,'base64'));return JSON.parse(Buffer.concat([decipher.update(Buffer.from(value.ciphertext,'base64')),decipher.final()]).toString('utf8'));
}
test('genuine protected three-register observations survive checked backup, fresh-owner staged restart and exact receipt recovery with purchasing still disabled',async t=>{
 const f=await createCancellationBrowserFixture();t.after(()=>f.stop());const id=f.metadata.scenario.shipmentId,original=await f.request(0,'/api/shipments/'+id),requestId=randomUUID(),result=await f.request(0,'/api/shipments/'+id+'/cancellation-status',{requestId,sourceBinding:original.cancellation.sourceBinding,expectedCheckCount:0,confirmed:true}),saved=await f.jobs.get(id);
 assert.equal(saved.cancellationChecks.length,1);assert.equal(result.status,'void_requested');
 const source=await createBackupService({store:f.store,cipher:f.cipher,restrictPermissions:false});await source.setup({folder:path.join(f.root,'Checked Backups'),passphrase:phrase,automatic:false});const capacity=await source.capacityStatus();assert.equal(capacity.rows.find(row=>row.id==='shipments').nestedLimits.cancellationObservations,32);
 const created=await source.create(),download=await source.download(created.id),backup=download.bytes.toString('utf8'),clear=portable(backup),record=clear.entries.find(row=>row.path==='shipments/'+id+'.protected.json');
 assert.deepEqual(record.data.cancellationChecks,saved.cancellationChecks);assert.ok(validatePortableBusinessEntries(clear.entries));
 for(const change of [data=>data.cancellationChecks[0].boxes[0].trackingNumber='OTHER ORIGINAL',data=>data.cancellationChecks[0].extraPayment={paid:true},data=>data.cancellationChecks[0].actor.staffId=randomUUID()]){const bad=structuredClone(clear.entries);change(bad.find(row=>row.path===record.path).data);assert.throws(()=>validatePortableBusinessEntries(bad));}
 const directory=path.join(f.root,'Replacement','Data'),target=await createStore({directory,cipher:f.cipher,restrictPermissions:false}),security=createSecurity({store:target});await security.setupManager('975310');const originalOwnerHash=target.read().managerPinHash,restore=await createBackupService({store:target,cipher:f.cipher,restrictPermissions:false}),inspection=await restore.inspect({backup,passphrase:phrase});
 await restore.stageRestore({backup,passphrase:phrase,inspectionDigest:inspection.inspectionDigest,confirmed:true});const applied=await applyPendingRestore({directory,cipher:f.cipher,restrictPermissions:false});assert.equal(applied.applied,true);
 const reopened=await createStore({directory,cipher:f.cipher,restrictPermissions:false}),jobs=await createShipmentStore({directory:path.join(directory,'shipments'),cipher:f.cipher,restrictPermissions:false}),restored=await jobs.get(id);assert.deepEqual(restored.cancellationChecks,saved.cancellationChecks);assert.equal(restored.status,'void_requested');assert.equal(reopened.read().managerPinHash,originalOwnerHash);assert.ok(Number.isSafeInteger(reopened.read().restoreReviewRequired?.at));assert.equal(reopened.read().shipping.verifiedAt,undefined);
 const service=createCancellationService({getStore:async()=>jobs,credentialsNow(){throw Error('Receipt lookup must not consult current credentials');},fetchImpl(){throw Error('Receipt lookup must never contact the provider');}}),receipt=await service.receipt(id,requestId,{authorizeNow:()=>true});assert.deepEqual(receipt.observation,saved.cancellationChecks[0]);assert.equal(receipt.summary.latest.aggregate,'partial');
 const state=await f.status();assert.equal(state.scenario.externalEffectsPreserved,true);assert.equal(state.scenario.moneyPreserved,true);assert.equal(state.printerSpoolsPreserved,true);
});
test('an actual protected original changed midstream is refused at the next full boundary before append or private delivery',async t=>{
 const f=await createCancellationBrowserFixture();t.after(()=>f.stop());const id=f.metadata.scenario.shipmentId,original=await f.request(0,'/api/shipments/'+id),labels=JSON.stringify((await f.jobs.get(id)).labels);await fetch(f.metadata.controlOrigin+'/scenario/hold-body');
 const pending=f.request(0,'/api/shipments/'+id+'/cancellation-status',{requestId:randomUUID(),sourceBinding:original.cancellation.sourceBinding,expectedCheckCount:0,confirmed:true});pending.catch(()=>{});let waiting=false;for(let i=0;i<200;i++){if((await f.status()).scenario.waiting){waiting=true;break;}await new Promise(r=>setTimeout(r,10));}assert.equal(waiting,true);
 await f.jobs.update(id,next=>{next.ticketNumber='SYNTHETIC newer protected source';});const changed=await f.jobs.get(id);await fetch(f.metadata.controlOrigin+'/scenario/release');await assert.rejects(pending,e=>e.status===409&&e.body?.code==='CANCELLATION_CHECK_CHANGED'&&!e.body?.cancellationObservation);assert.deepEqual(await f.jobs.get(id),changed);assert.equal(changed.cancellationChecks,undefined);assert.equal(JSON.stringify(changed.labels),labels);
 const state=await f.status();assert.equal(state.scenario.externalEffectsPreserved,true);assert.equal(state.scenario.moneyPreserved,true);assert.equal(state.printerSpoolsPreserved,true);
});
