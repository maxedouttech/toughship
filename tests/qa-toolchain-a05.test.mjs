import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,copyFile,rm,lstat,symlink,readdir} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {QA_FILES,QA_ROOT,qaHash,qaPath,qaMode,qaSourceIdentity,verifyQaInventory,verifyQaPackages,inspectQaToolchain,verifyQaRunEvidence,qaProvenanceIdentity} from '../scripts/qa/toolchain.mjs';
import {qaOpenArguments} from '../scripts/qa/runner.mjs';
import {provisionQa} from '../scripts/qa/provision.mjs';
const run=promisify(execFile);
async function temporary(t){const root=await mkdtemp(path.join(os.tmpdir(),'shipsimple-qa-a05-'));t.after(async()=>{assert.equal(path.dirname(path.resolve(root)),path.resolve(os.tmpdir()));assert.ok(path.basename(root).startsWith('shipsimple-qa-a05-'));await rm(root,{recursive:true,force:true});});return root;}
async function put(root,relative,text){const f=path.join(root,relative);await mkdir(path.dirname(f),{recursive:true});await writeFile(f,text);return f;}
async function source(t){const root=await temporary(t);for(const relative of QA_FILES){const f=path.join(root,relative);await mkdir(path.dirname(f),{recursive:true});await copyFile(path.join(QA_ROOT,relative),f);}return root;}
const invalid=e=>e.code==='QA_TOOLCHAIN_INVALID';

test('tracked QA policy pins the actual observed CLI alpha chain and npm SRI lock',async()=>{
 const policy=JSON.parse(await readFile(path.join(QA_ROOT,'tools/qa/policy.json'),'utf8')),lock=JSON.parse(await readFile(path.join(QA_ROOT,'tools/qa/package-lock.json'),'utf8'));
 assert.equal(policy.node,'24.22.1');assert.equal(policy.nodeSha256,'d702daa815eabbff763c7d3808e235cf031cf2ca70211b56847bc72f51e240e5');assert.equal(policy.packages['@playwright/cli'],'0.1.23');assert.equal(policy.packages.playwright,'1.65.0-alpha-2026-10-30');assert.equal(Object.keys(lock.packages).length,4);
 for(const[name,version]of Object.entries(policy.packages)){assert.equal(lock.packages['node_modules/'+name].version,version);assert.match(lock.packages['node_modules/'+name].integrity,/^sha512-/);}
 const sources=await qaSourceIdentity(QA_ROOT);assert.equal(Object.keys(sources).length,QA_FILES.length);assert.ok(Object.keys(sources).includes('tools/qa/browser-win32-x64-files.json'));
});

test('inventory checks reject altered bytes, extra files, missing files and traversal paths',async t=>{
 const root=await temporary(t);await put(root,'a.js','original');const inventory={files:[{path:'a.js',bytes:8,sha256:qaHash('original')}]};assert.equal((await verifyQaInventory(root,inventory)).files,1);
 await put(root,'a.js','modified');await assert.rejects(verifyQaInventory(root,inventory),invalid);await put(root,'a.js','original');await put(root,'extra.js','unexpected');await assert.rejects(verifyQaInventory(root,inventory),invalid);await rm(path.join(root,'extra.js'));await rm(path.join(root,'a.js'));await assert.rejects(verifyQaInventory(root,inventory),invalid);
 await assert.rejects(verifyQaInventory(root,{files:[{path:'../outside',bytes:0,sha256:qaHash('')}]}),invalid);
});

test('linked QA cache/artifact paths cannot redirect verification or provisioning',async t=>{
 const root=await temporary(t),target=path.join(root,'original'),linked=path.join(root,'linked');await mkdir(target);await put(target,'a.js','original');await symlink(target,linked,'junction');
 await assert.rejects(qaPath(root,'linked/a.js'),invalid);await assert.rejects(verifyQaInventory(root,{files:[{path:'original/a.js',bytes:8,sha256:qaHash('original')}]}),invalid);assert.equal(await readFile(path.join(target,'a.js'),'utf8'),'original');
});

