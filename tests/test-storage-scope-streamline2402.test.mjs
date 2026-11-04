// Source-only adversarial definitions. Root must clear execution separately.
// Every target and retained move is inside the original outer registered root.
// No file/directory deletion, global environment mutation or grandchild launch.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,lstat,readFile,writeFile,rename,symlink} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {requireTestStorageScope,assertTestStoragePath,testChildEnvironment,testNodeArguments,TEST_STORAGE_ENV,TEST_STORAGE_PREFIX} from '../lib/test-storage-scope.mjs';
import {directoryIdentity,assertOriginalDirectoryProof} from '../lib/directory-acl-proof.mjs';

const scopeUrl=new URL('../lib/test-storage-scope.mjs',import.meta.url).href;
const storageUrl=new URL('../lib/storage-fs.mjs',import.meta.url).href;

async function nestedScope({ownedPreload=false}={}){
 const outer=requireTestStorageScope(),checkOuter=()=>assertOriginalDirectoryProof(outer.root,outer.identity);
 const prefix=path.join(outer.root,TEST_STORAGE_PREFIX);checkOuter();assertTestStoragePath(prefix);
 const root=await mkdtemp(prefix);checkOuter();assertTestStoragePath(root);
 const identity=directoryIdentity(await lstat(root,{bigint:true}));checkOuter();
 const check=target=>{checkOuter();assertOriginalDirectoryProof(root,identity);assertTestStoragePath(target);};
 const make=async directory=>{check(directory);await mkdir(directory,{mode:0o700});check(directory);};
 const write=async(file,value)=>{check(file);await writeFile(file,value,{flag:'wx',mode:0o600});check(file);};
 let preload=outer.preload,programDirectory;
 if(ownedPreload){programDirectory=path.join(root,'owned-program');await make(programDirectory);preload=path.join(programDirectory,'preload.mjs');await write(preload,'import '+JSON.stringify(pathToFileURL(outer.preload).href)+';\n');}
 const descriptor={...outer,nonce:randomUUID(),root,identity,marker:path.join(root,'.shipsimple-test-scope.json'),preload},raw=JSON.stringify(descriptor);
 await write(descriptor.marker,raw);
 const env={...testChildEnvironment(),[TEST_STORAGE_ENV.descriptor]:raw,LOCALAPPDATA:path.join(root,'LocalAppData'),APPDATA:path.join(root,'Roaming'),TEMP:path.join(root,'Temp'),TMP:path.join(root,'Temp')};
 for(const directory of new Set([env.LOCALAPPDATA,env.APPDATA,env.TEMP]))await make(directory);
 const target=path.join(root,'owned-data.txt');await write(target,'owned original data');
 return {outer,root,descriptor,raw,env,target,programDirectory,check,make,write};
}

function probe(t,scope,afterSignal){
 const code=`import {requireTestStorageScope,testNodeArguments} from ${JSON.stringify(scopeUrl)};import {readFile} from ${JSON.stringify(storageUrl)};requireTestStorageScope();const first=await readFile(${JSON.stringify(scope.target)},'utf8');const originalArguments=testNodeArguments([]);console.log('READY');process.stdin.once('data',async()=>{try{${afterSignal}}catch(error){console.log(JSON.stringify({code:error.code,first}));}finally{process.stdin.destroy();}});`;
 const child=spawn(process.execPath,testNodeArguments(['--input-type=module','-e',code]),{env:scope.env,windowsHide:true,stdio:['pipe','pipe','pipe']});
 let stdout='',stderr='',finished=false,resolveReady,rejectReady;
 child.stdin.on('error',()=>{});
 const ready=new Promise((resolve,reject)=>{resolveReady=resolve;rejectReady=reject;}),timer=setTimeout(()=>rejectReady(Error('The owned scope probe did not become ready.')),30000);
 child.stdout.on('data',chunk=>{stdout+=chunk;if(/READY\r?\n/.test(stdout)){clearTimeout(timer);resolveReady();}});child.stderr.on('data',chunk=>{stderr+=chunk;});
 const done=new Promise((resolve,reject)=>{child.once('error',error=>{clearTimeout(timer);rejectReady(error);reject(error);});child.once('exit',exitCode=>{clearTimeout(timer);if(!/READY\r?\n/.test(stdout))rejectReady(Error(stderr||'The scope probe ended before capture.'));resolve({exitCode,stdout,stderr});});});done.catch(()=>{});
 const finish=()=>{if(!finished){finished=true;child.stdin.end('continue');}};
 // Close only this owned child/pipes. All created folders and files are retained.
 t.after(async()=>{finish();await done;});
 return {ready,async result(){finish();const value=await done;assert.equal(value.exitCode,0,value.stderr);return JSON.parse(value.stdout.trim().split(/\r?\n/).at(-1));}};
}

test('a changed exact marker between two guarded IO calls refuses the second operation',async t=>{
 const f=await nestedScope(),held=probe(t,f,`const second=await readFile(${JSON.stringify(f.target)},'utf8');console.log(JSON.stringify({accepted:true,first,second}));`);
 await held.ready;f.check(f.descriptor.marker);await writeFile(f.descriptor.marker,f.raw+' ',{flag:'r+'});f.check(f.descriptor.marker);
 const result=await held.result();assert.equal(result.first,'owned original data');assert.equal(result.code,'TEST_STORAGE_SCOPE_CHANGED');assert.equal(result.accepted,undefined);assert.equal(result.second,undefined);
 f.check(f.target);assert.equal(await readFile(f.target,'utf8'),'owned original data');assert.equal(await readFile(f.descriptor.marker,'utf8'),f.raw+' ');
});

test('child arguments recheck an owned preload ancestor after it becomes an owned junction',async t=>{
 const f=await nestedScope({ownedPreload:true}),held=probe(t,f,`const second=await readFile(${JSON.stringify(f.target)},'utf8');try{const args=testNodeArguments([]);console.log(JSON.stringify({accepted:true,first,second,args}));}catch(error){console.log(JSON.stringify({code:error.code,first,second,originalArguments}));}`);
 await held.ready;
 const retained=path.join(f.root,'retained-original-program'),replacement=path.join(f.root,'owned-replacement-program');await f.make(replacement);await f.write(path.join(replacement,'preload.mjs'),'throw Error(\'THIS_REPLACEMENT_MUST_NOT_EXECUTE\');\n');
 for(const target of [f.programDirectory,retained,replacement])f.check(target);
 await rename(f.programDirectory,retained);f.check(retained);f.check(replacement);f.check(f.programDirectory);
 await symlink(replacement,f.programDirectory,process.platform==='win32'?'junction':'dir');
 const result=await held.result();assert.equal(result.first,'owned original data');assert.equal(result.second,'owned original data');assert.equal(result.code,'TEST_STORAGE_LINK_REJECTED');assert.equal(result.accepted,undefined);assert.ok(result.originalArguments.includes(pathToFileURL(f.descriptor.preload).href));
 f.check(retained);f.check(replacement);assert.equal((await lstat(f.programDirectory)).isSymbolicLink(),true);assert.ok((await lstat(retained)).isDirectory());assert.ok((await lstat(replacement)).isDirectory());
});
