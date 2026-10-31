import path from 'node:path';
import {rename,lstat} from 'node:fs/promises';
import {networkInterfaces} from 'node:os';
import {randomUUID} from 'node:crypto';
import {createSecurity} from './security.mjs';
import {createStoreNetworkStore} from './store-network-store.mjs';
import {createStoreNetworkService} from './store-network.mjs';
import {createStoreNetworkHub,createStoreNetworkClient} from './store-network-transport.mjs';
import {isPrivateNetworkHost,networkFail} from './store-network-core.mjs';
import {createStoreNetworkIdentity} from '../windows/store-network-certificate.mjs';
import {allowStoreNetworkFirewall} from '../windows/store-network-firewall.mjs';
import {createStationPrintStore} from './station-print-store.mjs';
import {createStationPrinter} from './station-print.mjs';
import * as nativePrinter from './printer.mjs';
import {PRIMARY_STATION_ID,SECONDARY_STATION_ID,stationFromSession,runWithStation} from './station-context.mjs';
import {storeStations} from './store-stations.mjs';

const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
const listen=(server,port,host)=>new Promise((resolve,reject)=>{const failed=error=>{server.removeListener('listening',ready);reject(error);},ready=()=>{server.removeListener('error',failed);resolve();};server.once('error',failed);server.once('listening',ready);server.listen(port,host);});
const close=server=>!server?.listening?Promise.resolve():new Promise(resolve=>{server.close(resolve);server.closeIdleConnections?.();});
export function storeNetworkHosts(){return Object.entries(networkInterfaces()).flatMap(([name,rows])=>rows.filter(row=>row.family==='IPv4'&&!row.internal&&isPrivateNetworkHost(row.address)).map(row=>({host:row.address,name}))).sort((a,b)=>Number(/virtual|vethernet|wsl|docker/i.test(a.name))-Number(/virtual|vethernet|wsl|docker/i.test(b.name))||Number(!/wi-?fi|ethernet/i.test(a.name))-Number(!/wi-?fi|ethernet/i.test(b.name)));}

