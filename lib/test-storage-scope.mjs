// Accident-prevention boundary for test processes, not a JavaScript sandbox.
import {lstatSync,realpathSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

export const TEST_STORAGE_MODE='isolated-v1';
export const TEST_STORAGE_FORMAT='shipsimple-isolated-test-scope-v1';
export const TEST_STORAGE_PREFIX='shipsimple-test-run-';
export const TEST_STORAGE_ENV=Object.freeze({mode:'SHIPSIMPLE_TEST_MODE',descriptor:'SHIPSIMPLE_TEST_SCOPE'});
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const folded=value=>process.platform==='win32'?value.toLowerCase():value;
const same=(a,b)=>folded(path.resolve(a))===folded(path.resolve(b));
const within=(root,target)=>same(root,target)||folded(path.resolve(target)).startsWith(folded(path.resolve(root))+path.sep);
const fail=(code,message)=>{throw Object.assign(Error(message),{name:'TestStorageScopeError',code});};
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const exact=(value,keys)=>object(value)&&Object.keys(value).length===keys.length&&Object.keys(value).every(key=>keys.includes(key));
const identity=info=>({device:String(info.dev),inode:String(info.ino),birthtimeNs:String(info.birthtimeNs)});
const testEntries=fileURLToPath(new URL('../tests/',import.meta.url));let captured;

function declared(){return captured!==undefined||process.env[TEST_STORAGE_ENV.mode]!==undefined||process.env[TEST_STORAGE_ENV.descriptor]!==undefined||process.env.NODE_TEST_CONTEXT!==undefined||process.execArgv.some(arg=>arg==='--test'||arg.startsWith('--test='))||!!process.argv[1]&&within(testEntries,path.resolve(process.argv[1]));}
export function isIsolatedTestProcess(){return declared();}

function checkAncestors(target,{missing=false}={}){
 const absolute=path.resolve(target),parsed=path.parse(absolute);let current=parsed.root;
 for(const part of absolute.slice(parsed.root.length).split(path.sep).filter(Boolean)){
  current=path.join(current,part);let info;try{info=lstatSync(current,{bigint:true});}catch(error){if(missing&&error.code==='ENOENT')return;fail('TEST_STORAGE_PATH_UNAVAILABLE','The registered test path cannot be checked. No store was opened.');}
  if(info.isSymbolicLink()||!same(realpathSync(current),current))fail('TEST_STORAGE_LINK_REJECTED','A test path uses a link or changed location. No store was opened.');
  if(current!==absolute&&!info.isDirectory())fail('TEST_STORAGE_PATH_INVALID','A test path ancestor is not a directory.');
 }
}

function decode(raw){
 if(typeof raw!=='string'||raw.length<2||Buffer.byteLength(raw)>16384)fail('TEST_STORAGE_SCOPE_REQUIRED','Use the isolated test launcher before importing or opening application storage.');
 let value;try{value=JSON.parse(raw);}catch{fail('TEST_STORAGE_SCOPE_INVALID','The inherited isolated-test descriptor is malformed.');}
 if(!exact(value,['format','nonce','root','identity','marker','preload'])||value.format!==TEST_STORAGE_FORMAT||!UUID.test(value.nonce)||typeof value.root!=='string'||!path.isAbsolute(value.root)||path.resolve(value.root)!==value.root||!path.basename(value.root).startsWith(TEST_STORAGE_PREFIX)||path.basename(value.root).length<=TEST_STORAGE_PREFIX.length||!exact(value.identity,['device','inode','birthtimeNs'])||!/^\d+$/.test(value.identity.device)||!/^\d+$/.test(value.identity.inode)||!/^\d+$/.test(value.identity.birthtimeNs)||value.marker!==path.join(value.root,'.shipsimple-test-scope.json')||typeof value.preload!=='string'||!path.isAbsolute(value.preload))fail('TEST_STORAGE_SCOPE_INVALID','The inherited isolated-test descriptor cannot be verified.');
 return value;
}

function scope(){
 if(!declared())fail('TEST_STORAGE_SCOPE_REQUIRED','Run this test with scripts/test-safety/launch.mjs.');
 const mode=process.env[TEST_STORAGE_ENV.mode],raw=process.env[TEST_STORAGE_ENV.descriptor];
 if(mode!==TEST_STORAGE_MODE)fail('TEST_STORAGE_SCOPE_REQUIRED','A declared test process needs its original isolated storage scope.');
 if(captured&&(captured.raw!==raw||captured.mode!==mode))fail('TEST_STORAGE_SCOPE_CHANGED','The inherited test scope changed during this process.');
 const value=captured?.value||decode(raw);
 checkAncestors(value.root);const rootInfo=lstatSync(value.root,{bigint:true});
 if(!rootInfo.isDirectory()||JSON.stringify(identity(rootInfo))!==JSON.stringify(value.identity))fail('TEST_STORAGE_ROOT_CHANGED','The original registered test root changed. No store was opened.');
 checkAncestors(value.marker);const marker=lstatSync(value.marker,{bigint:true});if(!marker.isFile()||marker.size>16384n)fail('TEST_STORAGE_SCOPE_CHANGED','The registered test descriptor is unavailable.');
 let saved;try{saved=readFileSync(value.marker,'utf8');}catch{fail('TEST_STORAGE_SCOPE_CHANGED','The registered test descriptor cannot be read.');}
 if(saved!==raw)fail('TEST_STORAGE_SCOPE_CHANGED','The registered test descriptor or nonce changed.');
 checkAncestors(value.preload);if(!lstatSync(value.preload,{bigint:true}).isFile())fail('TEST_STORAGE_SCOPE_INVALID','The original test preload is unavailable.');
 if(!captured)captured=Object.freeze({mode,raw,value:Object.freeze({...value,identity:Object.freeze({...value.identity})})});
 return captured.value;
}

export function requireTestStorageScope(){const value=scope();return Object.freeze({...value,identity:Object.freeze({...value.identity})});}

export function assertTestStoragePath(directory){
 if(!declared())return true;const value=scope();
 if(typeof directory!=='string'||!directory.trim())fail('TEST_STORAGE_DIRECTORY_REQUIRED','Isolated tests need an explicit owned storage path.');
 const target=path.resolve(directory);if(!within(value.root,target))fail('TEST_STORAGE_OUTSIDE_ROOT','The requested storage path is outside this isolated test run. No store was opened.');
 checkAncestors(target,{missing:true});scope();return true;
}

export function assertTestNativeEffect(effect,{target,injected=false}={}){
 if(!declared())return true;scope();
 if(typeof effect!=='string'||!effect.trim())fail('TEST_NATIVE_EFFECT_REJECTED','Name the explicit test boundary before a native effect.');
 // Only trusted injected code may claim an effect is virtual. Never copy this
 // option from a request or a saved business record.
 if(injected===true)return true;
 if(['storage-acl','dpapi','startup-file','desktop-shortcut'].includes(effect)&&typeof target==='string'&&target.trim()){assertTestStoragePath(target);return true;}
 fail('TEST_NATIVE_EFFECT_REJECTED','Isolated tests cannot use the real Windows '+effect+' target. Inject a safe boundary or an explicit owned target.');
}

export function testChildEnvironment(overrides={}){
 const value=scope();if(!object(overrides))throw TypeError('Use an explicit child environment object.');
 for(const key of [TEST_STORAGE_ENV.mode,TEST_STORAGE_ENV.descriptor])if(Object.hasOwn(overrides,key)&&overrides[key]!==process.env[key])fail('TEST_STORAGE_SCOPE_CHANGED','A child process cannot replace or remove its inherited test scope.');
 const environment={...process.env,...overrides,[TEST_STORAGE_ENV.mode]:TEST_STORAGE_MODE,[TEST_STORAGE_ENV.descriptor]:captured.raw};
 for(const key of ['LOCALAPPDATA','APPDATA','TEMP','TMP']){if(typeof environment[key]!=='string')fail('TEST_STORAGE_ENVIRONMENT_INVALID','The child test environment is missing its owned '+key+' path.');assertTestStoragePath(environment[key]);}
 const preload='--import='+JSON.stringify(pathToFileURL(value.preload).href);
 if(Object.hasOwn(overrides,'NODE_OPTIONS')&&overrides.NODE_OPTIONS!==process.env.NODE_OPTIONS&&overrides.NODE_OPTIONS!==preload)fail('TEST_STORAGE_SCOPE_CHANGED','A child process cannot replace the original test preload.');
 environment.NODE_OPTIONS=preload;return environment;
}

export function testNodeArguments(args){const value=scope();if(!Array.isArray(args)||args.some(arg=>typeof arg!=='string'||/[\u0000\r\n]/.test(arg)))throw TypeError('Use literal Node argument arrays.');return ['--import',pathToFileURL(value.preload).href,...args];}
