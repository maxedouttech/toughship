import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createCipheriv,createDecipheriv,createHash,randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,readdir,readFile,writeFile,rename,rm,symlink,lstat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createStore,createMemoryStore} from '../lib/store.mjs';
import {createBackupService} from '../lib/backups.mjs';
import {createBackupApi} from '../lib/backup-api.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';

const SECRET='Only synthetic recovery phrase 221',NOW=Date.parse('2026-10-30T18:00:00Z'),DAY=86400000;
const hash=value=>createHash('sha256').update(value).digest('hex');
function testCipher(){const key=randomBytes(32);return {id:'synthetic-backup-221',async encrypt(text){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(text),c.final(),c.getAuthTag()]).toString('base64');},async decrypt(text){const b=Buffer.from(text,'base64'),c=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));c.setAuthTag(b.subarray(-16));return Buffer.concat([c.update(b.subarray(12,-16)),c.final()]).toString();}};}
async function fixture(t,{automatic=false,isBusy=()=>false}={}){
 const root=await mkdtemp(path.join(tmpdir(),'shipsimple-extra-copy-test-'));t.after(async()=>{const target=path.resolve(root);if(path.dirname(target)!==path.resolve(tmpdir())||!path.basename(target).startsWith('shipsimple-extra-copy-test-'))throw Error('Unexpected fixture cleanup');await rm(target,{recursive:true,force:true});});
 const directory=path.join(root,'Synthetic store'),folder=path.join(root,'Main backups'),second=path.join(root,'Extra drive','Backups'),cipher=testCipher(),store=await createStore({directory,cipher,restrictPermissions:false});await store.update(data=>{data.settings.businessName='SYNTHETIC ONLY 221';});let clock=NOW;const backups=await createBackupService({store,cipher,restrictPermissions:false,isBusy,now:()=>clock});await backups.setup({folder,passphrase:SECRET,automatic});return {root,directory,folder,second,cipher,store,backups,time:value=>clock=value};
}
async function protectedHashes(directory){const entries=[];async function walk(folder){for(const entry of await readdir(folder,{withFileTypes:true})){const target=path.join(folder,entry.name);if(entry.isDirectory())await walk(target);else if(entry.name.endsWith('.protected.json')&&entry.name!=='backup-settings.protected.json')entries.push([path.relative(directory,target),hash(await readFile(target))]);}}await walk(directory);return entries.sort((a,b)=>a[0].localeCompare(b[0]));}

async function assertBackupCopies({ folder, second }, filenames) {
  assert.deepEqual((await readdir(folder)).sort(), [...filenames].sort());
  const expected = filenames.flatMap(name => [name, name + '.sha256']);
  assert.deepEqual((await readdir(second)).sort(), expected.sort());
  for (const name of filenames) {
    const original = await readFile(path.join(folder, name));
    const copy = await readFile(path.join(second, name));
    assert.deepEqual(copy, original);
    assert.equal(await readFile(path.join(second, name + '.sha256'), 'utf8'), hash(original) + '  ' + name + '\n');
  }
}

