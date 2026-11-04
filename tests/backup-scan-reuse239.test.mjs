import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID,createCipheriv,createDecipheriv} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createStore} from '../lib/store.mjs';
import {createBackupService,applyPendingRestore} from '../lib/backups.mjs';

const secret='SYNTHETIC backup consistency phrase';
function cipher(){const key=randomBytes(32);return {id:'SYNTHETIC-backup-scan239',async encrypt(text){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(text),c.final(),c.getAuthTag()]).toString('base64');},async decrypt(text){const bytes=Buffer.from(text,'base64'),c=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));c.setAuthTag(bytes.subarray(-16));return Buffer.concat([c.update(bytes.subarray(12,-16)),c.final()]).toString();}};}
async function fixture(t){const root=await mkdtemp(path.join(os.tmpdir(),'shipsimple-backup-scan239-'));t.after(async()=>{assert.equal(path.dirname(path.resolve(root)),path.resolve(os.tmpdir()));assert.ok(path.basename(root).startsWith('shipsimple-backup-scan239-'));await rm(root,{recursive:true,force:true});});const crypt=cipher(),directory=path.join(root,'source'),store=await createStore({directory,cipher:crypt,restrictPermissions:false});await store.update(data=>{data.settings.businessName='SYNTHETIC before consistency check';});return {root,directory,crypt,store};}

test('backup entry reuse checks original ciphertext again and captures a settings change made during batch decrypt',async t=>{
 const f=await fixture(t);let change=false,changed=false;
 const crypt={...f.crypt,async decryptMany(values){const clear=await Promise.all(values.map(f.crypt.decrypt));if(change){change=false;changed=true;await f.store.update(data=>{data.settings.businessName='SYNTHETIC after consistency check';});}return clear;}};
 const backups=await createBackupService({store:f.store,cipher:crypt,restrictPermissions:false});await backups.setup({folder:path.join(f.root,'backups'),passphrase:secret,automatic:false});change=true;
 const made=await backups.create();assert.equal(changed,true);const downloaded=await backups.download(made.id),target=path.join(f.root,'restored'),targetCipher=cipher(),targetStore=await createStore({directory:target,cipher:targetCipher,restrictPermissions:false}),recovery=await createBackupService({store:targetStore,cipher:targetCipher,restrictPermissions:false}),input={backup:downloaded.bytes.toString(),passphrase:secret},checked=await recovery.inspect(input);
 await recovery.stageRestore({...input,inspectionDigest:checked.inspectionDigest,confirmed:true});await applyPendingRestore({directory:target,cipher:targetCipher,restrictPermissions:false});const reopened=await createStore({directory:target,cipher:targetCipher,restrictPermissions:false});assert.equal(reopened.read().settings.businessName,'SYNTHETIC after consistency check');
});

test('ordinary batch preparation does not decode or adopt an uncommitted corrupt history group',async t=>{
 const f=await fixture(t),folder=path.join(f.directory,'history','owner-security'),name=path.join(folder,randomUUID()+'.protected.json');await mkdir(folder,{recursive:true});await writeFile(name,'SYNTHETIC corrupt uncommitted preparation');const original=await readFile(path.join(f.directory,'settings.protected.json'));
 const backups=await createBackupService({store:f.store,cipher:{...f.crypt,decryptMany:values=>Promise.all(values.map(f.crypt.decrypt))},restrictPermissions:false});await backups.setup({folder:path.join(f.root,'backups'),passphrase:secret,automatic:false});const made=await backups.create();assert.equal(made.counts.files,1);assert.deepEqual(await readFile(path.join(f.directory,'settings.protected.json')),original);assert.equal(await readFile(name,'utf8'),'SYNTHETIC corrupt uncommitted preparation');
});
