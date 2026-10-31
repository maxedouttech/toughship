import {renameContinuityRecord as rename} from './continuity-context.mjs';
import {randomUUID} from 'node:crypto';
import {mkdir,readFile,open,unlink} from 'node:fs/promises';
import path from 'node:path';
import {createWindowsCipher,restrictWindowsDirectory} from './store.mjs';
import {initialStaffState,validateStaffSnapshot,STAFF_FORMAT,MAX_STAFF_BYTES,StaffError} from './staff.mjs';
export {validateStaffSnapshot,STAFF_FORMAT,MAX_STAFF_BYTES};
export async function createStaffStore({directory,memory=false,cipher,restrictPermissions=true}={}){
  if(!directory&&!memory)throw new Error('Staff records require a protected directory or explicit memory mode.');
  let data=initialStaffState(),filename;const unavailable=()=>new StaffError('STAFF_STORAGE_UNAVAILABLE','Protected staff records could not be opened or saved. Existing records were not replaced.',500);
  if(!memory){directory=path.resolve(directory);cipher??=createWindowsCipher({maxBytes:MAX_STAFF_BYTES});if(!cipher.id||typeof cipher.encrypt!=='function'||typeof cipher.decrypt!=='function')throw new Error('A secure staff cipher is required.');await mkdir(directory,{recursive:true,mode:0o700});if(restrictPermissions)await restrictWindowsDirectory(directory);filename=path.join(directory,'state.protected.json');try{const bytes=await readFile(filename);if(bytes.length>MAX_STAFF_BYTES*2)throw unavailable();const envelope=JSON.parse(bytes.toString('utf8'));if(envelope.format!==STAFF_FORMAT||envelope.cipher!==cipher.id||typeof envelope.ciphertext!=='string')throw unavailable();data=validateStaffSnapshot(JSON.parse(await cipher.decrypt(envelope.ciphertext)));}catch(error){if(error.code!=='ENOENT')throw unavailable();}}
  let queue=Promise.resolve();return {directory,memory,read:()=>structuredClone(data),snapshot:()=>structuredClone(data),update(mutator){const operation=queue.then(async()=>{const next=structuredClone(data),result=await mutator(next);validateStaffSnapshot(next);if(!memory){let file;const temporary=path.join(directory,`.staff-${randomUUID()}.tmp`);try{const ciphertext=await cipher.encrypt(JSON.stringify(next));file=await open(temporary,'wx',0o600);await file.writeFile(JSON.stringify({format:STAFF_FORMAT,cipher:cipher.id,ciphertext}),'utf8');await file.sync();await file.close();file=null;await rename(temporary,filename);}catch{throw unavailable();}finally{await file?.close().catch(()=>{});await unlink(temporary).catch(()=>{});}}data=next;return structuredClone(result);});queue=operation.catch(()=>{});return operation;}};
}
