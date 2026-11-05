import {createQaRunner} from '../scripts/qa/runner.mjs';
const qa=await createQaRunner(import.meta.url);
import {createMultiRegister233Fixture} from './multi-register233-fixture.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import {connect} from 'node:net';
import {testHashes} from '../scripts/release/release-proof.mjs';
const out='output/playwright',label=process.env.SHIPSIMPLE_QA_STAFF_PROMPT_LABEL||'staff-prompt-refresh2402',session=label+'-'+Date.now(),summary={toolchain:qa.evidence,actualFullApp:true,actualTls:true,memoryOnly:true,realStoreTouched:false,startedAt:new Date().toISOString()};
if(!/^[A-Za-z0-9_-]{1,64}$/.test(label))throw Error('Use an owned test label.');
const extract=raw=>{const match=raw.match(/### Result\s*\r?\n([^\r\n]+)/);return match?JSON.parse(match[1]):null;};
let fixture,opened=false;await mkdir(out,{recursive:true});const testsBefore=await testHashes(process.cwd());
async function command(args,name){const result=await qa.exec(session,args,{windowsHide:true,timeout:180000,maxBuffer:20*1024*1024});if(name)await writeFile(out+'/'+label+'-'+name+'.log',result.stdout+result.stderr);if(result.stdout.includes('### Error'))throw Error(result.stdout.slice(0,2000));return result.stdout;}
const portClosed=origin=>new Promise(resolve=>{const socket=connect({host:'127.0.0.1',port:Number(new URL(origin).port)});let done=false;const end=value=>{if(done)return;done=true;socket.destroy();resolve(value);};socket.once('connect',()=>end(false));socket.once('error',error=>end(error.code==='ECONNREFUSED'));socket.setTimeout(1000,()=>end(false));});
try{
 fixture=await createMultiRegister233Fixture({enforceRelease:true});summary.fixture=fixture.metadata;const before=await fixture.status();summary.initial={stations:before.stations,spools:before.network.spools};
 await command(['open',fixture.metadata.nodes[2].origin+'/','--browser','chrome'],'open');opened=true;
 const bootstrap=out+'/'+label+'-bootstrap.mjs';await writeFile(bootstrap,'async page=>{page.context().__staffPromptFixture='+JSON.stringify(fixture.metadata)+';return {ready:true};}');
 await command(['run-code','--filename',bootstrap],'bootstrap');await command(['run-code','--filename','tests/staff-prompt-refresh2402-flow.mjs'],'flow');summary.browser=extract(await command(['run-code','async page=>page.context().__staffPromptResult'],'result'));
}catch(error){summary.runnerError=error.stack;}
finally{
 if(fixture)try{summary.stats=await fixture.status();summary.stats.startupTests=Object.fromEntries(testsBefore.map(row=>[row.path,row.sha256]));summary.stats.currentTests=Object.fromEntries((await testHashes(process.cwd())).map(row=>[row.path,row.sha256]));summary.sourceStable=JSON.stringify(summary.stats.startupSources)===JSON.stringify(summary.stats.currentSources);summary.testsStable=JSON.stringify(summary.stats.startupTests)===JSON.stringify(summary.stats.currentTests);summary.unrelatedPreserved=summary.stats.unrelatedPreserved&&summary.stats.storePreserved;summary.devicePreserved=JSON.stringify(summary.initial.stations)===JSON.stringify(summary.stats.stations)&&JSON.stringify(summary.initial.spools)===JSON.stringify(summary.stats.network.spools)&&summary.stats.network.spools.length===0;}catch(error){summary.statsError=error.stack;}
 if(opened)try{await command(['close'],'close');summary.browserClosed=true;}catch(error){summary.closeError=error.stack;}
 if(fixture){await fixture.stop();const ports=[];for(const origin of [...fixture.metadata.nodes.map(row=>row.origin),fixture.metadata.controlOrigin,'https://127.0.0.1:'+fixture.metadata.tlsPort])ports.push({origin,closed:await portClosed(origin),tcpProbe:true});summary.cleanup={ownedResourcesOnly:true,exitCode:0,allPortsClosed:ports.every(row=>row.closed),ports};}
 summary.finishedAt=new Date().toISOString();await writeFile(out+'/'+label+'-summary.json',JSON.stringify(summary,null,2));console.log(JSON.stringify({passed:summary.browser?.passed,failed:summary.browser?.failed,error:summary.browser?.error,runnerError:summary.runnerError,sourceStable:summary.sourceStable,testsStable:summary.testsStable,unrelatedPreserved:summary.unrelatedPreserved,devicePreserved:summary.devicePreserved,browserClosed:summary.browserClosed,cleanup:summary.cleanup}));
}
process.exitCode=summary.runnerError||summary.browser?.failed||!summary.sourceStable||!summary.testsStable||!summary.unrelatedPreserved||!summary.devicePreserved||!summary.browserClosed||!summary.cleanup?.allPortsClosed?1:0;
