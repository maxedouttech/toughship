import test from 'node:test';
import assert from 'node:assert/strict';
import {createCipheriv,createDecipheriv,randomBytes,randomUUID,createHash,scryptSync} from 'node:crypto';
import {mkdtemp,readFile,readdir,rm,writeFile,mkdir,rename,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createStore,createMemoryStore} from '../lib/store.mjs';
import {createShipmentStore} from '../lib/shipment-store.mjs';
import {createOperationsStore} from '../lib/operations.mjs';
import {buildReport,createReportStore} from '../lib/reports.mjs';
import {createBackupService,applyPendingRestore} from '../lib/backups.mjs';
import {createBackupApi} from '../lib/backup-api.mjs';

const SECRET='A recovery phrase only for fixtures',NOW=Date.parse('2026-10-21T18:00:00Z');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
function testCipher(id='fixture-windows-user-A') {const key=randomBytes(32);return {id,async encrypt(text){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,cipher.update(text,'utf8'),cipher.final(),cipher.getAuthTag()]).toString('base64');},async decrypt(text){const bytes=Buffer.from(text,'base64'),decipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));decipher.setAuthTag(bytes.subarray(-16));return Buffer.concat([decipher.update(bytes.subarray(12,-16)),decipher.final()]).toString('utf8');}};}
async function fixture(t,{recordStatus='purchased',isBusy=()=>false}={}) {
  const root=await mkdtemp(path.join(tmpdir(),'shipsimple-backups-test-'));
  t.after(async()=>{const absolute=path.resolve(root);if(!absolute.startsWith(path.join(path.resolve(tmpdir()),'shipsimple-backups-test-')))throw Error('Unexpected cleanup path');await rm(absolute,{recursive:true,force:true});});
  const directory=path.join(root,'Counter Data é'),cipher=testCipher(),store=await createStore({directory,cipher,restrictPermissions:false});
  await store.update(data=>{data.settings.businessName='PRIVATE BACKUP FIXTURE';data.carriers={ups:{clientSecret:'SECRET-FIXTURE-ONLY'}};data.shipping={printerName:'FAKE ZD421',verifiedAt:NOW,enabledCarriers:['ups'],dpi:203,test:{id:'old'},dhl4x6Validated:true};data.managerPinHash='OLD-LOCAL-MANAGER-HASH';});
  const shipments=await createShipmentStore({directory:path.join(directory,'shipments'),cipher,restrictPermissions:false,now:()=>NOW});
  const record=await shipments.create({id:randomUUID(),quoteId:randomUUID(),createdAt:NOW,carrier:'ups',status:recordStatus,serviceName:'Ground',customerTotalCents:1200,carrierEstimateCents:1000,carrierChargeCents:1000,payment:{confirmed:true},trackingNumber:'TESTTRACK1'});
  const reports=await createReportStore({directory:path.join(directory,'reports'),cipher,restrictPermissions:false,now:()=>NOW});await reports.save(buildReport({records:[record]}));
  const operations=await createOperationsStore({directory:path.join(directory,'operations'),cipher,restrictPermissions:false});await operations.saveStaff({name:'QA',staff:'QA'});
  let clock=NOW;const backups=await createBackupService({store,cipher,restrictPermissions:false,now:()=>clock,isBusy});
  const folder=path.join(root,'Backup drive é');await backups.setup({folder,passphrase:SECRET,automatic:false});
  return {root,directory,cipher,store,shipments,record,reports,backups,folder,setTime:value=>{clock=value;}};
}
async function fileBackup(f){const metadata=await f.backups.create();const {bytes}=await f.backups.download(metadata.id);return {metadata,backup:bytes.toString('utf8'),bytes};}
function rewritePortable(backup,mutate){const value=JSON.parse(backup),key=scryptSync(SECRET,Buffer.from(value.salt,'base64'),32,{N:32768,r:8,p:1,maxmem:64*1024*1024}),header={format:value.format,createdAt:value.createdAt,cipher:value.cipher,kdf:value.kdf,salt:value.salt,iv:value.iv};const decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(value.iv,'base64'));decipher.setAAD(Buffer.from(JSON.stringify(header)));decipher.setAuthTag(Buffer.from(value.tag,'base64'));const clear=JSON.parse(Buffer.concat([decipher.update(Buffer.from(value.ciphertext,'base64')),decipher.final()]).toString());mutate(clear);const cipher=createCipheriv('aes-256-gcm',key,Buffer.from(value.iv,'base64'));cipher.setAAD(Buffer.from(JSON.stringify(header)));const encrypted=Buffer.concat([cipher.update(JSON.stringify(clear)),cipher.final()]);return JSON.stringify({...header,tag:cipher.getAuthTag().toString('base64'),sha256:digest(encrypted),ciphertext:encrypted.toString('base64')});}

