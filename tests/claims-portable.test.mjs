import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createStore} from '../lib/store.mjs';
import {createClaimsStore,CLAIMS_PATH,CLAIMS_FORMAT,MAX_CLAIMS,MAX_CLAIM_HISTORY,validateClaimsSnapshot} from '../lib/claims.mjs';
import {createBackupService,applyPendingRestore,capturePortableRescueSource,materializePortableBusinessEntries,validatePortableBusinessEntries} from '../lib/backups.mjs';
import {createContinuitySource} from '../lib/continuity-source.mjs';
import {buildCapacityRegistry} from '../lib/capacity-registry.mjs';
import {syntheticCipher} from './owner-health-canonical240-fixture.mjs';
import {rewriteBackupFixture} from './portable-backup-fixture.mjs';

const input={carrier:'ups',reason:'damaged',trackingNumber:'SYNTHETIC-TRACKING',customerName:'Synthetic Customer',shipDate:'2026-04-12',claimAmountCents:3499};
const actor={name:'Synthetic Clerk'};
const openClaims=(directory,cipher)=>createClaimsStore({directory:path.join(directory,'claims'),cipher,restrictPermissions:false});
const claimEntry=entries=>entries.find(entry=>entry.path===CLAIMS_PATH);

async function fixture(t){
  const root=await mkdtemp(path.join(tmpdir(),'shipsimple-claims-portable-'));
  t.after(async()=>{
    assert.equal(path.dirname(root),path.resolve(tmpdir()));
    assert.ok(path.basename(root).startsWith('shipsimple-claims-portable-'));
    await rm(root,{recursive:true,force:true});
  });
  const directory=path.join(root,'Data'),cipher=syntheticCipher('synthetic-claims');
  const store=await createStore({directory,cipher,restrictPermissions:false});
  await store.update(data=>{data.settings.businessName='Synthetic original';});
  const claims=await openClaims(directory,cipher);
  const created=await claims.createClaim(input,{actor,stationName:'Front'});
  return {root,directory,cipher,store,claims,created};
}

test('v1 claims survive encrypted restore, rescue capture and an incremental spare-register copy',async t=>{
  const {root,directory,cipher,store,claims,created}=await fixture(t);
  const source=createContinuitySource({directory,cipher});
  const first=await source.capture({force:true});
  assert.equal(claimEntry(first.changes).envelope.format,CLAIMS_FORMAT);
  await claims.updateClaim(created.id,{status:'filed',carrierClaimNumber:'SAMPLE-123',note:'Box inspected'},{actor});
  const snapshot=claims.read();
  const delta=await source.capture({baseManifest:first.manifest,force:true});
  assert.deepEqual(delta.changes.map(entry=>entry.path),[CLAIMS_PATH]);
  const entries=first.changes.map(entry=>entry.path===CLAIMS_PATH?claimEntry(delta.changes):entry);
  const spare=path.join(root,'Spare'),spareCipher=syntheticCipher('synthetic-spare');
  await materializePortableBusinessEntries({directory:spare,cipher:spareCipher,entries,restrictPermissions:false});
  assert.deepEqual((await openClaims(spare,spareCipher)).read(),snapshot);
  const rescue=await capturePortableRescueSource({directory,cipher});
  assert.equal(rescue.validation.canStageForRecovery,true);
  assert.deepEqual(claimEntry(rescue.entries).data,snapshot);
  const capacity=buildCapacityRegistry({entries}).rows.find(row=>row.id==='claims');
  const count=capacity.metrics.find(metric=>metric.id==='claims.claims');
  assert.equal(count.value,1);
  assert.equal(count.limit,MAX_CLAIMS);
  assert.equal(validatePortableBusinessEntries(entries.filter(row=>row.path!==CLAIMS_PATH)).files,entries.length-1);

  const backups=await createBackupService({store,cipher,restrictPermissions:false});
  const passphrase='Synthetic claim recovery phrase';
  await backups.setup({folder:path.join(root,'Backups'),passphrase,automatic:false});
  const made=await backups.create();
  const backup=(await backups.download(made.id)).bytes.toString('utf8');
  assert.ok(!backup.includes(input.trackingNumber));
  const target=path.join(root,'Replacement'),targetCipher=syntheticCipher('synthetic-replacement');
  const replacement=await createStore({directory:target,cipher:targetCipher,restrictPermissions:false});
  await replacement.update(data=>{data.settings.businessName='Synthetic previous';});
  const recovery=await createBackupService({store:replacement,cipher:targetCipher,restrictPermissions:false});
  const forged=rewriteBackupFixture(backup,passphrase,record=>{claimEntry(record.entries).data.claims[0].payoutReceivedCents=-100;});
  await assert.rejects(recovery.inspect({backup:forged,passphrase}),{code:'BACKUP_INVALID_DATA'});
  const {inspectionDigest}=await recovery.inspect({backup,passphrase});
  await recovery.stageRestore({backup,passphrase,confirmed:true,inspectionDigest});
  assert.equal((await applyPendingRestore({directory:target,cipher:targetCipher,restrictPermissions:false})).applied,true);
  const restored=await openClaims(target,targetCipher);
  assert.deepEqual(restored.read(),snapshot);
  assert.equal((await restored.createClaim(input,{actor})).claimCode.slice(-3),'002');
});

