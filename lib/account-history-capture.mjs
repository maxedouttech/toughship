import {createHash} from 'node:crypto';
import {lstatSync,openSync,fstatSync,readSync,closeSync} from 'node:fs';
import {assertTestStoragePath} from './test-storage-scope.mjs';
import {validateCustomerAccountsSnapshot,MAX_CUSTOMER_ACCOUNTS_PROTECTED_BYTES,CustomerAccountsError} from './customer-accounts.mjs';

const captures=new WeakMap(),sha=value=>createHash('sha256').update(value).digest('hex');
const freeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;};
const changed=()=>new CustomerAccountsError('ACCOUNT_HISTORY_SOURCE_CHANGED','Customer records changed. Show the latest history before opening an original record.',409);
const synchronous=check=>{const result=check();if(result===false||result?.then){result?.catch?.(()=>{});throw changed();}};
const identity=info=>[info.dev,info.ino,info.size,info.mtimeNs,info.ctimeNs].map(String).join(':');

// Exact encrypted bytes loaded or published by this store, never a second decrypt
// or permission to adopt a changed on-disk file into the cached account model.
function checkOriginalFile(filename,expected,check,maxBytes){
 const io=(operation,...args)=>{synchronous(check);assertTestStoragePath(filename);return operation(...args);};
 let original;try{original=io(lstatSync,filename,{bigint:true});}catch(error){if(error.code==='ENOENT'&&expected===null)return;throw error;}
 if(!original.isFile()||original.isSymbolicLink()||original.size>BigInt(maxBytes))throw changed();
 let fd;try{
  fd=io(openSync,filename,'r');if(identity(io(fstatSync,fd,{bigint:true}))!==identity(original))throw changed();
  const digest=createHash('sha256'),chunk=Buffer.alloc(64*1024);let count=0,n;
  while((n=io(readSync,fd,chunk,0,chunk.length,null))!==0){count+=n;if(count>maxBytes)throw changed();digest.update(chunk.subarray(0,n));}
  if(identity(io(fstatSync,fd,{bigint:true}))!==identity(original)||identity(io(lstatSync,filename,{bigint:true}))!==identity(original)||digest.digest('hex')!==expected)throw changed();
 }finally{if(fd!==undefined)closeSync(fd);}
 synchronous(check);
}

/** Complete bounded account family only. Financial originals use their Reader. */
export function captureAccountHistorySource({getState,getRevision,getPending,getProtectedDigest,filename,authorizeNow,maxProtectedBytes=MAX_CUSTOMER_ACCOUNTS_PROTECTED_BYTES}={}){
 if(![getState,getRevision,getPending,getProtectedDigest,authorizeNow].every(value=>typeof value==='function')||!Number.isSafeInteger(maxProtectedBytes)||maxProtectedBytes<1||maxProtectedBytes>MAX_CUSTOMER_ACCOUNTS_PROTECTED_BYTES)throw TypeError('Account history needs its complete original source and current read authority.');
 synchronous(authorizeNow);const revision=getRevision(),original=getState(),protectedDigest=getProtectedDigest();let invalid=false;
 const check=()=>{try{synchronous(authorizeNow);if(invalid||getPending()!==0||getRevision()!==revision||getState()!==original||getProtectedDigest()!==protectedDigest)throw changed();return true;}catch(error){invalid=true;throw error;}};
 const delivery=()=>{check();try{if(filename)checkOriginalFile(filename,protectedDigest,check,maxProtectedBytes);}catch(error){check();if(error.code?.startsWith('TEST_STORAGE_'))throw error;invalid=true;throw changed();}return check();};
 delivery();const snapshot=structuredClone(original);validateCustomerAccountsSnapshot(snapshot);freeze(snapshot);check();
 const handle=Object.freeze({digest:sha(JSON.stringify(snapshot)),assertCurrent:check,assertDeliveryCurrent:delivery});captures.set(handle,snapshot);return handle;
}

export function resolveAccountHistorySource(handle){const snapshot=captures.get(handle);if(!snapshot)throw TypeError('Use the complete captured account history source.');handle.assertCurrent();return snapshot;}
