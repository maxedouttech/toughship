import {stationFromSession} from './station-context.mjs';
import {staffPrivateReadScope} from './staff-owner-read-scope.mjs';
import {bindOwnerAuthorization} from './owner-authorization.mjs';
import {carrierLocation,capabilityFail} from './carrier-capabilities.mjs';
// Called at API entry, before the first service, gate or body await.
export function carrierCapabilityEntry({session,security,staffEngineNow,settingsNow,owner=true}){
 const original=staffPrivateReadScope({session,security,staffEngineNow,owner}),station=stationFromSession(session),location=carrierLocation(settingsNow());
 const check=()=>{try{original();}catch(error){if(['STAFF_SIGN_IN_CHANGED','STAFF_SIGN_IN_REQUIRED','STAFF_ACCESS_CHECK_REQUIRED'].includes(error.code))capabilityFail('CARRIER_PROGRAM_ACCESS_CHANGED','The employee, permissions, owner access or register changed. Reopen Carrier programs.',401);throw error;}if(carrierLocation(settingsNow()).fingerprint!==location.fingerprint)capabilityFail('CARRIER_PROGRAM_LOCATION_CHANGED','The store address changed. Show the latest location before recording approval.');const engine=staffEngineNow(),actor=engine?.authorize(session,owner?'owner':'counter',{touch:false});if(actor?.then){actor.catch?.(()=>{});capabilityFail('CARRIER_PROGRAM_ACCESS_CHANGED','Finish signing in before opening carrier programs.',401);}const person=engine?.publicState(session).current;if(!actor||!person)capabilityFail('CARRIER_PROGRAM_EMPLOYEE_REQUIRED','Sign in with your employee PIN before continuing.',401);return {staffId:person.id,name:person.name};};
 if(owner)bindOwnerAuthorization(Symbol('carrier-program-request'),check);
 return {check,location,station:{id:station.stationId,name:station.stationName}};
}
