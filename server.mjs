export const MANAGED_MAINTENANCE_PROTOCOL=1;
import {readUpdatePause,createUpdateMaintenanceServer} from './lib/update-maintenance.mjs';
import {RUNNING_RELEASE,releaseToken,assertReleaseToken,mutation} from './lib/release-compatibility.mjs';
import http from 'node:http';
import {readFile, realpath} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {createStore} from './lib/store.mjs';
import {createSecurity, SecurityError} from './lib/security.mjs';
import {runWithStation,stationFromSession} from './lib/station-context.mjs';
import {resolveStorageTarget} from './lib/storage-target.mjs';
import {assertTestStoragePath,isIsolatedTestProcess} from './lib/test-storage-scope.mjs';
import {createDesktopLifecycle} from './lib/desktop-lifecycle.mjs';
import {createGitHubOtaUpdater} from './lib/github-ota.mjs';
import {createGitHubOtaApi} from './lib/github-ota-api.mjs';

const defaultRoot = fileURLToPath(new URL('./dist/', import.meta.url));
import {APP_VERSION} from './lib/app-version.mjs';
const types = {'.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.pfb':'application/octet-stream', '.ttf':'font/ttf'};
const policy = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'";

function sendJson(res, status, value) {res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8'}); res.end(JSON.stringify(value));}

// Only the deliberate desktop entry point chooses Windows user defaults.
// Library/fixture callers supply an original store or an explicit data target.
export function desktopStorageOptions({localAppData=process.env.LOCALAPPDATA}={}){
  if(typeof localAppData!=='string'||!localAppData.trim()||!path.isAbsolute(localAppData))throw new TypeError('Windows local application data is unavailable. Open ShipSimple with its desktop launcher.');
  const root=path.resolve(localAppData),directory=path.join(root,'ShipSimple'),networkDirectory=path.join(root,'ShipSimple-Network'),continuityDirectory=path.join(root,'ShipSimple-Continuity'),postageReferenceDirectory=path.join(root,'ShipSimple-Reference'),localAddressDirectory=path.join(root,'ShipSimple-Address-Data');
  for(const target of [directory,networkDirectory,continuityDirectory,postageReferenceDirectory,localAddressDirectory])assertTestStoragePath(target);
  return {storeOptions:{directory},networkOptions:{directory:networkDirectory},continuityOptions:{directory:continuityDirectory},apiOptions:{postageReferenceDirectory,localAddressDirectory}};
}

export async function createAppServer({store,security,apiHandler,publicDir=defaultRoot,fetchImpl=globalThis.fetch,storeNetworkRuntime,networkOptions,continuityRuntime,continuityOptions,apiOptions={},storeOptions={},securityOptions={},releaseOptions={},maintenanceOptions,lifecycleOptions,otaOptions}={}) {
  if(maintenanceOptions){const pause=readUpdatePause(maintenanceOptions.readPauseState);if(pause.paused)return createUpdateMaintenanceServer({release:releaseOptions.identity||RUNNING_RELEASE,initialPause:pause,...maintenanceOptions});}
  const customApi=!!apiHandler,releaseIdentity=releaseOptions.identity||RUNNING_RELEASE,enforceRelease=releaseOptions.enforceBrowser??(!store&&!customApi);
  // Validate original intent before continuity lookup or staged restore can read
  // or activate anything. Never discard an unsupported memory flag first.
  if(!store){const target=resolveStorageTarget(storeOptions,{name:'Application settings',supportsMemory:false});storeOptions={...storeOptions,directory:target.directory};}
  const originalDirectory=store?.directory||storeOptions.directory;
  if(originalDirectory)assertTestStoragePath(originalDirectory);
  if(!customApi&&!storeNetworkRuntime&&originalDirectory){
    if(!networkOptions)throw new TypeError('A native application server needs an explicit register connection directory or memory connection mode. Use the desktop launcher for normal Windows startup.');
    resolveStorageTarget(networkOptions,{name:'Register connection',supportsMemory:true});
  }
  if(continuityOptions&&Object.hasOwn(continuityOptions,'directory')&&(typeof continuityOptions.directory!=='string'||!continuityOptions.directory.trim()))throw new TypeError('Continuity needs its explicit original directory.');
  if(originalDirectory){const parent=path.dirname(originalDirectory),base=path.basename(originalDirectory);apiOptions={postageReferenceDirectory:path.join(parent,base+'-Reference'),localAddressDirectory:path.join(parent,base+'-Address-Data'),...apiOptions};for(const target of [apiOptions.postageReferenceDirectory,apiOptions.localAddressDirectory])if(target!==undefined&&target!==null)assertTestStoragePath(target);}
  const checkRelease=(req,url)=>{if(!enforceRelease||!mutation(req.method))return;assertReleaseToken(req.headers['x-shipsimple-browser-release'],releaseIdentity);if(url.pathname.startsWith('/api/helper/')&&req.headers['x-shipsimple-helper-protocol']!==undefined&&req.headers['x-shipsimple-helper-protocol']!=='1')throw new SecurityError(409,'Update the ShipSimple browser helper before using it again.','RELEASE_HELPER_MISMATCH');};
  const continuityModule=!customApi||continuityRuntime?await import('./lib/continuity-runtime.mjs'):null;
  const continuityDirectory=continuityOptions?.directory||(originalDirectory?path.join(path.dirname(originalDirectory),path.basename(originalDirectory)+'-Continuity'):undefined);
  if(continuityDirectory)assertTestStoragePath(continuityDirectory);
  const bootstrap=!customApi&&!continuityRuntime&&(!store||store.directory||continuityOptions?.directory)?await continuityModule.readContinuityBootstrap({...continuityOptions,directory:continuityDirectory}):null;
  if(!store){
    const target=bootstrap?.activeDirectory||storeOptions.directory;
    assertTestStoragePath(target);
    const {applyPendingRestore}=await import('./lib/backups.mjs');
    if(target)await applyPendingRestore({directory:target,cipher:storeOptions.cipher,restrictPermissions:storeOptions.restrictPermissions});
    store=await createStore({...storeOptions,...(target?{directory:target}:{})});
  }else if(bootstrap?.activeDirectory&&path.resolve(store.directory||'')!==path.resolve(bootstrap.activeDirectory)){
    // An injected test store must supply its own cipher before reopening a
    // materialized generation. Production startup chooses this before any read.
    store=await createStore({...storeOptions,directory:bootstrap.activeDirectory});
    security=undefined;
  }
  security??=createSecurity({store,...securityOptions});
  let runtime=storeNetworkRuntime,continuity=continuityRuntime,server,listening=false,reloading=false,closing;
  const makeNetwork=async()=>{const {createStoreNetworkRuntime}=await import('./lib/store-network-runtime.mjs');return createStoreNetworkRuntime({store,security,...networkOptions});};
  const attach=()=>{runtime?.setApi?.(apiHandler,dispatchApi);continuity?.setBusiness?.({store,security,networkRuntime:runtime});continuity?.setBackgroundHooks?.({tick:()=>apiHandler.backgroundTick?.(),pause:()=>apiHandler.pauseBackground?.(),drain:()=>apiHandler.drain?.()});if(server){server.storeNetworkRuntime=runtime;server.continuityRuntime=continuity;}};
  const buildApi=async()=>{const {createApi}=await import('./lib/api.mjs');apiHandler=createApi({...apiOptions,store,security,fetchImpl,...(runtime?{printer:runtime.printer,storeNetwork:runtime}:{}),continuityRuntime:continuity,coordinatedBackground:!!continuity});};
  const reloadBusiness=async({directory,continuityRuntime:checkedRuntime,assertWritable})=>{
    if(reloading||!directory||checkedRuntime!==continuity||typeof assertWritable!=='function')throw new SecurityError(503,'The checked store reload is unavailable.','continuity_reload_refused');
    const controller=continuity.controller(),operation=controller?.current?.();if(!operation?.activation)throw new SecurityError(503,'The store can only move within its checked activation.','continuity_reload_refused');
    reloading=true;
    try{
      const {runContinuityOperation}=await import('./lib/continuity-context.mjs');
      return await runContinuityOperation(controller,operation,async()=>{
        assertWritable();await apiHandler.shutdownForContinuity?.();await runtime?.shutdownForContinuity?.();assertWritable();
        const nextStore=await createStore({...storeOptions,directory}),nextSecurity=createSecurity({store:nextStore,...securityOptions});assertWritable();
        store=nextStore;security=nextSecurity;runtime=await makeNetwork();await buildApi();attach();assertWritable();if(listening)await runtime?.onListening?.();assertWritable();return {reloaded:true};
      });
    }finally{reloading=false;}
  };
  if(!customApi){
    if(!runtime&&(store.directory||networkOptions))runtime=await makeNetwork();
    continuity??=await continuityModule.createContinuityRuntime({...continuityOptions,directory:continuityDirectory,store,security,networkRuntime:runtime,reloadBusiness,isEmptyLocalStore:async options=>{if(runtime?.continuityInfo?.().mode!=='standalone')return false;const check=await apiHandler.emptyStoreGuard(options);return check();},authorizeOwner:session=>apiHandler.authorizeOwnerNow(session)});
    await buildApi();
  }
  const dispatchApi=async(req,res,url,auth)=>{
    checkRelease(req,url);apiHandler.guardUpdates?.(req,url);
    if(url.pathname==='/api/health'&&req.method==='GET'){sendJson(res,200,{app:'shipsimple',protocol:2,version:APP_VERSION,status:'ok',release:releaseIdentity});return true;}
    const work=async response=>{const session=security.getSession(req,response,auth||runtime?.localContext?.());return runWithStation(auth||stationFromSession(session),async()=>{runtime?.noteMutation?.(req,response,url);return apiHandler(req,response,url,{store,security,session});});};
    return continuity?continuity.wrapBusiness(req,res,url,work):work(res);
  };
  attach();
  let shutdownRequested=false;
  const requestGracefulExit=async()=>{
    if(shutdownRequested)return;
    shutdownRequested=true;
    if(typeof lifecycleOptions?.onShutdown==='function'){await lifecycleOptions.onShutdown();return;}
    try{server?.closeAllConnections?.();server?.close?.();}catch{}
    await closeResources().catch(()=>{});
  };
  const otaEnabled=Boolean(otaOptions?.enabled??(!customApi&&!isIsolatedTestProcess()&&Boolean(originalDirectory)));
  const otaUpdater=createGitHubOtaUpdater({fetchImpl,enabled:otaEnabled,onBeforeInstall:requestGracefulExit,...(otaOptions||{})});
  const otaApi=(!customApi||otaOptions)?createGitHubOtaApi({updater:otaUpdater,getSecurity:()=>security,getStore:()=>store}):null;
  const lifecycle=createDesktopLifecycle({
    ...(lifecycleOptions||{}),
    getKeepAliveHost:()=>Boolean(continuity?.enabled?.()||runtime?.continuityInfo?.()?.mode==='hub'),
    getOtaSummary:()=>otaUpdater.summary(),
    onShutdown:requestGracefulExit,
  });
  const root=await realpath(publicDir);
  server=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Content-Security-Policy',policy);res.setHeader('X-Frame-Options','DENY');res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=(), payment=()');
    try{
      const address=req.socket.localAddress;
      if(!['127.0.0.1','::ffff:127.0.0.1'].includes(address)||req.headers.host!==`127.0.0.1:${req.socket.localPort}`)throw new SecurityError(403,'ShipSimple is available only on this computer.','host_rejected');
      if(!req.url?.startsWith('/')||req.url.startsWith('//'))throw new SecurityError(400,'Invalid request.','invalid_request');
      const url=new URL(req.url,`http://${req.headers.host}`);
      if(url.pathname==='/api/health'&&req.method==='GET')return sendJson(res,200,{app:'shipsimple',protocol:2,version:APP_VERSION,status:'ok',release:releaseIdentity});
      if(url.pathname.startsWith('/api/lifecycle/')&&lifecycle.handle(req,res,url))return;
      if(url.pathname.startsWith('/api/')){
        if(url.pathname==='/api/release'&&req.method==='GET')return sendJson(res,200,{release:releaseIdentity,enforced:enforceRelease});
        checkRelease(req,url);apiHandler.guardUpdates?.(req,url);
        if(otaApi&&url.pathname.startsWith('/api/ota/')){const session=security.getSession(req,res,runtime?.localContext?.());if(await otaApi.handle(req,res,url,session))return;}
        // A protective lock must discard this browser's credential even when
        // the shared store cannot save its normal sign-out audit. The original
        // request still carries its cookie for the ordinary audited path.
        if(req.method==='POST'&&['/api/staff/sign-out','/api/staff/lock'].includes(url.pathname)&&req.headers.origin===`http://${req.headers.host}`&&/^[a-f0-9]{64}$/.test(req.headers['x-csrf-token']||'')){const originalWriteHead=res.writeHead;res.writeHead=function(status,...args){if(status>=500)this.setHeader('Set-Cookie',`${securityOptions.cookieName||'shipsimple_session'}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);return originalWriteHead.call(this,status,...args);};}
        if(continuity&&await continuity.handleLocal(req,res,url))return;
        if(continuity?.enabled?.()&&req.method==='POST'&&/^\/api\/store-network\/(?:join|resume|repair)$/.test(url.pathname))throw new SecurityError(409,'Automatic backup is using this connection. Open Keep the store running before changing this PC.','NETWORK_CONTINUITY_MANAGED');
        if(runtime&&await runtime.handleLocal(req,res,url))return;
        if(runtime&&await runtime.forwardIfClient(req,res))return;
        if(await dispatchApi(req,res,url))return;
        return sendJson(res,404,{error:'This action was not found.',code:'not_found'});
      }
      if(!['GET','HEAD'].includes(req.method))throw new SecurityError(405,'This action is not available.','method_not_allowed');
      let requested;try{requested=decodeURIComponent(url.pathname);}catch{throw new SecurityError(400,'Invalid request.','invalid_request');}
      if(requested.includes('\\')||requested.includes('\0')||requested.split('/').includes('..'))throw new SecurityError(404,'Not found.','not_found');
      const landing=continuity?.backendMode?.()==='arbiter'?'witness-status.html':'index.html',target=path.resolve(root,requested==='/'?landing:requested.slice(1));
      if(!target.startsWith(root+path.sep)||!types[path.extname(target).toLowerCase()])throw new SecurityError(404,'Not found.','not_found');
      let actual,data;try{actual=await realpath(target);if(!actual.startsWith(root+path.sep))throw Error();data=await readFile(actual);}catch{throw new SecurityError(404,'Not found.','not_found');}
      if(path.extname(actual).toLowerCase()==='.html')data=Buffer.from(data.toString('utf8').replace('<head>','<head><meta name="shipsimple-release" content="'+releaseToken(releaseIdentity)+'">'));
      res.writeHead(200,{'Content-Type':types[path.extname(actual).toLowerCase()]});res.end(req.method==='HEAD'?undefined:data);
    }catch(error){
      if(res.headersSent)return res.end();
      const safe=['ContinuityError','StoreNetworkError','StationPrintError'].includes(error?.name)||error instanceof SecurityError||(Number.isInteger(error.status)&&error.status>=400&&error.status<500);
      sendJson(res,safe?error.status||503:500,{error:safe?error.message:'ShipSimple could not complete this request. Please try again.',code:safe?error.code||'request_rejected':'internal_error'});
    }
  });
  server.requestTimeout=120000;server.headersTimeout=15000;server.keepAliveTimeout=5000;server.maxHeadersCount=50;
  const closeResources=()=>closing??=(async()=>{lifecycle.close();await continuity?.close?.();await runtime?.close?.();await apiHandler.close?.();})();
  server.once('listening',()=>{listening=true;server.startupPromise=(async()=>{await runtime?.onListening?.();await continuity?.onListening?.();})();server.startupPromise.catch(()=>{});});
  server.releaseIdentity=releaseIdentity;server.storeNetworkRuntime=runtime;server.continuityRuntime=continuity;server.desktopLifecycle=lifecycle;server.otaUpdater=otaUpdater;server.closeResources=closeResources;
  server.on('close',()=>{listening=false;closeResources().catch(()=>{});});
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const rawPort = Number(process.env.SHIPSIMPLE_PORT || 4173);
    const port = Number.isInteger(rawPort) && rawPort >= 1024 && rawPort <= 65535 ? rawPort : 4173;
    let server;
    const shutdownDesktop = async () => {
      const failsafe = setTimeout(() => process.exit(0), 2500);
      failsafe.unref?.();
      try {
        server?.closeAllConnections?.();
        await new Promise(resolve => server ? server.close(() => resolve()) : resolve());
        await server?.closeResources?.();
      } catch {}
      process.exit(0);
    };
    server = await createAppServer({
      ...desktopStorageOptions(),
      lifecycleOptions: {onShutdown: shutdownDesktop},
    });
    process.once('SIGINT', () => void shutdownDesktop());
    process.once('SIGTERM', () => void shutdownDesktop());
    server.on('error', error => {
      const message = error.code === 'EADDRINUSE' ? `ShipSimple port ${port} is already in use. Close the other service and try again.` : 'ShipSimple could not start. Please use the desktop launcher.';
      if (process.send) process.send({type: 'shipsimple-start-error', message});
      else console.error(message);
      process.exitCode = 1;
    });
    server.listen(port, '127.0.0.1', () => console.log(`ShipSimple is ready at http://127.0.0.1:${port}`));
  } catch (error) {
    if (process.send) process.send({type: 'shipsimple-start-error', message: error.message});
    else console.error(error.message);
    process.exitCode = 1;
  }
}
