import {SealedRescueError,SEALED_RESCUE_MIME} from './sealed-rescue.mjs';
import {BackupError} from './backups.mjs';
import {stationFromSession} from './station-context.mjs';
const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
/** Parent API owns host/origin/CSRF/body bounds. This separate route family
 * requires current owner authorization again after every asynchronous step. */
export function createSealedRescueApi({rescue,security}={}){
 if(!rescue||!security)throw TypeError('Sealed rescue routes need owner security and a rescue service.');
 return {async handle(req,res,url,session,payload,requestAccess){
  if(!url.pathname.startsWith('/api/rescue/'))return false;
  const authorizeNow=()=>{security.requireManager(session);if(typeof requestAccess?.authorizeNow!=='function')throw new SealedRescueError('RESCUE_OWNER_REQUIRED','Reopen owner rescue access before continuing.',401);const actor=requestAccess.authorizeNow();if(actor&&typeof actor.then==='function'){actor.catch?.(()=>{});throw new SealedRescueError('RESCUE_OWNER_REQUIRED','The owner check must finish before rescue work.',401);}if(!actor||actor.kind!=='owner'||actor.authenticated!==true)throw new SealedRescueError('RESCUE_OWNER_REQUIRED','Unlock owner access before using sealed rescue.',401);return true;};
  try{
   authorizeNow();const route=url.pathname;
   if(req.method==='GET'&&route==='/api/rescue/status'){const value=await rescue.status();authorizeNow();json(res,200,value);return true;}
   if(req.method==='GET'&&route==='/api/rescue/saved'){const value=await rescue.savedFiles({cursor:url.searchParams.get('cursor')},{authorizeNow});authorizeNow();json(res,200,value);return true;}
   if(req.method==='GET'&&route==='/api/rescue/review'){const value=await rescue.reviewStatus(undefined,{authorizeNow});authorizeNow();json(res,200,value);return true;}
   const download=route.match(/^\/api\/rescue\/([a-f0-9-]{36})\/download$/);if(req.method==='GET'&&download){const result=await rescue.download(download[1],{authorizeNow});authorizeNow();res.writeHead(200,{'Content-Type':SEALED_RESCUE_MIME,'Content-Length':result.bytes.length,'Content-Disposition':`attachment; filename="${result.filename}"`,'Cache-Control':'no-store'});res.end(result.bytes);return true;}
   const actions={'/api/rescue/capture':'capture','/api/rescue/inspect':'inspect','/api/rescue/quarantine':'quarantine','/api/rescue/restore':'stageRestore','/api/rescue/review':'finishReview'},action=actions[route];if(req.method!=='POST'||!action){json(res,404,{code:'RESCUE_ACTION_NOT_FOUND',error:'That sealed rescue action is not available.'});return true;}
   security.rateLimit?.(session,'rescue:'+action,{limit:8,windowMs:15*60*1000});const result=await rescue[action](payload,{authorizeNow,actorNow:()=>requestAccess.recordActorNow()});authorizeNow();json(res,200,result);return true;
  }catch(error){if(!(error instanceof SealedRescueError||error instanceof BackupError||error?.name==='SealedRescueError'))throw error;json(res,error.status||400,{code:error.code,error:error.message});return true;}
 }};
}
