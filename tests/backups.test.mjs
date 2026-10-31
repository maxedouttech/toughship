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
import {createRegisterStore} from '../lib/register-store.mjs';
import {readRegisterCheckpoint,REGISTER_CHECKPOINT_V2_FORMAT,REGISTER_FORMAT,buildRegisterCheckpoint,createRegisterPortableSeal,registerHistoryDigest} from '../lib/register-history.mjs';
import {initialRegisterState} from '../lib/register.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {validateShippingPriceRules} from '../dist/shipping-pricing-core.mjs';
import {createCustomerAccountsStore} from '../lib/customer-accounts-store.mjs';
import {createCustomerAccounts,COUNTER_SERVICES} from '../lib/customer-accounts.mjs';
import {upsImageTo300Zpl} from '../lib/ups-label-raster.mjs';
import {pngImage} from './ups300-fixture.mjs';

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

async function registerHistory(f){const register=await createRegisterStore({directory:path.join(f.directory,'register'),cipher:f.cipher,restrictPermissions:false,business:()=>f.store.read().settings,now:()=>NOW}),taxRules=Object.fromEntries(['products','packing','postage','services'].map(name=>[name,{exempt:true}]));await register.configure({requestId:randomUUID(),expectedRevision:0,taxRules});await register.saveCatalog({requestId:randomUUID(),expectedRevision:0,items:[]});for(let i=0;i<42;i++){let cart=await register.createCart({requestId:randomUUID()});cart=await register.addService(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,name:'ISOLATED CHECKPOINT RECEIPT',amountCents:100});await register.pay(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,tenderType:'cash',tenderedCents:100});}return register;}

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

test('v2 backups contain compact seals and all originals, and restore cache parts last for a different Windows user',async t=>{
  const f=await fixture(t),register=await registerHistory(f),original=register.read(),sourceCheckpoint=await readRegisterCheckpoint({directory:path.join(f.directory,'register'),cipher:f.cipher}),staff=await createStaffStore({directory:path.join(f.directory,'staff'),cipher:f.cipher,restrictPermissions:false});await staff.update(()=>{});
  await f.store.update(data=>{data.shippingPricing={revision:1,rules:validateShippingPriceRules([{id:'ups-fixture',carrier:'ups',service:'Ground',markupPercent:'20',flatFee:'0.00',minimumPrice:'0.00',enabled:true}]),updatedAt:NOW};data.shippingAssistance={revision:1,verifyDeliveryAddress:false,tracking:false};});
  const {backup,metadata}=await fileBackup(f);let payload;rewritePortable(backup,value=>{payload=structuredClone(value);});const seal=payload.entries.find(entry=>entry.path==='register/checkpoint.protected.json');assert.equal(seal.envelope.format,REGISTER_CHECKPOINT_V2_FORMAT);assert.equal(seal.data.portable,true);assert.equal(seal.data.state,undefined);assert.equal(seal.data.parts,undefined);assert.equal(payload.entries.some(entry=>entry.path.includes('checkpoint-parts/')),false);assert.equal(metadata.counts.registerEvents,128);assert.equal(metadata.counts.registerSales,42);assert.equal(metadata.counts.hasStaff,true);
  const baseCipher=testCipher('fixture-v2-other-user');let encryptionBatches=0,decryptionBatches=0;const otherCipher={...baseCipher,async encryptMany(values){encryptionBatches++;return Promise.all(values.map(baseCipher.encrypt));},async decryptMany(values){decryptionBatches++;return Promise.all(values.map(baseCipher.decrypt));}},target=path.join(f.root,'V2 Replacement'),otherStore=await createStore({directory:target,cipher:otherCipher,restrictPermissions:false}),recovery=await createBackupService({store:otherStore,cipher:otherCipher,restrictPermissions:false,now:()=>NOW+1});const inspected=await recovery.inspect({backup,passphrase:SECRET});await recovery.stageRestore({backup,passphrase:SECRET,confirmed:true,inspectionDigest:inspected.inspectionDigest});assert.ok(encryptionBatches>0);assert.ok(decryptionBatches>0);await applyPendingRestore({directory:target,cipher:otherCipher,restrictPermissions:false});
  const restored=await createRegisterStore({directory:path.join(target,'register'),cipher:otherCipher,restrictPermissions:false});assert.deepEqual(restored.read(),original);const restoredCheckpoint=await readRegisterCheckpoint({directory:path.join(target,'register'),cipher:otherCipher});assert.notEqual(restoredCheckpoint.entries[0].protectedSha256,sourceCheckpoint.entries[0].protectedSha256);assert.equal(restoredCheckpoint.stateHash,sourceCheckpoint.stateHash);assert.ok((await readdir(path.join(target,'register','checkpoint-parts'))).length>=2);assert.equal((await createStaffStore({directory:path.join(target,'staff'),cipher:otherCipher,restrictPermissions:false})).read().version,1);
  for(const mutate of [value=>{delete value.entries.find(entry=>entry.path==='register/checkpoint.protected.json').data.entries[0].eventHash;},value=>{value.entries.find(entry=>entry.path==='register/checkpoint.protected.json').data.stateHash='0'.repeat(64);},value=>{value.entries.find(entry=>entry.path==='staff/state.protected.json').data.people=[{}];},value=>{value.entries.find(entry=>entry.path==='settings.protected.json').data.shippingPricing.rules[0].serviceKey='wrong';},value=>{value.entries.find(entry=>entry.path==='settings.protected.json').data.shippingAssistance.tracking='yes';}])await assert.rejects(f.backups.inspect({backup:rewritePortable(backup,mutate),passphrase:SECRET}));
});

