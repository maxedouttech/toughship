import {createHash} from 'node:crypto';

export const STAFF_HISTORY_FORMAT='shipsimple-staff-history-v1';
export const STAFF_HISTORY_PATH_RE=/^staff\/history\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\.protected\.json$/;
export const MAX_STAFF_HISTORY_RECORD_BYTES=12*1024*1024;
export const MAX_STAFF_HISTORY_LOGICAL_BYTES=8*1024*1024;
export const MAX_STAFF_HISTORY_TOTAL_BYTES=32*1024*1024;
export const MAX_STAFF_HISTORY_LOGICAL_TOTAL_BYTES=128*1024*1024;
export const MAX_STAFF_HISTORY_ARCHIVES=128;
export const STAFF_HISTORY_ACTIVE_KEEP=Object.freeze({audit:1000,requests:1000,shifts:500});
export const STAFF_HISTORY_ROLLOVER_RATIO=.9;
export const STAFF_HISTORY_INITIAL=()=>({version:1,revision:0,archives:[]});
export const staffHistoryCanonical=value=>Array.isArray(value)?value.map(staffHistoryCanonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,staffHistoryCanonical(value[key])])):value;
export const staffHistoryHash=value=>createHash('sha256').update(typeof value==='string'||Buffer.isBuffer(value)?value:JSON.stringify(staffHistoryCanonical(value))).digest('hex');
export const staffHistoryPath=id=>'staff/history/'+id+'.protected.json';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/,SHA=/^[a-f0-9]{64}$/;
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const fail=(message,code='STAFF_HISTORY_INVALID')=>{throw Object.assign(new Error(message||'The protected employee-history manifest is invalid.'),{name:'StaffError',code,status:409});};
const exact=(value,keys)=>object(value)&&Object.keys(value).length===keys.length&&Object.keys(value).every(key=>keys.includes(key));
export function validateStaffHistoryCounts(value){
 if(!exact(value,['audit','requests','shifts'])||Object.entries(value).some(([key,n])=>!Number.isSafeInteger(n)||n<0||n>({audit:25000,requests:20000,shifts:10000})[key])||value.audit+value.requests+value.shifts===0)fail();
 return value;
}
export function validateStaffHistoryManifest(value){
 if(value===undefined)return STAFF_HISTORY_INITIAL();
 if(!exact(value,['version','revision','archives'])||value.version!==1||!Number.isSafeInteger(value.revision)||value.revision<0||!Array.isArray(value.archives)||value.archives.length>MAX_STAFF_HISTORY_ARCHIVES||value.revision>value.archives.length||(value.archives.length?value.revision<1:value.revision!==0))fail();
 const ids=new Set();let previousHash=null,bytes=0,logicalBytes=0;
 for(const[index,row]of value.archives.entries()){
  if(!exact(row,['id','sequence','previousHash','sha256','bytes','logicalBytes','counts','createdAt'])||!UUID.test(row.id||'')||ids.has(row.id)||row.sequence!==index+1||row.previousHash!==previousHash||!SHA.test(row.sha256||'')||!Number.isSafeInteger(row.bytes)||row.bytes<=0||row.bytes>MAX_STAFF_HISTORY_RECORD_BYTES||!Number.isSafeInteger(row.logicalBytes)||row.logicalBytes<=0||row.logicalBytes>MAX_STAFF_HISTORY_LOGICAL_BYTES||!Number.isSafeInteger(row.createdAt)||row.createdAt<0||row.createdAt>8640000000000000)fail();
  validateStaffHistoryCounts(row.counts);ids.add(row.id);previousHash=row.sha256;bytes+=row.bytes;logicalBytes+=row.logicalBytes;
 }
 if(bytes>MAX_STAFF_HISTORY_TOTAL_BYTES||logicalBytes>MAX_STAFF_HISTORY_LOGICAL_TOTAL_BYTES)fail('Earlier employee history reached its supported recovery budget. Keep the originals and make a full backup before owner review.','STAFF_HISTORY_CAPACITY');
 return structuredClone(value);
}
