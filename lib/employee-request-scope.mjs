import {stationFromSession,currentStation,assertStationCurrent} from './station-context.mjs';
import {StaffError} from './staff.mjs';
/** Capture before body/service awaits; no later employee or owner lease adoption. */
export function employeeRequestScope({session,staffEngine,security,owner=false}){
 const person=()=>{const p=staffEngine.publicState(session).current;return JSON.stringify(p?[p.id,p.name,p.role,p.signInKey,p.signedInAt]:null);},expected=person(),physical=currentStation(),station=JSON.stringify(stationFromSession(session)),lease=session.managerLeaseId,epoch=session.managerCredentialEpoch;
 return ()=>{assertStationCurrent(physical);if(person()!==expected||JSON.stringify(stationFromSession(session))!==station||owner&&(session.managerLeaseId!==lease||session.managerCredentialEpoch!==epoch))throw new StaffError('STAFF_SIGN_IN_CHANGED','The signed-in employee or owner access changed. Review this action again.',409);if(owner)security.requireManager(session);return true;};
}
