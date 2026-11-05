import {privateViewIdentity} from './private-view-scope.mjs';
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);

// Client reply ownership only. These values never authorize a server action.
const replyStaffIdentity=state=>{const s=state?.staff,p=s?.current,station=state?.station||state?.register?.station||{};return JSON.stringify([s?.enabled===true,s?.signInRequired===true,s?.maintenanceRequired===true,p?[p.id,p.signInKey,p.signedInAt,p.role,p.authGeneration,p.authVersion]:null,state?.csrfToken,station.id??station.stationId,station.deviceId,station.authGeneration,station.deviceGeneration,state?.practice?.id??(state?.practice?'practice':null)]);};
export function captureCounterReplyScope(state){
 const staff=replyStaffIdentity(state),owner=JSON.stringify([staff,privateViewIdentity(state),state?.restorePending,state?.restoreReviewRequired,state?.rescueReviewRequired]);
 return Object.freeze({staff,owner,full:JSON.stringify([owner,state?.settings?.configured,state?.manager?.configured])});
}
export function counterReplyScopeCurrent(scope,state,kind='full'){return ['staff','owner','full'].includes(kind)&&typeof scope?.[kind]==='string'&&scope[kind]===captureCounterReplyScope(state)[kind];}
export function counterReplyScopeError({mutating=false}={}){const error=new Error('Your sign-in or owner access changed while this reply was arriving. Your current screen is kept.');error.code='COUNTER_REPLY_SCOPE_CHANGED';error.status=409;error.ambiguous=mutating;return error;}
export function preserveCounterSessionActivity(reply,current){
 let result=reply;
 if(replyStaffIdentity(reply)===replyStaffIdentity(current)&&reply.staff?.current&&current?.staff?.current&&Number.isFinite(reply.staff.current.expiresAt)&&reply.staff.current.expiresAt>0&&Number.isFinite(current.staff.current.expiresAt)&&current.staff.current.expiresAt>reply.staff.current.expiresAt)result={...result,staff:{...result.staff,current:{...result.staff.current,expiresAt:current.staff.current.expiresAt}}};
 if(reply.manager?.unlocked===true&&current?.manager?.unlocked===true&&reply.manager.leaseId&&reply.manager.leaseId===current.manager.leaseId&&counterReplyScopeCurrent(captureCounterReplyScope(current),reply,'owner')&&Number.isFinite(reply.manager.expiresAt)&&reply.manager.expiresAt>0&&Number.isFinite(current.manager.expiresAt)&&current.manager.expiresAt>reply.manager.expiresAt)result={...result,manager:{...result.manager,expiresAt:current.manager.expiresAt}};
 return result;
}
/** Validate the fields used by counter initialization before replacing good state. */
export function isCounterSession(value){
 if(!object(value)||value.app!=='shipsimple'||typeof value.version!=='string'||!/^[a-f0-9]{64}$/.test(value.csrfToken||''))return false;
 if(!object(value.settings)||typeof value.settings.configured!=='boolean'||!object(value.settings.origin)||typeof value.settings.origin.timeZone!=='string')return false;
 try{new Intl.DateTimeFormat('en-US',{timeZone:value.settings.origin.timeZone});}catch{return false;}
 if(!object(value.manager)||typeof value.manager.configured!=='boolean'||typeof value.manager.unlocked!=='boolean'||(value.manager.unlocked&&!Number.isFinite(value.manager.expiresAt)))return false;
 if(value.manager.credentialEpoch!==null&&(typeof value.manager.credentialEpoch!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value.manager.credentialEpoch)))return false;
 const ids=['fedex','ups','dhl','usps'];if(!Array.isArray(value.carriers)||value.carriers.length!==ids.length||new Set(value.carriers.map(row=>row?.id)).size!==ids.length||!value.carriers.every(row=>object(row)&&ids.includes(row.id)&&typeof row.configured==='boolean'&&['sandbox','production'].includes(row.environment)))return false;
 if(!object(value.staff)||!Array.isArray(value.staff.people)||!value.staff.people.every(row=>object(row)&&typeof row.id==='string'&&typeof row.name==='string')||!Array.isArray(value.staff.permissions)||typeof value.staff.signInRequired!=='boolean')return false;
 if(value.staff.current!==null&&(!object(value.staff.current)||typeof value.staff.current.id!=='string'||typeof value.staff.current.name!=='string'||!Number.isFinite(value.staff.current.expiresAt)))return false;
 return object(value.shipping)&&object(value.register)&&object(value.counter);
}
export function requireCounterSession(value,{mutating=false}={}){if(isCounterSession(value))return value;const error=new Error('The store reply was incomplete. Check the connection and try again; saved records have not been replaced.');error.status=503;error.code='COUNTER_SESSION_INCOMPLETE';error.ambiguous=mutating;throw error;}

// Public view context only; never reads the credential textbox or private hashes.
// An extension of a still-valid employee deadline is not a new PIN identity.
export function managerUnlockViewIdentity(state,{entryRequired=false,now=Date.now()}={}){
 const manager=state?.manager,staff=state?.staff||{},p=staff.current,station=state?.station||state?.register?.station||{};
 if(manager?.configured!==true||manager.unlocked!==false||manager.credentialEpoch!==null&&(typeof manager.credentialEpoch!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(manager.credentialEpoch)))return null;
 return JSON.stringify([manager.credentialEpoch,staff.enabled,staff.signInRequired,entryRequired,p?[p.id,p.name,p.role,p.signInKey,p.signedInAt,p.authVersion,p.authGeneration,Number.isFinite(p.expiresAt)&&p.expiresAt<=now]:null,staff.permissionPolicy?.version,staff.permissionPolicy?.revision,[...(staff.permissions||[])].sort(),staff.people,station.id||station.stationId,station.name||station.stationName,station.deviceId,station.authGeneration,station.deviceGeneration,station.shared??station.sharedStore,state.settings?.configured,state.settings?.origin,state.practice?.id??(state.practice?'practice':null)]);
}
const unlockReplyIdentity=(value,epoch)=>managerUnlockViewIdentity({...value,manager:{...value?.manager,unlocked:false,credentialEpoch:epoch},staff:{...value?.staff,signInRequired:false,permissions:[]}},{entryRequired:false,now:0});
// An explicit owner approval may change access flags and initialize a legacy
// visibility UUID. It cannot change the original employee, policy or device.
export function captureManagerUnlockReply(state){return Object.freeze({epoch:state?.manager?.credentialEpoch,identity:unlockReplyIdentity(state,state?.manager?.credentialEpoch)});}
export function isCurrentManagerUnlockReply(captured,value){return typeof captured?.identity==='string'&&value?.manager?.unlocked===true&&(captured.epoch===null||value.manager.credentialEpoch===captured.epoch)&&unlockReplyIdentity(value,captured.epoch)===captured.identity;}
