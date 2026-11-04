import {currentStation,stationFromSession,assertStationCurrent} from './station-context.mjs';
import {StaffError} from './staff.mjs';
// Capture synchronously, including before the staff service's first lazy await.
// A service that has not opened yet cannot have an in-memory signed-in employee.
export function staffPrivateReadScope({session,security,staffEngineNow,owner=false}={}){
 const sync=value=>{if(value?.then){Promise.resolve(value).catch(()=>{});throw new StaffError('STAFF_ACCESS_CHECK_REQUIRED','The original employee check must finish before continuing.',401);}return value;};
 const person=()=>{const engine=sync(staffEngineNow()),state=sync(engine?.publicState(session)),p=state?.current,policy=state?.permissionPolicy;return {employee:!!p,binding:JSON.stringify([p?[p.id,p.name,p.role,p.signInKey,p.signedInAt]:null,policy?[policy.version,policy.revision]:null])};};
 if(owner)security.requireManager(session);const expected=person(),lease=session.managerLeaseId,epoch=session.managerCredentialEpoch,physical=currentStation(),station=JSON.stringify(stationFromSession(session));
 return (requireOwner=false)=>{const needsOwner=owner||requireOwner===true;assertStationCurrent(physical);const current=currentStation();if(needsOwner)security.requireManager(session);const actual=person();if(needsOwner)security.requireManager(session);if(expected.employee&&!actual.employee)throw new StaffError('STAFF_SIGN_IN_REQUIRED','Sign in again before opening the original private view.',401);if(actual.binding!==expected.binding||needsOwner&&(session.managerLeaseId!==lease||session.managerCredentialEpoch!==epoch)||JSON.stringify(stationFromSession(session))!==station||current.stationId!==physical.stationId||current.deviceId!==undefined&&current.deviceId!==physical.deviceId||current.deviceGeneration!==undefined&&current.deviceGeneration!==physical.deviceGeneration)throw new StaffError('STAFF_SIGN_IN_CHANGED',needsOwner?'The employee or owner approval changed. Reopen the original staff result.':'The signed-in employee or register changed. Reopen the original private view.',409);return true;};
}

export function staffOwnerReadScope(options={}){return staffPrivateReadScope({...options,owner:true});}
