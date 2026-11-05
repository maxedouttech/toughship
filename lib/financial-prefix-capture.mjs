// Unused read-only experiment. Only register-store can brand its result for use.
import {createHash} from 'node:crypto';
import {lstat,readdir,readFile,realpath} from './storage-fs.mjs';
import path from 'node:path';
import {REGISTER_MAPS,RegisterError,MAX_REGISTER_EVENT_BYTES,initialRegisterState} from './register.mjs';
import {REGISTER_FORMAT,MAX_REGISTER_CHECKPOINT_BYTES,MAX_REGISTER_DERIVED_STATE_BYTES,REGISTER_CHECKPOINT_FORMAT,REGISTER_CHECKPOINT_V2_FORMAT,REGISTER_CHECKPOINT_V3_FORMAT,readRegisterCheckpoint,registerProtectedDigest} from './register-history.mjs';
import {REGISTER_ARCHIVE_FORMAT,REGISTER_ARCHIVE_LIMITS,decodeRegisterArchiveBlock,validateRegisterEvent} from './register-archive.mjs';
import {FINANCIAL_INDEX_PREVIEW_LIMITS} from './financial-index-preview.mjs';

const copy=v=>structuredClone(v),own=(v,k)=>Object.hasOwn(v,k),UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const fail=(code='REGISTER_PREFIX_INVALID',message='The protected original prefix changed or could not be verified. Keep its original records.',status=409)=>{throw new RegisterError(code,message,status);};
const encoded=value=>JSON.stringify(value),size=value=>Buffer.byteLength(encoded(value)),hash=value=>createHash('sha256').update(typeof value==='string'?value:encoded(value)).digest('hex');
const unchanged=(a,b)=>encoded(a)===encoded(b);
const preparedTemp=name=>/^\.register-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.tmp$/i.test(name);
function measureState(state){
  // Exact complete JSON framing, including empty/absent maps, names and commas.
  // A single original/working value is bounded; the financial projection is never cloned/stringified.
  let bytes=0;const digest=createHash('sha256'),feed=text=>{bytes+=Buffer.byteLength(text);if(bytes>MAX_REGISTER_DERIVED_STATE_BYTES)fail('REGISTER_PREFIX_LOGICAL_BUDGET','This original logical state exceeds its unchanged supported budget.',413);digest.update(text);};
  feed('{');let first=true;
  for(const key of Object.keys(state)){
    if(!['version','settings','catalog',...REGISTER_MAPS].includes(key))fail('REGISTER_PREFIX_LOGICAL_INCOMPLETE','This state needs a supported complete logical framing rule. Nothing was activated.',503);
    if(!first)feed(',');first=false;feed(encoded(key)+':');
    if(!REGISTER_MAPS.includes(key)){const text=encoded(state[key]);if(typeof text!=='string'||Buffer.byteLength(text)>MAX_REGISTER_EVENT_BYTES)fail('REGISTER_PREFIX_LOGICAL_INCOMPLETE','The original working value cannot be measured within its supported bound.',413);feed(text);continue;}
    feed('{');let firstRow=true;
    for(const id in state[key])if(own(state[key],id)){const text=encoded(state[key][id]);if(!UUID.test(id)||state[key][id]?.id!==id||typeof text!=='string'||Buffer.byteLength(text)>MAX_REGISTER_EVENT_BYTES)fail();if(!firstRow)feed(',');firstRow=false;feed(encoded(id)+':');feed(text);}
    feed('}');
  }
  feed('}');return {bytes,sha256:digest.digest('hex'),rootKeys:Object.keys(state)};
}

/** Internal preparation is not an authoritative handle. The store privately brands it.
 * state is its already-validated immutable-by-replacement reference, never public input. */
