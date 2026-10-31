import {renameContinuityRecord as rename} from './continuity-context.mjs';
import {createHash,randomUUID} from 'node:crypto';
import {mkdir,readFile,readdir,lstat,open,unlink} from 'node:fs/promises';
import path from 'node:path';
import * as core from './register.mjs';

export const REGISTER_FORMAT='shipsimple-register-event-v1';
export const REGISTER_CHECKPOINT_FORMAT='shipsimple-register-checkpoint-v1';
export const REGISTER_CHECKPOINT_V2_FORMAT='shipsimple-register-checkpoint-v2';
export const REGISTER_CHECKPOINT_PART_FORMAT='shipsimple-register-checkpoint-part-v2';
export const MAX_REGISTER_CHECKPOINT_BYTES=16*1024*1024;
export const MAX_REGISTER_DERIVED_STATE_BYTES=64*1024*1024;
export const MAX_REGISTER_PORTABLE_SEAL_BYTES=32*1024*1024;
const PART_BYTES=8*1024*1024;
export const REGISTER_CHECKPOINT_INTERVAL=128;
export const MAX_REGISTER_HISTORY_EVENTS=100000;
export const REGISTER_HISTORY_MAPS=core.REGISTER_MAPS;
export const REGISTER_HISTORY_IMMUTABLE=core.REGISTER_IMMUTABLE_MAPS;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const SHA=/^[a-f0-9]{64}$/;
const EVENT_PATH=/^register\/events\/([a-f0-9-]{36})\.protected\.json$/i;
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const copy=value=>structuredClone(value);
export const registerHistoryDigest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const registerProtectedDigest=bytes=>createHash('sha256').update(bytes).digest('hex');
const fail=()=>{throw new core.RegisterError('REGISTER_STORAGE_UNAVAILABLE','The protected register journal could not be read or saved. Keep the original data and check the saved receipts before repeating a payment.',500);};

function validateEvent(event,{expectedSequence,previousHash}={}){
  if(!object(event)||event.version!==1||!UUID.test(event.id||'')||!Number.isSafeInteger(event.sequence)||event.sequence<1||event.sequence>MAX_REGISTER_HISTORY_EVENTS||expectedSequence!==undefined&&event.sequence!==expectedSequence||!Number.isSafeInteger(event.createdAt)||event.createdAt<0||typeof event.previousHash!=='string'||previousHash!==undefined&&event.previousHash!==previousHash||!object(event.patch)||!Object.keys(event.patch).length||Object.keys(event.patch).some(key=>!['settings','catalog',...REGISTER_HISTORY_MAPS].includes(key)))fail();
  if(Buffer.byteLength(JSON.stringify(event))>core.MAX_REGISTER_EVENT_BYTES)fail();
  const {hash,...content}=event;if(!SHA.test(hash||'')||hash!==registerHistoryDigest(content))fail();
  return event;
}

function advanceEvent(previous,event,options={},shareUnchanged=false){
  validateEvent(event,options);const next=shareUnchanged?{...previous}:copy(previous);
  for(const [name,value] of Object.entries(event.patch)){
    if(!object(value))fail();
    if(['settings','catalog'].includes(name))next[name]=copy(value);
    else{
      if(shareUnchanged)next[name]={...(previous[name]||{})};
      for(const [id,record] of Object.entries(value)){
        if(!UUID.test(id)||!object(record)||record.id!==id||REGISTER_HISTORY_IMMUTABLE.includes(name)&&Object.hasOwn(previous[name]||{},id))fail();
        next[name]??={};next[name][id]=copy(record);
      }
    }
  }
  return core.validateRegisterState(next);
}

// Public callers receive a wholly independent state, as before. Replay below
// owns its working state and can share untouched records between validations.
export function applyRegisterEvent(previous,event,options={}){return advanceEvent(previous,event,options);}

export function replayRegisterEvents(events){
  if(!Array.isArray(events)||events.length>MAX_REGISTER_HISTORY_EVENTS)fail();
  let state=core.initialRegisterState(),hash='';const ids=new Set(),sorted=[...events].sort((a,b)=>a.sequence-b.sequence);
  for(const [i,event] of sorted.entries()){if(ids.has(event.id))fail();ids.add(event.id);state=advanceEvent(state,event,{expectedSequence:i+1,previousHash:hash},true);hash=event.hash;}
  return {state,hash,sequence:sorted.length};
}

