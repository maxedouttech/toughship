import {employeeRequestScope} from './employee-request-scope.mjs';
import {stationFromSession} from './station-context.mjs';
/** Capture owner, employee generation and physical station before body/gate awaits. */
export function retailTagRequestSession({session,staffEngine,security}){
 const assertNow=employeeRequestScope({session,staffEngine,security,owner:true});assertNow();const owned=Object.create(session);
 owned.retailTagRequestAssertNow=assertNow;
 owned.counterPermissionCheckNow=permission=>{assertNow();return session.counterPermissionCheckNow(permission);};
 owned.inventoryEmployeeNow=()=>{assertNow();stationFromSession(session);return staffEngine.actor(session,{touch:false})||staffEngine.authorize(session,'owner',{touch:false});};
 return owned;
}