test('malformed authenticated claims cannot silently become an empty store or enter a spare copy',async t=>{
  const {directory,cipher,claims}=await fixture(t);
  const file=path.join(directory,CLAIMS_PATH);
  const envelope=JSON.parse(await readFile(file,'utf8'));
  const malformed={...claims.read(),nextSequence:1};
  const bytes=JSON.stringify({...envelope,ciphertext:await cipher.encrypt(JSON.stringify(malformed))});
  await writeFile(file,bytes);
  await assert.rejects(openClaims(directory,cipher),{code:'CLAIMS_INVALID_DATA'});
  await assert.rejects(capturePortableRescueSource({directory,cipher}),{code:'BACKUP_INVALID_DATA'});
  await assert.rejects(createContinuitySource({directory,cipher}).capture({force:true}),{code:'BACKUP_INVALID_DATA'});
  assert.equal(await readFile(file,'utf8'),bytes);
});

test('the edit fingerprint rejects stale writes inside the queue even with a fixed clock',async()=>{
  const store=await createClaimsStore({memory:true,now:()=>Date.UTC(2026,9,1)});
  const created=await store.createClaim(input,{actor});
  const opened=store.list().claims[0];
  assert.equal(opened.editFingerprint,created.editFingerprint);
  const first=store.updateClaim(created.id,{expectedFingerprint:opened.editFingerprint,status:'paid_to_store',
    payoutReceivedCents:3499,customerReimbursedCents:2500},{actor});
  const stale=store.updateClaim(created.id,{expectedFingerprint:opened.editFingerprint,status:'draft',
    payoutReceivedCents:0,customerReimbursedCents:0,note:'From the old view'},{actor});
  const saved=await first;
  await assert.rejects(stale,{code:'CLAIMS_CHANGED',status:409});
  assert.equal(saved.updatedAt,opened.updatedAt);
  assert.notEqual(saved.editFingerprint,opened.editFingerprint);
  assert.equal(store.list().claims[0].editFingerprint,saved.editFingerprint);
  const next=await store.updateClaim(saved.id,{expectedFingerprint:saved.editFingerprint,note:'Reviewed latest'},{actor});
  assert.equal(next.payoutReceivedCents,3499);
  assert.equal(next.customerReimbursedCents,2500);
  assert.equal(next.status,'paid_to_store');
  assert.equal(next.history.length,3);
  const snapshot=validateClaimsSnapshot(store.read());
  assert.equal('editFingerprint' in snapshot.claims[0],false);
  const replay=await store.createClaim({...input,requestId:created.requestId},{actor});
  assert.equal(replay.editFingerprint,next.editFingerprint);
  assert.deepEqual(store.read(),snapshot);
});

test('snapshot validation accepts rolled history and rejects corrupt identifiers, values, dates and events',async()=>{
  const claims=await createClaimsStore({memory:true});
  const created=await claims.createClaim(input,{actor});
  await claims.createClaim(input,{actor});
  for(let i=0;i<MAX_CLAIM_HISTORY;i++)await claims.updateClaim(created.id,{note:'Sample update '+i},{actor});
  assert.equal(validateClaimsSnapshot(claims.read()).claims[0].history.length,MAX_CLAIM_HISTORY);
  for(const change of [
    s=>{s.format='unknown';},s=>{s.claims[1].id=s.claims[0].id;},
    s=>{s.claims[1].requestId=s.claims[0].requestId;},s=>{s.claims[1].claimCode=s.claims[0].claimCode;},
    s=>{s.claims[1].status='invented';},s=>{s.claims[0].deadlineDate='2026-02-30';},
    s=>{s.claims[0].history[1].by=null;},s=>{s.claims[0].history=[];},
    s=>{s.claims[0].claimAmountCents=0.5;},s=>{s.claims[0].customerName='<unsafe>';},
    s=>{s.claims[0].unknown=true;},
  ]){
    const state=claims.read();
    change(state);
    assert.throws(()=>validateClaimsSnapshot(state),{code:'CLAIMS_INVALID_DATA'});
  }
});

test('queued creates, updates and a switch before publication preserve the previous claims file',async t=>{
  const {directory,claims,created}=await fixture(t);
  const original=claims.read(),file=path.join(directory,CLAIMS_PATH),bytes=await readFile(file);
  let signedIn=true;
  const authorizeNow=()=>{if(!signedIn)throw Error('Employee changed');};
  const create=claims.createClaim(input,{actor,authorizeNow});
  const update=claims.updateClaim(created.id,{status:'filed'},{actor,authorizeNow});
  signedIn=false;
  await Promise.all([assert.rejects(create,/Employee changed/),assert.rejects(update,/Employee changed/)]);
  let checks=0;
  await assert.rejects(claims.updateClaim(created.id,{status:'filed'},{actor,authorizeNow(){
    if(++checks>1)throw Error('Employee changed before save');
  }}),/Employee changed before save/);
  assert.deepEqual(claims.read(),original);
  assert.deepEqual(await readFile(file),bytes);
  assert.deepEqual(await readdir(path.dirname(file)),['state.protected.json']);
});
