import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,writeFile,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {inspectQaToolchain,qaHash,qaPath,requireQa} from './toolchain.mjs';
import {counterBrowserProbe} from './counter-navigation.mjs';
import {requireTestStorageScope,testChildEnvironment,testNodeArguments} from '../../lib/test-storage-scope.mjs';

const run=promisify(execFile),extract=stdout=>{const m=stdout.match(/### Result\s*\r?\n([^\r\n]+)/);return m?JSON.parse(m[1]):null;};
export function qaOpenArguments(args,configPath){
 requireQa(Array.isArray(args)&&args.every(a=>typeof a==='string'&&!/[\x00\r\n]/.test(a)),'QA commands must be literal argument arrays.');
 requireQa(['open','snapshot','run-code','close','goto'].includes(args[0]),'This command cannot attach to or stop an unrelated browser.');
 requireQa(!args.some(a=>['--config','--profile','--persistent','--extension','--executable-path'].some(k=>a===k||a.startsWith(k+'='))),'Use the reviewed isolated QA launch configuration.');
 if(args[0]!=='open')return [...args];const result=[];
 for(let i=0;i<args.length;i++){if(args[i]==='--browser'){requireQa(args[++i]==='chrome','This runner needs a separately reviewed browser mode.');continue;}if(args[i].startsWith('--browser=')){requireQa(args[i]==='--browser=chrome','This runner needs a separately reviewed browser mode.');continue;}result.push(args[i]);}
 return [...result,'--config',configPath];
}
// Initialized before the caller creates its fixture. It never installs packages,
// changes a global browser/profile or resolves npx at test-execution time.
export async function createQaRunner(importUrl,{environment=process.env}={}){
 const testStorageScope=requireTestStorageScope();environment=testChildEnvironment(environment);
 const runner=fileURLToPath(importUrl),sourceRoot=path.dirname(path.dirname(runner));requireQa(path.basename(path.dirname(runner))==='tests','QA runner must belong to this source checkout.');
 const snapshot=await inspectQaToolchain({sourceRoot,environment}),runId=randomUUID(),runRelative='tools/qa/.cache/runs/'+runId,runRoot=await qaPath(sourceRoot,runRelative,{missing:true});
 const evidence={format:'shipsimple-qa-run-v1',testStorageScope,before:snapshot.identity,after:null,sessions:[]},sessions=new Map();
 const env={...environment,PLAYWRIGHT_BROWSERS_PATH:path.join(sourceRoot,'tools/qa/.cache/browsers'),PLAYWRIGHT_SKIP_BROWSER_GC:'1',NO_UPDATE_NOTIFIER:'1',CI:'1',PWTEST_DAEMON_SESSION_DIR:path.join(runRoot,'daemon'),PWTEST_CLI_CHANNEL_SCAN_DISABLED_FOR_TEST:'1'};
 const current=async()=>{const actual=await inspectQaToolchain({sourceRoot,environment});requireQa(JSON.stringify(actual.identity)===JSON.stringify(snapshot.identity),'QA source, dependency or browser changed during this run.');return actual.identity;};
 const ownedSession=session=>'shipsimple-qa-'+runId+'-'+qaHash(session).slice(0,12);
 const raw=(session,args,options)=>run(process.execPath,testNodeArguments([snapshot.cli,'--session',ownedSession(session),...args]),{...options,cwd:sourceRoot,env:testChildEnvironment(env),windowsHide:true});
 const clean=async()=>{if([...sessions.values()].every(s=>s.closed)){try{await qaPath(sourceRoot,runRelative);}catch(e){if(e.code==='ENOENT')return;throw e;}await rm(runRoot,{recursive:true,force:true,maxRetries:10,retryDelay:100});}};
 return {evidence,async exec(session,args,options={}){
  requireQa(typeof session==='string'&&session.length>0&&session.length<=180&&!/[\x00-\x1f\x7f]/.test(session),'Use a bounded isolated QA session name.');
  // The caller retains its existing timeout/output limit/error/cleanup handling.
  let row=sessions.get(session);if(!row){row={session:ownedSession(session),requestedSession:session,opened:false,closed:false,browserVersion:null,executableSha256:snapshot.identity.browser.executableSha256};sessions.set(session,row);evidence.sessions.push(row);}
  const config=path.join(runRoot,qaHash(session)+'.json'),adapted=qaOpenArguments(args,config);
  if(args[0]==='open'){
   await current();await mkdir(path.join(runRoot,'tmp'),{recursive:true});await qaPath(sourceRoot,runRelative);await writeFile(config,JSON.stringify({browser:{browserName:'chromium',isolated:false,userDataDir:path.join(runRoot,'profile-'+qaHash(session)),launchOptions:{headless:true,executablePath:snapshot.executable}}}));
   let result;try{
    result=await raw(session,adapted,options);requireQa(!result.stdout.includes('### Error'),'Pinned QA browser did not open.');
    const probe=await raw(session,['run-code',counterBrowserProbe],options),readback=extract(probe.stdout);requireQa(readback?.version===snapshot.identity.browser.version,'Actual launched QA browser differs from the pinned/explicit executable.');
    row.opened=true;row.closed=false;row.browserVersion=readback.version;return result;
   }catch(error){try{const closed=await raw(session,['close'],options);row.closed=!closed.stdout.includes('### Error');if(row.closed)await clean();}catch{}throw error;}
  }
  const result=await raw(session,adapted,options);
  if(args[0]==='close'){
   requireQa(!result.stdout.includes('### Error'),'Owned QA browser did not close.');row.closed=true;
   try{evidence.after=await current();}finally{await clean();}
  }
  return result;
 }};
}
