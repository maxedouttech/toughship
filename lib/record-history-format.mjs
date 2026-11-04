import {createHash,randomUUID} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';

export const RECORD_HISTORY_FORMAT='shipsimple-record-history-v1';
export const RECORD_HISTORY_FAMILIES=Object.freeze(['owner-security','owner-security-restores','recovery-evidence','commissioning']);
export const RECORD_HISTORY_LIMITS=Object.freeze({blockClearBytes:512*1024,blockWrapperBytes:768*1024,totalClearBytes:16*1024*1024,totalWrapperBytes:8*1024*1024,blocks:128,recordsPerBlock:5000});
export const RECORD_HISTORY_PATH_RE=/^history\/(owner-security|owner-security-restores|recovery-evidence|commissioning)\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\.protected\.json$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/,SHA=/^[a-f0-9]{64}$/;
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value),copy=value=>structuredClone(value);
export const recordHistoryHash=value=>createHash('sha256').update(typeof value==='string'||Buffer.isBuffer(value)?value:JSON.stringify(value)).digest('hex');
export class RecordHistoryError extends Error{constructor(code,message,status=409){super(message);this.name='RecordHistoryError';this.code=code;this.status=status;}}
export const historyFail=(code='RECORD_HISTORY_INVALID',message='Earlier protected records could not be verified. Keep the originals and review recovery.',status)=>{throw new RecordHistoryError(code,message,status);};
const exact=(value,allowed)=>object(value)&&Object.keys(value).length===allowed.length&&Object.keys(value).every(key=>allowed.includes(key));
const stamp=value=>Number.isSafeInteger(value)&&value>=0&&value<=8640000000000000;
export function recordHistoryFamily(value){if(!RECORD_HISTORY_FAMILIES.includes(value))historyFail();return value;}
export function recordHistoryPath(family,id){recordHistoryFamily(family);if(!UUID.test(id||''))historyFail();return 'history/'+family+'/'+id+'.protected.json';}
export const initialRecordHistory=family=>({version:1,family:recordHistoryFamily(family),revision:0,archives:[]});

export function validateRecordHistoryManifest(value,family){
 family=recordHistoryFamily(family);if(value===undefined)return initialRecordHistory(family);
 if(!exact(value,['version','family','revision','archives'])||value.version!==1||value.family!==family||!Number.isSafeInteger(value.revision)||value.revision<0||!Array.isArray(value.archives)||value.archives.length>RECORD_HISTORY_LIMITS.blocks||value.revision>value.archives.length||(value.archives.length?value.revision<1:value.revision!==0))historyFail();
 let previous=null,clear=0,bytes=0;const ids=new Set();
 for(const [index,row]of value.archives.entries()){
  if(!exact(row,['id','sequence','previousHash','sha256','clearBytes','bytes','records','createdAt'])||!UUID.test(row.id||'')||ids.has(row.id)||row.sequence!==index+1||row.previousHash!==previous||!SHA.test(row.sha256||'')||!Number.isSafeInteger(row.clearBytes)||row.clearBytes<1||row.clearBytes>RECORD_HISTORY_LIMITS.blockClearBytes||!Number.isSafeInteger(row.bytes)||row.bytes<1||row.bytes>RECORD_HISTORY_LIMITS.blockWrapperBytes||!Number.isSafeInteger(row.records)||row.records<1||row.records>RECORD_HISTORY_LIMITS.recordsPerBlock||!stamp(row.createdAt))historyFail();
  ids.add(row.id);previous=row.sha256;clear+=row.clearBytes;bytes+=row.bytes;
 }
 if(clear>RECORD_HISTORY_LIMITS.totalClearBytes||bytes>RECORD_HISTORY_LIMITS.totalWrapperBytes)historyFail('RECORD_HISTORY_CAPACITY','Earlier records reached their supported recovery budget. Original records were kept. Review capacity before adding more history.',413);
 return copy(value);
}

