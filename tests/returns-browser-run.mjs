import {createQaRunner} from '../scripts/qa/runner.mjs';
const qaToolchain=await createQaRunner(import.meta.url);
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const signIn=async(page,name)=>{
 const pin={QA:'135790',JOURNEY:'384726','PACK-JOURNEY':'369852',PACK:'471963'}[name];
 await page.evaluate(async({name,pin})=>{
  const session=await fetch('/api/session').then(r=>r.json());
  const person=session.staff.people.find(p=>p.name===name);
  if(!person||!pin)throw Error('Missing synthetic returns employee '+name);
  const post=async(path,body)=>{
   const response=await fetch(path,{method:'POST',headers:{'content-type':'application/json','x-csrf-token':session.csrfToken},body:JSON.stringify(body)});
   if(!response.ok)throw Error(path+' '+(await response.json()).error);
  };
  if(session.staff.current)await post('/api/staff/lock',{});
  await post('/api/staff/sign-in',{staffId:person.id,pin});
 },{name,pin});
 await page.reload();
 await page.locator('#station-returns').waitFor({state:'attached'});
 await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});
};
const run=promisify(execFile),root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),out=path.join(root,'output/playwright'),session='returnsqa-'+Date.now(),summary={toolchain:qaToolchain.evidence,startedAt:new Date().toISOString(),memoryOnly:true,realStoreTouched:false,session,cohorts:{},cleanup:{}},fixture=spawn(process.execPath,['tests/returns-browser-server.mjs','--staffed'],{cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe']});
await mkdir(out,{recursive:true});let metadata,fixtureOutput='',fixtureErrors='',opened=false;fixture.stdout.on('data',value=>fixtureOutput+=value);fixture.stderr.on('data',value=>fixtureErrors+=value);
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms)),cli=async(args,log)=>{let result;try{result=await qaToolchain.exec(session,args,{cwd:root,windowsHide:true,maxBuffer:12*1024*1024,timeout:120000});}catch(error){if(!error.stdout)throw error;result={stdout:error.stdout,stderr:error.stderr||''};}if(log)await writeFile(path.join(out,log),result.stdout+result.stderr);return result.stdout;},extract=raw=>{const match=raw.match(/### Result\s*\r?\n([^\r\n]+)/);return match?JSON.parse(match[1]):null;};
try{
 for(let i=0;i<150&&!fixtureOutput.includes('\n');i++){if(fixture.exitCode!==null)throw Error('Fixture startup failed: '+fixtureErrors);await pause(100);}metadata=JSON.parse(fixtureOutput.split('\n')[0]);if(!metadata.memoryOnly||metadata.nodes.some(n=>[4173,4174].includes(n.port)))throw Error('Unsafe fixture allocation');summary.fixture=metadata;
 await cli(['open','about:blank','--browser','chrome','--headed'],'returns-browser-open.log');opened=true;await cli(['goto',metadata.nodes[0].origin+'/'],'returns-browser-initial-snapshot.log');const bootstrap=path.join(out,'returns-browser-bootstrap.mjs');await writeFile(bootstrap,'async page=>{page.context().__returnsFixture='+JSON.stringify(metadata)+';page.context().__returnsSignIn='+signIn.toString()+';return {ready:true};}\n');await cli(['run-code','--filename',bootstrap]);
 const cohorts=process.argv.includes('--batch')?[['batch','Batch']]:[['main','Main'],['branches','Branches'],['layouts','Layouts'],['journey','Journey'],['security','Security'],['batch','Batch']];
 for(const[name,key]of cohorts){await cli(['snapshot'],'returns-'+name+'-before-snapshot.log');const raw=await cli(['run-code','--filename','tests/returns-browser-'+name+'.mjs'],'returns-'+name+'.log');let value=extract(raw);if(!value)value=extract(await cli(['run-code','async page=>page.context().__returns'+key]));if(raw.includes('### Error')&&!value?.failed)value={...value,failed:1,error:raw.slice(raw.indexOf('### Error'),raw.indexOf('### Error')+2000)};summary.cohorts[name]=value||{failed:1,error:raw.slice(0,2000)};console.log(name+': '+(summary.cohorts[name].failed?'FAILED '+summary.cohorts[name].error:'passed '+summary.cohorts[name].passed));}
 const response=await fetch(metadata.nodes[0].origin+'/api/qa-returns/status');summary.stats=await response.json();summary.passed=Object.values(summary.cohorts).reduce((sum,row)=>sum+(row.passed||0),0);summary.controlledPassed=Object.values(summary.cohorts).reduce((sum,row)=>sum+(row.controlledPassed||0),0);summary.failed=Object.values(summary.cohorts).reduce((sum,row)=>sum+(row.failed||0),0);summary.sourceStable=JSON.stringify(summary.stats.sourceHashes)===JSON.stringify(summary.stats.currentSourceHashes);summary.sideEffectsSafe=!summary.stats.sales&&!summary.stats.refunds&&!summary.stats.tills&&!summary.stats.shipmentCount&&!summary.stats.external&&!summary.stats.printers&&!summary.stats.prints&&!summary.stats.networkWrites&&!summary.stats.backupWrites;summary.savedCartPreserved=summary.stats.cartHash===summary.stats.baseline.cart;
}catch(error){summary.runnerError=error.stack;summary.failed=(summary.failed||0)+1;}
finally{
 if(opened){try{await cli(['close'],'returns-browser-close.log');summary.cleanup.browserClosed=true;}catch(error){summary.cleanup.browserCloseError=error.message;}}
 if(metadata){try{await fetch(metadata.nodes[0].origin+'/api/qa-returns/shutdown',{method:'POST'});}catch{}for(let i=0;i<30&&fixture.exitCode===null;i++)await pause(100);if(fixture.exitCode===null)fixture.kill();summary.cleanup.fixturePid=metadata.pid;summary.cleanup.fixtureExitCode=fixture.exitCode;summary.cleanup.ports=await Promise.all(metadata.nodes.map(async node=>{try{await fetch(node.origin+'/api/qa-returns/status',{signal:AbortSignal.timeout(800)});return {port:node.port,closed:false};}catch{return {port:node.port,closed:true};}}));}else if(fixture.exitCode===null)fixture.kill();summary.cleanup.exactOwnedResourcesOnly=true;summary.finishedAt=new Date().toISOString();await writeFile(path.join(out,'returns-browser-summary.json'),JSON.stringify(summary,null,2));console.log(JSON.stringify({passed:summary.passed,controlledPassed:summary.controlledPassed,failed:summary.failed,sourceStable:summary.sourceStable,sideEffectsSafe:summary.sideEffectsSafe,savedCartPreserved:summary.savedCartPreserved,cleanup:summary.cleanup,runnerError:summary.runnerError}));
}
process.exitCode=summary.failed||!summary.sourceStable||!summary.sideEffectsSafe||!summary.savedCartPreserved?1:0;
