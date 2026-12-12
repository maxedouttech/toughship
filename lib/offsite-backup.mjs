import {createHash} from 'node:crypto';
import {lookup} from 'node:dns/promises';
import {request} from 'node:https';
import {BlockList, isIP} from 'node:net';
import {BACKUP_FILE_RE} from './backup-targets.mjs';

const nonPublicV4=new BlockList();
for(const [address,prefix] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.88.99.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',3]])nonPublicV4.addSubnet(address,prefix);
const globalV6=new BlockList(),nonPublicV6=new BlockList();
globalV6.addSubnet('2000::',3,'ipv6');
for(const [address,prefix] of [['2001::',23],['2001:db8::',32],['2002::',16],['3fff::',20]])nonPublicV6.addSubnet(address,prefix,'ipv6');

export class OffsiteBackupError extends Error {
  constructor(code,message){super(message);this.name='OffsiteBackupError';this.code=code;this.status=409;}
}
const invalid=()=>new OffsiteBackupError('OFFSITE_SETTINGS_INVALID','Enter an HTTPS WebDAV folder, a username and an app password.');
const unavailable=()=>new OffsiteBackupError('OFFSITE_UNAVAILABLE','The offsite folder did not respond. Check its address, app password and connection. Your local backup is safe.');
const mismatch=()=>new OffsiteBackupError('OFFSITE_COPY_MISMATCH','The offsite file differs from the saved backup. Keep both files and ask the setup person to check the folder.');
const validText=(value,max)=>typeof value==='string'&&value.trim()&&value.length<=max&&!/[\u0000-\u001f\u007f]/.test(value);

export function offsiteDestination(input){
  if(!input||typeof input!=='object'||Array.isArray(input))throw invalid();
  const {folder,username,password}=input;
  if(!validText(folder,1000)||!validText(username,256)||username.includes(':')||!validText(password,512)||!/^https:\/\//i.test(folder)||folder.includes('\\')||/[?#]/.test(folder))throw invalid();
  let url;
  try{url=new URL(folder);}catch{throw invalid();}
  if(url.protocol!=='https:'||url.username||url.password||url.port||isIP(url.hostname)||!/^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*$/i.test(url.hostname)||/\.(?:local|localhost|internal|test|invalid|example|onion)$/i.test(url.hostname))throw invalid();
  if(!url.pathname.endsWith('/'))url.pathname+='/';
  return {folder:url.href,username:username.trim(),password};
}

export function publicBackupAddress(address){
  const family=isIP(address);
  if(family===4)return !nonPublicV4.check(address,'ipv4');
  return family===6&&globalV6.check(address,'ipv6')&&!nonPublicV6.check(address,'ipv6');
}

function pinnedLookup(host,_options,callback){
  lookup(host,{all:true,verbatim:true}).then(addresses=>{
    if(!addresses.length||addresses.some(({address})=>!publicBackupAddress(address)))throw unavailable();
    const {address,family}=addresses[0];
    callback(null,address,family);
  }).catch(error=>callback(error));
}

function requestOffsite(url,{method,headers,body,authorizeNow}){
  return new Promise((resolve,reject)=>{
    const req=request(url,{method,headers,lookup:pinnedLookup,autoSelectFamily:false,agent:false,signal:AbortSignal.timeout(90000),rejectUnauthorized:true},resolve);
    req.on('error',reject);
    req.on('socket',socket=>socket.once('secureConnect',()=>{
      try{authorizeNow();req.end(body);}catch(error){req.destroy(error);}
    }));
  });
}

export async function verifyOffsiteCopy({destination,filename,bytes,authorizeNow=()=>{},transport=requestOffsite}){
  const {folder,username,password}=offsiteDestination(destination);
  if(!BACKUP_FILE_RE.test(filename)||!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>96*1024*1024)throw mismatch();
  const url=new URL(filename,folder),sha256=createHash('sha256').update(bytes).digest('hex');
  const headers={Authorization:'Basic '+Buffer.from(`${username}:${password}`).toString('base64'),'Cache-Control':'no-cache, no-store','Accept-Encoding':'identity'};

  async function send(method,requestHeaders={},body){
    authorizeNow();
    try{return await transport(url,{method,headers:{...headers,...requestHeaders},body,authorizeNow});}catch{authorizeNow();throw unavailable();}
  }

  async function readback(){
    const res=await send('GET');
    try{
      authorizeNow();
      if(res.statusCode===404)return false;
      if(res.statusCode!==200||res.headers['content-encoding']&&!/^identity$/i.test(res.headers['content-encoding']))throw unavailable();
      if(res.headers['content-length']!==undefined&&Number(res.headers['content-length'])!==bytes.length)throw mismatch();
      const digest=createHash('sha256');
      let length=0;
      try{
        for await(const chunk of res){
          length+=chunk.length;
          if(length>bytes.length)throw mismatch();
          digest.update(chunk);
        }
      }catch(error){if(error instanceof OffsiteBackupError)throw error;throw unavailable();}
      authorizeNow();
      if(length!==bytes.length||digest.digest('hex')!==sha256)throw mismatch();
      return true;
    }finally{res.destroy();}
  }

  if(!await readback()){
    const res=await send('PUT',{'If-None-Match':'*','Content-Type':'application/octet-stream','Content-Length':String(bytes.length)},bytes);
    const status=res.statusCode;
    res.destroy();
    authorizeNow();
    if(![200,201,204,412].includes(status)||!await readback())throw unavailable();
  }
  authorizeNow();
  return {sha256,bytes:bytes.length,filename};
}
