import {resolveStorageTarget} from './storage-target.mjs';
import {renameContinuityRecord as rename} from './continuity-context.mjs';
import {mkdir,readFile,open,unlink,lstat} from './storage-fs.mjs';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {createWindowsCipher,restrictWindowsDirectory} from './store.mjs';
import {RETAIL_TAG_BATCH_FORMAT,MAX_RETAIL_TAG_BATCH_BYTES,MAX_RETAIL_TAG_BATCH_PROTECTED_BYTES,initialRetailTagBatchState,validateRetailTagBatchSnapshot,tagBatchContent,tagFail} from './retail-tag-batches.mjs';
export * from './retail-tag-batches.mjs';
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),copy=v=>structuredClone(v);
function immutable(previous,next){
 for(const old of previous.profiles){const row=next.profiles.find(value=>value.id===old.id);if(!row||!same(old,row)&&(row.stationId!==old.stationId||row.revision!==old.revision+1))throw Error('Keep the original media profile identity and revision.');}
 if(!same(previous.profileReceipts,next.profileReceipts.slice(0,previous.profileReceipts.length)))throw Error('Keep original profile receipts.');
 for(const old of previous.batches){
  const row=next.batches.find(value=>value.id===old.id);if(!row||!same(tagBatchContent(old),tagBatchContent(row))||old.fingerprint!==row.fingerprint)throw Error('Keep original tag content.');
  for(const key of ['reviews','pauseRequests'])if(!same(old[key],row[key].slice(0,old[key].length)))throw Error('Keep original owner observations.');
  for(const key of ['commands','attempts']){if(row[key].length<old[key].length)throw Error('Keep original print evidence.');for(const[index,value]of old[key].entries()){const current=row[key][index],pending=key==='commands'?value.status==='running':value.status==='preparing',omit=entry=>{const {status,finishedAt,windowsJobId,queueJobId,errorCode,...source}=entry;return source;};if(!current||!pending&&!same(value,current)||pending&&!same(omit(value),omit(current)))throw Error('Do not rewrite a completed print result or its source.');}}
 }
}
export async function createRetailTagBatchStore(options={}){
 let {directory,memory}=resolveStorageTarget(options,{name:'Retail price tag storage',supportsMemory:true});
 let {cipher,restrictPermissions=true}=options;

 if(!memory&&(!directory||typeof directory!=='string'))throw TypeError('Retail tag batches require protected storage or explicit memory QA.');let state=initialRetailTagBatchState(),filename,queue=Promise.resolve(),pending=0;
 const failure=()=>tagFail('TAG_STORAGE_UNAVAILABLE','Protected tag history could not be opened or saved. Check the original queue before another copy.',503),noLink=async target=>{try{if((await lstat(target)).isSymbolicLink())failure();}catch(error){if(error.code!=='ENOENT')throw error;}};
 if(!memory){directory=path.resolve(directory);cipher??=createWindowsCipher({maxBytes:MAX_RETAIL_TAG_BATCH_BYTES});if(!cipher.id||typeof cipher.encrypt!=='function'||typeof cipher.decrypt!=='function')failure();await noLink(directory);await mkdir(directory,{recursive:true,mode:0o700});if(restrictPermissions)await restrictWindowsDirectory(directory);filename=path.join(directory,'state.protected.json');await noLink(filename);try{const raw=await readFile(filename);if(raw.length>MAX_RETAIL_TAG_BATCH_PROTECTED_BYTES)failure();const envelope=JSON.parse(raw.toString('utf8'));if(envelope.format!==RETAIL_TAG_BATCH_FORMAT||envelope.cipher!==cipher.id||typeof envelope.ciphertext!=='string')failure();state=validateRetailTagBatchSnapshot(JSON.parse(await cipher.decrypt(envelope.ciphertext)));}catch(error){if(error.code!=='ENOENT')failure();}}
 return {directory,memory,read:()=>copy(state),snapshot:()=>copy(state),busy:()=>pending>0,async idle(){await queue;},update(mutator,{authorizeNow}={}){
  const check=()=>{if(typeof authorizeNow!=='function')tagFail('TAG_ACCESS_REQUIRED','The original owner must approve this tag action.',401);const proof=authorizeNow();if(proof?.then){proof.catch?.(()=>{});tagFail('TAG_ACCESS_REQUIRED','The original owner check must finish before saving.',401);}if(proof!==true)tagFail('TAG_ACCESS_REQUIRED','The original tag approval ended before saving.',401);};pending++;
  const operation=queue.then(async()=>{check();const next=copy(state),result=await mutator(next);check();validateRetailTagBatchSnapshot(next);try{immutable(state,next);}catch{failure();}if(same(state,next))return copy(result);
   if(!memory){const temporary=path.join(directory,'.retail-tags-'+randomUUID()+'.tmp');let file;try{await noLink(directory);await noLink(filename);const ciphertext=await cipher.encrypt(JSON.stringify(next));check();const envelope=JSON.stringify({format:RETAIL_TAG_BATCH_FORMAT,cipher:cipher.id,ciphertext});if(Buffer.byteLength(envelope)>MAX_RETAIL_TAG_BATCH_PROTECTED_BYTES)tagFail('TAG_STORAGE_FULL','Saved tag history is full. Keep original records and ask the owner to review storage.',507);file=await open(temporary,'wx',0o600);await file.writeFile(envelope,'utf8');await file.sync();await file.close();file=null;check();await rename(temporary,filename,{authorizeNow:check});}catch(error){if(error?.code?.startsWith('TAG_')||['StaffError','SecurityError','StationError','RegisterError'].includes(error?.name))throw error;failure();}finally{await file?.close().catch(()=>{});await unlink(temporary).catch(()=>{});}}
   check();state=next;return copy(result);
  }).finally(()=>pending--);queue=operation.catch(()=>{});return operation;
 }};
}
