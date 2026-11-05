import {resolveStorageTarget} from './storage-target.mjs';
import path from 'node:path';
import {mkdir,open,readFile,lstat,realpath,unlink} from './storage-fs.mjs';
import {randomUUID} from 'node:crypto';
import {publishImmutableContinuityRecord} from './continuity-context.mjs';
import {RECORD_HISTORY_FORMAT,RECORD_HISTORY_LIMITS,recordHistoryPath,validateRecordHistoryManifest,validateRecordHistoryBlock,validateRecordHistoryFamily,prepareRecordHistoryBlocks,historyFail} from './record-history-format.mjs';

const copy=value=>structuredClone(value);
function guard(check){if(check===undefined)return;const result=check();if(result===false||result?.then){result?.catch?.(()=>{});historyFail('RECORD_HISTORY_ACCESS_ENDED','Owner access changed. Original records were kept.',401);}}
async function checkedPath(target,{missing=false}={}){let current=path.parse(path.resolve(target)).root;for(const part of path.resolve(target).slice(current.length).split(path.sep).filter(Boolean)){current=path.join(current,part);try{const info=await lstat(current);if(info.isSymbolicLink()||path.resolve(await realpath(current)).toLowerCase()!==current.toLowerCase())historyFail();}catch(error){if(missing&&error.code==='ENOENT')return;throw error;}}}

/** Immutable prepared groups are not authoritative until their parent pointer commits. */
export function createRecordHistoryStore(options={}){
 let {directory,memory}=resolveStorageTarget(options,{name:'Earlier record history storage',supportsMemory:true});
 let {cipher,restrictDirectory=async()=>{}}=options;

 if(!memory&&(!directory||!cipher?.id||typeof cipher.encrypt!=='function'||typeof cipher.decrypt!=='function'))throw TypeError('Protected earlier history requires the original root and cipher.');directory=directory?path.resolve(directory):null;const cache=new Map(),memoryBlocks=new Map();
 async function readBlock(name,{family,reference,validateRecord,authorizeNow,force=false}){
  guard(authorizeNow);if(!force&&cache.has(name)){const block=copy(cache.get(name));validateRecordHistoryBlock(block,{family,reference,validateRecord});guard(authorizeNow);return block;}
  let block;if(memory){block=memoryBlocks.get(name);if(!block)historyFail();}else{const target=path.join(directory,...name.split('/'));let bytes;try{await checkedPath(target);guard(authorizeNow);bytes=await readFile(target);}catch(error){if(error.code==='ENOENT')historyFail('RECORD_HISTORY_MISSING','A referenced earlier-history group is missing. Keep the original store and use a complete verified backup.',503);throw error;}if(bytes.length>RECORD_HISTORY_LIMITS.blockWrapperBytes*2)historyFail();let envelope;try{envelope=JSON.parse(bytes.toString());if(Object.keys(envelope).sort().join(',')!=='cipher,ciphertext,format'||envelope.format!==RECORD_HISTORY_FORMAT||envelope.cipher!==cipher.id||typeof envelope.ciphertext!=='string')throw Error();const clear=await cipher.decrypt(envelope.ciphertext);guard(authorizeNow);if(typeof clear!=='string'||Buffer.byteLength(clear)>RECORD_HISTORY_LIMITS.blockWrapperBytes)throw Error();block=JSON.parse(clear);}catch(error){if(error?.name==='RecordHistoryError'||error?.name==='SecurityError'||error?.name==='StaffError'||error?.name==='ContinuityError')throw error;historyFail();}}
  validateRecordHistoryBlock(block,{family,reference,validateRecord});guard(authorizeNow);cache.set(name,copy(block));return copy(block);
 }
 return {
  directory,memory,
  async read({family,manifest,validateRecord,key,authorizeNow,force=false}={}){const checked=validateRecordHistoryManifest(manifest,family),blocks=[];for(const reference of checked.archives){const name=recordHistoryPath(family,reference.id),data=await readBlock(name,{family,reference,validateRecord,authorizeNow,force});blocks.push({path:name,data});}guard(authorizeNow);return {...validateRecordHistoryFamily({family,manifest:checked,blocks,validateRecord,key}),blocks};},
  async prepare({family,manifest,records,validateRecord,authorizeNow,now=Date.now}={}){
   if(typeof authorizeNow!=='function')historyFail('RECORD_HISTORY_ACCESS_REQUIRED','Current owner approval is required before protecting earlier records.',401);
   guard(authorizeNow);const prepared=prepareRecordHistoryBlocks({family,manifest,records,validateRecord,authorizeNow,now});
   for(const block of prepared.blocks){guard(authorizeNow);if(memory){if(memoryBlocks.has(block.path))historyFail();memoryBlocks.set(block.path,copy(block.data));cache.set(block.path,copy(block.data));continue;}
    const filename=path.join(directory,...block.path.split('/')),folder=path.dirname(filename);await checkedPath(folder,{missing:true});guard(authorizeNow);await mkdir(folder,{recursive:true,mode:0o700});await checkedPath(folder);await restrictDirectory(folder);guard(authorizeNow);const ciphertext=await cipher.encrypt(JSON.stringify(block.data));guard(authorizeNow);if(typeof ciphertext!=='string'||Buffer.byteLength(ciphertext)>RECORD_HISTORY_LIMITS.blockWrapperBytes*2-1024)historyFail();let file;const temporary=path.join(folder,'.history-'+randomUUID()+'.tmp');
    try{file=await open(temporary,'wx',0o600);await file.writeFile(JSON.stringify({format:RECORD_HISTORY_FORMAT,cipher:cipher.id,ciphertext}));await file.sync();await file.close();file=null;guard(authorizeNow);await checkedPath(folder);try{await publishImmutableContinuityRecord(temporary,filename,{authorizeNow:()=>guard(authorizeNow)});}catch(error){if(error.code==='EEXIST')historyFail('RECORD_HISTORY_ID_USED','An earlier-history identifier already exists. Its original file was kept.');throw error;}guard(authorizeNow);cache.set(block.path,copy(block.data));}finally{await file?.close().catch(()=>{});await unlink(temporary).catch(()=>{});}
   }
   guard(authorizeNow);return copy(prepared);
  }
 };
}