test('portable backup is verified encrypted data with all local records and no backup passphrase or plaintext file',async t=>{
  const f=await fixture(t),{metadata,backup,bytes}=await fileBackup(f);
  assert.equal(metadata.counts.shipments,1);assert.equal(metadata.counts.reports,1);assert.equal(metadata.counts.hasOperations,true);assert.equal(metadata.counts.files,5);
  for(const secret of ['PRIVATE BACKUP FIXTURE','SECRET-FIXTURE-ONLY',SECRET,'OLD-LOCAL-MANAGER-HASH'])assert.equal(backup.includes(secret),false);
  const inspection=await f.backups.inspect({backup,passphrase:SECRET});assert.equal(inspection.inspectionDigest,digest(bytes));assert.equal(inspection.counts.files,5);assert.equal(inspection.createdAt,NOW);
  const status=await f.backups.status();assert.equal(status.lastSuccessAt,NOW);assert.equal(status.lastError,null);assert.equal(Object.hasOwn(status,'passphrase'),false);
  assert.deepEqual((await readdir(f.folder)).filter(name=>!name.endsWith('.shipbackup')),[]);
  const config=await readFile(path.join(f.directory,'backup-settings.protected.json'),'utf8');assert.equal(config.includes(SECRET),false);
});

test('wrong passphrase, altered header/tag/ciphertext, expensive KDF and oversized input are rejected',async t=>{
  const f=await fixture(t),{backup}=await fileBackup(f);
  await assert.rejects(f.backups.inspect({backup,passphrase:'Wrong password definitely long enough'}),{code:'BACKUP_PASSWORD_OR_DAMAGE'});
  const mutations=[value=>{value.createdAt++;},value=>{value.tag=Buffer.alloc(16).toString('base64');},value=>{value.ciphertext=Buffer.from('tampered').toString('base64');},value=>{value.kdf.N=2**30;}];
  for(const mutate of mutations){const value=JSON.parse(backup);mutate(value);await assert.rejects(f.backups.inspect({backup:JSON.stringify(value),passphrase:SECRET}));}
  await assert.rejects(f.backups.inspect({backup:'x'.repeat(96*1024*1024+1),passphrase:SECRET}),{code:'BACKUP_TOO_LARGE'});
  assert.equal((await f.store.read()).settings.businessName,'PRIVATE BACKUP FIXTURE');
});

test('authenticated backup payload still rejects traversal, duplicate paths, missing records and invalid operations',async t=>{
  const f=await fixture(t),{backup}=await fileBackup(f);
  for(const mutate of [payload=>{payload.entries[0].path='../outside.protected.json';},payload=>{payload.entries.push(payload.entries[0]);},payload=>{payload.entries=payload.entries.filter(entry=>!entry.path.startsWith('shipments/')||entry.path.endsWith('index.protected.json'));},payload=>{payload.entries.find(entry=>entry.path==='operations/state.protected.json').data.intakes=[{}];}])await assert.rejects(f.backups.inspect({backup:rewritePortable(backup,mutate),passphrase:SECRET}));
});

