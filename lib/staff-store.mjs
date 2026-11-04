import {resolveStorageTarget} from './storage-target.mjs';
import {renameContinuityRecord as rename} from './continuity-context.mjs';
import {randomUUID} from 'node:crypto';
import {mkdir,readFile,open,unlink,lstat,readdir} from './storage-fs.mjs';
import path from 'node:path';
import {createWindowsCipher,restrictWindowsDirectory} from './store.mjs';
import {capturePrivateRead} from './captured-private-read.mjs';
import {initialStaffState,validateStaffSnapshot,STAFF_FORMAT,MAX_STAFF_BYTES,StaffError} from './staff.mjs';
import {staffCapacityMetrics} from './staff-capacity.mjs';
import {STAFF_HISTORY_FORMAT,STAFF_HISTORY_PATH_RE,MAX_STAFF_HISTORY_RECORD_BYTES,MAX_STAFF_HISTORY_TOTAL_BYTES,MAX_STAFF_HISTORY_LOGICAL_TOTAL_BYTES,MAX_STAFF_HISTORY_ARCHIVES,staffHistoryHash,staffHistoryPath,validateStaffHistoryManifest,validateStaffHistoryRecords,validateStaffLogicalState,createStaffHistoryIndex,addStaffHistoryToIndex,prepareStaffHistoryRollover,staffHistoryRolloverNeeded,staffHistoryArchiveEligible} from './staff-history.mjs';
export {validateStaffSnapshot,STAFF_FORMAT,MAX_STAFF_BYTES};
export async function createStaffStore(options={}){
 let {directory,memory}=resolveStorageTarget(options,{name:'Employee storage',supportsMemory:true});
 let {cipher,restrictPermissions=true,now=Date.now,archiveIdFactory=randomUUID}=options;

  if(!directory&&!memory)throw new Error('Staff records require a protected directory or explicit memory mode.');
  let data=initialStaffState(),filename,persisted=memory;const unavailable=()=>new StaffError('STAFF_STORAGE_UNAVAILABLE','Protected staff records could not be opened or saved. Existing records were not replaced.',500);
  if(!memory){directory=path.resolve(directory);cipher??=createWindowsCipher({maxBytes:MAX_STAFF_BYTES});if(!cipher.id||typeof cipher.encrypt!=='function'||typeof cipher.decrypt!=='function')throw new Error('A secure staff cipher is required.');await mkdir(directory,{recursive:true,mode:0o700});if(restrictPermissions)await restrictWindowsDirectory(directory);filename=path.join(directory,'state.protected.json');try{const bytes=await readFile(filename);if(bytes.length>MAX_STAFF_BYTES*2)throw unavailable();const envelope=JSON.parse(bytes.toString('utf8'));if(envelope.format!==STAFF_FORMAT||envelope.cipher!==cipher.id||typeof envelope.ciphertext!=='string')throw unavailable();data=validateStaffSnapshot(JSON.parse(await cipher.decrypt(envelope.ciphertext)));persisted=true;}catch(error){if(error.code!=='ENOENT')throw unavailable();}}
  const archiveRecords=new Map(),transactionIndexes=new WeakMap();let index=createStaffHistoryIndex(),preparedCopies=0;
  async function noLinks(target){let current=path.resolve(target);while(current&&current!==path.dirname(directory)){try{if((await lstat(current)).isSymbolicLink())throw unavailable();}catch(error){if(error.code!=='ENOENT')throw error;}if(current===directory)break;current=path.dirname(current);}}
  if(!memory){
    const references=validateStaffHistoryManifest(data.history).archives;
    for(const ref of references){const target=path.join(directory,'history',ref.id+'.protected.json');try{await noLinks(target);const bytes=await readFile(target);if(bytes.length>MAX_STAFF_HISTORY_RECORD_BYTES*2)throw unavailable();const envelope=JSON.parse(bytes.toString('utf8'));if(envelope.format!==STAFF_HISTORY_FORMAT||envelope.cipher!==cipher.id||typeof envelope.ciphertext!=='string')throw unavailable();archiveRecords.set(ref.id,JSON.parse(await cipher.decrypt(envelope.ciphertext)));}catch{throw unavailable();}}
    try{await noLinks(path.join(directory,'history'));const files=await readdir(path.join(directory,'history'),{withFileTypes:true});for(const entry of files){if(entry.isSymbolicLink())throw unavailable();const match=STAFF_HISTORY_PATH_RE.exec('staff/history/'+entry.name);if(entry.isFile()&&match&&!archiveRecords.has(match[1]))preparedCopies++;}}catch(error){if(error.code!=='ENOENT')throw error;}
  }
  const initial=validateStaffHistoryRecords({state:data,archives:[...archiveRecords].map(([id,value])=>({path:staffHistoryPath(id),data:value}))});index=initial.index;
  let serializedData=JSON.stringify(data),queue=Promise.resolve(),metrics=measure();
  function measure(){
    const value=staffCapacityMetrics(data),history=validateStaffHistoryManifest(data.history),bytes=history.archives.reduce((n,row)=>n+row.bytes,0),logicalBytes=history.archives.reduce((n,row)=>n+row.logicalBytes,0),counts=Object.fromEntries(['audit','requests','shifts'].map(key=>[key,index.counts[key]])),needsRollover=staffHistoryRolloverNeeded(data),eligible=staffHistoryArchiveEligible(data,{bytes:value.bytes.count});let canArchive=eligible,budgetBlocked=false;
    // Compression is not on the ordinary sign-in/poll fast path. Estimate the
    // exact next generation only when a write is about to need rollover, or
    // history is nearing its explicit recovery budget.
    if(eligible&&(needsRollover||bytes>=MAX_STAFF_HISTORY_TOTAL_BYTES*.9||logicalBytes>=MAX_STAFF_HISTORY_LOGICAL_TOTAL_BYTES*.9||history.archives.length>=MAX_STAFF_HISTORY_ARCHIVES-2))try{canArchive=!!prepareStaffHistoryRollover(data,{force:true,now:()=>0});}catch{canArchive=false;budgetBlocked=true;}
    value.archiveAvailable=canArchive;value.originalHistoryDeletion=false;value.history={version:1,revision:history.revision,archives:history.archives.length,archiveLimit:MAX_STAFF_HISTORY_ARCHIVES,bytes,byteLimit:MAX_STAFF_HISTORY_TOTAL_BYTES,logicalBytes,logicalByteLimit:MAX_STAFF_HISTORY_LOGICAL_TOTAL_BYTES,counts,preparedCopies,eligible,canArchive,budgetBlocked,automaticRollover:true,allHistoryRetained:true};
    if(needsRollover&&(budgetBlocked||!eligible))value.maintenanceRequired=true;value.signInAuditAvailable=!value.maintenanceRequired;return value;
  }
  const viewIndex=state=>transactionIndexes.get(state)||index;
  const logicalShifts=state=>{const all=new Map(viewIndex(state).shifts);for(const shift of state.shifts)all.set(shift.id,shift);return [...all.values()];};
  function authorize(check){if(check===undefined)return;if(typeof check!=='function')throw unavailable();const proof=check();if(proof&&typeof proof.then==='function'){proof.catch?.(()=>{});throw unavailable();}}
  function planFor(state,force){return prepareStaffHistoryRollover(state,{force,now,idFactory:archiveIdFactory});}
  function stageIndex(plan){const staged=structuredClone(index);for(const archive of plan?.archives||[])addStaffHistoryToIndex(staged,archive.payload);return staged;}
  async function writeArchive(archive,check){
    const target=path.join(directory,'history',archive.wrapper.id+'.protected.json');await noLinks(target);await mkdir(path.dirname(target),{recursive:true,mode:0o700});await noLinks(target);
    try{await lstat(target);throw unavailable();}catch(error){if(error.code!=='ENOENT')throw error;}
    const temporary=path.join(directory,`.staff-history-${randomUUID()}.tmp`);let file;
    try{authorize(check);const ciphertext=await cipher.encrypt(JSON.stringify(archive.wrapper));file=await open(temporary,'wx',0o600);await file.writeFile(JSON.stringify({format:STAFF_HISTORY_FORMAT,cipher:cipher.id,ciphertext}),'utf8');await file.sync();await file.close();file=null;authorize(check);await rename(temporary,target,{authorizeNow:check});preparedCopies++;}finally{await file?.close().catch(()=>{});await unlink(temporary).catch(()=>{});}
  }
  async function commit(next,result,plan,staged,check,expectedHistory){
    if(staffHistoryHash(next.history??null)!==staffHistoryHash(expectedHistory??null))throw Object.assign(new Error('Employee-history references can change only through the protected archive action.'),{name:'StaffError',code:'STAFF_HISTORY_INVALID',status:409});
    validateStaffLogicalState(next,staged);const serializedNext=JSON.stringify(next);if(persisted&&serializedNext===serializedData)return structuredClone(result);
    if(!memory){let file;const temporary=path.join(directory,`.staff-${randomUUID()}.tmp`);try{for(const archive of plan?.archives||[])await writeArchive(archive,check);authorize(check);const ciphertext=await cipher.encrypt(serializedNext);file=await open(temporary,'wx',0o600);await file.writeFile(JSON.stringify({format:STAFF_FORMAT,cipher:cipher.id,ciphertext}),'utf8');await file.sync();await file.close();file=null;authorize(check);await rename(temporary,filename,{authorizeNow:check});}catch(error){if(error?.code?.startsWith('CONTINUITY_')||error?.code?.startsWith('STAFF_'))throw error;throw unavailable();}finally{await file?.close().catch(()=>{});await unlink(temporary).catch(()=>{});}}
    for(const archive of plan?.archives||[])archiveRecords.set(archive.wrapper.id,structuredClone(archive.wrapper));if(plan&&!memory)preparedCopies-=plan.archives.length;data=next;index=staged;persisted=true;serializedData=serializedNext;metrics=measure();return structuredClone(result);
  }
  function enqueue(work){const operation=queue.then(work);queue=operation.catch(()=>{});return operation;}
  return {
    directory,memory,read:()=>structuredClone(data),snapshot:()=>structuredClone(data),captureReadGuard:()=>capturePrivateRead(()=>data,{maxBytes:MAX_STAFF_BYTES}),storageMetrics:()=>{const current=structuredClone(metrics);current.history.preparedCopies=preparedCopies;return current;},
    historyShifts:(state=data)=>structuredClone(logicalShifts(state)),
    findHistoryRequest:(id,state=data)=>structuredClone(viewIndex(state).requests.get(id)),
    findHistoryShift:(id,state=data)=>structuredClone(viewIndex(state).shifts.get(id)),
    historyRecords:()=>[...archiveRecords].map(([id,value])=>({path:staffHistoryPath(id),data:structuredClone(value)})),
    update(mutator,{allowArchive=true,authorizeNow}={}){return enqueue(async()=>{authorize(authorizeNow);const plan=allowArchive?planFor(data,false):null,next=plan?.next||structuredClone(data),staged=plan?stageIndex(plan):index,expectedHistory=structuredClone(next.history);transactionIndexes.set(next,staged);try{const result=await mutator(next);return await commit(next,result,plan,staged,authorizeNow,expectedHistory);}finally{transactionIndexes.delete(next);}});},
    archiveHistory({requestId,fingerprint,expectedHistoryRevision,actor,station,authorizeNow}={}){return enqueue(async()=>{
      const ownerCheck=()=>{if(typeof authorizeNow!=='function')throw Object.assign(new Error('Current owner approval is required before protecting earlier history.'),{name:'StaffError',code:'STAFF_HISTORY_OWNER_REQUIRED',status:403});const proof=authorizeNow();if(!proof||proof.kind!=='owner'||proof.authenticated!==true||typeof proof.then==='function'){proof?.catch?.(()=>{});throw Object.assign(new Error('Current owner approval is required before protecting earlier history.'),{name:'StaffError',code:'STAFF_HISTORY_OWNER_REQUIRED',status:403});}return proof;};
      ownerCheck();if(!/^[a-f0-9-]{36}$/.test(requestId||'')||!/^[a-f0-9]{64}$/.test(fingerprint||'')||actor?.kind!=='owner'||actor.authenticated!==true)throw Object.assign(new Error('Owner approval and the original archive request are required.'),{name:'StaffError',code:'STAFF_HISTORY_OWNER_REQUIRED',status:403});
      const prior=data.requests.find(row=>row.id===requestId)||index.requests.get(requestId);if(prior){if(prior.kind!=='history_archive'||prior.fingerprint!==fingerprint)throw Object.assign(new Error('This history request changed. Reopen the owner history review.'),{name:'StaffError',code:'STAFF_REQUEST_CONFLICT',status:409});return structuredClone(prior.result);}
      const history=validateStaffHistoryManifest(data.history);if(expectedHistoryRevision!==history.revision)throw Object.assign(new Error('Earlier history changed at another register. Show the latest review before making room.'),{name:'StaffError',code:'STAFF_HISTORY_CHANGED',status:409});const plan=planFor(data,true);if(!plan)return {archived:false,historyRevision:history.revision,movedCounts:{audit:0,requests:0,shifts:0}};
      const next=plan.next,staged=stageIndex(plan),result={archived:true,historyRevision:next.history.revision,movedCounts:plan.movedCounts,archiveIds:plan.archives.map(item=>item.wrapper.id)},savedActor=structuredClone(actor);delete savedActor.authGeneration;
      next.audit.push({id:randomUUID(),at:now(),action:'history_archived',actor:savedActor,...(station?{station:structuredClone(station)}:{}),historyRevision:next.history.revision,archiveIds:result.archiveIds,counts:structuredClone(plan.movedCounts)});next.requests.push({id:requestId,kind:'history_archive',fingerprint,at:now(),result:structuredClone(result)});
      return commit(next,result,plan,staged,ownerCheck,structuredClone(next.history));
    });}
  };
}
