import {renameContinuityRecord as rename} from './continuity-context.mjs';
import {mkdir,readFile,open,unlink} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {createWindowsCipher,restrictWindowsDirectory} from './store.mjs';
import {initialReturnCharges,validateReturnChargesSnapshot,MAX_RETURN_CHARGES_BYTES,ReturnChargeError} from './return-charges.mjs';

export const RETURN_CHARGES_FORMAT='shipsimple-return-charges-v1';
export async function createReturnChargesStore({directory,cipher,memory=false,restrictPermissions=true}={}){
 if(!directory&&!memory)throw Error('Return charges require protected storage or explicit memory mode.');
 let data=initialReturnCharges(),filename;
 if(!memory){directory=path.resolve(directory);await mkdir(directory,{recursive:true,mode:0o700});if(restrictPermissions)await restrictWindowsDirectory(directory);cipher??=createWindowsCipher({maxBytes:MAX_RETURN_CHARGES_BYTES});filename=path.join(directory,'state.protected.json');try{const envelope=JSON.parse(await readFile(filename,'utf8'));if(envelope.format!==RETURN_CHARGES_FORMAT||envelope.cipher!==cipher.id||typeof envelope.ciphertext!=='string'||envelope.ciphertext.length>Math.ceil(MAX_RETURN_CHARGES_BYTES*4/3)+65536)throw Error();data=validateReturnChargesSnapshot(JSON.parse(await cipher.decrypt(envelope.ciphertext)));}catch(error){if(error.code!=='ENOENT')throw new ReturnChargeError('RETURN_CHARGES_STORAGE','Saved return charges could not be opened. Existing records have not been replaced.',503);}}
 let queue=Promise.resolve();const copy=v=>structuredClone(v);
 return {directory,memory,read:()=>copy(data),snapshot:()=>copy(data),update(mutator,{assertWritable=()=>{}}={}){const task=queue.then(async()=>{assertWritable();const next=copy(data),result=await mutator(next);assertWritable();validateReturnChargesSnapshot(next);if(!memory){let file;const temp=path.join(directory,'.return-charges-'+randomUUID()+'.tmp');try{const ciphertext=await cipher.encrypt(JSON.stringify(next));assertWritable();file=await open(temp,'wx',0o600);await file.writeFile(JSON.stringify({format:RETURN_CHARGES_FORMAT,cipher:cipher.id,ciphertext}),'utf8');await file.sync();await file.close();file=null;assertWritable();await rename(temp,filename);}catch(error){if(error instanceof ReturnChargeError||[401,403].includes(error.status))throw error;throw new ReturnChargeError('RETURN_CHARGES_STORAGE','Return charges could not be saved securely. The previous record is kept; check the saved sale before adding fees again.',503);}finally{await file?.close().catch(()=>{});await unlink(temp).catch(()=>{});}}data=next;return copy(result);});queue=task.catch(()=>{});return task;}};
}
