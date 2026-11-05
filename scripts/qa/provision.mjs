import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,lstat,readdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {QA_ROOT,qaPath,verifyQaDependencyPlan,qaSourceIdentity,verifyQaPackages,inspectQaToolchain,requireQa,qaFileHash} from './toolchain.mjs';
import {isIsolatedTestProcess,testChildEnvironment} from '../../lib/test-storage-scope.mjs';
const run=promisify(execFile);
async function noLinks(folder){for(const row of await readdir(folder,{withFileTypes:true})){requireQa(!row.isSymbolicLink(),'Linked QA installation cannot be replaced.');if(row.isDirectory())await noLinks(path.join(folder,row.name));}}
export async function provisionQa({sourceRoot=QA_ROOT,npmCli=path.join(path.dirname(process.execPath),'node_modules/npm/bin/npm-cli.js'),downloadBrowser=true}={}){
 sourceRoot=path.resolve(sourceRoot);const {policy:p}=await verifyQaDependencyPlan(sourceRoot),before=await qaSourceIdentity(sourceRoot);requireQa(process.version==='v'+p.node&&process.platform===p.platform&&process.arch===p.arch&&await qaFileHash(process.execPath)===p.nodeSha256,'Use the exact reviewed bundled Windows x64 QA runtime.');
 const npm=path.resolve(npmCli);let stat;try{stat=await lstat(npm);}catch(e){if(e.code==='ENOENT')requireQa(false,'Supply the reviewed npm10.9.2 JavaScript CLI explicitly with --npm-cli; PATH npm is never used.');throw e;}requireQa(stat.isFile()&&!stat.isSymbolicLink(),'An explicit ordinary npm CLI file is required.');
 const temporary=await qaPath(sourceRoot,'tools/qa/.cache/tmp',{missing:true});await mkdir(temporary,{recursive:true});await qaPath(sourceRoot,'tools/qa/.cache/tmp');
 // Developer artifacts remain in their separately verified source cache. A
 // declared test's children keep all four original owned environment roots.
 const childEnv=isIsolatedTestProcess()?testChildEnvironment({NO_UPDATE_NOTIFIER:'1',CI:'1'}):{...process.env,TEMP:temporary,TMP:temporary,NO_UPDATE_NOTIFIER:'1',CI:'1'};
 const npmCache=await qaPath(sourceRoot,'tools/qa/.cache/npm',{missing:true});await mkdir(npmCache,{recursive:true});await qaPath(sourceRoot,'tools/qa/.cache/npm');
 await noLinks(await qaPath(sourceRoot,'tools/qa/.cache'));
 let activeRuns=[];try{activeRuns=await readdir(await qaPath(sourceRoot,'tools/qa/.cache/runs'));}catch(e){if(e.code!=='ENOENT')throw e;}requireQa(activeRuns.length===0,'Close the active QA runs before provisioning; review an interrupted owned run folder instead of deleting it automatically.');
 const npmVersion=(await run(process.execPath,[npm,'--version','--cache',npmCache],{windowsHide:true,env:childEnv})).stdout.trim();requireQa(npmVersion===p.npm,'Use the pinned npm version.');
 const qa=await qaPath(sourceRoot,'tools/qa'),modules=await qaPath(sourceRoot,'tools/qa/node_modules',{missing:true});try{await noLinks(modules);}catch(e){if(e.code!=='ENOENT')throw e;}
 // npm ci may replace only the checked developer-only node_modules directory.
 await run(process.execPath,[npm,'ci','--prefix',qa,'--ignore-scripts','--omit=optional','--no-audit','--no-fund','--registry=https://registry.npmjs.org','--cache',npmCache],{windowsHide:true,maxBuffer:4*1024*1024,env:childEnv});await verifyQaPackages(sourceRoot);
 const cache=await qaPath(sourceRoot,'tools/qa/.cache/browsers',{missing:true});await mkdir(cache,{recursive:true});await qaPath(sourceRoot,'tools/qa/.cache/browsers');
 if(downloadBrowser)await run(process.execPath,[await qaPath(sourceRoot,'tools/qa/node_modules/playwright/cli.js'),'install','chromium','--no-shell'],{windowsHide:true,maxBuffer:4*1024*1024,timeout:300000,env:{...childEnv,PLAYWRIGHT_BROWSERS_PATH:cache,PLAYWRIGHT_SKIP_BROWSER_GC:'1',NO_UPDATE_NOTIFIER:'1',CI:'1'}});
 requireQa(JSON.stringify(await qaSourceIdentity(sourceRoot))===JSON.stringify(before),'QA source/lock changed during provisioning.');
 return {format:'shipsimple-qa-provision-v1',npmVersion,identity:(await inspectQaToolchain({sourceRoot,environment:{SHIPSIMPLE_QA_BROWSER_MODE:'managed'}})).identity,productionRuntimeChanged:false,globalBrowserChanged:false,applicationSigningConfigured:false};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{const args=process.argv.slice(2),read=flag=>{const i=args.indexOf(flag);return i<0?undefined:args[i+1];};requireQa(args.length%2===0&&new Set(args.filter((_,i)=>i%2===0)).size===args.length/2&&args.every((v,i)=>i%2===0&&['--source-root','--npm-cli'].includes(v)||i%2===1),'Usage: node scripts/qa/provision.mjs [--source-root DIRECTORY] [--npm-cli FILE]');console.log(JSON.stringify(await provisionQa({sourceRoot:read('--source-root')||QA_ROOT,npmCli:read('--npm-cli')})));}catch(error){console.error(error.message);process.exitCode=1;}
}
