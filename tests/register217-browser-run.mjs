import {createQaRunner} from '../scripts/qa/runner.mjs';
const qaToolchain=await createQaRunner(import.meta.url);
import {spawn} from 'node:child_process';

import {writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const receiptHandoff = process.argv.includes('--receipt-handoff');
const flowFile = receiptHandoff ? 'tests/register-receipt-handoff-browser-flow.mjs' : 'tests/register217-browser-flow.mjs';
const label = process.env.REGISTER217_RUN_LABEL || (receiptHandoff ? 'register-receipt-handoff' : 'register217');
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = path.join(root, 'output/playwright');
const session = label + '-' + Date.now();
const fixtureArgs = ['tests/register217-browser-server.mjs'];
if (receiptHandoff) fixtureArgs.push('--receipt-handoff');
const fixture = spawn(process.execPath, fixtureArgs, {cwd: root, windowsHide: true, stdio: ['ignore','pipe','pipe']});
const summary = {toolchain: qaToolchain.evidence, startedAt: new Date().toISOString(), memoryOnly: true,
  realStoreTouched: false, session, cleanup: {}};
let metadata,stdout='',stderr='',opened=false;fixture.stdout.on('data',data=>stdout+=data);fixture.stderr.on('data',data=>stderr+=data);await mkdir(out,{recursive:true});
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms)),extract=raw=>{const match=raw.match(/### Result\s*\r?\n([^\r\n]+)/);return match?JSON.parse(match[1]):null;};
const cli=async(args,name)=>{let r;try{r=await qaToolchain.exec(session,args,{cwd:root,windowsHide:true,maxBuffer:30*1024*1024,timeout:180000});}catch(error){if(!error.stdout)throw error;r={stdout:error.stdout,stderr:error.stderr||''};}if(name)await writeFile(path.join(out,label+'-'+name+'.log'),r.stdout+r.stderr);return r.stdout;};
try{
 for(let i=0;i<200&&!stdout.includes('\n');i++){if(fixture.exitCode!==null)throw Error('Fixture failed: '+stderr);await pause(100);}metadata=JSON.parse(stdout.split('\n')[0]);if(!metadata.memoryOnly||metadata.nodes.some(n=>['4173','4174'].includes(new URL(n.origin).port)))throw Error('Unsafe fixture');summary.fixture=metadata;
 await cli(['open',metadata.nodes[0].origin+'/','--browser','chrome',...(receiptHandoff?[]:['--headed'])],'open');opened=true;await cli(['snapshot'],'initial-snapshot');
 const bootstrap=path.join(out,label+'-bootstrap.mjs');await writeFile(bootstrap,'async page=>{page.context().__register217Fixture='+JSON.stringify(metadata)+';return {ready:true};}');await cli(['run-code','--filename',bootstrap],'bootstrap');const raw=await cli(['run-code','--filename',flowFile],'flow');summary.browser=extract(raw)||extract(await cli(['run-code','async page=>page.context().__register217Result'],'browser-result'));if(raw.includes('### Error'))throw Error('Register journey failed: '+raw.slice(0,1400));
}catch(error){summary.runnerError=error.stack;if(opened)try{summary.browser=extract(await cli(['run-code','async page=>page.context().__register217Result'],'failure-report'));}catch{}}
finally{
 if(metadata)try{summary.stats=await fetch(metadata.nodes[0].origin+'/api/qa-register217/status').then(r=>r.json());summary.sourceStable=JSON.stringify(summary.stats.startupSources)===JSON.stringify(summary.stats.currentSources);summary.sideEffectsSafe=!summary.stats.external&&!summary.stats.deviceCalls&&!summary.stats.smtpCalls&&!summary.stats.nativeWrites;summary.businessPreserved=summary.stats.businessHash===summary.stats.original.business;summary.destinationDraftPreserved=summary.stats.seededHashes[metadata.nodes[1].id]===metadata.seeded[metadata.nodes[1].id].hash;}catch(error){summary.statsError=error.message;}
 if(opened)try{await cli(['close'],'close');summary.cleanup.browserClosed=true;}catch(error){summary.cleanup.browserCloseError=error.message;}
 if(metadata){try{await fetch(metadata.nodes[0].origin+'/api/qa-register217/shutdown',{method:'POST'});}catch{}for(let i=0;i<40&&fixture.exitCode===null;i++)await pause(100);if(fixture.exitCode===null)fixture.kill();summary.cleanup.fixturePid=metadata.pid;summary.cleanup.fixtureExitCode=fixture.exitCode;summary.cleanup.ports=await Promise.all(metadata.nodes.map(async n=>{try{await fetch(n.origin+'/api/qa-register217/status',{signal:AbortSignal.timeout(800)});return {origin:n.origin,closed:false};}catch{return {origin:n.origin,closed:true};}}));}else if(fixture.exitCode===null)fixture.kill();summary.cleanup.exactOwnedResourcesOnly=true;summary.finishedAt=new Date().toISOString();summary.failed=summary.browser?.failed||(summary.runnerError?1:0);await writeFile(path.join(out,label+'-summary.json'),JSON.stringify(summary,null,2));console.log(JSON.stringify({passed:summary.browser?.passed,controlledPassed:summary.browser?.controlledPassed,failed:summary.failed,sourceStable:summary.sourceStable,sideEffectsSafe:summary.sideEffectsSafe,businessPreserved:summary.businessPreserved,destinationDraftPreserved:summary.destinationDraftPreserved,cleanup:summary.cleanup,runnerError:summary.runnerError}));
}
process.exitCode=summary.failed||!summary.sourceStable||!summary.sideEffectsSafe||!summary.businessPreserved||!summary.destinationDraftPreserved?1:0;