test('backup holds, incomplete journal and unexpected protected files fail visibly without replacing data',async t=>{
  const f=await fixture(t);await f.store.update(data=>{data.shippingHold={id:f.record.id};});
  await assert.rejects(f.backups.create(),{code:'BACKUP_BUSY'});assert.match((await f.backups.status()).lastError,/purchase|hold/);
  await f.store.update(data=>{delete data.shippingHold;});
  const indexFile=path.join(f.directory,'shipments','index.protected.json'),envelope=JSON.parse(await readFile(indexFile,'utf8')),index=JSON.parse(await f.cipher.decrypt(envelope.ciphertext));index.records[0].storageStatus='incomplete';envelope.ciphertext=await f.cipher.encrypt(JSON.stringify(index));await writeFile(indexFile,JSON.stringify(envelope));
  await assert.rejects(f.backups.create(),{code:'BACKUP_INCOMPLETE'});delete index.records[0].storageStatus;envelope.ciphertext=await f.cipher.encrypt(JSON.stringify(index));await writeFile(indexFile,JSON.stringify(envelope));
  await mkdir(path.join(f.directory,'unknown'));await writeFile(path.join(f.directory,'unknown','extra.protected.json'),'{}');await assert.rejects(f.backups.create(),{code:'BACKUP_INVALID_DATA'});
  assert.equal((await readdir(f.folder)).length,0);
});

test('local folder validation rejects data ancestors, descendants and symlink/junction paths',async t=>{
  const f=await fixture(t);
  for(const folder of [f.directory,path.join(f.directory,'backups'),f.root,'relative-path'])await assert.rejects(f.backups.setup({folder,passphrase:SECRET,automatic:true}),{code:'BACKUP_UNSAFE_PATH'});
  const linked=path.join(f.root,'Linked Backups');try{await symlink(f.folder,linked,process.platform==='win32'?'junction':'dir');}catch(error){if(error.code==='EPERM'){t.diagnostic('Symlink creation unavailable for this test account');return;}throw error;}
  await assert.rejects(f.backups.setup({folder:linked,passphrase:SECRET,automatic:true}),{code:'BACKUP_UNSAFE_PATH'});
});

test('recovery works with a different Windows cipher, preserves old data, disables purchases and retains uncertain jobs',async t=>{
  const f=await fixture(t,{recordStatus:'purchase_unknown'}),{backup}=await fileBackup(f),otherCipher=testCipher('fixture-windows-user-B'),target=path.join(f.root,'Replacement PC Data');
  const otherStore=await createStore({directory:target,cipher:otherCipher,restrictPermissions:false});await otherStore.update(data=>{data.settings.businessName='PREVIOUS REPLACEMENT DATA';});
  const recovery=await createBackupService({store:otherStore,cipher:otherCipher,restrictPermissions:false,now:()=>NOW+1});const inspection=await recovery.inspect({backup,passphrase:SECRET});
  await assert.rejects(recovery.stageRestore({backup,passphrase:SECRET,confirmed:true,inspectionDigest:'wrong'}),{code:'RESTORE_INSPECTION_REQUIRED'});
  await assert.rejects(recovery.stageRestore({backup,passphrase:SECRET,confirmed:false,inspectionDigest:inspection.inspectionDigest}),{code:'RESTORE_CONFIRMATION_REQUIRED'});
  await recovery.stageRestore({backup,passphrase:SECRET,confirmed:true,inspectionDigest:inspection.inspectionDigest});
  assert.equal(otherStore.read().settings.businessName,'PREVIOUS REPLACEMENT DATA');assert.equal(otherStore.read().maintenanceRestorePending,true);assert.equal((await recovery.status()).restorePending,true);
  const applied=await applyPendingRestore({directory:target,cipher:otherCipher,restrictPermissions:false,now:()=>NOW+2});assert.equal(applied.applied,true);
  const restored=await createStore({directory:target,cipher:otherCipher,restrictPermissions:false}),old=await createStore({directory:applied.previousDirectory,cipher:otherCipher,restrictPermissions:false});
  assert.equal(restored.read().settings.businessName,'PRIVATE BACKUP FIXTURE');assert.equal(old.read().settings.businessName,'PREVIOUS REPLACEMENT DATA');assert.deepEqual(restored.read().shipping.enabledCarriers,[]);assert.equal(restored.read().shipping.verifiedAt,undefined);assert.equal(restored.read().shipping.test,undefined);assert.equal(restored.read().shipping.dhl4x6Validated,false);assert.ok(restored.read().restoreReviewRequired);assert.equal(restored.read().maintenanceRestorePending,undefined);
  const restoredShipments=await createShipmentStore({directory:path.join(target,'shipments'),cipher:otherCipher,restrictPermissions:false});assert.equal((await restoredShipments.get(f.record.id)).status,'purchase_unknown');
  const restoredReports=await createReportStore({directory:path.join(target,'reports'),cipher:otherCipher,restrictPermissions:false});assert.equal((await restoredReports.list()).length,1);
  assert.equal(await applyPendingRestore({directory:target,cipher:otherCipher,restrictPermissions:false}),null);
});

