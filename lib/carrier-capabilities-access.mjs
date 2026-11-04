import {currentStation,stationFromSession,assertStationCurrent} from './station-context.mjs';
import {bindOwnerAuthorization} from './owner-authorization.mjs';
import {carrierLocation,capabilityFail} from './carrier-capabilities.mjs';
// Called at API entry, before the first service, gate or body await.
export function carrierCapabilityEntry({session,security,staffEngineNow,settingsNow,owner=true}){
 const identity=()=>{const p=staffEngineNow()?.publicState(session).current;return JSON.stringify(p?[p.id,p.name,p.role,p.signInKey,p.signedInAt]:null);};
 if(owner)security.requireManager(session);const expected=identity(),lease=session.managerLeaseId,epoch=session.managerCredentialEpoch,physical=currentStation(),station=stationFromSession(session),stationKey=JSON.stringify(station),location=carrierLocation(settingsNow());
 const check=()=>{assertStationCurrent(physical);if(owner)security.requireManager(session);if(identity()!==expected||JSON.stringify(stationFromSession(session))!==stationKey||owner&&(session.managerLeaseId!==lease||session.managerCredentialEpoch!==epoch))capabilityFail('CARRIER_PROGRAM_ACCESS_CHANGED','The employee, owner access or register changed. Reopen Carrier programs.',401);if(carrierLocation(settingsNow()).fingerprint!==location.fingerprint)capabilityFail('CARRIER_PROGRAM_LOCATION_CHANGED','The store address changed. Show the latest location before recording approval.');const engine=staffEngineNow(),actor=engine?.authorize(session,owner?'owner':'counter',{touch:false});if(actor?.then){actor.catch?.(()=>{});capabilityFail('CARRIER_PROGRAM_ACCESS_CHANGED','Finish signing in before opening carrier programs.',401);}const person=engine?.publicState(session).current;if(!actor||!person)capabilityFail('CARRIER_PROGRAM_EMPLOYEE_REQUIRED','Sign in with your employee PIN before continuing.',401);return {staffId:person.id,name:person.name};};
 if(owner)bindOwnerAuthorization(Symbol('carrier-program-request'),check);
 return {check,location,station:{id:station.stationId,name:station.stationName}};
}
