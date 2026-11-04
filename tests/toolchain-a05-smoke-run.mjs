// Toolchain launch/readback only; this is not a shipping-app acceptance cohort.
import {createQaRunner} from '../scripts/qa/runner.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
const qa=await createQaRunner(import.meta.url),session='qa-toolchain-smoke-'+Date.now(),options={windowsHide:true,timeout:120000,maxBuffer:8*1024*1024};let opened=false,result;
try{
 await qa.exec(session,['open','about:blank','--browser','chrome'],options);opened=true;
 const probe=await qa.exec(session,['run-code','async page=>({url:page.url(),version:page.context().browser().version(),pages:page.context().pages().length})'],options);result={controlledToolchainOnly:true,realStoreTouched:false,physicalHardwareUsed:false,probe:probe.stdout};
}finally{if(opened)await qa.exec(session,['close'],options);}
await mkdir('output',{recursive:true});await writeFile('output/toolchain-a05-smoke.json',JSON.stringify({...result,toolchain:qa.evidence},null,2));console.log(JSON.stringify({closed:qa.evidence.sessions.every(s=>s.closed),version:qa.evidence.sessions[0]?.browserVersion,mode:qa.evidence.before.browser.mode}));
