// Actual native-dialog lifecycle regression; fixture records and hardware are synthetic.
import {createQaRunner} from '../scripts/qa/runner.mjs';
const qaToolchain=await createQaRunner(import.meta.url);
import {spawn} from 'node:child_process';
import net from 'node:net';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';

const label=process.env.DIALOG_REOPEN241_LABEL||'dialog-reopen241';
if(!/^[A-Za-z0-9_-]{1,100}$/.test(label))throw Error('Use a bounded literal regression label');
const before=process.env.SHIPSIMPLE_QA_DIALOG_REOPEN_MODE==='before',out='output/playwright',session=label+'-'+Date.now();
const testFiles=['tests/dialog-reopen241-run.mjs','tests/dialog-reopen241-flow.mjs','tests/private-staff-retail-p1-browser-server.mjs','tests/staff-permissions-r07-browser-server.mjs'];
const hashes=async()=>Object.fromEntries(await Promise.all(testFiles.map(async name=>[name,createHash('sha256').update(await readFile(name)).digest('hex')])));
const startupTests=await hashes(),summary={toolchain:qaToolchain.evidence,memoryOnly:true,realStoreTouched:false,actualFullApp:true,observationOnly:before,softwareQualificationEligible:!before,startedAt:new Date().toISOString()};
await mkdir(out,{recursive:true});
const fixture=spawn(process.execPath,['tests/private-staff-retail-p1-browser-server.mjs'],{windowsHide:true,stdio:['ignore','pipe','pipe']});
let stdout='',stderr='',metadata,opened=false,initial;
fixture.stdout.on('data',value=>stdout+=value);fixture.stderr.on('data',value=>stderr+=value);
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function cli(args,name){const value=await qaToolchain.exec(session,args,{windowsHide:true,timeout:180000,maxBuffer:20*1024*1024});await writeFile(out+'/'+label+'-'+name+'.log',value.stdout+value.stderr);if(value.stdout.includes('### Error'))throw Error('Owned browser command failed: '+name);return value.stdout;}
function checkPorts(ports){return Promise.all(ports.map(port=>new Promise(resolve=>{const socket=net.createConnection({host:'127.0.0.1',port});let settled=false;const done=value=>{if(settled)return;settled=true;socket.destroy();resolve(value);};socket.setTimeout(1500,()=>done(false));socket.once('connect',()=>done(false));socket.once('error',error=>done(error.code==='ECONNREFUSED'));})));}
try{
 for(let i=0;i<200&&!stdout.includes('\n');i++){if(fixture.exitCode!==null)throw Error('Owned fixture exited: '+stderr);await pause(100);}
 metadata=JSON.parse(stdout.split('\n')[0]);
 if(!metadata.memoryOnly||!metadata.actualFullApp||!metadata.actualTls||metadata.realStoreTouched!==false||!metadata.requireStaffIdentity||metadata.nodes.length!==3||metadata.nodes.some(row=>[4173,4174,4175].includes(Number(new URL(row.origin).port))))throw Error('The original isolated three-register TLS fixture is required');
 summary.fixture=metadata;initial=await fetch(metadata.controlOrigin+'/').then(response=>response.json());
 if(!Array.isArray(initial.network?.spools)||!Array.isArray(initial.network?.firewalls))throw Error('Original hardware-effect evidence is required');
 if(!Array.isArray(initial.sales?.sales))throw Error('Original financial receipt evidence is required');
 summary.initialHardware={spools:initial.network.spools,firewalls:initial.network.firewalls};
 await cli(['open',metadata.nodes[0].origin+'/','--browser','chrome'],'open');opened=true;await cli(['snapshot'],'snapshot');
 const bootstrap=out+'/'+label+'-bootstrap.mjs';await writeFile(bootstrap,'async page=>{page.context().__dialogReopen241Fixture='+JSON.stringify({...metadata,before,label})+';return {ready:true};}');
 await cli(['run-code','--filename',bootstrap],'bootstrap');await cli(['run-code','--filename','tests/dialog-reopen241-flow.mjs'],'flow');
 const raw=await cli(['run-code','async page=>page.context().__dialogReopen241Result'],'result'),match=raw.match(/### Result\s*\r?\n([^\r\n]+)/);
 summary.browser=match?JSON.parse(match[1]):null;
 if(!summary.browser?.actualFullApp||summary.browser.failed||summary.browser.passed!==39||summary.browser.checks.length!==39)throw Error('The complete thirty-nine-check dialog lifecycle regression did not pass');
}catch(error){summary.runnerError=error.stack;}
finally{
 if(opened)try{
  if(!summary.browser){const raw=await cli(['run-code','async page=>page.context().__dialogReopen241Result'],'failure-result'),match=raw.match(/### Result\s*\r?\n([^\r\n]+)/);summary.browser=match?JSON.parse(match[1]):null;}
  await cli(['close'],'close');summary.browserClosed=true;
 }catch(error){summary.browserCloseError=error.message;}
 if(metadata)try{
  const current=await fetch(metadata.controlOrigin+'/').then(response=>response.json());summary.stats=await fetch(metadata.controlOrigin+'/release-evidence').then(response=>response.json());
  if(!Array.isArray(current.sales?.sales))throw Error('Current financial receipt evidence is required');
  summary.stats.startupTests=startupTests;summary.stats.currentTests=await hashes();
  summary.sourceStable=JSON.stringify(summary.stats.startupSources)===JSON.stringify(summary.stats.currentSources)&&JSON.stringify(startupTests)===JSON.stringify(summary.stats.currentTests);
  summary.unrelatedCartPreserved=current.unrelatedPreserved===true;summary.businessPreserved=summary.stats.businessPreserved===true&&summary.unrelatedCartPreserved;
  summary.hardwareAfter={spools:current.network?.spools,firewalls:current.network?.firewalls};summary.hardwarePreserved=JSON.stringify(summary.initialHardware)===JSON.stringify(summary.hardwareAfter);
  summary.financialPreserved=!!initial&&JSON.stringify(initial.sales.sales)===JSON.stringify(current.sales.sales);
 }catch(error){summary.statsError=error.message;}
 if(metadata)try{await fetch(metadata.controlOrigin+'/shutdown');}catch(error){summary.shutdownRequestError=error.message;}
 for(let i=0;i<40&&fixture.exitCode===null;i++)await pause(100);
 if(fixture.exitCode===null){summary.forcedOwnedStop=true;fixture.kill();for(let i=0;i<20&&fixture.exitCode===null;i++)await pause(100);}
 const ports=metadata?[...metadata.nodes.map(row=>Number(new URL(row.origin).port)),metadata.tlsPort,Number(new URL(metadata.controlOrigin).port)]:[],closed=await checkPorts(ports);
 summary.cleanup={pid:fixture.pid,exitCode:fixture.exitCode,portsClosed:ports.length===5&&closed.every(Boolean),ownedResourcesOnly:true};summary.finishedAt=new Date().toISOString();
 await writeFile(out+'/'+label+'-summary.json',JSON.stringify(summary,null,2));
 console.log(JSON.stringify({observationOnly:before,passed:summary.browser?.passed,failed:summary.browser?.failed,sourceStable:summary.sourceStable,businessPreserved:summary.businessPreserved,hardwarePreserved:summary.hardwarePreserved,financialPreserved:summary.financialPreserved,browserClosed:summary.browserClosed,cleanup:summary.cleanup,runnerError:summary.runnerError,statsError:summary.statsError}));
}
process.exitCode=summary.runnerError||summary.statsError||summary.browser?.failed||!summary.browserClosed||!summary.sourceStable||!summary.businessPreserved||!summary.hardwarePreserved||!summary.financialPreserved||summary.forcedOwnedStop||summary.cleanup.exitCode!==0||!summary.cleanup.portsClosed?1:0;
