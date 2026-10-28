import {randomUUID,createHash} from 'node:crypto';
import {mkdir,readdir,readFile,open,rename,unlink,lstat} from 'node:fs/promises';
import path from 'node:path';
import {createWindowsCipher,restrictWindowsDirectory,decryptProtectedValues} from './store.mjs';
import {initialRegisterState,validateRegisterState,createRegister,RegisterError,MAX_REGISTER_EVENT_BYTES} from './register.mjs';

export const REGISTER_FORMAT='shipsimple-register-event-v1';
const MAPS=['carts','sales','refunds','fulfillments','settlements','stockAdjustments'];
const IMMUTABLE=['sales','refunds','settlements','stockAdjustments'];
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v),copy=v=>structuredClone(v);
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const fail=()=>{throw new RegisterError('REGISTER_STORAGE_UNAVAILABLE','The protected register journal could not be read or saved. Keep the original data and check the saved receipts before repeating a payment.',500);};
function difference(previous,next){
  const patch={};
  for(const name of ['settings','catalog'])if(!same(previous[name],next[name]))patch[name]=copy(next[name]);
  for(const name of MAPS){
    if(Object.keys(previous[name]).some(id=>!Object.hasOwn(next[name],id)))fail();
    const changes={};for(const [id,value]of Object.entries(next[name]))if(!same(previous[name][id],value)){if(IMMUTABLE.includes(name)&&previous[name][id])fail();changes[id]=copy(value);}
    if(Object.keys(changes).length)patch[name]=changes;
  }
  return patch;
}
export function applyRegisterEvent(previous,event,{expectedSequence,previousHash}={}){
  if(!object(event)||event.version!==1||!UUID.test(event.id||'')||!Number.isSafeInteger(event.sequence)||event.sequence<1||expectedSequence!==undefined&&event.sequence!==expectedSequence||!Number.isSafeInteger(event.createdAt)||event.createdAt<0||typeof event.previousHash!=='string'||previousHash!==undefined&&event.previousHash!==previousHash||!object(event.patch)||!Object.keys(event.patch).length||Object.keys(event.patch).some(key=>!['settings','catalog',...MAPS].includes(key)))fail();
  const {hash,...content}=event;if(typeof hash!=='string'||hash!==digest(content))fail();
  const next=copy(previous);
  for(const [name,value]of Object.entries(event.patch)){
    if(!object(value))fail();
    if(['settings','catalog'].includes(name))next[name]=copy(value);
    else for(const [id,record]of Object.entries(value)){if(!UUID.test(id)||!object(record)||record.id!==id||IMMUTABLE.includes(name)&&Object.hasOwn(previous[name],id))fail();next[name][id]=copy(record);}
  }
  return validateRegisterState(next);
}
export function replayRegisterEvents(events){
  if(!Array.isArray(events)||events.length>100000)fail();
  let state=initialRegisterState(),hash='';const ids=new Set();
  const sorted=[...events].sort((a,b)=>a.sequence-b.sequence);
  for(const [i,event]of sorted.entries()){if(ids.has(event.id))fail();ids.add(event.id);state=applyRegisterEvent(state,event,{expectedSequence:i+1,previousHash:hash});hash=event.hash;}
  return {state,hash,sequence:sorted.length};
}
async function noLinks(target){try{const info=await lstat(target);if(info.isSymbolicLink())fail();}catch(error){if(error.code!=='ENOENT')throw error;}}

/** Each action is one append-only DPAPI journal record. A committed receipt is
 * never rewritten or removed; replay after interruption recovers its payment. */
