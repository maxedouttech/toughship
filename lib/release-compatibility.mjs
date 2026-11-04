import {createHash} from 'node:crypto';
import {readFile,readdir,lstat,realpath} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {APP_VERSION} from './app-version.mjs';

export class ReleaseError extends Error {constructor(code,message,status=409){super(message);this.name='ReleaseError';this.code=code;this.status=status;}}
export const releaseFail=(code,message,status)=>{throw new ReleaseError(code,message,status);};
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
export function validateReleaseIdentity(value){if(!object(value)||Object.keys(value).sort().join(',')!=='build,protocol,version'||value.protocol!==1||!/^\d+\.\d+\.\d+$/.test(value.version)||!/^[a-f0-9]{64}$/.test(value.build))releaseFail('RELEASE_IDENTITY_INVALID','This app release could not be checked. Keep the current store and ask the setup person to check the installation.');return structuredClone(value);}
export function releaseToken(value){const v=validateReleaseIdentity(value);return `${v.protocol}:${v.version}:${v.build}`;}
export function sameRelease(a,b){try{return releaseToken(a)===releaseToken(b);}catch{return false;}}
export function assertReleaseToken(token,expected,{peer=false}={}){if(typeof token!=='string'||token!==releaseToken(expected))releaseFail(peer?'RELEASE_PEER_MISMATCH':'RELEASE_BROWSER_MISMATCH',peer?'This register or backup device runs a different release. Keep the store connection in place and open App updates on the main register.':'This screen is from another app release. Your entries stay on this screen. Save or review unfinished work, then reopen ShipSimple.',409);return true;}
export const mutation=method=>!['GET','HEAD','OPTIONS'].includes(method);
export function safeReleaseRead(method,route){return ['GET','HEAD'].includes(method)||/^\/continuity\/(?:witness\/(?:status|get-operation)|replica\/(?:status|candidate|manifest|export)|control\/ping)$/.test(route);}

// This identifies the bytes actually installed at startup, including app code
// with an unchanged version number. A public web preview does not run this API.
export async function readRunningRelease({root=fileURLToPath(new URL('../',import.meta.url)),version=APP_VERSION}={}){
 root=await realpath(root);const rows=[];let total=0;
 async function add(relative){const target=path.join(root,relative),stat=await lstat(target);if(stat.isSymbolicLink())releaseFail('RELEASE_LINK_REFUSED','The installed app contains a link. Keep it unchanged for review.');if(stat.isDirectory()){for(const entry of(await readdir(target)).sort())await add(path.join(relative,entry));return;}if(!stat.isFile()||stat.size>64*1024*1024||rows.length>=20000||(total+=stat.size)>512*1024*1024)releaseFail('RELEASE_SIZE_INVALID','The installed app is outside its supported release limits.');rows.push({path:relative.split(path.sep).join('/'),bytes:stat.size,sha256:hash(await readFile(target))});}
 for(const entry of ['server.mjs','package.json','lib','dist','windows'])await add(entry);
 rows.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);return Object.freeze({version,protocol:1,build:hash(JSON.stringify(rows))});
}
// One immutable identity per process. Test identities are explicitly injected
// into isolated listeners; production does not accept an identity from a caller.
export const RUNNING_RELEASE=await readRunningRelease();
