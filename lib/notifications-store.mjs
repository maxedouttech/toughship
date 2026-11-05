import {resolveStorageTarget} from './storage-target.mjs';
import {renameContinuityRecord as rename} from './continuity-context.mjs';
import {randomUUID} from 'node:crypto';
import {mkdir,readFile,open,unlink} from './storage-fs.mjs';
import path from 'node:path';
import {createWindowsCipher,restrictWindowsDirectory} from './store.mjs';
import {initialNotificationsState,validateNotificationsSnapshot,NOTIFICATIONS_FORMAT,MAX_NOTIFICATIONS_BYTES,MAX_NOTIFICATIONS_PROTECTED_BYTES} from './notifications-state.mjs';
import {NotificationsError} from './notifications-format.mjs';
export {validateNotificationsSnapshot,validateNotificationsLinks,validateNotificationsLinksReader,prepareRestoredNotificationsSnapshot} from './notifications-state.mjs';
export {NOTIFICATIONS_FORMAT,MAX_NOTIFICATIONS_BYTES,MAX_NOTIFICATIONS_PROTECTED_BYTES} from './notifications-format.mjs';
export async function createNotificationsStore(options={}){
 let {directory,memory}=resolveStorageTarget(options,{name:'Notification record storage',supportsMemory:true});
 let {cipher,restrictPermissions=true}=options;

  if(!directory&&!memory)throw Error('Email records require protected storage or explicit memory mode.');let state=initialNotificationsState(),filename;const unavailable=()=>new NotificationsError('NOTIFICATION_STORAGE_UNAVAILABLE','Protected email records could not be opened or saved. Existing records were kept.',500);
  if(!memory){directory=path.resolve(directory);cipher??=createWindowsCipher({maxBytes:MAX_NOTIFICATIONS_BYTES});if(!cipher.id||typeof cipher.encrypt!=='function'||typeof cipher.decrypt!=='function')throw Error('A protected email-record cipher is required.');await mkdir(directory,{recursive:true,mode:0o700});if(restrictPermissions)await restrictWindowsDirectory(directory);filename=path.join(directory,'state.protected.json');try{const data=await readFile(filename);if(data.length>MAX_NOTIFICATIONS_PROTECTED_BYTES)throw unavailable();const e=JSON.parse(data.toString('utf8'));if(e.format!==NOTIFICATIONS_FORMAT||e.cipher!==cipher.id||typeof e.ciphertext!=='string')throw unavailable();state=validateNotificationsSnapshot(JSON.parse(await cipher.decrypt(e.ciphertext)));}catch(error){if(error.code!=='ENOENT')throw unavailable();}}
  let queue=Promise.resolve();return {directory,memory,read:()=>structuredClone(state),snapshot:()=>structuredClone(state),update(mutator){const work=queue.then(async()=>{const next=structuredClone(state),result=await mutator(next);validateNotificationsSnapshot(next);if(!memory){let file;const temporary=path.join(directory,`.notifications-${randomUUID()}.tmp`);try{const ciphertext=await cipher.encrypt(JSON.stringify(next)),envelope=JSON.stringify({format:NOTIFICATIONS_FORMAT,cipher:cipher.id,ciphertext});if(Buffer.byteLength(envelope)>MAX_NOTIFICATIONS_PROTECTED_BYTES)throw new NotificationsError('NOTIFICATION_STORAGE_FULL','Email records reached their protected backup limit. Existing records were kept.',409);file=await open(temporary,'wx',0o600);await file.writeFile(envelope,'utf8');await file.sync();await file.close();file=null;await rename(temporary,filename);}catch(error){if(error.code==='NOTIFICATION_STORAGE_FULL')throw error;throw unavailable();}finally{await file?.close().catch(()=>{});await unlink(temporary).catch(()=>{});}}state=next;return structuredClone(result);});queue=work.catch(()=>{});return work;}};
}