test('failed directory swap rolls the original back and a later restart safely completes',async t=>{
  const f=await fixture(t),{backup}=await fileBackup(f),inspection=await f.backups.inspect({backup,passphrase:SECRET});await f.store.update(data=>{data.settings.businessName='CURRENT ORIGINAL';});await f.backups.stageRestore({backup,passphrase:SECRET,confirmed:true,inspectionDigest:inspection.inspectionDigest});
  let calls=0;await assert.rejects(applyPendingRestore({directory:f.directory,cipher:f.cipher,restrictPermissions:false,renameImpl:async(a,b)=>{calls++;if(calls===2)throw Error('simulated disk failure');return rename(a,b);}}),{code:'RESTORE_APPLY_FAILED'});
  const original=await createStore({directory:f.directory,cipher:f.cipher,restrictPermissions:false});assert.equal(original.read().settings.businessName,'CURRENT ORIGINAL');
  const applied=await applyPendingRestore({directory:f.directory,cipher:f.cipher,restrictPermissions:false});assert.equal(applied.applied,true);assert.equal((await createStore({directory:f.directory,cipher:f.cipher,restrictPermissions:false})).read().settings.businessName,'PRIVATE BACKUP FIXTURE');
});

test('startup resumes after old directory moved and recognizes already completed directory swaps',async t=>{
  for(const phase of ['old_moved','new_moved']) {
    const f=await fixture(t),{backup}=await fileBackup(f),inspection=await f.backups.inspect({backup,passphrase:SECRET});await f.backups.stageRestore({backup,passphrase:SECRET,confirmed:true,inspectionDigest:inspection.inspectionDigest});
    const pending=path.join(f.root,`.${path.basename(f.directory)}-pending-restore.json`),envelope=JSON.parse(await readFile(pending,'utf8')),data=JSON.parse(await f.cipher.decrypt(envelope.ciphertext));await rename(f.directory,path.join(f.root,data.previousName));if(phase==='new_moved')await rename(path.join(f.root,data.stageName),f.directory);
    const applied=await applyPendingRestore({directory:f.directory,cipher:f.cipher,restrictPermissions:false});assert.equal(applied.applied,true);assert.equal((await createStore({directory:f.directory,cipher:f.cipher,restrictPermissions:false})).read().settings.businessName,'PRIVATE BACKUP FIXTURE');
  }
});

test('staged file tampering never moves or replaces current data',async t=>{
  const f=await fixture(t),{backup}=await fileBackup(f),inspection=await f.backups.inspect({backup,passphrase:SECRET});await f.backups.stageRestore({backup,passphrase:SECRET,confirmed:true,inspectionDigest:inspection.inspectionDigest});const stage=(await readdir(f.root)).find(name=>name.startsWith(`.${path.basename(f.directory)}-restore-`));await writeFile(path.join(f.root,stage,'settings.protected.json'),'{}');await assert.rejects(applyPendingRestore({directory:f.directory,cipher:f.cipher,restrictPermissions:false}),{code:'RESTORE_PENDING_INVALID'});assert.equal((await createStore({directory:f.directory,cipher:f.cipher,restrictPermissions:false})).read().settings.businessName,'PRIVATE BACKUP FIXTURE');
});

