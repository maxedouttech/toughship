// Actual-app, memory-only visual audit. Start only through the central test wrapper.
import {createQaRunner} from '../scripts/qa/runner.mjs';
const qaToolchain=await createQaRunner(import.meta.url);
import {spawn} from 'node:child_process';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import net from 'node:net';

const label=process.env.TIDINESS241_LABEL||'tidiness241',session=label+'-'+Date.now(),out='output/playwright';
if(!/^[A-Za-z0-9_-]{1,100}$/.test(label))throw Error('Choose a bounded, literal audit label');
const observe=process.env.SHIPSIMPLE_QA_TIDY_MODE==='observe';
const testPaths=['tests/tidiness241-run.mjs','tests/tidiness241-flow.mjs','tests/audit270-owner-server.mjs'];
const hashes=async()=>Object.fromEntries(await Promise.all(testPaths.map(async name=>[name,createHash('sha256').update(await readFile(name)).digest('hex')])));
const startupTests=await hashes(),summary={toolchain:qaToolchain.evidence,memoryOnly:true,realStoreTouched:false,actualFullApp:true,observationOnly:observe,softwareQualificationEligible:!observe,flowDeadlineMs:300000,startedAt:new Date().toISOString()};
await mkdir(out,{recursive:true});
const fixture=spawn(process.execPath,['tests/audit270-owner-server.mjs'],{windowsHide:true,stdio:['ignore','pipe','pipe']});
let stdout='',stderr='',metadata,opened=false;
fixture.stdout.on('data',b=>stdout+=b);fixture.stderr.on('data',b=>stderr+=b);
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const extract=raw=>{const m=raw.match(/### Result\s*\r?\n([^\r\n]+)/);return m?JSON.parse(m[1]):null;};
async function cli(args,name){
 const value=await qaToolchain.exec(session,args,{windowsHide:true,timeout:name==='flow'?300000:180000,maxBuffer:30*1024*1024});
 if(name)await writeFile(out+'/'+label+'-'+name+'.log',value.stdout+value.stderr);
 if(value.stdout.includes('### Error'))throw Error('Owned browser command failed: '+name);
 return value.stdout;
}
async function closedPort(port){
 return new Promise((resolve,reject)=>{
  const socket=net.createConnection({host:'127.0.0.1',port});
  socket.once('connect',()=>{socket.destroy();resolve(false);});
  socket.once('error',error=>error.code==='ECONNREFUSED'?resolve(true):reject(error));
  socket.setTimeout(1500,()=>{socket.destroy();reject(Error('Owned fixture closure probe timed out'));});
 });
}
try{
 for(let i=0;i<200&&!stdout.includes('\n');i++){
  if(fixture.exitCode!==null)throw Error('Owned memory fixture exited before metadata: '+stderr);
  await pause(100);
 }
 metadata=JSON.parse(stdout.split('\n')[0]);
 if(!metadata.memoryOnly||!metadata.actualFullApp||!metadata.requireStaffIdentity||metadata.pid!==fixture.pid||!Number.isSafeInteger(metadata.port)||metadata.port<1||metadata.port>65535||[4173,4174,4175].includes(metadata.port)||metadata.origin!=='http://127.0.0.1:'+metadata.port)throw Error('Strict owned synthetic fixture required');
 summary.fixture=metadata;
 await cli(['open',metadata.origin+'/','--browser','chrome','--headed'],'open');opened=true;
 await cli(['snapshot'],'initial-snapshot');
 const bootstrap=out+'/'+label+'-bootstrap.mjs';
 await writeFile(bootstrap,'async page=>{page.context().__tidiness241Fixture='+JSON.stringify({...metadata,observe,label})+';return {ready:true};}');
 await cli(['run-code','--filename',bootstrap],'bootstrap');
 await cli(['run-code','--filename','tests/tidiness241-flow.mjs'],'flow');
 summary.browser=extract(await cli(['run-code','async page=>page.context().__tidiness241Result'],'result'));
 if(!summary.browser?.actualFullApp||!Number.isSafeInteger(summary.browser.passed)||summary.browser.passed<1||summary.browser.observationOnly!==observe)throw Error('The complete actual-app audit result was not returned');
}catch(error){summary.runnerError=error.stack;}
finally{
 if(metadata)try{
  summary.stats=await fetch(metadata.origin+'/api/audit270-owner/status').then(r=>r.json());
  summary.stats.startupTests=startupTests;summary.stats.currentTests=await hashes();
  summary.sourceStable=JSON.stringify(summary.stats.startupSources)===JSON.stringify(summary.stats.currentSources)&&JSON.stringify(startupTests)===JSON.stringify(summary.stats.currentTests);
  summary.unrelatedPreserved=JSON.stringify(summary.stats.original)===JSON.stringify(summary.stats.preserved);
 }catch(error){summary.statsError=error.message;}
 if(opened)try{await cli(['close'],'close');summary.browserClosed=true;}catch(error){summary.browserCloseError=error.message;}
 if(metadata)try{await fetch(metadata.origin+'/api/audit270-owner/shutdown',{method:'POST'});}catch(error){summary.shutdownRequestError=error.message;}
 for(let i=0;i<40&&fixture.exitCode===null;i++)await pause(100);
 // Only this original owned child handle can be stopped. A forced stop never qualifies.
 if(fixture.exitCode===null){summary.forcedOwnedStop=true;fixture.kill();for(let i=0;i<20&&fixture.exitCode===null;i++)await pause(100);}
 let portClosed=false;
 if(metadata)try{portClosed=await closedPort(metadata.port);}catch(error){summary.closureProbeError=error.message;}
 summary.cleanup={pid:fixture.pid,exitCode:fixture.exitCode,portClosed,ownedResourcesOnly:true};
 summary.finishedAt=new Date().toISOString();
 await writeFile(out+'/'+label+'-summary.json',JSON.stringify(summary,null,2));
 console.log(JSON.stringify({observationOnly:observe,softwareQualificationEligible:!observe,passed:summary.browser?.passed,failed:summary.browser?.failed,findings:summary.browser?.findings?.length,coverage:summary.browser?.coverage?.length,sourceStable:summary.sourceStable,unrelatedPreserved:summary.unrelatedPreserved,browserClosed:summary.browserClosed,cleanup:summary.cleanup,runnerError:summary.runnerError}));
}
process.exitCode=summary.runnerError||summary.statsError||summary.browser?.failed||!summary.sourceStable||!summary.unrelatedPreserved||!summary.browserClosed||summary.forcedOwnedStop||summary.cleanup.exitCode!==0||!summary.cleanup.portClosed?1:0;
