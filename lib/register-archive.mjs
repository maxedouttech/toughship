import {createHash,randomUUID} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import {readFile,lstat} from 'node:fs/promises';
import path from 'node:path';
import {RegisterError,MAX_REGISTER_EVENT_BYTES,REGISTER_MAPS} from './register.mjs';

export const REGISTER_ARCHIVE_FORMAT='shipsimple-register-history-v1';
export const REGISTER_ARCHIVE_LIMITS=Object.freeze({blockClearBytes:8*1024*1024,blockWrapperBytes:12*1024*1024,totalCompressedBytes:32*1024*1024,totalClearBytes:128*1024*1024,blocks:128,hotEvents:100000});
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i,SHA=/^[a-f0-9]{64}$/;
export const REGISTER_ARCHIVE_PATH_RE=/^register\/history\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\.protected\.json$/i;
const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v),copy=v=>structuredClone(v),hash=v=>createHash('sha256').update(typeof v==='string'||Buffer.isBuffer(v)?v:JSON.stringify(v)).digest('hex');
const fail=()=>{throw new RegisterError('REGISTER_HISTORY_INVALID','The saved register history could not be verified. Keep the original records and ask the owner to review recovery.',500);};

export function assertRegisterArchiveCapacity(refs,actions=[]){
 if(!Array.isArray(refs)||!Array.isArray(actions))fail();let compressed=0,logical=0;
 for(const ref of refs){validateRegisterArchiveReference(ref);compressed+=ref.compressedBytes;logical+=ref.clearBytes;}
 if(refs.length>REGISTER_ARCHIVE_LIMITS.blocks||actions.length>REGISTER_ARCHIVE_LIMITS.blocks||compressed>REGISTER_ARCHIVE_LIMITS.totalCompressedBytes||logical>REGISTER_ARCHIVE_LIMITS.totalClearBytes)throw new RegisterError('REGISTER_ARCHIVE_CAPACITY','Earlier history reached its supported recovery budget. Keep a verified backup and ask for a capacity review. Nothing was removed.',409);
 return {compressedBytes:compressed,clearBytes:logical,blocks:refs.length};
}

export function validateRegisterEvent(event,{expectedSequence,previousHash}={}){
 if(!object(event)||![1,2].includes(event.version)||!UUID.test(event.id||'')||!Number.isSafeInteger(event.sequence)||event.sequence<1||(event.version===1?event.sequence>REGISTER_ARCHIVE_LIMITS.hotEvents:event.sequence<=REGISTER_ARCHIVE_LIMITS.hotEvents)||expectedSequence!==undefined&&event.sequence!==expectedSequence||!Number.isSafeInteger(event.createdAt)||event.createdAt<0||typeof event.previousHash!=='string'||previousHash!==undefined&&event.previousHash!==previousHash||!object(event.patch)||!Object.keys(event.patch).length||Object.keys(event.patch).some(key=>!['settings','catalog',...REGISTER_MAPS].includes(key)))fail();
 if(Buffer.byteLength(JSON.stringify(event))>MAX_REGISTER_EVENT_BYTES)fail();
 const {hash:digest,...content}=event;if(!SHA.test(digest||'')||digest!==hash(content))fail();return event;
}

const REF_KEYS=['id','sha256','eventCount','firstSequence','lastSequence','previousHeadHash','headHash','clearBytes','compressedBytes'];
const BLOCK_KEYS=['version','id','createdAt','eventCount','firstSequence','lastSequence','previousHeadHash','headHash','clearBytes','clearSha256','compressedBytes','compressedSha256','codec','data'];
export function validateRegisterArchiveReference(ref){
 if(!object(ref)||Object.keys(ref).length!==REF_KEYS.length||Object.keys(ref).some(k=>!REF_KEYS.includes(k))||!UUID.test(ref.id||'')||!SHA.test(ref.sha256||'')||!Number.isSafeInteger(ref.eventCount)||ref.eventCount<1||ref.eventCount>REGISTER_ARCHIVE_LIMITS.hotEvents||!Number.isSafeInteger(ref.firstSequence)||ref.firstSequence<1||!Number.isSafeInteger(ref.lastSequence)||ref.lastSequence-ref.firstSequence+1!==ref.eventCount||!(ref.previousHeadHash===''&&ref.firstSequence===1||SHA.test(ref.previousHeadHash||''))||!SHA.test(ref.headHash||'')||!Number.isSafeInteger(ref.clearBytes)||ref.clearBytes<1||ref.clearBytes>REGISTER_ARCHIVE_LIMITS.blockClearBytes||!Number.isSafeInteger(ref.compressedBytes)||ref.compressedBytes<1||ref.compressedBytes>REGISTER_ARCHIVE_LIMITS.blockClearBytes+65536)fail();return ref;
}

