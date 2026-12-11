import {resolveStorageTarget} from './storage-target.mjs';
import {currentStation,assertStationCurrent} from './station-context.mjs';
import {renameContinuityRecord as rename,currentContinuityOperation} from './continuity-context.mjs';
import {randomUUID} from 'node:crypto';
import {mkdir,readdir,readFile,open,unlink,lstat} from './storage-fs.mjs';
import path from 'node:path';
import {createWindowsCipher,restrictWindowsDirectory,decryptProtectedValues} from './store.mjs';
import {initialRegisterState,validateRegisterState,createRegister,RegisterError,MAX_REGISTER_EVENT_BYTES,REGISTER_MAPS,REGISTER_IMMUTABLE_MAPS,bindRegisterReadAccess} from './register.mjs';
import {createLegacyFinancialReader} from './financial-reader.mjs';
import {activeCardAttempt} from './register-card-state.mjs';
import {REGISTER_FORMAT,MAX_REGISTER_CHECKPOINT_BYTES,MAX_REGISTER_DERIVED_STATE_BYTES,REGISTER_CHECKPOINT_INTERVAL,MAX_REGISTER_HISTORY_EVENTS,registerHistoryDigest,registerProtectedDigest,readRegisterCheckpoint,writeRegisterCheckpoint,replayRegisterCheckpointTail,replayRegisterEvents,validateRegisterHistoryRecords,buildRegisterCheckpoint} from './register-history.mjs';

import {REGISTER_ARCHIVE_FORMAT,REGISTER_ARCHIVE_LIMITS,readRegisterArchiveEntries,validateRegisterArchiveFamily,buildRegisterArchiveBlock,registerArchiveReference,assertRegisterArchiveCapacity} from './register-archive.mjs';
import {identifierHash,IDENTIFIER_LIMITS} from './catalog-identifiers.mjs';

export {REGISTER_FORMAT,REGISTER_CHECKPOINT_FORMAT,MAX_REGISTER_CHECKPOINT_BYTES,REGISTER_CHECKPOINT_INTERVAL,applyRegisterEvent,replayRegisterEvents} from './register-history.mjs';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const EVENT_FILENAME=new RegExp(`^${UUID.source.slice(1,-1)}\\.protected\\.json$`,'i');
const copy=value=>structuredClone(value);
const serializedCache=new WeakMap();
function serialized(value){
  if(!value||typeof value!=='object')return JSON.stringify(value);
  let cached=serializedCache.get(value);
  if(cached===undefined){cached=JSON.stringify(value);serializedCache.set(value,cached);}
  return cached;
}
const same=(a,b)=>a===b||serialized(a)===serialized(b);
// Only this canonical store can mint a committed-prefix handle. No client JSON can be a handle.
const committedPrefixes=new WeakMap();
export function resolveCapturedRegisterPrefix(handle){const source=handle&&committedPrefixes.get(handle);if(!source)throw new RegisterError('REGISTER_PREFIX_HANDLE_REQUIRED','Use a captured, validated protected register prefix.',400);source.checkCurrent();return source;}
const fail=()=>{throw new RegisterError('REGISTER_STORAGE_UNAVAILABLE','The protected register journal could not be read or saved. Keep the original data and check the saved receipts before repeating a payment.',500);};
// Read-safe local authority check. It never acquires/renews a lease or calls the controller write fence.
function bindPrefixContinuity(){
  const original=currentContinuityOperation(),operation=original?.operation,controller=original?.controller;
  const changed=()=>{throw new RegisterError('REGISTER_PREFIX_AUTHORITY_CHANGED','The original shared-store read authority changed. Keep the original records and capture the current prefix again.',409);};
  if(!original)return ()=>{if(currentContinuityOperation()!==null)changed();return true;};
  if(operation?.open!==true||typeof operation.assertWritable!=='function'||typeof operation.requestId!=='string'||!UUID.test(operation.requestId)||typeof controller?.nodeId!=='string'||!UUID.test(controller.nodeId)||typeof controller?.clusterId!=='string'||!UUID.test(controller.clusterId))changed();
  const permit=operation.assertWritable();if(!permit||permit.then||typeof permit.id!=='string'||!UUID.test(permit.id)||!Number.isSafeInteger(permit.term)||permit.term<1){permit?.catch?.(()=>{});changed();}
  const binding={requestId:operation.requestId,nodeId:controller.nodeId,clusterId:controller.clusterId,leaseId:permit.id,term:permit.term};
  return ()=>{const current=currentContinuityOperation();if(current!==original||current?.operation!==operation||current?.controller!==controller||operation.open!==true||operation.requestId!==binding.requestId||controller.nodeId!==binding.nodeId||controller.clusterId!==binding.clusterId)changed();const latest=operation.assertWritable();if(!latest||latest.then||latest.id!==binding.leaseId||latest.term!==binding.term){latest?.catch?.(()=>{});changed();}return true;};
}
function difference(previous,next){
  const patch={};for(const name of ['settings','catalog'])if(!same(previous[name],next[name]))patch[name]=copy(next[name]);
  for(const name of REGISTER_MAPS){
    const before=previous[name]||{},after=next[name]||{};
    if(Object.keys(before).some(id=>!Object.hasOwn(after,id)))fail();
    const changes={};for(const [id,value] of Object.entries(after))if(!same(before[id],value)){if(REGISTER_IMMUTABLE_MAPS.includes(name)&&before[id])fail();changes[id]=copy(value);}
    if(Object.keys(changes).length)patch[name]=changes;
  }
  return patch;
}
async function noLinks(target){try{const info=await lstat(target);if(info.isSymbolicLink())fail();}catch(error){if(error.code!=='ENOENT')throw error;}}
async function atomicProtectedWrite(filename,value,assertWritable){
  const temporary=path.join(path.dirname(filename),`.register-${randomUUID()}.tmp`);let file;
  try{await noLinks(filename);assertWritable?.();file=await open(temporary,'wx',0o600);await file.writeFile(value,'utf8');await file.sync();await file.close();file=null;assertWritable?.();await rename(temporary,filename,{authorizeNow:assertWritable});}
  finally{await file?.close().catch(()=>{});await unlink(temporary).catch(()=>{});}
}