export function validateRegisterCheckpoint(checkpoint){
  if(!object(checkpoint)||![1,2].includes(checkpoint.version)||Object.keys(checkpoint).some(key=>!['version','sequence','headHash','createdAt','stateHash','state','entries',...(checkpoint.version===2?['stateBytes','portable']:[])].includes(key))||!Number.isSafeInteger(checkpoint.sequence)||checkpoint.sequence<1||checkpoint.sequence>MAX_REGISTER_HISTORY_EVENTS||!Number.isSafeInteger(checkpoint.createdAt)||checkpoint.createdAt<0||!SHA.test(checkpoint.headHash||'')||!SHA.test(checkpoint.stateHash||'')||!Array.isArray(checkpoint.entries)||checkpoint.entries.length!==checkpoint.sequence)fail();
  if(checkpoint.version===1&&Buffer.byteLength(JSON.stringify(checkpoint))>MAX_REGISTER_CHECKPOINT_BYTES||checkpoint.version===2&&(!Number.isSafeInteger(checkpoint.stateBytes)||checkpoint.stateBytes<1||checkpoint.stateBytes>MAX_REGISTER_DERIVED_STATE_BYTES)||checkpoint.portable!==undefined&&checkpoint.portable!==true)fail();
  if(checkpoint.portable===true){if(checkpoint.version!==2||Object.hasOwn(checkpoint,'state')||Buffer.byteLength(JSON.stringify(checkpoint))>MAX_REGISTER_PORTABLE_SEAL_BYTES)fail();}
  else{if(!object(checkpoint.state))fail();const serialized=JSON.stringify(checkpoint.state);if(checkpoint.version===2&&(Buffer.byteLength(serialized)!==checkpoint.stateBytes||Buffer.byteLength(serialized)>MAX_REGISTER_DERIVED_STATE_BYTES)||registerHistoryDigest(checkpoint.state)!==checkpoint.stateHash)fail();core.validateRegisterState(copy(checkpoint.state));}
  if(Buffer.byteLength(JSON.stringify(checkpoint.entries))>MAX_REGISTER_PORTABLE_SEAL_BYTES-1024)fail();
  const ids=new Set();for(const [i,entry] of checkpoint.entries.entries()){
    if(!object(entry)||Object.keys(entry).some(key=>!['id','sequence','eventHash','protectedSha256'].includes(key))||!UUID.test(entry.id||'')||ids.has(entry.id)||entry.sequence!==i+1||!SHA.test(entry.eventHash||'')||!SHA.test(entry.protectedSha256||''))fail();ids.add(entry.id);
  }
  if(checkpoint.entries.at(-1).eventHash!==checkpoint.headHash)fail();return checkpoint;
}

/** A cache is only produced from a fully validated committed journal. Original
 * events are retained, and each prefix file remains bound by its byte digest. */
export function buildRegisterCheckpoint({state,sequence,hash,entries,createdAt=Date.now(),version=1}){
  const checkpoint={version,sequence,headHash:hash,createdAt,stateHash:registerHistoryDigest(state),...(version===2?{stateBytes:Buffer.byteLength(JSON.stringify(state))}:{}),state:copy(state),entries:copy(entries)};
  return validateRegisterCheckpoint(checkpoint);
}

export function replayRegisterCheckpointTail(checkpoint,events){
  validateRegisterCheckpoint(checkpoint);if(checkpoint.portable||!Array.isArray(events)||checkpoint.sequence+events.length>MAX_REGISTER_HISTORY_EVENTS)fail();
  let state=core.validateRegisterState(copy(checkpoint.state)),hash=checkpoint.headHash,sequence=checkpoint.sequence;const seen=new Set(checkpoint.entries.map(entry=>entry.id));
  for(const event of [...events].sort((a,b)=>a.sequence-b.sequence)){if(seen.has(event.id))fail();seen.add(event.id);state=advanceEvent(state,event,{expectedSequence:sequence+1,previousHash:hash},true);hash=event.hash;sequence=event.sequence;}
  return {state,hash,sequence};
}

/** Validate decrypted portable records against their authenticated checkpoint.
 * Each original event stays in the backup. No checkpoint permits history edits.
 * The optional protectedSha256 check also supports same-user disk snapshots. */