export function decodeRegisterArchiveBlock(value){
 if(!object(value)||Object.keys(value).length!==BLOCK_KEYS.length||Object.keys(value).some(k=>!BLOCK_KEYS.includes(k))||value.version!==1||!UUID.test(value.id||'')||!Number.isSafeInteger(value.createdAt)||value.createdAt<0||value.codec!=='gzip-base64'||!SHA.test(value.clearSha256||'')||!SHA.test(value.compressedSha256||'')||typeof value.data!=='string'||value.data.length>Math.ceil((REGISTER_ARCHIVE_LIMITS.blockClearBytes+65536)/3)*4||Buffer.byteLength(JSON.stringify(value))>REGISTER_ARCHIVE_LIMITS.blockWrapperBytes)fail();
 const ref=validateRegisterArchiveReference({id:value.id,sha256:hash(value),eventCount:value.eventCount,firstSequence:value.firstSequence,lastSequence:value.lastSequence,previousHeadHash:value.previousHeadHash,headHash:value.headHash,clearBytes:value.clearBytes,compressedBytes:value.compressedBytes});
 let clear;try{const zipped=Buffer.from(value.data,'base64');if(zipped.toString('base64')!==value.data||zipped.length!==value.compressedBytes||hash(zipped)!==value.compressedSha256)fail();clear=gunzipSync(zipped,{maxOutputLength:REGISTER_ARCHIVE_LIMITS.blockClearBytes});if(clear.length!==value.clearBytes||hash(clear)!==value.clearSha256)fail();const payload=JSON.parse(clear.toString('utf8'));if(!object(payload)||Object.keys(payload).some(k=>!['version','records'].includes(k))||payload.version!==1||!Array.isArray(payload.records)||payload.records.length!==value.eventCount)fail();let previous=value.previousHeadHash;const ids=new Set();for(const[index,row]of payload.records.entries()){if(!object(row)||Object.keys(row).some(k=>!['event','protectedSha256'].includes(k))||!SHA.test(row.protectedSha256||''))fail();const event=validateRegisterEvent(row.event,{expectedSequence:value.firstSequence+index,previousHash:previous});if(ids.has(event.id))fail();ids.add(event.id);previous=event.hash;}if(previous!==value.headHash)fail();return {reference:ref,records:payload.records};}catch(error){if(error instanceof RegisterError)throw error;fail();}finally{clear?.fill(0);}
}

export function buildRegisterArchiveBlock({records,previousHeadHash,id=randomUUID(),createdAt=Date.now()}){
 if(!Array.isArray(records)||!records.length)fail();const payload=Buffer.from(JSON.stringify({version:1,records}));if(payload.length>REGISTER_ARCHIVE_LIMITS.blockClearBytes)fail();const zipped=gzipSync(payload),first=records[0].event,last=records.at(-1).event,value={version:1,id,createdAt,eventCount:records.length,firstSequence:first.sequence,lastSequence:last.sequence,previousHeadHash,headHash:last.hash,clearBytes:payload.length,clearSha256:hash(payload),compressedBytes:zipped.length,compressedSha256:hash(zipped),codec:'gzip-base64',data:zipped.toString('base64')};payload.fill(0);decodeRegisterArchiveBlock(value);return value;
}

export function registerArchiveReference(data){return copy(decodeRegisterArchiveBlock(data).reference);}

export function validateRegisterArchiveFamily({checkpoint,archives=[],allowUnreferenced=false}={}){
 if(!Array.isArray(archives))fail();const refs=checkpoint?.version===3?checkpoint.archives:[];if(!Array.isArray(refs)||refs.length>REGISTER_ARCHIVE_LIMITS.blocks||checkpoint?.version===3&&(!Number.isSafeInteger(checkpoint.archivedSequence)||checkpoint.archivedSequence<1||!SHA.test(checkpoint.archivedHeadHash||'')))fail();
 const incoming=new Map();for(const entry of archives){const match=entry?.path?.match(REGISTER_ARCHIVE_PATH_RE);if(!match||!object(entry.data)||entry.data.id!==match[1]||incoming.has(match[1]))fail();incoming.set(match[1],entry);}
 const records=[],byId=new Map(),seenRefs=new Set();let sequence=0,head='',compressedBytes=0,clearBytes=0;
 for(const ref of refs){validateRegisterArchiveReference(ref);if(seenRefs.has(ref.id)||ref.firstSequence!==sequence+1||ref.previousHeadHash!==head)fail();seenRefs.add(ref.id);const entry=incoming.get(ref.id);if(!entry)fail();const decoded=decodeRegisterArchiveBlock(entry.data);if(JSON.stringify(decoded.reference)!==JSON.stringify(ref))fail();for(const row of decoded.records){if(byId.has(row.event.id))fail();byId.set(row.event.id,row);records.push(row);}sequence=ref.lastSequence;head=ref.headHash;compressedBytes+=ref.compressedBytes;clearBytes+=ref.clearBytes;if(compressedBytes>REGISTER_ARCHIVE_LIMITS.totalCompressedBytes||clearBytes>REGISTER_ARCHIVE_LIMITS.totalClearBytes)fail();}
 if(!allowUnreferenced&&incoming.size!==seenRefs.size||checkpoint?.version===3&&(sequence!==checkpoint.archivedSequence||head!==checkpoint.archivedHeadHash))fail();
 return {records,byId,refs:copy(refs),archivedSequence:sequence,archivedHeadHash:head,compressedBytes,clearBytes};
}

export async function readRegisterArchiveEntries({directory,cipher,checkpoint}){
 if(checkpoint?.version!==3)return [];directory=path.resolve(directory);const entries=[];
 for(const ref of checkpoint.archives){validateRegisterArchiveReference(ref);const filename=path.join(directory,'history',ref.id+'.protected.json');for(const target of [directory,path.join(directory,'history'),filename])if((await lstat(target)).isSymbolicLink())fail();const bytes=await readFile(filename);if(bytes.length>REGISTER_ARCHIVE_LIMITS.blockWrapperBytes*2)fail();const envelope=JSON.parse(bytes.toString('utf8'));if(envelope.format!==REGISTER_ARCHIVE_FORMAT||envelope.cipher!==cipher.id||typeof envelope.ciphertext!=='string')fail();const text=await cipher.decrypt(envelope.ciphertext);if(typeof text!=='string'||Buffer.byteLength(text)>REGISTER_ARCHIVE_LIMITS.blockWrapperBytes)fail();entries.push({path:'register/history/'+ref.id+'.protected.json',envelope:{format:REGISTER_ARCHIVE_FORMAT},data:JSON.parse(text)});}
 validateRegisterArchiveFamily({checkpoint,archives:entries});return entries;
}
