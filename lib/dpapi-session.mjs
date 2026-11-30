import {spawn} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import path from 'node:path';

const MAX_WIRE=32*1024*1024,MAX_QUEUED=64*1024*1024;
const WORKER_SCRIPT_ENCODED=Buffer.from(readFileSync(new URL('./dpapi-worker.ps1',import.meta.url),'utf8'),'utf16le').toString('base64');
const failure=()=>new Error('Windows secure storage could not complete the request for this user. Check the saved records before repeating the action.');
const tooLarge=()=>new Error('Protected data is too large.');
const base64=value=>typeof value==='string'&&value.length%4===0&&/^[A-Za-z0-9+/]*={0,2}$/.test(value);

/** Private anonymous pipes only. One trusted CurrentUser DPAPI process per app;
 * journal fsync/rename ordering and the protected envelope format stay unchanged. */
export function createDpapiSession({spawnImpl=spawn,timeoutMs=15000,idleMs=300000}={}){
  let child=null,active=null,queue=[],queuedBytes=0,buffer=Buffer.alloc(0),timer,idle,disposed=false;
  const release=()=>{clearTimeout(timer);timer=null;buffer=Buffer.alloc(0);};
  function stop(reason=failure()){
    release();clearTimeout(idle);const previous=child;child=null;
    const jobs=[...(active?[active]:[]),...queue];active=null;queue=[];queuedBytes=0;
    for(const job of jobs){job.input=null;job.reject(reason);}
    if(previous){previous.stdin?.destroy();previous.stdout?.destroy();previous.stderr?.destroy();previous.kill();}
  }
  function begin(){
    if(child)return;
    const directory=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0');
    const own=spawnImpl(path.join(directory,'powershell.exe'),['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',WORKER_SCRIPT_ENCODED],{windowsHide:true,env:{...process.env,PSModulePath:path.join(directory,'Modules')},stdio:['pipe','pipe','pipe']});
    child=own;own.unref?.();own.stdin.unref?.();own.stdout.unref?.();own.stderr.unref?.();own.stderr.resume();
    own.on('error',()=>{if(child===own)stop();});
    own.on('close',()=>{if(child!==own)return;if(active||queue.length)stop();else{child=null;release();}});
    own.stdin.on('error',()=>{if(child===own)stop();});
    own.stdout.on('data',chunk=>{
      if(child!==own)return;
      if(!active||buffer.length+chunk.length>active.maxOutputBytes+65536){stop();return;}
      buffer=Buffer.concat([buffer,chunk]);const newline=buffer.indexOf(10);if(newline<0)return;
      if(buffer.subarray(newline+1).some(byte=>byte!==10&&byte!==13)){stop();return;}
      let message;try{message=JSON.parse(buffer.subarray(0,newline).toString('utf8'));}catch{stop();return;}
      if(message?.id!==active.id||typeof message.ok!=='boolean'){stop();return;}
      const current=active;active=null;release();queuedBytes-=current.bytes;current.input=null;
      if(message.ok!==true)current.reject(failure());
      else if(!Array.isArray(message.values)||message.values.length!==current.count||message.values.some(v=>!base64(v))||message.values.reduce((n,v)=>n+v.length,0)>current.maxOutputBytes){current.reject(failure());stop();return;}
      else current.resolve(message.values);
      pump();
    });
  }
  function pump(){
    clearTimeout(idle);if(active||disposed)return;
    if(!queue.length){idle=setTimeout(()=>{if(active||queue.length)return;const previous=child;child=null;previous?.stdin.end();release();},idleMs);idle.unref?.();return;}
    try{begin();active=queue.shift();buffer=Buffer.alloc(0);const own=active;
      timer=setTimeout(()=>{if(active===own)stop();},timeoutMs);
      child.stdin.write(own.input,error=>{own.input=null;if(error&&active===own)stop();});
    }catch{stop();}
  }
  return {
    run(operation,values,maxBytes){
      if(disposed||!['encrypt','decrypt'].includes(operation)||!Array.isArray(values)||values.length>128||values.some(v=>!base64(v))||!Number.isSafeInteger(maxBytes)||maxBytes<1024||maxBytes>16*1024*1024)return Promise.reject(failure());
      const maxOutputBytes=Math.min(MAX_WIRE,Math.ceil(maxBytes*4/3)+65536),id=randomUUID(),input=JSON.stringify({id,operation,values,maxBytes})+'\n',bytes=Buffer.byteLength(input);
      if(bytes>MAX_WIRE||queue.length+(active?1:0)>=32||queuedBytes+bytes>MAX_QUEUED)return Promise.reject(failure());
      return new Promise((resolve,reject)=>{queuedBytes+=bytes;queue.push({id,operation,count:values.length,input,bytes,maxOutputBytes,resolve,reject});pump();});
    },
    close(){disposed=true;stop();},
  };
}

let shared;
function session(){if(!shared){shared=createDpapiSession();process.once('exit',()=>shared?.close());}return shared;}
export function createSessionWindowsCipher(maxBytes){
  const maximum=Math.min(MAX_WIRE,Math.ceil(maxBytes*4/3)+65536);
  const protect=async values=>{
    if(!Array.isArray(values)||values.length>128||values.some(v=>typeof v!=='string')||values.reduce((n,v)=>n+Buffer.byteLength(v),0)>maxBytes)throw tooLarge();
    if(!values.length)return [];
    return session().run('encrypt',values.map(v=>Buffer.from(v,'utf8').toString('base64')),maxBytes);
  };
  const open=async values=>{
    if(!Array.isArray(values)||values.length>128||values.some(v=>!base64(v))||values.reduce((n,v)=>n+v.length,0)>maximum)throw tooLarge();
    if(!values.length)return [];
    const result=await session().run('decrypt',values,maxBytes),buffers=result.map(v=>Buffer.from(v,'base64'));
    try{if(buffers.reduce((n,v)=>n+v.length,0)>maxBytes)throw tooLarge();return buffers.map(v=>v.toString('utf8'));}finally{buffers.forEach(v=>v.fill(0));}
  };
  return {id:'windows-dpapi-current-user-v1',async encrypt(v){return (await protect([v]))[0];},encryptMany:protect,async decrypt(v){return (await open([v]))[0];},decryptMany:open};
}
