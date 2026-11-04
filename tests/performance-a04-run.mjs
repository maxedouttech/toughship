import {createQaRunner} from '../scripts/qa/runner.mjs';
import {a04Digest,a04Plan,assertA04Inspection,readA04Command,createA04Checkpoints,a04Distributions} from './performance-a04-support.mjs';
import {sourceHashes,testHashes} from '../scripts/release/release-proof.mjs';
import {spawn} from 'node:child_process';
import {mkdir,writeFile,rename,readFile} from 'node:fs/promises';
import {createWriteStream} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import net from 'node:net';

const qa=await createQaRunner(import.meta.url),runId=randomUUID(),out='output/playwright',directory='output/a04-runs/'+runId;
const label=process.env.SHIPSIMPLE_QA_A04_LABEL||'FUNCTIONAL PILOT on development PC; no performance acceptance',samples=Number(process.env.SHIPSIMPLE_QA_A04_SAMPLES||1),pauseEvery=Number(process.env.SHIPSIMPLE_QA_A04_PAUSE_EVERY||0),batchSize=5;
if(!Number.isSafeInteger(pauseEvery)||pauseEvery<0||pauseEvery>60)throw Error('Choose a bounded case pause interval');
const allProfiles=[{name:'development-PC loopback; unthrottled',cpuRate:1,latencyMs:0},{name:'SIMULATED local Wi-Fi 100 Mbps/20 ms; renderer CPU 4x; NOT store hardware',cpuRate:4,latencyMs:20,downloadBytesPerSec:12500000,uploadBytesPerSec:5000000}];
const profileChoice=process.env.SHIPSIMPLE_QA_A04_PROFILES||'both';if(!['both','unthrottled','stress'].includes(profileChoice))throw Error('Choose an explicit A04 profile');
const configuration={samples,label,settlingDelayMs:500,profiles:profileChoice==='both'?allProfiles:[allProfiles[profileChoice==='stress'?1:0]],batchSize,pauseEvery},plan=a04Plan(configuration);
await mkdir(out,{recursive:true});await mkdir('output/a04-runs',{recursive:true});
// Creating the exclusive run directory before fixture launch also preserves startup failures.
const version=JSON.parse(await readFile('package.json','utf8')).version,physicalSources=await Promise.all((await sourceHashes(process.cwd(),version,{includeDocumentation:false})).map(async row=>({...row,sha256:a04Digest(await readFile(row.sourcePath))}))),binding={configuration,qa:qa.evidence.before,sourceHashes:physicalSources,testHashes:await testHashes(process.cwd())};
const checkpoints=await createA04Checkpoints({directory,runId,binding}),controlFile=directory+'/control.json',progressFile=directory+'/progress.json';
await writeFile(controlFile,JSON.stringify({runId,id:'initial',action:'run'},null,2)+'\n',{flag:'wx'});
const summary={format:'shipsimple-a04-cohort-v2',runId,status:'INCOMPLETE',toolchain:qa.evidence,memoryOnly:true,realStoreTouched:false,startedAt:new Date().toISOString(),configuration,checkpointDirectory:directory,controlFile,rawCaseProofs:[],browser:{actualFullApp:true,memoryOnly:true,realStoreTouched:false,samples:[],errors:[],blocked:[],checks:[],passed:0,failed:0}};
const fixtureOut=createWriteStream(directory+'/fixture.stdout.log',{flags:'wx'}),fixtureErr=createWriteStream(directory+'/fixture.stderr.log',{flags:'wx'});
const fixture=spawn(process.execPath,['tests/performance-a04-server.mjs'],{windowsHide:true,stdio:['ignore','pipe','pipe']});
let stdout='',stderr='',metadata,session,opened=false,stopRequested=false,seenCommand='initial',lastInspection;
fixture.stdout.on('data',chunk=>{fixtureOut.write(chunk);if(stdout.length<256*1024)stdout+=chunk.toString();});fixture.stderr.on('data',chunk=>{fixtureErr.write(chunk);if(stderr.length<256*1024)stderr+=chunk.toString();});
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms)),extract=value=>{const m=value.match(/### Result\s*\r?\n([^\r\n]+)/);return m?JSON.parse(m[1]):null;};
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{stopRequested=true;summary.stopSignal=signal;});
async function progress(state,extra={}){const value={runId,state,at:new Date().toISOString(),completed:summary.browser.samples.length,planned:plan.length,controlFile,...extra},temp=progressFile+'.tmp';await writeFile(temp,JSON.stringify(value,null,2)+'\n');await rename(temp,progressFile);console.log(JSON.stringify(value));}
async function cli(args,name){const result=await qa.exec(session,args,{windowsHide:true,timeout:180000,maxBuffer:32*1024*1024});await writeFile(directory+'/'+name+'.log',result.stdout+result.stderr,{flag:'wx'});if(result.stdout.includes('### Error'))throw Error(result.stdout.slice(0,3000));return result.stdout;}
async function closeBrowser(name){if(opened){await cli(['close'],name);opened=false;summary.browserClosed=true;}}
async function inspect(){const response=await fetch(metadata.controlOrigin+'/checkpoint',{method:'POST',headers:{'x-a04-control':metadata.controlToken},signal:AbortSignal.timeout(30000)}),value=await response.json();if(!response.ok)throw Error('A04 control inspection: '+JSON.stringify(value));assertA04Inspection(value);const originalSources=Object.fromEntries(binding.sourceHashes.map(row=>[row.sourcePath,row.sha256])),originalTests=Object.fromEntries(binding.testHashes.map(row=>[row.path,row.sha256]));if(a04Digest(value.startupSources)!==a04Digest(originalSources)||a04Digest(value.startupTests)!==a04Digest(originalTests)||lastInspection&&a04Digest(value.startupSources)!==a04Digest(lastInspection.startupSources))throw Error('Original A04 source/test identity changed');lastInspection=value;return value;}
async function boundary(index){
 const command=await readA04Command(controlFile,runId);if(command.action==='stop'){stopRequested=true;return;}
 const explicitPause=command.action==='pause'&&command.id!==seenCommand,scheduled=pauseEvery>0&&index%pauseEvery===0&&index<plan.length;
 if(!explicitPause&&!scheduled)return;
 seenCommand=command.id;await closeBrowser('pause-'+index+'-close');await progress('PAUSED_BETWEEN_COMPLETED_CASES',{nextCase:index+1,ownedBrowserClosed:true,otherCohortsMayRun:true});
 for(;;){if(stopRequested)return;const next=await readA04Command(controlFile,runId);if(next.action==='stop'){stopRequested=true;return;}if(next.action==='resume'&&next.id!==seenCommand){seenCommand=next.id;await inspect();await progress('RESUMING_CASE_BATCH',{nextCase:index+1});return;}await pause(300);}
}
try{
 await progress('STARTING_FIXTURE');
 for(let i=0;i<600&&!stdout.includes('\n');i++){if(fixture.exitCode!==null)throw Error(stderr||'Owned A04 fixture exited before startup');await pause(100);}
 metadata=JSON.parse(stdout.split('\n')[0]);if(!metadata.memoryOnly||metadata.benchmark.catalogCount!==500||metadata.nodes.some(node=>[4173,4174,4175].includes(Number(new URL(node.origin).port))))throw Error('A fully seeded isolated memory fixture is required');summary.fixture=metadata;
 const initialInspection=await inspect();await writeFile(directory+'/initial-inspection.json',JSON.stringify(initialInspection,null,2)+'\n',{flag:'wx'});
 for(const item of plan){
  if(stopRequested)break;
  if(!opened){session='a04-'+runId+'-batch-'+Math.floor(item.index/batchSize)+'-case-'+item.index;await cli(['open','about:blank','--browser','chrome'],'case-'+item.index+'-open');opened=true;summary.browserClosed=false;}
  const caseConfiguration={...configuration,profiles:[item.profile],samples:1},bootstrap=directory+'/case-'+item.index+'-bootstrap.mjs';
  await writeFile(bootstrap,'async page=>{page.context().__a04Fixture='+JSON.stringify(metadata)+';page.context().__a04Configuration='+JSON.stringify(caseConfiguration)+';return {ready:true};}',{flag:'wx'});
  await progress('MEASURING_CASE',{caseIndex:item.index,profile:item.profile.name,sample:item.sample,timingAcceptance:false});
  await cli(['run-code','--filename',bootstrap],'case-'+item.index+'-bootstrap');await cli(['run-code','--filename','tests/performance-a04-flow.mjs'],'case-'+item.index+'-flow');
  const browser=extract(await cli(['run-code','async page=>page.context().__a04Result'],'case-'+item.index+'-result'));
  if(!browser)throw Error('The managed browser did not return its original case');
  const raw=browser.samples?.[0];if(raw)raw.sample=item.sample;
  // Preserve a completed raw browser case BEFORE any independent check can fail.
  const proof=await checkpoints.append({index:item.index,profile:item.profile.name,sample:item.sample,completedAt:new Date().toISOString(),browser});summary.rawCaseProofs.push(proof);
  if(raw)summary.browser.samples.push(raw);summary.browser.errors.push(...(browser.errors||[]));summary.browser.blocked.push(...(browser.blocked||[]));
  if(browser.failed||browser.failure||browser.samples?.length!==1)throw Error('A04 browser case failed: '+JSON.stringify(browser.failure||browser));
  const inspection=await inspect();await writeFile(directory+'/inspection-'+String(item.index+1).padStart(3,'0')+'.json',JSON.stringify(inspection,null,2)+'\n',{flag:'wx'});
  await progress('CASE_CHECKPOINTED',{caseIndex:item.index,proof,preservationVerified:true});
  if((item.index+1)%batchSize===0)await closeBrowser('batch-'+Math.floor(item.index/batchSize)+'-close');
  await boundary(item.index+1);
 }
 if(stopRequested){summary.stoppedAtBoundary=true;summary.incompleteReason='Explicit stop; completed original case checkpoints retained';}
 else if(summary.browser.samples.length===plan.length)summary.requestedCasesComplete=true;
}catch(error){summary.runnerError=error.stack;summary.incompleteReason='Failure; original completed cases remain independently checkpointed';}
finally{
 try{await closeBrowser('final-close');}catch(error){summary.closeError=error.stack;}
 if(metadata){try{summary.stats=await inspect();Object.assign(summary,{sourceStable:true,businessPreserved:true,noSales:true,catalogPreserved:true,hardwareSpools:summary.stats.hardwareSpools,preservationScope:summary.stats.preservationScope});}catch(error){summary.statsError=error.stack;}
  // Shutdown is independent of any failed authorization/preservation inspection.
  try{await fetch(metadata.controlOrigin+'/shutdown',{method:'POST',headers:{'x-a04-control':metadata.controlToken},signal:AbortSignal.timeout(10000)});}catch(error){summary.shutdownError=error.message;}
 }
 for(let i=0;i<100&&fixture.exitCode===null;i++)await pause(100);if(fixture.exitCode===null){fixture.kill();summary.forcedFixtureStop=true;for(let i=0;i<50&&fixture.exitCode===null;i++)await pause(100);}
 const ports=metadata?[...metadata.nodes.map(row=>Number(new URL(row.origin).port)),metadata.tlsPort,Number(new URL(metadata.controlOrigin).port),Number(new URL(metadata.legacyControlOrigin).port)]:[];
 const closed=await Promise.all(ports.map(port=>new Promise(resolve=>{const socket=net.createConnection({host:'127.0.0.1',port});let done=false;const finish=value=>{if(done)return;done=true;socket.destroy();resolve({port,closed:value});};socket.setTimeout(1500,()=>finish(false));socket.once('connect',()=>finish(false));socket.once('error',error=>finish(error.code==='ECONNREFUSED'));})));
 summary.cleanup={pid:fixture.pid,exitCode:fixture.exitCode,ports:closed,portsClosed:closed.length>0&&closed.every(row=>row.closed),ownedResourcesOnly:true};
 fixtureOut.end();fixtureErr.end();await Promise.all([once(fixtureOut,'finish'),once(fixtureErr,'finish')]);
 const accepted=summary.requestedCasesComplete&&!summary.runnerError&&!summary.statsError&&!summary.closeError&&!summary.shutdownError&&!summary.forcedFixtureStop&&summary.sourceStable&&summary.businessPreserved&&summary.noSales&&summary.catalogPreserved&&summary.hardwareSpools?.length===0&&summary.cleanup.portsClosed&&summary.cleanup.exitCode===0;
 summary.status=accepted?'COMPLETE FUNCTIONAL COHORT; performance acceptance requires explicit quiet window and >=20/profile':'INCOMPLETE: NO PERFORMANCE OR RELEASE PASS';
 summary.browser.checks=['Completed cases use disposable memory-only full app ports','Each raw case has an exclusive original identity-bound checkpoint','Every completed case retained sender and unpaid cart','Separate fresh synthetic authorization inspected original data outside timing'].filter(()=>accepted);summary.browser.passed=summary.browser.checks.length;summary.browser.failed=accepted?0:1;
 summary.distributions=a04Distributions(summary.browser.samples,configuration.profiles,{accepted:false});summary.finishedAt=new Date().toISOString();
 await writeFile(directory+'/summary.json',JSON.stringify(summary,null,2)+'\n',{flag:'wx'});await writeFile(out+'/performance-a04-summary.json',JSON.stringify(summary,null,2)+'\n');await progress(accepted?'COMPLETE_FUNCTIONAL_COHORT':'INCOMPLETE',{cleanup:summary.cleanup});
 console.log(JSON.stringify({runId,checkpointDirectory:directory,completed:summary.browser.samples.length,status:summary.status,cleanup:summary.cleanup,error:summary.runnerError,statsError:summary.statsError}));process.exitCode=accepted?0:1;
}
