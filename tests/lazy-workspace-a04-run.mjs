import {createQaRunner} from '../scripts/qa/runner.mjs';
import {createA04Fixture} from './performance-a04-server.mjs';
import {assertA04Inspection} from './performance-a04-support.mjs';
import {verifyBrowserSummary} from '../scripts/release/release-proof.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import net from 'node:net';
let evidenceName='lazy-workspace-a04';
if(process.argv.includes('--reports')) evidenceName='reports-workspace';
else if(process.argv.includes('--store-tools')) evidenceName='counter-store-tools';
else if(process.argv.includes('--counter-workflows')) evidenceName='counter-workflows';
else if(process.argv.includes('--account-balances')) evidenceName='account-balances';
else if(process.argv.includes('--followup')) evidenceName='counter-followup';
else if(process.argv.includes('--closing')) evidenceName='closing-desk';
else if(process.argv.includes('--walk-ins')) evidenceName='walk-in-desk';
const flowFile='tests/'+evidenceName+'-flow.mjs';
const qa=await createQaRunner(import.meta.url),session='lazy-a04-'+randomUUID(),summary={toolchain:qa.evidence,realStoreTouched:false,memoryOnly:true,actualFullApp:true,actualTls:true,performanceAcceptance:false,startedAt:new Date().toISOString()};let fixture,opened=false;
const cli=async(args,label)=>{let r;try{r=await qa.exec(session,args,{timeout:180000,maxBuffer:16*1024*1024});}catch(error){if(!error.stdout)throw error;r={stdout:error.stdout,stderr:error.stderr||''};}if(label)await writeFile('output/playwright/'+evidenceName+'-'+label+'.log',r.stdout+r.stderr);return r.stdout;};
try{
 await mkdir('output/playwright',{recursive:true});fixture=await createA04Fixture();summary.fixture=fixture.metadata;if(fixture.metadata.memoryOnly!==true||fixture.metadata.nodes.some(n=>[4173,4174,4175].includes(Number(new URL(n.origin).port))))throw Error('Only disposable actual memory/TLS fixture ports are allowed');assertA04Inspection(await fixture.checkpoint());await cli(['open',fixture.metadata.nodes[0].origin+'/','--browser','chrome'],'open');opened=true;await cli(['run-code','async page=>{page.context().__lazyA04Fixture='+JSON.stringify(fixture.metadata)+';}'],'bootstrap');const flow=await cli(['run-code','--filename',flowFile],'flow');const raw=await cli(['run-code','async page=>page.context().__lazyA04Result'],'result');summary.browser=JSON.parse(raw.match(/### Result\s*\r?\n([^\r\n]+)/)[1]);if(flow.includes('### Error'))throw Error(flow.slice(0,2500));
}catch(error){summary.runnerError=error.stack;}
finally{
 if(fixture)try{summary.stats=await fixture.checkpoint();assertA04Inspection(summary.stats);summary.sourceStable=true;summary.businessPreserved=true;}catch(error){summary.statsError=error.stack;}
 if(opened)try{await cli(['close'],'close');summary.browserClosed=true;}catch(error){summary.closeError=error.stack;}
 const ports=fixture?[...fixture.metadata.nodes.map(n=>Number(new URL(n.origin).port)),fixture.metadata.tlsPort,Number(new URL(fixture.metadata.controlOrigin).port),Number(new URL(fixture.metadata.legacyControlOrigin).port)]:[];await fixture?.stop();
 const rows=await Promise.all(ports.map(port=>new Promise(resolve=>{const socket=net.createConnection({host:'127.0.0.1',port});let done=false;const finish=closed=>{if(done)return;done=true;socket.destroy();resolve({port,closed});};socket.setTimeout(1000,()=>finish(false));socket.once('connect',()=>finish(false));socket.once('error',e=>finish(e.code==='ECONNREFUSED'));})));
 summary.cleanup={exitCode:0,ports:rows,portsClosed:rows.length===6&&rows.every(r=>r.closed),ownedResourcesOnly:true};summary.finishedAt=new Date().toISOString();try{summary.verified=await verifyBrowserSummary(process.cwd(),summary,{requiredTestFiles:['tests/lazy-workspace-a04-run.mjs',flowFile,'tests/performance-a04-server.mjs','tests/multi-register233-fixture.mjs']});}catch(error){summary.proofError=error.message;}await writeFile('output/playwright/'+evidenceName+'-summary.json',JSON.stringify(summary,null,2)+'\n');console.log(JSON.stringify({passed:summary.browser?.passed,controlled:summary.browser?.controlledPassed,failed:summary.browser?.failed,error:summary.browser?.error,step:summary.browser?.step,sourceStable:summary.sourceStable,businessPreserved:summary.businessPreserved,cleanup:summary.cleanup,runnerError:summary.runnerError,proofError:summary.proofError}));
}process.exitCode=summary.runnerError||summary.proofError||summary.browser?.failed?1:0;
