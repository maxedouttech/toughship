import {currentStation,stationFromSession,assertStationCurrent} from './station-context.mjs';
import {bindOwnerAuthorization} from './owner-authorization.mjs';
import {SecurityError} from './security.mjs';
import {RegisterError} from './register.mjs';

// A request keeps the person and physical register present before body/gate
// waits. Verification timestamps and owner idle-heartbeats are not identities.
export function createRegisterRequestAccess({session,staffEngine,security,permission,directory}){
 const person=()=>{const p=staffEngine.publicState(session).current;return JSON.stringify(p?[p.id,p.role,p.signedInAt,p.signInKey]:null);},expected=person(),station=stationFromSession(session),physical=currentStation(),ownerLease=session.managerLeaseId;
 function check(action=permission){
  const current=stationFromSession(session),device=currentStation();
  // Nested register operations use a narrower station context. The original
  // authenticated connection remains the generation/revocation authority.
  assertStationCurrent(physical);
  if(person()!==expected||current.stationId!==station.stationId||current.stationName!==station.stationName||device.deviceId!==undefined&&(device.deviceId!==physical.deviceId||device.deviceGeneration!==physical.deviceGeneration)){if(permission==='owner')throw new SecurityError(401,'The employee or register changed. Reopen owner access and review this action again.','owner_operator_changed');throw new RegisterError('STAFF_SIGN_IN_CHANGED','The employee or register changed. Sign in and review this action again.',409);}
  if(action==='owner'||permission==='owner'){
   security.requireManager(session);
   if(session.managerLeaseId!==ownerLease)throw new SecurityError(401,'Owner approval changed. Unlock settings and review this action again.','owner_approval_changed');
  }
  const actor=staffEngine.authorize(session,action||'counter',{touch:false});
  if(actor&&typeof actor.then==='function'){Promise.resolve(actor).catch(()=>{});throw new RegisterError('STAFF_SIGN_IN_CHANGED','The employee check must finish before saving. Sign in again.',401);}
  return true;
 }
 check();bindOwnerAuthorization(Symbol('register-request'),()=>check(),{directory});
 return Object.freeze({check});
}
