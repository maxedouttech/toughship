// Fresh developer-source provisioning only; no store, API, account or device.
import {mkdtemp,mkdir,copyFile,writeFile,rm,lstat} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {QA_FILES,QA_ROOT,qaSourceIdentity} from '../scripts/qa/toolchain.mjs';
import {provisionQa} from '../scripts/qa/provision.mjs';
import {createQaRunner} from '../scripts/qa/runner.mjs';
const npmCli=process.argv[2]==='--npm-cli'&&process.argv.length===4?process.argv[3]:undefined;if(!npmCli)throw Error('Use runtime/node.exe tests/qa-provision-a05-run.mjs --npm-cli PATH_TO_REVIEWED_NPM_10_9_2.');
const root=await mkdtemp(path.join(os.tmpdir(),'shipsimple-qa-a05-clean-')),beforeEnvironment={...process.env},result={controlledToolchainOnly:true,realStoreTouched:false,physicalHardwareUsed:false,productionRuntimeChanged:false,root},session='clean-source-toolchain-'+Date.now(),options={timeout:120000,maxBuffer:8*1024*1024};let qa,opened=false;
try{
 for(const relative of QA_FILES){const dest=path.join(root,relative);await mkdir(path.dirname(dest),{recursive:true});await copyFile(path.join(QA_ROOT,relative),dest);}
 await mkdir(path.join(root,'tests'));result.sourceBefore=await qaSourceIdentity(root);
 for(const relative of ['tools/qa/node_modules','tools/qa/.cache']){try{await lstat(path.join(root,relative));throw Error('Expected an empty QA source clone.');}catch(e){if(e.code!=='ENOENT')throw e;}}
 result.cleanSourceConfirmed=true;result.provision=await provisionQa({sourceRoot:root,npmCli});
 qa=await createQaRunner(pathToFileURL(path.join(root,'tests/controlled-run.mjs')).href);await qa.exec(session,['open','about:blank','--browser','chrome'],options);opened=true;
 await qa.exec(session,['close'],options);opened=false;result.toolchain=qa.evidence;result.sourceAfter=await qaSourceIdentity(root);result.sourcePreserved=JSON.stringify(result.sourceBefore)===JSON.stringify(result.sourceAfter);result.environmentUnchanged=JSON.stringify(beforeEnvironment)===JSON.stringify({...process.env});
}catch(error){result.error=error.stack;process.exitCode=1;}
finally{
 if(opened)try{await qa.exec(session,['close'],options);}catch(error){result.closeError=error.message;process.exitCode=1;}
 const absolute=path.resolve(root);if(path.dirname(absolute)!==path.resolve(os.tmpdir())||!path.basename(absolute).startsWith('shipsimple-qa-a05-clean-'))throw Error('Unexpected QA rehearsal cleanup target');
 await rm(absolute,{recursive:true,force:true,maxRetries:10,retryDelay:100});try{await lstat(absolute);result.rootRemoved=false;}catch(e){if(e.code!=='ENOENT')throw e;result.rootRemoved=true;}
 result.browserClosed=qa?.evidence.sessions.every(s=>s.closed)===true;await mkdir('output',{recursive:true});await writeFile('output/qa-provision-a05-rehearsal.json',JSON.stringify(result,null,2));console.log(JSON.stringify({cleanSourceConfirmed:result.cleanSourceConfirmed,sourcePreserved:result.sourcePreserved,environmentUnchanged:result.environmentUnchanged,browserClosed:result.browserClosed,rootRemoved:result.rootRemoved,error:result.error}));
}
