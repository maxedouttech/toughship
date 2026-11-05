// Explicit reviewed focused cohort. No discovery or imported .test entry.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,open,readFile,writeFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {sourceHashes,testHashes,digest} from '../scripts/release/release-proof.mjs';
import {requireTestStorageScope,testChildEnvironment,testNodeArguments} from '../lib/test-storage-scope.mjs';

const scope=requireTestStorageScope(),root=path.resolve(fileURLToPath(new URL('..',import.meta.url))),label=process.argv[2];
assert.match(label||'',/^shipping-payment-combined-r01-e66f083-[a-z0-9-]{1,40}$/);
assert.equal(process.version,'v24.22.1');
const runtime={path:process.execPath,version:process.version,sha256:digest(await readFile(process.execPath))};
assert.equal(runtime.sha256,'d702daa815eabbff763c7d3808e235cf031cf2ca70211b56847bc72f51e240e5');
const version=JSON.parse(await readFile(path.join(root,'package.json'),'utf8')).version,out=path.join(root,'output',label),files=['tests/shipping-payment-reader-r01.test.mjs','tests/shipping-payment-get-r01.test.mjs','tests/shipping-payment-main-r01.test.mjs','tests/shipping-payment-error-boundary-r01.test.mjs','tests/shipping-payment-native-portable-r01.test.mjs'];
const harnessFiles=['scripts/test-safety/launch.mjs','scripts/test-safety/execution.mjs','scripts/test-safety/preload.mjs','scripts/release/release-proof.mjs'],harnessHashes=async()=>Promise.all(harnessFiles.map(async file=>({path:file,sha256:digest(await readFile(path.join(root,file)))})));
await mkdir(path.dirname(out),{recursive:true});await mkdir(out); // Exclusive original label: never overwrite earlier history.
const before={runtime,source:await sourceHashes(root,version,{includeDocumentation:false}),tests:await testHashes(root),harness:await harnessHashes()},startedAt=new Date().toISOString(),command=['--test','--test-reporter=tap','--test-timeout=60000',...files];
await writeFile(path.join(out,'before.json'),JSON.stringify(before,null,2)+'\n',{flag:'wx'});
await writeFile(path.join(out,'command.json'),JSON.stringify({startedAt,cwd:root,command,testStorageScope:scope,rootRetained:true},null,2)+'\n',{flag:'wx'});
const stdout=await open(path.join(out,'stdout.tap'),'wx'),stderr=await open(path.join(out,'stderr.log'),'wx');
let nativeExit,childPid;
try{
 const child=spawn(process.execPath,testNodeArguments(command),{cwd:root,env:testChildEnvironment(),windowsHide:true,stdio:['ignore',stdout.fd,stderr.fd]});childPid=child.pid;
 await writeFile(path.join(out,'child.json'),JSON.stringify({pid:childPid,runnerPid:process.pid,startedAt,executable:process.execPath,cwd:root},null,2)+'\n',{flag:'wx'});
 nativeExit=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',(code,signal)=>resolve({pid:childPid,exitCode:code,signal,closedAt:new Date().toISOString()}));});
 // Preserve actual child outcome before count parsing, including failure.
 await writeFile(path.join(out,'native-exit.json'),JSON.stringify(nativeExit,null,2)+'\n',{flag:'wx'});
}finally{await stdout.sync();await stderr.sync();await stdout.close();await stderr.close();}
const after={runtime:{...runtime,sha256:digest(await readFile(process.execPath))},source:await sourceHashes(root,version,{includeDocumentation:false}),tests:await testHashes(root),harness:await harnessHashes()};assert.deepEqual(requireTestStorageScope(),scope);
await writeFile(path.join(out,'after.json'),JSON.stringify(after,null,2)+'\n',{flag:'wx'});
for(const file of ['stdout.tap','stderr.log'])assert.ok((await stat(path.join(out,file))).size<=8*1024*1024,'Raw log retained but exceeds parser budget');
const tap=await readFile(path.join(out,'stdout.tap'),'utf8'),errorLog=await readFile(path.join(out,'stderr.log'),'utf8'),counts={};
for(const key of ['tests','pass','fail','cancelled','skipped']){const matches=[...tap.matchAll(new RegExp('^# '+key+' (\\d+)\\r?$','gm'))];assert.equal(matches.length,1,'One native TAP total for '+key);counts[key]=Number(matches[0][1]);}
const stable=JSON.stringify(before)===JSON.stringify(after),passed=nativeExit.exitCode===0&&nativeExit.signal===null&&counts.tests===59&&counts.pass===59&&counts.fail===0&&counts.cancelled===0&&counts.skipped===0&&stable;
const proof={format:'shipsimple-shipping-payment-r01-combined-proof-v1',startedAt,finishedAt:new Date().toISOString(),runtime,command,executedTests:files,testStorageScope:scope,testRunRootRetained:true,nativeExit,counts,sourceTestsRuntimeStable:stable,passed,wholeReleaseGate:false,browserAcceptance:false,realStoreAcceptance:false,physicalPcAcceptance:false,logHashes:{stdout:digest(Buffer.from(tap)),stderr:digest(Buffer.from(errorLog))},beforeBinding:digest(Buffer.from(JSON.stringify(before))),afterBinding:digest(Buffer.from(JSON.stringify(after)))};
await writeFile(path.join(out,'proof.json'),JSON.stringify(proof,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({out,nativeExit,counts,stable,passed,testRunRoot:scope.root}));
assert.equal(passed,true,'The explicit59 focused cohort must pass without skips or source drift');