export async function createRegisterStore({directory,cipher,restrictPermissions=true,memory=false,now=Date.now,...serviceOptions}={}){
  if(!directory&&!memory)throw new Error('Register storage requires a protected directory or explicit memory mode.');
  let state=initialRegisterState(),sequence=0,lastHash='',eventsDirectory;
  if(!memory){
    directory=path.resolve(directory);eventsDirectory=path.join(directory,'events');
    cipher??=createWindowsCipher({maxBytes:MAX_REGISTER_EVENT_BYTES});
    if(!cipher.id||typeof cipher.encrypt!=='function'||typeof cipher.decrypt!=='function')throw new Error('Register storage requires an explicit secure cipher.');
    await noLinks(directory);await mkdir(eventsDirectory,{recursive:true,mode:0o700});await noLinks(eventsDirectory);if(restrictPermissions)await restrictWindowsDirectory(directory);
    const entries=await readdir(eventsDirectory,{withFileTypes:true}),events=[];
    let pending=[],pendingBytes=0;
    async function flush(){
      if(!pending.length)return;
      const clear=await decryptProtectedValues(cipher,pending.map(item=>item.ciphertext),{maxBytes:MAX_REGISTER_EVENT_BYTES});
      for(let i=0;i<pending.length;i++){const event=JSON.parse(clear[i]);if(pending[i].name!==`${event.id}.protected.json`)fail();events.push(event);}
      pending=[];pendingBytes=0;
    }
    if(entries.length>100000)fail();
    for(const entry of entries){
      if(entry.name.startsWith('.register-')&&entry.name.endsWith('.tmp'))continue;
      if(!entry.isFile()||entry.isSymbolicLink()||!new RegExp(`^${UUID.source.slice(1,-1)}\\.protected\\.json$`,'i').test(entry.name))fail();
      const filename=path.join(eventsDirectory,entry.name);await noLinks(filename);
      try{const bytes=await readFile(filename);if(bytes.length>MAX_REGISTER_EVENT_BYTES*2)fail();const envelope=JSON.parse(bytes.toString('utf8'));if(envelope.format!==REGISTER_FORMAT||envelope.cipher!==cipher.id||typeof envelope.ciphertext!=='string')fail();if(pending.length>=128||pendingBytes+envelope.ciphertext.length>Math.ceil(MAX_REGISTER_EVENT_BYTES*4/3))await flush();pending.push({name:entry.name,ciphertext:envelope.ciphertext});pendingBytes+=envelope.ciphertext.length;}catch{fail();}
    }
    try{await flush();}catch{fail();}
    const replay=replayRegisterEvents(events);state=replay.state;sequence=replay.sequence;lastHash=replay.hash;
  }
  let queue=Promise.resolve();
  const journal=[];
  const storage={directory,memory,read:()=>copy(state),snapshot:()=>copy(state),isBusy:false,
    update(mutator){
      const operation=queue.then(async()=>{
        storage.isBusy=true;
        try{
          const next=copy(state),result=await mutator(next);validateRegisterState(next);const patch=difference(state,next);
          if(!Object.keys(patch).length)return copy(result);
          const content={version:1,id:randomUUID(),sequence:sequence+1,previousHash:lastHash,createdAt:now(),patch},event={...content,hash:digest(content)},serialized=JSON.stringify(event);
          if(Buffer.byteLength(serialized)>MAX_REGISTER_EVENT_BYTES)throw new RegisterError('REGISTER_ACTION_TOO_LARGE','This register action is too large. Split the sale into fewer items; nothing was marked paid.',413);
          if(!memory){
            await noLinks(directory);await noLinks(eventsDirectory);
            const filename=path.join(eventsDirectory,`${event.id}.protected.json`),temporary=path.join(eventsDirectory,`.register-${randomUUID()}.tmp`);let file;
            try{const ciphertext=await cipher.encrypt(serialized);file=await open(temporary,'wx',0o600);await file.writeFile(JSON.stringify({format:REGISTER_FORMAT,cipher:cipher.id,ciphertext}),'utf8');await file.sync();await file.close();file=null;await rename(temporary,filename);}catch{fail();}finally{await file?.close().catch(()=>{});await unlink(temporary).catch(()=>{});}
          }else journal.push(copy(event));
          state=next;sequence=event.sequence;lastHash=event.hash;return copy(result);
        }finally{storage.isBusy=false;}
      });queue=operation.catch(()=>{});return operation;
    },
    async idle(){await queue;},busy:()=>storage.isBusy,
    ...(memory?{journal:()=>copy(journal)}:{}),
  };
  return createRegister(storage,{now,...serviceOptions});
}
