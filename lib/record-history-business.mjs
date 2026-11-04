import {RECORD_HISTORY_PATH_RE,recordHistoryPath,validateRecordHistoryManifest,validateRecordHistoryBlock,validateRecordHistoryFamily,historyFail,recordHistoryHash} from './record-history-format.mjs';
import {validateOwnerSecurityAuditRow,validateOwnerSecurityArchiveLinks,validateOwnerSecurityRestoreHistory} from './owner-security-format.mjs';
import {validateRecoveryEvidenceState} from './recovery-evidence.mjs';
import {validateCommissioningRecord} from './commissioning.mjs';

const copy=value=>structuredClone(value);
export const RECORD_HISTORY_ROOT_PATHS=Object.freeze(['settings.protected.json','recovery-evidence/state.protected.json','commissioning/state.protected.json']);
const validators={
 'owner-security':validateOwnerSecurityAuditRow,
 'owner-security-restores':row=>validateOwnerSecurityRestoreHistory({version:1,records:[row]}),
 'recovery-evidence':row=>validateRecoveryEvidenceState({version:1,records:[row]}),
 commissioning:validateCommissioningRecord
};
const rowsUnique=rows=>{const ids=new Set(),requests=new Set();for(const row of rows){if(ids.has(row.id)||row.requestId&&requests.has(row.requestId))historyFail();ids.add(row.id);if(row.requestId)requests.add(row.requestId);}};
function passiveRoot(row){return row.sourceHistory?{family:'owner-security',manifest:row.sourceHistory,hot:row.sourceAudit,role:'passive-owner'}:null;}
function roots(entries){
 const data=entries.find(row=>row.path==='settings.protected.json')?.data,evidence=entries.find(row=>row.path==='recovery-evidence/state.protected.json')?.data,trial=entries.find(row=>row.path==='commissioning/state.protected.json')?.data,result=[];
 if(data?.ownerSecurity?.history)result.push({family:'owner-security',manifest:data.ownerSecurity.history,hot:data.ownerSecurity.audit,role:'active-owner'});
 if(data?.ownerSecurityRestores?.history)result.push({family:'owner-security-restores',manifest:data.ownerSecurityRestores.history,hot:data.ownerSecurityRestores.records,role:'owner-restores'});
 for(const row of data?.ownerSecurityRestores?.records||[]){const reference=passiveRoot(row);if(reference)result.push(reference);}
 if(evidence?.history)result.push({family:'recovery-evidence',manifest:evidence.history,hot:evidence.records,role:'recovery'});
 if(trial?.history)result.push({family:'commissioning',manifest:trial.history,hot:trial.records,profileBases:trial.profileBases,role:'commissioning'});
 return result;
}
const rootKey=root=>root.family+':'+recordHistoryHash({manifest:root.manifest,hot:root.hot||[],profileBases:root.profileBases||[]})+':'+root.role;
function validateLogical(root,archived,settings){
 const all=[...archived,...(root.hot||[])];rowsUnique(all);
 if(root.role==='active-owner')validateOwnerSecurityArchiveLinks(settings,archived);
 if(root.role==='passive-owner')validateOwnerSecurityArchiveLinks({ownerSecurity:{audit:root.hot||[]}},archived);
 if(root.role==='commissioning'){
  const profiles=new Map();for(const row of all)if(row.kind==='profile'){const key=row.station.id+':'+row.profileKind,revisions=profiles.get(key)||new Set();if(revisions.has(row.profileRevision))historyFail();revisions.add(row.profileRevision);profiles.set(key,revisions);}
  for(const values of profiles.values()){const maximum=Math.max(...values);if(values.size!==maximum)historyFail();}
  const expected=new Map();for(const row of archived)if(row.kind==='profile'){const key=row.station.id+':'+row.profileKind;expected.set(key,Math.max(expected.get(key)||0,row.profileRevision));}const actual=new Map((root.profileBases||[]).map(row=>[row.stationId+':'+row.profileKind,row.revision]));if(JSON.stringify([...expected].sort())!==JSON.stringify([...actual].sort()))historyFail();
 }
 return all;
}

/** Validate only the graph reachable from current protected commit pointers.
 * Passive source credentials remain evidence; only the active owner root serves retries. */
export function validateBusinessRecordHistoryEntries(entries){
 if(!Array.isArray(entries))historyFail();const byPath=new Map(entries.map(row=>[row.path,row]));if(byPath.size!==entries.length)historyFail();const queue=roots(entries),seen=new Set(),used=new Set(),families=[],settings=byPath.get('settings.protected.json')?.data;
 for(let index=0;index<queue.length;index++){
  if(index>10000)historyFail();const root=queue[index],key=rootKey(root);if(seen.has(key))continue;seen.add(key);const manifest=validateRecordHistoryManifest(root.manifest,root.family),blocks=manifest.archives.map(reference=>{const name=recordHistoryPath(root.family,reference.id),entry=byPath.get(name);if(!entry)historyFail('RECORD_HISTORY_MISSING','A referenced earlier-history group is missing. Keep the complete originals.',503);used.add(name);return entry;});
  const checked=validateRecordHistoryFamily({family:root.family,manifest,blocks,validateRecord:validators[root.family]}),all=validateLogical(root,checked.records,settings);families.push({...root,manifest,archived:checked.records,records:all});
  if(root.role==='owner-restores')for(const row of all){const reference=passiveRoot(row);if(reference)queue.push(reference);}
 }
 for(const entry of entries)if(RECORD_HISTORY_PATH_RE.test(entry.path)&&!used.has(entry.path))historyFail('RECORD_HISTORY_UNCOMMITTED','The portable file includes an earlier-history group without its committed pointer.');
 return {paths:used,families};
}

/** The source inventory may contain retained prepared blobs. Do not read them:
 * a checked pointer graph chooses exactly which ones belong in backup/continuity. */
export async function selectCommittedRecordHistory({entries=[],loadEntry,authorizeNow=()=>{}}={}){
 if(typeof loadEntry!=='function')throw TypeError('Earlier-history selection needs a checked source reader.');
 const collected=copy(entries),byPath=new Map(collected.map(row=>[row.path,row])),queue=roots(collected),seen=new Set();
 const guard=()=>{const result=authorizeNow();if(result===false||result?.then){result?.catch?.(()=>{});historyFail('RECORD_HISTORY_ACCESS_ENDED','Access changed before earlier history could be checked.',401);}};
 for(let index=0;index<queue.length;index++){
  if(index>10000)historyFail();guard();const root=queue[index],key=rootKey(root);if(seen.has(key))continue;seen.add(key);const manifest=validateRecordHistoryManifest(root.manifest,root.family),records=[];
  for(const reference of manifest.archives){const name=recordHistoryPath(root.family,reference.id);let entry=byPath.get(name);if(!entry){entry=await loadEntry(name);guard();if(entry?.path!==name||!entry.data)historyFail();byPath.set(name,entry);collected.push(entry);if(byPath.size>100000)historyFail();}records.push(...validateRecordHistoryBlock(entry.data,{family:root.family,reference,validateRecord:validators[root.family]}));}
  if(root.role==='owner-restores')for(const row of [...records,...(root.hot||[])]){const reference=passiveRoot(row);if(reference)queue.push(reference);}
 }
 guard();return validateBusinessRecordHistoryEntries(collected);
}
