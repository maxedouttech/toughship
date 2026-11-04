import * as native from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {assertTestStoragePath,isIsolatedTestProcess,requireTestStorageScope} from './test-storage-scope.mjs';

// This adapter is imported explicitly by storage modules. It never patches
// global fs. Production receives the original native arguments and handles.
function targetPath(value){return value instanceof URL?fileURLToPath(value):value;}
function guard(value){return assertTestStoragePath(targetPath(value));}
function metadataGuard(value){
 if(!isIsolatedTestProcess())return true;
 const scope=requireTestStorageScope(),target=targetPath(value);
 if(typeof target==='string'&&target.trim()){
  const relative=path.relative(path.resolve(target),scope.root);
  // Link checks must inspect ancestors to reach the owned root. Only metadata
  // methods receive this exception, after the original scope was revalidated.
  if(relative!==''&&relative!=='..'&&!relative.startsWith('..'+path.sep)&&!path.isAbsolute(relative))return true;
 }
 return guard(value);
}
export {guard as assertStorageFilePath,metadataGuard as assertStorageMetadataPath};
const one=(operation,check=guard)=>async(target,...args)=>{check(target);return operation(target,...args);};
const two=operation=>async(source,destination,...args)=>{guard(source);guard(destination);return operation(source,destination,...args);};

export const mkdir=one(native.mkdir),readFile=one(native.readFile),writeFile=one(native.writeFile),appendFile=one(native.appendFile);
export const readdir=one(native.readdir),unlink=one(native.unlink),rm=one(native.rm),rmdir=one(native.rmdir);
export const access=one(native.access),statfs=one(native.statfs),truncate=one(native.truncate),chmod=one(native.chmod),chown=one(native.chown),utimes=one(native.utimes);
export const lstat=one(native.lstat,metadataGuard),stat=one(native.stat,metadataGuard),realpath=one(native.realpath,metadataGuard);
export const rename=two(native.rename),link=two(native.link),copyFile=two(native.copyFile);

const guardedHandlePromiseMethods=new Set(['read','readv','readFile','write','writev','writeFile','appendFile','truncate','stat','sync','datasync','chmod','chown','utimes']);
const guardedHandleStreamMethods=new Set(['readLines','createReadStream','readableWebStream','createWriteStream']);
function fileHandle(handle,target){
 if(!isIsolatedTestProcess())return handle;
 return new Proxy(handle,{get(original,key){
  const value=Reflect.get(original,key,original);if(typeof value!=='function')return value;
  if(guardedHandlePromiseMethods.has(key))return async(...args)=>{guard(target);return Reflect.apply(value,original,args);};
  if(guardedHandleStreamMethods.has(key))return (...args)=>{guard(target);return Reflect.apply(value,original,args);};
  // close/asyncDispose must still release the original handle after a refusal.
  return value.bind(original);
 }});
}
export async function open(target,...args){guard(target);return fileHandle(await native.open(target,...args),target);}

function directoryHandle(handle,target){
 if(!isIsolatedTestProcess())return handle;
 return new Proxy(handle,{get(original,key){
  if(key===Symbol.asyncIterator)return async function*(){
   try{while(true){guard(target);const entry=await original.read();if(entry===null)return;yield entry;}}
   finally{try{await original.close();}catch(error){if(error.code!=='ERR_DIR_CLOSED')throw error;}}
  };
  const value=Reflect.get(original,key,original);if(typeof value!=='function')return value;
  if(key==='readSync')return (...args)=>{guard(target);return Reflect.apply(value,original,args);};
  if(key==='read')return (...args)=>{
   if(typeof args[0]==='function'){
    try{guard(target);}catch(error){queueMicrotask(()=>args[0](error));return;}
    return Reflect.apply(value,original,args);
   }
   return (async()=>{guard(target);return Reflect.apply(value,original,args);})();
  };
  return value.bind(original);
 }});
}
export async function opendir(target,...args){guard(target);return directoryHandle(await native.opendir(target,...args),target);}
