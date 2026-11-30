import {assertOwnerAuthorization} from './owner-authorization.mjs';
import {AsyncLocalStorage} from 'node:async_hooks';
import {rename as nativeRename,link as nativeLink} from 'node:fs/promises';
import path from 'node:path';
import {continuityFail} from './continuity-core.mjs';
import {assertTestStoragePath} from './test-storage-scope.mjs';

// Only configured business roots are fenced. Standalone stores and independent
// practice/test workspaces keep their normal behavior.
const operations=new AsyncLocalStorage(),roots=new Map();
const absolute=value=>path.resolve(value).toLowerCase(),inside=(file,root)=>file===root||file.startsWith(root+path.sep);
export function registerContinuityWriteRoot(directory,controller){
 if(typeof directory!=='string'||!controller||typeof controller.assertWritable!=='function')throw TypeError('A business directory and write controller are required.');
 const root=absolute(directory);if(roots.has(root))throw TypeError('This business directory already has a continuity controller.');roots.set(root,controller);return ()=>{if(roots.get(root)===controller)roots.delete(root);};
}
export const currentContinuityOperation=()=>operations.getStore()||null;
export function runContinuityOperation(controller,operation,work){if(!controller||typeof work!=='function')throw TypeError('Continuity work needs its trusted controller.');return operations.run({controller,operation},work);}
export function assertContinuityRecordWrite(filename){
 const file=absolute(filename);for(const[root,controller]of roots){if(!inside(file,root))continue;const context=operations.getStore();if(!context||context.controller!==controller)continuityFail('CONTINUITY_UNCOORDINATED_WRITE','The shared store is reconnecting. Wait for its checked backup copy before saving changes.',503);controller.assertWritable(context.operation);return context;}
 return null;
}
const WINDOWS_TRANSIENT_RENAME_CODES=new Set(['EPERM','EBUSY','EACCES']);
const WINDOWS_RENAME_BACKOFF_MS=[25,50,100,150,250];
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export async function renameContinuityRecord(from,to,{authorizeNow}={}){
 assertTestStoragePath(from);assertTestStoragePath(to);
 const context=assertContinuityRecordWrite(to),release=context?await context.controller.lockRecordWrite?.(context.operation):null;
 const verify=()=>{assertTestStoragePath(from);assertTestStoragePath(to);assertContinuityRecordWrite(to);assertOwnerAuthorization(to);if(authorizeNow!==undefined){if(typeof authorizeNow!=='function')throw TypeError('A synchronous final record check is required.');const authorized=authorizeNow();if(authorized&&typeof authorized.then==='function'){authorized.catch?.(()=>{});continuityFail('CONTINUITY_RECORD_AUTHORIZATION','The final record approval must finish before saving.',503);}if(authorized===false)continuityFail('CONTINUITY_RECORD_AUTHORIZATION','Approval ended before this record was saved.',401);}assertTestStoragePath(from);assertTestStoragePath(to);};
 try{
  for(let attempt=0;;attempt++){
   verify();
   try{return await nativeRename(from,to);}
   catch(error){
    if(process.platform!=='win32'||!WINDOWS_TRANSIENT_RENAME_CODES.has(error?.code)||attempt>=WINDOWS_RENAME_BACKOFF_MS.length)throw error;
    await sleep(WINDOWS_RENAME_BACKOFF_MS[attempt]);
   }
  }
 }finally{release?.();}
}
/** Publish a new immutable record without replacing a coincident existing ID.
 * Linking the already-fsynced temporary file is atomic on the same local volume.
 * The caller removes only its own temporary link after this returns. */
export async function publishImmutableContinuityRecord(from,to,{authorizeNow}={}){
 assertTestStoragePath(from);assertTestStoragePath(to);
 const context=assertContinuityRecordWrite(to),release=context?await context.controller.lockRecordWrite?.(context.operation):null;
 try{assertTestStoragePath(from);assertTestStoragePath(to);assertContinuityRecordWrite(to);assertOwnerAuthorization(to);if(typeof authorizeNow!=='function')throw TypeError('An immutable record needs its synchronous final approval.');const authorized=authorizeNow();if(authorized&&typeof authorized.then==='function'){authorized.catch?.(()=>{});continuityFail('CONTINUITY_RECORD_AUTHORIZATION','The final record approval must finish before saving.',503);}if(authorized===false)continuityFail('CONTINUITY_RECORD_AUTHORIZATION','Approval ended before this record was saved.',401);assertTestStoragePath(from);assertTestStoragePath(to);return await nativeLink(from,to);}finally{release?.();}
}
export async function checkpointContinuityEffect(kind,reference){
 assertOwnerAuthorization();
 const context=operations.getStore();if(!context)return;
 context.controller.assertWritable(context.operation);if(typeof context.operation?.checkpointBeforeEffect!=='function')continuityFail('CONTINUITY_EFFECT_NOT_READY','The shared store has not checked this action with its backup. Wait before buying, printing or sending.',503);
 const checkpoint=await context.operation.checkpointBeforeEffect({kind,effectId:reference});context.controller.assertWritable(context.operation);assertOwnerAuthorization();return checkpoint;
}
