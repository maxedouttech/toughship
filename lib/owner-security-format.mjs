import {STAFF_ROLES} from '../dist/staff-policy-core.mjs';
import {createHash,randomUUID} from 'node:crypto';
import {validateRecordHistoryManifest} from './record-history-format.mjs';
export const OWNER_SECURITY_RESTORE_LIMITS=Object.freeze({groups:8,bytes:512*1024});
export const OWNER_SECURITY_LIMITS=Object.freeze({audit:256,requests:256,pendingMs:15*60000});
export const OWNER_SECURITY_HISTORY_KEEP=32;
export const OWNER_SECURITY_EMERGENCY_ROWS=8;
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value),uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/,hash=/^scrypt-v1\$[a-f0-9]{32}\$[a-f0-9]{64}$/;
const invalid=()=>{throw Object.assign(Error('Owner access records could not be checked. Your original records are kept.'),{name:'SecurityError',code:'owner_security_invalid',status:409});};
const keys=(value,allowed,required=allowed)=>{if(!object(value)||Object.keys(value).some(key=>!allowed.includes(key))||required.some(key=>!Object.hasOwn(value,key)))invalid();};
const stamp=value=>{if(!Number.isSafeInteger(value)||value<0||value>8640000000000000)invalid();};
export const ownerCredentialEpoch=data=>data.ownerSecurity?.epoch||'legacy:'+createHash('sha256').update(String(data.managerPinHash||'')).digest('hex');
// Public freshness marker only. Never use this value to authorize an action or
// expose the private hash-derived legacy authorization epoch.
export function publicOwnerCredentialEpoch(data){if(data.ownerSecurity===undefined)return null;const value=data.ownerSecurity?.epoch;if(typeof value!=='string'||!uuid.test(value))invalid();return value;}
export function initialOwnerSecurity(time){return {version:1,storeId:randomUUID(),epoch:randomUUID(),revision:1,recovery:null,pendingRecovery:null,audit:[],requests:[],createdAt:time};}

function auditRows(rows){if(!Array.isArray(rows)||rows.length>OWNER_SECURITY_LIMITS.audit)invalid();const seen=new Set();for(const row of rows){keys(row,['id','action','at','previousEpoch','epoch','stationId','stationName','staffId','staffName','staffRole','recoveryId'],['id','action','at','previousEpoch','epoch','stationId','stationName','staffId','staffName','staffRole','recoveryId']);if(!uuid.test(row.id)||seen.has(row.id)||!['setup','rotate','recovery-prepared','recovery-enrolled','recovered','restored','history-protected'].includes(row.action)||typeof row.previousEpoch!=='string'||!(/^(?:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}|legacy:[a-f0-9]{64})$/).test(row.previousEpoch)||!uuid.test(row.epoch)||!uuid.test(row.stationId)||typeof row.stationName!=='string'||row.stationName.length>40||/[\u0000-\u001f\u007f<>]/.test(row.stationName)||row.staffId!==null&&!uuid.test(row.staffId)||row.recoveryId!==null&&!uuid.test(row.recoveryId)||row.staffId===null&&(row.staffName!==null||row.staffRole!==null)||row.staffId!==null&&(typeof row.staffName!=='string'||row.staffName.length>100||/[\u0000-\u001f\u007f<>]/.test(row.staffName)||!STAFF_ROLES.includes(row.staffRole)))invalid();if(['recovery-prepared','recovery-enrolled','recovered'].includes(row.action)?row.recoveryId===null:row.recoveryId!==null)invalid();seen.add(row.id);stamp(row.at);}}
export function validateOwnerSecurityAuditRow(row){auditRows([row]);return row;}
export function ownerSecurityHistoryManifests(data){const rows=[];if(data.ownerSecurity?.history)rows.push(data.ownerSecurity.history);for(const entry of data.ownerSecurityRestores?.records||[])if(entry.sourceHistory)rows.push(entry.sourceHistory);return rows;}
export function validateOwnerSecurityArchiveLinks(data,records){const ids=new Set();for(const row of [...records,...(data.ownerSecurity?.audit||[])]){validateOwnerSecurityAuditRow(row);if(ids.has(row.id))invalid();ids.add(row.id);}return true;}
export function validateOwnerSecurity(data){
 validateOwnerSecurityRestoreHistory(data.ownerSecurityRestores);
 if(data.ownerSecurity===undefined)return true;
 const s=data.ownerSecurity;keys(s,['version','storeId','epoch','revision','recovery','pendingRecovery','audit','requests','createdAt','history'],['version','storeId','epoch','revision','recovery','pendingRecovery','audit','requests','createdAt']);if(s.version!==1||!uuid.test(s.storeId)||!uuid.test(s.epoch)||!Number.isSafeInteger(s.revision)||s.revision<1||!hash.test(data.managerPinHash||''))invalid();stamp(s.createdAt);validateRecordHistoryManifest(s.history,'owner-security');
 for(const name of ['audit','requests'])auditRows(s[name]);
 const audit=new Map(s.audit.map(row=>[row.id,JSON.stringify(row)]));if(s.requests.some(row=>audit.get(row.id)!==JSON.stringify(row))||s.requests.length!==s.audit.length)invalid();
 if(s.recovery!==null){const r=s.recovery;keys(r,['id','hash','createdAt','confirmedAt']);if(!uuid.test(r.id)||!hash.test(r.hash))invalid();stamp(r.createdAt);stamp(r.confirmedAt);if(r.confirmedAt<r.createdAt||!s.audit.some(row=>row.action==='recovery-enrolled'&&row.recoveryId===r.id))invalid();}
 if(s.pendingRecovery!==null){const r=s.pendingRecovery;keys(r,['id','hash','createdAt','expiresAt','epoch']);if(!uuid.test(r.id)||!hash.test(r.hash)||r.epoch!==s.epoch)invalid();stamp(r.createdAt);stamp(r.expiresAt);if(r.expiresAt<=r.createdAt||!s.audit.some(row=>row.action==='recovery-prepared'&&row.recoveryId===r.id))invalid();}
 return true;
}
export function restoredOwnerCredentials(source,target,time){
 validateOwnerSecurity(source);validateOwnerSecurity(target);
 // A backup proves custody of records. It must not reinstate a superseded
 // credential or revive a recovery key which was already consumed afterward.
 if(target.managerPinHash){return {managerPinHash:target.managerPinHash,managerAuth:structuredClone(target.managerAuth||{failedAttempts:0,lockedUntil:0}),...(target.ownerSecurity?{ownerSecurity:structuredClone(target.ownerSecurity)}:{ownerSecurity:undefined})};}
 if(!source.managerPinHash)return {managerPinHash:null,managerAuth:{failedAttempts:0,lockedUntil:0},ownerSecurity:undefined};
 // Legacy direct/service restore has no configured target credential. Preserve
 // its documented backup-PIN behavior; a new epoch revokes snapshot approvals.
 const security=source.ownerSecurity?structuredClone(source.ownerSecurity):undefined;if(security){security.epoch=randomUUID();security.revision++;security.pendingRecovery=null;security.recovery=null;}
 return {managerPinHash:source.managerPinHash,managerAuth:{failedAttempts:0,lockedUntil:0},ownerSecurity:security};
}

