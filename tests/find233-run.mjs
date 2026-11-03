import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,writeFile} from 'node:fs/promises';
import {connect} from 'node:net';
const run=promisify(execFile),npx='C:/Program Files/nodejs/node_modules/npm/bin/npx-cli.js',label='find233',session=label+'-'+Date.now(),out='output/playwright';
const fixture=spawn(process.execPath,['tests/find233-server.mjs'],{windowsHide:true,stdio:['ignore','pipe','pipe']}),summary={memoryOnly:true,actualFullApp:true,actualTls:true,realStoreTouched:false,startedAt:new Date().toISOString()};
let stdout='',stderr='',metadata,opened=false;fixture.stdout.on('data',b=>stdout+=b);fixture.stderr.on('data',b=>stderr+=b);await mkdir(out,{recursive:true});
const pause=ms=>new Promise(r=>setTimeout(r,ms)),extract=raw=>{const match=raw.match(/### Result\s*\r?\n([^\r\n]+)/);return match?JSON.parse(match[1]):null;};
const portOpen=origin=>new Promise(resolve=>{const socket=connect({host:'127.0.0.1',port:Number(new URL(origin).port)});let done=false;const finish=value=>{if(done)return;done=true;socket.destroy();resolve(value);};socket.once('connect',()=>finish(true));socket.once('error',()=>finish(false));socket.setTimeout(1000,()=>finish(true));});
async function cli(args,name){let result;try{result=await run(process.execPath,[npx,'--yes','--package','@playwright/cli','playwright-cli','--session',session,...args],{windowsHide:true,timeout:180000,maxBuffer:30*1024*1024});}catch(error){if(!error.stdout)throw error;result={stdout:error.stdout,stderr:error.stderr||''};}if(name)await writeFile(out+'/'+label+'-'+name+'.log',result.stdout+result.stderr);return result.stdout;}
try{
 for(let i=0;i<300&&!stdout.includes('\n');i++){if(fixture.exitCode!==null)throw Error(stderr);await pause(100);}metadata=JSON.parse(stdout.split('\n')[0]);
 if(!metadata.memoryOnly||!metadata.actualFullApp||!metadata.actualTls||metadata.fixedTrustedFixtureIdentities||metadata.nodes.length!==3||metadata.nodes.some(n=>[4173,4174,4175].includes(Number(new URL(n.origin).port))))throw Error('Disposable three-node paired TLS app required');summary.fixture=metadata;
 await cli(['open',metadata.nodes[0].origin+'/','--browser','chrome','--headed'],'open');opened=true;await cli(['snapshot'],'initial-snapshot');
 const bootstrap=out+'/'+label+'-bootstrap.mjs';await writeFile(bootstrap,'async page=>{page.context().__find233Fixture='+JSON.stringify(metadata)+';return {ready:true};}');await cli(['run-code','--filename',bootstrap],'bootstrap');
 const raw=await cli(['run-code','--filename','tests/find233-flow.mjs'],'flow');summary.browser=extract(await cli(['run-code','async page=>page.context().__find233Result'],'result'));if(raw.includes('### Error'))throw Error(raw.slice(0,2000));if(!summary.browser?.actualTls||!Number.isSafeInteger(summary.browser.passed)||summary.browser.passed<30)throw Error('Full three-register browser result missing');
}catch(error){summary.runnerError=error.stack;}
finally{
 if(metadata)try{summary.stats=await fetch(metadata.controlOrigin+'/status').then(r=>r.json());summary.sourceStable=JSON.stringify(summary.stats.startupSources)===JSON.stringify(summary.stats.currentSources);summary.unrelatedPreserved=summary.stats.unrelatedPreserved;summary.businessPreserved=JSON.stringify(summary.stats.baseline)===JSON.stringify(summary.stats.preserved);summary.noHardwareSideEffects=summary.stats.network.spools.length===0;}catch(error){summary.statsError=error.stack;}
 if(opened)try{await cli(['close'],'close');summary.browserClosed=true;}catch{}
 if(metadata)try{await fetch(metadata.controlOrigin+'/shutdown',{method:'POST'});}catch{}
 for(let i=0;i<60&&fixture.exitCode===null;i++)await pause(100);if(fixture.exitCode===null)fixture.kill();
 const portsClosed=[];if(metadata)for(const origin of [...metadata.nodes.map(n=>n.origin),metadata.controlOrigin,metadata.commonControlOrigin,'https://127.0.0.1:'+metadata.tlsPort])portsClosed.push(!await portOpen(origin));
 summary.cleanup={pid:fixture.pid,exitCode:fixture.exitCode,portsClosed,allPortsClosed:portsClosed.every(Boolean),ownedResourcesOnly:true};summary.finishedAt=new Date().toISOString();await writeFile(out+'/'+label+'-summary.json',JSON.stringify(summary,null,2));
 console.log(JSON.stringify({passed:summary.browser?.passed,ordinary:summary.browser?.ordinaryPassed,controlled:summary.browser?.controlledPassed,failed:summary.browser?.failed,error:summary.browser?.error,sourceStable:summary.sourceStable,unrelatedPreserved:summary.unrelatedPreserved,businessPreserved:summary.businessPreserved,noHardwareSideEffects:summary.noHardwareSideEffects,cleanup:summary.cleanup,runnerError:summary.runnerError,statsError:summary.statsError}));
}
process.exitCode=summary.runnerError||summary.browser?.failed||!summary.browser?.extraContextsClosed||!summary.browserClosed||!summary.sourceStable||!summary.unrelatedPreserved||!summary.businessPreserved||!summary.noHardwareSideEffects||!summary.cleanup.allPortsClosed?1:0;
