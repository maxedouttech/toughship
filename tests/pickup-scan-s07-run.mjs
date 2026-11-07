import {requireTestStorageScope} from '../lib/test-storage-scope.mjs';
import {createQaRunner} from '../scripts/qa/runner.mjs';
import {createPickupScanS07Fixture} from './pickup-scan-s07-fixture.mjs';
import {confirmDisposableBrowserEvidence,disposableBrowserRootRemoved} from '../scripts/release/browser-isolation.mjs';
import {checkedOutput,verifyBrowserSummary} from '../scripts/release/release-proof.mjs';
import {mkdir,writeFile,lstat} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import net from 'node:net';

const testStorageScope=requireTestStorageScope(),label=process.env.SHIPSIMPLE_QA_PICKUP_SCAN_LABEL||'pickup-scan-s07',out='output/playwright';
if(!/^[A-Za-z0-9_-]{1,64}$/.test(label))throw Error('Use one explicit owned S07 proof label.');
const artifact=name=>`${out}/${label}-${name}`;
// Refuse collisions before allocating any fixture or managed browser session.
const names=['open.log','bootstrap.mjs','bootstrap.log','flow.log','result.log','incomplete-result.log','close.log','summary.json'];
for(const name of names){const filename=await checkedOutput(artifact(name));try{await lstat(filename);throw Error('Keep the earlier S07 artifact and choose a fresh proof label: '+filename);}catch(error){if(error.code!=='ENOENT')throw error;}}
const qa=await createQaRunner(import.meta.url),session=label+'-'+randomUUID();
let fixture,opened=false,openAttempted=false,targets=[];
const summary={format:'shipsimple-s07-scan-ui-proof-v1',label,testStorageScope,testRunRootRetained:true,toolchain:qa.evidence,protectedFixtureOnly:true,memoryOnly:false,actualFullApp:true,actualTls:true,realStoreTouched:false,fakeNativeOnly:true,physicalPrintersUsed:false,startedAt:new Date().toISOString()};
const writeNew=(name,text)=>writeFile(artifact(name),text,{flag:'wx'});
async function cli(args,name){let result;try{result=await qa.exec(session,args,{timeout:180000,maxBuffer:32*1024*1024});}catch(error){if(name)try{await writeNew(name+'.log',(error.stdout||'')+(error.stderr||''));}catch(logError){(summary.artifactErrors??=[]).push({name,error:logError.message});}throw error;}
 if(name)await writeNew(name+'.log',result.stdout+result.stderr);if(result.stdout.includes('### Error'))throw Error(result.stdout.slice(0,3000));return result.stdout;
}
const extract=text=>{const match=text.match(/### Result\s*\r?\n([^\r\n]+)/);return match?JSON.parse(match[1]):null;};
function exactChecks(value){const all=value?.checks,controlled=value?.controlledChecks,expected=29,expectedControlled=15;if(value?.passed!==expected||value.failed!==0||!Array.isArray(all)||all.length!==expected||!Array.isArray(controlled)||controlled.length!==expectedControlled||all.some(label=>typeof label!=='string'||!label.trim())||new Set(all).size!==expected||new Set(controlled).size!==expectedControlled||controlled.some(label=>!all.includes(label)))throw Error('Require '+expected+' S07 checks and '+expectedControlled+' distinct controlled labels.');return true;}
const closed=target=>new Promise(resolve=>{const startedAtUTC=new Date().toISOString();if(!Number.isInteger(target.port)||target.port<1||target.port>65535||[4173,4174,4175,4188].includes(target.port)){resolve({...target,closed:false,state:'invalid_target',code:'PORT_NOT_OWNED',startedAtUTC,observedAtUTC:new Date().toISOString(),observer:{kind:'node:net-admission',pid:process.pid,node:process.version},expectedOwner:{kind:'in-process-reviewed-fixture',pid:process.pid,session,root:fixture?.metadata.root,role:target.role},observedOwner:null,ownerAttribution:'Not probed: original fixture target failed admission.'});return;}const socket=net.createConnection({host:'127.0.0.1',port:target.port});let done=false;
 const end=(state,code=null,detail=null)=>{if(done)return;done=true;socket.destroy();resolve({...target,closed:state==='connection_refused',state,code,detail,startedAtUTC,observedAtUTC:new Date().toISOString(),observer:{kind:'node:net',pid:process.pid,node:process.version},expectedOwner:{kind:'in-process-reviewed-fixture',pid:process.pid,session,root:fixture?.metadata.root,role:target.role},observedOwner:null,ownerAttribution:'expected-only; listener PID requires independent OS observation'});};
 socket.setTimeout(1000,()=>end('timeout','TIMEOUT','No definitive connection or refusal before the probe deadline.'));socket.once('connect',()=>end('connected'));socket.once('error',error=>end(error.code==='ECONNREFUSED'?'connection_refused':'socket_error',error.code||null,String(error.message||'').slice(0,256)));
});
try{
 await mkdir(out,{recursive:true});fixture=await createPickupScanS07Fixture();summary.fixture=fixture.metadata;const f=fixture.metadata;
 targets=[...f.nodes.map((node,index)=>({port:Number(new URL(node.origin).port),role:'register-'+(index+1)})),{port:f.tlsPort,role:'shared-tls'},{port:Number(new URL(f.controlOrigin).port),role:'fixture-control'}];
 if(f.memoryOnly||!f.actualTls||f.nodes.length!==3||targets.length!==5||new Set(targets.map(row=>row.port)).size!==5||targets.some(row=>!Number.isInteger(row.port)||row.port<1||row.port>65535||[4173,4174,4175,4188].includes(row.port)))throw Error('Protected isolated three-register fixture and five original nonlive ports required');
 summary.releases=[];for(const node of f.nodes){const value=await fetch(node.origin+'/api/release').then(response=>response.json());if(!value.enforced||!value.release?.build)throw Error('Exact local release readback required');summary.releases.push(value.release);}await confirmDisposableBrowserEvidence(f.isolation);summary.disposableRootConfirmedBeforeBrowser=true;
 openAttempted=true;await cli(['open',f.nodes[0].origin+'/','--browser','chrome'],'open');opened=true;
 const bootstrap=artifact('bootstrap.mjs');await writeNew('bootstrap.mjs','async page=>{page.context().__pickupScanS07='+JSON.stringify(f)+';return {ready:true};}');await cli(['run-code','--filename',bootstrap],'bootstrap');await cli(['run-code','--filename','tests/pickup-scan-s07-flow.mjs'],'flow');summary.browser=extract(await cli(['run-code','async page=>page.context().__pickupScanS07Result'],'result'));if(!summary.browser?.actualTls)throw Error('S07 protected TLS result is missing');exactChecks(summary.browser);
}catch(error){summary.runnerError=error.stack;if(opened)try{summary.browser=extract(await cli(['run-code','async page=>page.context().__pickupScanS07Result'],'incomplete-result'));}catch(readError){summary.resultReadError=readError.stack;}}
finally{
 if(fixture)try{summary.stats=await fixture.status({evidence:true});summary.sourceStable=JSON.stringify(summary.stats.startupSources)===JSON.stringify(summary.stats.currentSources);summary.testsStable=JSON.stringify(summary.stats.startupTests)===JSON.stringify(summary.stats.currentTests);summary.pickupChangesOnly=summary.stats.scenario?.unrelatedOperationPreserved===true;summary.unrelatedPreserved=summary.pickupChangesOnly&&['registerPreserved','businessPreserved','profileFilesPreserved','printerBindingsPreserved','unrelatedPreserved','staffShiftsPreserved','printerSpoolsPreserved'].every(key=>summary.stats[key]===true);}catch(error){summary.statsError=error.stack;}
 if(openAttempted)try{await cli(['close'],'close');summary.browserClosed=true;}catch(error){summary.closeError=error.stack;}
 let stopped=false;if(fixture)try{await fixture.stop();stopped=true;}catch(error){summary.stopError=error.stack;}
 const checks=await Promise.all(targets.map(closed));let rootRemoved=false;if(fixture)try{rootRemoved=await disposableBrowserRootRemoved(fixture.metadata.isolation);}catch(error){summary.rootInspectionError=error.stack;}
 summary.cleanup={exitCode:stopped?0:null,ports:checks,portClosed:checks.length===5&&checks.every(row=>row.closed),ownedResourcesOnly:true,isolation:fixture?.metadata.isolation,rootRemoved};summary.finishedAt=new Date().toISOString();
 try{exactChecks(summary.browser);summary.verified=await verifyBrowserSummary(process.cwd(),summary,{verifyTests:true,requiredTestFiles:['tests/owner-health-canonical240-fixture.mjs','tests/pickup-scan-s07-fixture.mjs','tests/pickup-scan-s07-flow.mjs','tests/pickup-scan-s07-run.mjs']});}catch(error){summary.proofError=error.message;}
 await mkdir(out,{recursive:true});await writeNew('summary.json',JSON.stringify(summary,null,2)+'\n');console.log(JSON.stringify({passed:summary.browser?.passed,controlledPassed:summary.browser?.controlledChecks?.length,failed:summary.browser?.failed,error:summary.browser?.error,sourceStable:summary.sourceStable,testsStable:summary.testsStable,unrelatedPreserved:summary.unrelatedPreserved,cleanup:summary.cleanup,runnerError:summary.runnerError,proofError:summary.proofError}));
}
process.exitCode=summary.runnerError||summary.proofError||summary.statsError||summary.closeError||summary.stopError||summary.rootInspectionError||summary.artifactErrors?.length||!summary.browserClosed||!summary.sourceStable||!summary.testsStable||!summary.unrelatedPreserved||!summary.cleanup.portClosed||!summary.cleanup.rootRemoved||summary.cleanup.exitCode!==0?1:0;
