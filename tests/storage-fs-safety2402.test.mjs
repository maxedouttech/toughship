// Definitions awaiting the combined safety review. These tests retain every
// file they create under their original registered root.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import * as storage from '../lib/storage-fs.mjs';
import * as storageSync from '../lib/storage-fs-sync.mjs';
import {requireTestStorageScope,TEST_STORAGE_ENV} from '../lib/test-storage-scope.mjs';
import {setContinuityStartup} from '../windows/continuity-startup.mjs';

test('storage operations refuse outside targets before reading or writing',async()=>{
 const {root}=requireTestStorageScope(),outside=root+'-unowned',inside=path.join(root,'not-created');
 for(const [name,args] of [
  ['mkdir',[outside]],['readFile',[outside]],['writeFile',[outside,'no']],
  ['appendFile',[outside,'no']],['readdir',[outside]],['unlink',[outside]],
  ['rm',[outside]],['rmdir',[outside]],['access',[outside]],['statfs',[outside]],
  ['truncate',[outside]],['chmod',[outside,0o600]],['chown',[outside,0,0]],
  ['utimes',[outside,new Date(),new Date()]],['open',[outside,'wx']],
  ['opendir',[outside]],['rename',[inside,outside]],['rename',[outside,inside]],
  ['link',[inside,outside]],['copyFile',[outside,inside]],
 ])await assert.rejects(async()=>storage[name](...args),{code:'TEST_STORAGE_OUTSIDE_ROOT'},name);
});

test('only metadata can inspect strict ancestors needed to check an owned path',async()=>{
 const {root}=requireTestStorageScope(),parent=path.dirname(root);
 assert.equal((await storage.lstat(parent)).isDirectory(),true);
 assert.equal((await storage.stat(parent)).isDirectory(),true);
 assert.equal(typeof await storage.realpath(parent),'string');
 for(const operation of ['readFile','readdir','opendir'])await assert.rejects(async()=>storage[operation](parent),{code:'TEST_STORAGE_OUTSIDE_ROOT'});
 await assert.rejects(async()=>storage.lstat(root+'-unowned'),{code:'TEST_STORAGE_OUTSIDE_ROOT'});
});

test('synchronous original-file readers refuse outside paths and permit owned bytes',async()=>{
 const {root}=requireTestStorageScope(),outside=root+'-unowned',filename=path.join(root,'synchronous-source-'+randomUUID()+'.txt');
 await storage.writeFile(filename,'original sync bytes',{flag:'wx'});
 assert.equal(storageSync.readFileSync(filename,'utf8'),'original sync bytes');
 for(const name of ['readFileSync','readdirSync','existsSync','lstatSync','statSync','realpathSync'])assert.throws(()=>storageSync[name](outside),{code:'TEST_STORAGE_OUTSIDE_ROOT'},name);
 assert.equal(storageSync.lstatSync(path.dirname(root)).isDirectory(),true);
 assert.throws(()=>storageSync.readdirSync(path.dirname(root)),{code:'TEST_STORAGE_OUTSIDE_ROOT'});
});

test('a held storage handle refuses later reads writes and sync after scope changes but still closes',async()=>{
 const {root}=requireTestStorageScope(),filename=path.join(root,'held-handle-'+randomUUID()+'.txt');
 await storage.writeFile(filename,'original',{flag:'wx'});const handle=await storage.open(filename,'r+');
 const descriptor=process.env[TEST_STORAGE_ENV.descriptor];
 try{
  process.env[TEST_STORAGE_ENV.descriptor]=descriptor+' ';
  for(const [method,args]of [['readFile',[]],['writeFile',['changed']],['truncate',[0]],['sync',[]]])await assert.rejects(async()=>handle[method](...args),{code:'TEST_STORAGE_SCOPE_CHANGED'},method);
  await handle.close();
 }finally{process.env[TEST_STORAGE_ENV.descriptor]=descriptor;await handle.close().catch(()=>{});}
 assert.equal(await storage.readFile(filename,'utf8'),'original');
});

test('a failed destination admission preserves the original source bytes',async()=>{
 const {root}=requireTestStorageScope(),filename=path.join(root,'original-source-'+randomUUID()+'.txt');
 await storage.writeFile(filename,'keep original',{flag:'wx'});
 for(const operation of ['rename','link','copyFile'])await assert.rejects(async()=>storage[operation](filename,root+'-unowned'),{code:'TEST_STORAGE_OUTSIDE_ROOT'});
 assert.equal(await storage.readFile(filename,'utf8'),'keep original');
});

test('an opened directory rechecks the scope before returning its next entry',async()=>{
 const {root}=requireTestStorageScope(),folder=path.join(root,'held-directory-'+randomUUID());
 await storage.mkdir(folder);await storage.writeFile(path.join(folder,'one.txt'),'retained',{flag:'wx'});
 const directory=await storage.opendir(folder),descriptor=process.env[TEST_STORAGE_ENV.descriptor];
 try{process.env[TEST_STORAGE_ENV.descriptor]=descriptor+' ';const refused=directory.read();assert.equal(typeof refused.catch,'function');await assert.rejects(refused,{code:'TEST_STORAGE_SCOPE_CHANGED'});await directory.close();}
 finally{process.env[TEST_STORAGE_ENV.descriptor]=descriptor;await directory.close().catch(()=>{});}
 assert.deepEqual(await storage.readdir(folder),['one.txt']);
});

test('a null filesystem option cannot disguise a native Startup operation as injected',async()=>{
 const {root}=requireTestStorageScope();
 await assert.rejects(setContinuityStartup({platform:'win32',enabled:true,confirmed:true,fs:null,env:{APPDATA:path.dirname(root)},root,executable:process.execPath}),{code:'TEST_STORAGE_OUTSIDE_ROOT'});
});