/** One Windows process owns the loopback counter and, when enabled, its private hub/client. */
export async function createStoreNetworkRuntime({store,security,networkStore,queueStore,printer=nativePrinter,now=Date.now,directory,memory=!store.directory,createIdentity=createStoreNetworkIdentity,allowFirewall=allowStoreNetworkFirewall,hosts=storeNetworkHosts,allowLoopbackForTests=false,workerFactory}={}){
 const root=directory||path.join(process.env.LOCALAPPDATA||process.cwd(),'ShipSimple-Network');
 let storage;
 try{storage=networkStore||await createStoreNetworkStore({directory:memory?undefined:root,memory});}
 catch(error){if(error.code!=='NETWORK_STORAGE_UNAVAILABLE')throw error;return createBlockedNetworkRuntime({store,security,now,root,options:{store,security,queueStore,printer,now,directory:root,memory,createIdentity,allowFirewall,hosts,allowLoopbackForTests,workerFactory}});}
 const printStore=queueStore||await createStationPrintStore({directory:memory?undefined:path.join(root,'print-hub'),memory,now});
 let api,dispatch,emptyGuard,hub,hubKey='',client,clientKey='',worker,listening=false,closed=false,lastError='',reconfiguring=Promise.resolve(),revision=0;
 const epoch=randomUUID(),events=[],deviceSecurity=createSecurity({store,now,cookieName:'shipsimple_device_session'});
 const owner=session=>{security.requireManager(session);if(typeof session.counterPermissionCheckNow==='function'){const proof=session.counterPermissionCheckNow('owner');if(proof&&typeof proof.then==='function'){Promise.resolve(proof).catch(()=>{});networkFail('NETWORK_OWNER_REQUIRED','Unlock the owner’s Store setup before changing register connections.',403);}if(proof?.kind!=='owner'||proof?.authenticated!==true)networkFail('NETWORK_OWNER_REQUIRED','Unlock the owner’s Store setup before changing register connections.',403);}if(stationFromSession(session).stationId!==PRIMARY_STATION_ID)networkFail('NETWORK_MAIN_REGISTER_REQUIRED','Change the shared-store connection on the main register.',403);return true;};
 const service=createStoreNetworkService({storage,now,allowLoopbackForTests,createIdentity,authorizeOwner:owner,authorizeClientSetup:session=>{if(session?.networkSetupPermit!==true||typeof emptyGuard!=='function')networkFail('NETWORK_SETUP_REQUIRED','Open Second register setup on this PC first.',401);return emptyGuard();},isStationActive:id=>storeStations(storage.read()).some(row=>row.id===id)&&!store.read().restoreReviewRequired&&!store.read().maintenanceRestorePending});
 const redeem=service.redeemPairing;service.redeemPairing=async(...args)=>{const result=await redeem(...args);changed('connection');return result;};
 const stationPrinter=createStationPrinter({store,queueStore:printStore,nativePrinter:printer,now});await stationPrinter.ready;
 const current=()=>service.getRuntimeConfig();
 const localContext=()=>{const started=current(),key=JSON.stringify([started.mode,started.hub?.origin,started.hub?.identity?.fingerprintSha256]);return {stationId:PRIMARY_STATION_ID,stationName:storeStations(storage.read()).find(row=>row.main).name,sharedStore:started.mode==='hub',assertCurrent:()=>{const active=current();if(JSON.stringify([active.mode,active.hub?.origin,active.hub?.identity?.fingerprintSha256])!==key)networkFail('NETWORK_SETUP_CHANGED','Register setup changed before this action finished. Check the saved record before trying again.',409);return true;}};};
 const publicStation=session=>{const active=stationFromSession(session),shared=current().mode==='hub';return {id:active.stationId,name:active.stationName,shared,main:active.stationId===PRIMARY_STATION_ID};};
 async function stopClient(){if(worker){await worker.stop();worker=null;}if(client){client.close();client=null;}clientKey='';}
 async function reconcileNow(){
  if(closed||!listening)return;const config=current();
  const nextHub=config.mode==='hub'&&config.hub?.enabled?JSON.stringify([config.hub.origin,config.hub.identity.fingerprintSha256]):'';
  if(hubKey!==nextHub){await stationPrinter.cancelPending();await close(hub);hub=null;hubKey='';if(nextHub){hub=createStoreNetworkHub({service,allowLoopbackForTests,handleAuthenticatedApi:async(req,res,url,auth)=>runWithStation({...auth,sharedStore:true},async()=>{if(url.pathname.startsWith('/api/station-print/'))return stationPrinter.handleDevice(req,res,url,auth);if(!dispatch)networkFail('NETWORK_STARTING','The main register is starting. Try again shortly.',503);return dispatch(req,res,url,{...auth,sharedStore:true});})});await listen(hub,config.hub.port,config.hub.host);hubKey=nextHub;}}
  const nextClient=config.mode==='client'?JSON.stringify(config.client):'';
  if(clientKey!==nextClient||nextClient&&!worker){await stopClient();if(nextClient){client=createStoreNetworkClient({config:config.client,now,allowLoopbackForTests});clientKey=nextClient;await api?.close?.();const factory=workerFactory||(await import('../windows/station-print-agent.mjs')).createStationPrintAgent;try{worker=await factory({transport:client,station:config.client,journalDirectory:memory?undefined:path.join(root,'print-client',config.client.fingerprintSha256.slice(0,16),config.client.deviceId),memory,nativePrinter:printer,now,getContext:()=>{const active=current();if(active.mode!=='client'||JSON.stringify(active.client)!==nextClient||active.client.expiresAt<=now())networkFail('NETWORK_CLIENT_CHANGED','This register’s connection changed. Reconnect it before printing.',401);return {...active.client,assertCurrent:()=>{const latest=current();if(latest.mode!=='client'||JSON.stringify(latest.client)!==nextClient||latest.client.expiresAt<=now())networkFail('NETWORK_CLIENT_CHANGED','This register’s connection changed.',401);return true;}};}});await worker.start();}catch(error){await stopClient();throw error;}}}
  lastError='';
 }
 async function reconcile(){const work=reconfiguring.catch(()=>{}).then(reconcileNow);reconfiguring=work;try{await work;}catch(error){lastError=error?.code?.startsWith('NETWORK_')?error.message:'The store connection could not start. Check the main PC and open Register setup.';throw error;}}
 async function localState(){let canJoin=false;try{emptyGuard=await api.emptyStoreGuard();canJoin=emptyGuard()===true;}catch{}const config=current();return {mode:config.mode,joinAllowed:canJoin,pendingPairing:service.publicState().pendingPairing,stationName:config.client?.stationName||storeStations(storage.read()).find(row=>row.main).name,connected:config.mode==='client'?!!client&&!lastError:config.mode==='hub'?!!hub?.listening:true,error:lastError||null};}
 async function prepareHub(session,context){owner(session);if(store.read().shippingHold||store.read().maintenanceRestorePending||store.read().restoreReviewRequired||stationPrinter.busy())networkFail('NETWORK_STORE_BUSY','Finish the current shipping or recovery work before changing register setup.',409);const reg=await context.getRegister(),data=reg.read(),closedIds=new Set(Object.values(data.tillClosures||{}).map(row=>row.shiftId));if(Object.values(data.tillShifts||{}).some(row=>!row.stationId&&!closedIds.has(row.id)))networkFail('NETWORK_LEGACY_DRAWER_OPEN','Count and close the earlier cash drawer before connecting two registers.',409);const admin=context.staffEngine.admin(session);if(!admin.people.some(person=>person.active))networkFail('NETWORK_STAFF_REQUIRED','Add at least one staff name and PIN before connecting the second register.',409);if(!admin.settings.enabled)await context.staffEngine.configure(session,{requestId:randomUUID(),expectedRevision:admin.settings.revision,enabled:true,autoLockMinutes:admin.settings.autoLockMinutes});owner(session);}
 async function windowsApproval(port){try{return await allowFirewall({confirmed:true,runtimePath:process.execPath,port});}catch{networkFail('NETWORK_WINDOWS_APPROVAL_REQUIRED','The main connection is saved. Windows approval is unfinished. Choose Allow Windows connection to finish it.',409);}}
 async function handleBusiness(req,res,url,session,payload,context){
  if(!url.pathname.startsWith('/api/store-network/'))return false;owner(session);
  if(req.method==='GET'&&url.pathname==='/api/store-network/state')return send(res,200,{...service.publicState(),...service.stationCatalog(),interfaces:hosts(),hubReady:!!hub?.listening,connectionError:lastError||null,setup:{staffReady:context.staffEngine.admin(session).people.some(person=>person.active)},station:publicStation(session),printer:stationPrinter.publicState()});
  if(req.method!=='POST')networkFail('NETWORK_ROUTE_NOT_FOUND','This register setup action was not found.',404);
  if(url.pathname==='/api/store-network/configure'){if(!payload||Object.keys(payload).some(key=>!['host','requestId','allowWindowsConnection'].includes(key)))networkFail('NETWORK_SETUP_INVALID','Use the Main register setup.');if(!hosts().some(row=>row.host===payload.host))networkFail('NETWORK_ADDRESS_INVALID','Choose this PC’s store network connection.');await prepareHub(session,context);await service.configureHub(session,{host:payload.host,requestId:payload.requestId});await reconcile();if(payload.allowWindowsConnection===true)await windowsApproval(4174);return send(res,200,service.publicState());}
  if(url.pathname==='/api/store-network/firewall'){if(payload?.confirmed!==true)networkFail('NETWORK_FIREWALL_CONFIRMATION_REQUIRED','Choose Allow Windows connection.');const config=current();if(config.mode!=='hub')networkFail('NETWORK_HUB_DISABLED','Set up the main register first.');await windowsApproval(config.hub.port);return send(res,200,{configured:true});}
  if(url.pathname==='/api/store-network/stations'){if(!payload||Object.keys(payload).some(key=>!['requestId','name'].includes(key)))networkFail('NETWORK_SETUP_INVALID','Enter a name for the new register.');const station=await service.addStation(session,payload);return send(res,200,{...service.publicState(),...service.stationCatalog(),station});}
  const renameStation=url.pathname.match(/^\/api\/store-network\/stations\/([a-f0-9-]{36})\/rename$/i);if(renameStation){if(!payload||Object.keys(payload).some(key=>!['requestId','name','expectedRevision'].includes(key)))networkFail('NETWORK_SETUP_INVALID','Enter the new register name.');const station=await service.renameStation(session,{...payload,stationId:renameStation[1]});return send(res,200,{...service.publicState(),...service.stationCatalog(),station});}
  if(url.pathname==='/api/store-network/pair'){if(!payload||Object.keys(payload).some(key=>!['requestId','stationId'].includes(key)))networkFail('NETWORK_SETUP_INVALID','Choose the register to connect.');const target=payload.stationId||SECONDARY_STATION_ID,entry=service.stationCatalog().stations.find(row=>row.id===target);if(!entry)networkFail('NETWORK_STATION_NOT_FOUND','Choose a saved register before creating its connection file.',404);return send(res,200,await service.createPairing(session,{stationId:entry.id,stationName:entry.name,requestId:payload.requestId}));}
  if(url.pathname==='/api/store-network/revoke'){const device=service.publicState().devices.find(row=>row.deviceId===payload?.deviceId);await service.revokeDevice(session,{deviceId:payload?.deviceId});if(device)await stationPrinter.cancelPending({stationId:device.stationId});return send(res,200,service.publicState());}
  if(url.pathname==='/api/store-network/disable'){if(stationPrinter.busy()||store.read().shippingHold)networkFail('NETWORK_STORE_BUSY','Finish current shipping and printer work before turning off sharing.',409);await service.disable(session);await reconcile();return send(res,200,service.publicState());}
  networkFail('NETWORK_ROUTE_NOT_FOUND','This register setup action was not found.',404);
 }
 async function handleLocal(req,res,url){
  if(!['/api/store-network/local-state','/api/store-network/connection','/api/store-network/join','/api/store-network/resume'].includes(url.pathname))return false;
  const session=deviceSecurity.getSession(req,res);
  if(url.pathname==='/api/store-network/connection'&&req.method==='GET'){const config=current();let connected=config.mode!=='client',message='';if(config.mode==='client'){try{await reconcile();const reply=await client.request({method:'GET',path:'/api/health',headers:{'x-shipsimple-loopback-origin':'http://'+req.headers.host},timeoutMs:4000}),value=JSON.parse(reply.body.toString('utf8'));connected=reply.statusCode===200&&value.app==='shipsimple'&&value.protocol===2;if(!connected)message='The main register did not confirm the connection.';}catch{message='Cannot reach the main register. Keep it on and connected to the store Wi-Fi.';}}else if(config.mode==='hub'){try{await reconcile();connected=!!hub?.listening;}catch{connected=false;}if(!connected)message='Register 2 cannot reach this main register yet. Open Register setup to check the store connection.';}return send(res,200,{mode:config.mode,connected,stationName:config.client?.stationName||storeStations(storage.read()).find(row=>row.main).name,message});}
  if(url.pathname==='/api/store-network/local-state'&&req.method==='GET')return send(res,200,{...await localState(),csrfToken:session.csrfToken});
  if(req.method!=='POST')networkFail('NETWORK_ROUTE_NOT_FOUND','This register setup action was not found.',404);deviceSecurity.assertMutation(req,session);deviceSecurity.rateLimit(session,'pair-local',{limit:12,windowMs:60000});emptyGuard=await api.emptyStoreGuard();emptyGuard();session.networkSetupPermit=true;const payload=await deviceSecurity.readJson(req,32768);if(url.pathname.endsWith('/resume'))await service.resumePairClient(session);else await service.pairClient(session,{pairingCode:payload.pairingCode,requestId:payload.requestId});await reconcile();return send(res,200,await localState());
 }
 function changed(domain){revision++;events.push({revision,domain});if(events.length>100)events.shift();}
 function noteMutation(req,res,url){if(req.method==='GET'||/^\/api\/store-network\/(?:pair|firewall)$/.test(url.pathname)||!/^\/api\/(?:store-network|register|staff|mail-services|mail-services-extras|customer-accounts|inventory-purchasing|operations|shipments|website-workflows|packing)(?:\/|$)/.test(url.pathname))return;res.once('finish',()=>{if(res.statusCode>=200&&res.statusCode<300){const website=url.pathname.startsWith('/api/website-workflows');changed(website?'shipments':url.pathname.startsWith('/api/store-network/')?'connection':url.pathname.split('/')[2]);if(website)changed('register');}});}
 return {printer:stationPrinter,service,storage,localContext,publicStation,handleBusiness,handleLocal,noteMutation,changes(since){const number=Number(since);return {epoch,revision,domains:[...new Set(events.filter(row=>!Number.isSafeInteger(number)||row.revision>number).map(row=>row.domain))]};},setApi(value,handler){api=value;dispatch=handler;},async onListening(){listening=true;if(store.read().restoreReviewRequired||store.read().maintenanceRestorePending)await service.resetAfterRestore();try{await reconcile();}catch{}},async forwardIfClient(req,res){if(current().mode!=='client')return false;try{await reconcile();if(!client)networkFail('NETWORK_HUB_UNAVAILABLE','The main register is not connected. Open Register setup to reconnect.',503);await client.forward(req,res);}catch(error){send(res,error.status||503,{code:error.code||'NETWORK_HUB_UNAVAILABLE',error:error.code?.startsWith('NETWORK_')?error.message:'Cannot reach the main register. Turn it on and reconnect before continuing.'});}return true;},async afterRestore(){await stationPrinter.cancelPending();await service.resetAfterRestore();setImmediate(()=>reconcile().catch(()=>{}));},async close(){if(closed)return;closed=true;await stationPrinter.stop();await stopClient();await close(hub);await storage.idle?.();}};
}

