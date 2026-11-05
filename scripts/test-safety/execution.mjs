import {mkdtemp,mkdir,lstat,realpath,writeFile,readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {TEST_STORAGE_MODE,TEST_STORAGE_FORMAT,TEST_STORAGE_PREFIX,TEST_STORAGE_ENV,requireTestStorageScope,testChildEnvironment,testNodeArguments,isIsolatedTestProcess} from '../../lib/test-storage-scope.mjs';
import {directoryIdentity,assertOriginalDirectoryProof} from '../../lib/directory-acl-proof.mjs';

const preload=fileURLToPath(new URL('./preload.mjs',import.meta.url));
const fail=message=>{throw Object.assign(Error(message),{name:'TestStorageScopeError',code:'TEST_STORAGE_REGISTRATION_FAILED'});};
async function checkedParent(folder){const absolute=path.resolve(folder),parsed=path.parse(absolute);let current=parsed.root;for(const part of absolute.slice(parsed.root.length).split(path.sep).filter(Boolean)){current=path.join(current,part);const info=await lstat(current,{bigint:true});if(!info.isDirectory()||info.isSymbolicLink()||path.resolve(await realpath(current)).toLowerCase()!==current.toLowerCase())fail('The test root parent uses a link or changed location.');}return absolute;}

/** Allocation only; this module deliberately performs no recursive deletion.
 * A retained root is not evidence that its children stopped successfully. */
export async function createTestExecution({environment=process.env,omitNodeTestContext=false}={}){
 if(typeof omitNodeTestContext!=='boolean')throw TypeError('Choose an explicit independent Node harness flag.');
 // Apply only after the inherited scope, four roots and preload are validated.
 // A nested release runner owns a new harness, not its parent's IPC channel.
 const childEnvironmentFor=value=>{if(!omitNodeTestContext)return value;const independent={...value};delete independent.NODE_TEST_CONTEXT;return Object.freeze(independent);};
 if(environment[TEST_STORAGE_ENV.mode]!==undefined||environment[TEST_STORAGE_ENV.descriptor]!==undefined){
  const descriptor=requireTestStorageScope(),childEnvironment=childEnvironmentFor(testChildEnvironment(environment));return {owned:false,descriptor,environment:childEnvironment,nodeArguments:testNodeArguments,async recordClosed(){throw Error('Only the original test execution may record its closed state.');}};
 }
 if(isIsolatedTestProcess())fail('A declared test process needs an inherited descriptor. Start it through the isolated test launcher.');
 const parent=await checkedParent(os.tmpdir());if(TEST_STORAGE_PREFIX!=='shipsimple-test-run-'||path.dirname(path.join(parent,TEST_STORAGE_PREFIX))!==parent)fail('The reviewed test-run prefix is invalid.');
 const root=await mkdtemp(path.join(parent,TEST_STORAGE_PREFIX));let original;
 try{
 const info=await lstat(root,{bigint:true});if(!info.isDirectory()||info.isSymbolicLink())fail('The newly allocated test root changed. Keep it for review.');original=directoryIdentity(info);const check=()=>assertOriginalDirectoryProof(root,original);check();
 // This affects only the freshly allocated, identity-checked run directory.
 if(process.platform==='win32'){const {restrictWindowsDirectory}=await import('../../lib/store.mjs');check();await restrictWindowsDirectory(root,{expectedIdentity:original});check();}
 const descriptor={format:TEST_STORAGE_FORMAT,nonce:randomUUID(),root,identity:original,marker:path.join(root,'.shipsimple-test-scope.json'),preload},raw=JSON.stringify(descriptor);
 check();await writeFile(descriptor.marker,raw,{flag:'wx',mode:0o600});check();
 const childEnvironment={...environment,[TEST_STORAGE_ENV.mode]:TEST_STORAGE_MODE,[TEST_STORAGE_ENV.descriptor]:raw,LOCALAPPDATA:path.join(root,'LocalAppData'),APPDATA:path.join(root,'Roaming'),TEMP:path.join(root,'Temp'),TMP:path.join(root,'Temp'),NODE_OPTIONS:'--import='+JSON.stringify(pathToFileURL(preload).href)};
 for(const directory of new Set([childEnvironment.LOCALAPPDATA,childEnvironment.APPDATA,childEnvironment.TEMP])){check();await mkdir(directory,{mode:0o700});check();}
 const validate=async()=>{check();const marker=await readFile(descriptor.marker,'utf8');check();if(marker!==raw)fail('The registered test root or descriptor changed. Keep it for review.');};
 await validate();let closed=false;
 return {owned:true,descriptor:Object.freeze({...descriptor,identity:Object.freeze({...descriptor.identity})}),environment:Object.freeze(childEnvironmentFor(childEnvironment)),nodeArguments:args=>['--import',pathToFileURL(preload).href,...args],async recordClosed({ownedChildrenClosed,verifiedBy}={}){if(ownedChildrenClosed!==true||typeof verifiedBy!=='string'||!verifiedBy.trim()||verifiedBy.length>200)fail('Independently verify owned child/browser/fixture shutdown before recording a closed test run.');await validate();check();if(closed)return;await writeFile(path.join(root,'.shipsimple-test-closed.json'),JSON.stringify({format:'shipsimple-isolated-test-closed-v1',nonce:descriptor.nonce,closedAt:new Date().toISOString(),verifiedBy,ownedChildrenClosed:true,rootRetained:true}),{flag:'wx',mode:0o600});check();closed=true;}};
 }catch(error){Object.defineProperty(error,'testRunRegistration',{value:Object.freeze({root,identity:original||null,state:'incomplete',rootRetained:true}),enumerable:true});throw error;}
}
