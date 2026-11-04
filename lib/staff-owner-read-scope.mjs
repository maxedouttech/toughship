import {currentStation,stationFromSession,assertStationCurrent} from './station-context.mjs';
import {StaffError} from './staff.mjs';
// Capture synchronously, including before the staff service's first lazy await.
// A service that has not opened yet cannot have an in-memory signed-in employee.
export function staffOwnerReadScope({session,security,staffEngineNow}={}){
 const person=()=>{const p=staffEngineNow()?.publicState(session).current;return JSON.stringify(p?[p.id,p.name,p.role,p.signInKey,p.signedInAt]:null);};
 security.requireManager(session);const expected=person(),lease=session.managerLeaseId,epoch=session.managerCredentialEpoch,physical=currentStation(),station=JSON.stringify(stationFromSession(session));
 return ()=>{assertStationCurrent(physical);security.requireManager(session);if(person()!==expected||session.managerLeaseId!==lease||session.managerCredentialEpoch!==epoch||JSON.stringify(stationFromSession(session))!==station)throw new StaffError('STAFF_SIGN_IN_CHANGED','The employee or owner approval changed. Reopen the original staff result.',409);return true;};
}
