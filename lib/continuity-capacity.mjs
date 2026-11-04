import {resolveStorageTarget} from './storage-target.mjs';
import path from 'node:path';
import {readdir,lstat,realpath,statfs} from './storage-fs.mjs';

const GiB=1024*1024*1024,MiB=1024*1024,valid=value=>Number.isSafeInteger(value)&&value>=0;
const generation=/^generation-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export function buildContinuityCapacity(input={}){
 const result={available:input.available===true,complete:input.complete===true,checkedAt:valid(input.checkedAt)?input.checkedAt:null,totalBytes:valid(input.totalBytes)?input.totalBytes:null,files:valid(input.files)?input.files:null,preservedBusinessCopies:valid(input.preservedBusinessCopies)?input.preservedBusinessCopies:null,preservedBusinessBytes:valid(input.preservedBusinessBytes)?input.preservedBusinessBytes:null,olderBusinessCopies:valid(input.olderBusinessCopies)?input.olderBusinessCopies:null,diskFreeBytes:valid(input.diskFreeBytes)?input.diskFreeBytes:null,status:'ready',warnings:[]};
 const warn=(status,code,message)=>{result.warnings.push({code,message});if(status==='review'||result.status==='ready')result.status=status;};
 if(!result.available)return result;
 if(!result.complete)warn('attention','CONTINUITY_STORAGE_CHECK_INCOMPLETE','The full size of automatic-backup storage could not be checked. Existing copies were kept. Ask the setup person to check this device.');
 if(result.totalBytes>=5*GiB)warn('review','CONTINUITY_STORAGE_GROWING','Automatic-backup files use at least 5 GB. Keep a verified backup and ask the setup person to review storage.');
 else if(result.totalBytes>=2*GiB)warn('attention','CONTINUITY_STORAGE_GROWING','Automatic-backup files use at least 2 GB. Plan a storage review before this drive fills.');
 if(result.olderBusinessCopies>=10)warn('review','CONTINUITY_WORKING_COPIES_RETAINED','Many earlier working-store copies are preserved on this PC. Ask the setup person to archive verified copies; do not delete store folders yourself.');
 else if(result.olderBusinessCopies>=3)warn('attention','CONTINUITY_WORKING_COPIES_RETAINED','Earlier working-store copies are preserved after register changes. Ask the setup person to review their storage when convenient.');
 if(result.diskFreeBytes!==null&&result.diskFreeBytes<256*MiB)warn('review','CONTINUITY_DISK_SPACE_LOW','This device has less than 256 MB free. Free space safely before continuing; keep all store records and checked backups.');
 else if(result.diskFreeBytes!==null&&result.diskFreeBytes<GiB)warn('attention','CONTINUITY_DISK_SPACE_LOW','This device has less than 1 GB free. Arrange more space soon; keep all store records and checked backups.');
 return result;
}

/** Sizes only: no protected record, key, address, label or folder path is returned. */
export async function getContinuityCapacity(options={}){
 if(!options||typeof options!=='object'||Array.isArray(options))throw TypeError('Use explicit automatic-backup capacity options.');
 if('memory' in options)resolveStorageTarget(options,{name:'Automatic-backup capacity reader'});
 let {directory,activeDirectory,now=Date.now,maximumEntries=250000,maximumMilliseconds=5000,io={readdir,lstat,realpath,statfs}}=options;
 if(directory!==undefined)directory=resolveStorageTarget({directory},{name:'Automatic-backup capacity reader'}).directory;

 if(directory===undefined)return buildContinuityCapacity();
 const root=path.resolve(directory),started=Date.now(),snapshot={available:true,complete:true,checkedAt:now(),totalBytes:0,files:0,preservedBusinessCopies:0,preservedBusinessBytes:0,olderBusinessCopies:0,diskFreeBytes:null},copies=new Set();let visited=0;
 try{
  if((await io.lstat(root)).isSymbolicLink()||path.resolve(await io.realpath(root)).toLowerCase()!==root.toLowerCase())throw Error();
  async function visit(folder,relative='',depth=0){
   if(depth>16||visited>=maximumEntries||Date.now()-started>maximumMilliseconds){snapshot.complete=false;return;}
   for(const row of await io.readdir(folder,{withFileTypes:true})){
    if(++visited>maximumEntries||Date.now()-started>maximumMilliseconds){snapshot.complete=false;return;}
    const target=path.join(folder,row.name),name=relative?relative+'/'+row.name:row.name;
    if(row.isSymbolicLink()){snapshot.complete=false;continue;}
    const info=await io.lstat(target);if(info.isSymbolicLink()){snapshot.complete=false;continue;}
    const parts=name.split('/'),business=parts[0]==='active'&&generation.test(parts[1]||'');if(business)copies.add(parts[1]);
    if(row.isDirectory()){await visit(target,name,depth+1);continue;}
    if(!row.isFile()||!valid(info.size)){snapshot.complete=false;continue;}
    snapshot.files++;snapshot.totalBytes+=info.size;if(business)snapshot.preservedBusinessBytes+=info.size;
   }
  }
  await visit(root);snapshot.preservedBusinessCopies=copies.size;
  const current=activeDirectory&&path.dirname(path.resolve(activeDirectory)).toLowerCase()===path.join(root,'active').toLowerCase()?path.basename(activeDirectory):null;
  snapshot.olderBusinessCopies=copies.size-(current&&copies.has(current)?1:0);
  try{const free=await io.statfs(root),bytes=BigInt(free.bavail)*BigInt(free.bsize);if(bytes<=BigInt(Number.MAX_SAFE_INTEGER))snapshot.diskFreeBytes=Number(bytes);}catch{}
 }catch(error){if(error.code==='ENOENT')snapshot.available=false;else snapshot.complete=false;}
 return buildContinuityCapacity(snapshot);
}

export function createContinuityCapacityReader(options={}){
 const {directory}=resolveStorageTarget(options,{name:'Automatic-backup capacity reader'});options={...options,directory};
 let saved=buildContinuityCapacity(),pending,lastStarted=null;
 return {latest:()=>structuredClone(saved),async refresh({force=false,activeDirectory}={}){
  if(pending)return pending;const time=(options.now||Date.now)();if(!force&&lastStarted!==null&&time-lastStarted<60000)return structuredClone(saved);lastStarted=time;
  pending=getContinuityCapacity({...options,activeDirectory}).then(value=>{saved=value;return structuredClone(saved);}).finally(()=>{pending=null;});return pending;
 }};
}
