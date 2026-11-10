import {resolveStorageTarget} from './storage-target.mjs';
import {renameContinuityRecord as rename} from './continuity-context.mjs';
import {randomUUID} from 'node:crypto';
import {mkdir,readFile,open,unlink} from './storage-fs.mjs';
import path from 'node:path';
import {createWindowsCipher,restrictWindowsDirectory} from './store.mjs';
import {MAIL_SERVICES_EXTRAS_FORMAT,MAX_MAIL_SERVICES_EXTRAS_BYTES,initialMailServicesExtrasState,validateMailServicesExtrasSnapshot,MailServicesExtrasError} from './mail-services-extras.mjs';
export {MAIL_SERVICES_EXTRAS_FORMAT,MAX_MAIL_SERVICES_EXTRAS_BYTES,validateMailServicesExtrasSnapshot,validateMailServicesExtrasLinks,validateMailServicesExtrasLinksReader} from './mail-services-extras.mjs';
export async function createMailServicesExtrasStore(options={}){
 let {directory,memory}=resolveStorageTarget(options,{name:'Mail service extras storage',supportsMemory:true});
 let {cipher,restrictPermissions=true}=options;

  if(!directory&&!memory)throw Error('Mail extras require protected storage or explicit memory mode.');let state=initialMailServicesExtrasState(),filename,queue=Promise.resolve(),pendingWrites=0;
  const failure=()=>new MailServicesExtrasError('MAIL_EXTRAS_STORAGE_UNAVAILABLE','Protected forwarding and renewal notes could not be saved or opened. Check the original custody record before trying another handoff.',500);
  if(!memory){directory=path.resolve(directory);cipher??=createWindowsCipher({maxBytes:MAX_MAIL_SERVICES_EXTRAS_BYTES});if(!cipher.id||typeof cipher.encrypt!=='function'||typeof cipher.decrypt!=='function')throw Error('A protected mail-extras cipher is required.');await mkdir(directory,{recursive:true,mode:0o700});if(restrictPermissions)await restrictWindowsDirectory(directory);filename=path.join(directory,'state.protected.json');try{const raw=await readFile(filename);if(raw.length>MAX_MAIL_SERVICES_EXTRAS_BYTES*2)throw failure();const envelope=JSON.parse(raw.toString('utf8'));if(envelope.format!==MAIL_SERVICES_EXTRAS_FORMAT||envelope.cipher!==cipher.id||typeof envelope.ciphertext!=='string')throw failure();state=validateMailServicesExtrasSnapshot(JSON.parse(await cipher.decrypt(envelope.ciphertext)));}catch(error){if(error.code!=='ENOENT')throw failure();}}
  return {directory,memory,busy:()=>pendingWrites>0,read:()=>structuredClone(state),snapshot:()=>structuredClone(state),update(mutator,{authorizeNow}={}){
    pendingWrites++;
    const operation=queue.then(async()=>{
      const next=structuredClone(state),result=await mutator(next);
      validateMailServicesExtrasSnapshot(next);
      if(!memory){
        const temporary=path.join(directory,`.mail-extras-${randomUUID()}.tmp`);
        let file;
        try{
          try{
            const ciphertext=await cipher.encrypt(JSON.stringify(next));
            file=await open(temporary,'wx',0o600);
            await file.writeFile(JSON.stringify({format:MAIL_SERVICES_EXTRAS_FORMAT,cipher:cipher.id,ciphertext}),'utf8');
            await file.sync();await file.close();file=null;
          }catch{throw failure();}
          authorizeNow?.();
          try{await rename(temporary,filename);}catch{throw failure();}
        }finally{await file?.close().catch(()=>{});await unlink(temporary).catch(()=>{});}
      }else authorizeNow?.();
      state=next;
      return structuredClone(result);
    }).finally(()=>{pendingWrites--;});
    queue=operation.catch(()=>{});
    return operation;
  }};
}
