import {renameContinuityRecord as rename} from './continuity-context.mjs';
import {randomUUID} from 'node:crypto';
import {mkdir,readdir,readFile,open,unlink,lstat} from 'node:fs/promises';
import path from 'node:path';
import {createWindowsCipher,restrictWindowsDirectory,decryptProtectedValues} from './store.mjs';
import {initialRegisterState,validateRegisterState,createRegister,RegisterError,MAX_REGISTER_EVENT_BYTES,REGISTER_MAPS,REGISTER_IMMUTABLE_MAPS} from './register.mjs';
import {REGISTER_FORMAT,MAX_REGISTER_CHECKPOINT_BYTES,MAX_REGISTER_DERIVED_STATE_BYTES,REGISTER_CHECKPOINT_INTERVAL,MAX_REGISTER_HISTORY_EVENTS,registerHistoryDigest,registerProtectedDigest,readRegisterCheckpoint,writeRegisterCheckpoint,replayRegisterCheckpointTail,replayRegisterEvents} from './register-history.mjs';

export {REGISTER_FORMAT,REGISTER_CHECKPOINT_FORMAT,MAX_REGISTER_CHECKPOINT_BYTES,REGISTER_CHECKPOINT_INTERVAL,applyRegisterEvent,replayRegisterEvents} from './register-history.mjs';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const EVENT_FILENAME=new RegExp(`^${UUID.source.slice(1,-1)}\\.protected\\.json$`,'i');
const copy=value=>structuredClone(value),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const fail=()=>{throw new RegisterError('REGISTER_STORAGE_UNAVAILABLE','The protected register journal could not be read or saved. Keep the original data and check the saved receipts before repeating a payment.',500);};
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
  try{await noLinks(filename);assertWritable?.();file=await open(temporary,'wx',0o600);await file.writeFile(value,'utf8');await file.sync();await file.close();file=null;assertWritable?.();await rename(temporary,filename);}
  finally{await file?.close().catch(()=>{});await unlink(temporary).catch(()=>{});}
}

/** Each committed action remains an original append-only protected event.
 * A checkpoint caches a previously validated prefix; it never replaces it. */
