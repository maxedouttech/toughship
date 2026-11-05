import {mkdir,writeFile,readdir} from 'node:fs/promises';
import {connect} from 'node:net';
import {createQaRunner} from '../scripts/qa/runner.mjs';
import {testHashes,verifyBrowserSummary} from '../scripts/release/release-proof.mjs';
import {createComparisonBrowserFixture} from './retail-comparison-e13-browser-fixture.mjs';

// Literal finite healthy definitions. Environment names evidence, never cases.
const profiles=Object.freeze([
 {name:'public',kind:'public-app',expected:21},
 {name:'privacy',kind:'actual-app-controlled-private-view',expected:16},
 {name:'urls',kind:'actual-app-controlled-private-url-lifecycle',expected:13}
]);
const out='output/playwright',label=process.env.SHIPSIMPLE_QA_COMPARISON_LABEL||'retail-comparison-e13';
if(!/^[A-Za-z0-9_-]{1,40}$/.test(label))throw Error('Use a bounded owned comparison run label.');
await mkdir(out,{recursive:true});if((await readdir(out)).some(name=>name.startsWith(label+'-')))throw Error('Keep all prior evidence; choose a new reviewed label before another authorized execution.');
const qa=await createQaRunner(import.meta.url),testsBefore=await testHashes(process.cwd()),testMap=rows=>Object.fromEntries(rows.map(row=>[row.path,row.sha256]));
const summary={toolchain:qa.evidence,actualFullApp:true,actualTls:true,memoryOnly:true,realStoreTouched:false,startedAt:new Date().toISOString(),expectedProfiles:3,expectedAssertions:50,profileDefinitions:profiles.map(({name,kind,expected})=>({name,kind,expectedAssertions:expected})),profiles:[],browser:{passed:0,failed:0,checks:[],controlledPassed:0,controlledChecks:[],errors:[],blocked:[]}};
const extract=raw=>{const found=raw.match(/### Result\s*\r?\n([^\r\n]+)/);return found?JSON.parse(found[1]):null;};
// The five fixture servers belong to this process. expectedOwnerPid records
// that original owner, not an assertion about a new listener on a reused port.
const probePort=origin=>new Promise(resolve=>{
 let socket,port=null,done=false;
 const finish=(state,reason)=>{if(done)return;done=true;socket?.destroy();resolve({origin,host:'127.0.0.1',port,state,reason,closed:state==='closed',tcpProbe:true,observerPid:process.pid,expectedOwnerPid:process.pid,observedAt:new Date().toISOString()});};
 try{port=Number(new URL(origin).port);if(!Number.isInteger(port)||port<1||port>65535||[4173,4174,4175,4188].includes(port)){finish('unknown','INVALID_PORT');return;}socket=connect({host:'127.0.0.1',port});socket.once('connect',()=>finish('open','CONNECTED'));socket.once('error',error=>finish(error.code==='ECONNREFUSED'?'closed':'unknown',error.code||'SOCKET_ERROR'));socket.setTimeout(1000,()=>finish('unknown','TIMEOUT'));}
 catch(error){finish('unknown',error.code||'PROBE_SETUP_ERROR');}
});
const rows=[];
async function runProfile(profile,index){
 const caseLabel=label+'-'+String(index+1).padStart(2,'0')+'-'+profile.name,session=caseLabel+'-'+Date.now(),row={name:profile.name,kind:profile.kind,expectedAssertions:profile.expected,toolchain:qa.evidence,actualFullApp:true,actualTls:true,memoryOnly:true,realStoreTouched:false,startedAt:new Date().toISOString()};let fixture,opened=false;
 async function command(args,name){let response;try{response=await qa.exec(session,args,{windowsHide:true,timeout:180000,maxBuffer:20*1024*1024});}catch(error){await writeFile(out+'/'+caseLabel+'-'+name+'-failed-command.json',JSON.stringify({kind:'original-qa-command-failure-no-retry',profile:profile.name,session,arguments:args,recordedAt:new Date().toISOString(),code:error.code??null,signal:error.signal??null,killed:error.killed??null,stdout:error.stdout??null,stderr:error.stderr??null,name:error.name,message:error.message,stack:error.stack},null,2),{flag:'wx'});throw error;}await writeFile(out+'/'+caseLabel+'-'+name+'.log',response.stdout+response.stderr,{flag:'wx'});if(response.stdout.includes('### Error'))throw Error(response.stdout.slice(0,2000));return response.stdout;}
 try{
  fixture=await createComparisonBrowserFixture();row.fixture=fixture.metadata;const before=await fixture.status();row.initial={stations:before.stations,spools:before.network.spools,stationBindingHash:before.stationBindingHash};
  opened=true;await command(['open','about:blank','--browser','chrome'],'open');
  const bootstrap=out+'/'+caseLabel+'-bootstrap.mjs';await writeFile(bootstrap,'async page=>{Object.assign(page.context(),'+JSON.stringify({__comparisonFixture:fixture.metadata,__comparisonProfile:profile.name,__comparisonLabel:caseLabel})+');return {ready:true};}',{flag:'wx'});await command(['run-code','--filename',bootstrap],'bootstrap');await command(['run-code','--filename','tests/retail-comparison-e13-browser-flow.mjs'],'flow');row.browser=extract(await command(['run-code','async page=>page.context().__comparisonResult'],'result'));
 }catch(error){row.runnerError=error.stack;}
 finally{
  if(fixture)try{row.stats=await fixture.status();row.stats.startupTests=testMap(testsBefore);row.stats.currentTests=testMap(await testHashes(process.cwd()));row.sourceStable=JSON.stringify(row.stats.startupSources)===JSON.stringify(row.stats.currentSources);row.testsStable=JSON.stringify(row.stats.startupTests)===JSON.stringify(row.stats.currentTests);row.unrelatedPreserved=row.stats.businessPreserved&&row.stats.accountRecordsPreserved&&row.stats.originalFinancialFactsPreserved&&row.stats.stockPreserved;row.devicePreserved=row.stats.stationBindingsPreserved&&row.stats.stationBindingHash===row.initial.stationBindingHash&&JSON.stringify(row.stats.network.spools)===JSON.stringify(row.initial.spools)&&Object.values(row.stats.effectCalls).every(count=>count===0);}catch(error){row.statsError=error.stack;}
  if(opened)try{await command(['close'],'close');row.browserClosed=true;}catch(error){row.closeError=error.stack;}
  if(fixture){try{await fixture.stop();}catch(error){row.stopError=error.stack;}const ports=[];for(const origin of [...fixture.metadata.nodes.map(node=>node.origin),fixture.metadata.controlOrigin,'https://127.0.0.1:'+fixture.metadata.tlsPort])ports.push(await probePort(origin));row.cleanup={ownedResourcesOnly:true,exitCode:row.stopError?null:0,allPortsClosed:ports.length===5&&ports.every(row=>row.closed===true),ports};}
  row.finishedAt=new Date().toISOString();row.rawSummaryPath=out+'/'+caseLabel+'-summary.json';await writeFile(row.rawSummaryPath,JSON.stringify(row,null,2),{flag:'wx'});
 }
 return row;
}
try{
 for(const[index,profile]of profiles.entries()){
  const row=await runProfile(profile,index);rows.push(row);const value=row.browser;summary.profiles.push({name:row.name,kind:row.kind,expectedAssertions:row.expectedAssertions,passed:value?.passed,failed:value?.failed,rawSummaryPath:row.rawSummaryPath,sourceStable:row.sourceStable,testsStable:row.testsStable,businessPreserved:row.unrelatedPreserved,devicePreserved:row.devicePreserved,browserClosed:row.browserClosed,cleanup:row.cleanup});console.log(JSON.stringify(summary.profiles.at(-1)));
  if(row.runnerError||row.statsError||row.closeError||row.stopError||!value||value.failed||value.error||value.errors?.length||value.blocked?.length||value.passed!==profile.expected||value.checks?.length!==profile.expected||new Set(value.checks).size!==value.checks.length||!row.sourceStable||!row.testsStable||!row.unrelatedPreserved||!row.devicePreserved||!row.browserClosed||!row.cleanup?.allPortsClosed)throw Error('The literal profile did not complete: '+profile.name+(value?.error?' — '+value.error:''));
  const prefix=check=>profile.name+': '+check;summary.browser.checks.push(...value.checks.map(prefix));summary.browser.controlledChecks.push(...value.controlledChecks.map(prefix));summary.browser.passed+=value.passed;summary.browser.controlledPassed+=value.controlledPassed;
 }
}catch(error){summary.runnerError=error.stack;summary.browser.failed=1;}
finally{
 summary.completedProfiles=rows.length;summary.sourceStable=rows.length>0&&rows.every(row=>row.sourceStable===true);summary.testsStable=rows.length>0&&rows.every(row=>row.testsStable===true);summary.unrelatedPreserved=rows.length>0&&rows.every(row=>row.unrelatedPreserved===true);summary.devicePreserved=rows.length>0&&rows.every(row=>row.devicePreserved===true);summary.browserClosed=rows.length>0&&rows.every(row=>row.browserClosed===true);
 summary.stats={startupSources:rows[0]?.stats?.startupSources,currentSources:rows.at(-1)?.stats?.currentSources,startupTests:testMap(testsBefore),currentTests:testMap(await testHashes(process.cwd())),businessPreserved:summary.unrelatedPreserved,profileEvidence:summary.profiles};const ports=rows.flatMap(row=>(row.cleanup?.ports||[]).map(port=>({...port,profile:row.name})));for(const port of ports){port.finalProbe=port.closed===true?await probePort(port.origin):{origin:port.origin,host:port.host,port:port.port,state:'unknown',reason:'INITIAL_PROBE_FAILED_NO_RETRY',closed:false,tcpProbe:false,observerPid:process.pid,expectedOwnerPid:port.expectedOwnerPid,observedAt:new Date().toISOString()};port.finalClosed=port.finalProbe.closed===true;}summary.cleanup={ownedResourcesOnly:true,exitCode:rows.every(row=>!row.stopError)?0:null,allPortsClosed:ports.length===rows.length*5&&ports.every(port=>port.closed===true&&port.finalClosed===true),ports};summary.finishedAt=new Date().toISOString();
 if(!summary.runnerError)try{if(rows.length!==3||summary.browser.passed!==50)throw Error('The three literal profiles are incomplete');summary.standardVerification=await verifyBrowserSummary(process.cwd(),summary,{requiredTestFiles:['tests/retail-comparison-e13-browser-run.mjs','tests/retail-comparison-e13-browser-flow.mjs','tests/retail-comparison-e13-browser-fixture.mjs','tests/multi-register233-fixture.mjs','tests/browser-network29-server.mjs','tests/retail-comparison-e13.test.mjs','tests/retail-comparison-e13-api.test.mjs','tests/retail-comparison-e13-fixture.mjs']});}catch(error){summary.runnerError=error.stack;summary.browser.failed=1;}
 await writeFile(out+'/'+label+'-summary.json',JSON.stringify(summary,null,2),{flag:'wx'});console.log(JSON.stringify({passed:summary.browser.passed,failed:summary.browser.failed,profiles:summary.completedProfiles,expectedAssertions:50,sourceStable:summary.sourceStable,testsStable:summary.testsStable,businessPreserved:summary.unrelatedPreserved,devicePreserved:summary.devicePreserved,browserClosed:summary.browserClosed,allPortsClosed:summary.cleanup.allPortsClosed,standardVerification:!!summary.standardVerification,runnerError:summary.runnerError}));
}
process.exitCode=summary.runnerError||summary.browser.failed||!summary.standardVerification?1:0;