test('a missing or changed derived state part blocks startup, backup and staged recovery without replacing current data',async t=>{
  const f=await fixture(t);await registerHistory(f);const {backup}=await fileBackup(f),target=path.join(f.root,'Part Tamper Replacement'),secure=testCipher('fixture-v2-part-target'),store=await createStore({directory:target,cipher:secure,restrictPermissions:false});await store.update(data=>{data.settings.businessName='KEEP CURRENT DATA';});const recovery=await createBackupService({store,cipher:secure,restrictPermissions:false}),inspected=await recovery.inspect({backup,passphrase:SECRET}),staged=await recovery.stageRestore({backup,passphrase:SECRET,confirmed:true,inspectionDigest:inspected.inspectionDigest});assert.equal(staged.restartRequired,true);
  const stagedName=(await readdir(f.root)).find(name=>name.startsWith('.Part Tamper Replacement-restore-')),parts=path.join(f.root,stagedName,'register','checkpoint-parts'),part=(await readdir(parts))[0];await writeFile(path.join(parts,part),'ISOLATED PART TAMPER');await assert.rejects(applyPendingRestore({directory:target,cipher:secure,restrictPermissions:false}));assert.equal((await createStore({directory:target,cipher:secure,restrictPermissions:false})).read().settings.businessName,'KEEP CURRENT DATA');
  const liveParts=path.join(f.directory,'register','checkpoint-parts'),livePart=(await readdir(liveParts))[0];await rm(path.join(liveParts,livePart));await assert.rejects(createRegisterStore({directory:path.join(f.directory,'register'),cipher:f.cipher,restrictPermissions:false}),{code:'REGISTER_STORAGE_UNAVAILABLE'});await assert.rejects(f.backups.create(),{code:'BACKUP_INVALID_DATA'});
});

test('a compact authenticated backup can validate more than10000 original journal events within the byte limit',async t=>{
  const f=await fixture(t),{backup}=await fileBackup(f),state=initialRegisterState(),events=[],proofs=[];let previousHash='';
  for(let i=1;i<=10001;i++){const id=randomUUID(),settings={...state.settings,revision:i},content={version:1,id,sequence:i,previousHash,createdAt:NOW,patch:{settings}},event={...content,hash:registerHistoryDigest(content)};previousHash=event.hash;state.settings=settings;events.push({path:'register/events/'+id+'.protected.json',envelope:{format:REGISTER_FORMAT},data:event});proofs.push({id,sequence:i,eventHash:event.hash,protectedSha256:'1'.repeat(64)});}
  const checkpoint=buildRegisterCheckpoint({state,sequence:events.length,hash:previousHash,entries:proofs,createdAt:NOW,version:2}),seal=createRegisterPortableSeal(checkpoint),expanded=rewritePortable(backup,payload=>{payload.entries.push(...events,{path:'register/checkpoint.protected.json',envelope:{format:REGISTER_CHECKPOINT_V2_FORMAT},data:seal});}),inspection=await f.backups.inspect({backup:expanded,passphrase:SECRET});assert.equal(inspection.counts.registerEvents,10001);assert.equal(inspection.counts.registerSales,0);assert.equal(inspection.counts.files,10007);
});

