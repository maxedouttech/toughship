// Stable public authorization context for one private UI view. Deadline extensions
// do not change identity; callers must separately check the current deadlines.
export function privateViewIdentity(state){
 if(!state)return null;const staff=state.staff||{},person=staff.current,manager=state.manager||{},station=state.station||state.register?.station||{};
 return JSON.stringify([staff.enabled===true,staff.signInRequired===true,person?.id??null,person?.signInKey??null,person?.signedInAt??null,person?.role??null,person?.authGeneration??null,person?.authVersion??null,staff.permissionPolicy?.revision??null,[...(staff.permissions||[])].sort(),manager.unlocked===true,manager.leaseId??null,manager.credentialEpoch??null,station.id??station.stationId??null,station.shared??station.sharedStore??null,station.deviceId??null,station.authGeneration??null,state.practice?.id??(state.practice?'practice':null)]);
}
export function privateViewAllowed(state,{owner=false,capability,allowOwnerSetup=false,now=Date.now()}={}){
 if(!state)return false;const staff=state.staff||{},person=staff.current,manager=state.manager||{};
 if(staff.signInRequired===true&&!(allowOwnerSetup&&owner&&staff.enabled!==true&&!person)||person&&Number.isFinite(person.expiresAt)&&person.expiresAt<=now)return false;
 if(owner&&(!manager.unlocked||Number.isFinite(manager.expiresAt)&&manager.expiresAt<=now||staff.ownerUnlocked===false))return false;
 if(capability&&staff.permissionPolicy&&!staff.permissions?.includes(capability))return false;return true;
}
export const privateViewCurrent=(state,identity,options)=>identity!==null&&identity===privateViewIdentity(state)&&privateViewAllowed(state,options);
