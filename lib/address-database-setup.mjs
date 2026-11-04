import {resolveStorageTarget} from './storage-target.mjs';
import {assertTestStoragePath} from './test-storage-scope.mjs';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {mkdir,lstat,statfs,open,readFile,writeFile,rename,unlink,rmdir,readdir} from './storage-fs.mjs';
import {spawn} from 'node:child_process';

const GiB=1024**3;
export const NETSYMS_ADDRESS_DATA=Object.freeze({edition:'2026-05',url:'https://dl.netsyms.net/gis/addresses/2026-05/AddressDatabase2026-05-lite.7z',sha256:'f0d6c69413d05af138a59108d9b1d445f3c5d0be29ce0adf19fb2152705030c4',bytes:4624534677,archiveName:'Netsyms-2026-05-lite.7z',minimumFreeBytes:40*GiB,maxDatabaseBytes:36*GiB});
export class AddressDatabaseSetupError extends Error{constructor(code,message,status=409){super(message);this.name='AddressDatabaseSetupError';this.code=code;this.status=status;}}
const fail=(code,message,status)=>{throw new AddressDatabaseSetupError(code,message,status);};
const clone=v=>structuredClone(v);
const defaultTar=()=>path.join(process.env.SystemRoot||'C:\\Windows','System32','tar.exe');
function confined(base,filename){const target=path.resolve(base,filename);if(path.dirname(target)!==path.resolve(base)||!filename||filename!==path.basename(filename)||/[<>:"/\\|?*\u0000-\u001f]/u.test(filename))fail('ADDRESS_SETUP_PATH_UNSAFE','The local address folder needs owner review.');assertTestStoragePath(target);return target;}
async function fileInfo(filename,{optional=false,directory=false}={}){try{assertTestStoragePath(filename);const info=await lstat(filename);assertTestStoragePath(filename);if(info.isSymbolicLink()||(directory?!info.isDirectory():!info.isFile()))fail('ADDRESS_SETUP_PATH_UNSAFE','A linked or unexpected address-data file needs owner review.');return info;}catch(error){if(optional&&error.code==='ENOENT')return null;throw error;}}
async function digest(filename,signal,onProgress=()=>{}){assertTestStoragePath(filename);const hash=createHash('sha256');let read=0;for await(const chunk of createReadStream(filename,{highWaterMark:4*1024*1024,signal})){assertTestStoragePath(filename);hash.update(chunk);read+=chunk.length;onProgress(read);}assertTestStoragePath(filename);return hash.digest('hex');}
async function header(filename){assertTestStoragePath(filename);const file=await open(filename,'r');try{assertTestStoragePath(filename);const bytes=Buffer.alloc(16);const result=await file.read(bytes,0,16,0);assertTestStoragePath(filename);return result.bytesRead===16&&bytes.equals(Buffer.from('SQLite format 3\0'));}finally{await file.close();}}
export function parseAddressArchiveListing(namesText,detailsText,{maxDatabaseBytes=NETSYMS_ADDRESS_DATA.maxDatabaseBytes}={}){
 const entries=String(namesText).split(/\r?\n/).filter(Boolean);
 if(entries.length!==1)fail('ADDRESS_ARCHIVE_UNEXPECTED','The address download must contain one database file. Keep the current address data and ask the owner to check the download.');
 const name=entries[0];
 if(!/^[A-Za-z0-9][A-Za-z0-9._ -]{0,150}\.(?:sqlite|sqlite3|db)$/i.test(name)||/[\\/:]/.test(name)||name.includes('..')||/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(name))fail('ADDRESS_ARCHIVE_UNEXPECTED','The address download contains an unexpected file name.');
 const rows=String(detailsText).split(/\r?\n/).filter(Boolean);
 // bsdtar verbose listings begin with a POSIX file type and permissions. No
 // links/directories are accepted, even when their printable name looks safe.
 if(rows.length!==1||!/^-[rwx-]{9}\s/.test(rows[0])||!rows[0].endsWith(name))fail('ADDRESS_ARCHIVE_UNEXPECTED','The address download must contain one ordinary database file.');
 const match=rows[0].match(/^-[rwx-]{9}\s+\d+\s+\S+\s+\S+\s+(\d+)\s/),bytes=match&&Number(match[1]);
 if(!Number.isSafeInteger(bytes)||bytes<16||bytes>maxDatabaseBytes)fail('ADDRESS_ARCHIVE_UNEXPECTED','The unpacked address database size could not be checked.');
 return {name,bytes};
}
function archiveCommand(tarPath,args,{signal,maxOutput=65536}={}){return new Promise((resolve,reject)=>{const child=spawn(tarPath,args,{windowsHide:true,stdio:['ignore','pipe','pipe'],signal});let stdout='',stderr='',bytes=0,settled=false;const finish=(error,result)=>{if(settled)return;settled=true;error?reject(error):resolve(result);};for(const [stream,key]of [[child.stdout,'stdout'],[child.stderr,'stderr']])stream.on('data',chunk=>{bytes+=chunk.length;if(bytes>maxOutput){child.kill();finish(new AddressDatabaseSetupError('ADDRESS_ARCHIVE_UNEXPECTED','The address archive listing was larger than expected.'));return;}if(key==='stdout')stdout+=chunk;else stderr+=chunk;});child.on('error',error=>finish(error));child.on('close',code=>code===0?finish(null,{stdout,stderr}):finish(new AddressDatabaseSetupError('ADDRESS_UNPACK_FAILED','Windows could not unpack this address download. The current address data is unchanged.')));});}

/** Trusted construction options support isolated tests. Public start() accepts no
 * URL, archive, database path, command, schema or replacement instructions. */
export async function createAddressDatabaseSetup(options={}){
 const {directory:base}=resolveStorageTarget(options,{name:'createAddressDatabaseSetup',supportsMemory:false});
 const {fetchImpl=fetch,validateDatabase,beforeActivate=async()=>{},afterActivate=async()=>{},withReplacement=async work=>work(),now=Date.now,artifact=NETSYMS_ADDRESS_DATA,availableBytes,runTar,tarPath=defaultTar()}=options;
 const archive=confined(base,artifact.archiveName),destination=confined(base,'addresses.sqlite'),metadataPath=confined(base,'address-data.json');
 let running=null,controller=null,closed=false,installed=false,state={phase:'idle',message:'Optional offline address data is not installed.',downloadedBytes:0,totalBytes:artifact.bytes,percent:0,edition:artifact.edition};
 const safeDirectory=async()=>{assertTestStoragePath(base);await mkdir(base,{recursive:true,mode:0o700});await fileInfo(base,{directory:true});};
 await safeDirectory();
 try{const file=await fileInfo(destination,{optional:true});const info=await fileInfo(metadataPath,{optional:true});if(file&&info&&info.size<16384){assertTestStoragePath(metadataPath);const text=await readFile(metadataPath,'utf8');assertTestStoragePath(metadataPath);const saved=JSON.parse(text);if(saved.version===1&&saved.edition===artifact.edition&&saved.archiveSha256===artifact.sha256&&saved.databaseBytes===file.size&&Number.isSafeInteger(saved.installedAt)&&saved.installedAt>0&&await header(destination)){installed=true;state={...state,phase:'ready',message:'Offline address suggestions are ready.',percent:100,installedAt:saved.installedAt};}}}catch(error){if(error instanceof AddressDatabaseSetupError)throw error;}
 const set=(phase,message,extra={})=>{state={...state,phase,message,...extra};};
 const status=()=>({...clone(state),installed,running:!!running,sourceUrl:artifact.url,requiredFreeBytes:artifact.minimumFreeBytes});
 const archiveRun=(args,signal)=>{assertTestStoragePath(archive);if(args.includes('-C'))assertTestStoragePath(args[args.indexOf('-C')+1]);return runTar?runTar(args,{signal,tarPath}):archiveCommand(tarPath,args,{signal});};
 const cancelled=()=>{if(closed||controller?.signal.aborted)fail('ADDRESS_SETUP_CANCELLED','Address setup stopped. Your current address data is unchanged.');};
 async function work(){
  const requestId=randomUUID(),partial=confined(base,'.address-download-'+requestId+'.part'),stageName='.address-stage-'+requestId,stage=confined(base,stageName);let extracted=null,stageCreated=false,activated=false,activationStarted=false,lease;
  try{
   cancelled();await safeDirectory();await fileInfo(destination,{optional:true});await fileInfo(archive,{optional:true});await fileInfo(metadataPath,{optional:true});
   assertTestStoragePath(base);const free=availableBytes?await availableBytes(base):await statfs(base,{bigint:true}).then(s=>Number(s.bavail*s.bsize));
   if(!Number.isSafeInteger(free)||free<artifact.minimumFreeBytes)fail('ADDRESS_DISK_SPACE_REQUIRED','Address setup needs at least 40 GB free on this PC, including working space. Current suggestions and manual entry still work.');
   let cached=await fileInfo(archive,{optional:true});
   if(cached){set('checking-download','Checking the saved address download…',{downloadedBytes:cached.size,percent:0});if(cached.size!==artifact.bytes||await digest(archive,controller.signal,bytes=>set('checking-download','Checking the saved address download…',{percent:Math.min(100,Math.floor(bytes/artifact.bytes*100))}))!==artifact.sha256){await fileInfo(archive);assertTestStoragePath(archive);await unlink(archive);cached=null;}}
   cancelled();
   if(!cached){
    set('downloading','Downloading offline addresses. You can keep using the counter.',{downloadedBytes:0,percent:0});
    const response=await fetchImpl(artifact.url,{method:'GET',redirect:'error',headers:{accept:'application/x-7z-compressed, application/octet-stream','accept-encoding':'identity'},signal:controller.signal});
    if(!response.ok||response.status!==200||Number(response.headers.get('content-length'))!==artifact.bytes||!/(?:application\/(?:x-7z-compressed|octet-stream))/i.test(response.headers.get('content-type')||'')||!response.body||response.headers.get('content-encoding')&&!/^identity$/i.test(response.headers.get('content-encoding')))fail('ADDRESS_DOWNLOAD_UNAVAILABLE','The official address download could not be checked. Try again later.');
    assertTestStoragePath(partial);const output=await open(partial,'wx',0o600),hash=createHash('sha256');let bytes=0;
    try{for await(const part of response.body){cancelled();const chunk=Buffer.from(part);bytes+=chunk.length;if(bytes>artifact.bytes)fail('ADDRESS_DOWNLOAD_INVALID','The address download was larger than expected.');hash.update(chunk);assertTestStoragePath(partial);await output.writeFile(chunk);set('downloading','Downloading offline addresses. You can keep using the counter.',{downloadedBytes:bytes,percent:Math.min(100,Math.floor(bytes/artifact.bytes*100))});}if(bytes!==artifact.bytes||hash.digest('hex')!==artifact.sha256)fail('ADDRESS_DOWNLOAD_INVALID','The address download did not pass its safety check. Try again to download a fresh copy.');assertTestStoragePath(partial);await output.sync();}finally{await output.close();}
    cancelled();await fileInfo(archive,{optional:true});assertTestStoragePath(partial);assertTestStoragePath(archive);await rename(partial,archive);
   }
   set('checking-archive','Checking the files in the download…',{downloadedBytes:artifact.bytes,percent:100});
   const names=await archiveRun(['-tf',archive],controller.signal),details=await archiveRun(['-tvf',archive],controller.signal),entry=parseAddressArchiveListing(names.stdout,details.stdout,{maxDatabaseBytes:artifact.maxDatabaseBytes});
   cancelled();assertTestStoragePath(stage);await mkdir(stage,{recursive:false,mode:0o700});stageCreated=true;await fileInfo(stage,{directory:true});extracted=confined(stage,entry.name);
   set('unpacking','Unpacking address data. This can take several minutes.');
   await archiveRun(['-xf',archive,'-C',stage,'--',entry.name],controller.signal);cancelled();
   assertTestStoragePath(stage);const children=await readdir(stage);assertTestStoragePath(stage);if(children.length!==1||children[0]!==entry.name)fail('ADDRESS_ARCHIVE_UNEXPECTED','The address download produced unexpected files.');const info=await fileInfo(extracted);if(info.size!==entry.bytes||!await header(extracted))fail('ADDRESS_DATABASE_INVALID','The unpacked address database did not pass its file check.');
   set('checking-database','Checking fast address searches before using this data…');
   const inspect=validateDatabase||((file)=>import('./local-addresses.mjs').then(m=>m.inspectLocalAddressDatabase(file)));
   assertTestStoragePath(extracted);const proof=await inspect(extracted);assertTestStoragePath(extracted);if(proof?.available!==true||proof?.indexed!==true)fail('ADDRESS_DATABASE_INVALID','The address database is missing its checked search index.');
   cancelled();set('activating','Finishing offline address setup…');activationStarted=true;lease=await beforeActivate();await withReplacement(async()=>{cancelled();await fileInfo(destination,{optional:true});await fileInfo(extracted);assertTestStoragePath(extracted);assertTestStoragePath(destination);await rename(extracted,destination);activated=true;installed=true;});if(!activated)fail('ADDRESS_ACTIVATION_REQUIRED','Offline address activation did not finish. Keep using the current suggestions.');
   const saved={version:1,edition:artifact.edition,archiveSha256:artifact.sha256,archiveBytes:artifact.bytes,databaseBytes:info.size,installedAt:now()};
   const metaTemp=confined(base,'.address-metadata-'+requestId+'.tmp');try{assertTestStoragePath(metaTemp);await writeFile(metaTemp,JSON.stringify(saved)+'\n',{flag:'wx',mode:0o600});await fileInfo(metadataPath,{optional:true});assertTestStoragePath(metaTemp);assertTestStoragePath(metadataPath);await rename(metaTemp,metadataPath);}catch{set('ready','Offline address suggestions are ready. The setup record could not be saved; ask the owner to review it.',{percent:100,installedAt:saved.installedAt});return;}finally{try{assertTestStoragePath(metaTemp);await unlink(metaTemp);}catch{}}
   set('ready','Offline address suggestions are ready. Choose a suggested address to fill its city, state and ZIP.',{percent:100,installedAt:saved.installedAt});
  }catch(error){if(activated){installed=true;set('ready','Offline address suggestions are ready. Reopen the counter if its suggestions need refreshing.',{percent:100});}else set(error?.code==='ADDRESS_SETUP_CANCELLED'||error?.name==='AbortError'?'stopped':'error',error instanceof AddressDatabaseSetupError?error.message:'Address setup could not finish. Your current address data is unchanged. Try again later.',{errorCode:error instanceof AddressDatabaseSetupError?error.code:'ADDRESS_SETUP_FAILED'});
  }finally{
   if(activationStarted)try{await afterActivate({activated,lease});}catch{}
   try{assertTestStoragePath(partial);await unlink(partial);}catch{}
   if(stageCreated){if(extracted)try{await fileInfo(extracted,{optional:true});assertTestStoragePath(extracted);await unlink(extracted);}catch{}try{assertTestStoragePath(stage);const remaining=await readdir(stage);if(remaining.length===0){assertTestStoragePath(stage);await rmdir(stage);}}catch{}}
  }
 }
 return {status,start(){if(closed)fail('ADDRESS_SETUP_CLOSED','Reopen ShipSimple before starting address setup.');if(running)return status();controller=new AbortController();set('starting','Preparing offline address setup…',{errorCode:undefined,percent:0});running=Promise.resolve().then(work).finally(()=>{running=null;controller=null;});return status();},async close(){closed=true;controller?.abort();await running;}};
}
