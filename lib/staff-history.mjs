import {randomUUID} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import {validateStaffSnapshot} from './staff.mjs';
import {STAFF_CAPACITY_LIMITS,MAX_STAFF_BYTES} from './staff-capacity.mjs';
import {STAFF_HISTORY_FORMAT,STAFF_HISTORY_PATH_RE,MAX_STAFF_HISTORY_RECORD_BYTES,MAX_STAFF_HISTORY_LOGICAL_BYTES,MAX_STAFF_HISTORY_TOTAL_BYTES,MAX_STAFF_HISTORY_LOGICAL_TOTAL_BYTES,MAX_STAFF_HISTORY_ARCHIVES,STAFF_HISTORY_ACTIVE_KEEP,STAFF_HISTORY_ROLLOVER_RATIO,STAFF_HISTORY_INITIAL,staffHistoryCanonical,staffHistoryHash,staffHistoryPath,validateStaffHistoryCounts,validateStaffHistoryManifest} from './staff-history-manifest.mjs';
export {STAFF_HISTORY_FORMAT,STAFF_HISTORY_PATH_RE,MAX_STAFF_HISTORY_RECORD_BYTES,MAX_STAFF_HISTORY_LOGICAL_BYTES,MAX_STAFF_HISTORY_TOTAL_BYTES,MAX_STAFF_HISTORY_LOGICAL_TOTAL_BYTES,MAX_STAFF_HISTORY_ARCHIVES,STAFF_HISTORY_ACTIVE_KEEP,STAFF_HISTORY_ROLLOVER_RATIO,STAFF_HISTORY_INITIAL,staffHistoryCanonical,staffHistoryHash,staffHistoryPath,validateStaffHistoryManifest};
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/,SHA=/^[a-f0-9]{64}$/;
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value),exact=(value,keys)=>object(value)&&Object.keys(value).length===keys.length&&Object.keys(value).every(key=>keys.includes(key));
const copy=value=>structuredClone(value),equal=(a,b)=>JSON.stringify(staffHistoryCanonical(a))===JSON.stringify(staffHistoryCanonical(b));
const fail=(message,code='STAFF_HISTORY_INVALID')=>{throw Object.assign(new Error(message||'The protected employee history is incomplete or invalid. Keep the originals and ask the owner to review it.'),{name:'StaffError',code,status:409});};
const interval=shift=>({startedAt:shift.startedAt,endedAt:shift.endedAt,breaks:shift.breaks});
function clockExtension(before,after){
 if(equal(before,after))return true;
 if(before.endedAt!==null||before.startedAt!==after.startedAt||after.breaks.length<before.breaks.length)return false;
 for(const[index,pause]of before.breaks.entries()){
  const current=after.breaks[index];if(pause.endedAt!==null){if(!equal(pause,current))return false;}
  else if(!current||current.id!==pause.id||current.startedAt!==pause.startedAt||current.endedAt!==null&&current.endedAt<=pause.startedAt)return false;
 }
 return true;
}
export function validateStaffShiftSuccessor(previous,current){
 if(previous.id!==current.id||previous.staffId!==current.staffId||previous.createdAt!==current.createdAt||!equal(previous.original,current.original)||current.revision<=previous.revision||current.corrections.length<=previous.corrections.length||!equal(previous.corrections,current.corrections.slice(0,previous.corrections.length)))fail('An earlier employee time record was replaced without its original correction history.');
 const added=current.corrections.slice(previous.corrections.length);if(current.revision<previous.revision+added.length)fail();let prior=interval(previous);
 for(const correction of added){if(!clockExtension(prior,correction.before))fail('An archived time correction does not continue the original time record.');prior=correction.after;}
 if(!clockExtension(prior,interval(current)))fail('An archived time correction changed unapproved clock details.');
 return current;
}
function validatePayload(payload){
 if(!exact(payload,['audit','requests','shifts'])||!Object.values(payload).every(Array.isArray))fail();
 const people=new Set();for(const event of payload.audit){if(event?.staffId)people.add(event.staffId);if(event?.actor?.staffId)people.add(event.actor.staffId);}for(const shift of payload.shifts){people.add(shift?.staffId);for(const correction of shift?.corrections||[])if(correction.actor?.staffId)people.add(correction.actor.staffId);}
 if(people.size>500)fail();const pinHash='scrypt-v1$'+'0'.repeat(32)+'$'+'0'.repeat(64);
 validateStaffSnapshot({version:1,settings:{enabled:false,autoLockMinutes:0,revision:0},people:[...people].map(id=>({id,name:id,role:'counter',active:true,pinHash,authVersion:1,auth:{failedAttempts:0,lockedUntil:0},createdAt:0,updatedAt:0})),audit:payload.audit,requests:payload.requests,shifts:payload.shifts});
 if(payload.shifts.some(shift=>shift.endedAt===null))fail('An unfinished shift must stay in the current employee records.');
 const auditIds=new Set();for(const event of payload.audit){if(auditIds.has(event.id))fail('An employee audit record is repeated.');auditIds.add(event.id);}
 return payload;
}
export function createStaffHistoryArchive(payload,{id=randomUUID(),sequence,previousHash=null,createdAt=Date.now()}={}){
 validatePayload(payload);const text=JSON.stringify(staffHistoryCanonical(payload)),bytes=Buffer.from(text);if(bytes.length>MAX_STAFF_HISTORY_LOGICAL_BYTES)fail('The prepared employee history chunk is too large.');
 const wrapper={version:1,id,sequence,previousHash,createdAt,codec:'gzip-json-v1',logicalBytes:bytes.length,payloadSha256:staffHistoryHash(bytes),counts:Object.fromEntries(['audit','requests','shifts'].map(key=>[key,payload[key].length])),dataBase64:gzipSync(bytes,{level:6}).toString('base64')};
 return validateStaffHistoryArchive(wrapper);
}
export function validateStaffHistoryArchive(value){
 if(!exact(value,['version','id','sequence','previousHash','createdAt','codec','logicalBytes','payloadSha256','counts','dataBase64'])||value.version!==1||!UUID.test(value.id||'')||!Number.isSafeInteger(value.sequence)||value.sequence<1||value.sequence>MAX_STAFF_HISTORY_ARCHIVES||value.previousHash!==null&&!SHA.test(value.previousHash||'')||!Number.isSafeInteger(value.createdAt)||value.createdAt<0||value.createdAt>8640000000000000||value.codec!=='gzip-json-v1'||!Number.isSafeInteger(value.logicalBytes)||value.logicalBytes<=0||value.logicalBytes>MAX_STAFF_HISTORY_LOGICAL_BYTES||!SHA.test(value.payloadSha256||'')||typeof value.dataBase64!=='string'||value.dataBase64.length>Math.ceil((MAX_STAFF_HISTORY_LOGICAL_BYTES+65536)/3)*4)fail();
 validateStaffHistoryCounts(value.counts);const bytes=Buffer.from(JSON.stringify(value));if(bytes.length>MAX_STAFF_HISTORY_RECORD_BYTES)fail();let decoded,payload;
 try{const compressed=Buffer.from(value.dataBase64,'base64');if(compressed.toString('base64')!==value.dataBase64)throw Error();decoded=gunzipSync(compressed,{maxOutputLength:MAX_STAFF_HISTORY_LOGICAL_BYTES});if(decoded.length!==value.logicalBytes||staffHistoryHash(decoded)!==value.payloadSha256)throw Error();payload=JSON.parse(decoded.toString('utf8'));if(JSON.stringify(staffHistoryCanonical(payload))!==decoded.toString('utf8'))throw Error();validatePayload(payload);if(!equal(value.counts,Object.fromEntries(['audit','requests','shifts'].map(key=>[key,payload[key].length]))))throw Error();}catch{fail('An earlier employee history chunk failed its size, identity or contents check.');}
 return {wrapper:copy(value),payload,sha256:staffHistoryHash(value),bytes:bytes.length,logicalBytes:decoded.length};
}
export function staffHistoryReference(archive){const value=archive.wrapper;return {id:value.id,sequence:value.sequence,previousHash:value.previousHash,sha256:archive.sha256,bytes:archive.bytes,logicalBytes:value.logicalBytes,counts:copy(value.counts),createdAt:value.createdAt};}
export function createStaffHistoryIndex(){return {requests:new Map(),shifts:new Map(),auditIds:new Set(),staffIds:new Set(),counts:{audit:0,requests:0,shifts:0}};}
export function addStaffHistoryToIndex(index,payload){
 for(const event of payload.audit){if(index.auditIds.has(event.id))fail('An earlier employee audit record is repeated.');index.auditIds.add(event.id);if(event.staffId)index.staffIds.add(event.staffId);if(event.actor.staffId)index.staffIds.add(event.actor.staffId);}
 for(const request of payload.requests){if(index.requests.has(request.id))fail('An earlier employee request identifier is repeated.');index.requests.set(request.id,copy(request));}
 for(const shift of payload.shifts){const previous=index.shifts.get(shift.id);if(previous)validateStaffShiftSuccessor(previous,shift);index.shifts.set(shift.id,copy(shift));index.staffIds.add(shift.staffId);for(const correction of shift.corrections)if(correction.actor.staffId)index.staffIds.add(correction.actor.staffId);}
 for(const key of ['audit','requests','shifts'])index.counts[key]+=payload[key].length;
 return index;
}
export function validateStaffLogicalState(state,index){
 validateStaffSnapshot(state);const people=new Set(state.people.map(person=>person.id));for(const id of index.staffIds)if(!people.has(id))fail('Earlier employee history is missing its original staff identity.');
 const auditIds=new Set();for(const event of state.audit){if(auditIds.has(event.id)||index.auditIds.has(event.id))fail('An employee audit identifier is repeated across current and earlier history.');auditIds.add(event.id);}
 for(const request of state.requests)if(index.requests.has(request.id))fail('An employee request identifier is repeated across current and earlier history.');
 const shifts=new Map(index.shifts);for(const shift of state.shifts){const previous=shifts.get(shift.id);if(previous)validateStaffShiftSuccessor(previous,shift);shifts.set(shift.id,shift);}
 const byPerson=new Map();for(const shift of shifts.values()){if(!people.has(shift.staffId))fail();const list=byPerson.get(shift.staffId)||[];list.push(shift);byPerson.set(shift.staffId,list);}
 for(const list of byPerson.values()){list.sort((a,b)=>a.startedAt-b.startedAt);for(let i=1;i<list.length;i++)if(list[i-1].endedAt===null||list[i].startedAt<list[i-1].endedAt)fail('A current employee time record overlaps earlier history.');}
 for(const request of [...index.requests.values(),...state.requests]){if(request.kind==='person'&&!people.has(request.resultId)||['clock','correction'].includes(request.kind)&&!shifts.has(request.resultId))fail('An employee retry record is missing its original person or time record.');}
 return {index,shifts};
}
export function validateStaffHistoryRecords({state,archives=[]}={}){
 validateStaffSnapshot(state);const history=validateStaffHistoryManifest(state.history),byPath=new Map(),index=createStaffHistoryIndex(),records=new Map();
 if(!Array.isArray(archives)||archives.length!==history.archives.length)fail('The earlier employee history is missing a referenced chunk or contains an unreferenced chunk.');
 for(const record of archives){if(!object(record)||!STAFF_HISTORY_PATH_RE.test(record.path||'')||byPath.has(record.path))fail();byPath.set(record.path,record.data);}
 for(const ref of history.archives){const filename=staffHistoryPath(ref.id);if(!byPath.has(filename))fail('A referenced employee history chunk is missing.');const archive=validateStaffHistoryArchive(byPath.get(filename));if(!equal(ref,staffHistoryReference(archive)))fail('Earlier employee history does not match its committed manifest.');addStaffHistoryToIndex(index,archive.payload);records.set(ref.id,archive.wrapper);}
 const logical=validateStaffLogicalState(state,index);return {history,index,shifts:logical.shifts,records,counts:{...index.counts},archivedBytes:history.archives.reduce((sum,row)=>sum+row.bytes,0),logicalBytes:history.archives.reduce((sum,row)=>sum+row.logicalBytes,0)};
}
export function staffHistoryRolloverNeeded(state){return ['audit','requests','shifts'].some(key=>state[key].length>=STAFF_CAPACITY_LIMITS[key]*STAFF_HISTORY_ROLLOVER_RATIO)||Buffer.byteLength(JSON.stringify(state))>=MAX_STAFF_BYTES*STAFF_HISTORY_ROLLOVER_RATIO;}
export function staffHistoryArchiveEligible(state,{bytes=Buffer.byteLength(JSON.stringify(state))}={}){return state.audit.length>STAFF_HISTORY_ACTIVE_KEEP.audit||state.requests.length>STAFF_HISTORY_ACTIVE_KEEP.requests||state.shifts.filter(shift=>shift.endedAt!==null).length>STAFF_HISTORY_ACTIVE_KEEP.shifts||bytes>=MAX_STAFF_BYTES*STAFF_HISTORY_ROLLOVER_RATIO&&(state.audit.length>0||state.requests.length>0||state.shifts.some(shift=>shift.endedAt!==null));}
export function prepareStaffHistoryRollover(state,{force=false,now=Date.now,idFactory=randomUUID}={}){
 if(!force&&!staffHistoryRolloverNeeded(state))return null;
 const stateBytes=Buffer.byteLength(JSON.stringify(state)),bytePressure=stateBytes>=MAX_STAFF_BYTES*STAFF_HISTORY_ROLLOVER_RATIO;
 if(force&&!staffHistoryArchiveEligible(state,{bytes:stateBytes}))return null;
 const next=copy(state),history=validateStaffHistoryManifest(state.history),moved={audit:[],requests:[],shifts:[]};
 // The owner action appends its own audit and retry record after preparation.
 // Keep their slots free so a completed archive does not offer itself forever.
 for(const key of ['audit','requests']){const keep=STAFF_HISTORY_ACTIVE_KEEP[key]-(force?1:0),count=Math.max(0,next[key].length-keep);moved[key]=next[key].splice(0,count);}
 const closed=next.shifts.filter(shift=>shift.endedAt!==null),keep=new Set(closed.slice(-STAFF_HISTORY_ACTIVE_KEEP.shifts).map(shift=>shift.id));moved.shifts=next.shifts.filter(shift=>shift.endedAt!==null&&!keep.has(shift.id));const movedIds=new Set(moved.shifts.map(shift=>shift.id));next.shifts=next.shifts.filter(shift=>!movedIds.has(shift.id));
 // Long, valid correction histories can fill the byte budget well before the
 // record-count targets. Keep open work, but move extra earlier closed records
 // until there is useful working headroom. Estimate removals without repeatedly
 // serializing a nearly-full state for every record.
 if(bytePressure){let workingBytes=Buffer.byteLength(JSON.stringify(next));const target=MAX_STAFF_BYTES*.7,extraClosed=new Set();for(const shift of next.shifts){if(workingBytes<=target)break;if(shift.endedAt===null)continue;moved.shifts.push(shift);extraClosed.add(shift.id);workingBytes-=Buffer.byteLength(JSON.stringify(shift))+1;}next.shifts=next.shifts.filter(shift=>!extraClosed.has(shift.id));for(const key of ['audit','requests']){let count=0;while(count<next[key].length&&workingBytes>target){workingBytes-=Buffer.byteLength(JSON.stringify(next[key][count]))+1;count++;}if(count)moved[key].push(...next[key].splice(0,count));}if(workingBytes>=MAX_STAFF_BYTES*STAFF_HISTORY_ROLLOVER_RATIO)fail('Working employee records cannot make enough room safely. Open shifts and current staff identities stay in working records. Keep a full backup and ask for a capacity review.','STAFF_HISTORY_CAPACITY');}
 if(!Object.values(moved).some(rows=>rows.length))return null;
 const archives=[],targetBytes=4*1024*1024;let batch={audit:[],requests:[],shifts:[]},estimated=40,sequence=history.archives.length,previousHash=history.archives.at(-1)?.sha256||null;
 const flush=()=>{if(!Object.values(batch).some(rows=>rows.length))return;if(sequence>=MAX_STAFF_HISTORY_ARCHIVES)fail('Earlier employee history reached its supported recovery budget. Keep the originals and make a full backup before owner review.','STAFF_HISTORY_CAPACITY');const archive=createStaffHistoryArchive(batch,{id:idFactory(),sequence:++sequence,previousHash,createdAt:now()});archives.push(archive);previousHash=archive.sha256;batch={audit:[],requests:[],shifts:[]};estimated=40;};
 for(const key of ['audit','requests','shifts'])for(const row of moved[key]){const size=Buffer.byteLength(JSON.stringify(staffHistoryCanonical(row)))+1;if(size>MAX_STAFF_HISTORY_LOGICAL_BYTES-100)fail('One employee history record exceeds the supported safe archive chunk size. Keep it for owner review.','STAFF_HISTORY_CAPACITY');if(estimated+size>targetBytes||batch[key].length>=STAFF_CAPACITY_LIMITS[key])flush();batch[key].push(row);estimated+=size;}flush();
 next.history={version:1,revision:history.revision+1,archives:[...history.archives,...archives.map(staffHistoryReference)]};validateStaffHistoryManifest(next.history);
 return {next,archives,movedCounts:Object.fromEntries(Object.entries(moved).map(([key,rows])=>[key,rows.length])),previousHistoryRevision:history.revision};
}
