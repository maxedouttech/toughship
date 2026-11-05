import {createQaRunner} from '../scripts/qa/runner.mjs';
const qa=await createQaRunner(import.meta.url);
import {createMultiRegister233Fixture} from './multi-register233-fixture.mjs';
import {mkdir,writeFile,readdir} from 'node:fs/promises';
import {connect} from 'node:net';
import {testHashes} from '../scripts/release/release-proof.mjs';
const out='output/playwright',label=process.env.SHIPSIMPLE_QA_CASH_CALCULATOR_LABEL||'cash-calculator-r08',session=label+'-'+Date.now(),summary={toolchain:qa.evidence,actualFullApp:true,actualTls:true,memoryOnly:true,realStoreTouched:false,startedAt:new Date().toISOString()};
if(!/^[A-Za-z0-9_-]{1,64}$/.test(label))throw Error('Use a fresh owned calculator proof label.');
const summaryPath=out+'/'+label+'-summary.json',extract=raw=>{const match=raw.match(/### Result\s*\r?\n([^\r\n]+)/);return match?JSON.parse(match[1]):null;};
await mkdir(out,{recursive:true});if((await readdir(out)).some(name=>name.startsWith(label+'-')))throw Error('That calculator proof label already has output. Keep it and choose a fresh label.');
const testsBefore=await testHashes(process.cwd());let fixture,opened=false;
async function command(args,name){const result=await qa.exec(session,args,{windowsHide:true,timeout:180000,maxBuffer:20*1024*1024});if(name)await writeFile(out+'/'+label+'-'+name+'.log',result.stdout+result.stderr,{flag:'wx'});if(result.stdout.includes('### Error'))throw Error(result.stdout.slice(0,2000));return result.stdout;}
const portClosed=origin=>new Promise(resolve=>{const socket=connect({host:'127.0.0.1',port:Number(new URL(origin).port)});let done=false;const end=value=>{if(done)return;done=true;socket.destroy();resolve(value);};socket.once('connect',()=>end(false));socket.once('error',error=>end(error.code==='ECONNREFUSED'));socket.setTimeout(1000,()=>end(false));});
try{
 fixture=await createMultiRegister233Fixture({enforceRelease:true});summary.fixture=fixture.metadata;
 await fixture.request(1,'/api/register/till/open',{requestId:crypto.randomUUID(),openingCashCents:2500,note:'SYNTHETIC other drawer control'});summary.otherDrawerBefore=(await fixture.request(1,'/api/register/till')).current;
 const before=await fixture.status();summary.initial={stations:before.stations,spools:before.network.spools};
 await command(['open',fixture.metadata.nodes[2].origin+'/','--browser','chrome'],'open');opened=true;
 const bootstrap=out+'/'+label+'-bootstrap.mjs';await writeFile(bootstrap,'async page=>{page.context().__cashCalculatorFixture='+JSON.stringify(fixture.metadata)+';page.context().__cashCalculatorLabel='+JSON.stringify(label)+';return {ready:true};}',{flag:'wx'});
 await command(['run-code','--filename',bootstrap],'bootstrap');await command(['run-code','--filename','tests/cash-calculator-r08-flow.mjs'],'flow');summary.browser=extract(await command(['run-code','async page=>page.context().__cashCalculatorResult'],'result'));
}catch(error){summary.runnerError=error.stack;}
finally{
 if(fixture)try{summary.otherDrawerAfter=(await fixture.request(1,'/api/register/till')).current;summary.otherDrawerPreserved=JSON.stringify(summary.otherDrawerBefore)===JSON.stringify(summary.otherDrawerAfter);summary.stats=await fixture.status();summary.stats.startupTests=Object.fromEntries(testsBefore.map(row=>[row.path,row.sha256]));summary.stats.currentTests=Object.fromEntries((await testHashes(process.cwd())).map(row=>[row.path,row.sha256]));summary.sourceStable=JSON.stringify(summary.stats.startupSources)===JSON.stringify(summary.stats.currentSources);summary.testsStable=JSON.stringify(summary.stats.startupTests)===JSON.stringify(summary.stats.currentTests);summary.unrelatedPreserved=summary.stats.unrelatedPreserved&&summary.stats.storePreserved;summary.devicePreserved=JSON.stringify(summary.initial.stations)===JSON.stringify(summary.stats.stations)&&JSON.stringify(summary.initial.spools)===JSON.stringify(summary.stats.network.spools)&&summary.stats.network.spools.length===0;}catch(error){summary.statsError=error.stack;}
 if(opened)try{await command(['close'],'close');summary.browserClosed=true;}catch(error){summary.closeError=error.stack;}
 if(fixture){await fixture.stop();const ports=[];for(const origin of [...fixture.metadata.nodes.map(row=>row.origin),fixture.metadata.controlOrigin,'https://127.0.0.1:'+fixture.metadata.tlsPort])ports.push({origin,closed:await portClosed(origin),tcpProbe:true});summary.cleanup={ownedResourcesOnly:true,exitCode:0,allPortsClosed:ports.every(row=>row.closed),ports};}
 summary.finishedAt=new Date().toISOString();await writeFile(summaryPath,JSON.stringify(summary,null,2),{flag:'wx'});console.log(JSON.stringify({passed:summary.browser?.passed,failed:summary.browser?.failed,error:summary.browser?.error,runnerError:summary.runnerError,sourceStable:summary.sourceStable,testsStable:summary.testsStable,unrelatedPreserved:summary.unrelatedPreserved,otherDrawerPreserved:summary.otherDrawerPreserved,devicePreserved:summary.devicePreserved,browserClosed:summary.browserClosed,cleanup:summary.cleanup}));
}
process.exitCode=summary.runnerError||summary.browser?.failed||!summary.sourceStable||!summary.testsStable||!summary.unrelatedPreserved||!summary.otherDrawerPreserved||!summary.devicePreserved||!summary.browserClosed||!summary.cleanup?.allPortsClosed?1:0;
