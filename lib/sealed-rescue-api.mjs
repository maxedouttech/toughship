import {SealedRescueError,SEALED_RESCUE_MIME} from './sealed-rescue.mjs';
import {BackupError} from './backups.mjs';
import {stationFromSession} from './station-context.mjs';
const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
/** Parent API owns host/origin/CSRF/body bounds. This separate route family
 * requires current owner authorization again after every asynchronous step. */
export function createSealedRescueApi({rescue,security}={}){
 if(!rescue||!security)throw TypeError('Sealed rescue routes need owner security and a rescue service.');
 return {async handle(req,res,url,session,payload){
  if(!url.pathname.startsWith('/api/rescue/'))return false;
  const expectedStation=stationFromSession(session),expected=session.rescueOwnerBindingNow?.();
  const authorizeNow=()=>{security.requireManager(session);const station=stationFromSession(session);if(station.stationId!==expectedStation.stationId||station.stationName!==expectedStation.stationName)throw new SealedRescueError('RESCUE_ACCESS_CHANGED','This register changed. Review rescue access again.',401);const actor=session.counterPermissionCheckNow?.('owner');if(!actor||actor.kind!=='owner'||actor.authenticated!==true||actor.then)throw new SealedRescueError('RESCUE_OWNER_REQUIRED','Unlock owner access before using sealed rescue.',401);if(typeof session.rescueOwnerBindingNow==='function'&&session.rescueOwnerBindingNow()!==expected)throw new SealedRescueError('RESCUE_ACCESS_CHANGED','The employee using this register changed. Review rescue access again.',401);return true;};
  try{
   authorizeNow();const route=url.pathname;
   if(req.method==='GET'&&route==='/api/rescue/status'){const value=await rescue.status();authorizeNow();json(res,200,value);return true;}
   const download=route.match(/^\/api\/rescue\/([a-f0-9-]{36})\/download$/);if(req.method==='GET'&&download){const result=await rescue.download(download[1],{authorizeNow});authorizeNow();res.writeHead(200,{'Content-Type':SEALED_RESCUE_MIME,'Content-Length':result.bytes.length,'Content-Disposition':`attachment; filename="${result.filename}"`,'Cache-Control':'no-store'});res.end(result.bytes);return true;}
   const actions={'/api/rescue/capture':'capture','/api/rescue/inspect':'inspect','/api/rescue/quarantine':'quarantine'},action=actions[route];if(req.method!=='POST'||!action){json(res,404,{code:'RESCUE_ACTION_NOT_FOUND',error:'That sealed rescue action is not available.'});return true;}
   security.rateLimit?.(session,'rescue:'+action,{limit:8,windowMs:15*60*1000});const result=await rescue[action](payload,{authorizeNow});authorizeNow();json(res,200,result);return true;
  }catch(error){if(!(error instanceof SealedRescueError||error instanceof BackupError))throw error;json(res,error.status||400,{code:error.code,error:error.message});return true;}
 }};
}
