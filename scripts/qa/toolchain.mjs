import {validateHistoricalTestStorageScope} from '../../lib/test-storage-evidence.mjs';
import {readFile,readdir,lstat,realpath} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// This reviewed list determines which source bytes are bound to a QA run.
export const QA_FILES = Object.freeze([
  // Storage and test isolation
  'lib/test-storage-evidence.mjs',
  'lib/test-storage-scope.mjs',
  'lib/storage-target.mjs',
  'lib/storage-fs.mjs',
  'lib/storage-fs-sync.mjs',
  'lib/directory-acl-proof.mjs',
  'scripts/test-safety/execution.mjs',
  'scripts/test-safety/preload.mjs',
  'scripts/test-safety/launch.mjs',

  // QA execution and pinned inventories
  'scripts/qa/toolchain.mjs',
  'scripts/qa/runner.mjs',
  'scripts/qa/counter-navigation.mjs',
  'scripts/qa/provision.mjs',
  'scripts/qa/read-browser-version.ps1',
  'tools/qa/package.json',
  'tools/qa/package-lock.json',
  'tools/qa/policy.json',
  'tools/qa/package-files.json',
  'tools/qa/browser-win32-x64-files.json',

  // Release build, signing and verification
  'scripts/release/audit-windows-package.ps1',
  'scripts/release/browser-isolation.mjs',
  'scripts/release/build-local-release.ps1',
  'scripts/release/build-native-tray.ps1',
  'scripts/release/preflight-check.mjs',
  'scripts/release/release-content.json',
  'scripts/release/release-paths.ps1',
  'scripts/release/release-proof.mjs',
  'scripts/release/run-browser-validation.mjs',
  'scripts/release/run-node-validation.mjs',
  'scripts/release/sign-release.mjs',
  'scripts/release/sign-windows-release.ps1',
  'scripts/release/update-standalone.ps1',
  'scripts/release/validate-release.mjs',
  'scripts/release/verify-signed-release.mjs',
  'scripts/release/write-provenance.mjs',
  'scripts/package-windows.ps1',
]);
export const QA_ROOT=fileURLToPath(new URL('../../',import.meta.url));
const run=promisify(execFile),SHA=/^[a-f0-9]{64}$/;
export const qaFail=message=>{throw Object.assign(Error(message+' Use the bundled runtime: runtime/node.exe scripts/qa/provision.mjs --npm-cli PATH_TO_REVIEWED_NPM_10_9_2.'),{code:'QA_TOOLCHAIN_INVALID'});};
export const requireQa=(value,message)=>{if(!value)qaFail(message);};
export const qaHash=value=>createHash('sha256').update(value).digest('hex');
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
export const qaRelative=value=>typeof value==='string'&&value.length>0&&!path.isAbsolute(value)&&!/[\\:\x00-\x1f\x7f]/.test(value)&&!value.split('/').some(p=>!p||p==='.'||p==='..'||/[. ]$/.test(p));
export async function qaPath(root,relative,{missing=false}={}){
 requireQa(qaRelative(relative),'Unsafe QA-relative path.');root=path.resolve(root);let current=path.parse(root).root;
 for(const part of root.slice(current.length).split(path.sep)){if(!part)continue;current=path.join(current,part);const s=await lstat(current);requireQa(s.isDirectory()&&!s.isSymbolicLink(),'Linked QA source root.');}
 for(const part of relative.split('/')){current=path.join(current,part);try{const s=await lstat(current);requireQa(!s.isSymbolicLink(),'Linked QA tool/cache path.');}catch(e){if(missing&&e.code==='ENOENT')return path.join(root,...relative.split('/'));throw e;}}
 requireQa(path.resolve(await realpath(current)).toLowerCase()===current.toLowerCase(),'QA path resolved outside its reviewed root.');return current;
}
export async function qaFileHash(filename){const h=createHash('sha256');for await(const chunk of createReadStream(filename))h.update(chunk);return h.digest('hex');}
const json=async filename=>JSON.parse(await readFile(filename,'utf8'));
export async function qaSourceIdentity(sourceRoot){const result={};for(const relative of QA_FILES)result[relative]=await qaFileHash(await qaPath(sourceRoot,relative));return result;}
export async function qaPolicy(sourceRoot){
 const p=await json(await qaPath(sourceRoot,'tools/qa/policy.json'));
 requireQa(p.format==='shipsimple-qa-policy-v1'&&p.node==='24.22.1'&&typeof p.nodeSha256==='string'&&SHA.test(p.nodeSha256)&&p.npm==='10.9.2'&&p.platform==='win32'&&p.arch==='x64'&&p.cache==='.cache'&&p.packageInventory==='package-files.json'&&p.browserInventory==='browser-win32-x64-files.json','Unknown QA policy.');
 requireQa(p.packages?.['@playwright/cli']==='0.1.23'&&p.packages?.playwright==='1.65.0-alpha-2026-10-30'&&p.packages?.['playwright-core']===p.packages.playwright&&Object.keys(p.packages).length===3,'QA dependency policy changed.');
 requireQa(p.browser?.name==='chromium'&&p.browser.revision==='1252'&&p.browser.version==='157.0.8103.15'&&p.browser.mode==='managed'&&JSON.stringify(p.browser.artifacts)===JSON.stringify(['chromium-1252','ffmpeg-1013','winldd-1007']),'QA browser policy changed.');return p;
}
async function walk(root,{ignore=[],ignorePrefixes=[]}={}){const files=[];async function visit(folder,relative=''){for(const entry of await readdir(folder,{withFileTypes:true})){requireQa(!entry.isSymbolicLink(),'Linked QA artifact.');const rel=relative?relative+'/'+entry.name:entry.name,full=path.join(folder,entry.name);if(entry.isDirectory()){if(!ignorePrefixes.some(prefix=>(rel+'/').startsWith(prefix)))await visit(full,rel);}else{requireQa(entry.isFile(),'Unsupported QA artifact.');if(!ignore.includes(rel))files.push(rel);}}}await visit(root);return files.sort();}
export async function verifyQaInventory(root,inventory,{ignore=[],ignorePrefixes=[]}={}){
 requireQa(plain(inventory)&&Array.isArray(inventory.files)&&inventory.files.length>0&&inventory.files.length<=2000,'QA artifact inventory is missing or oversized.');const expected=new Map();
 for(const row of inventory.files){requireQa(plain(row)&&Object.keys(row).sort().join(',')==='bytes,path,sha256'&&qaRelative(row.path)&&SHA.test(row.sha256)&&Number.isSafeInteger(row.bytes)&&row.bytes>=0&&!expected.has(row.path),'Invalid QA artifact inventory.');expected.set(row.path,row);}
 const files=await walk(root,{ignore,ignorePrefixes});requireQa(JSON.stringify(files)===JSON.stringify([...expected.keys()].sort()),'QA artifact file set differs from the exact pin.');
 let bytes=0;for(const relative of files){const row=expected.get(relative),filename=await qaPath(root,relative),s=await lstat(filename);requireQa(s.size===row.bytes&&await qaFileHash(filename)===row.sha256,'QA artifact bytes changed: '+relative);bytes+=row.bytes;}
 return {files:files.length,bytes,sha256:qaHash(JSON.stringify(inventory.files))};
}
export async function verifyQaDependencyPlan(sourceRoot){
 const policy=await qaPolicy(sourceRoot),pkg=await json(await qaPath(sourceRoot,'tools/qa/package.json')),lock=await json(await qaPath(sourceRoot,'tools/qa/package-lock.json'));
 requireQa(pkg.private===true&&pkg.packageManager==='npm@'+policy.npm&&pkg.engines?.node===policy.node&&JSON.stringify(pkg.devDependencies)===JSON.stringify({'@playwright/cli':policy.packages['@playwright/cli']})&&lock.lockfileVersion===3&&JSON.stringify(lock.packages?.['']?.devDependencies)===JSON.stringify(pkg.devDependencies),'QA package/lock mismatch.');
 requireQa(Object.keys(lock.packages).length===4,'Unexpected QA dependency chain.');
 requireQa(typeof policy.packagePlanSha256==='string'&&SHA.test(policy.packagePlanSha256)&&typeof policy.lockPlanSha256==='string'&&SHA.test(policy.lockPlanSha256)&&qaHash(JSON.stringify(pkg))===policy.packagePlanSha256&&qaHash(JSON.stringify(lock))===policy.lockPlanSha256,'The QA package/lock plan differs from its reviewed pin.');
 return {policy,pkg,lock};
}
export async function verifyQaPackages(sourceRoot){
 const {policy,lock}=await verifyQaDependencyPlan(sourceRoot);
 const modules=await qaPath(sourceRoot,'tools/qa/node_modules'),inventory=await json(await qaPath(sourceRoot,'tools/qa/'+policy.packageInventory)),combined=[];
 for(const[name,version]of Object.entries(policy.packages)){
  const entry=lock.packages['node_modules/'+name],packagePath=await qaPath(modules,name+'/package.json'),installed=await json(packagePath);
  requireQa(entry?.version===version&&entry.resolved==='https://registry.npmjs.org/'+name+'/-/'+(name.split('/').at(-1))+'-'+version+'.tgz'&&/^sha512-[A-Za-z0-9+/]+=*$/.test(entry.integrity)&&installed.name===name&&installed.version===version,'Installed QA dependency is not the exact lock version.');
  const root=await qaPath(modules,name),prefix=name+'/',subset={files:inventory.files.filter(r=>r.path.startsWith(prefix)).map(r=>({...r,path:r.path.slice(prefix.length)}))};combined.push({name,version,...await verifyQaInventory(root,subset)});
 }
 requireQa(inventory.format==='shipsimple-qa-file-inventory-v1'&&inventory.files.length===combined.reduce((n,p)=>n+p.files,0),'QA package inventory has foreign entries.');
 return {packages:combined,inventorySha256:await qaFileHash(await qaPath(sourceRoot,'tools/qa/'+policy.packageInventory))};
}
export function qaMode(environment=process.env){
 const mode=environment.SHIPSIMPLE_QA_BROWSER_MODE||'managed';requireQa(['managed','system-chrome'].includes(mode),'Choose a named QA browser mode.');
 if(mode==='system-chrome')requireQa(typeof environment.SHIPSIMPLE_QA_SYSTEM_CHROME==='string'&&path.isAbsolute(environment.SHIPSIMPLE_QA_SYSTEM_CHROME)&&typeof environment.SHIPSIMPLE_QA_ACCEPTANCE_LABEL==='string'&&/^[A-Za-z0-9 _.-]{1,100}$/.test(environment.SHIPSIMPLE_QA_ACCEPTANCE_LABEL),'System Chrome needs an explicit executable and separate acceptance label.');return mode;
}
async function inspectQaToolchainNow({sourceRoot=QA_ROOT,environment=process.env}={}){
 sourceRoot=path.resolve(sourceRoot);const policy=await qaPolicy(sourceRoot);requireQa(process.version==='v'+policy.node&&process.platform===policy.platform&&process.arch===policy.arch&&await qaFileHash(process.execPath)===policy.nodeSha256,'Use the exact reviewed bundled Windows x64 QA runtime.');
 const sources=await qaSourceIdentity(sourceRoot),packages=await verifyQaPackages(sourceRoot),mode=qaMode(environment);let browser,executable;
 if(mode==='managed'){
  const inventory=await json(await qaPath(sourceRoot,'tools/qa/'+policy.browserInventory));requireQa(inventory.format==='shipsimple-qa-browser-inventory-v1'&&inventory.platform===policy.platform&&inventory.arch===policy.arch&&JSON.stringify(inventory.artifacts)===JSON.stringify(policy.browser.artifacts)&&inventory.executable==='chromium-'+policy.browser.revision+'/chrome-win64/chrome.exe'&&inventory.version===policy.browser.version,'Managed QA browser inventory changed.');
  const root=await qaPath(sourceRoot,'tools/qa/.cache/browsers');const files=await verifyQaInventory(root,inventory,{ignore:policy.browser.artifacts.flatMap(p=>[p+'/INSTALLATION_COMPLETE',p+'/DEPENDENCIES_VALIDATED']),ignorePrefixes:['.links/']});executable=await qaPath(root,inventory.executable);
  browser={mode,name:'chromium',version:inventory.version,revision:policy.browser.revision,executableSha256:await qaFileHash(executable),content:files,acceptanceLabel:null};
 }else{
  executable=path.resolve(environment.SHIPSIMPLE_QA_SYSTEM_CHROME);requireQa(/^[A-Za-z]:[\\/]/.test(executable)&&path.basename(executable).toLowerCase()==='chrome.exe','System Chrome must be an explicit local chrome.exe, never a network path.');await qaPath(path.parse(executable).root,executable.slice(path.parse(executable).root.length).split(path.sep).join('/'));const s=await lstat(executable);requireQa(s.isFile()&&!s.isSymbolicLink(),'System Chrome must be an explicitly selected ordinary executable.');
  const product=(await run('powershell.exe',['-NoProfile','-NonInteractive','-File',await qaPath(sourceRoot,'scripts/qa/read-browser-version.ps1'),'-Executable',executable],{windowsHide:true})).stdout.trim();requireQa(/^\d+\.\d+\.\d+\.\d+$/.test(product),'System Chrome version could not be recorded.');
  browser={mode,name:'system-chrome',executablePath:executable,version:product,revision:null,executableSha256:await qaFileHash(executable),acceptanceLabel:environment.SHIPSIMPLE_QA_ACCEPTANCE_LABEL};
 }
 const cli=await qaPath(sourceRoot,'tools/qa/node_modules/@playwright/cli/playwright-cli.js');
 return {identity:{format:'shipsimple-qa-identity-v1',node:{version:process.version,sha256:await qaFileHash(process.execPath),platform:process.platform,arch:process.arch},sources,packages,browser,command:{executable:'node',cli:'tools/qa/node_modules/@playwright/cli/playwright-cli.js',cliSha256:await qaFileHash(cli),dynamicNpx:false}},cli,executable,sourceRoot};
}
export async function inspectQaToolchain(options){try{return await inspectQaToolchainNow(options);}catch(e){if(e.code==='ENOENT')qaFail('The pinned QA dependencies or managed browser are missing.');throw e;}}
export async function verifyQaIdentity(sourceRoot,identity){requireQa(identity?.format==='shipsimple-qa-identity-v1','QA identity is missing.');const current=await inspectQaToolchain({sourceRoot});requireQa(JSON.stringify(current.identity)===JSON.stringify(identity),'QA command, package, runtime or browser identity changed.');return true;}