export function validateRecordHistoryBlock(value,{family,reference,validateRecord}={}){
 family=recordHistoryFamily(family);
 if(!exact(value,['version','family','id','sequence','previousHash','createdAt','clearBytes','sha256','compression','compressedBase64'])||value.version!==1||value.family!==family||!UUID.test(value.id||'')||!Number.isSafeInteger(value.sequence)||value.sequence<1||value.previousHash!==null&&!SHA.test(value.previousHash||'')||!stamp(value.createdAt)||!Number.isSafeInteger(value.clearBytes)||value.clearBytes<1||value.clearBytes>RECORD_HISTORY_LIMITS.blockClearBytes||!SHA.test(value.sha256||'')||value.compression!=='gzip'||typeof value.compressedBase64!=='string'||value.compressedBase64.length>RECORD_HISTORY_LIMITS.blockWrapperBytes||value.compressedBase64.length%4||!/^[A-Za-z0-9+/]*={0,2}$/.test(value.compressedBase64)||Buffer.byteLength(JSON.stringify(value))>RECORD_HISTORY_LIMITS.blockWrapperBytes)historyFail();
 let raw,decoded;try{const compressed=Buffer.from(value.compressedBase64,'base64');if(compressed.toString('base64')!==value.compressedBase64)throw Error();raw=gunzipSync(compressed,{maxOutputLength:RECORD_HISTORY_LIMITS.blockClearBytes});if(raw.length!==value.clearBytes||recordHistoryHash(raw)!==value.sha256)throw Error();decoded=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));}catch{historyFail();}
 if(!exact(decoded,['version','family','id','sequence','previousHash','createdAt','records'])||decoded.version!==1||['family','id','sequence','previousHash','createdAt'].some(key=>decoded[key]!==value[key])||!Array.isArray(decoded.records)||!decoded.records.length||decoded.records.length>RECORD_HISTORY_LIMITS.recordsPerBlock)historyFail();
 if(reference&&(['id','sequence','previousHash','sha256','clearBytes','createdAt'].some(key=>reference[key]!==value[key])||reference.bytes!==Buffer.byteLength(JSON.stringify(value))||reference.records!==decoded.records.length))historyFail();
 if(typeof validateRecord!=='function')historyFail('RECORD_HISTORY_VALIDATOR_REQUIRED','This record family needs its original validator before earlier history can be opened.');
 for(const row of decoded.records)validateRecord(row);
 return copy(decoded.records);
}

export function prepareRecordHistoryBlocks({family,manifest,records,validateRecord,now=Date.now,authorizeNow=()=>{},idFactory=randomUUID}={}){
 const before=validateRecordHistoryManifest(manifest,family);if(!Array.isArray(records)||!records.length||typeof validateRecord!=='function')historyFail();
 const guard=()=>{const result=authorizeNow();if(result===false||result?.then){result?.catch?.(()=>{});historyFail('RECORD_HISTORY_ACCESS_ENDED','Owner access changed. Earlier records were kept.',401);}};
 guard();for(const row of records)validateRecord(row);
 const chunks=[];let rows=[];
 // Reserve header space before compression; no record is split or truncated.
 for(const row of records){const next=[...rows,row];if(next.length>RECORD_HISTORY_LIMITS.recordsPerBlock||Buffer.byteLength(JSON.stringify(next))+1024>RECORD_HISTORY_LIMITS.blockClearBytes){if(!rows.length)historyFail('RECORD_HISTORY_RECORD_TOO_LARGE','An original record is too large for the supported history group. It was kept.',413);chunks.push(rows);rows=[row];}else rows=next;}
 if(rows.length)chunks.push(rows);if(before.archives.length+chunks.length>RECORD_HISTORY_LIMITS.blocks)historyFail('RECORD_HISTORY_CAPACITY','Earlier records reached their supported history-group budget. Original records were kept.',413);const archives=copy(before.archives),blocks=[];
 for(const rows of chunks){guard();const body={version:1,family,id:idFactory(),sequence:archives.length+1,previousHash:archives.at(-1)?.sha256??null,createdAt:now(),records:copy(rows)},raw=Buffer.from(JSON.stringify(body));if(raw.length>RECORD_HISTORY_LIMITS.blockClearBytes)historyFail('RECORD_HISTORY_RECORD_TOO_LARGE','An original record is too large for the supported history group. It was kept.',413);const compressed=gzipSync(raw,{level:9});guard();const block={version:1,family,id:body.id,sequence:body.sequence,previousHash:body.previousHash,createdAt:body.createdAt,clearBytes:raw.length,sha256:recordHistoryHash(raw),compression:'gzip',compressedBase64:compressed.toString('base64')},reference={id:block.id,sequence:block.sequence,previousHash:block.previousHash,sha256:block.sha256,clearBytes:block.clearBytes,bytes:Buffer.byteLength(JSON.stringify(block)),records:rows.length,createdAt:block.createdAt};validateRecordHistoryBlock(block,{family,reference,validateRecord});archives.push(reference);blocks.push({path:recordHistoryPath(family,block.id),data:block});}
 const next={version:1,family,revision:before.revision+1,archives};validateRecordHistoryManifest(next,family);guard();return {manifest:next,blocks};
}

export function validateRecordHistoryFamily({family,manifest,blocks=[],validateRecord,key=row=>row.id}={}){
 const checked=validateRecordHistoryManifest(manifest,family),byPath=new Map(blocks.map(row=>[row.path,row.data]));if(byPath.size!==blocks.length||blocks.length!==checked.archives.length)historyFail();const rows=[],ids=new Set();
 for(const reference of checked.archives){const block=byPath.get(recordHistoryPath(family,reference.id));if(!block)historyFail();for(const row of validateRecordHistoryBlock(block,{family,reference,validateRecord})){const id=key(row);if(typeof id!=='string'||!id||ids.has(id))historyFail();ids.add(id);rows.push(row);}}
 return {manifest:checked,records:rows,ids};
}
