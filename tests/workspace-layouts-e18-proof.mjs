import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {digest,nodeCounts,sourceHashes,testHashes} from '../scripts/release/release-proof.mjs';
import {requireTestStorageScope,testChildEnvironment,testNodeArguments} from '../lib/test-storage-scope.mjs';

const testStorageScope=requireTestStorageScope(),root=path.resolve(fileURLToPath(new URL('..',import.meta.url))),out=path.join(root,'output/e18-backend-guarded');
assert.equal(process.version,'v24.22.1');
const runtime=path.join(root,'runtime/node.exe'),runtimeSha256=digest(await readFile(runtime));
assert.equal(path.resolve(process.execPath).toLowerCase(),runtime.toLowerCase());
assert.equal(runtimeSha256,'d702daa815eabbff763c7d3808e235cf031cf2ca70211b56847bc72f51e240e5');
const tests=['tests/workspace-layouts-e18.test.mjs','tests/workspace-layouts-e18-api.test.mjs','tests/api.test.mjs','tests/counter-session270.test.mjs','tests/business-route-effects234.test.mjs','tests/capacity-r01.test.mjs','tests/backups.test.mjs','tests/owner-history-r01.test.mjs','tests/staff-permissions-r07.test.mjs','tests/inventory-migration-e07.test.mjs'];
for(const name of tests)await readFile(path.join(root,name));
const version=JSON.parse(await readFile(path.join(root,'package.json'),'utf8')).version,sourceBefore=await sourceHashes(root,version,{includeDocumentation:false}),testsBefore=await testHashes(root);
await mkdir(out,{recursive:true});
let stdout='',stderr='',exitCode=0;
try{({stdout,stderr}=await promisify(execFile)(runtime,testNodeArguments(['--test',...tests]),{cwd:root,env:testChildEnvironment(),windowsHide:true,maxBuffer:32*1024*1024}));}catch(error){stdout=error.stdout||'';stderr=error.stderr||'';exitCode=Number.isInteger(error.code)?error.code:1;}
const log=stdout+stderr,logPath=path.join(out,'final-node.tap');await writeFile(logPath,log);process.stdout.write(log);
const sourceAfter=await sourceHashes(root,version,{includeDocumentation:false}),testsAfter=await testHashes(root),sourceStable=JSON.stringify(sourceBefore)===JSON.stringify(sourceAfter),testsStable=JSON.stringify(testsBefore)===JSON.stringify(testsAfter);
const proof={format:'shipsimple-e18-backend-proof-v2',version,runtime:{version:process.version,sha256:runtimeSha256},testStorageScope,testRunRootRetained:true,executedTests:tests,exitCode,logPath:path.relative(root,logPath).replaceAll('\\','/'),logSha256:digest(Buffer.from(log)),sourceStable,testsStable,sourceHashes:sourceAfter,testHashes:testsAfter,counts:exitCode===0?nodeCounts(log):null,managedBrowser:false,physicalAcceptance:false};
await writeFile(path.join(out,'final-proof.json'),JSON.stringify(proof,null,2)+'\n');
assert.equal(exitCode,0);assert.equal(sourceStable,true);assert.equal(testsStable,true);
