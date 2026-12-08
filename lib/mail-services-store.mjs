import {resolveStorageTarget} from './storage-target.mjs';
import {renameContinuityRecord as rename} from './continuity-context.mjs';
import {randomUUID} from 'node:crypto';
import {mkdir,readFile,open,unlink} from './storage-fs.mjs';
import path from 'node:path';
import {createWindowsCipher,restrictWindowsDirectory} from './store.mjs';
import {initialMailServicesState,validateMailServicesSnapshot,MAX_MAIL_SERVICES_BYTES,MAIL_SERVICES_FORMAT,MAIL_SERVICES_PATH,MailServicesError} from './mail-services.mjs';
export {validateMailServicesSnapshot,MAX_MAIL_SERVICES_BYTES,MAIL_SERVICES_FORMAT};

// Disk persistence is always encrypted. Tests must explicitly opt into memory.
export async function createMailServicesStore(options={}){
 let {directory,memory}=resolveStorageTarget(options,{name:'Mailbox and held package storage',supportsMemory:true});
 let {cipher,restrictPermissions=true}=options;

  if(!directory&&!memory)throw new Error('Mail services require a protected directory or explicit memory mode.');
  let data=initialMailServicesState(),filename;
  const unavailable=()=>new MailServicesError('MAIL_SERVICES_STORAGE_UNAVAILABLE','The protected mail-service records could not be opened or saved. Existing records have not been replaced.',500);
  if (!memory) {
    directory = path.resolve(directory);
    cipher ??= createWindowsCipher({maxBytes:MAX_MAIL_SERVICES_BYTES});
    if (!cipher.id || typeof cipher.encrypt !== 'function' || typeof cipher.decrypt !== 'function') {
      throw new Error('A secure mail-services cipher is required.');
    }
    await mkdir(directory, {recursive:true, mode:0o700});
    if (restrictPermissions) await restrictWindowsDirectory(directory);
    filename = path.join(directory, path.posix.basename(MAIL_SERVICES_PATH));
    try {
      const bytes = await readFile(filename);
      if (bytes.length > MAX_MAIL_SERVICES_BYTES * 2) throw unavailable();
      const envelope = JSON.parse(bytes.toString('utf8'));
      if (envelope.format !== MAIL_SERVICES_FORMAT || envelope.cipher !== cipher.id || typeof envelope.ciphertext !== 'string') throw unavailable();
      data = validateMailServicesSnapshot(JSON.parse(await cipher.decrypt(envelope.ciphertext)));
    } catch (error) {
      if (error.code !== 'ENOENT') throw unavailable();
    }
  }
  let queue=Promise.resolve();
  return {directory,memory,read:()=>structuredClone(data),snapshot:()=>structuredClone(data),update(mutator,{authorizeNow}={}){const check=()=>{const value=authorizeNow?.();if(value?.then){value.catch?.(()=>{});throw new MailServicesError('MAIL_SERVICES_AUTHORIZATION_REQUIRED','Finish the original payment check before handing over these packages.',401);}if(value===false)throw new MailServicesError('MAIL_SERVICES_AUTHORIZATION_REQUIRED','Original payment approval ended before saving custody.',401);};const operation=queue.then(async()=>{check();const next=structuredClone(data),result=await mutator(next);if(data.pickupBundles?.length){for(const [index,original]of data.pickupBundles.entries())if(JSON.stringify(next.pickupBundles?.[index])!==JSON.stringify(original))throw new MailServicesError('PICKUP_BUNDLE_HISTORY_CHANGED','Keep the original completed group pickup receipt. Later financial review does not rewrite custody history.',409);}validateMailServicesSnapshot(next);check();if(!memory){let file;const temporary=path.join(directory,`.mail-services-${randomUUID()}.tmp`);let denied;try{const ciphertext=await cipher.encrypt(JSON.stringify(next));file=await open(temporary,'wx',0o600);await file.writeFile(JSON.stringify({format:MAIL_SERVICES_FORMAT,cipher:cipher.id,ciphertext}),'utf8');await file.sync();await file.close();file=null;try{check();}catch(error){denied=error;throw error;}await rename(temporary,filename,{authorizeNow:()=>{try{check();return true;}catch(error){denied=error;throw error;}}});}catch(error){if(error===denied)throw error;throw unavailable();}finally{await file?.close().catch(()=>{});await unlink(temporary).catch(()=>{});}}data=next;return structuredClone(result);});queue=operation.catch(()=>{});return operation;}};
}