export async function prepareValidatedRegisterPrefix({directory,eventsDirectory,cipher,checkpointCipher,state,head,proofs,archives,checkCurrent}){
  checkCurrent();const root=await realpath(directory);checkCurrent();
  // The legacy checkpoint reader has several internal awaits. A guard only
  // around the whole helper would allow later private part decrypts after lock.
  const guardedCheckpointCipher={id:checkpointCipher.id,async decrypt(ciphertext){checkCurrent();const clear=await checkpointCipher.decrypt(ciphertext);checkCurrent();return clear;}};
  const logical=measureState(state),files=new Map(),originals=[],byId=new Map(),blocks=[],retained=new Set();
  let portableBytes=2,portableCount=0,previous='',expected=1,metadataBytes=0;
  const defaults=initialRegisterState(),workingHashes=Object.fromEntries(['version','settings','catalog'].map(key=>[key,hash(defaults[key])]));
  const reserve=value=>{metadataBytes+=size(value)+1;if(metadataBytes>FINANCIAL_INDEX_PREVIEW_LIMITS.metadataBytes)fail('REGISTER_PREFIX_METADATA_BUDGET','The original prefix metadata reached its supported experiment budget.',413);};
  const portable=value=>{portableBytes+=size(value)+(portableCount++?1:0);if(portableBytes>FINANCIAL_INDEX_PREVIEW_LIMITS.portableBytes)fail('REGISTER_PREFIX_PORTABLE_BUDGET','These original recovery documents exceed the unchanged experiment budget.',413);};
  async function checkedFile(relative,limit,{optional=false,expectedHash}={}){
    checkCurrent();const filename=path.resolve(root,relative);if(!filename.startsWith(root+path.sep))fail();
    try{for(const component of [root,...relative.split('/').slice(0,-1).map((_,i)=>path.join(root,...relative.split('/').slice(0,i+1)))]){const info=await lstat(component);checkCurrent();if(info.isSymbolicLink()||!info.isDirectory())fail();}
      const info=await lstat(filename);checkCurrent();if(!info.isFile()||info.isSymbolicLink()||info.size>limit)fail();const bytes=await readFile(filename);checkCurrent();if(bytes.length>limit||expectedHash&&registerProtectedDigest(bytes)!==expectedHash)fail();return bytes;
    }catch(error){if(optional&&error.code==='ENOENT')return null;if(error instanceof RegisterError||error?.name==='StaffError'||error?.name==='StationError')throw error;fail();}
  }
  async function bindFile(relative,limit,{optional=false,expectedHash}={}){const bytes=await checkedFile(relative,limit,{optional,expectedHash});if(bytes===null)return null;const proof={path:relative,bytes:bytes.length,sha256:registerProtectedDigest(bytes)};if(files.has(relative)&&!unchanged(files.get(relative),proof))fail();if(!files.has(relative)){files.set(relative,proof);reserve(proof);}return bytes;}
  async function decode(bytes,format,secure,limit){let envelope,text;try{envelope=JSON.parse(bytes.toString('utf8'));if(envelope.format!==format||envelope.cipher!==secure.id||typeof envelope.ciphertext!=='string')fail();checkCurrent();text=await secure.decrypt(envelope.ciphertext);checkCurrent();if(typeof text!=='string'||Buffer.byteLength(text)>limit)fail();return JSON.parse(text);}catch(error){if(error instanceof RegisterError||error?.name==='StaffError'||error?.name==='StationError')throw error;fail();}}
  function addEvent(event,protectedSha256,location){
    validateRegisterEvent(event,{expectedSequence:expected,previousHash:previous});if(byId.has(event.id))fail();
    const proof={id:event.id,sequence:expected,eventHash:event.hash,protectedSha256,...location};originals.push(proof);byId.set(event.id,proof);reserve(proof);
    portable({path:'register/events/'+event.id+'.protected.json',envelope:{format:REGISTER_FORMAT},data:event});for(const key of ['settings','catalog'])if(own(event.patch,key))workingHashes[key]=hash(event.patch[key]);expected++;previous=event.hash;
  }

  // Archived blocks are original committed recovery sources, not .journal() copies.
  for(const [index,ref]of archives.entries()){
    const relative='history/'+ref.id+'.protected.json',bytes=await bindFile(relative,REGISTER_ARCHIVE_LIMITS.blockWrapperBytes*2),data=await decode(bytes,REGISTER_ARCHIVE_FORMAT,checkpointCipher,REGISTER_ARCHIVE_LIMITS.blockWrapperBytes),decoded=decodeRegisterArchiveBlock(data);
    if(!unchanged(decoded.reference,ref))fail();blocks.push({relative,reference:ref});portable({path:'register/'+relative,envelope:{format:REGISTER_ARCHIVE_FORMAT},data});
    for(const [slot,row]of decoded.records.entries())addEvent(row.event,row.protectedSha256,{archive:index,slot});
  }
  for(const proof of proofs){
    const relative='events/'+proof.id+'.protected.json',bytes=await bindFile(relative,MAX_REGISTER_EVENT_BYTES*2,{expectedHash:proof.protectedSha256}),event=await decode(bytes,REGISTER_FORMAT,cipher,MAX_REGISTER_EVENT_BYTES);
    if(event.id!==proof.id||event.sequence!==proof.sequence||event.hash!==proof.eventHash)fail();addEvent(event,proof.protectedSha256,{archive:-1});retained.add(proof.id);
  }
  if(expected-1!==head.sequence||previous!==head.hash)fail();
  for(const key of ['version','settings','catalog'])if(workingHashes[key]!==hash(state[key]))fail('REGISTER_PREFIX_LOGICAL_INCOMPLETE','The complete original working state needs a supported normalization proof.',503);

  // Original archived event files may legitimately be absent. Retained originals must match.
  for(const item of await readdir(eventsDirectory,{withFileTypes:true})){
    checkCurrent();if(item.isFile()&&!item.isSymbolicLink()&&preparedTemp(item.name))continue;if(!item.isFile()||item.isSymbolicLink()||!item.name.endsWith('.protected.json'))fail();const id=item.name.slice(0,-'.protected.json'.length),proof=byId.get(id);if(!proof||!UUID.test(id)||item.name!==proof.id+'.protected.json')fail();
    if(!retained.has(id)){await bindFile('events/'+item.name,MAX_REGISTER_EVENT_BYTES*2,{expectedHash:proof.protectedSha256});retained.add(id);}
  }
  for(const proof of proofs)if(!retained.has(proof.id))fail();

  // Bind only the committed checkpoint and its referenced parts. Prepared/orphan
  // archive/part files remain untouched and are never selected into this handle.
  const checkpointBytes=await bindFile('checkpoint.protected.json',MAX_REGISTER_CHECKPOINT_BYTES*2,{optional:true});
  if(checkpointBytes){
    const envelope=JSON.parse(checkpointBytes.toString('utf8'));if(![REGISTER_CHECKPOINT_FORMAT,REGISTER_CHECKPOINT_V2_FORMAT,REGISTER_CHECKPOINT_V3_FORMAT].includes(envelope.format)||envelope.cipher!==checkpointCipher.id||typeof envelope.ciphertext!=='string')fail();checkCurrent();const clear=await guardedCheckpointCipher.decrypt(envelope.ciphertext);if(typeof clear!=='string'||Buffer.byteLength(clear)>MAX_REGISTER_CHECKPOINT_BYTES)fail();const descriptor=JSON.parse(clear);let checkpoint;
    try{checkpoint=await readRegisterCheckpoint({directory:root,cipher:guardedCheckpointCipher,portable:true});}catch(error){checkCurrent();throw error;}checkCurrent();
    if(!checkpoint||checkpoint.sequence>head.sequence||checkpoint.headHash!==(originals[checkpoint.sequence-1]?.eventHash||''))fail();
    for(const part of descriptor.parts||[])await bindFile('checkpoint-parts/'+part.id+'.protected.json',MAX_REGISTER_CHECKPOINT_BYTES*2,{expectedHash:part.protectedSha256});
    portable({path:'register/checkpoint.protected.json',envelope:{format:envelope.format},data:checkpoint});
  }
  // Root framing and all bounded metadata, not just body-locator byte totals.
  const manifest={format:'shipsimple-captured-register-prefix-v1',head:{...head},logical,originals,files:[...files.values()],archives};
  if(size(manifest)>FINANCIAL_INDEX_PREVIEW_LIMITS.metadataBytes)fail('REGISTER_PREFIX_METADATA_BUDGET','The original source manifest reached its supported experiment budget.',413);
  const sourceGeneration=hash(manifest);

  async function verifyFiles(){
    checkCurrent();if(await realpath(directory)!==root)fail();checkCurrent();
    for(const proof of files.values()){const bytes=await checkedFile(proof.path,proof.bytes,{expectedHash:proof.sha256});if(bytes.length!==proof.bytes)fail();}
    const names=(await readdir(eventsDirectory,{withFileTypes:true})).filter(item=>!(item.isFile()&&!item.isSymbolicLink()&&preparedTemp(item.name)));checkCurrent();if(names.length!==retained.size||names.some(item=>!item.isFile()||item.isSymbolicLink()||!retained.has(item.name.slice(0,-'.protected.json'.length))||!item.name.endsWith('.protected.json')))fail();
    // Do not silently adopt a newly published pointer after capture.
    if(!files.has('checkpoint.protected.json')&&await checkedFile('checkpoint.protected.json',MAX_REGISTER_CHECKPOINT_BYTES*2,{optional:true})!==null)fail();checkCurrent();return true;
  }
  async function readOriginalEvent(sequence){
    checkCurrent();if(!Number.isSafeInteger(sequence)||sequence<1||sequence>originals.length)fail('REGISTER_PREFIX_SEQUENCE','Choose one original committed event sequence.',400);const proof=originals[sequence-1];let event;
    if(proof.archive<0){const relative='events/'+proof.id+'.protected.json',bound=files.get(relative);event=await decode(await checkedFile(relative,bound.bytes,{expectedHash:bound.sha256}),REGISTER_FORMAT,cipher,MAX_REGISTER_EVENT_BYTES);}
    else{const block=blocks[proof.archive],bound=files.get(block.relative),data=await decode(await checkedFile(block.relative,bound.bytes,{expectedHash:bound.sha256}),REGISTER_ARCHIVE_FORMAT,checkpointCipher,REGISTER_ARCHIVE_LIMITS.blockWrapperBytes),decoded=decodeRegisterArchiveBlock(data);if(!unchanged(decoded.reference,block.reference))fail();event=decoded.records[proof.slot]?.event;}
    validateRegisterEvent(event,{expectedSequence:sequence,previousHash:sequence===1?'':originals[sequence-2].eventHash});if(event.id!==proof.id||event.hash!==proof.eventHash)fail();checkCurrent();return copy(event);
  }
  async function* walk(from,through){
    let cachedIndex=-1,cachedRows=null;
    try{for(let sequence=from;sequence<=through;sequence++){
      const proof=originals[sequence-1];let event;
      if(proof.archive<0)event=await readOriginalEvent(sequence);
      else{if(proof.archive!==cachedIndex){const block=blocks[proof.archive],bound=files.get(block.relative),data=await decode(await checkedFile(block.relative,bound.bytes,{expectedHash:bound.sha256}),REGISTER_ARCHIVE_FORMAT,checkpointCipher,REGISTER_ARCHIVE_LIMITS.blockWrapperBytes),decoded=decodeRegisterArchiveBlock(data);if(!unchanged(decoded.reference,block.reference))fail();cachedIndex=proof.archive;cachedRows=decoded.records;}
        event=cachedRows[proof.slot]?.event;validateRegisterEvent(event,{expectedSequence:sequence,previousHash:sequence===1?'':originals[sequence-2].eventHash});if(event.id!==proof.id||event.hash!==proof.eventHash)fail();event=copy(event);}
      checkCurrent();yield event;checkCurrent();
    }}finally{cachedRows=null;checkCurrent();}
  }
  async function* events(){try{yield*walk(1,originals.length);await verifyFiles();}finally{checkCurrent();}}
  async function* originalRange({from=1,through=head.sequence,pageSize=100,pageBytes=MAX_REGISTER_EVENT_BYTES}={}){
    if(!Number.isSafeInteger(from)||!Number.isSafeInteger(through)||from<1||through<from-1||through>head.sequence||!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>500||!Number.isSafeInteger(pageBytes)||pageBytes<2||pageBytes>MAX_REGISTER_EVENT_BYTES)fail('REGISTER_PREFIX_PAGE','Use a bounded original event range.',400);
    let page=[],bytes=2;try{for await(const event of walk(from,through)){const length=size(event);if(length+2>pageBytes)fail('REGISTER_PREFIX_PAGE_BUDGET','One original event exceeds this page size; nothing was truncated.',413);if(page.length&&(page.length===pageSize||bytes+length+1>pageBytes)){checkCurrent();yield page;checkCurrent();page=[];bytes=2;}page.push(event);bytes+=length+(page.length>1?1:0);}if(page.length){checkCurrent();yield page;checkCurrent();}await verifyFiles();}finally{checkCurrent();}
  }
  const source=Object.freeze({protocol:1,head:Object.freeze({...head}),sourceGeneration,originalPortableBytes:portableBytes,logical:Object.freeze({...logical,rootKeys:Object.freeze([...logical.rootKeys])}),initialMaps:Object.freeze(REGISTER_MAPS.filter(map=>own(defaults,map))),checkCurrent,verifyFiles,readOriginalEvent,events,originalRange,
    canonicalRow:(map,id)=>{checkCurrent();const value=state[map]?.[id];return value?{id,bytes:size(value),sha256:hash(value)}:null;},
    has:map=>{checkCurrent();return own(state,map);},working:()=>{checkCurrent();return copy({settings:state.settings,catalog:state.catalog});},
    *canonicalRows(map){checkCurrent();if(!REGISTER_MAPS.includes(map))fail();try{for(const id in state[map]||{})if(own(state[map],id)){const value=state[map][id];yield {id,bytes:size(value),sha256:hash(value)};checkCurrent();}}finally{checkCurrent();}},
    rootValue:key=>{checkCurrent();if(!['version','settings','catalog'].includes(key))fail();return copy(state[key]);},
  });
  await verifyFiles();return source;
}
