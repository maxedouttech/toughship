import {resolveStorageTarget} from './storage-target.mjs';
import {renameContinuityRecord as rename} from './continuity-context.mjs';
import {mkdir,readFile,readdir,open,unlink,lstat} from './storage-fs.mjs';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {createWindowsCipher,restrictWindowsDirectory,decryptProtectedValues} from './store.mjs';
import {ImportedLabelsError,IMPORTED_LABELS_FORMAT,MAX_IMPORTED_LABEL_RECORD_BYTES,validateImportedLabelRecord,importedLabelId} from './imported-labels.mjs';
export {IMPORTED_LABELS_FORMAT,MAX_IMPORTED_LABEL_RECORD_BYTES,validateImportedLabelRecord,IMPORTED_LABEL_PATH_RE} from './imported-labels.mjs';
const MAX_RECORDS=1000,MAX_TOTAL_BYTES=48*1024*1024;
const FILE=/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\.protected\.json$/;
const failure=()=>new ImportedLabelsError('IMPORTED_LABEL_STORAGE_UNAVAILABLE','Saved imported labels could not be opened or updated. Check the Windows queue before trying to print again. Existing files have not been replaced.',500);
const check=authorizeNow=>{if(authorizeNow===undefined)return;if(typeof authorizeNow!=='function')throw TypeError('A synchronous imported-label check is required.');const result=authorizeNow();if(result===false||result?.then){result?.catch?.(()=>{});throw new ImportedLabelsError('IMPORTED_LABEL_ACCESS_CHANGED','The employee changed. Check the original saved label before continuing.',409);}};
export async function createImportedLabelsStore(options={}){
 let {directory,memory}=resolveStorageTarget(options,{name:'Imported label storage',supportsMemory:true});
 let {cipher,restrictPermissions=true}=options;

  if(!directory&&!memory)throw Error('Imported labels require protected storage or explicit memory mode.');
  const records=new Map();let queue=Promise.resolve();
  if(!memory){
    directory=path.resolve(directory);cipher??=createWindowsCipher({maxBytes:MAX_IMPORTED_LABEL_RECORD_BYTES});if(!cipher.id||typeof cipher.encrypt!=='function'||typeof cipher.decrypt!=='function')throw Error('A protected-label cipher is required.');
    await mkdir(directory,{recursive:true,mode:0o700});if(restrictPermissions)await restrictWindowsDirectory(directory);
    try{
      const items=await readdir(directory,{withFileTypes:true}),files=[];let total=0;
      for(const item of items){if(item.name.endsWith('.tmp'))continue;if(!FILE.test(item.name)||!item.isFile()||item.isSymbolicLink())throw failure();const filename=path.join(directory,item.name),info=await lstat(filename);if(info.isSymbolicLink()||info.size>MAX_IMPORTED_LABEL_RECORD_BYTES*2)throw failure();const raw=await readFile(filename);total+=raw.length;if(total>MAX_TOTAL_BYTES*2||files.length>=MAX_RECORDS)throw failure();const envelope=JSON.parse(raw.toString('utf8'));if(envelope.format!==IMPORTED_LABELS_FORMAT||envelope.cipher!==cipher.id||typeof envelope.ciphertext!=='string')throw failure();files.push({id:item.name.slice(0,-'.protected.json'.length),ciphertext:envelope.ciphertext});}
      const clear=await decryptProtectedValues(cipher,files.map(item=>item.ciphertext),{maxBytes:MAX_IMPORTED_LABEL_RECORD_BYTES});total=0;
      for(const [index,value]of clear.entries()){const record=validateImportedLabelRecord(JSON.parse(value));if(record.id!==files[index].id)throw failure();total+=Buffer.byteLength(value);if(total>MAX_TOTAL_BYTES)throw failure();records.set(record.id,record);}
    }catch{throw failure();}
  }
  const serialize=operation=>{const pending=queue.then(operation);queue=pending.catch(()=>{});return pending;};
  function original(id){
    const record=records.get(importedLabelId(id));
    if(!record)throw new ImportedLabelsError('IMPORTED_LABEL_NOT_FOUND','This imported label was not found.',404);
    return record;
  }
  async function save(record,authorizeNow){
    check(authorizeNow);
    validateImportedLabelRecord(record);let total=Buffer.byteLength(JSON.stringify(record));for(const [id,old]of records)if(id!==record.id)total+=Buffer.byteLength(JSON.stringify(old));if(total>MAX_TOTAL_BYTES||!records.has(record.id)&&records.size>=MAX_RECORDS)throw new ImportedLabelsError('IMPORTED_LABEL_STORAGE_FULL','Imported-label storage is full. Keep an encrypted backup and ask the setup person to review local storage before importing more labels.',507);
    if(!memory){const filename=path.join(directory,record.id+'.protected.json'),temporary=path.join(directory,`.imported-label-${randomUUID()}.tmp`);let file;try{const ciphertext=await cipher.encrypt(JSON.stringify(record));check(authorizeNow);file=await open(temporary,'wx',0o600);await file.writeFile(JSON.stringify({format:IMPORTED_LABELS_FORMAT,cipher:cipher.id,ciphertext}),'utf8');await file.sync();await file.close();file=null;await rename(temporary,filename,{authorizeNow:()=>{check(authorizeNow);return true;}});}catch(error){if(['StaffError','SecurityError','ImportedLabelsError','ContinuityError','StationError'].includes(error?.name))throw error;throw failure();}finally{await file?.close().catch(()=>{});await unlink(temporary).catch(()=>{});}}
    else check(authorizeNow);
    records.set(record.id,structuredClone(record));return structuredClone(record);
  }
  return {directory,memory,list:()=>[...records.values()].map(record=>structuredClone(record)).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)),get(id){return structuredClone(original(id));},returnEvidence(id){const record=original(id);return {id:record.id,originalSha256:record.originalSha256,pageCount:record.pages.length};},create(record,{authorizeNow}={}){return serialize(async()=>{check(authorizeNow);if(records.has(importedLabelId(record.id)))throw new ImportedLabelsError('IMPORTED_LABEL_ALREADY_SAVED','This import was already saved. Open the saved label.',409);return save(record,authorizeNow);});},update(id,mutator,{authorizeNow}={}){return serialize(async()=>{check(authorizeNow);const previous=this.get(id),next=structuredClone(previous),result=await mutator(next);if(next.id!==previous.id||next.fingerprint!==previous.fingerprint||next.originalBase64!==previous.originalBase64||JSON.stringify(next.pages)!==JSON.stringify(previous.pages))throw failure();await save(next,authorizeNow);return result===undefined?structuredClone(next):structuredClone(result);});}};
}
