// Read-only diagnostic DTOs. Export is an independent whitelist, never a dump
// of source records, exception bodies, printer documents or local configuration.
import {randomUUID} from 'node:crypto';
import {CAPACITY_FAMILIES} from './capacity-registry.mjs';
import {REGISTER_MAPS,MAX_CATALOG_ITEMS} from './register.mjs';
import {MAX_REGISTER_DERIVED_STATE_BYTES,MAX_REGISTER_HISTORY_EVENTS} from './register-history.mjs';
import {REGISTER_ARCHIVE_LIMITS} from './register-archive.mjs';
import {STAFF_CAPACITY_LIMITS} from './staff-capacity.mjs';
import {RECORD_HISTORY_LIMITS} from './record-history-format.mjs';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const n=value=>Number.isSafeInteger(value)&&value>=0?value:null;
const stamp=(value,now)=>n(value)!==null&&value>0&&value<=now?value:null;
const safeName=value=>typeof value==='string'?value.replace(/[\u0000-\u001f\u007f]/g,'').slice(0,80):'';
const roles=new Set(['main','register','backup','witness','standalone']);
const kinds=new Set(['scanner','zebra','receipt','drawer','scale']);
const actions=Object.freeze({
 connections:{label:'Check register connections',tool:'network'},
 capacity:{label:'Review saved history & space',tool:'savedHistory'},
 backups:{label:'Check backups and recovery',tool:'backups'},
 devices:{label:'Check this register’s equipment',tool:'devices'},
 shipments:{label:'Check original saved shipments',tool:'history'},
 cash:{label:'Check saved drawer counts',tool:'register'},
 credits:{label:'Review carrier bill adjustments',tool:'carrierBilling'},
 overdue:{label:'Review saved follow-up work',tool:'operations'}
});
const exceptionKinds=Object.freeze({paid_shipping:{title:'Paid shipping still needs its saved result',action:'shipments'},cash_difference:{title:'A saved drawer count has a difference',action:'cash'},carrier_credit:{title:'A carrier bill has unmatched credits',action:'credits'},overdue:{title:'Saved follow-up work is overdue',action:'overdue'}});
const MiB=1024*1024;
const families=new Map(CAPACITY_FAMILIES.map(f=>[f.id,{...f,fields:{...f.fields}}]));
const special=(id,title,byteLimit,fields={},scope='shared-business')=>families.set(id,{id,title,byteLimit,fields,scope});
special('register','Sales, refunds and stock ledger',MAX_REGISTER_DERIVED_STATE_BYTES,{events:MAX_REGISTER_HISTORY_EVENTS,catalog:MAX_CATALOG_ITEMS,...Object.fromEntries(REGISTER_MAPS.flatMap(key=>[[key,key==='catalogIdentifierEvents'?6000:['actionApprovalGrants','actionApprovalUses'].includes(key)?5000:null],[key+'.bytes',null]]))});
special('staff','Employees and time records',STAFF_CAPACITY_LIMITS.bytes,Object.fromEntries(Object.entries(STAFF_CAPACITY_LIMITS).filter(([key])=>key!=='bytes')));
special('imported-labels','Imported return and shipping labels',48*MiB,{records:1000});
special('mailbox-forms','Mailbox form originals',32*MiB,{records:1000});
special('shipments','Shipment originals',null,{records:null});
special('shipment-index','Saved shipment index',8*MiB,{records:null});
special('reports','Saved shipment reports',null,{records:null});
for(const name of ['owner-security','owner-security-restores','recovery-evidence','commissioning'])special('history-'+name,'Earlier '+name.replaceAll('-',' ')+' history',RECORD_HISTORY_LIMITS.totalWrapperBytes,{groups:RECORD_HISTORY_LIMITS.blocks,logical:RECORD_HISTORY_LIMITS.totalClearBytes});
special('staff-history','Earlier employee history',32*MiB,{groups:128,logical:128*MiB});
special('register-history','Earlier register actions',REGISTER_ARCHIVE_LIMITS.totalCompressedBytes,{groups:REGISTER_ARCHIVE_LIMITS.blocks,logical:REGISTER_ARCHIVE_LIMITS.totalClearBytes});
special('portable','Complete recovery and spare-register copy',64*MiB,{records:100000},'shared-recovery-budget');
const availability=new Set(['measured','not_created','not_measured_on_this_hub','unavailable','not_measured']);
function capacityRows(input){const result=[],seen=new Set();for(const source of (Array.isArray(input?.rows)?input.rows:[]).slice(0,128)){
 const definition=families.get(source.id);if(!definition||seen.has(source.id))continue;seen.add(source.id);
 const metrics=[],keys=new Set();for(const m of (Array.isArray(source.metrics)?source.metrics:[]).slice(0,100)){
  const key=m.id===definition.id+'.bytes'?'bytes':typeof m.id==='string'&&m.id.startsWith(definition.id+'.')?m.id.slice(definition.id.length+1):null;
  if(keys.has(key)||key!=='bytes'&&!Object.hasOwn(definition.fields,key))continue;keys.add(key);
  metrics.push({key,value:source.availability==='measured'?n(m.value):null,limit:n(key==='bytes'?definition.byteLimit:definition.fields[key]),unit:key==='bytes'||key.endsWith('.bytes')||key==='logical'?'bytes':'records'});
 }
 const measured=source.availability==='measured',status=!measured||metrics.every(m=>m.value===null)?'not_measured':metrics.some(m=>m.limit>0&&m.value!==null&&m.value>=m.limit*.95)?'review':metrics.some(m=>m.limit>0&&m.value!==null&&m.value>=m.limit*.8)?'attention':'ready';
 result.push({id:definition.id,title:definition.title,scope:definition.scope,status,measured,availability:availability.has(source.availability)?source.availability:'not_measured',metrics});
 }return result;}
