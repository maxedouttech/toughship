import {stationFromSession,currentStation,assertStationCurrent} from './station-context.mjs';
import {bindOwnerAuthorization} from './owner-authorization.mjs';
import {workDraftRequestSession} from './work-draft-context.mjs';
import {RegisterError} from './register.mjs';
/** Capture before body/gate waits. A later sign-in may not approve an older
 * request, even when it uses the same owner unlock or the same employee PIN. */
export function createIdentifierRequestAccess({session,staffEngine,security}){
 const identity=()=>{const p=staffEngine.publicState(session).current;return JSON.stringify(p?[p.id,p.role,p.signedInAt,p.signInKey]:null);},expected=identity(),lease=session.managerLeaseId,station=stationFromSession(session),device=currentStation();
 const check=()=>{security.requireManager(session);const now=stationFromSession(session),physical=currentStation();assertStationCurrent(device);if(identity()!==expected||session.managerLeaseId!==lease||now.stationId!==station.stationId||now.stationName!==station.stationName||physical.deviceId!==undefined&&(physical.deviceId!==device.deviceId||physical.deviceGeneration!==device.deviceGeneration))throw new RegisterError('REGISTER_IDENTIFIER_ACCESS_CHANGED','The employee, owner approval or register changed. Reopen extra product codes and review this action again.',401);const actor=staffEngine.authorize(session,'owner',{touch:false});if(actor?.then){actor.catch?.(()=>{});throw new RegisterError('REGISTER_INVENTORY_ACCESS_REQUIRED','The owner check must finish before saving product codes.',401);}if(actor?.kind!=='owner'||actor.authenticated!==true)throw new RegisterError('REGISTER_INVENTORY_ACCESS_REQUIRED','Unlock Store settings before changing product codes.',401);return true;};
 check();bindOwnerAuthorization(Symbol('catalog-identifier-request'),check);
 return {check,draftSession:workDraftRequestSession({session,staffEngine,security})};
}