export function validateRegisterHistoryRecords({events,checkpoint}={}){
  if(!Array.isArray(events)||events.length>MAX_REGISTER_HISTORY_EVENTS)fail();
  const records=events.map(record=>{
    const match=typeof record?.path==='string'&&record.path.match(EVENT_PATH);
    if(!match||!UUID.test(match[1])||!object(record.data)||record.data.id!==match[1]||record.protectedSha256!==undefined&&!SHA.test(record.protectedSha256))fail();
    return record;
  }).sort((a,b)=>a.data.sequence-b.data.sequence);
  if(!checkpoint)return replayRegisterEvents(records.map(record=>record.data));
  validateRegisterCheckpoint(checkpoint);
  if(records.length<checkpoint.sequence)fail();
  let hash='',state=checkpoint.portable?null:core.validateRegisterState(copy(checkpoint.state)),projection=core.initialRegisterState();const ids=new Set();
  for(const [i,record] of records.entries()){
    const event=validateEvent(record.data,{expectedSequence:i+1,previousHash:hash});if(ids.has(event.id))fail();ids.add(event.id);
    if(i<checkpoint.sequence){
      const entry=checkpoint.entries[i];if(entry.id!==event.id||entry.eventHash!==event.hash||record.protectedSha256!==undefined&&record.protectedSha256!==entry.protectedSha256)fail();
      // A portable backup exposes the decrypted originals. Bind their complete
      // last-write projection to the cached state as well as their event hashes.
      for(const [name,value] of Object.entries(event.patch)){
        if(!object(value))fail();
        if(['settings','catalog'].includes(name))projection[name]=value;
        else for(const [id,record] of Object.entries(value)){if(!UUID.test(id)||!object(record)||record.id!==id||REGISTER_HISTORY_IMMUTABLE.includes(name)&&Object.hasOwn(projection[name]||{},id))fail();projection[name]??={};projection[name][id]=record;}
      }
      if(i+1===checkpoint.sequence){if(registerHistoryDigest(projection)!==checkpoint.stateHash||checkpoint.version===2&&Buffer.byteLength(JSON.stringify(projection))!==checkpoint.stateBytes)fail();if(checkpoint.portable)state=core.validateRegisterState(copy(projection));projection=null;}
    }
    else state=advanceEvent(state,event,{expectedSequence:i+1,previousHash:hash},true);
    hash=event.hash;
  }
  if(checkpoint.entries.at(-1).eventHash!==checkpoint.headHash)fail();
  return {state,hash,sequence:records.length};
}

/** Recovery changes Windows ciphertext. Rebind only its protected byte hashes
 * after the original portable history was validated and new events were saved. */
export function rebindRegisterCheckpoint(checkpoint,protectedHashesById){
  validateRegisterCheckpoint(checkpoint);const next=copy(checkpoint);
  for(const entry of next.entries){const digest=protectedHashesById instanceof Map?protectedHashesById.get(entry.id):object(protectedHashesById)?protectedHashesById[entry.id]:undefined;if(!SHA.test(digest||''))fail();entry.protectedSha256=digest;}
  return validateRegisterCheckpoint(next);
}

export function createRegisterPortableSeal(checkpoint){
  validateRegisterCheckpoint(checkpoint);if(checkpoint.portable)return copy(checkpoint);
  const state=core.validateRegisterState(copy(checkpoint.state));return validateRegisterCheckpoint({version:2,portable:true,sequence:checkpoint.sequence,headHash:checkpoint.headHash,createdAt:checkpoint.createdAt,stateHash:registerHistoryDigest(state),stateBytes:Buffer.byteLength(JSON.stringify(state)),entries:copy(checkpoint.entries)});
}

export function materializeRegisterCheckpoint({events,checkpoint}){
  validateRegisterCheckpoint(checkpoint);if(!checkpoint.portable)return copy(checkpoint);
  const prefix=events.filter(record=>record.data?.sequence<=checkpoint.sequence),replayed=validateRegisterHistoryRecords({events:prefix,checkpoint});
  return buildRegisterCheckpoint({state:replayed.state,sequence:checkpoint.sequence,hash:checkpoint.headHash,entries:checkpoint.entries,createdAt:checkpoint.createdAt,version:2});
}

