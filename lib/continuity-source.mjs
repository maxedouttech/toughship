import {resolveStorageTarget} from './storage-target.mjs';
import path from 'node:path';
import {readdir,readFile,lstat,realpath} from './storage-fs.mjs';
import {decryptProtectedValues} from './store.mjs';
import {readRegisterCheckpoint,createRegisterPortableSeal,validateRegisterHistoryRecords} from './register-history.mjs';
import {selectCommittedHistoryFiles} from './business-history-files.mjs';
import {REGISTER_ARCHIVE_PATH_RE} from './register-archive.mjs';
import {isPortableBusinessRecord,checkPortableBusinessEnvelope,validatePortableBusinessEntries} from './backups.mjs';
import {continuityHash,continuityFail,continuityObject} from './continuity-core.mjs';

export const CONTINUITY_EXTRA_PATHS=Object.freeze(['@continuity/logical-hub','@continuity/print-hub']);
export const continuityEntryHash=entry=>continuityHash({path:entry.path,envelope:entry.envelope,data:entry.data});
export const continuityManifest=entries=>entries.map(entry=>({path:entry.path,sha256:continuityEntryHash(entry)})).sort((a,b)=>a.path.localeCompare(b.path));
// Both inputs are already checked manifests. Index once so a store with many
// original journal records does not compare every old path with every new path.
export function diffContinuityManifests(manifest,baseManifest=[]){const current=new Map(manifest.map(row=>[row.path,row.sha256])),base=new Map(baseManifest.map(row=>[row.path,row.sha256]));return {changedPaths:manifest.filter(row=>base.get(row.path)!==row.sha256).map(row=>row.path),deletedPaths:baseManifest.filter(row=>!current.has(row.path)).map(row=>row.path)};}
export async function validateContinuityExtraEntries(entries,validateExtraRecords){if(!Array.isArray(entries)||entries.length>2||new Set(entries.map(e=>e?.path)).size!==entries.length||entries.some(entry=>!continuityObject(entry)||!CONTINUITY_EXTRA_PATHS.includes(entry.path)||entry.envelope?.format!=='shipsimple-continuity-extra-v1'||!continuityObject(entry.data)))continuityFail('CONTINUITY_EXTRA_INVALID','The shared-store connection or printer recovery records are invalid.');if(entries.length){if(typeof validateExtraRecords!=='function')continuityFail('CONTINUITY_EXTRA_VALIDATOR_REQUIRED','Shared store connections and printer recovery need their own checked validator.',503);await validateExtraRecords(structuredClone(entries));}return entries;}
export function normalizeContinuityCheckpoint(entry){if(entry.path!=='register/checkpoint.protected.json')return entry;return {...entry,data:{...entry.data,entries:entry.data.entries.map(row=>({...row,protectedSha256:row.eventHash}))}};}

/** Source-side cache skips DPAPI decoding for unchanged records. A forced audit
 * is required on startup and before a transfer; stat caching is only a live-process
 * optimization, never the proof used to promote a replica. */
