// Per-Windows-user automatic start. A hidden script starts only the local server.
// The setup UI must obtain explicit owner confirmation before calling set.
import * as filesystem from 'node:fs/promises';
import * as storageFilesystem from '../lib/storage-fs.mjs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {assertTestNativeEffect} from '../lib/test-storage-scope.mjs';

const MARKER="' ToughShip automatic store backup startup v1";
const FILENAME='ToughShip automatic backup.vbs';
const LEGACY_MARKER="' ShipSimple automatic store backup startup v1";
const LEGACY_FILENAME='ShipSimple automatic backup.vbs';
const NOTICE='Starts quietly after this Windows user signs in. Keep this PC on and connected to the store network. It does not sign in to Windows for you.';
function issue(message,code='CONTINUITY_STARTUP_UNAVAILABLE'){return Object.assign(new Error(message),{status:409,code});}
function safePath(value,label){if(typeof value!=='string'||!path.win32.isAbsolute(value)||/["\r\n\u0000-\u001f]/.test(value)||value.length>16000)throw issue('The '+label+' path could not be used for automatic start.');return path.win32.normalize(value);}
function options(input={}){
 const platform=input.platform||process.platform,env=input.env||process.env;
 if(platform!=='win32')return {supported:false,fs:input.fs||filesystem};
 const suppliedFs=input.fs||filesystem,injected=suppliedFs!==filesystem;
 const appData=safePath(env.APPDATA,'Windows account'),root=safePath(input.root||fileURLToPath(new URL('../',import.meta.url)),'ToughShip folder'),executable=safePath(input.executable||process.execPath,'Windows runtime');
 const folder=path.win32.join(appData,'Microsoft','Windows','Start Menu','Programs','Startup'),filename=path.win32.join(folder,FILENAME);
 assertTestNativeEffect('startup-file',{target:filename,injected});
 const legacyFilename=path.win32.join(folder,LEGACY_FILENAME);
 assertTestNativeEffect('startup-file',{target:legacyFilename,injected});
 return {supported:true,legacyFilename,fs:injected?suppliedFs:storageFilesystem,programStat:injected?target=>suppliedFs.stat(target):filesystem.stat,root,executable,folder,filename};
}
export function continuityStartupScript({root,executable,legacy=false}){
 root=safePath(root,'ToughShip folder');executable=safePath(executable,'Windows runtime');
 const quote=value=>'"'+value+'"',command=quote(executable)+' '+quote(path.win32.join(root,'server.mjs')),literal=value=>'"'+value.replaceAll('"','""')+'"';
 return (legacy?LEGACY_MARKER:MARKER)+'\r\nOption Explicit\r\nDim shell\r\nSet shell = CreateObject("WScript.Shell")\r\nshell.CurrentDirectory = '+literal(root)+'\r\nshell.Run '+literal(command)+', 0, False\r\n';
}
async function existing(config){
 let stat;try{stat=await config.fs.lstat(config.filename);}catch(error){if(error.code==='ENOENT')return null;throw issue('Windows could not check the automatic start file.');}
 if(stat.isSymbolicLink()||!stat.isFile()||stat.size>65536)throw issue('An unexpected file uses the automatic start name for ToughShip. Ask the setup person to check it; it has not been changed.','CONTINUITY_STARTUP_COLLISION');
 const bytes=await config.fs.readFile(config.filename),text=bytes[0]===255&&bytes[1]===254?bytes.subarray(2).toString('utf16le'):bytes.toString('utf8');const marker=config.legacy?LEGACY_MARKER:MARKER;if(!text.startsWith(marker+'\r\n')&&!text.startsWith(marker+'\n'))throw issue('Another file uses the automatic start name for ToughShip. It has not been changed.','CONTINUITY_STARTUP_COLLISION');return text;
}
// Keep existing startup entries in place so Windows keeps their enabled/disabled state.
async function registration(base){
 const legacy={...base,filename:base.legacyFilename,legacy:true};
 const current=await existing(base),prior=await existing(legacy);
 if(current!==null&&prior!==null)throw issue('Two automatic start entries exist. Ask the setup person to check them. Neither has been changed.','CONTINUITY_STARTUP_COLLISION');
 return prior===null?{config:base,text:current}:{config:legacy,text:prior};
}
export async function getContinuityStartup(input={}){
 let config;try{config=options(input);if(!config.supported)return {supported:false,enabled:false,notice:'Automatic start is available in the installed Windows app, after Windows sign-in.'};const {text:current,config:entry}=await registration(config),enabled=current===continuityStartupScript(entry);return {supported:true,enabled,notice:current&&!enabled?'The ToughShip folder or runtime changed. Turn on automatic start again to update it. '+NOTICE:NOTICE};}catch(error){return {supported:false,enabled:false,notice:error.message||'Windows automatic start could not be checked.'};}
}
export async function setContinuityStartup(input={}){
 if(typeof input.enabled!=='boolean'||input.confirmed!==true)throw issue('Confirm whether to turn automatic start on or off first.','CONTINUITY_STARTUP_CONFIRM');
 const base=options(input);if(!base.supported)throw issue('Automatic start is available only in the installed Windows app.');
 const {config}=await registration(base);
 if(!input.enabled){try{await config.fs.unlink(config.filename);}catch(error){if(error.code!=='ENOENT')throw issue('Windows could not turn automatic start off. The current file was kept.');}return {supported:true,enabled:false,notice:NOTICE};}
 for(const [target,label]of [[config.executable,'Windows runtime'],[path.win32.join(config.root,'server.mjs'),'ToughShip server']]){let stat;try{stat=await config.programStat(target);}catch{}if(!stat?.isFile())throw issue('The '+label+' is missing. Extract the complete ToughShip folder before enabling automatic start.');}
 await config.fs.mkdir(config.folder,{recursive:true});const realFolder=await config.fs.realpath(config.folder);if(path.win32.normalize(realFolder).toLowerCase()!==path.win32.normalize(config.folder).toLowerCase())throw issue('The Windows Startup folder points to a different location. Ask the setup person to check it.');
 const temp=path.win32.join(config.folder,'.toughship-startup-'+randomUUID()+'.tmp'),script=continuityStartupScript(config),bytes=Buffer.concat([Buffer.from([255,254]),Buffer.from(script,'utf16le')]);try{await config.fs.writeFile(temp,bytes,{flag:'wx',mode:0o600});if((await registration(base)).config.filename!==config.filename)throw issue('The automatic start entry changed. Check it and try again.','CONTINUITY_STARTUP_COLLISION');await config.fs.rename(temp,config.filename);}catch(error){try{await config.fs.unlink(temp);}catch{}if(error.code==='CONTINUITY_STARTUP_COLLISION')throw error;throw issue('Windows could not save automatic start. The existing setting was kept.');}
 const saved=await getContinuityStartup(input);if(!saved.enabled)throw issue('Windows did not confirm automatic start. Check this PC’s permissions and try again.');return saved;
}