test('extra copies contain the exact verified encrypted file and leave active store bytes unchanged',async t=>{
 const f=await fixture(t),before=await protectedHashes(f.directory);await f.backups.configureCopy({folder:f.second});const result=await f.backups.create(),main=await f.backups.download(result.id),extra=await readFile(path.join(f.second,result.filename));assert.equal(result.secondCopy.copied,true);assert.deepEqual(extra,main.bytes);assert.equal(extra.toString().includes('SYNTHETIC ONLY'),false);assert.equal(extra.toString().includes(SECRET),false);assert.deepEqual(await protectedHashes(f.directory),before);const status=await f.backups.status();assert.equal(status.secondCopyCurrent,true);assert.equal(status.lastCopyFilename,result.filename);assert.equal(JSON.stringify(status).includes(SECRET),false);
});
test('setting an extra-copy folder copies the existing latest backup without making another main backup',async t=>{
 const f = await fixture(t);
 const {filename} = await f.backups.create();
 const status = await f.backups.configureCopy({folder: f.second});
 assert.equal(status.secondCopyCurrent, true);
 await assertBackupCopies(f, [filename]);
 assert.equal((await f.backups.copyLatest()).copied, true);
 await assertBackupCopies(f, [filename]);
 await f.backups.configureCopy({folder: ''});
 assert.equal((await f.backups.status()).secondCopyFolder, '');
 await assertBackupCopies(f, [filename]);
 await assert.rejects(f.backups.copyLatest(), {code: 'BACKUP_COPY_SETUP_REQUIRED'});
});
test('an unavailable extra drive never erases local backup success and automatic retry copies the same file',async t=>{
 const f=await fixture(t,{automatic:true});await f.backups.configureCopy({folder:f.second});const extraRoot=path.dirname(f.second);await rm(extraRoot,{recursive:true});await writeFile(extraRoot,'SYNTHETIC disconnected drive');const restarted=await createBackupService({store:f.store,cipher:f.cipher,restrictPermissions:false});assert.equal((await restarted.status()).configured,true);const result=await f.backups.tick();assert.equal(result.secondCopy.copied,false);let status=await f.backups.status();assert.equal(status.lastSuccessAt,NOW);assert.equal(status.lastError,null);assert.match(status.lastCopyError,/extra copy|folder/i);const files=await readdir(f.folder);await rm(extraRoot);f.time(NOW+60000);const retried=await f.backups.tick();assert.equal(retried.copied,true);assert.deepEqual(await readdir(f.folder),files);status=await f.backups.status();assert.equal(status.lastCopyError,null);assert.equal(status.secondCopyCurrent,true);assert.equal(await f.backups.tick(),null);
});
test('extra-copy folder validation keeps active data, primary ancestors, descendants and linked folders untouched',async t=>{
 const f=await fixture(t),before=await readFile(path.join(f.directory,'backup-settings.protected.json'));for(const folder of [f.directory,path.join(f.directory,'nested'),f.root,f.folder,path.join(f.folder,'nested'),'relative'])await assert.rejects(f.backups.configureCopy({folder}));assert.deepEqual(await readFile(path.join(f.directory,'backup-settings.protected.json')),before);const target=path.join(f.root,'Real target'),linked=path.join(f.root,'Linked target');await mkdir(target);await symlink(target,linked,process.platform==='win32'?'junction':'dir');await assert.rejects(f.backups.configureCopy({folder:linked}),{code:'BACKUP_UNSAFE_PATH'});assert.deepEqual(await readdir(target),[]);
});
test('an altered existing extra copy is preserved and cannot be overwritten by a retry',async t=>{
 const f=await fixture(t);await f.backups.configureCopy({folder:f.second});const result=await f.backups.create(),target=path.join(f.second,result.filename);await writeFile(target,'SYNTHETIC altered extra');const retry=await f.backups.copyLatest();assert.equal(retry.copied,false);assert.equal(await readFile(target,'utf8'),'SYNTHETIC altered extra');assert.match((await f.backups.status()).lastCopyError,/changed/);assert.equal((await f.backups.status()).secondCopyCurrent,false);assert.ok((await f.backups.download(result.id)).bytes.length>100);
});
test('safe recovery exercises stage and apply in a disposable workspace without changing active records',async t=>{
 const f=await fixture(t),register=await createRegisterStore({directory:path.join(f.directory,'register'),cipher:f.cipher,restrictPermissions:false,now:()=>NOW,business:()=>f.store.read().settings});await register.configure({requestId:randomUUID(),expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(k=>[k,{exempt:true}]))});const result=await f.backups.create(),before=await protectedHashes(f.directory),names=await readdir(f.root);f.time(NOW+1000);const checked=await f.backups.testRecovery();assert.equal(checked.checked,true);assert.equal(checked.activeRecordsChanged,false);assert.equal(checked.filename,result.filename);assert.deepEqual(await protectedHashes(f.directory),before);assert.deepEqual(await readdir(f.root),names);assert.equal(f.store.read().maintenanceRestorePending,undefined);assert.equal((await f.backups.status()).restorePending,false);assert.equal((await f.backups.status()).recoveryCheckCurrent,true);assert.match(checked.notice,/replacement PC/);await f.backups.create();assert.equal((await f.backups.status()).recoveryCheckCurrent,false);
});
test('damaged latest backup fails recovery visibly without staging or changing active records',async t=>{
 const f=await fixture(t),result=await f.backups.create(),before=await protectedHashes(f.directory),names=await readdir(f.root);await f.backups.testRecovery();await writeFile(path.join(f.folder,result.filename),'{"damaged":true}');await assert.rejects(f.backups.testRecovery(),{code:'BACKUP_INVALID'});assert.deepEqual(await protectedHashes(f.directory),before);assert.deepEqual(await readdir(f.root),names);const status=await f.backups.status();assert.equal(status.busy,false);assert.equal(status.recoveryCheckCurrent,false);assert.match(status.lastRecoveryCheckError,/unsupported/);assert.equal(status.restorePending,false);
});
test('backup copy and recovery checks require setup, a saved backup, idle counter and manager authorization',async t=>{
 let busy=false;const f=await fixture(t,{isBusy:()=>busy});await assert.rejects(f.backups.testRecovery(),{code:'BACKUP_NOT_FOUND'});await f.backups.configureCopy({folder:f.second});await assert.rejects(f.backups.copyLatest(),{code:'BACKUP_NOT_FOUND'});await f.backups.create();busy=true;await assert.rejects(f.backups.copyLatest(),{code:'BACKUP_BUSY'});await assert.rejects(f.backups.testRecovery(),{code:'BACKUP_BUSY'});let touched=false;const payload={get folder(){touched=true;return f.second;}};const api=createBackupApi({backups:f.backups,security:{requireManager(){throw Error('Owner locked');}}});for(const action of ['copy-settings','copy','test-recovery'])await assert.rejects(api.handle({method:'POST'},{},new URL('http://127.0.0.1/api/backups/'+action),{},payload),/Owner locked/);assert.equal(touched,false);
});
test('encrypted copy settings survive restart and overdue startup still makes a fresh backup',async t=>{
 const f = await fixture(t, {automatic: true});
 await f.backups.configureCopy({folder: f.second});
 const first = await f.backups.create();
 const restarted = await createBackupService({store: f.store, cipher: f.cipher, restrictPermissions: false, now: () => NOW + DAY});
 assert.equal((await restarted.status()).secondCopyCurrent, true);
 const latest = await restarted.tick();
 assert.notEqual(latest.filename, first.filename);
 await assertBackupCopies(f, [first.filename, latest.filename]);
 assert.equal((await restarted.status()).lastSuccessAt, NOW + DAY);
 const memory=await createBackupService({store:createMemoryStore()});for(const action of ['copy-settings','copy','test-recovery']){const res={writeHead(status){this.status=status;},end(body){this.body=JSON.parse(body);}};await createBackupApi({backups:memory,security:{requireManager(){}}}).handle({method:'POST'},res,new URL('http://127.0.0.1/api/backups/'+action),{},{});assert.equal(res.status,409);assert.equal(res.body.code,'BACKUP_UNAVAILABLE');}
});
test('queued backup writes recheck owner access after the idle wait and never create destinations after lock',async t=>{
 for(const action of ['copy-settings','copy','test-recovery','setup','create']){
  let armed=false,entered,release;const seen=new Promise(resolve=>entered=resolve),gate=new Promise(resolve=>release=resolve);const f=await fixture(t,{isBusy:async()=>{if(armed){entered();await gate;}return false;}});if(action==='copy'){await f.backups.configureCopy({folder:f.second});await f.backups.create();await rm(path.dirname(f.second),{recursive:true});}else await f.backups.create();const before=await readFile(path.join(f.directory,'backup-settings.protected.json')),roots=await readdir(f.root);let owner=true,checks=0;const locked=()=>{checks++;if(!owner)throw Object.assign(Error('Owner locked'),{code:'OWNER_LOCKED',status:401});};const api=createBackupApi({backups:f.backups,security:{requireManager:locked}}),payload=action==='setup'?{folder:path.join(f.root,'New main folder'),passphrase:SECRET,automatic:false}:action==='copy-settings'?{folder:path.join(f.root,'New extra folder')}:{};armed=true;const pending=api.handle({method:'POST'},{writeHead(){throw Error('Must not return success after owner lock');}},new URL('http://127.0.0.1/api/backups/'+action),{},payload);await seen;owner=false;release();await assert.rejects(pending,{code:'OWNER_LOCKED'});assert.ok(checks>=3);assert.deepEqual(await readFile(path.join(f.directory,'backup-settings.protected.json')),before);assert.deepEqual(await readdir(f.root),roots);assert.equal((await f.backups.status()).busy,false);
 }
});
test('owner revocation during encryption stops the config commit and removes temporary recovery work',async t=>{
 const f=await fixture(t);await f.backups.create();const before=await readFile(path.join(f.directory,'backup-settings.protected.json')),active=await protectedHashes(f.directory);let owner=true,mode='settings',armed=true;const cipher={...f.cipher,async encrypt(text){if(armed&&(mode==='settings'?text.includes('New guarded extra'):text.includes('restoreReviewRequired'))){armed=false;owner=false;}return f.cipher.encrypt(text);}};const service=await createBackupService({store:f.store,cipher,restrictPermissions:false}),guard=()=>{if(!owner)throw Object.assign(Error('Owner locked'),{code:'OWNER_LOCKED',status:401});};await assert.rejects(service.configureCopy({folder:path.join(f.root,'New guarded extra')},{authorizeNow:guard}),{code:'OWNER_LOCKED'});assert.deepEqual(await readFile(path.join(f.directory,'backup-settings.protected.json')),before);assert.deepEqual(await readdir(path.join(f.root,'New guarded extra')),[]);owner=true;armed=true;mode='recovery';await assert.rejects(service.testRecovery({}, {authorizeNow:guard}),{code:'OWNER_LOCKED'});assert.deepEqual(await readFile(path.join(f.directory,'backup-settings.protected.json')),before);assert.deepEqual(await protectedHashes(f.directory),active);assert.equal((await readdir(f.root)).some(n=>n.startsWith('.shipsimple-recovery-check-')),false);assert.equal((await service.status()).busy,false);
});
test('backup folders cannot be a whole drive or a folder holding unrelated files',async t=>{
 const f=await fixture(t),before=await readFile(path.join(f.directory,'backup-settings.protected.json')),mixed=path.join(f.root,'Unrelated files');await mkdir(mixed);await writeFile(path.join(mixed,'KEEP.txt'),'SYNTHETIC unrelated file');await assert.rejects(f.backups.configureCopy({folder:mixed}),{code:'BACKUP_FOLDER_NOT_DEDICATED'});await assert.rejects(f.backups.setup({folder:mixed,passphrase:SECRET,automatic:false}),{code:'BACKUP_FOLDER_NOT_DEDICATED'});assert.equal(await readFile(path.join(mixed,'KEEP.txt'),'utf8'),'SYNTHETIC unrelated file');assert.deepEqual(await readFile(path.join(f.directory,'backup-settings.protected.json')),before);const root=process.platform==='win32'?(path.parse(f.directory).root.toUpperCase().startsWith('Z:')?'Y:\\':'Z:\\'):path.parse(f.directory).root;await assert.rejects(f.backups.configureCopy({folder:root}),{code:'BACKUP_FOLDER_ROOT_REFUSED'});assert.deepEqual(await readFile(path.join(f.directory,'backup-settings.protected.json')),before);
});
