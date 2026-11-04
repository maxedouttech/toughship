import {stationFromSession} from './station-context.mjs';

const fail=(code,message,status=409)=>{throw Object.assign(new Error(message),{name:'WorkDraftError',code,status});};
const identity=current=>JSON.stringify(current?[current.id,current.role,current.signedInAt,current.signInKey]:null);

/** Request-local hooks retain the original session identity through async saves.
 * Content ownership always uses the server's current staff ID, never a payload ID. */
export function workDraftRequestSession({session,staffEngine,security,verifyResultNow}={}){
 if(!session||!staffEngine||!security)throw TypeError('Draft requests need current counter authorization.');
 const originalIdentity=identity(staffEngine.publicState(session).current),initialStation=stationFromSession(session),stationKey=JSON.stringify([initialStation.stationId,initialStation.stationName]),ownerLeaseId=session.managerLeaseId??null;
 const ownerNow=()=>{security.requireManager(session);if((session.managerLeaseId??null)!==ownerLeaseId)fail('WORK_DRAFT_OWNER_CHANGED','Owner approval changed. Reopen and review this draft action again.',401);return true;};
 const actorNow=(permission='counter')=>{
  const station=stationFromSession(session);if(JSON.stringify([station.stationId,station.stationName])!==stationKey)fail('WORK_DRAFT_STATION_CHANGED','This register changed. Reopen your saved typing.');
  if(permission==='owner')ownerNow();staffEngine.authorize(session,permission,{touch:false});
  const current=staffEngine.publicState(session).current;if(!current||identity(current)!==originalIdentity)fail('WORK_DRAFT_EMPLOYEE_CHANGED','The person using this register changed. Sign in again to open your saved typing.',401);
  return {staffId:current.id,name:current.name,role:current.role,signInKey:current.signInKey,authGeneration:current.signInKey,stationId:station.stationId,stationName:station.stationName};
 };
 const scoped={...session,workDraftActorNow:actorNow};
 Object.defineProperties(scoped,{managerUnlocked:{enumerable:true,get:()=>session.managerUnlocked},managerUntil:{enumerable:true,get:()=>session.managerUntil}});
 scoped.workDraftCapacityOwnerNow=()=>{const station=stationFromSession(session);if(JSON.stringify([station.stationId,station.stationName])!==stationKey)fail('WORK_DRAFT_STATION_CHANGED','This register changed. Reopen saved typing.');return ownerNow();};
 scoped.workDraftTargetNow=staffId=>{actorNow('owner');const target=staffEngine.admin(session).people.find(person=>person.id===staffId&&person.active);if(!target)fail('WORK_DRAFT_TARGET_INVALID','Choose an active employee for this handover.');return {staffId:target.id,name:target.name,role:target.role};};
 if(verifyResultNow)scoped.workDraftResultNow=(...args)=>{actorNow('counter');return verifyResultNow(...args);};
 return scoped;
}
