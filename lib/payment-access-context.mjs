import {AsyncLocalStorage} from 'node:async_hooks';
import {currentStation,stationFromSession,assertStationCurrent} from './station-context.mjs';
import {StaffError} from './staff.mjs';
const context=new AsyncLocalStorage();
const fail=()=>{throw new StaffError('STAFF_SIGN_IN_CHANGED','The original employee, register or approval changed. Check the original saved result before continuing.',409);};
/** Captured before the first await. This check guards preparation and new effects,
 * never persistence of an outcome already returned by a provider or device. */
export function capturePaymentAccess({session,security,staffEngineNow,permission='counter'}={}){
 const identity=()=>{const state=staffEngineNow()?.publicState(session),p=state?.current;return JSON.stringify([p?[p.id,p.name,p.role,p.signInKey,p.signedInAt]:null,state?.permissionPolicy?.revision??0]);},expected=identity(),physical=currentStation(),station=JSON.stringify(stationFromSession(session)),lease=session.managerLeaseId,epoch=session.managerCredentialEpoch;
 const check=()=>{assertStationCurrent(physical);if(identity()!==expected||JSON.stringify(stationFromSession(session))!==station)fail();if(permission==='owner'){security.requireManager(session);if(session.managerLeaseId!==lease||session.managerCredentialEpoch!==epoch)fail();}if(typeof session.counterPermissionCheckNow!=='function')fail();const actor=session.counterPermissionCheckNow(permission);if(actor?.then){actor.catch?.(()=>{});fail();}if(!actor||actor.kind!=='disabled'&&actor.authenticated!==true)fail();return true;};
 return {session,check};
}
export const runWithPaymentAccess=(access,work)=>context.run(access,work);
/** Retain the original request for a new local custody effect. A missing
 * context is allowed only for existing trusted direct-model callers. */
export function capturePaymentEffectAccess(){const access=context.getStore();if(!access)return null;access.check();return Object.freeze({check:()=>access.check()});}
export function paymentAccessOptions(options={}){const access=context.getStore();if(!access&&typeof options.authorizeNow!=='function')throw new StaffError('PAYMENT_ACCESS_REQUIRED','Reopen the original signed-in shipment before preparing a new payment-verified action.',401);const check=()=>{access?.check();const result=options.authorizeNow?.();if(result?.then){result.catch?.(()=>{});fail();}if(result===false)fail();return true;};return {...options,session:options.session??access?.session,authorizeNow:check};}

/** Reply checks run only after outcome persistence. They never gate that persistence. */
export function assertPaymentReplyAccess(){return context.getStore()?.check()??true;}

/** A consuming service can retain this session across its own awaits without
 * consulting a replacement employee on the mutable base session. */
export function paymentRequestSession(session){const access=context.getStore();if(!access)throw new StaffError('PAYMENT_ACCESS_REQUIRED','Reopen this signed-in payment review.',401);const scoped=Object.create(session);scoped.counterPermissionCheckNow=action=>{access.check();const value=session.counterPermissionCheckNow(action);if(value?.then){value.catch?.(()=>{});fail();}access.check();return value;};scoped.counterPermissionCheck=async action=>{access.check();const value=await session.counterPermissionCheck(action);access.check();return value;};return scoped;}
