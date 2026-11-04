import {randomUUID} from 'node:crypto';
import {SecurityError} from './security.mjs';
import {currentStation,stationFromSession,assertStationCurrent} from './station-context.mjs';
import {currentContinuityOperation} from './continuity-context.mjs';

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const fail=(code,message,status=409)=>{throw new SecurityError(status,message,code);};
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const exact=(value,keys)=>object(value)&&Object.keys(value).length===keys.length&&Object.keys(value).every(key=>keys.includes(key));
const json=(res,value)=>{res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
export const isPracticeLaunchPath=path=>['/api/practice/start','/api/practice/launch-context','/api/practice/local-authorization'].includes(path);
export const practiceViewer=state=>state.current?{id:state.current.id,signInKey:state.current.signInKey,role:state.current.role,policyRevision:state.permissionPolicy?.revision??null}:null;

// Request-local only. Descriptors, never closures/ended HTTP operations, cross phases.
export function capturePracticeLaunchAccess({session,security,staffEngineNow,assertAvailable=()=>{}}){
 const physical=currentStation(),operation=currentContinuityOperation(),engine=staffEngineNow();
 if(!engine)fail('PRACTICE_SIGN_IN_REQUIRED','Open the counter and sign in before starting Practice.',401);
 const authority=()=>{if(!operation)return null;const op=operation.operation;if(currentContinuityOperation()!==operation||!op?.open||op.readOnly!==true||typeof op.assertWritable!=='function')fail('PRACTICE_AUTHORITY_CHANGED','Open Practice through the current read-only store connection.');const permit=op.assertWritable();if(!permit||permit.then||typeof permit.id!=='string'||!Number.isSafeInteger(permit.term)||typeof operation.controller?.nodeId!=='string'||typeof operation.controller?.clusterId!=='string'){permit?.catch?.(()=>{});fail('PRACTICE_AUTHORITY_CHANGED','The current read-only authority could not be confirmed.');}return [operation.controller.nodeId,operation.controller.clusterId,permit.id,permit.term];};
 const facts=()=>{const readAuthority=authority();assertAvailable();assertStationCurrent(physical);stationFromSession(session);const actor=engine.authorize(session,'counter',{touch:false});if(actor?.then){actor.catch?.(()=>{});fail('PRACTICE_ACCESS_CHANGED','Sign in again before opening Practice.',401);}if(actor.kind==='owner')security.requireManager(session);const state=engine.publicState(session),station=stationFromSession(session);return {viewer:practiceViewer(state),binding:JSON.stringify([readAuthority,session.id,practiceViewer(state),state.enabled,state.signInRequired,state.permissions?.slice().sort(),station.stationId,physical.deviceId??null,physical.deviceGeneration??null,actor.kind,actor.kind==='owner'?session.managerLeaseId:null,actor.kind==='owner'?session.managerCredentialEpoch:null])};};
 const original=facts();
 const check=()=>{if(currentContinuityOperation()!==operation||operation&&(!operation.operation?.open||typeof operation.operation.assertWritable!=='function'))fail('PRACTICE_AUTHORITY_CHANGED','The original store connection changed. Open Practice again.');if(operation){const result=operation.operation.assertWritable();if(result?.then){result.catch?.(()=>{});fail('PRACTICE_AUTHORITY_CHANGED','The store check must finish before starting Practice.');}}const next=facts();if(next.binding!==original.binding)fail('PRACTICE_ACCESS_CHANGED','The signed-in person or register changed. Open Practice again.');return true;};
 check();return {...original,physical,check};
}

export function createPracticeLaunchAuthorization({security,staffEngineNow,startWorkspace,ownerStore,assertAvailable,now=Date.now,limit=128,ttl=30000}={}){
 const permits=new Map();let closed=false;
 const available=()=>{if(closed)fail('PRACTICE_LAUNCH_CLOSED','This counter is closing. Reopen it before practicing.',503);assertAvailable?.();};
 function capture(session){return capturePracticeLaunchAccess({session,security,staffEngineNow,assertAvailable:available});}
 function sweep(){for(const[id,row]of permits)if(row.expiresAt<=now())permits.delete(id);}
 function ticket(scope,session,payload,url){
  if(!UUID.test(payload.launchId||'')||!UUID.test(payload.requestId||'')||JSON.stringify(payload.viewer)!==JSON.stringify(scope.viewer))fail('PRACTICE_LAUNCH_INVALID','This Practice request changed. Choose Open practice workspace again.');
  const row=permits.get(payload.launchId);if(!row||row.expiresAt<=now()||row.session!==session||row.binding!==scope.binding||row.origin!==url.origin)fail('PRACTICE_LAUNCH_EXPIRED','This Practice request expired or the person changed. Choose Open practice workspace again.');return row;
 }
 return {capture,close(){closed=true;permits.clear();},async handle(req,res,url,session,scope){
  scope.check();if(req.method==='GET'&&url.pathname==='/api/practice/launch-context'){
   security.rateLimit(session,'practice-context',{limit:12,windowMs:60000});sweep();if(permits.size>=limit)fail('PRACTICE_LAUNCH_BUSY','Other Practice windows are opening. Wait a moment and try again.',429);
   const launchId=randomUUID(),expiresAt=now()+ttl;permits.set(launchId,{session,binding:scope.binding,origin:url.origin,expiresAt,requestId:null,bootId:null,phase:'ready'});scope.check();return json(res,{launchId,expiresAt,viewer:scope.viewer});
  }
  if(req.method!=='POST')fail('PRACTICE_LAUNCH_METHOD','Open Practice from the counter Quick guide.',405);security.assertMutation(req,session);const payload=await security.readJson(req,2048);scope.check();security.rateLimit(session,'practice-launch',{limit:24,windowMs:60000});
  if(url.pathname==='/api/practice/start'){
   if(scope.physical.deviceId)fail('PRACTICE_LOCAL_REQUIRED','Open Practice from this register’s local counter.',403);
   let row;if(Object.keys(payload).length){if(!exact(payload,['launchId','requestId','viewer']))fail('PRACTICE_LAUNCH_INVALID','Choose Open practice workspace again.');row=ticket(scope,session,payload,url);if(row.phase!=='ready')fail('PRACTICE_LAUNCH_USED','This original Practice request has already been used.');row.phase='consumed';row.requestId=payload.requestId;}
   const result=await startWorkspace({ownerStore,returnUrl:url.origin+'/'});let data;try{scope.check();data=result.workspace.public();JSON.stringify(data);scope.check();}catch(error){await result.releaseUnreturned?.();throw error;}result.markReturned?.();return json(res,data);
  }
  if(url.pathname!=='/api/practice/local-authorization'||!scope.physical.deviceId||!exact(payload,['launchId','requestId','viewer','bootId','phase'])||!UUID.test(payload.bootId||'')||!['prepare','confirm'].includes(payload.phase))fail('PRACTICE_LOCAL_REQUIRED','Use this paired register’s original Practice button.',403);
  const row=ticket(scope,session,payload,url);if(payload.phase==='prepare'){
   if(row.phase!=='ready')fail('PRACTICE_LAUNCH_USED','This original Practice request has already been used.');row.phase='prepared';row.requestId=payload.requestId;row.bootId=payload.bootId;
  }else{if(row.phase!=='prepared'||row.requestId!==payload.requestId||row.bootId!==payload.bootId)fail('PRACTICE_LAUNCH_USED','This original Practice permission is no longer available.');row.phase='consumed';}
  scope.check();return json(res,{authorized:true,launchId:payload.launchId,requestId:payload.requestId,bootId:payload.bootId,phase:payload.phase,returnUrl:url.origin+'/',expiresAt:row.expiresAt});
 }};
}