export async function createRegisterStore({directory,cipher,checkpointCipher,restrictPermissions=true,memory=false,now=Date.now,...serviceOptions}={}){
  if(!directory&&!memory)throw new Error('Register storage requires a protected directory or explicit memory mode.');
  let state=initialRegisterState(),sequence=0,lastHash='',eventsDirectory,checkpointSequence=0,checkpointAttemptSequence=0;
  let proofs=[],checkpointStatus={status:'not_needed',sequence:0};
  if(!memory){
    const explicitCipher=cipher;directory=path.resolve(directory);eventsDirectory=path.join(directory,'events');
    cipher??=createWindowsCipher({maxBytes:MAX_REGISTER_EVENT_BYTES});checkpointCipher??=explicitCipher||createWindowsCipher({maxBytes:MAX_REGISTER_CHECKPOINT_BYTES});
    if(!cipher.id||typeof cipher.encrypt!=='function'||typeof cipher.decrypt!=='function'||checkpointCipher.id!==cipher.id||typeof checkpointCipher.encrypt!=='function'||typeof checkpointCipher.decrypt!=='function')throw new Error('Register storage requires an explicit secure cipher.');
    await noLinks(directory);await mkdir(eventsDirectory,{recursive:true,mode:0o700});await noLinks(eventsDirectory);if(restrictPermissions)await restrictWindowsDirectory(directory);
    let checkpoint;try{checkpoint=await readRegisterCheckpoint({directory,cipher:checkpointCipher});}catch{fail();}
    const entries=await readdir(eventsDirectory,{withFileTypes:true}),events=[],prefix=new Map(checkpoint?.entries.map(entry=>[entry.id,entry])||[]),foundPrefix=new Set();
    if(entries.length>MAX_REGISTER_HISTORY_EVENTS)fail();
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
        const id=entry.name.slice(0,-'.protected.json'.length),protectedSha256=registerProtectedDigest(bytes),bound=prefix.get(id);
        if(bound){if(bound.protectedSha256!==protectedSha256)fail();foundPrefix.add(id);continue;}
        if(pending.length>=128||pendingBytes+envelope.ciphertext.length>Math.ceil(MAX_REGISTER_EVENT_BYTES*4/3))await flush();pending.push({name:entry.name,ciphertext:envelope.ciphertext,protectedSha256});pendingBytes+=envelope.ciphertext.length;
      }catch{fail();}
    }
    try{await flush();}catch{fail();}
    if(checkpoint){
      if(foundPrefix.size!==prefix.size)fail();const replay=replayRegisterCheckpointTail(checkpoint,events);state=replay.state;sequence=replay.sequence;lastHash=replay.hash;checkpointSequence=checkpoint.sequence;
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
      await writeRegisterCheckpoint({directory,cipher:checkpointCipher,state,sequence,hash:lastHash,entries:proofs,createdAt:now()});checkpointSequence=sequence;checkpointStatus={status:'verified',sequence:checkpointSequence};
    }catch{checkpointStatus={status:'unavailable',sequence:checkpointSequence,notice:'The payment journal is saved. Its startup cache could not be refreshed; keep backups current.'};}
  }
  await checkpointIfDue();
  const storage={directory,memory,read:()=>copy(state),snapshot:()=>copy(state),isBusy:false,historyStatus:()=>copy(checkpointStatus),
    update(mutator,{assertWritable}={}){
      const operation=queue.then(async()=>{
        storage.isBusy=true;
        try{
          assertWritable?.();const next=copy(state),result=await mutator(next);assertWritable?.();validateRegisterState(next);const patch=difference(state,next);if(!Object.keys(patch).length)return copy(result);
          if(sequence>=MAX_REGISTER_HISTORY_EVENTS)throw new RegisterError('REGISTER_HISTORY_FULL','The register reached its protected history limit. Keep the saved receipts and ask the setup person to review recovery storage before taking another payment.',409);
          const content={version:1,id:randomUUID(),sequence:sequence+1,previousHash:lastHash,createdAt:now(),patch},event={...content,hash:registerHistoryDigest(content)},serialized=JSON.stringify(event);
          if(Buffer.byteLength(serialized)>MAX_REGISTER_EVENT_BYTES)throw new RegisterError('REGISTER_ACTION_TOO_LARGE','This register action is too large. Split the sale into fewer items; nothing was marked paid.',413);
          if(!memory){
            await noLinks(directory);await noLinks(eventsDirectory);const filename=path.join(eventsDirectory,`${event.id}.protected.json`);
            try{const ciphertext=await cipher.encrypt(serialized),protectedValue=JSON.stringify({format:REGISTER_FORMAT,cipher:cipher.id,ciphertext});assertWritable?.();await atomicProtectedWrite(filename,protectedValue,assertWritable);proofs.push({id:event.id,sequence:event.sequence,eventHash:event.hash,protectedSha256:registerProtectedDigest(protectedValue)});}catch(error){if(error?.name==='RegisterError'||error?.name==='StaffError'||error?.name==='SecurityError'||error?.name==='StationError')throw error;fail();}
          }else journal.push(copy(event));
          state=next;sequence=event.sequence;lastHash=event.hash;
          // A cache failure must never report a durably committed sale as unpaid.
          await checkpointIfDue();return copy(result);
        }finally{storage.isBusy=false;}
      });queue=operation.catch(()=>{});return operation;
    },
    async idle(){await queue;},busy:()=>storage.isBusy,
    ...(memory?{journal:()=>copy(journal)}:{}),
  };
  return Object.assign(createRegister(storage,{now,...serviceOptions}),{storageMetrics:()=>({journalActions:sequence,journalActionLimit:MAX_REGISTER_HISTORY_EVENTS,derivedStateBytes:Buffer.byteLength(JSON.stringify(state)),derivedStateLimit:MAX_REGISTER_DERIVED_STATE_BYTES})});
}
