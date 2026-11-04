import {createOwnerSecurity} from './owner-security.mjs';
import {stationFromSession} from './station-context.mjs';
import {SecurityError} from './security.mjs';
export function ownerSecurityRequestSession({session,staffEngine}={}){
 const person=()=>staffEngine.publicState(session).current,binding=()=>{const current=person();return JSON.stringify(current?[current.id,current.role,current.signedInAt,current.signInKey]:null);},expected=binding(),station=stationFromSession(session),lease=session.managerLeaseId;
 const check=({owner=false}={})=>{const current=stationFromSession(session);if(current.stationId!==station.stationId||current.stationName!==station.stationName||binding()!==expected)throw new SecurityError(401,'The employee or register changed. Reopen Owner access.','owner_operator_changed');if(owner&&session.managerLeaseId!==lease)throw new SecurityError(401,'Owner approval changed. Unlock settings and review this action again.','owner_approval_changed');return true;};
 const scoped={...session,ownerCredentialRequestCheckNow:check,ownerCredentialStaffNow:()=>{check();return person();}};for(const key of ['managerUnlocked','managerUntil','managerLeaseId','managerCredentialEpoch'])Object.defineProperty(scoped,key,{enumerable:true,get:()=>session[key]});return scoped;
}
const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
export function createOwnerSecurityApi(options){const service=createOwnerSecurity(options),security=options.security;return {service,async handle(req,res,url,session,payload){
 if(!url.pathname.startsWith('/api/owner-security/'))return false;
 if(req.method==='GET'){
  if(url.pathname==='/api/owner-security/recovery-status')return send(res,200,service.recoveryStatus());
  const ownerCheck=()=>{session.ownerCredentialRequestCheckNow?.({owner:true});security.requireManager(session);};
  if(url.pathname==='/api/owner-security/status'){ownerCheck();const value=await service.status(session);ownerCheck();return send(res,200,value);}
  const receipt=url.pathname.match(/^\/api\/owner-security\/requests\/([a-f0-9-]{36})$/);if(receipt){ownerCheck();const value=await service.receipt(session,receipt[1]);ownerCheck();return send(res,200,value);}
 }
 if(req.method==='POST'){
  security.assertMutation(req,session);security.rateLimit(session,'owner-security',{limit:20,windowMs:15*60000});
  const method={'/api/owner-security/history/protect':'protectHistory','/api/owner-security/change':'change','/api/owner-security/recovery/prepare':'prepareRecovery','/api/owner-security/recovery/confirm':'confirmRecovery','/api/owner-security/recover':'recover'}[url.pathname];
  if(method)return send(res,200,await service[method](session,payload));
 }
 return send(res,404,{code:'owner_security_route',error:'This owner-access action was not found.'});
}};}