export function qaProvenanceIdentity(identity){const value=structuredClone(identity);delete value.browser.executablePath;return {...value,format:'shipsimple-qa-provenance-identity-v1',privateExecutionProofRequired:true};}
export async function hasQaPolicy(sourceRoot){try{await lstat(path.join(sourceRoot,'tools/qa/policy.json'));return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}}
export async function verifyQaRunEvidence(sourceRoot,evidence){
 if(evidence&&Object.hasOwn(evidence,'testStorageScope'))validateHistoricalTestStorageScope(evidence.testStorageScope);
 requireQa(evidence?.format==='shipsimple-qa-run-v1'&&evidence.before?.format==='shipsimple-qa-identity-v1'&&JSON.stringify(evidence.before)===JSON.stringify(evidence.after),'QA before/after identity is missing or changed.');
 const b=evidence.before.browser;requireQa(b&&['managed','system-chrome'].includes(b.mode),'QA browser mode is missing.');
 const environment=b.mode==='system-chrome'?{SHIPSIMPLE_QA_BROWSER_MODE:'system-chrome',SHIPSIMPLE_QA_SYSTEM_CHROME:b.executablePath,SHIPSIMPLE_QA_ACCEPTANCE_LABEL:b.acceptanceLabel}:{SHIPSIMPLE_QA_BROWSER_MODE:'managed'};
 const actual=await inspectQaToolchain({sourceRoot,environment});requireQa(JSON.stringify(actual.identity)===JSON.stringify(evidence.before),'QA installed/source identity differs from the recorded execution.');
 requireQa(Array.isArray(evidence.sessions)&&evidence.sessions.length>0&&evidence.sessions.length<=200,'QA browser session evidence is missing.');const seen=new Set();
 for(const row of evidence.sessions){requireQa(typeof row.session==='string'&&!seen.has(row.session)&&row.opened===true&&row.closed===true&&row.browserVersion===b.version&&row.executableSha256===b.executableSha256,'Actual QA launch/readback/closure evidence is incomplete.');seen.add(row.session);}
 return true;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{requireQa(process.argv.length===2,'Usage: node scripts/qa/toolchain.mjs');console.log(JSON.stringify((await inspectQaToolchain()).identity));}catch(e){console.error(e.message);process.exitCode=1;}
}