test('automatic backups are opt-in, at most daily while running, retain dated copies and surface failures',async t=>{
  let currentBusy=false;const f=await fixture(t,{isBusy:()=>currentBusy});assert.equal(await f.backups.tick(),null);
  await f.backups.setup({folder:f.folder,passphrase:SECRET,automatic:true});await f.backups.tick();assert.equal((await readdir(f.folder)).length,1);assert.equal(await f.backups.tick(),null);f.setTime(NOW+24*60*60*1000);await f.backups.tick();assert.equal((await readdir(f.folder)).length,2);
  f.setTime(NOW+2*24*60*60*1000);currentBusy=true;await assert.rejects(f.backups.tick(),{code:'BACKUP_BUSY'});const status=await f.backups.status();assert.equal(status.lastSuccessAt,NOW+24*60*60*1000);assert.match(status.lastError,/purchase|hold/);
  f.backups.start();await f.backups.stop();
});

test('backup APIs require manager access before reading secret payload fields and memory previews do not write',async()=>{
  const backups=await createBackupService({store:createMemoryStore()}),status=await backups.status();assert.equal(status.available,false);
  let touched=false;const payload={get passphrase(){touched=true;return SECRET;}};const security={requireManager(){throw Object.assign(new Error('manager locked'),{status:401});}};const api=createBackupApi({backups,security});await assert.rejects(api.handle({method:'POST'},{},new URL('http://127.0.0.1:4173/api/backups/inspect'),{},payload),/manager locked/);assert.equal(touched,false);
  const output={writeHead(status){this.status=status;},end(body){this.body=JSON.parse(body);}};const unlocked=createBackupApi({backups,security:{requireManager(){}}});await unlocked.handle({method:'POST'},output,new URL('http://127.0.0.1:4173/api/backups/create'),{},{});assert.equal(output.status,409);assert.equal(output.body.code,'BACKUP_UNAVAILABLE');
});

test('invalid encrypted backup settings disable automation and show a recoverable setup error',async t=>{
  const f=await fixture(t),invalid={version:2,folder:f.folder,passphrase:SECRET,automatic:true};await writeFile(path.join(f.directory,'backup-settings.protected.json'),JSON.stringify({format:'shipsimple-backup-settings-v1',cipher:f.cipher.id,ciphertext:await f.cipher.encrypt(JSON.stringify(invalid))}));
  const restarted=await createBackupService({store:f.store,cipher:f.cipher,restrictPermissions:false});const status=await restarted.status();assert.equal(status.configured,false);assert.equal(status.automatic,false);assert.match(status.lastError,/Set up backups again/);assert.equal(await restarted.tick(),null);assert.equal((await readdir(f.folder)).length,0);
});

test('a purchase beginning during staging prevents the pending recovery commit',async t=>{
  const f=await fixture(t),{backup}=await fileBackup(f);let armed=true,observedInProgress=false,recovery;
  const cipher={...f.cipher,encrypt:async text=>{if(armed&&text.includes('restoreReviewRequired')){armed=false;observedInProgress=(await recovery.status()).restoreInProgress;await f.store.update(data=>{data.shippingHold={id:f.record.id};});}return f.cipher.encrypt(text);}};
  recovery=await createBackupService({store:f.store,cipher,restrictPermissions:false});const inspection=await recovery.inspect({backup,passphrase:SECRET});await assert.rejects(recovery.stageRestore({backup,passphrase:SECRET,confirmed:true,inspectionDigest:inspection.inspectionDigest}),{code:'BACKUP_BUSY'});assert.equal(observedInProgress,true);assert.equal((await recovery.status()).restorePending,false);assert.equal((await recovery.status()).restoreInProgress,false);assert.equal(f.store.read().maintenanceRestorePending,undefined);assert.equal(await applyPendingRestore({directory:f.directory,cipher:f.cipher,restrictPermissions:false}),null);
});