test('managed mode is default and system Chrome requires an explicit independent acceptance label',()=>{
 assert.equal(qaMode({}),'managed');assert.throws(()=>qaMode({SHIPSIMPLE_QA_BROWSER_MODE:'latest'}),invalid);assert.throws(()=>qaMode({SHIPSIMPLE_QA_BROWSER_MODE:'system-chrome'}),invalid);
 assert.equal(qaMode({SHIPSIMPLE_QA_BROWSER_MODE:'system-chrome',SHIPSIMPLE_QA_SYSTEM_CHROME:path.resolve('SYNTHETIC chrome.exe'),SHIPSIMPLE_QA_ACCEPTANCE_LABEL:'Separate installed Chrome acceptance'}),'system-chrome');
});

test('command adaptation selects only the explicit pinned config and retains normal action arguments',()=>{
 assert.deepEqual(qaOpenArguments(['open','http://127.0.0.1:50000/','--browser','chrome'],'owned-config.json'),['open','http://127.0.0.1:50000/','--config','owned-config.json']);assert.deepEqual(qaOpenArguments(['open','about:blank'],'owned'),['open','about:blank','--config','owned']);
 assert.deepEqual(qaOpenArguments(['run-code','async page=>page.title()'],'owned'),['run-code','async page=>page.title()']);
 for(const args of [['open','--config','outside'],['open','--profile=outside'],['open','--persistent'],['open','--browser','firefox'],['attach'],['kill-all']])assert.throws(()=>qaOpenArguments(args,'owned'),invalid);
});

test('package/lock mismatch fails before installed code can be resolved',async t=>{
 const root=await source(t),file=path.join(root,'tools/qa/package-lock.json'),lock=JSON.parse(await readFile(file,'utf8'));lock.packages[''].devDependencies['@playwright/cli']='0.0.0';await writeFile(file,JSON.stringify(lock));await assert.rejects(verifyQaPackages(root),invalid);
});

test('provisioning refuses a detected active run before the npm executable is invoked',async t=>{
 const root=await source(t),marker=path.join(root,'npm-invoked'),npm=await put(root,'SYNTHETIC-npm.mjs',"import {writeFileSync} from 'node:fs';writeFileSync("+JSON.stringify(marker)+",'unexpected');console.log('10.9.2');");await mkdir(path.join(root,'tools/qa/.cache/runs/SYNTHETIC-active'),{recursive:true});
 await assert.rejects(provisionQa({sourceRoot:root,npmCli:npm}),invalid);await assert.rejects(lstat(marker),{code:'ENOENT'});
});

test('unreviewed dependency/workspace/lock plans are refused before npm invocation or cache creation',async t=>{
 for(const mode of ['workspace','floating','resolved','integrity']){
  const root=await source(t),marker=path.join(root,'npm-invoked'),npm=await put(root,'SYNTHETIC-npm.mjs',"import {writeFileSync} from 'node:fs';writeFileSync("+JSON.stringify(marker)+",'unexpected');console.log('10.9.2');"),relative=mode==='workspace'||mode==='floating'?'tools/qa/package.json':'tools/qa/package-lock.json',file=path.join(root,relative),value=JSON.parse(await readFile(file,'utf8'));
  if(mode==='workspace')value.workspaces=['../../SYNTHETIC-outside'];else if(mode==='floating')value.devDependencies['@playwright/cli']='latest';else if(mode==='resolved')value.packages['node_modules/@playwright/cli'].resolved='git+ssh://SYNTHETIC.invalid/unreviewed';else value.packages['node_modules/@playwright/cli'].integrity='sha512-SYNTHETIC';
  await writeFile(file,JSON.stringify(value));await assert.rejects(provisionQa({sourceRoot:root,npmCli:npm}),invalid);await assert.rejects(lstat(marker),{code:'ENOENT'});await assert.rejects(lstat(path.join(root,'tools/qa/.cache')),{code:'ENOENT'});
 }
});

