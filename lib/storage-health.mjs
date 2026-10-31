// Owner-only, read-only capacity checks. No history or backup is removed.
import {lstat,readdir,realpath,statfs} from 'node:fs/promises';
import path from 'node:path';
import {MAX_REGISTER_HISTORY_EVENTS,MAX_REGISTER_DERIVED_STATE_BYTES} from './register-history.mjs';
import {MAX_BACKUP_BYTES} from './backups.mjs';
const MiB=1024*1024,GiB=1024*MiB,RECORD_LIMIT=64*MiB;
const BACKUP_NAME=/^ShipSimple-[0-9TZ-]+-[a-f0-9-]{36}\.shipbackup$/;
const number=value=>Number.isSafeInteger(value)&&value>=0?value:null;
const bytes=value=>value===null?'not measured':(value/MiB).toFixed(1)+' MB';
const used=(value,limit)=>value===null?'optional':value>=limit*.95?'review':value>=limit*.8?'attention':'ready';

export function buildStorageHealth(input={}){
  const register=input.register||{},backup=input.backup||{},disk=input.disk||{},retention=input.retention||{},actions=number(register.journalActions),derived=number(register.derivedStateBytes),fileBytes=number(backup.fileBytes),recordBytes=number(backup.recordBytes),free=number(disk.freeBytes),items=[];
  const actionLimit=MAX_REGISTER_HISTORY_EVENTS,derivedLimit=MAX_REGISTER_DERIVED_STATE_BYTES;
  items.push({id:'storage-capacity',title:'Saved history capacity',status:used(actions,actionLimit)==='review'||used(derived,derivedLimit)==='review'?'review':used(actions,actionLimit)==='attention'||used(derived,derivedLimit)==='attention'?'attention':actions===null||derived===null?'optional':'ready',detail:actions===null||derived===null?'Capacity has not been measured on this store. Open the installed main PC to check saved history.':`${actions.toLocaleString('en-US')} of ${actionLimit.toLocaleString('en-US')} supported saved actions; ${bytes(derived)} of ${bytes(derivedLimit)} for the working history. ${actions>=actionLimit*.8||derived>=derivedLimit*.8?'Arrange a supported capacity review before the limit is reached. Keep verified full backups; do not delete original receipt history.':'Original receipts and their history are kept. These limits have not been raised or bypassed.'}`});
  const backupStatus=used(fileBytes,MAX_BACKUP_BYTES)==='review'||used(recordBytes,RECORD_LIMIT)==='review'?'review':used(fileBytes,MAX_BACKUP_BYTES)==='attention'||used(recordBytes,RECORD_LIMIT)==='attention'?'attention':fileBytes===null||recordBytes===null?'optional':'ready';
  items.push({id:'backup-capacity',title:'Backup size',status:backupStatus,detail:fileBytes===null||recordBytes===null?'Make a new verified backup to measure its size. Existing backups remain available.':`Latest verified backup: ${bytes(fileBytes)} of ${bytes(MAX_BACKUP_BYTES)} for the encrypted file; ${bytes(recordBytes)} of ${bytes(RECORD_LIMIT)} for its saved record data. ${backupStatus==='ready'?'These are measured backup sizes, not a prediction of future growth.':'Arrange a capacity review and keep a separate checked copy before more records reach the backup limit.'}`});
  items.push({id:'disk-space',title:'Free space on the store PC',status:free===null?'optional':free<256*MiB?'review':free<GiB?'attention':'ready',detail:free===null?'Free disk space could not be measured. Ask the setup person to check the Windows drive. No storage-health guarantee is implied.':`${bytes(free)} is available on the drive holding store records. ${free<GiB?'Free space or move backup copies before the drive fills. Do not remove ShipSimple’s protected records.':'This checks available space only; it does not test the drive or the other registers.'}`});
  const copies=number(retention.fileCount),total=number(retention.totalBytes),many=copies!==null&&(copies>=60||total!==null&&total>=5*GiB);
  items.push({id:'backup-retention',title:'Older backup copies',status:retention.unavailable?'attention':many?'attention':copies===null?'optional':'ready',detail:retention.unavailable?'The backup folder could not be inspected. Reconnect its drive and review backups. Current records and older copies have not been deleted.':copies===null?'Set up the backup folder to check its older copies.':`${copies.toLocaleString('en-US')} encrypted backup ${copies===1?'copy is':'copies are'} in the main backup folder${total===null?'':', using '+bytes(total)}. ${many?'Keep recent verified copies and move older full copies to a separate archive drive, then check that they open.':'Keep a separate verified copy on another drive.'} ShipSimple does not delete backups or original receipt history automatically.`});
  return {version:1,checkedAt:number(input.checkedAt),register:{journalActions:actions,journalActionLimit:actionLimit,derivedStateBytes:derived,derivedStateLimit:derivedLimit},backup:{fileBytes,recordBytes,fileLimit:MAX_BACKUP_BYTES,recordLimit:RECORD_LIMIT},disk:{freeBytes:free,totalBytes:number(disk.totalBytes)},retention:{fileCount:copies,totalBytes:total,unavailable:retention.unavailable===true,automaticDeletion:false,originalHistoryDeletion:false},items};
}

async function inspectCopies(folder){
  if(!folder)return {fileCount:null,totalBytes:null};
  try{const root=path.resolve(folder),info=await lstat(root);if(!info.isDirectory()||info.isSymbolicLink()||path.resolve(await realpath(root)).toLowerCase()!==root.toLowerCase())throw Error();const entries=(await readdir(root,{withFileTypes:true})).filter(entry=>entry.isFile()&&BACKUP_NAME.test(entry.name));if(entries.length>5000)return {fileCount:entries.length,totalBytes:null};let total=0;
    for(let start=0;start<entries.length;start+=32){const rows=await Promise.all(entries.slice(start,start+32).map(entry=>lstat(path.join(root,entry.name))));for(const row of rows){if(!row.isFile()||row.isSymbolicLink()||number(row.size)===null)throw Error();total+=row.size;if(!Number.isSafeInteger(total))throw Error();}}
    return {fileCount:entries.length,totalBytes:total};
  }catch{return {fileCount:null,totalBytes:null,unavailable:true};}
}
export async function getStorageHealth({directory,registerMetrics={},backups={},now=Date.now(),statfsImpl=statfs}={}){
  let disk={};if(directory)try{const info=await statfsImpl(directory,{bigint:true}),free=BigInt(info.bavail)*BigInt(info.bsize),total=BigInt(info.blocks)*BigInt(info.bsize);disk={freeBytes:free<=BigInt(Number.MAX_SAFE_INTEGER)?Number(free):null,totalBytes:total<=BigInt(Number.MAX_SAFE_INTEGER)?Number(total):null};}catch{}
  return buildStorageHealth({checkedAt:now,register:registerMetrics,backup:{fileBytes:backups.lastBackupBytes,recordBytes:backups.lastBackupRecordBytes},disk,retention:await inspectCopies(backups.configured?backups.folder:null)});
}
