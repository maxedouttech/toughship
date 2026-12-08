/** Shared labels and pure capability rules. Historical role names remain valid. */
export const STAFF_ROLE_LABELS=Object.freeze({counter:'Counter',supervisor:'Supervisor (existing)',shift_lead:'Shift lead',inventory_manager:'Inventory manager',bookkeeper:'Bookkeeper',receiving:'Receiving only'});
export const STAFF_ROLES=Object.freeze(Object.keys(STAFF_ROLE_LABELS));
export const STAFF_CAPABILITIES=Object.freeze({counter:'Sales, shipping, returns and mailboxes',reports:'Reports & close the day',refunds:'Refund saved sales',discounts:'Discount retail items',catalog:'Prepare stock orders',inventory_receive:'Count approved deliveries',stock_count:'Count inventory',printer_test:'Print a Zebra test label',customer_admin:'Archive customers & cancel forwarding',cash_management:'Manage cash drawers',cost_view:'View private costs',approve_actions:'Approve refunds & discounts'});
export const LEGACY_STAFF_PERMISSIONS=Object.freeze({counter:['counter'],supervisor:['counter','reports','refunds','catalog','cash_management']});
export const STAFF_PRESETS=Object.freeze({counter:['counter','refunds','discounts'],supervisor:['counter','reports','refunds','discounts','catalog','inventory_receive','stock_count','cash_management','approve_actions'],shift_lead:['counter','reports','refunds','discounts','cash_management','approve_actions'],inventory_manager:['catalog','inventory_receive','stock_count'],bookkeeper:['reports'],receiving:['inventory_receive']});
export function isStaffRole(value){return STAFF_ROLES.includes(value);}
export function staffPermissions(person,policy){return [...(policy?person.permissions??STAFF_PRESETS[person.role]??[]:LEGACY_STAFF_PERMISSIONS[person.role]??[])];}
export function capabilityProof(actor,permission){if(actor?.authenticated!==true)return false;if(actor.kind==='owner')return true;if(actor.kind!=='staff')return false;if(actor.policyRevision!==undefined)return Array.isArray(actor.permissions)&&actor.permissions.includes(permission);return actor.ownerApproved===true||LEGACY_STAFF_PERMISSIONS[actor.role]?.includes(permission)||(permission==='discounts'||permission==='inventory_receive')&&LEGACY_STAFF_PERMISSIONS[actor.role]?.includes('catalog');}
export function hasDelegatedPermission(staff,permission,now=Date.now()){
 const person=staff?.current;
 return !!(staff?.enabled&&staff.permissionPolicy&&person&&!staff.signInRequired&&!staff.maintenanceRequired&&(!Number.isFinite(person.expiresAt)||person.expiresAt>now)&&staff.permissions?.includes(permission));
}
// Counter setup and stores using the original PIN roles retain their existing navigation.
export function staffNavigationAllows(staff, permission) {
 return !staff?.permissionPolicy || !staff.current || hasDelegatedPermission(staff, permission);
}
export function stableStaffIdentity(actor){return JSON.stringify([actor?.kind,actor?.authenticated,actor?.staffId,actor?.name,actor?.role,actor?.signedInAt,actor?.authGeneration,actor?.authVersion,actor?.policyRevision]);}
export function validPolicy(policy){return policy!==null&&typeof policy==='object'&&!Array.isArray(policy)&&Object.keys(policy).every(k=>['version','revision','refundApprovalAboveCents','discountApprovalAboveCents'].includes(k))&&policy.version===1&&Number.isSafeInteger(policy.revision)&&policy.revision>=1&&['refundApprovalAboveCents','discountApprovalAboveCents'].every(k=>Number.isSafeInteger(policy[k])&&policy[k]>=0&&policy[k]<=100000000);}
export function validPersonPermissions(value){return value===undefined||Array.isArray(value)&&value.length<=Object.keys(STAFF_CAPABILITIES).length&&new Set(value).size===value.length&&value.every(k=>Object.hasOwn(STAFF_CAPABILITIES,k));}
