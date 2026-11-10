import {resolveStorageTarget} from './storage-target.mjs';
import {renameContinuityRecord as rename} from './continuity-context.mjs';
import {randomUUID,createHash} from 'node:crypto';
import {mkdir,readFile,open,unlink} from './storage-fs.mjs';
import path from 'node:path';
import {createWindowsCipher,restrictWindowsDirectory} from './store.mjs';
import {capturePrivateRead} from './captured-private-read.mjs';
import {captureAccountHistorySource} from './account-history-capture.mjs';
import {initialCustomerAccountsState,validateCustomerAccountsSnapshot,CUSTOMER_ACCOUNTS_FORMAT,MAX_CUSTOMER_ACCOUNTS_BYTES,MAX_CUSTOMER_ACCOUNTS_PROTECTED_BYTES,CustomerAccountsError} from './customer-accounts.mjs';
export {validateCustomerAccountsSnapshot,CUSTOMER_ACCOUNTS_FORMAT,MAX_CUSTOMER_ACCOUNTS_BYTES,MAX_CUSTOMER_ACCOUNTS_PROTECTED_BYTES};
export {validateCustomerAccountsRegisterLinks,validateCustomerAccountsRegisterLinksReader} from './customer-accounts.mjs';

export async function createCustomerAccountsStore(options={}){
 let {directory,memory}=resolveStorageTarget(options,{name:'Customer account storage',supportsMemory:true});
 let {cipher,restrictPermissions=true}=options;

  if(!directory&&!memory)throw new Error('Customer accounts require a protected directory or explicit memory mode.');
  let state=initialCustomerAccountsState(),filename,protectedDigest=null,historyRevision=0,historyPending=0;
  const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
  const unavailable=()=>new CustomerAccountsError('ACCOUNT_STORAGE_UNAVAILABLE','The protected customer and invoice records could not be opened or saved. Existing records have not been replaced.',500);
  if(!memory){
    directory=path.resolve(directory);cipher??=createWindowsCipher({maxBytes:MAX_CUSTOMER_ACCOUNTS_BYTES});
    if(!cipher.id||typeof cipher.encrypt!=='function'||typeof cipher.decrypt!=='function')throw new Error('A secure customer-accounts cipher is required.');
    await mkdir(directory,{recursive:true,mode:0o700});if(restrictPermissions)await restrictWindowsDirectory(directory);
    filename=path.join(directory,'state.protected.json');
    try{const bytes=await readFile(filename);if(bytes.length>MAX_CUSTOMER_ACCOUNTS_PROTECTED_BYTES)throw unavailable();const envelope=JSON.parse(bytes.toString('utf8'));if(envelope.format!==CUSTOMER_ACCOUNTS_FORMAT||envelope.cipher!==cipher.id||typeof envelope.ciphertext!=='string')throw unavailable();state=validateCustomerAccountsSnapshot(JSON.parse(await cipher.decrypt(envelope.ciphertext)));protectedDigest=digest(bytes);}catch(error){if(error.code!=='ENOENT')throw unavailable();}
  }
  let queue=Promise.resolve();
  return {directory,memory,read:()=>structuredClone(state),snapshot:()=>structuredClone(state),
    captureReadGuard:()=>capturePrivateRead(()=>state,{maxBytes:MAX_CUSTOMER_ACCOUNTS_BYTES}),
    captureHistoryReadGuard:({authorizeNow}={})=>captureAccountHistorySource({getState:()=>state,getRevision:()=>historyRevision,getPending:()=>historyPending,getProtectedDigest:()=>protectedDigest,filename,authorizeNow}),
    update(mutator,{authorizeNow}={}){
      // Read evidence covers the whole queued/native interval; this adds no
      // authorization veto or protected write to the original accepted outcome.
      historyPending++;
      const operation=queue.then(async()=>{
        const next=structuredClone(state),result=await mutator(next);validateCustomerAccountsSnapshot(next);
        if(!memory){let file;const temporary=path.join(directory,`.customer-accounts-${randomUUID()}.tmp`);
          try{
            let acceptedDigest;
            try{
              const ciphertext=await cipher.encrypt(JSON.stringify(next)),envelope=JSON.stringify({format:CUSTOMER_ACCOUNTS_FORMAT,cipher:cipher.id,ciphertext});
              if(Buffer.byteLength(envelope)>MAX_CUSTOMER_ACCOUNTS_PROTECTED_BYTES)throw new CustomerAccountsError('ACCOUNT_STORAGE_FULL','Customer records exceed the safe backup size. Existing records were kept. A manager must review storage capacity before adding more.',409);
              acceptedDigest=digest(envelope);
              file=await open(temporary,'wx',0o600);await file.writeFile(envelope,'utf8');await file.sync();await file.close();file=null;
            }catch(error){if(error?.code==='ACCOUNT_STORAGE_FULL')throw error;throw unavailable();}
            authorizeNow?.();
            try{await rename(temporary,filename);}catch{throw unavailable();}
            protectedDigest=acceptedDigest;
          }
          finally{await file?.close().catch(()=>{});await unlink(temporary).catch(()=>{});}
        }else authorizeNow?.();
        state=next;historyRevision++;return structuredClone(result);
      }).finally(()=>{historyPending--;});
      queue=operation.catch(()=>{});return operation;
    }};
}