async function normalPath(filename){try{const info=await lstat(filename);if(info.isSymbolicLink())fail();return info;}catch(error){if(error.code!=='ENOENT')throw error;return null;}}
async function protectedWrite(filename,value){
  const temporary=path.join(path.dirname(filename),`.register-${randomUUID()}.tmp`);let file;
  try{await normalPath(filename);file=await open(temporary,'wx',0o600);await file.writeFile(value,'utf8');await file.sync();await file.close();file=null;await rename(temporary,filename);}
  finally{await file?.close().catch(()=>{});await unlink(temporary).catch(()=>{});}
}
function validateDescriptor(value){
  if(!object(value)||Object.keys(value).some(key=>!['version','sequence','headHash','createdAt','stateHash','stateBytes','manifestHash','manifestBytes','parts'].includes(key))||value.version!==2||!Number.isSafeInteger(value.sequence)||value.sequence<1||value.sequence>MAX_REGISTER_HISTORY_EVENTS||!SHA.test(value.headHash||'')||!Number.isSafeInteger(value.createdAt)||value.createdAt<0||!SHA.test(value.stateHash||'')||!SHA.test(value.manifestHash||'')||!Number.isSafeInteger(value.stateBytes)||value.stateBytes<1||value.stateBytes>MAX_REGISTER_DERIVED_STATE_BYTES||!Number.isSafeInteger(value.manifestBytes)||value.manifestBytes<1||value.manifestBytes>MAX_REGISTER_PORTABLE_SEAL_BYTES-1024||!Array.isArray(value.parts)||value.parts.length<2||value.parts.length>16)fail();
  const ids=new Set();for(const kind of ['state','manifest']){const parts=value.parts.filter(part=>part.kind===kind).sort((a,b)=>a.index-b.index),total=kind==='state'?value.stateBytes:value.manifestBytes;if(parts.length!==Math.ceil(total/PART_BYTES)||parts.reduce((sum,part)=>sum+part.bytes,0)!==total)fail();for(const [i,part] of parts.entries()){if(!object(part)||Object.keys(part).some(key=>!['id','kind','index','bytes','sha256','protectedSha256'].includes(key))||!UUID.test(part.id||'')||ids.has(part.id)||part.index!==i||!Number.isSafeInteger(part.bytes)||part.bytes<1||part.bytes>PART_BYTES||!SHA.test(part.sha256||'')||!SHA.test(part.protectedSha256||''))fail();ids.add(part.id);}}
  if(ids.size!==value.parts.length)fail();return value;
}

/** Load v1 caches or v2 bounded parts. Even portable-only reads verify every
 * referenced part's protected bytes; portable backups omit all derived parts. */
export async function readRegisterCheckpoint({directory,cipher,portable=false}){
  directory=path.resolve(directory);const filename=path.join(directory,'checkpoint.protected.json');let bytes;
  try{await normalPath(directory);await normalPath(filename);bytes=await readFile(filename);}catch(error){if(error.code==='ENOENT')return null;throw error;}
  try{
    if(bytes.length>MAX_REGISTER_CHECKPOINT_BYTES*2)fail();const envelope=JSON.parse(bytes.toString('utf8'));if(![REGISTER_CHECKPOINT_FORMAT,REGISTER_CHECKPOINT_V2_FORMAT].includes(envelope.format)||envelope.cipher!==cipher.id||typeof envelope.ciphertext!=='string')fail();const clear=await cipher.decrypt(envelope.ciphertext);if(typeof clear!=='string'||Buffer.byteLength(clear)>MAX_REGISTER_CHECKPOINT_BYTES)fail();const data=JSON.parse(clear);
    if(envelope.format===REGISTER_CHECKPOINT_FORMAT){if(data.version!==1)fail();validateRegisterCheckpoint(data);return portable?createRegisterPortableSeal(data):data;}
    const descriptor=validateDescriptor(data),partDirectory=path.join(directory,'checkpoint-parts');if(!(await normalPath(partDirectory))?.isDirectory())fail();const chunks={state:[],manifest:[]};
    try{
      for(const part of [...descriptor.parts].sort((a,b)=>a.kind.localeCompare(b.kind)||a.index-b.index)){
        const partFilename=path.join(partDirectory,part.id+'.protected.json');await normalPath(partFilename);const protectedBytes=await readFile(partFilename);if(protectedBytes.length>MAX_REGISTER_CHECKPOINT_BYTES*2||registerProtectedDigest(protectedBytes)!==part.protectedSha256)fail();
        if(portable&&part.kind==='state')continue;
        const wrapped=JSON.parse(protectedBytes.toString());if(wrapped.format!==REGISTER_CHECKPOINT_PART_FORMAT||wrapped.cipher!==cipher.id||typeof wrapped.ciphertext!=='string')fail();const decrypted=await cipher.decrypt(wrapped.ciphertext);if(typeof decrypted!=='string'||Buffer.byteLength(decrypted)>MAX_REGISTER_CHECKPOINT_BYTES)fail();const body=JSON.parse(decrypted);
        if(!object(body)||Object.keys(body).some(key=>!['version','id','kind','index','bytes','sha256','data'].includes(key))||body.version!==2||body.id!==part.id||body.kind!==part.kind||body.index!==part.index||body.bytes!==part.bytes||body.sha256!==part.sha256||typeof body.data!=='string'||body.data.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(body.data))fail();const decoded=Buffer.from(body.data,'base64');if(decoded.length!==part.bytes||registerProtectedDigest(decoded)!==part.sha256)fail();chunks[part.kind].push(decoded);
      }
      const manifest=Buffer.concat(chunks.manifest);if(manifest.length!==descriptor.manifestBytes||registerProtectedDigest(manifest)!==descriptor.manifestHash)fail();const entries=JSON.parse(manifest.toString('utf8')),base={version:2,sequence:descriptor.sequence,headHash:descriptor.headHash,createdAt:descriptor.createdAt,stateHash:descriptor.stateHash,stateBytes:descriptor.stateBytes,entries};
      if(portable)return validateRegisterCheckpoint({...base,portable:true});
      const stateBytes=Buffer.concat(chunks.state);if(stateBytes.length!==descriptor.stateBytes||registerProtectedDigest(stateBytes)!==descriptor.stateHash)fail();return validateRegisterCheckpoint({...base,state:JSON.parse(stateBytes.toString('utf8'))});
    }finally{for(const list of Object.values(chunks))for(const value of list)value.fill(0);}
  }catch{fail();}
}

