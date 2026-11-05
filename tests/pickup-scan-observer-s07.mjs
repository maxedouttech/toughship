import path from 'node:path';
import net from 'node:net';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {requireTestStorageScope,assertTestStoragePath,testChildEnvironment} from '../lib/test-storage-scope.mjs';
const run=promisify(execFile),script=fileURLToPath(new URL('./pickup-scan-listeners-s07.ps1',import.meta.url));
const sameExecutable=(a,b)=>typeof a==='string'&&a.length>0&&typeof b==='string'&&b.length>0&&path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();

// TAP escapes diagnostic backslashes. A bounded base64 value preserves the
// original descriptor exactly; the outer proof must decode it once.
export function pickupObservationDiagnostic(value){
 const bytes=Buffer.from(JSON.stringify(value),'utf8');
 if(bytes.length>64*1024)throw Error('Original fixture diagnostic exceeds 64KiB');
 return bytes.toString('base64');
}

export function pickupFixtureObservation(metadata,nodes){
 const scope=requireTestStorageScope(),fixtureRoot=metadata.root;
 assertTestStoragePath(fixtureRoot);
 if(!metadata.isolation||metadata.isolation.root!==fixtureRoot||!metadata.actualTls||metadata.memoryOnly!==false||metadata.nodes?.length!==3||nodes?.length!==3)throw Error('Original protected fixture identity and three server handles required');
 const targets=[...metadata.nodes.map((row,index)=>{
  const url=new URL(row.origin);
  if(url.hostname!=='127.0.0.1')throw Error('Only original loopback origins may be observed');
  return {port:Number(url.port),role:'register-'+(index+1)};
 }),{port:metadata.tlsPort,role:'shared-tls'},(()=>{
  const url=new URL(metadata.controlOrigin);
  if(url.hostname!=='127.0.0.1')throw Error('Only original loopback control may be observed');
  return {port:Number(url.port),role:'fixture-control'};
 })()];
 if(new Set(targets.map(row=>row.port)).size!==5||targets.some(row=>!Number.isInteger(row.port)||row.port<1||row.port>65535||[4173,4174,4175,4188].includes(row.port)))throw Error('Exactly five original nonlive fixture targets required');
 const servers=nodes.map((node,index)=>{
  if(node.origin!==metadata.nodes[index].origin||!node.server)throw Error('The original register server handle is required');
  return node.server;
 });
 const original={format:'shipsimple-s07-original-fixture-v2',pid:process.pid,executable:process.execPath,testStorageScope:scope,fixtureRoot,isolation:structuredClone(metadata.isolation),targets,observedAtUTC:new Date().toISOString()};
 let workerIdentity=null;
 function current(){
  const now=requireTestStorageScope();assertTestStoragePath(fixtureRoot);
  if(now.root!==scope.root||now.nonce!==scope.nonce||now.identity.device!==scope.identity.device||now.identity.inode!==scope.identity.inode||now.identity.birthtimeNs!==scope.identity.birthtimeNs||process.pid!==original.pid||!sameExecutable(process.execPath,original.executable))throw Error('Original fixture scope or worker changed');
 }
 function serverReadbacks(){
  current();
  return servers.map((server,index)=>{
   const address=server.address(),target=targets[index];
   if(!server.listening||!address||typeof address==='string'||address.address!=='127.0.0.1'||address.port!==target.port)throw Error('An original register server is no longer listening at its captured address');
   return {...target,listening:true,address:address.address,family:address.family,observedAtUTC:new Date().toISOString()};
  });
 }
 async function os(){
  current();
  const powershell=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const reply=await run(powershell,['-NoLogo','-NoProfile','-NonInteractive','-File',script,'-Ports',targets.map(row=>row.port).join(','),'-FixturePid',String(original.pid)],{windowsHide:true,env:testChildEnvironment(),timeout:30000,maxBuffer:256*1024});
  current();
  const value=JSON.parse(reply.stdout.replace(/^\uFEFF/,'')),worker=value.fixtureProcess;
  if(value.format!=='shipsimple-s07-original-port-observation-v2'||JSON.stringify(value.ports)!==JSON.stringify(targets.map(row=>row.port))||!Array.isArray(value.listeners)||!worker||worker.pid!==original.pid||!sameExecutable(worker.executable,original.executable)||typeof worker.creationTimeUTC!=='string'||!Number.isFinite(Date.parse(worker.creationTimeUTC)))throw Error('Original OS process/listener observation is invalid');
  if(workerIdentity&&(worker.creationTimeUTC!==workerIdentity.creationTimeUTC||worker.parentPid!==workerIdentity.parentPid||!sameExecutable(worker.executable,workerIdentity.executable)))throw Error('The original fixture worker identity changed');
  if(!workerIdentity)workerIdentity={...worker};
  for(const row of value.listeners){
   if(!targets.some(target=>target.port===row.port)||row.address!=='127.0.0.1'||row.pid!==original.pid||row.owner?.pid!==original.pid||row.owner.creationTimeUTC!==workerIdentity.creationTimeUTC||!sameExecutable(row.owner.executable,workerIdentity.executable))throw Error('A captured fixture port has a conflicting or unknown OS listener owner');
  }
  const observedPorts=[...new Set(value.listeners.map(row=>row.port))].sort((a,b)=>a-b);
  return {...value,liveAttribution:{status:observedPorts.length===5?'complete':'incomplete',observedPorts,requiredPorts:targets.map(row=>row.port),basis:'Get-NetTCPConnection rows only; TCP reachability and worker identity are separate evidence'}};
 }
 const probe=target=>new Promise(resolve=>{
  current();
  const startedAtUTC=new Date().toISOString(),socket=net.createConnection({host:'127.0.0.1',port:target.port});
  let done=false;
  const finish=(state,code=null)=>{
   if(done)return;done=true;
   const endpoints={localAddress:socket.localAddress||null,localPort:socket.localPort||null,remoteAddress:socket.remoteAddress||null,remotePort:socket.remotePort||null};
   socket.destroy();
   resolve({...target,state,code,closed:state==='connection_refused',endpoints,startedAtUTC,observedAtUTC:new Date().toISOString(),observer:{kind:'node:net',pid:process.pid}});
  };
  socket.once('connect',()=>finish('connected'));
  socket.once('error',error=>finish(error.code==='ECONNREFUSED'?'connection_refused':'socket_error',error.code||null));
  socket.setTimeout(1000,()=>finish('timeout','TIMEOUT'));
 });
 return {original,async live(){
  const before=serverReadbacks(),listeners=await os(),tcp=await Promise.all(targets.map(probe));
  const after=serverReadbacks();current();
  return {original,serverReadbacks:{before,after},tcp,listeners,allReachable:tcp.every(row=>row.state==='connected'&&row.endpoints.localAddress==='127.0.0.1'&&Number.isInteger(row.endpoints.localPort)&&row.endpoints.remoteAddress==='127.0.0.1'&&row.endpoints.remotePort===row.port)};
 },async stopped(){
  const tcp=await Promise.all(targets.map(probe)),listeners=await os();current();
  return {original,tcp,listeners,allClosed:tcp.every(row=>row.closed)&&listeners.listeners.length===0};
 }};
}
