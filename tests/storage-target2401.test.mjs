import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolveStorageTarget} from '../lib/storage-target.mjs';
import {createStore} from '../lib/store.mjs';
import {createShipmentStore} from '../lib/shipment-store.mjs';
import {createReportStore} from '../lib/reports.mjs';

// DEFINITIONS ONLY at authoring time: root must review the real combined scope
// guard before running any tests or constructors, including invalid calls.
for(const [name,factory]of [['createStore',createStore],['createShipmentStore',createShipmentStore],['createReportStore',createReportStore]]){
 test(name+' rejects every unsupported memory property before any other option getter',async()=>{
  for(const memory of [true,false,undefined,null,0,'true']){let touched=0;const options={memory,get directory(){touched++;throw Error('Directory must not be read');},get cipher(){touched++;throw Error('Cipher must not be read');},get restrictPermissions(){touched++;throw Error('ACL option must not be read');}};await assert.rejects(factory(options),{code:'STORAGE_MEMORY_UNSUPPORTED'});assert.equal(touched,0);}
  const inherited=Object.create({memory:true});Object.defineProperty(inherited,'directory',{get(){throw Error('Inherited memory cannot reach native paths');}});await assert.rejects(factory(inherited),{code:'STORAGE_MEMORY_UNSUPPORTED'});
  await assert.rejects(factory({get memory(){throw Error('Unsupported memory getter must not run');}}),{code:'STORAGE_MEMORY_UNSUPPORTED'});
 });
 test(name+' refuses a missing blank or nonstring directory before cipher and ACL setup',async()=>{
  for(const directory of [undefined,null,'','  ',42,false,{}]){let touched=0;await assert.rejects(factory({directory,get cipher(){touched++;throw Error('Cipher must not be read');},get restrictPermissions(){touched++;throw Error('ACL must not be read');}}),{code:'STORAGE_DIRECTORY_REQUIRED'});assert.equal(touched,0);}
  await assert.rejects(factory(),{code:'STORAGE_DIRECTORY_REQUIRED'});
 });
}
test('resolver refuses malformed options without inferring a native target',()=>{for(const value of [undefined,null,[],true,1,'native',()=>{}])assert.throws(()=>resolveStorageTarget(value,{name:'fixture',supportsMemory:false}),{code:'STORAGE_OPTIONS_INVALID'});});
test('supported explicit memory ignores directory including its getter',()=>{let touched=0;const result=resolveStorageTarget({memory:true,get directory(){touched++;throw Error('Ignored directory getter');}},{name:'fixture',supportsMemory:true});assert.deepEqual(result,{memory:true,directory:undefined});assert.equal(touched,0);assert.ok(Object.isFrozen(result));});
test('supported memory values must be boolean before reading native options',()=>{for(const memory of [undefined,null,0,1,'true']){let touched=0;assert.throws(()=>resolveStorageTarget({memory,get directory(){touched++;throw Error('Directory getter');}},{name:'fixture',supportsMemory:true}),{code:'STORAGE_OPTIONS_INVALID'});assert.equal(touched,0);}});
test('resolver imports the real test path guard and resolves only an explicit native path',async()=>{const source=await readFile(new URL('../lib/storage-target.mjs',import.meta.url),'utf8');assert.ok(source.includes("import {assertTestStoragePath} from './test-storage-scope.mjs'"));assert.ok(source.includes('const resolved=path.resolve(directory);assertTestStoragePath(resolved)'));assert.doesNotMatch(source,/LOCALAPPDATA|mkdir|createWindowsCipher|restrictWindowsDirectory|process\.env/);});
for(const [file,name,following]of [['store.mjs','createStore','export function createMemoryStore'],['shipment-store.mjs','createShipmentStore','export function createMemoryShipmentStore'],['reports.mjs','createReportStore','export function createMemoryReportStore']])test(name+' admits storage before native options cipher filesystem and keeps its memory factory',async()=>{const source=await readFile(new URL('../lib/'+file,import.meta.url),'utf8'),start=source.indexOf('export async function '+name+'(options = {})'),end=source.indexOf(following,start);assert.ok(start>=0&&end>start);const body=source.slice(start,end),admission=body.indexOf('resolveStorageTarget(options'),destructure=body.indexOf('let {cipher'),cipher=body.indexOf('createWindowsCipher('),mkdir=body.indexOf('await mkdir(');assert.ok(admission>=0&&destructure>admission&&cipher>admission&&mkdir>admission);assert.doesNotMatch(body,/LOCALAPPDATA/);assert.ok(source.includes("import {resolveStorageTarget} from './storage-target.mjs'"));});