test('customer invoices and exact installment proofs survive portable restore; an orphan paid proof is rejected',async t=>{
  const f=await fixture(t);let accounts;const register=await createRegisterStore({directory:path.join(f.directory,'register'),cipher:f.cipher,restrictPermissions:false,business:()=>f.store.read().settings,now:()=>NOW,resolveSource:payload=>accounts.getChargeForSale(payload)}),taxRules=Object.fromEntries(['products','packing','postage','services'].map(name=>[name,{exempt:true}]));await register.configure({requestId:randomUUID(),expectedRevision:0,taxRules});
  const accountStore=await createCustomerAccountsStore({directory:path.join(f.directory,'customer-accounts'),cipher:f.cipher,restrictPermissions:false});accounts=createCustomerAccounts(accountStore,{now:()=>NOW,business:()=>f.store.read().settings,getTaxRules:()=>({configured:true,revision:register.publicState().settings.revision,taxRules}),getCatalog:()=>register.catalog(),reserveInvoiceStock:(payload,session)=>register.reserveInvoiceStock(payload,session),lookupInvoiceStock:payload=>register.lookupInvoiceStock(payload),releaseInvoiceStock:(payload,session)=>register.releaseInvoiceStock(payload,session),lookupSourcePayment:payload=>register.sourcePayment(payload),validatePaidSource:payload=>register.verifyPaidSource(payload)});
  await accounts.saveServicePrices({requestId:randomUUID(),staff:'Synthetic owner',expectedRevision:0,services:COUNTER_SERVICES.map(service=>({id:service.id,enabled:service.id==='print-bw',unitPriceCents:service.id==='print-bw'?25:null}))});const customer=await accounts.saveCustomer({requestId:randomUUID(),staff:'Synthetic owner',name:'PRIVATE BACKUP CUSTOMER',company:'',phone:'2095550100',email:'private@example.test',address:'1 Synthetic Avenue',consentConfirmed:true});const input={requestId:randomUUID(),staff:'Synthetic owner',customerId:customer.id,items:[{serviceId:'print-bw',pages:4,copies:1}],dueDate:'2026-12-01',note:'PRIVATE INVOICE NOTE'},preview=await accounts.previewInvoice(input),invoice=await accounts.createInvoice({...input,expectedOptionsFingerprint:preview.optionsFingerprint});const charge=await accounts.prepareInvoicePayment(invoice.id,{requestId:randomUUID(),staff:'Synthetic owner',grossCents:100});let cart=await register.createCart({requestId:randomUUID()});cart=await register.addSource(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,sourceType:'customer-accounts',sourceId:charge.id});const sale=await register.pay(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,tenderType:'cash',tenderedCents:100});await accounts.confirmChargePayment(charge.id,{staff:'Synthetic owner',saleId:sale.id});
  const original=accountStore.read(),{metadata,backup}=await fileBackup(f);assert.equal(metadata.counts.hasCustomerAccounts,true);assert.equal(backup.includes('PRIVATE BACKUP CUSTOMER'),false);assert.equal(backup.includes('PRIVATE INVOICE NOTE'),false);const target=path.join(f.root,'Invoice replacement'),otherCipher=testCipher('invoice-recovery-user'),otherStore=await createStore({directory:target,cipher:otherCipher,restrictPermissions:false}),recovery=await createBackupService({store:otherStore,cipher:otherCipher,restrictPermissions:false,now:()=>NOW+1}),inspection=await recovery.inspect({backup,passphrase:SECRET});await recovery.stageRestore({backup,passphrase:SECRET,confirmed:true,inspectionDigest:inspection.inspectionDigest});await applyPendingRestore({directory:target,cipher:otherCipher,restrictPermissions:false});assert.deepEqual((await createCustomerAccountsStore({directory:path.join(target,'customer-accounts'),cipher:otherCipher,restrictPermissions:false})).read(),original);
  const tampered=rewritePortable(backup,payload=>{const charge=payload.entries.find(entry=>entry.path==='customer-accounts/state.protected.json').data.charges[0];charge.saleId=charge.proof.saleId=randomUUID();});await assert.rejects(f.backups.inspect({backup:tampered,passphrase:SECRET}),{code:'BACKUP_INCOMPLETE'});
});

test('UPS300 encrypted backup keeps the carrier original and rejects authenticated proof/scale/pixel tampering',async t=>{
 const f=await fixture(t),label={...upsImageTo300Zpl(pngImage(),'PNG'),packageSequenceNumber:1,trackingNumber:'TESTTRACK1'};
 await f.shipments.update(f.record.id,r=>{r.source='api';r.shipment={label:{dpi:300}};r.labels=[label];});
 const {backup}=await fileBackup(f),good=await f.backups.inspect({backup,passphrase:SECRET});assert.equal(good.counts.shipments,1);
 for(const mutate of [r=>{r.labels[0].originalImageSha256='0'.repeat(64);},r=>{r.labels[0].sourceDpi=203;},r=>{r.labels[0].whiteTailRows=0;},r=>{r.labels[0].rendering=undefined;},r=>{r.labels[0].dataBase64=Buffer.from('^XA^PW1200^LL1800^FDCHANGED^FS^XZ').toString('base64');}]){
  const changed=rewritePortable(backup,payload=>mutate(payload.entries.find(e=>e.path==='shipments/'+f.record.id+'.protected.json').data));await assert.rejects(f.backups.inspect({backup:changed,passphrase:SECRET}),{code:'BACKUP_INVALID_DATA'});
 }
 assert.deepEqual((await f.shipments.get(f.record.id)).labels,[label]);
});
