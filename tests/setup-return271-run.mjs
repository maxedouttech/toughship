import {createQaRunner} from '../scripts/qa/runner.mjs';
import {testChildEnvironment,testNodeArguments} from '../lib/test-storage-scope.mjs';
const qaToolchain=await createQaRunner(import.meta.url);
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,writeFile,rm,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
const run=promisify(execFile),mode=process.env.SETUP_RETURN271_MODE||'after',label=process.env.SETUP_RETURN271_LABEL||'setup-return271',session=label+'-'+Date.now(),out='output/playwright',runtime=process.env.SETUP_RETURN271_APP_ROOT?path.join(process.env.SETUP_RETURN271_APP_ROOT,'runtime/node.exe'):process.execPath;
const fixture=spawn(runtime,testNodeArguments(['tests/setup-return271-server.mjs']),{env:testChildEnvironment(),windowsHide:true,stdio:['ignore','pipe','pipe']}),summary={toolchain:qaToolchain.evidence,actualFullApp:true,diskProtected:true,realStoreTouched:false,startedAt:new Date().toISOString()};let stdout='',stderr='',metadata,opened=false;fixture.stdout.on('data',b=>stdout+=b);fixture.stderr.on('data',b=>stderr+=b);await mkdir(out,{recursive:true});
const pause=ms=>new Promise(r=>setTimeout(r,ms)),extract=raw=>{const m=raw.match(/### Result\s*\r?\n([^\r\n]+)/);return m?JSON.parse(m[1]):null;};
async function cli(args,name){let result;try{result=await qaToolchain.exec(session,args,{windowsHide:true,timeout:240000,maxBuffer:30*1024*1024});}catch(error){if(!error.stdout)throw error;result={stdout:error.stdout,stderr:error.stderr||''};}if(name)await writeFile(out+'/'+label+'-'+name+'.log',result.stdout+result.stderr);return result.stdout;}
try{
 for(let i=0;i<450&&!stdout.includes('\n');i++){if(fixture.exitCode!==null)throw Error(stderr);await pause(100);}metadata=JSON.parse(stdout.split('\n')[0]);
 if(!metadata.diskProtected||!metadata.defaultStaffPolicy||metadata.nodes.some(n=>[4173,4174,4175].includes(n.port)||!n.freshProof.directoryAbsentBeforeBoot||n.freshProof.staffSeeded||n.freshProof.ownerSeeded||n.freshProof.identityPolicyOverridden||n.freshProof.customApi))throw Error('A genuinely empty production disk bootstrap is required.');
 metadata.mode=mode;summary.fixture=metadata;await cli(['open',metadata.nodes[0].origin+'/','--browser','chrome','--headed'],'open');opened=true;await cli(['snapshot'],'initial-snapshot');
 const bootstrap=out+'/'+label+'-bootstrap.mjs';await writeFile(bootstrap,'async page=>{page.context().__setupReturn271Fixture='+JSON.stringify(metadata)+';return {ready:true};}');await cli(['run-code','--filename',bootstrap],'bootstrap');
 const raw=await cli(['run-code','--filename',process.env.SETUP_RETURN271_FLOW||'tests/setup-return271-flow.mjs'],'flow');summary.browser=extract(await cli(['run-code','async page=>page.context().__setupReturn271Result'],'result'));
 if(raw.includes('### Error')||!summary.browser?.actualFullApp||summary.browser?.passed<(metadata?.mode==='before'?3:metadata?.mode==='printerreturn'?6:30)||summary.browser?.failed)throw Error(summary.browser?.error||raw.slice(0,1000));
}catch(error){summary.runnerError=error.stack;}
finally{
 if(metadata)try{summary.stats=await Promise.all(metadata.nodes.map(n=>fetch(n.origin+'/api/setup-return271/status').then(r=>r.json())));summary.sourceStable=summary.stats.every(row=>JSON.stringify(row.startupSources)===JSON.stringify(row.currentSources));summary.noOutsideEffects=summary.stats.every(row=>Object.entries(row.counts).every(([key,n])=>key==='printers'?Number.isSafeInteger(n)&&n>=0:key==='prints'&&metadata.controlledPrinter?n===1:n===0));}catch(error){summary.statsError=error.message;}
 if(opened)try{await cli(['close'],'close');summary.browserClosed=true;}catch{}
 if(metadata)try{await fetch(metadata.nodes[0].origin+'/api/setup-return271/shutdown',{method:'POST'});}catch{}
 for(let i=0;i<70&&fixture.exitCode===null;i++)await pause(100);if(fixture.exitCode===null)fixture.kill();await pause(250);
 const portsClosed=metadata?(await Promise.all(metadata.nodes.map(async n=>{try{await fetch(n.origin+'/api/health',{signal:AbortSignal.timeout(800)});return false;}catch{return true;}}))).every(Boolean):false;
 let ownedDataRemoved=false;if(metadata&&portsClosed){const actual=await realpath(metadata.root),parent=await realpath(tmpdir());if(path.dirname(actual).toLowerCase()!==parent.toLowerCase()||!path.basename(actual).startsWith('ShipSimple-setup-return271-'))throw Error('Refusing to remove an unverified directory.');await rm(actual,{recursive:true,force:true});ownedDataRemoved=true;}
 summary.cleanup={pid:fixture.pid,exitCode:fixture.exitCode,portsClosed,ownedDataRemoved,ownedResourcesOnly:true};summary.finishedAt=new Date().toISOString();await writeFile(out+'/'+label+'-summary.json',JSON.stringify(summary,null,2));console.log(JSON.stringify({passed:summary.browser?.passed,failed:summary.browser?.failed,error:summary.browser?.error,sourceStable:summary.sourceStable,noOutsideEffects:summary.noOutsideEffects,cleanup:summary.cleanup,runnerError:summary.runnerError}));
}
process.exitCode=summary.runnerError||!summary.browser?.actualFullApp||summary.browser?.failed||summary.browser?.passed<(metadata?.mode==='before'?3:metadata?.mode==='printerreturn'?6:30)||summary.browser?.errors?.length||!summary.sourceStable||!summary.noOutsideEffects||!summary.cleanup.portsClosed||!summary.cleanup.ownedDataRemoved?1:0;