export function createContinuitySource(options={}){
 let {directory}=resolveStorageTarget(options,{name:'Automatic-backup source reader'});
 let {cipher,extraRecords=async()=>[],validateExtraRecords,now=Date.now,auditIntervalMs=30000}=options;

 if(!directory||!cipher)throw TypeError('Continuity capture requires the active business directory and its cipher.');directory=path.resolve(directory);let cache=new Map(),retainedCache=new Map(),lastAudit=0;

 // A capture's second consistency scan may reuse originals only while their
 // complete file identity still matches. Publish the global cache after validation.
 async function scan(force,reuse){
  const actual=await realpath(directory);if(path.resolve(actual).toLowerCase()!==directory.toLowerCase())continuityFail('CONTINUITY_SOURCE_UNSAFE','The store continuity folder cannot use a link or junction.',503);
  const inventory=[];
  async function visit(relative=''){
   const folder=path.join(directory,...relative.split('/').filter(Boolean));
   for(const item of await readdir(folder,{withFileTypes:true})){
    const name=relative?relative+'/'+item.name:item.name,target=path.join(folder,item.name);
    if(item.isSymbolicLink())continuityFail('CONTINUITY_SOURCE_UNSAFE','A linked store record cannot be copied for continuity.',503);
    if(item.isDirectory()){if(name==='register/checkpoint-parts')continue;if(name.split('/').length>4)continuityFail('CONTINUITY_SOURCE_UNSAFE','The protected store has an unexpected folder.');await visit(name);continue;}
    if(!item.isFile()||name==='backup-settings.protected.json')continue;
    if(name.endsWith('.tmp'))continuityFail('CONTINUITY_SOURCE_BUSY','A counter save is still finishing. Wait for the checked spare copy.',503);
    if(!name.endsWith('.protected.json'))continue;
    if(!isPortableBusinessRecord(name))continuityFail('CONTINUITY_RECORD_UNKNOWN','A protected record is missing from the continuity allowlist. Store writes stay paused.',503);
    const info=await lstat(target,{bigint:true}),identity=[info.dev,info.ino,info.size,info.mtimeNs,info.ctimeNs].join(':'),old=reuse?.get(name)||cache.get(name);
    inventory.push(!force&&old?.identity===identity?{...old,path:name,target,info}:{path:name,target,info,identity});
   }
  }
  await visit();
  async function readBytes(file){
   if(!file.bytes){if(file.info.size>34n*1024n*1024n)continuityFail('CONTINUITY_RECORD_TOO_LARGE','A store record exceeds the checked continuity size.',503);file.bytes=await readFile(file.target);if(file.bytes.length>34*1024*1024)continuityFail('CONTINUITY_RECORD_TOO_LARGE','A store record exceeds the checked continuity size.',503);file.hash=continuityHash(file.bytes);const old=cache.get(file.path);if(old?.hash===file.hash){file.entry=old.entry;file.originalCheckpoint=old.originalCheckpoint;}}
  }
  async function loadEntry(file){
   await readBytes(file);if(file.entry)return file.entry;
   let envelope;try{envelope=JSON.parse(file.bytes);checkPortableBusinessEnvelope(file.path,envelope);if(envelope.cipher!==cipher.id)throw Error();}catch{continuityFail('CONTINUITY_RECORD_INVALID','A protected business record could not be opened for the spare copy.',503);}
   if(file.path==='register/checkpoint.protected.json'){
    const checkpoint=await readRegisterCheckpoint({directory:path.join(directory,'register'),cipher,portable:true});file.originalCheckpoint=createRegisterPortableSeal(checkpoint);
    file.entry=normalizeContinuityCheckpoint({path:file.path,envelope:{format:checkpoint.version===3?'shipsimple-register-checkpoint-v3':'shipsimple-register-checkpoint-v2'},data:file.originalCheckpoint});
   }else{const [decoded]=await decryptProtectedValues(cipher,[envelope.ciphertext],{maxBytes:16*1024*1024});file.entry={path:file.path,envelope:{format:envelope.format,...(envelope.kind?{kind:envelope.kind}:{})},data:JSON.parse(decoded)};}
   return file.entry;
  }
  const committed=await selectCommittedHistoryFiles({files:inventory,loadEntry,verifyRetainedEvent:async(file,row)=>{
   const old=retainedCache.get(file.path);if(!force&&old?.identity===file.identity&&old.hash===row.protectedSha256)return;
   await readBytes(file);if(file.hash!==row.protectedSha256)continuityFail('CONTINUITY_RECORD_INVALID','An original register record changed after archiving. Store writes stay paused.',503);retainedCache.set(file.path,{identity:file.identity,hash:file.hash});
  }});
  for(const file of committed.files)await readBytes(file);
  return committed.files.sort((a,b)=>a.path.localeCompare(b.path));
 }

 return {clearCache(){cache.clear();retainedCache.clear();lastAudit=0;},async capture({baseManifest=[],force=false}={}){
  const full=force||now()-lastAudit>=auditIntervalMs||cache.size===0,first=await scan(full),changed=first.filter(file=>!file.entry),ordinary=changed.filter(file=>file.path!=='register/checkpoint.protected.json'),envelopes=[];
  for(const file of ordinary){let envelope;try{envelope=JSON.parse(file.bytes);checkPortableBusinessEnvelope(file.path,envelope);if(envelope.cipher!==cipher.id)throw Error();}catch{continuityFail('CONTINUITY_RECORD_INVALID','A protected business record could not be opened for the spare copy.',503);}envelopes.push(envelope);}
  const decoded=await decryptProtectedValues(cipher,envelopes.map(value=>value.ciphertext),{maxBytes:16*1024*1024});for(const [index,file]of ordinary.entries()){const envelope=envelopes[index];file.entry={path:file.path,envelope:{format:envelope.format,...(envelope.kind?{kind:envelope.kind}:{})},data:JSON.parse(decoded[index])};}
  const cp=first.find(file=>file.path==='register/checkpoint.protected.json');if(cp&&!cp.entry){const checkpoint=await readRegisterCheckpoint({directory:path.join(directory,'register'),cipher,portable:true});cp.originalCheckpoint=createRegisterPortableSeal(checkpoint);cp.entry=normalizeContinuityCheckpoint({path:cp.path,envelope:{format:checkpoint.version===3?'shipsimple-register-checkpoint-v3':'shipsimple-register-checkpoint-v2'},data:cp.originalCheckpoint});}
  const entries=first.map(file=>file.entry);if(cp){validateRegisterHistoryRecords({events:first.filter(file=>file.path.startsWith('register/events/')).map(file=>({path:file.path,data:file.entry.data,protectedSha256:file.hash})),checkpoint:cp.originalCheckpoint,archives:entries.filter(entry=>REGISTER_ARCHIVE_PATH_RE.test(entry.path))});}validatePortableBusinessEntries(entries);
  const rawExtras=await extraRecords(),extras=rawExtras.map(entry=>({path:entry.path,envelope:{format:'shipsimple-continuity-extra-v1'},data:entry.data}));await validateContinuityExtraEntries(extras,validateExtraRecords);const all=[...entries,...extras],manifest=continuityManifest(all),second=await scan(false,new Map(first.map(file=>[file.path,file])));if(JSON.stringify(first.map(f=>[f.path,f.identity]))!==JSON.stringify(second.map(f=>[f.path,f.identity])))continuityFail('CONTINUITY_SOURCE_BUSY','Store records changed during the spare-copy check. Wait before continuing.',503);const difference=diffContinuityManifests(manifest,baseManifest),changedPaths=new Set(difference.changedPaths),manifestHash=continuityHash(manifest),changes=all.filter(entry=>changedPaths.has(entry.path)),deleted=difference.deletedPaths;cache=new Map(first.map(file=>[file.path,file]));if(full)lastAudit=now();return {format:'shipsimple-continuity-delta-v1',baseManifestHash:continuityHash(baseManifest),manifestHash,manifest,changes:structuredClone(changes),deleted};
 }};
}
