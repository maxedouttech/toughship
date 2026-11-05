import {webcrypto as crypto} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {connect} from 'node:net';
import {createQaRunner} from '../scripts/qa/runner.mjs';
import {testHashes,verifyBrowserSummary} from '../scripts/release/release-proof.mjs';
import {createMultiRegister233Fixture} from './multi-register233-fixture.mjs';

// Fixed healthy cases only. Environment can name output, never select or skip a case.
const profiles=Object.freeze([
 {name:'original-notice',kind:'public-app',flow:'import-recovery2402',result:'__importRecoveryResult',expected:16},
 {name:'tuple-different',kind:'public-app',flow:'import-complete-late2402',result:'__importLateResult',modeKey:'__importLateMode',mode:'different',expected:14},
 {name:'tuple-fresh',kind:'public-app',flow:'import-complete-late2402',result:'__importLateResult',modeKey:'__importLateMode',mode:'fresh',expected:14},
 {name:'tuple-loading',kind:'public-app',flow:'import-complete-late2402',result:'__importLateResult',modeKey:'__importLateMode',mode:'loading',expected:16},
 {name:'tuple-newfile',kind:'public-app',flow:'import-complete-late2402',result:'__importLateResult',modeKey:'__importLateMode',mode:'newfile',expected:8},
 {name:'inventory-normal',kind:'public-app',flow:'import-callsite2402',result:'__importCallsiteResult',modeKey:'__importCallsiteMode',mode:'inventory-normal',expected:7},
 {name:'identifier-normal',kind:'public-app',flow:'import-callsite2402',result:'__importCallsiteResult',modeKey:'__importCallsiteMode',mode:'identifier-normal',expected:7},
 {name:'identifier-recovery',kind:'public-app',flow:'import-callsite2402',result:'__importCallsiteResult',modeKey:'__importCallsiteMode',mode:'identifier-recovery',expected:10},
 {name:'identifier-modal',kind:'public-app',flow:'import-callsite2402',result:'__importCallsiteResult',modeKey:'__importCallsiteMode',mode:'identifier-modal',expected:7},
 {name:'helper-refresh',kind:'helper-api-component',flow:'import-helper-scope2402',result:'__importHelperResult',modeKey:'__importHelperMode',mode:'refresh',expected:5},
 {name:'helper-resume',kind:'helper-api-component',flow:'import-helper-scope2402',result:'__importHelperResult',modeKey:'__importHelperMode',mode:'resume-disabled',expected:5},
 {name:'normal-notice',kind:'public-app',flow:'import-callsite2402',result:'__importCallsiteResult',modeKey:'__importCallsiteMode',mode:'inventory-notice',expected:6},
 {name:'completion-protocol',kind:'helper-api-component',flow:'import-completion-protocol2402',result:'__importProtocolResult',clock:true,expected:17},
 {name:'lost-completion',kind:'public-app',flow:'import-final2402',result:'__importFinalResult',modeKey:'__importFinalMode',mode:'lost-completion',expected:6},
 {name:'stored-file',kind:'public-app',flow:'import-final2402',result:'__importFinalResult',modeKey:'__importFinalMode',mode:'stored-file',expected:14},
 {name:'post-wait',kind:'helper-api-component',flow:'import-save-now-post-wait2402',result:'__saveNowPostWaitResult',expected:7},
 {name:'ordinary-waiting',kind:'helper-api-component',flow:'import-save-now-waiting2402',result:'__saveNowWaitingResult',expected:7},
]);
const out='output/playwright',label=process.env.SHIPSIMPLE_QA_IMPORT_HEALTHY_LABEL||'import-recovery-healthy2402';
if(!/^[A-Za-z0-9_-]{1,40}$/.test(label))throw Error('Use a bounded owned healthy-run label.');
const qa=await createQaRunner(import.meta.url),testsBefore=await testHashes(process.cwd()),testMap=rows=>Object.fromEntries(rows.map(row=>[row.path,row.sha256]));
const summary={toolchain:qa.evidence,actualFullApp:true,actualTls:true,memoryOnly:true,realStoreTouched:false,startedAt:new Date().toISOString(),healthyDefault:true,expectedProfiles:profiles.length,expectedAssertions:profiles.reduce((sum,row)=>sum+row.expected,0),profileKinds:{publicApp:profiles.filter(row=>row.kind==='public-app').length,helperApiComponent:profiles.filter(row=>row.kind==='helper-api-component').length},profileDefinitions:profiles.map(({name,kind,expected})=>({name,kind,expectedAssertions:expected})),excludedProfiles:[{name:'disabled-staff-module',reason:'Final compatibility attempt incomplete; no public setup/import acceptance claimed.'}],profiles:[],browser:{passed:0,failed:0,checks:[],controlledPassed:0,controlledChecks:[],errors:[],blocked:[]}};
await mkdir(out,{recursive:true});
const extract=raw=>{const match=raw.match(/### Result\s*\r?\n([^\r\n]+)/);return match?JSON.parse(match[1]):null;};
const portOpen=origin=>new Promise(resolve=>{const socket=connect({host:'127.0.0.1',port:Number(new URL(origin).port)});let done=false;const end=value=>{if(done)return;done=true;socket.destroy();resolve(value);};socket.once('connect',()=>end(true));socket.once('error',()=>end(false));socket.setTimeout(1000,()=>end(true));});
const rows=[];
async function runProfile(profile,index){
 const caseLabel=label+'-'+String(index+1).padStart(2,'0')+'-'+profile.name,session=caseLabel+'-'+Date.now(),clock={value:Date.now()},row={name:profile.name,kind:profile.kind,expectedAssertions:profile.expected,toolchain:qa.evidence,actualFullApp:true,actualTls:true,memoryOnly:true,realStoreTouched:false,startedAt:new Date().toISOString()};let fixture,openAttempted=false;
 async function command(args,name){const response=await qa.exec(session,args,{windowsHide:true,timeout:180000,maxBuffer:20*1024*1024});await writeFile(out+'/'+caseLabel+'-'+name+'.log',response.stdout+response.stderr,{flag:'wx'});if(response.stdout.includes('### Error'))throw Error(response.stdout.slice(0,2000));return response.stdout;}
 try{
  fixture=await createMultiRegister233Fixture({enforceRelease:true,...(profile.clock?{businessNow:()=>clock.value}:{})});row.fixture=fixture.metadata;
  if(profile.clock){const initial=clock.value,listed=await fixture.request(0,'/api/work-drafts/list?kind=inventory_import'),old=await fixture.request(0,'/api/work-drafts/claim',{requestId:crypto.randomUUID(),epoch:listed.epoch,kind:'inventory_import'});await fixture.request(0,'/api/work-drafts/discard',{requestId:crypto.randomUUID(),epoch:old.epoch,draftId:old.draft.id,expectedRevision:old.draft.revision,leaseId:old.draft.leaseId,confirmed:true});clock.value+=8*86400000;fixture.clearRequestSessions();for(let node=0;node<fixture.metadata.nodes.length;node++)await fixture.request(node,'/api/staff/sign-in',{staffId:fixture.metadata.people[0].id,pin:fixture.metadata.people[0].pin});await fixture.request(0,'/api/unlock',{pin:fixture.metadata.ownerPin});row.trustedClock={initial,current:clock.value,oldDiscardedDraftId:old.draft.id,globalDateChanged:false,transportClockChanged:false};}
  const before=await fixture.status();row.initial={stations:before.stations,spools:before.network.spools};openAttempted=true;await command(['open',fixture.metadata.nodes[2].origin+'/','--browser','chrome'],'open');
  const bootstrap=out+'/'+caseLabel+'-bootstrap.mjs',payload={__importRecoveryFixture:fixture.metadata,__importRecoveryLabel:caseLabel,...(profile.modeKey?{[profile.modeKey]:profile.mode}:{})};await writeFile(bootstrap,'async page=>{Object.assign(page.context(),'+JSON.stringify(payload)+');return {ready:true};}',{flag:'wx'});await command(['run-code','--filename',bootstrap],'bootstrap');await command(['run-code','--filename','tests/'+profile.flow+'-flow.mjs'],'flow');row.browser=extract(await command(['run-code','async page=>page.context().'+profile.result],'result'));
 }catch(error){row.runnerError=error.stack;}
 finally{
  if(fixture)try{row.stats=await fixture.status();row.stats.startupTests=testMap(testsBefore);row.stats.currentTests=testMap(await testHashes(process.cwd()));row.sourceStable=JSON.stringify(row.stats.startupSources)===JSON.stringify(row.stats.currentSources);row.testsStable=JSON.stringify(row.stats.startupTests)===JSON.stringify(row.stats.currentTests);row.unrelatedPreserved=row.stats.unrelatedPreserved&&row.stats.storePreserved;row.stats.businessPreserved=row.unrelatedPreserved;row.devicePreserved=JSON.stringify(row.initial.stations)===JSON.stringify(row.stats.stations)&&JSON.stringify(row.initial.spools)===JSON.stringify(row.stats.network.spools)&&row.stats.network.spools.length===0;}catch(error){row.statsError=error.stack;}
  if(openAttempted)try{await command(['close'],'close');row.browserClosed=true;}catch(error){row.closeError=error.stack;}
  if(fixture){await fixture.stop();const ports=[];for(const origin of [...fixture.metadata.nodes.map(node=>node.origin),fixture.metadata.controlOrigin,'https://127.0.0.1:'+fixture.metadata.tlsPort])ports.push({origin,closed:!await portOpen(origin),tcpProbe:true});row.cleanup={ownedResourcesOnly:true,exitCode:0,allPortsClosed:ports.every(port=>port.closed),ports};}
  row.finishedAt=new Date().toISOString();row.rawSummaryPath=out+'/'+caseLabel+'-summary.json';await writeFile(row.rawSummaryPath,JSON.stringify(row,null,2),{flag:'wx'});
 }
 return row;
}
try{
 for(const[index,profile]of profiles.entries()){
  const row=await runProfile(profile,index);rows.push(row);const browser=row.browser;
  summary.profiles.push({name:row.name,kind:row.kind,expectedAssertions:row.expectedAssertions,passed:browser?.passed,failed:browser?.failed,rawSummaryPath:row.rawSummaryPath,sourceStable:row.sourceStable,testsStable:row.testsStable,businessPreserved:row.unrelatedPreserved,devicePreserved:row.devicePreserved,browserClosed:row.browserClosed,cleanup:row.cleanup});
  console.log(JSON.stringify({profile:row.name,kind:row.kind,passed:browser?.passed,failed:browser?.failed,runnerError:row.runnerError,browserClosed:row.browserClosed,portsClosed:row.cleanup?.allPortsClosed}));
  if(row.runnerError||row.statsError||row.closeError||!browser||browser.failed||browser.error||browser.errors?.length||browser.blocked?.length||browser.findings?.length||browser.passed!==profile.expected||browser.checks?.length!==profile.expected||!row.sourceStable||!row.testsStable||!row.unrelatedPreserved||!row.devicePreserved||!row.browserClosed||!row.cleanup?.allPortsClosed)throw Error('Healthy profile did not finish exactly: '+profile.name+(browser?.error?' — '+browser.error:''));
  const prefix=check=>profile.name+': '+check;summary.browser.checks.push(...browser.checks.map(prefix));summary.browser.controlledChecks.push(...(browser.controlledChecks||[]).map(prefix));summary.browser.passed+=browser.passed;summary.browser.controlledPassed+=(browser.controlledChecks||[]).length;
 }
}catch(error){summary.runnerError=error.stack;summary.browser.failed=1;}
finally{
 summary.completedProfiles=rows.length;summary.sourceStable=rows.length>0&&rows.every(row=>row.sourceStable===true);summary.testsStable=rows.length>0&&rows.every(row=>row.testsStable===true);summary.unrelatedPreserved=rows.length>0&&rows.every(row=>row.unrelatedPreserved===true);summary.devicePreserved=rows.length>0&&rows.every(row=>row.devicePreserved===true);summary.browserClosed=rows.length>0&&rows.every(row=>row.browserClosed===true);
 summary.stats={startupSources:rows[0]?.stats?.startupSources,currentSources:rows.at(-1)?.stats?.currentSources,startupTests:testMap(testsBefore),currentTests:testMap(await testHashes(process.cwd())),businessPreserved:summary.unrelatedPreserved,profileEvidence:summary.profiles};
 const ports=rows.flatMap(row=>(row.cleanup?.ports||[]).map(port=>({...port,profile:row.name})));for(const port of ports)port.finalClosed=!await portOpen(port.origin);summary.cleanup={ownedResourcesOnly:true,exitCode:0,allPortsClosed:ports.length===rows.length*5&&ports.every(port=>port.closed&&port.finalClosed),ports};
 summary.finishedAt=new Date().toISOString();
 if(!summary.runnerError)try{if(rows.length!==profiles.length||summary.browser.passed!==summary.expectedAssertions)throw Error('The fixed healthy case set is incomplete.');summary.standardVerification=await verifyBrowserSummary(process.cwd(),summary,{requiredTestFiles:['tests/import-recovery-healthy2402-run.mjs','tests/import-recovery2402-flow.mjs','tests/import-complete-late2402-flow.mjs','tests/import-callsite2402-flow.mjs','tests/import-helper-scope2402-flow.mjs','tests/import-completion-protocol2402-flow.mjs','tests/import-final2402-flow.mjs','tests/import-save-now-post-wait2402-flow.mjs','tests/import-save-now-post-wait2402-run.mjs','tests/import-save-now-waiting2402-flow.mjs','tests/import-save-now-waiting2402-run.mjs','tests/multi-register233-fixture.mjs','tests/browser-network29-server.mjs']});}catch(error){summary.runnerError=error.stack;summary.browser.failed=1;}
 await writeFile(out+'/'+label+'-summary.json',JSON.stringify(summary,null,2),{flag:'wx'});console.log(JSON.stringify({passed:summary.browser.passed,failed:summary.browser.failed,profiles:summary.completedProfiles,expectedProfiles:summary.expectedProfiles,kinds:summary.profileKinds,runnerError:summary.runnerError,standardVerification:!!summary.standardVerification,sourceStable:summary.sourceStable,testsStable:summary.testsStable,businessPreserved:summary.unrelatedPreserved,devicePreserved:summary.devicePreserved,browserClosed:summary.browserClosed,allPortsClosed:summary.cleanup.allPortsClosed}));
}
process.exitCode=summary.runnerError||summary.browser.failed||!summary.standardVerification?1:0;
