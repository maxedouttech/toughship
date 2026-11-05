import {releaseToken} from '../lib/release-compatibility.mjs';
// Three real loopback TLS register runtimes; disposable memory records and fake hardware.
// Pairing and every business seed use the same HTTP API as the counter.
import http from 'node:http';
import {once} from 'node:events';
import {randomUUID,createHash} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {createBrowserNetwork29Fixture} from './browser-network29-server.mjs';

export async function createMultiRegister233Fixture({enforceRelease=false,preservationExcludedStoreFields=[],shippingRecords=[],requireStaffIdentity=true,businessNow=Date.now,createMainAccountHistoryStores,initialServiceTaxRule}={}){
 if(typeof requireStaffIdentity!=='boolean'||typeof businessNow!=='function')throw Error('Use an explicit fixture identity mode and trusted business clock.');
 if(createMainAccountHistoryStores!==undefined&&typeof createMainAccountHistoryStores!=='function')throw Error('Use the explicit main-memory account history factory.');
 if(initialServiceTaxRule!==undefined&&(!createMainAccountHistoryStores||!initialServiceTaxRule||typeof initialServiceTaxRule!=='object'||Array.isArray(initialServiceTaxRule)||Object.keys(initialServiceTaxRule).join(',')!=='percent'||initialServiceTaxRule.percent!=='8.375'))throw Error('Only the explicit memory account-history fixture may supply the reviewed initial service tax rule.');
 if(!Array.isArray(preservationExcludedStoreFields)||preservationExcludedStoreFields.some(name=>name!=='inventoryMigrationMappings'))throw Error('Unsupported synthetic preservation exclusion');
 const fixture=await createBrowserNetwork29Fixture({additionalClients:1,requireStaffIdentity,enforceRelease,shippingRecords,businessNow,...(createMainAccountHistoryStores?{createMainAccountHistoryStores}: {})}),nodes=[fixture.main,fixture.client,...fixture.extraClients],sessions=new Map(),events=[];
 const origins=nodes.map(n=>'http://127.0.0.1:'+n.port),hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
 async function request(index,path,payload,method=payload===undefined?'GET':'POST'){
  let state=sessions.get(index);if(!state){const route=path.startsWith('/api/store-network/join')?'/api/store-network/local-state':'/api/session',res=await fetch(origins[index]+route),value=await res.json();state={cookie:res.headers.get('set-cookie')?.split(';')[0],csrfToken:value.csrfToken};sessions.set(index,state);}
  const res=await fetch(origins[index]+path,{method,headers:{cookie:state.cookie,origin:origins[index],'x-csrf-token':state.csrfToken,'Content-Type':'application/json','x-shipsimple-browser-release':releaseToken(nodes[index].server.releaseIdentity)},...(payload===undefined?{}:{body:JSON.stringify(payload)})});let value;try{value=await res.json();}catch{throw Error(method+' '+path+' returned a non-JSON reply');}if(!res.ok)throw Object.assign(Error(index+' '+method+' '+path+': '+JSON.stringify(value)),{status:res.status,data:value});return value;
 }
 let control;
 try{
  await request(0,'/api/unlock',{pin:'824691'});
  const people=[];
  for(const [name,pin,role]of [['Synthetic Rebecca','246810','supervisor'],['Synthetic Supervisor Casey','369852','supervisor']]){const person=await request(0,'/api/staff/people',{requestId:randomUUID(),name,pin,role,active:true});people.push({...person,pin});}
  people.splice(1,0,{id:fixture.publicState.staffId,name:'Synthetic Counter Staff',pin:'654321',role:'counter'});
  const staffState=await request(0,'/api/staff/admin');await request(0,'/api/staff/settings',{requestId:randomUUID(),expectedRevision:staffState.settings.revision,enabled:true,autoLockMinutes:30});
  await request(0,'/api/staff/sign-in',{staffId:people[0].id,pin:people[0].pin});
  await request(0,'/api/store-network/configure',{requestId:randomUUID(),host:'127.0.0.1'});
  const third=await request(0,'/api/store-network/stations',{requestId:randomUUID(),name:'Register 3'});
  const catalog=await request(0,'/api/store-network/state'),stationRows=catalog.stations.filter(s=>!s.main);
  for(let index=1;index<nodes.length;index++){const target=index===1?stationRows.find(s=>s.id!==third.station.id):third.station,pair=await request(0,'/api/store-network/pair',{requestId:randomUUID(),stationId:target.id});await request(index,'/api/store-network/join',{requestId:randomUUID(),pairingCode:pair.pairingCode});sessions.delete(index);}
  for(let index=0;index<nodes.length;index++)await request(index,'/api/staff/sign-in',{staffId:people[0].id,pin:people[0].pin});
  await request(0,'/api/unlock',{pin:'824691'});
  const state=await request(0,'/api/register/state'),taxRules=Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]));if(initialServiceTaxRule!==undefined)taxRules.services={percent:initialServiceTaxRule.percent};await request(0,'/api/register/settings',{requestId:randomUUID(),expectedRevision:state.settings.revision,taxRules});
  const retailCategories=[{id:randomUUID(),name:'Boxes & packing'},{id:randomUUID(),name:'Stamps'}],items=['Synthetic shared box','Synthetic gift wrap','Synthetic stamp book'].map((name,index)=>({id:randomUUID(),name,category:'products',retailCategoryId:retailCategories[index===2?1:0].id,unitPriceCents:[600,249,1000][index],unitCostCents:100,barcode:'000233'+String(index+1).padStart(3,'0'),trackStock:true,stockQuantity:40,reorderPoint:2,active:true}));
  await request(0,'/api/register/catalog',{requestId:randomUUID(),expectedRevision:0,retailCategories,items});
  let preservedCart=await request(0,'/api/register/carts',{requestId:randomUUID()});preservedCart=await request(0,'/api/register/carts/'+preservedCart.id+'/service',{requestId:randomUUID(),expectedRevision:preservedCart.revision,name:'Unrelated preserved service',amountCents:725});
  // Keep the preservation control out of automatic unfinished-sale selection.
  preservedCart=await request(0,'/api/register/carts/'+preservedCart.id+'/abandon',{requestId:randomUUID(),expectedRevision:preservedCart.revision});
  // A catalog edit legitimately changes these derived review flags, without writing this unrelated cart.
  const protectedCartHash=value=>{const {reviewRequired,needsReview,...saved}=value;return hash(saved);};
  const ownerBusinessHash=()=>{const data=structuredClone(fixture.main.store.read());for(const key of ['managerPinHash','managerAuth','ownerSecurity',...preservationExcludedStoreFields])delete data[key];return hash(data);},ownerBusinessOriginal=ownerBusinessHash();
  const protectedOriginal=protectedCartHash(preservedCart),storeOriginal=hash(fixture.main.store.read()),files=['server.mjs','package.json'];for(const root of ['dist','lib','windows'])for(const entry of await readdir(root,{recursive:true,withFileTypes:true}))if(entry.isFile())files.push((entry.parentPath+'/'+entry.name).replaceAll('\\','/'));files.sort();
  const sources=async()=>Object.fromEntries(await Promise.all(files.map(async file=>[file,createHash('sha256').update(await readFile(file)).digest('hex')]))),startupSources=await sources();
  for(const[index,node]of nodes.entries())node.server.on('request',req=>{if(req.url.startsWith('/api/')&&!req.url.includes('/session'))events.push({station:index,method:req.method,path:req.url});});
  const stationState=await request(0,'/api/store-network/state');
  const metadata={memoryOnly:true,realStoreTouched:false,actualFullApp:true,actualTls:true,fixedTrustedFixtureIdentities:false,requireStaffIdentity,ownerPin:'824691',people,items,retailCategories,preservedCartId:preservedCart.id,tlsPort:fixture.publicState.tlsPort,nodes:origins.map((origin,index)=>({origin,name:index===0?'Register 1':'Register '+(index+1),stationId:index===0?stationState.stations.find(s=>s.main).id:stationRows.find(s=>s.id===(index===1?stationRows.find(s=>s.id!==third.station.id).id:third.station.id)).id}))};
  async function status(){return {memoryOnly:true,realStoreTouched:false,actualTls:true,events,network:await fetch(origins[0]+'/api/qa-network/status').then(r=>r.json()),startupSources,currentSources:await sources(),unrelatedPreserved:protectedOriginal===protectedCartHash(await request(0,'/api/register/carts/'+preservedCart.id)),unrelatedCartProof:'Full cart API projection except the two catalog-derived review flags',storePreserved:storeOriginal===hash(fixture.main.store.read()),catalog:await request(0,'/api/register/catalog?costs=1'),sales:await request(0,'/api/register/sales'),stations:stationState.stations};}
  control=http.createServer(async(req,res)=>{try{if(req.url==='/release-evidence'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({startupSources,currentSources:await sources(),businessPreserved:ownerBusinessOriginal===ownerBusinessHash()&&protectedOriginal===protectedCartHash(await request(0,'/api/register/carts/'+preservedCart.id)),preservationExcludedStoreFields:['managerPinHash','managerAuth','ownerSecurity',...preservationExcludedStoreFields],preservationScope:'All other store fields and the exact unrelated saved cart'}));return;}if(req.url==='/shutdown'){res.end('{}');setTimeout(()=>stop().then(()=>process.exit(0)),30);return;}const value=await status();res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));}catch(error){res.writeHead(500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:error.stack}));}});control.listen(0,'127.0.0.1');await once(control,'listening');metadata.controlOrigin='http://127.0.0.1:'+control.address().port;
  async function stop(){control?.closeAllConnections();if(control?.listening)await new Promise(resolve=>control.close(resolve));await fixture.stop();}
  return {metadata,request,status,stop,nodes,fixture,clearRequestSessions(){sessions.clear();}};
 }catch(error){control?.close();await fixture.stop();throw error;}
}
if(process.argv[1]?.replaceAll('\\','/').endsWith('/multi-register233-fixture.mjs')){const app=await createMultiRegister233Fixture();console.log(JSON.stringify(app.metadata));for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>app.stop().then(()=>process.exit(0)));}