test('missing QA installation rejects at module entry before a fixture marker or browser profile exists',async t=>{
 const root=await source(t),marker=path.join(root,'fixture-started.txt'),runner=await put(root,'tests/controlled-run.mjs',"import {createQaRunner} from '../scripts/qa/runner.mjs';import {writeFile} from 'node:fs/promises';await createQaRunner(import.meta.url);await writeFile('fixture-started.txt','SYNTHETIC fixture started');");
 const failure=await run(process.execPath,[runner],{cwd:root,windowsHide:true}).then(()=>null,e=>e);assert.ok(failure);await assert.rejects(lstat(marker),{code:'ENOENT'});await assert.rejects(lstat(path.join(root,'tools/qa/.cache')),{code:'ENOENT'});
});

test('installed managed identity binds all packages, supporting browser artifacts and actual runtime without changing environment',async()=>{
 const before={...process.env},identity=(await inspectQaToolchain()).identity;assert.equal(identity.browser.mode,'managed');assert.equal(identity.browser.revision,'1252');assert.equal(identity.browser.content.files,308);assert.equal(identity.packages.packages.length,3);assert.equal(identity.command.dynamicNpx,false);assert.equal(identity.browser.executableSha256,'7ca0cf1b2cba9b9ec812a8e3df2cb92a5ddbea8c7013b8d71d589a43589fad21');assert.deepEqual({...process.env},before);
});

test('QA evidence verifier rejects changed source/browser identity and an unclosed or wrong-version session',async()=>{
 const identity=(await inspectQaToolchain()).identity,valid={format:'shipsimple-qa-run-v1',before:identity,after:structuredClone(identity),sessions:[{session:'SYNTHETIC model-only receipt',opened:true,closed:true,browserVersion:identity.browser.version,executableSha256:identity.browser.executableSha256}]};
 assert.equal(await verifyQaRunEvidence(QA_ROOT,valid),true);
 for(const change of [e=>e.after.command.dynamicNpx=true,e=>{e.before.sources['tools/qa/package-lock.json']='a'.repeat(64);e.after=structuredClone(e.before);},e=>e.sessions[0].closed=false,e=>e.sessions[0].browserVersion='0.0.0.0',e=>e.sessions=[]]){const bad=structuredClone(valid);change(bad);await assert.rejects(verifyQaRunEvidence(QA_ROOT,bad),invalid);}
});

test('all migrated app runners preflight QA before spawning and attach its original evidence without npx fallback',async()=>{
 let count = 0;
 for (const name of await readdir(path.join(QA_ROOT, 'tests'))) {
   if (!name.endsWith('-run.mjs')) continue;
   const text = await readFile(path.join(QA_ROOT, 'tests', name), 'utf8');
   assert.equal(text.includes('npx-cli.js'), false, name);
   assert.doesNotMatch(text, /'--package'\s*,\s*'@playwright\/cli'/, name);
   const preflight = text.search(/const\s+qaToolchain\s*=\s*await\s+createQaRunner\(import\.meta\.url\)/);
   if (preflight < 0) continue;
   count++;
   const spawn = text.search(/\bfixture\s*=\s*spawn\(/);
   if (spawn >= 0) assert.ok(preflight < spawn, name);
   assert.match(text, /\btoolchain\s*:\s*qaToolchain\.evidence\b/, name);
   assert.match(text, /qaToolchain\.exec\(session\s*,\s*args\s*,/, name);
 }
 assert.ok(count>=102);for(const folder of ['scripts/qa','scripts/release'])for(const name of await readdir(path.join(QA_ROOT,folder)))if(/\.(mjs|ps1|json)$/.test(name))assert.ok(QA_FILES.includes(folder+'/'+name),'QA/release execution helper missing from identity: '+name);
});

test('public QA provenance omits the absolute selected Chrome path and cannot masquerade as a private execution proof',()=>{const original={format:'shipsimple-qa-identity-v1',browser:{mode:'system-chrome',executablePath:'C:/SYNTHETIC PRIVATE NAME/chrome.exe',version:'1.2.3.4',executableSha256:'a'.repeat(64)}};const publicValue=qaProvenanceIdentity(original);assert.equal(Object.hasOwn(publicValue.browser,'executablePath'),false);assert.equal(publicValue.format,'shipsimple-qa-provenance-identity-v1');assert.equal(publicValue.privateExecutionProofRequired,true);assert.equal(original.browser.executablePath,'C:/SYNTHETIC PRIVATE NAME/chrome.exe');});
