import {mkdir,readFile,open,rename,unlink,lstat} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {createWindowsCipher,restrictWindowsDirectory} from './store.mjs';

export const MAX_STATION_PRINT_STATE_BYTES=16*1024*1024;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const copy=value=>structuredClone(value);
export class StationPrintStoreError extends Error{constructor(message='Saved printer work could not be opened. Check this Windows account before printing another copy.'){super(message);this.name='StationPrintStoreError';this.code='STATION_PRINT_STORAGE';this.status=503;this.needsManualCheck=true;}}
function validate(state,kind){
  if(!plain(state)||Object.keys(state).some(key=>!['version','kind','revision','stations','jobs'].includes(key))||state.version!==1||state.kind!==kind||!Number.isSafeInteger(state.revision)||state.revision<0||!plain(state.stations)||!plain(state.jobs)||Object.keys(state.stations).length>50||Object.keys(state.jobs).length>10000)throw new StationPrintStoreError();
  for(const map of [state.stations,state.jobs])for(const[id,value]of Object.entries(map))if(!UUID.test(id)||!plain(value))throw new StationPrintStoreError();
  let json;try{json=JSON.stringify(state);}catch{throw new StationPrintStoreError();}if(Buffer.byteLength(json)>MAX_STATION_PRINT_STATE_BYTES)throw new StationPrintStoreError('Saved printer work is full. Ask the owner to review it before printing more labels.');return state;
}
export function validateStationPrintSnapshot(value,{kind='hub'}={}){return copy(validate(copy(value),kind));}
async function noLink(target){try{if((await lstat(target)).isSymbolicLink())throw new StationPrintStoreError();}catch(error){if(error.code!=='ENOENT')throw error;}}
export async function createStationPrintStore({directory,memory=false,cipher,restrictPermissions=true,kind='hub'}={}){
  if(!['hub','agent'].includes(kind))throw new TypeError('Choose the printer queue or local journal.');
  let state={version:1,kind,revision:0,stations:{},jobs:{}},filename;
  if(!memory){
    if(typeof directory!=='string'||!directory.trim())throw new StationPrintStoreError();directory=path.resolve(directory);await noLink(directory);await mkdir(directory,{recursive:true,mode:0o700});if(restrictPermissions)await restrictWindowsDirectory(directory);filename=path.join(directory,'state.protected.json');await noLink(filename);cipher??=createWindowsCipher({maxBytes:MAX_STATION_PRINT_STATE_BYTES});
    if(!cipher.id||typeof cipher.encrypt!=='function'||typeof cipher.decrypt!=='function')throw new StationPrintStoreError();
    try{const raw=await readFile(filename);if(raw.length>MAX_STATION_PRINT_STATE_BYTES*2)throw new StationPrintStoreError();const envelope=JSON.parse(raw.toString('utf8'));if(envelope.format!=='shipsimple-station-print-v1'||envelope.kind!==kind||envelope.cipher!==cipher.id||typeof envelope.ciphertext!=='string')throw new StationPrintStoreError();state=validate(JSON.parse(await cipher.decrypt(envelope.ciphertext)),kind);}catch(error){if(error.code!=='ENOENT')throw new StationPrintStoreError();}
  }
  let queue=Promise.resolve(),pending=0;
  return {directory,memory,replaceForContinuity(value,{assertWritable}={}){if(typeof assertWritable!=='function')throw new StationPrintStoreError('The checked continuity authority is required before replacing printer recovery records.');const operation=queue.then(async()=>{assertWritable();const next=copy(validate(copy(value),kind));if(!memory){const temporary=path.join(directory,'.continuity-print-'+randomUUID()+'.tmp');let file;try{await noLink(directory);await noLink(filename);const ciphertext=await cipher.encrypt(JSON.stringify(next));assertWritable();file=await open(temporary,'wx',0o600);await file.writeFile(JSON.stringify({format:'shipsimple-station-print-v1',kind,cipher:cipher.id,ciphertext}));await file.sync();await file.close();file=null;assertWritable();await rename(temporary,filename);}finally{await file?.close().catch(()=>{});await unlink(temporary).catch(()=>{});}}assertWritable();state=next;return copy(next);});queue=operation.catch(()=>{});return operation;},read:()=>copy(state),busy:()=>pending>0,async idle(){await queue;},update(mutator){pending++;const operation=queue.then(async()=>{
    const next=copy(state),result=await mutator(next);if(JSON.stringify(next)===JSON.stringify(state))return copy(result);next.revision=state.revision+1;validate(next,kind);
    for(const[id,old]of Object.entries(state.jobs)){const current=next.jobs[id];if(!current)throw new StationPrintStoreError();for(const key of ['operationKey','operation','destination','labelSha256','createdAt'])if(old[key]!==undefined&&JSON.stringify(current[key])!==JSON.stringify(old[key]))throw new StationPrintStoreError();if(current.retailQuantity!==old.retailQuantity||current.job?.retailQuantity!==old.job?.retailQuantity)throw new StationPrintStoreError();}
    if(!memory){const temporary=path.join(directory,'.print-'+randomUUID()+'.tmp');let file;try{await noLink(directory);await noLink(filename);const ciphertext=await cipher.encrypt(JSON.stringify(next)),bytes=JSON.stringify({format:'shipsimple-station-print-v1',kind,cipher:cipher.id,ciphertext});if(Buffer.byteLength(bytes)>MAX_STATION_PRINT_STATE_BYTES*2)throw new StationPrintStoreError();file=await open(temporary,'wx',0o600);await file.writeFile(bytes,'utf8');await file.sync();await file.close();file=null;await rename(temporary,filename);}catch{throw new StationPrintStoreError();}finally{await file?.close().catch(()=>{});await unlink(temporary).catch(()=>{});}}
    state=next;return copy(result);
  }).finally(()=>pending--);queue=operation.catch(()=>{});return operation;}};
}
