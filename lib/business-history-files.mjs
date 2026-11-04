import {RECORD_HISTORY_PATH_RE} from './record-history-format.mjs';
import {RECORD_HISTORY_ROOT_PATHS,selectCommittedRecordHistory} from './record-history-business.mjs';
import {validateStaffHistoryManifest,staffHistoryPath,STAFF_HISTORY_PATH_RE,validateStaffHistoryRecords} from './staff-history.mjs';
import {REGISTER_ARCHIVE_PATH_RE,validateRegisterArchiveFamily} from './register-archive.mjs';
import {validateRegisterCheckpoint} from './register-history.mjs';

const CHECKPOINT='register/checkpoint.protected.json',STAFF='staff/state.protected.json';
const EVENT=/^register\/events\/([a-f0-9-]{36})\.protected\.json$/;
const fail=()=>{throw Object.assign(new Error('Earlier history is incomplete or changed. Keep the originals and ask the owner to review recovery.'),{code:'BUSINESS_HISTORY_INVALID',status:409});};

/** Select only a committed pointer graph. Prepared blobs and retained raw copies
 * stay on disk; they never consume the portable-record budget or become a delta.
 * The caller checks every directory for links before passing its inventory. */
export async function selectCommittedHistoryFiles({files,loadEntry,verifyRetainedEvent}={}){
 if(!Array.isArray(files)||typeof loadEntry!=='function')throw TypeError('A checked record inventory and reader are required.');
 const byPath=new Map(files.map(file=>[file.path,file]));if(byPath.size!==files.length)fail();
 const load=async name=>{const file=byPath.get(name);if(!file)fail();const entry=await loadEntry(file);if(entry?.path!==name||!entry.data)fail();return entry;};
 const staff=byPath.has(STAFF)?(await load(STAFF)).data:null;
 const staffPaths=new Set(validateStaffHistoryManifest(staff?.history).archives.map(ref=>staffHistoryPath(ref.id)));
 const staffArchives=[];for(const name of staffPaths)staffArchives.push(await load(name));
 if(staff)validateStaffHistoryRecords({state:staff,archives:staffArchives});else if(staffPaths.size)fail();
 const checkpoint=byPath.has(CHECKPOINT)?(await load(CHECKPOINT)).data:null;
 if(checkpoint)validateRegisterCheckpoint(checkpoint);
 const registerPaths=new Set(checkpoint?.version===3?checkpoint.archives.map(ref=>'register/history/'+ref.id+'.protected.json'):[]);
 const registerArchives=[];for(const name of registerPaths)registerArchives.push(await load(name));
 const family=validateRegisterArchiveFamily({checkpoint,archives:registerArchives});
 const ordinary=[];for(const name of RECORD_HISTORY_ROOT_PATHS)if(byPath.has(name))ordinary.push(await load(name));const recordHistory=await selectCommittedRecordHistory({entries:ordinary,loadEntry:load});
 const selected=[];
 for(const file of files){
  if(RECORD_HISTORY_PATH_RE.test(file.path)&&!recordHistory.paths.has(file.path))continue;
  if(STAFF_HISTORY_PATH_RE.test(file.path)&&!staffPaths.has(file.path)||REGISTER_ARCHIVE_PATH_RE.test(file.path)&&!registerPaths.has(file.path))continue;
  const match=file.path.match(EVENT),earlier=match&&family.byId.get(match[1]);
  if(earlier){if(typeof verifyRetainedEvent==='function')await verifyRetainedEvent(file,earlier);continue;}
  selected.push(file);
 }
 return {files:selected,checkpoint,staff,registerArchives,staffArchives};
}
