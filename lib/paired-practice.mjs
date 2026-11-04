import {randomUUID,createHash} from 'node:crypto';
import {readJson,SecurityError} from './security.mjs';

const fail=(code,message,status=409)=>{throw new SecurityError(status,message,code);};
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function createPairedPracticeLauncher({captureConnection,startWorkspace,now=Date.now}={}){
 const bootId=randomUUID(),ownerStore={},pending=new Map(),active=new Set();let current=null,closed=false;
 const check=()=>{if(closed)fail('PRACTICE_LAUNCH_CLOSED','This register is closing.',503);};
 async function handle(req,res,url){
  if(url.pathname!=='/api/practice/start'||req.method!=='POST')return false;const connection=captureConnection(),checkConnection=()=>{check();if(connection.check()!==true)fail('PRACTICE_CONNECTION_CHANGED','The original register connection changed. Open Practice again.');};checkConnection();const host='127.0.0.1:'+req.socket.localPort,origin='http://'+host;
  if(!['127.0.0.1','::ffff:127.0.0.1'].includes(req.socket.localAddress)||req.headers.host!==host||req.headers.origin!==origin||!/^[a-f0-9]{64}$/.test(req.headers['x-csrf-token']||''))fail('PRACTICE_LOCAL_REQUEST','Open Practice from this register’s counter.',403);
  const payload=await readJson(req,2048);checkConnection();if(!payload||Object.keys(payload).length!==3||Object.keys(payload).some(key=>!['launchId','requestId','viewer'].includes(key))||!UUID.test(payload.requestId||'')||!UUID.test(payload.launchId||''))fail('PRACTICE_LAUNCH_INVALID','Choose Open practice workspace again.');
  for(const[id,row]of pending)if(row.expiresAt<=now())pending.delete(id);if(pending.has(payload.requestId))fail('PRACTICE_LAUNCH_USED','This original Practice request is already opening or has finished.');if(pending.size>=128)fail('PRACTICE_LAUNCH_BUSY','Wait a moment before opening another Practice window.',429);
  // Retain only a bounded fingerprint, never real credentials or store data.
  pending.set(payload.requestId,{expiresAt:now()+30000,fingerprint:digest([payload,req.headers.cookie,origin,bootId])});
  const headers=Object.fromEntries(['cookie','x-csrf-token','x-shipsimple-browser-release','content-type'].filter(key=>typeof req.headers[key]==='string').map(key=>[key,req.headers[key]]));headers.origin=origin;headers['x-shipsimple-loopback-origin']=origin;
  const authorize=async phase=>{checkConnection();const reply=await connection.request({method:'POST',path:'/api/practice/local-authorization',headers,body:{...payload,bootId,phase},maximumResponseBytes:4096,timeoutMs:10000});checkConnection();let data;try{data=JSON.parse(reply.body);}catch{fail('PRACTICE_REPLY_INVALID','The store could not confirm Practice. Open it again.',503);}if(reply.statusCode!==200)fail(data.code||'PRACTICE_ACCESS_CHANGED',data.error||'Sign in again before opening Practice.',reply.statusCode);if(data.authorized!==true||data.launchId!==payload.launchId||data.requestId!==payload.requestId||data.bootId!==bootId||data.phase!==phase||data.returnUrl!==origin+'/'||data.expiresAt<=now())fail('PRACTICE_REPLY_INVALID','The store returned a different Practice permission.',503);return data;};
  await authorize('prepare');const previous=current,result=await startWorkspace({ownerStore,returnUrl:origin+'/'});current=result.workspace;
  let output;try{checkConnection();await authorize('confirm');checkConnection();const data=result.workspace.public(),url=new URL(data.url);if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||url.origin===origin||url.pathname!=='/'||url.search||url.hash||data.memoryOnly!==true||data.realConnections!==false)fail('PRACTICE_WORKSPACE_INVALID','The separate local Practice workspace was not confirmed.',503);output=JSON.stringify(data);checkConnection();}catch(error){const released=await result.releaseUnreturned?.();if(released&&current===result.workspace)current=previous===result.workspace?null:previous;throw error;}
  result.markReturned?.();res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(output);return true;
 }
 return {async handle(...args){const task=handle(...args);active.add(task);try{return await task;}finally{active.delete(task);}},async close(){closed=true;pending.clear();await Promise.allSettled([...active]);await current?.close();current=null;}};
}