function queueCounts(input){const result={available:input?.available===true};for(const key of ['queued','unknown','failed','paused','printing'])result[key]=result.available?n(input[key]):null;return result;}
export function buildSupportHealth(input={}, {now=Date.now()}={}){
 if(!Number.isSafeInteger(now)||now<=0)throw TypeError('A real diagnostic timestamp is required.');
 const stations=[],stationInput=Array.isArray(input.stations)?input.stations:[];for(const [index,s]of stationInput.slice(0,50).entries())stations.push({alias:'Register '+(index+1),name:safeName(s.name)||'Unnamed register',role:roles.has(s.role)?s.role:'register',available:s.available===true,observedAt:stamp(s.observedAt,now),local:s.local===true,queue:queueCounts(s.queue)});
 const devices=[];for(const d of (Array.isArray(input.devices)?input.devices:[]).slice(0,10))if(kinds.has(d.kind))devices.push({kind:d.kind,configured:d.configured===true,matchingSavedTest:d.matchingSavedTest===true,testedAt:stamp(d.testedAt,now),dpi:[203,300].includes(d.dpi)?d.dpi:null,scope:'this_register',connectionMeasured:false});
 const backup={available:input.backup?.available===true,configured:input.backup?.configured===true,savedAt:stamp(input.backup?.savedAt,now),recoveryTestedAt:stamp(input.backup?.recoveryTestedAt,now),restoreReviewRequired:input.backup?.restoreReviewRequired===true};
 const report={format:'shipsimple-owner-health-v1',reportId:randomUUID(),checkedAt:now,release:{version:/^\d+\.\d+\.\d+$/.test(input.release?.version||'')?input.release.version:null,build:/^[a-f0-9]{64}$/.test(input.release?.build||'')?input.release.build:null},stations,devices,backup,capacity:{available:input.capacity?.available===true,rows:capacityRows(input.capacity)},exceptions:[],issues:[],coverage:{physicalDevicesMeasured:false,externalAccountsChecked:false,automaticRemediation:false}};
 const issue=(code,title,action,count=null,stationAlias=null)=>report.issues.push({code,title,count,stationAlias,action:{...actions[action]}});
 if(stations.length===0||stations.some(s=>!s.available||s.observedAt===null||now-s.observedAt>60000))issue('connections_unmeasured','Some register connections were not measured','connections');
 if(!report.capacity.available||!report.capacity.rows.length||report.capacity.rows.every(row=>row.status==='not_measured'))issue('capacity_unavailable','Saved record space could not be measured','capacity');
 else if(report.capacity.rows.some(r=>['attention','review'].includes(r.status)))issue('capacity_review','Saved record space needs review','capacity');
 if(!backup.available||!backup.configured||backup.savedAt===null)issue('backup_unconfirmed','A recent saved backup is not confirmed','backups');
 else if(now-backup.savedAt>24*60*60*1000)issue('backup_old','The most recent saved backup is over a day old','backups');
 if(backup.restoreReviewRequired)issue('restore_review','Restored records still need owner review','backups');
 if(!devices.length||devices.some(d=>!d.configured||!d.matchingSavedTest||d.testedAt===null))issue('equipment_review','Some equipment has no matching saved test','devices');
 for(const s of stations){const q=s.queue;if(q.available&&[q.unknown,q.failed,q.paused].some(v=>v>0))issue('queue_review','A saved printer result needs checking','devices',null,s.alias);}
 for(const [kind,definition]of Object.entries(exceptionKinds)){const source=input.exceptions?.[kind],count=source?.available===true?n(source.count):null,refs=(Array.isArray(source?.references)?source.references:[]).filter(id=>typeof id==='string'&&UUID.test(id)).slice(0,20);report.exceptions.push({kind,title:definition.title,available:source?.available===true&&count!==null,count,referenceIds:refs,action:{...actions[definition.action]}});if(count===null)issue('unavailable_'+kind,'This saved-work check could not be completed',definition.action);if(count>0)issue('exception_'+kind,definition.title,definition.action,count);}
 return report;
}
export function exportSupportHealth(report){
 // Rebuild even our own report. A future local field must never become an
 // accidental exported credential, address, employee name or label document.
 const capacity={available:report?.capacity?.available===true,rows:(report?.capacity?.rows||[]).map(row=>({id:row.id,availability:row.availability||(row.measured?'measured':'not_measured'),metrics:(row.metrics||[]).map(m=>({id:row.id+'.'+m.key,value:m.value}))}))};
 const data=buildSupportHealth({release:report?.release,stations:(report?.stations||[]).map(s=>({...s,name:s.alias})),devices:report?.devices,backup:report?.backup,capacity,exceptions:Object.fromEntries((report?.exceptions||[]).map(e=>[e.kind,{available:e.available,count:e.count}]))},{now:report?.checkedAt});
 return {format:'shipsimple-support-summary-v1',reportId:UUID.test(report.reportId||'')?report.reportId:null,checkedAt:data.checkedAt,release:data.release,stations:data.stations.map(({name,...s})=>s),devices:data.devices,backup:data.backup,capacity:data.capacity,exceptions:data.exceptions.map(({referenceIds,...e})=>e),issues:data.issues,coverage:data.coverage,privacy:{customerRecordsIncluded:false,employeeNamesIncluded:false,stationNamesIncluded:false,printerDocumentsIncluded:false,credentialsIncluded:false,originalRequestIdsIncluded:false}};
}