const canonical=value=>Array.isArray(value)?value.map(canonical):object(value)?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
const digest=value=>createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
export function validateOwnerSecurityRestoreHistory(value){
 if(value===undefined)return true;keys(value,['version','records','history'],['version','records']);validateRecordHistoryManifest(value.history,'owner-security-restores');if(value.version!==1||!Array.isArray(value.records)||value.records.length>OWNER_SECURITY_RESTORE_LIMITS.groups||Buffer.byteLength(JSON.stringify(value))>OWNER_SECURITY_RESTORE_LIMITS.bytes)invalid();const ids=new Set();
 for(const row of value.records){keys(row,['id','sourceBackupSha256','sourceSecuritySha256','sourceBackupAt','sourceStoreId','sourceAudit','restoredAt','policy','sourceHistory'],['id','sourceBackupSha256','sourceSecuritySha256','sourceBackupAt','sourceStoreId','sourceAudit','restoredAt','policy']);if(!uuid.test(row.id)||ids.has(row.id)||!/^[a-f0-9]{64}$/.test(row.sourceBackupSha256)||!/^[a-f0-9]{64}$/.test(row.sourceSecuritySha256)||row.sourceStoreId!==null&&!uuid.test(row.sourceStoreId)||!['target-preserved','legacy-backup-owner'].includes(row.policy))invalid();ids.add(row.id);stamp(row.sourceBackupAt);stamp(row.restoredAt);auditRows(row.sourceAudit);validateRecordHistoryManifest(row.sourceHistory,'owner-security');}
 return true;
}
export function ownerSecurityRestoreHistory({source,target,backupSha256,sourceBackupAt,restoreId,time,sourceRecords=source.ownerSecurityRestores?.records||[],targetRecords=target.ownerSecurityRestores?.records||[],prepare=false}){
 validateOwnerSecurity(source);validateOwnerSecurity(target);const records=new Map();for(const row of [...targetRecords,...sourceRecords]){const prior=records.get(row.id);if(prior&&digest(prior)!==digest(row))invalid();records.set(row.id,structuredClone(row));}
 const row={id:restoreId,sourceBackupSha256:backupSha256,sourceSecuritySha256:digest({managerPinHash:source.managerPinHash??null,ownerSecurity:source.ownerSecurity??null}),sourceBackupAt,sourceStoreId:source.ownerSecurity?.storeId??null,sourceAudit:structuredClone(source.ownerSecurity?.audit||[]),...(source.ownerSecurity?.history?{sourceHistory:structuredClone(source.ownerSecurity.history)}:{}),restoredAt:time,policy:target.managerPinHash?'target-preserved':'legacy-backup-owner'};if(records.has(row.id))invalid();records.set(row.id,row);const history={version:1,records:[...records.values()]};
 if(prepare)return history;
 if(history.records.length>OWNER_SECURITY_RESTORE_LIMITS.groups||Buffer.byteLength(JSON.stringify(history))>OWNER_SECURITY_RESTORE_LIMITS.bytes)throw Object.assign(Error('Earlier owner-access recovery history reached its supported space. Keep the original backup and current records; ask the setup person to review them before restoring.'),{name:'SecurityError',code:'owner_restore_history_capacity',status:413});validateOwnerSecurityRestoreHistory(history);return history;
}

export function validateOwnerSecurityRestoreRow(row){validateOwnerSecurityRestoreHistory({version:1,records:[row]});return row;}