/** Each committed action remains an original append-only protected event.
 * A checkpoint caches a previously validated prefix; it never replaces it. */
export async function createRegisterStore(options={}){
 let {directory,memory}=resolveStorageTarget(options,{name:'Register journal storage',supportsMemory:true});
 let {cipher,checkpointCipher,restrictPermissions=true,now=Date.now}=options;
 const serviceOptions={};for(const key of Reflect.ownKeys(options)){if(["directory", "memory", "cipher", "checkpointCipher", "restrictPermissions", "now"].includes(key)||!Object.getOwnPropertyDescriptor(options,key).enumerable)continue;Object.defineProperty(serviceOptions,key,{value:options[key],enumerable:true,configurable:true,writable:true});}

  if(!directory&&!memory)throw new Error('Register storage requires a protected directory or explicit memory mode.');
  let state=initialRegisterState(),sequence=0,lastHash='',eventsDirectory,checkpointSequence=0,checkpointAttemptSequence=0;
  let archives=[],archiveEntries=[],historyActions=[],archivedSequence=0,archivedHeadHash='';
  let proofs=[],checkpointStatus={status:'not_needed',sequence:0};
  if(!memory){
    const explicitCipher=cipher;directory=path.resolve(directory);eventsDirectory=path.join(directory,'events');
    cipher??=createWindowsCipher({maxBytes:MAX_REGISTER_EVENT_BYTES});checkpointCipher??=explicitCipher||createWindowsCipher({maxBytes:MAX_REGISTER_CHECKPOINT_BYTES});
    if(!cipher.id||typeof cipher.encrypt!=='function'||typeof cipher.decrypt!=='function'||checkpointCipher.id!==cipher.id||typeof checkpointCipher.encrypt!=='function'||typeof checkpointCipher.decrypt!=='function')throw new Error('Register storage requires an explicit secure cipher.');
    await noLinks(directory);await mkdir(eventsDirectory,{recursive:true,mode:0o700});await noLinks(eventsDirectory);if(restrictPermissions)await restrictWindowsDirectory(directory);
    let checkpoint,family;try{checkpoint=await readRegisterCheckpoint({directory,cipher:checkpointCipher});archiveEntries=await readRegisterArchiveEntries({directory,cipher:checkpointCipher,checkpoint});family=validateRegisterArchiveFamily({checkpoint,archives:archiveEntries});if(checkpoint?.version===3){archives=copy(checkpoint.archives);historyActions=copy(checkpoint.historyActions);archivedSequence=checkpoint.archivedSequence;archivedHeadHash=checkpoint.archivedHeadHash;}}catch{fail();}
    const entries=await readdir(eventsDirectory,{withFileTypes:true}),events=[],prefix=new Map(checkpoint?.entries.map(entry=>[entry.id,entry])||[]),foundPrefix=new Set();
    if(entries.length>family.records.length+MAX_REGISTER_HISTORY_EVENTS+128)fail();let hotFiles=0;
    let pending=[],pendingBytes=0;
    async function flush(){
      if(!pending.length)return;
      const clear=await decryptProtectedValues(cipher,pending.map(item=>item.ciphertext),{maxBytes:MAX_REGISTER_EVENT_BYTES});
      for(let i=0;i<pending.length;i++){const event=JSON.parse(clear[i]);if(pending[i].name!==`${event.id}.protected.json`)fail();events.push(event);proofs.push({id:event.id,sequence:event.sequence,eventHash:event.hash,protectedSha256:pending[i].protectedSha256});}
      pending=[];pendingBytes=0;
    }
    for(const entry of entries){
      if(entry.name.startsWith('.register-')&&entry.name.endsWith('.tmp'))continue;
      if(!entry.isFile()||entry.isSymbolicLink()||!EVENT_FILENAME.test(entry.name))fail();
      const filename=path.join(eventsDirectory,entry.name);await noLinks(filename);
      try{
        const bytes=await readFile(filename);if(bytes.length>MAX_REGISTER_EVENT_BYTES*2)fail();const envelope=JSON.parse(bytes.toString('utf8'));if(envelope.format!==REGISTER_FORMAT||envelope.cipher!==cipher.id||typeof envelope.ciphertext!=='string')fail();
        const id=entry.name.slice(0,-'.protected.json'.length),protectedSha256=registerProtectedDigest(bytes),bound=prefix.get(id),archived=family.byId.get(id);
        if(archived){if(archived.protectedSha256!==protectedSha256)fail();continue;}
        if(++hotFiles>MAX_REGISTER_HISTORY_EVENTS)fail();
        if(bound){if(bound.protectedSha256!==protectedSha256)fail();foundPrefix.add(id);continue;}
        if(pending.length>=128||pendingBytes+envelope.ciphertext.length>Math.ceil(MAX_REGISTER_EVENT_BYTES*4/3))await flush();pending.push({name:entry.name,ciphertext:envelope.ciphertext,protectedSha256});pendingBytes+=envelope.ciphertext.length;
      }catch{fail();}
    }
    try{await flush();}catch{fail();}
    if(checkpoint){
      if(foundPrefix.size!==prefix.size)fail();const replay=replayRegisterCheckpointTail(checkpoint,events,{archives:archiveEntries});state=replay.state;sequence=replay.sequence;lastHash=replay.hash;checkpointSequence=checkpoint.sequence;
      proofs=[...checkpoint.entries,...proofs];
      checkpointAttemptSequence=checkpointSequence;checkpointStatus={status:'verified',sequence:checkpointSequence};
    }else{const replay=replayRegisterEvents(events);state=replay.state;sequence=replay.sequence;lastHash=replay.hash;}
    proofs.sort((a,b)=>a.sequence-b.sequence);
  }
  let queue=Promise.resolve();const journal=[];
  async function checkpointIfDue(){
    if(memory||sequence-checkpointAttemptSequence<REGISTER_CHECKPOINT_INTERVAL)return;
    checkpointAttemptSequence=sequence;
    try{
      await writeRegisterCheckpoint({directory,cipher:checkpointCipher,state,sequence,hash:lastHash,entries:proofs,createdAt:now(),...(archivedSequence?{version:3,archives,archivedSequence,archivedHeadHash,historyActions}:{})});checkpointSequence=sequence;checkpointStatus={status:'verified',sequence:checkpointSequence};
    }catch{checkpointStatus={status:'unavailable',sequence:checkpointSequence,notice:'The payment journal is saved. Its startup cache could not be refreshed; keep backups current.'};}
  }
  await checkpointIfDue();
  const storage={directory,memory,read:()=>copy(state),snapshot:()=>copy(state),isBusy:false,historyStatus:()=>copy(checkpointStatus),
    update(mutator,{assertWritable}={}){
      const operation=queue.then(async()=>{
        storage.isBusy=true;
        try{
          assertWritable?.();const next=copy(state),result=await mutator(next);assertWritable?.();validateRegisterState(next);const patch=difference(state,next);if(!Object.keys(patch).length)return copy(result);
          if(proofs.length>=MAX_REGISTER_HISTORY_EVENTS)throw new RegisterError('REGISTER_HISTORY_FULL','The register history needs archiving. Ask the owner to open Saved data and choose Archive older history. Saved receipts and unfinished sales will stay available.',409);
          if(Buffer.byteLength(JSON.stringify(next))>MAX_REGISTER_DERIVED_STATE_BYTES)throw new RegisterError('REGISTER_STATE_FULL','The saved store records reached their safe capacity. Nothing was saved. Keep a backup and ask for help before taking another payment.',409);
          if(!Number.isSafeInteger(sequence+1))fail();
          const content={version:sequence+1>MAX_REGISTER_HISTORY_EVENTS?2:1,id:randomUUID(),sequence:sequence+1,previousHash:lastHash,createdAt:now(),patch},event={...content,hash:registerHistoryDigest(content)},serialized=JSON.stringify(event);
          if(Buffer.byteLength(serialized)>MAX_REGISTER_EVENT_BYTES)throw new RegisterError('REGISTER_ACTION_TOO_LARGE','This register action is too large. Split the sale into fewer items; nothing was marked paid.',413);
          if(!memory){
            await noLinks(directory);await noLinks(eventsDirectory);const filename=path.join(eventsDirectory,`${event.id}.protected.json`);
            try{const ciphertext=await cipher.encrypt(serialized),protectedValue=JSON.stringify({format:REGISTER_FORMAT,cipher:cipher.id,ciphertext});assertWritable?.();await atomicProtectedWrite(filename,protectedValue,assertWritable);proofs.push({id:event.id,sequence:event.sequence,eventHash:event.hash,protectedSha256:registerProtectedDigest(protectedValue)});}catch(error){if(error?.name==='RegisterError'||error?.name==='StaffError'||error?.name==='SecurityError'||error?.name==='StationError')throw error;fail();}
          }else{journal.push(copy(event));proofs.push({id:event.id,sequence:event.sequence,eventHash:event.hash,protectedSha256:event.hash});}
          state=next;sequence=event.sequence;lastHash=event.hash;
          // A cache failure must never report a durably committed sale as unpaid.
          await checkpointIfDue();return copy(result);
        }finally{storage.isBusy=false;}
      });queue=operation.catch(()=>{});return operation;
    },
    async identifierHistorySeed(){
      // Runs in the journal queue so the seed names one exact, validated prefix.
      const operation=queue.then(async()=>{
        const throughSequence=sequence,headHash=lastHash,rows=memory?journal.map(event=>({event})):[];
        if(!memory){rows.length=0;const checkpoint=buildRegisterCheckpoint({state,sequence,hash:lastHash,entries:proofs,...(archivedSequence?{version:3,archives,archivedSequence,archivedHeadHash,historyActions}:{version:2})}),family=validateRegisterArchiveFamily({checkpoint,archives:archiveEntries});rows.push(...family.records);
          // The originals remain available after archiving. Check each original
          // ciphertext against its verified journal proof before using its codes.
          const allProofs=[...family.records.map(row=>({id:row.event.id,sequence:row.event.sequence,eventHash:row.event.hash,protectedSha256:row.protectedSha256})),...proofs];
          for(const proof of allProofs){const filename=path.join(eventsDirectory,proof.id+'.protected.json');await noLinks(filename);const bytes=await readFile(filename);if(bytes.length>MAX_REGISTER_EVENT_BYTES*2||registerProtectedDigest(bytes)!==proof.protectedSha256)fail();if(proof.sequence>archivedSequence){const envelope=JSON.parse(bytes.toString('utf8'));if(envelope.format!==REGISTER_FORMAT||envelope.cipher!==cipher.id)fail();const event=JSON.parse(await cipher.decrypt(envelope.ciphertext));if(event.id!==proof.id||event.hash!==proof.eventHash||event.sequence!==proof.sequence)fail();rows.push({event,protectedSha256:proof.protectedSha256});}}
          validateRegisterHistoryRecords({events:rows.map(row=>({path:'register/events/'+row.event.id+'.protected.json',data:row.event,protectedSha256:row.protectedSha256})),checkpoint,archives:archiveEntries});
        }
        const claims=new Map(),add=item=>{if(item.barcode)claims.set(JSON.stringify([item.barcode,item.id]),{code:item.barcode,itemId:item.id,unitsPerScan:1});};
        for(const row of rows)for(const item of row.event.patch.catalog?.items||[])add(item);for(const item of state.catalog.items)add(item);for(const row of Object.values(state.retiredCatalogItems||{}))add(row.item);for(const row of Object.values(state.catalogRetirements||{}))add(row.itemSnapshot);
        if(claims.size>IDENTIFIER_LIMITS.claims)throw new RegisterError('REGISTER_IDENTIFIERS_CAPACITY','Original barcode history reached its supported capacity. Nothing was removed. Ask for a capacity review.',409);
        const values=[...claims.values()].sort((a,b)=>a.code.localeCompare(b.code)||a.itemId.localeCompare(b.itemId)),seed={throughSequence,headHash,claimsFingerprint:identifierHash(values),claims:values};
        return {seed,assertCurrent:()=>{if(sequence!==throughSequence||lastHash!==headHash)throw new RegisterError('REGISTER_IDENTIFIERS_HISTORY_CHANGED','The store changed while its original codes were checked. Review the latest codes and save again.',409);}};
      });queue=operation.catch(()=>{});return operation;
    },
    async idle(){await queue;},busy:()=>storage.isBusy,
    ...(memory?{journal:()=>copy(journal)}:{}),
  };
  // Internal read-only state view for zero-clone read projections in register.mjs.
  Object.defineProperty(storage,'readView',{value:()=>state,enumerable:false,configurable:false});

  function historyArchiveStatus(){const compressedBytes=archives.reduce((sum,row)=>sum+row.compressedBytes,0),clearBytes=archives.reduce((sum,row)=>sum+row.clearBytes,0),budgetBlocked=archives.length>=REGISTER_ARCHIVE_LIMITS.blocks||compressedBytes>=REGISTER_ARCHIVE_LIMITS.totalCompressedBytes||clearBytes>=REGISTER_ARCHIVE_LIMITS.totalClearBytes;return {budgetBlocked,canArchive:proofs.length>0&&!budgetBlocked,journalActions:proofs.length,journalActionLimit:MAX_REGISTER_HISTORY_EVENTS,totalJournalActions:sequence,archivedJournalActions:archivedSequence,archiveBlocks:archives.length,archiveBlockLimit:REGISTER_ARCHIVE_LIMITS.blocks,compressedBytes:archives.reduce((sum,row)=>sum+row.compressedBytes,0),compressedByteLimit:REGISTER_ARCHIVE_LIMITS.totalCompressedBytes,clearBytes:archives.reduce((sum,row)=>sum+row.clearBytes,0),clearByteLimit:REGISTER_ARCHIVE_LIMITS.totalClearBytes,maintenanceRecommended:proofs.length>=Math.floor(MAX_REGISTER_HISTORY_EVENTS*.9),sequence,headHash:lastHash};}
  function archiveHistory(payload={},options={}){
    const operation=queue.then(async()=>{
      storage.isBusy=true;
      try{
        const authorizeNow=options.authorizeNow;
        const check=()=>{if(typeof authorizeNow!=='function')throw new RegisterError('REGISTER_ARCHIVE_OWNER_REQUIRED','Ask the owner to unlock Store setup before archiving history.',401);const checked=authorizeNow();if(checked&&typeof checked.then==='function'){checked.catch?.(()=>{});throw new RegisterError('REGISTER_ARCHIVE_OWNER_REQUIRED','The owner check must finish before history can be archived.',401);}if(checked===false)throw new RegisterError('REGISTER_ARCHIVE_OWNER_REQUIRED','The owner check ended. Unlock Store setup and try again.',401);};check();
        const requestId=payload.requestId,raw=payload.actor,stationId=payload.stationId,stationName=payload.stationName,reason=payload.reason??'';
        if(!UUID.test(requestId||'')||!raw||!['staff','owner'].includes(raw.kind)||typeof raw.name!=='string'||!raw.name.trim()||raw.name.length>100||/[\u0000-\u001f\u007f<>]/u.test(raw.name)||raw.staffId!==undefined&&!UUID.test(raw.staffId)||raw.role!==undefined&&(typeof raw.role!=='string'||raw.role.length>40)||!UUID.test(stationId||'')||typeof stationName!=='string'||!stationName.trim()||stationName.length>40||/[\u0000-\u001f\u007f<>]/u.test(stationName)||typeof reason!=='string'||reason.length>300||/[\u0000-\u001f\u007f<>]/u.test(reason)||payload.expectedSequence!==undefined&&(!Number.isSafeInteger(payload.expectedSequence)||payload.expectedSequence<0)||payload.expectedHash!==undefined&&(typeof payload.expectedHash!=='string'||payload.expectedHash!==''&&!/^[a-f0-9]{64}$/.test(payload.expectedHash)))throw new RegisterError('REGISTER_ARCHIVE_INVALID','Review the owner, register and history details, then try again.',400);
        const actor={kind:raw.kind,...(raw.staffId?{staffId:raw.staffId}:{}),name:raw.name,...(raw.role?{role:raw.role}:{})},requestFingerprint=registerHistoryDigest({requestId,actor,stationId,stationName,reason,expectedSequence:payload.expectedSequence??null,expectedHash:payload.expectedHash??null});
        const prior=historyActions.find(row=>row.requestId===requestId);
        const result=action=>({archivedActions:action.toSequence-action.fromSequence+1,archivedThrough:action.toSequence,archiveBlocks:action.archiveIds.length,requestId:action.requestId});
        if(prior){if(prior.requestFingerprint!==requestFingerprint)throw new RegisterError('REGISTER_ARCHIVE_REQUEST_CONFLICT','This archive request was already used with different details. Refresh the page and try again.',409);return result(prior);}
        if(payload.expectedSequence!==undefined&&payload.expectedSequence!==sequence||payload.expectedHash!==undefined&&payload.expectedHash!==lastHash)throw new RegisterError('REGISTER_ARCHIVE_CHANGED','The store changed while you reviewed history. Refresh the page and choose Archive older history again.',409);
        if(!proofs.length)return {archivedActions:0,archivedThrough:archivedSequence,archiveBlocks:0,requestId};
        const rows=[];let preparedLogicalBytes=archives.reduce((sum,ref)=>sum+ref.clearBytes,0);const appendRow=row=>{preparedLogicalBytes+=Buffer.byteLength(JSON.stringify(row))+1;if(preparedLogicalBytes>REGISTER_ARCHIVE_LIMITS.totalClearBytes)throw new RegisterError('REGISTER_ARCHIVE_CAPACITY','Earlier history reached its supported recovery budget. Keep a verified backup and ask for a capacity review. Nothing was removed.',409);rows.push(row);};
        if(memory){const byId=new Map(journal.map(event=>[event.id,event]));for(const proof of proofs){const event=byId.get(proof.id);if(!event)fail();appendRow({event:copy(event),protectedSha256:proof.protectedSha256});}}
        else{
          let pending=[],pendingBytes=0;
          const flush=async()=>{if(!pending.length)return;check();const values=await decryptProtectedValues(cipher,pending.map(row=>row.ciphertext),{maxBytes:MAX_REGISTER_EVENT_BYTES});check();for(let i=0;i<pending.length;i++){const event=JSON.parse(values[i]),proof=pending[i].proof;if(event.id!==proof.id||event.hash!==proof.eventHash||event.sequence!==proof.sequence)fail();appendRow({event,protectedSha256:proof.protectedSha256});}pending=[];pendingBytes=0;};
          for(const proof of proofs){check();const filename=path.join(eventsDirectory,proof.id+'.protected.json');await noLinks(filename);const bytes=await readFile(filename);if(bytes.length>MAX_REGISTER_EVENT_BYTES*2||registerProtectedDigest(bytes)!==proof.protectedSha256)fail();const envelope=JSON.parse(bytes.toString('utf8'));if(envelope.format!==REGISTER_FORMAT||envelope.cipher!==cipher.id||typeof envelope.ciphertext!=='string')fail();if(pending.length>=128||pendingBytes+envelope.ciphertext.length>Math.ceil(MAX_REGISTER_EVENT_BYTES*4/3))await flush();pending.push({proof,ciphertext:envelope.ciphertext});pendingBytes+=envelope.ciphertext.length;}await flush();
        }
        const checkpoint=archivedSequence?buildRegisterCheckpoint({state,sequence,hash:lastHash,entries:proofs,version:3,archives,archivedSequence,archivedHeadHash,historyActions}):buildRegisterCheckpoint({state,sequence,hash:lastHash,entries:proofs,version:2});
        validateRegisterHistoryRecords({events:rows.map(row=>({path:'register/events/'+row.event.id+'.protected.json',data:row.event,protectedSha256:row.protectedSha256})),checkpoint,archives:archiveEntries});check();
        const blocks=[];let group=[],bytes=26,previous=archivedHeadHash;
        const seal=()=>{if(!group.length)return;const block=buildRegisterArchiveBlock({records:group,previousHeadHash:previous,createdAt:now()});blocks.push(block);previous=block.headHash;group=[];bytes=26;};
        for(const row of rows){const length=Buffer.byteLength(JSON.stringify(row))+1;if(group.length&&bytes+length>REGISTER_ARCHIVE_LIMITS.blockClearBytes-64)seal();group.push(row);bytes+=length;}seal();
        const nextRefs=[...archives,...blocks.map(registerArchiveReference)],action={requestId,requestFingerprint,at:now(),actor,stationId,stationName,fromSequence:archivedSequence+1,toSequence:sequence,archiveIds:blocks.map(row=>row.id),reason},nextActions=[...historyActions,action];
        assertRegisterArchiveCapacity(nextRefs,nextActions);
        const nextCheckpoint=buildRegisterCheckpoint({state,sequence,hash:lastHash,entries:[],version:3,archives:nextRefs,archivedSequence:sequence,archivedHeadHash:lastHash,historyActions:nextActions});
        const prepared=blocks.map(data=>({path:'register/history/'+data.id+'.protected.json',data})),nextEntries=[...archiveEntries,...prepared];validateRegisterArchiveFamily({checkpoint:nextCheckpoint,archives:nextEntries});
        if(!memory){const historyDirectory=path.join(directory,'history');await noLinks(directory);await noLinks(historyDirectory);await mkdir(historyDirectory,{recursive:true,mode:0o700});for(const block of blocks){check();const filename=path.join(historyDirectory,block.id+'.protected.json');try{await lstat(filename);fail();}catch(error){if(error.code!=='ENOENT')throw error;}const ciphertext=await checkpointCipher.encrypt(JSON.stringify(block));check();await atomicProtectedWrite(filename,JSON.stringify({format:REGISTER_ARCHIVE_FORMAT,cipher:checkpointCipher.id,ciphertext}),check);}
          // This descriptor is the sole commit point. Prepared blocks remain harmless
          // if the owner changes or power fails before the final atomic rename.
          await writeRegisterCheckpoint({directory,cipher:checkpointCipher,state,sequence,hash:lastHash,entries:[],createdAt:now(),version:3,archives:nextRefs,archivedSequence:sequence,archivedHeadHash:lastHash,historyActions:nextActions,assertWritable:check});
        }else check();
        archives=nextRefs;archiveEntries=nextEntries;historyActions=nextActions;archivedSequence=sequence;archivedHeadHash=lastHash;proofs=[];checkpointSequence=sequence;checkpointAttemptSequence=sequence;checkpointStatus={status:'verified',sequence};return result(action);
      }finally{storage.isBusy=false;}
    });queue=operation.catch(()=>{});return operation;
  }
  function captureOriginalPrefix({session,permission='owner',authorizeNow}={}){
    if(memory)throw new RegisterError('REGISTER_PREFIX_DISK_REQUIRED','The unused original-prefix experiment requires a protected disk store.',400);
    if(permission!=='owner'||typeof session?.counterPermissionCheckNow!=='function'||typeof authorizeNow!=='function')throw new RegisterError('REGISTER_PREFIX_OWNER_REQUIRED','Current owner and employee checks are required for this unused experiment.',401);
    // Capture original authority before waiting for the journal queue or loading the helper.
    const physical=currentStation(),access=bindRegisterReadAccess(session,'owner'),checkAuthority=bindPrefixContinuity(),checkAccess=()=>{assertStationCurrent(physical);const current=currentStation();if(current.stationId!==physical.stationId||current.deviceId!==undefined&&current.deviceId!==physical.deviceId||current.deviceGeneration!==undefined&&current.deviceGeneration!==physical.deviceGeneration)throw new RegisterError('REGISTER_PREFIX_STATION_CHANGED','The original physical register changed. Capture its current prefix again.',401);access.check();checkAuthority();const result=authorizeNow();if(result!==true){result?.catch?.(()=>{});throw new RegisterError('REGISTER_PREFIX_ACCESS_CHANGED','Original owner access changed while reading the protected prefix.',401);}return true;};checkAccess();
    const operation=queue.then(async()=>{
      checkAccess();const captured=state,head={sequence,hash:lastHash},capturedArchives=archives;
      const checkCurrent=()=>{checkAccess();if(state!==captured||sequence!==head.sequence||lastHash!==head.hash||archives!==capturedArchives)throw new RegisterError('REGISTER_PREFIX_CHANGED','The committed register prefix changed. Keep the original source and capture it again.',409);return true;};
      const {prepareValidatedRegisterPrefix}=await import('./financial-prefix-capture.mjs');checkCurrent();
      const source=await prepareValidatedRegisterPrefix({directory,eventsDirectory,cipher,checkpointCipher,state:captured,head,proofs:copy(proofs),archives:copy(archives),checkCurrent});checkCurrent();
      const handle=Object.freeze({protocol:1,previewOnly:true,canActivate:false,head:Object.freeze({...head}),sourceGeneration:source.sourceGeneration});committedPrefixes.set(handle,source);return handle;
    });queue=operation.catch(()=>{});return operation;
  }
  return Object.assign(createRegister(storage,{now,...serviceOptions}),{
    // The caller already holds the shipment lock. Serialize the shipment-only
    // write behind earlier payments and ahead of the next cash or card check.
    // Never enqueue another register operation from saveShipment.
    withUnpaidShipmentEdit({id,quoteId},saveShipment){
      const operation=queue.then(async()=>{
        if(state.fulfillments[id])return null;
        for(const cart of Object.values(state.carts)){
          const pending=activeCardAttempt(cart);
          if(pending?.frozen.groups.some(group=>group.shipmentId===id||group.quoteId===quoteId))return null;
        }
        return saveShipment();
      });
      queue=operation.catch(()=>{});
      return operation;
    },
    async financialSnapshot({session,permission='counter',authorizeNow}={}){const access=bindRegisterReadAccess(session,permission),captured=state,head={sequence,hash:lastHash},check=()=>{access.check();if(authorizeNow){const result=authorizeNow();if(result===false||result?.then){result?.catch?.(()=>{});throw new RegisterError('REGISTER_READER_ACCESS_CHANGED','Access changed while saved financial records were being read.',401);}}return true;};check();return createLegacyFinancialReader({state:captured,head,authorizeNow:check,assertCurrent:()=>{check();if(state!==captured||sequence!==head.sequence||lastHash!==head.hash)throw new RegisterError('REGISTER_READER_SOURCE_CHANGED','Saved financial records changed. Show their current details before continuing.',409);return true;}});},
    captureOriginalPrefix,
    readWorking(){return {settings:copy(state.settings),catalog:copy(state.catalog)};},
    financialHead(){return {sequence,hash:lastHash};},
    archiveHistory,historyArchiveStatus,storageMetrics:()=>({...historyArchiveStatus(),derivedStateBytes:Buffer.byteLength(JSON.stringify(state)),derivedStateLimit:MAX_REGISTER_DERIVED_STATE_BYTES})});
}
