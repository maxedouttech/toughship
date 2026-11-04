import {assertTestStoragePath} from './test-storage-scope.mjs';
import {createHash,randomUUID} from 'node:crypto';
import {lstatSync,openSync,closeSync,fstatSync,readSync} from 'node:fs';

const changed=()=>Object.assign(new Error('The original store details or shipment records changed. Review the current export again.'),{name:'CapturedPrivateReadError',code:'SOURCE_SNAPSHOT_CHANGED',status:409});
const hash=value=>createHash('sha256').update(value).digest('hex');
const originalFileRead=(filename,operation,...args)=>{assertTestStoragePath(filename);return operation(...args);};

/** One native store instance owns the write queue. No financial bodies or private
 * records are retained here. A pending write includes its queued/rename interval.
 * A relevant A -> B -> A changes the revision; a successful exact noop does not. */
export function createAccountingSourceTracker({checkPublication=()=>true}={}){
 const instance=randomUUID();let revision=0,pending=0;
 const current=(publication=false)=>{if(pending)throw changed();if(publication)checkPublication();return true;};
 return Object.freeze({
  beginWrite(){pending++;let open=true;return (relevant=true)=>{if(!open)return;open=false;if(relevant)revision++;pending--;};},
  capture(){current(true);const original=revision,guard={},check=publication=>{current(publication);if(revision!==original)throw changed();return true;};Object.defineProperties(guard,{digest:{value:hash(JSON.stringify([instance,original]))},assertCurrent:{value:()=>check(false)},assertDeliveryCurrent:{value:()=>check(true)}});return Object.freeze(guard);}
 });
}

export const accountingSettingsFacts=data=>JSON.stringify({businessName:data.settings?.businessName||'ShipSimple',timeZone:data.settings?.origin?.timeZone||'America/Los_Angeles'});

/** Native publication evidence, not a second writer or a decryption fallback.
 * Only a changed identity reads bounded encrypted bytes. Exact byte replacement
 * is accepted; a changed external publication stays unavailable until reopen.
 * Native commits refresh this evidence without changing their accepted outcome. */
export function createAccountingPublicationGuard({files=[],directories=[]}={}){
 let evidence,invalid=false;
 const identity=info=>[String(info.dev),String(info.ino),info.size,info.mtimeNs?.toString(),info.ctimeNs?.toString()].join(':');
 const file=({filename,maxBytes})=>{try{const info=originalFileRead(filename,lstatSync,filename,{bigint:true});if(!info.isFile()||info.isSymbolicLink()||info.size>BigInt(maxBytes))throw changed();const original=identity(info);return {identity:original,digest(){let fd;try{fd=originalFileRead(filename,openSync,filename,'r');if(identity(originalFileRead(filename,fstatSync,fd,{bigint:true}))!==original)throw changed();const digest=createHash('sha256'),chunk=Buffer.alloc(64*1024);let total=0,n;while((n=originalFileRead(filename,readSync,fd,chunk,0,chunk.length,null))!==0){total+=n;if(total>maxBytes)throw changed();digest.update(chunk.subarray(0,n));}if(identity(originalFileRead(filename,fstatSync,fd,{bigint:true}))!==original||identity(originalFileRead(filename,lstatSync,filename,{bigint:true}))!==original)throw changed();return digest.digest('hex');}finally{if(fd!==undefined)closeSync(fd);}}};}catch(error){if(error.code==='ENOENT')return {identity:null,digest:()=>null};throw error;}};
 const directory=filename=>{const info=originalFileRead(filename,lstatSync,filename,{bigint:true});if(!info.isDirectory()||info.isSymbolicLink())throw changed();return identity(info);};
 function refresh(){try{evidence={files:files.map(spec=>{const row=file(spec);return {identity:row.identity,digest:row.digest()};}),directories:directories.map(directory)};}catch{invalid=true;}}
 refresh();
 return Object.freeze({refresh,assertCurrent(){if(invalid||!evidence)throw changed();try{for(let i=0;i<files.length;i++){const actual=file(files[i]),original=evidence.files[i];if(actual.identity!==original.identity){if(actual.digest()!==original.digest)throw changed();original.identity=actual.identity;}}for(let i=0;i<directories.length;i++)if(directory(directories[i])!==evidence.directories[i])throw changed();}catch{invalid=true;throw changed();}return true;}});
}
