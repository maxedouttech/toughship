/** Renew only an already-unlocked owner session after real interaction. No polling. */
export function createOwnerActivity({read,renew,apply,canUse=()=>true,now=Date.now,intervalMs=30000}={}){
 let pending=false,lastAttempt=-Infinity;
 async function activity({trusted=false,inSettings=false}={}){
  const state=read(),owner=state?.manager;
  if(!trusted||!inSettings||!canUse()||pending||!owner?.unlocked||!owner.leaseId||!Number.isFinite(owner.expiresAt)||owner.expiresAt<=now()||now()-lastAttempt<intervalMs)return false;
  const leaseId=owner.leaseId,staffId=state.staff?.current?.id||null;pending=true;lastAttempt=now();
  try{const result=await renew({leaseId}),current=read();
   if(!current?.manager?.unlocked||current.manager.leaseId!==leaseId||(current.staff?.current?.id||null)!==staffId||result?.manager?.leaseId!==leaseId||result.manager.unlocked!==true||!Number.isFinite(result.manager.expiresAt)||result.manager.expiresAt<=now()||(result.staff?.current?.id||null)!==staffId)return false;
   apply(result);return true;
  }catch{return false;}finally{pending=false;}
 }
 return {activity};
}
const OWNER_WINDOWS=new Set(['manager-dialog','setup-guide-dialog','packing-manager-dialog','pricing-dialog','retail-inventory-dialog','backup-dialog','carrier-billing-dialog','accounting-export-dialog','customer-import-dialog','shipping-overview-dialog','mf-dialog','mi-dialog','continuity-dialog','store-network-dialog','readiness-dialog']);
/** Routine counter work must not keep an earlier owner approval alive. */
export function ownerActivityTarget(target){
 if(!target||typeof target.closest!=='function')return false;
 const dialog=target.closest('dialog[open]');if(!dialog)return false;
 if(OWNER_WINDOWS.has(dialog.id))return true;
 if(dialog.id==='register-dialog')return !!target.closest('#register-settings-form,#register-discount-editor');
 if(dialog.id==='checkout-dialog')return !!target.closest('#shipping-setup');
 if(['staff-entry-dialog','returns-dialog'].includes(dialog.id))return false;
 if(target.closest('[data-owner-activity="true"]'))return true;
 if(['staff-dialog','ms-dialog','ca-dialog','cu-dialog','ld-dialog','notifications-dialog'].includes(dialog.id))return dialog.dataset.ownerSettings==='true'||!!target.closest('#ms-paperwork-review,#ms-package-correction,#mw-arrange');
 if(dialog.id==='mail-services-extras-dialog')return !!target.closest('.me-owner,#me-exports');
 return dialog.dataset.setupGuideTask==='true'&&dialog.ownerDocument?.getElementById('setup-guide-dialog')?.open===true;
}
export function initOwnerActivity(options){
 const activity=createOwnerActivity({...options,canUse:()=>document.visibilityState==='visible'&&options.canUse?.()!==false});
 const handle=event=>void activity.activity({trusted:event.isTrusted,inSettings:event.target instanceof Element&&ownerActivityTarget(event.target)});
 for(const name of ['pointerdown','keydown','input','change'])document.addEventListener(name,handle,{capture:true,passive:true});
 return activity;
}
