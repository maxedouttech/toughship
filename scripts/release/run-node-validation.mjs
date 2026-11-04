// Runs real tests. A copied old TAP log cannot create a current source proof.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,writeFile,lstat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {ensure,json,sourceHashes,testHashes,nodeCounts,digest,within,writeNewJson,checkedFile,checkedOutput,writeNewText} from './release-proof.mjs';
import {hasQaPolicy,qaSourceIdentity} from '../qa/toolchain.mjs';
import {createTestExecution} from '../test-safety/execution.mjs';
const run=promisify(execFile);
export async function runNodeValidation({sourceRoot,version,proofPath,logPath,concurrency=4,timeoutMs=1800000}={}){
 sourceRoot=path.resolve(sourceRoot);ensure((await json(path.join(sourceRoot,'package.json'))).version===version,'Source version differs from the requested validation');ensure(Number.isSafeInteger(concurrency)&&concurrency>=1&&concurrency<=8,'Choose test concurrency from 1 to 8');
 const runtimeSha256=digest(await readFile(process.execPath));ensure(runtimeSha256===digest(await readFile(await checkedFile(sourceRoot,'runtime/node.exe'))),'Run validation with the exact bundled runtime whose bytes will be packaged');
 const proofFile=await checkedOutput(within(sourceRoot,proofPath)),logFile=await checkedOutput(within(sourceRoot,logPath));for(const filename of [proofFile,logFile]){try{await lstat(filename);throw Error('Keep existing validation evidence; choose new output names');}catch(error){if(error.code!=='ENOENT')throw error;}}
 const qaEnabled=await hasQaPolicy(sourceRoot),qaBefore=qaEnabled?await qaSourceIdentity(sourceRoot):null;
 const before=await sourceHashes(sourceRoot,version,{includeDocumentation:false}),testsBefore=await testHashes(sourceRoot),files=testsBefore.filter(row=>row.path.endsWith('.test.mjs')).map(row=>row.path);ensure(files.length>0,'No Node test files were found');const startedAt=new Date().toISOString();
 const {NODE_TEST_CONTEXT,...testEnvironment}=process.env,execution=await createTestExecution({environment:testEnvironment});
 let result;try{result=await run(process.execPath,execution.nodeArguments(['--test','--test-reporter=tap','--test-concurrency='+concurrency,...files]),{cwd:sourceRoot,env:execution.environment,windowsHide:true,maxBuffer:32*1024*1024,timeout:timeoutMs});}catch(error){await writeNewText(logFile,(error.stdout||'')+(error.stderr||''));throw Error('Node validation failed; the failure log and registered test root were kept and no passing proof was created.');}
 const log=result.stdout+result.stderr;await writeNewText(logFile,log);const counts=nodeCounts(log),after=await sourceHashes(sourceRoot,version,{includeDocumentation:false}),testsAfter=await testHashes(sourceRoot);ensure(JSON.stringify(before)===JSON.stringify(after)&&JSON.stringify(testsBefore)===JSON.stringify(testsAfter),'Executable source or tests changed during validation');
 const qaAfter=qaEnabled?await qaSourceIdentity(sourceRoot):null;ensure(JSON.stringify(qaBefore)===JSON.stringify(qaAfter),'QA source/lock changed during Node validation');
 const proof={format:qaEnabled?'shipsimple-node-validation-v2':'shipsimple-node-validation-v1',...(qaEnabled?{qaSourceHashes:qaAfter}:{}),version,startedAt,finishedAt:new Date().toISOString(),runtime:process.version,runtimeIdentity:{version:process.version,sha256:runtimeSha256,platform:process.platform,arch:process.arch},command:['node','--test','--test-reporter=tap','--test-concurrency='+concurrency,...files],testStorageScope:execution.descriptor,testRunRootRetained:true,logPath,logSha256:digest(await readFile(logFile)),counts,sourceHashes:after,testHashes:testsAfter,noLiveOrPhysicalAcceptance:true};await writeNewJson(proofFile,proof);return proof;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){try{const [sourceRoot,version,proofPath,logPath]=process.argv.slice(2);ensure(sourceRoot&&version&&proofPath&&logPath,'Usage: node run-node-validation.mjs SOURCE_ROOT VERSION RELATIVE_PROOF_PATH RELATIVE_LOG_PATH');const proof=await runNodeValidation({sourceRoot,version,proofPath,logPath});console.log(JSON.stringify({version,passed:proof.counts.pass,proof:proofPath}));}catch(error){console.error(error.message);process.exitCode=1;}}
