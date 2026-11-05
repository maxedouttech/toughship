// Read-only historical QA metadata. This never selects or grants a live storage
// scope, changes the environment, opens business payloads or permits writes.
import {lstatSync,realpathSync,openSync,fstatSync,readSync,closeSync} from 'node:fs';
import path from 'node:path';
import {TEST_STORAGE_FORMAT,TEST_STORAGE_PREFIX} from './test-storage-scope.mjs';
const MAX=16384,UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/,tokens=new WeakSet();
const fail=message=>{throw Object.assign(Error(message),{name:'TestStorageEvidenceError',code:'TEST_STORAGE_EVIDENCE_INVALID'});};
const exact=(value,keys)=>{if(!value||typeof value!=='object'||Array.isArray(value))return false;const properties=Object.getOwnPropertyDescriptors(value);return Reflect.ownKeys(properties).length===keys.length&&keys.every(key=>Object.hasOwn(properties,key)&&Object.hasOwn(properties[key],'value'));};
const decimal=value=>typeof value==='string'&&value.length>0&&value.length<=64&&/^\d+$/.test(value);
const localPath=value=>typeof value==='string'&&value.length>0&&value.length<=4096&&value.isWellFormed()&&!/[\u0000-\u001f\u007f]/u.test(value)&&path.isAbsolute(value)&&value===path.resolve(value)&&(process.platform!=='win32'||/^[A-Za-z]:\\/.test(value));
const same=(a,b)=>process.platform==='win32'?path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase():path.resolve(a)===path.resolve(b);
const identity=info=>({device:String(info.dev),inode:String(info.ino),birthtimeNs:String(info.birthtimeNs)});
const fileIdentity=info=>[info.dev,info.ino,info.birthtimeNs,info.size,info.mtimeNs,info.ctimeNs].map(String).join(':');
function descriptor(value){
 if(!exact(value,['format','nonce','root','identity','marker','preload'])||value.format!==TEST_STORAGE_FORMAT||!UUID.test(value.nonce)||!localPath(value.root)||!path.basename(value.root).startsWith(TEST_STORAGE_PREFIX)||path.basename(value.root).length<=TEST_STORAGE_PREFIX.length||!exact(value.identity,['device','inode','birthtimeNs'])||Object.values(value.identity).some(part=>!decimal(part))||value.marker!==path.join(value.root,'.shipsimple-test-scope.json')||!localPath(value.preload))fail('The original QA storage descriptor is missing or malformed.');
 const result={format:value.format,nonce:value.nonce,root:value.root,identity:{device:value.identity.device,inode:value.identity.inode,birthtimeNs:value.identity.birthtimeNs},marker:value.marker,preload:value.preload};if(Buffer.byteLength(JSON.stringify(result),'utf8')>MAX)fail('The original QA descriptor exceeds its metadata bound.');return Object.freeze({...result,identity:Object.freeze(result.identity)});
}
function checkedPath(filename,{directory=false,file=false}={}){
 const absolute=path.resolve(filename),parsed=path.parse(absolute);let current=parsed.root,last;
 for(const part of absolute.slice(parsed.root.length).split(path.sep).filter(Boolean)){current=path.join(current,part);const info=lstatSync(current,{bigint:true});if(info.isSymbolicLink()||!same(realpathSync(current),current)||current!==absolute&&!info.isDirectory())fail('An original QA metadata path uses a link or changed ancestor.');last=info;}
 if(!last||directory&&!last.isDirectory()||file&&!last.isFile())fail('The original QA metadata path has the wrong type.');return last;
}
function rootCurrent(value){const info=checkedPath(value.root,{directory:true});if(JSON.stringify(identity(info))!==JSON.stringify(value.identity))fail('The original QA root identity changed.');return true;}
function markerCurrent(value){
 rootCurrent(value);const before=checkedPath(value.marker,{file:true});if(before.size>BigInt(MAX))fail('The original QA marker exceeds its metadata bound.');let handle;
 try{
  rootCurrent(value);handle=openSync(value.marker,'r');rootCurrent(value);const opened=fstatSync(handle,{bigint:true});if(fileIdentity(opened)!==fileIdentity(before))fail('The original QA marker changed before reading.');
  const bytes=Buffer.alloc(Number(before.size)+1);let offset=0;while(offset<bytes.length){rootCurrent(value);const count=readSync(handle,bytes,offset,bytes.length-offset,offset);if(count===0)break;offset+=count;}
  rootCurrent(value);const after=fstatSync(handle,{bigint:true});rootCurrent(value);const named=checkedPath(value.marker,{file:true});if(fileIdentity(before)!==fileIdentity(after)||fileIdentity(before)!==fileIdentity(named)||offset!==Number(before.size))fail('The original QA marker changed while reading.');
  let raw;try{raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,offset));}catch{fail('The original QA marker is not valid UTF-8 metadata.');}if(raw!==JSON.stringify(value))fail('The original QA descriptor or nonce does not match its marker.');
 }finally{if(handle!==undefined)closeSync(handle);}
 rootCurrent(value);return true;
}
export function validateHistoricalTestStorageScope(value){
 const original=descriptor(value),tempDirectory=path.join(original.root,'Temp');
 const assertCurrent=()=>{try{rootCurrent(original);markerCurrent(original);checkedPath(tempDirectory,{directory:true});checkedPath(original.preload,{file:true});rootCurrent(original);return true;}catch(error){if(error?.code==='TEST_STORAGE_EVIDENCE_INVALID')throw error;fail('The original QA metadata cannot be checked. Keep its evidence for review.');}};
 assertCurrent();const token=Object.freeze({descriptor:original,tempDirectory,assertCurrent});tokens.add(token);return token;
}
export function assertHistoricalTestStorageScope(token){if(!token||!tokens.has(token))fail('A verified read-only QA metadata token is required.');return token.assertCurrent();}
