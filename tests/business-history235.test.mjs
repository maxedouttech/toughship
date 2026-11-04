import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {mkdtemp,mkdir,open,readFile,lstat,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createStore} from '../lib/store.mjs';
import {createBackupService} from '../lib/backups.mjs';
import {createContinuitySource} from '../lib/continuity-source.mjs';

test('large uncommitted history preparations stay untouched and outside backup and continuity budgets',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'shipsimple-history235-orphans-'));
 t.after(async()=>{const target=path.resolve(root);assert.equal(path.dirname(target),path.resolve(os.tmpdir()));assert.ok(path.basename(target).startsWith('shipsimple-history235-orphans-'));await rm(target,{recursive:true,force:true});});
 const key=randomBytes(32),cipher={id:'synthetic-history235-'+randomUUID(),async encrypt(text){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(text,'utf8'),c.final(),c.getAuthTag()]).toString('base64');},async decrypt(text){const bytes=Buffer.from(text,'base64'),d=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));d.setAuthTag(bytes.subarray(-16));return Buffer.concat([d.update(bytes.subarray(12,-16)),d.final()]).toString('utf8');}};
 const directory=path.join(root,'Synthetic store'),store=await createStore({directory,cipher,restrictPermissions:false});await store.update(next=>{next.settings.businessName='SYNTHETIC orphan preparation';});
 const original=await readFile(path.join(directory,'settings.protected.json')),files=[];
 for(const family of ['staff','register']){const folder=path.join(directory,family,'history');await mkdir(folder,{recursive:true});const filename=path.join(folder,randomUUID()+'.protected.json'),handle=await open(filename,'wx');try{await handle.writeFile('SYNTHETIC incomplete preparation, never committed');await handle.truncate(128*1024*1024);}finally{await handle.close();}const info=await lstat(filename);files.push({filename,size:info.size,mtimeMs:info.mtimeMs});}
 const backups=await createBackupService({store,cipher,restrictPermissions:false});await backups.setup({folder:path.join(root,'Synthetic backup copies'),passphrase:'SYNTHETIC orphan backup passphrase',automatic:false});const result=await backups.create();assert.equal(result.counts.files,1);assert.ok(result.bytes<1024*1024);
 const source=createContinuitySource({directory,cipher}),first=await source.capture({force:true});assert.deepEqual(first.changes.map(entry=>entry.path),['settings.protected.json']);
 const second=await source.capture({baseManifest:first.manifest,force:true});assert.deepEqual(second.changes,[]);assert.deepEqual(second.deleted,[]);
 for(const file of files){const current=await lstat(file.filename);assert.equal(current.size,file.size);assert.equal(current.mtimeMs,file.mtimeMs);}
 assert.deepEqual(await readFile(path.join(directory,'settings.protected.json')),original);backups.stop?.();
});