// Damaged connection credentials must never open a second, independent store.
function createBlockedNetworkRuntime({store,security,now,root,options}){
 let recovered,api,dispatch,listening=false,repairing=false;
 const deviceSecurity=createSecurity({store,now,cookieName:'shipsimple_device_session'});
 const message='This register’s protected connection needs repair. Store records are kept safe. Open Register setup.';
 const blocked=()=>networkFail('NETWORK_CONNECTION_REPAIR_REQUIRED',message,503);
 const printer=new Proxy({}, {get(_target,key){if(recovered)return recovered.printer[key];if(key==='ready')return Promise.resolve();if(key==='busy')return ()=>true;return blocked;}});
 const wrapper={printer,
  localContext(){return recovered?recovered.localContext():{stationId:PRIMARY_STATION_ID,stationName:'Connection needs repair',sharedStore:true,assertCurrent:blocked};},
  publicStation(session){return recovered?recovered.publicStation(session):{id:PRIMARY_STATION_ID,name:'Connection needs repair',shared:true,main:false};},
  async handleLocal(req,res,url){
   if(recovered)return recovered.handleLocal(req,res,url);
   if(!['/api/store-network/local-state','/api/store-network/connection','/api/store-network/repair'].includes(url.pathname))return false;
   const session=deviceSecurity.getSession(req,res);
   if(req.method==='GET'&&url.pathname.endsWith('/local-state'))return send(res,200,{mode:'repair',repairRequired:true,joinAllowed:false,pendingPairing:false,connected:false,error:message,csrfToken:session.csrfToken,ownerPinRequired:!!store.read().managerPinHash});
   if(req.method==='GET'&&url.pathname.endsWith('/connection'))return send(res,200,{mode:'repair',repairRequired:true,connected:false,message});
   if(req.method!=='POST'||!url.pathname.endsWith('/repair'))blocked();
   deviceSecurity.assertMutation(req,session);deviceSecurity.rateLimit(session,'network-repair',{limit:6,windowMs:60000});const payload=await deviceSecurity.readJson(req,4096);
   if(payload.confirmed!==true)networkFail('NETWORK_REPAIR_CONFIRMATION_REQUIRED','Choose Repair connection to keep the old connection file and set up this PC again.');
   if(repairing)networkFail('NETWORK_REPAIR_BUSY','This register connection is already being repaired. Wait a moment.',409);
   repairing=true;
   try{
    if(store.read().managerPinHash){await security.unlock(session,payload.pin);security.requireManager(session);}
    else{const guard=await api.emptyStoreGuard();guard();}
    const folder=path.resolve(root),filename=path.join(folder,'network.protected.json'),saved=path.join(folder,'network-before-repair-'+randomUUID()+'.protected.json');
    if((await lstat(folder)).isSymbolicLink()||(await lstat(filename)).isSymbolicLink())networkFail('NETWORK_STORAGE_UNAVAILABLE','The protected connection folder could not be verified. Keep its original files.',503);
    await rename(filename,saved);
    recovered=await createStoreNetworkRuntime(options);recovered.setApi(api,dispatch);if(listening)await recovered.onListening();return send(res,200,{repaired:true,message:'The earlier connection file was kept. Set up the main register again, or connect this empty PC with a new connection file.'});
   }finally{security.lock(session);repairing=false;}
  },
  async forwardIfClient(req,res){if(recovered)return recovered.forwardIfClient(req,res);send(res,503,{code:'NETWORK_CONNECTION_REPAIR_REQUIRED',error:message});return true;},
  handleBusiness(...args){if(recovered)return recovered.handleBusiness(...args);blocked();},
  noteMutation(...args){recovered?.noteMutation(...args);},changes(since){return recovered?recovered.changes(since):{epoch:'repair',revision:0,domains:[]};},
  setApi(value,handler){api=value;dispatch=handler;recovered?.setApi(value,handler);},
  async onListening(){listening=true;await recovered?.onListening();},async afterRestore(){if(recovered)return recovered.afterRestore();blocked();},async close(){await recovered?.close();}
 };
 return wrapper;
}
