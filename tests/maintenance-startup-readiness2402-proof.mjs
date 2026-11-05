// Bounded orchestration only: run the two root-reviewed files, never discover
// more tests or import a .test module into this process.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {sourceHashes,testHashes,nodeCounts,digest} from '../scripts/release/release-proof.mjs';
import {requireTestStorageScope,testChildEnvironment,testNodeArguments} from '../lib/test-storage-scope.mjs';
const scope=requireTestStorageScope(),root=path.resolve(fileURLToPath(new URL('..',import.meta.url))),out=path.join(root,'output/maintenance-startup-readiness2402'),tests=['tests/runtime-windows29.test.mjs','tests/private-output-tools240.test.mjs'];
assert.equal(process.version,'v24.22.1');const runtimeSha256=digest(await readFile(process.execPath));assert.equal(runtimeSha256,'d702daa815eabbff763c7d3808e235cf031cf2ca70211b56847bc72f51e240e5');
const version=JSON.parse(await readFile(path.join(root,'package.json'),'utf8')).version,runner=fileURLToPath(import.meta.url),runnerSha256=digest(await readFile(runner)),before=await sourceHashes(root,version,{includeDocumentation:false}),testsBefore=await testHashes(root),startedAt=new Date().toISOString();
await mkdir(out,{recursive:true});let stdout='',stderr='',exitCode=0;
try{({stdout,stderr}=await promisify(execFile)(process.execPath,testNodeArguments(['--test','--test-reporter=tap',...tests]),{cwd:root,env:testChildEnvironment(),windowsHide:true,maxBuffer:32*1024*1024}));}catch(error){stdout=error.stdout||'';stderr=error.stderr||'';exitCode=Number.isInteger(error.code)?error.code:1;}
const log=stdout+stderr;await writeFile(path.join(out,'node.tap'),log,{flag:'wx'});process.stdout.write(log);
const after=await sourceHashes(root,version,{includeDocumentation:false}),testsAfter=await testHashes(root),sourceStable=JSON.stringify(before)===JSON.stringify(after),testsStable=JSON.stringify(testsBefore)===JSON.stringify(testsAfter);let counts=null,countError=null;try{counts=nodeCounts(log);}catch(error){countError=error.message;}
const proof={format:'shipsimple-startup-readiness-focused-proof-v1',version,startedAt,finishedAt:new Date().toISOString(),runtime:{version:process.version,path:process.execPath,sha256:runtimeSha256,reviewedBundledRuntime:true,copiedToWorktree:false},runner:path.relative(root,runner).replaceAll('\\','/'),runnerSha256,command:['node','--test','--test-reporter=tap',...tests],executedTests:tests,testStorageScope:scope,testRunRootRetained:true,exitCode,counts,countError,sourceStable,testsStable,sourceHashes:after,testHashes:testsAfter,logPath:'output/maintenance-startup-readiness2402/node.tap',logSha256:digest(Buffer.from(log)),wholeReleaseGate:false,qaProvisioned:false,physicalHardwareUsed:false,declaredNativeScope:'Existing reviewed Windows DPAPI fixtures only; printers/firewall injected; readiness statfs fake.'};
await writeFile(path.join(out,'proof.json'),JSON.stringify(proof,null,2)+'\n',{flag:'wx'});assert.equal(exitCode,0);assert.equal(countError,null);assert.equal(sourceStable,true);assert.equal(testsStable,true);
