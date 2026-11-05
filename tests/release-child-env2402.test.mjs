// Explicit nested-harness regression; no application/native-store constructors.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {createTestExecution} from '../scripts/test-safety/execution.mjs';
import {requireTestStorageScope,testChildEnvironment,assertTestStoragePath,TEST_STORAGE_ENV} from '../lib/test-storage-scope.mjs';
import {nodeCounts} from '../scripts/release/release-proof.mjs';
const run=promisify(execFile),roots=['LOCALAPPDATA','APPDATA','TEMP','TMP'];

test('independent harness omission happens after inherited environment merge and removes exactly one metadata key',async()=>{
 const context=process.env.NODE_TEST_CONTEXT;assert.equal(typeof context,'string');const {NODE_TEST_CONTEXT,...callerOmitted}=process.env,normal=await createTestExecution({environment:{...callerOmitted,SYNTHETIC_RUNNER_LABEL:'preserve this value'}}),independent=await createTestExecution({environment:{...callerOmitted,SYNTHETIC_RUNNER_LABEL:'preserve this value'},omitNodeTestContext:true});
 // This is the original failure schedule: omission before testChildEnvironment
 // is insufficient because that helper deliberately remerges process.env.
 assert.equal(normal.environment.NODE_TEST_CONTEXT,context);const expected={...normal.environment};delete expected.NODE_TEST_CONTEXT;assert.deepEqual(independent.environment,expected);assert.equal(Object.hasOwn(independent.environment,'NODE_TEST_CONTEXT'),false);assert.equal(process.env.NODE_TEST_CONTEXT,context);assert.equal(independent.environment.SYNTHETIC_RUNNER_LABEL,'preserve this value');assert.equal(independent.owned,false);
 const original=requireTestStorageScope();assert.deepEqual(independent.descriptor,original);for(const key of [TEST_STORAGE_ENV.mode,TEST_STORAGE_ENV.descriptor,'NODE_OPTIONS',...roots])assert.equal(independent.environment[key],normal.environment[key],key);for(const key of roots)assert.equal(assertTestStoragePath(independent.environment[key]),true);assert.deepEqual(independent.nodeArguments(['--test']),normal.nodeArguments(['--test']));
});

test('default child execution preserves Node metadata and current scope without changing the parent environment',async()=>{const before={...process.env},execution=await createTestExecution();assert.equal(execution.environment.NODE_TEST_CONTEXT,process.env.NODE_TEST_CONTEXT);assert.deepEqual({...process.env},before);assert.deepEqual(execution.descriptor,requireTestStorageScope());assert.equal(execution.environment[TEST_STORAGE_ENV.descriptor],process.env[TEST_STORAGE_ENV.descriptor]);});

test('independent harness flag rejects every nonboolean before any allocation',async()=>{for(const value of [null,'true',1,0,{},[]]){await assert.rejects(createTestExecution({environment:{},omitNodeTestContext:value}),{name:'TypeError'});}const execution=await createTestExecution({omitNodeTestContext:false});assert.equal(execution.owned,false);});

test('metadata omission cannot clear or replace the original scope, preload or owned environment roots',async()=>{const original=testChildEnvironment(),outside=path.dirname(requireTestStorageScope().root);for(const overrides of [{[TEST_STORAGE_ENV.mode]:undefined},{[TEST_STORAGE_ENV.mode]:'unmarked'},{[TEST_STORAGE_ENV.descriptor]:undefined},{[TEST_STORAGE_ENV.descriptor]:'{}'},{NODE_OPTIONS:'--inspect'},...roots.map(key=>({[key]:outside}))]){await assert.rejects(createTestExecution({environment:{...original,...overrides},omitNodeTestContext:true}),error=>/^TEST_STORAGE_/.test(error.code));}assert.deepEqual(requireTestStorageScope(),JSON.parse(original[TEST_STORAGE_ENV.descriptor]));});

test('an actual independent nested Node harness emits one plain passing TAP total and retains the original scope',async()=>{
 const original=requireTestStorageScope(),environment=await createTestExecution({omitNodeTestContext:true}),directory=path.join(process.env.TEMP,'shipsimple-release-child-env2402-'+randomUUID());assertTestStoragePath(directory);await mkdir(directory);const entry=path.join(directory,'nested.test.mjs'),report=path.join(directory,'child-scope.json'),scopeModule=new URL('../lib/test-storage-scope.mjs',import.meta.url).href;
 const code=`import test from 'node:test';import assert from 'node:assert/strict';import {writeFile} from 'node:fs/promises';import {requireTestStorageScope,assertTestStoragePath} from ${JSON.stringify(scopeModule)};test('synthetic independent scope',async()=>{const value=requireTestStorageScope();assert.equal(value.nonce,${JSON.stringify(original.nonce)});const roots=${JSON.stringify(Object.fromEntries(roots.map(key=>[key,environment.environment[key]])))};for(const[key,expected]of Object.entries(roots)){assert.equal(process.env[key],expected);assertTestStoragePath(process.env[key]);}assertTestStoragePath(${JSON.stringify(report)});await writeFile(${JSON.stringify(report)},JSON.stringify({nonce:value.nonce,root:value.root,nodeOptions:process.env.NODE_OPTIONS,roots}));});`;
 assertTestStoragePath(entry);await writeFile(entry,code,{flag:'wx'});const result=await run(process.execPath,environment.nodeArguments(['--test','--test-reporter=tap',entry]),{env:environment.environment,windowsHide:true,maxBuffer:1024*1024,timeout:30000}),log=result.stdout+result.stderr;assert.match(log,/^TAP version 13/m);assert.deepEqual(nodeCounts(log),{tests:1,pass:1,fail:0,cancelled:0,skipped:0});assert.equal(log.includes('\u0000'),false);assertTestStoragePath(report);const saved=JSON.parse(await readFile(report,'utf8'));assert.equal(saved.nonce,original.nonce);assert.equal(saved.root,original.root);assert.equal(saved.nodeOptions,environment.environment.NODE_OPTIONS);assert.deepEqual(saved.roots,Object.fromEntries(roots.map(key=>[key,process.env[key]])));
 // Retain this owned synthetic child source/report. No cleanup or scope reset.
});
