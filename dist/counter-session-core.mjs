const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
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