/** Save derived state in bounded parts and atomically publish its descriptor
 * last. Original financial events are never modified or removed. */
export async function writeRegisterCheckpoint({directory,cipher,state,sequence,hash,entries,createdAt=Date.now()}){
  const checkpoint=buildRegisterCheckpoint({state,sequence,hash,entries,createdAt,version:2}),stateBuffer=Buffer.from(JSON.stringify(checkpoint.state)),manifestBuffer=Buffer.from(JSON.stringify(checkpoint.entries));
  directory=path.resolve(directory);await normalPath(directory);const partDirectory=path.join(directory,'checkpoint-parts');await normalPath(partDirectory);await mkdir(partDirectory,{recursive:true,mode:0o700});const created=[];let committed=false;
  try{
    const parts=[];for(const [kind,source] of [['state',stateBuffer],['manifest',manifestBuffer]])for(let start=0,index=0;start<source.length;start+=PART_BYTES,index++){
      const chunk=source.subarray(start,Math.min(source.length,start+PART_BYTES)),id=randomUUID(),sha256=registerProtectedDigest(chunk),body={version:2,id,kind,index,bytes:chunk.length,sha256,data:chunk.toString('base64')},serialized=JSON.stringify(body);if(Buffer.byteLength(serialized)>MAX_REGISTER_CHECKPOINT_BYTES)fail();
      const ciphertext=await cipher.encrypt(serialized),value=JSON.stringify({format:REGISTER_CHECKPOINT_PART_FORMAT,cipher:cipher.id,ciphertext}),filename=path.join(partDirectory,id+'.protected.json');await protectedWrite(filename,value);created.push(filename);parts.push({id,kind,index,bytes:chunk.length,sha256,protectedSha256:registerProtectedDigest(value)});
    }
    const descriptor=validateDescriptor({version:2,sequence,headHash:hash,createdAt,stateHash:checkpoint.stateHash,stateBytes:stateBuffer.length,manifestHash:registerProtectedDigest(manifestBuffer),manifestBytes:manifestBuffer.length,parts}),ciphertext=await cipher.encrypt(JSON.stringify(descriptor));await protectedWrite(path.join(directory,'checkpoint.protected.json'),JSON.stringify({format:REGISTER_CHECKPOINT_V2_FORMAT,cipher:cipher.id,ciphertext}));committed=true;
    const active=new Set(parts.map(part=>part.id+'.protected.json'));for(const item of await readdir(partDirectory,{withFileTypes:true})){if(!item.isFile()||item.isSymbolicLink()||active.has(item.name)||!new RegExp(`^${UUID.source.slice(1,-1)}\\.protected\\.json$`,'i').test(item.name))continue;const target=path.resolve(partDirectory,item.name);if(path.dirname(target)!==partDirectory)fail();await unlink(target).catch(()=>{});}
    return {sequence,parts:parts.length,stateBytes:stateBuffer.length};
  }finally{stateBuffer.fill(0);manifestBuffer.fill(0);if(!committed)for(const filename of created)await unlink(filename).catch(()=>{});}
}
