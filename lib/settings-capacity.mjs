export const MAX_SETTINGS_BYTES=1024*1024;
export const OWNER_RECOVERY_RESERVE_BYTES=32*1024;
export const SETTINGS_WORKING_BYTES=MAX_SETTINGS_BYTES-OWNER_RECOVERY_RESERVE_BYTES;
export const settingsBytes=value=>Buffer.byteLength(JSON.stringify(value));
const changedKeys=(before,next)=>[...new Set([...Object.keys(before),...Object.keys(next)])].filter(key=>JSON.stringify(before[key])!==JSON.stringify(next[key]));
export function assertSettingsCapacity(before,next,{ownerMaintenance=false}={}){
 const bytes=settingsBytes(next),previous=settingsBytes(before),changed=changedKeys(before,next),authenticationOnly=changed.every(key=>key==='managerAuth'||key==='ownerSecurity'&&before.ownerSecurity===undefined);
 if(bytes>MAX_SETTINGS_BYTES||bytes>SETTINGS_WORKING_BYTES&&bytes>previous&&!authenticationOnly&&!ownerMaintenance)throw Object.assign(Error('Store settings are near their protected size limit. Existing records were kept. The owner can still sign in and use Saved history & space to protect earlier access history. Adding more settings must wait for a capacity review.'),{name:'SecurityError',code:'settings_capacity',status:413});
 return {bytes,limit:MAX_SETTINGS_BYTES,workingLimit:SETTINGS_WORKING_BYTES,reservedBytes:OWNER_RECOVERY_RESERVE_BYTES};
}
