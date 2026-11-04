import {employeeRequestScope} from './employee-request-scope.mjs';
import {stationFromSession} from './station-context.mjs';
/** entry was captured synchronously before the staff service's first await. */
export function createSupportHealthAccess({entry,session,staffEngine,security}){
 if(typeof entry!=='function')throw TypeError('Owner health needs its original request access.');entry();
 const current=employeeRequestScope({session,staffEngine,security,owner:true}),check=()=>{entry();current();security.requireManager(session);return true;};check();
 const scoped=Object.create(session);scoped.counterPermissionCheckNow=permission=>{check();const actor=staffEngine.authorize(session,permission,{touch:false});if(actor?.then){actor.catch?.(()=>{});throw Error('Owner health requires a synchronous current identity.');}check();return actor;};scoped.counterPermissionCheck=async permission=>scoped.counterPermissionCheckNow(permission);
 return {check,session:scoped,station:stationFromSession(session)};
}
