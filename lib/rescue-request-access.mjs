import {stationFromSession} from './station-context.mjs';
import {SealedRescueError} from './sealed-rescue.mjs';
import {bindOwnerAuthorization} from './owner-authorization.mjs';
const fail=()=>{throw new SealedRescueError('RESCUE_ACCESS_CHANGED','The employee, owner approval or register changed. Review this rescue action again.',401);};
/** Captured once by the main API before lazy rescue construction or body reads.
 * Do not put these hooks on a shared mutable session between requests. */
export function createRescueRequestAccess({session,staffEngine,security}={}){
 if(!session||!staffEngine||!security)throw TypeError('Rescue access needs the original server session and staff engine.');
 const identity=()=>{const current=staffEngine.publicState(session).current;return JSON.stringify(current?[current.id,current.role,current.signedInAt,current.signInKey]:null);},expected=identity(),lease=session.managerLeaseId??null,station=stationFromSession(session);
 const authorizeNow=()=>{security.requireManager(session);const currentStation=stationFromSession(session);if(identity()!==expected||lease!==(session.managerLeaseId??null)||currentStation.stationId!==station.stationId||currentStation.stationName!==station.stationName)fail();const actor=staffEngine.authorize(session,'owner',{touch:false});if(actor&&typeof actor.then==='function'){actor.catch?.(()=>{});fail();}if(!actor||actor.kind!=='owner'||actor.authenticated!==true)fail();return actor;};
 authorizeNow();bindOwnerAuthorization(Symbol('sealed-rescue-request'),authorizeNow);return Object.freeze({authorizeNow,recordActorNow(){const actor=authorizeNow(),current=staffEngine.publicState(session).current;return {kind:'owner',authenticated:true,name:actor.name||'Owner',...(current?{staffId:current.id,staffName:current.name,role:current.role}:{})};}});
}
