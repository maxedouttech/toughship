// Owned memory-only full app. Each control check uses a NEW ordinary synthetic
// HTTP session, never the fixture's expiring bootstrap owner authorization.
import {createMultiRegister233Fixture} from './multi-register233-fixture.mjs';
import {releaseToken} from '../lib/release-compatibility.mjs';
import {sourceHashes,testHashes} from '../scripts/release/release-proof.mjs';
import {randomUUID,createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {once} from 'node:events';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export async function createA04Fixture(){
 const fixture=await createMultiRegister233Fixture({enforceRelease:true});
 let control,stopPromise;
 const stop=()=>stopPromise??=(async()=>{if(control){control.closeAllConnections();if(control.listening)await new Promise(resolve=>control.close(resolve));}await fixture.stop();})();
 try{
  const catalog=await fixture.request(0,'/api/register/catalog?costs=1'),items=[...catalog.items];
  while(items.length<500){const n=items.length+1;items.push({id:randomUUID(),name:'Synthetic A04 item '+String(n).padStart(4,'0'),category:'products',retailCategoryId:fixture.metadata.retailCategories[0].id,unitPriceCents:100+n,unitCostCents:50,barcode:'9404'+String(n).padStart(8,'0'),trackStock:true,stockQuantity:100,reorderPoint:2,active:true});}
  await fixture.request(0,'/api/register/catalog',{requestId:randomUUID(),expectedRevision:catalog.revision,retailCategories:catalog.retailCategories,items});
  const version=JSON.parse(await readFile('package.json','utf8')).version;
  // Release aliases normalize .cmd line endings; the browser proof instead binds
  // the actual original source bytes that the strict readback verifier reads.
  const sources=async()=>Object.fromEntries(await Promise.all((await sourceHashes(process.cwd(),version,{includeDocumentation:false})).map(async row=>[row.sourcePath,createHash('sha256').update(await readFile(row.sourcePath)).digest('hex')])));
  const tests=async()=>Object.fromEntries((await testHashes(process.cwd())).map(row=>[row.path,row.sha256]));
  const startupSources=await sources(),startupTests=await tests();
  const businessHash=()=>{const value=structuredClone(fixture.fixture.main.store.read());for(const key of ['managerPinHash','managerAuth','ownerSecurity'])delete value[key];return hash(value);};
  const cartHash=value=>{const {reviewRequired,needsReview,...saved}=value;return hash(saved);};
  const origin=fixture.metadata.nodes[0].origin,token=randomUUID();let inspection=0;
  async function freshControlClient(){
   const response=await fetch(origin+'/api/session'),session=await response.json(),cookie=response.headers.get('set-cookie')?.split(';')[0];
   if(!response.ok||!cookie||!session.csrfToken)throw Error('Fresh synthetic control session was not created');
   async function request(route,payload){const result=await fetch(origin+route,{method:payload===undefined?'GET':'POST',headers:{cookie,origin,'x-csrf-token':session.csrfToken,'Content-Type':'application/json','x-shipsimple-browser-release':releaseToken(fixture.nodes[0].server.releaseIdentity)},...(payload===undefined?{}:{body:JSON.stringify(payload)})});const value=await result.json();if(!result.ok)throw Error('Fresh synthetic control '+route+': '+JSON.stringify(value));return value;}
   await request('/api/staff/sign-in',{staffId:fixture.metadata.people[0].id,pin:fixture.metadata.people[0].pin});
   await request('/api/unlock',{pin:fixture.metadata.ownerPin});return request;
  }
  const initialClient=await freshControlClient(),initialBusiness=businessHash(),initialCart=cartHash(await initialClient('/api/register/carts/'+fixture.metadata.preservedCartId)),initialCatalog=hash(await initialClient('/api/register/catalog?costs=1'));
  async function checkpoint(){
   const request=await freshControlClient(),preserved=await request('/api/register/carts/'+fixture.metadata.preservedCartId),currentCatalog=await request('/api/register/catalog?costs=1'),sales=await request('/api/register/sales'),network=await fetch(origin+'/api/qa-network/status').then(r=>r.json());
   return {inspection:++inspection,inspectedAt:new Date().toISOString(),freshSyntheticControlSession:true,controlAuthenticationOutsideTimings:true,memoryOnly:true,realStoreTouched:false,startupSources,currentSources:await sources(),startupTests,currentTests:await tests(),businessPreserved:businessHash()===initialBusiness&&cartHash(preserved)===initialCart,catalogPreserved:hash(currentCatalog)===initialCatalog,noSales:Array.isArray(sales.sales)&&sales.sales.length===0,hardwareSpools:network.spools,preservationExcludedStoreFields:['managerPinHash','managerAuth','ownerSecurity'],preservationScope:'All other store fields, exact unrelated abandoned cart except two derived review flags, full catalog, zero accepted sales and zero hardware spools; benchmark unpaid cart events are expected.'};
  }
  control=http.createServer(async(req,res)=>{
   const send=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
   try{
    if(req.method!=='POST'||req.headers['x-a04-control']!==token){send(403,{error:'Owned A04 control token required'});return;}
    if(req.url==='/checkpoint'){const value=await checkpoint();send(200,value);return;}
    if(req.url==='/shutdown'){send(200,{stopping:true});setTimeout(()=>stop().then(()=>process.exit(0)).catch(error=>{console.error(error.stack);process.exitCode=1;}),30);return;}
    send(404,{error:'Unknown A04 control action'});
   }catch(error){console.error(error.stack);if(!res.headersSent)send(500,{error:error.message});else res.destroy(error);}
  });control.listen(0,'127.0.0.1');await once(control,'listening');
  const metadata={...fixture.metadata,legacyControlOrigin:fixture.metadata.controlOrigin,controlOrigin:'http://127.0.0.1:'+control.address().port,controlToken:token,benchmark:{catalogSha256:initialCatalog,catalogCount:500,scan:items.at(-1).barcode,name:items.at(-1).name,environment:{label:'Development Windows PC; NOT store hardware',platform:process.platform,arch:process.arch,node:process.version,osRelease:os.release(),cpuModel:os.cpus()[0]?.model,logicalCPUs:os.cpus().length,availableParallelism:os.availableParallelism(),totalMemoryBytes:os.totalmem(),syntheticFixture:'Three same-host loopback TLS register runtimes; browser measures the main counter only',storage:'Memory-only business records; owned QA browser profile/cache stay under this worktree'}}};
  return {metadata,checkpoint,stop};
 }catch(error){await stop();throw error;}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const fixture=await createA04Fixture();console.log(JSON.stringify(fixture.metadata));
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>fixture.stop().then(()=>process.exit(0)).catch(error=>{console.error(error.stack);process.exitCode=1;}));
}
