import {notificationRef,notificationFail} from './notifications-format.mjs';

// Admission for a newly adopted source only. Historical outbox proofs and
// original accepted/request receipts deliberately keep their existing rules.
export function assertNotificationSourceUnambiguous(value,context){
 const ref=notificationRef(value);
 const collection=ref.kind==='receipt'?context?.registerState?.sales:ref.kind==='invoice'?context?.customerAccounts?.invoices:ref.kind==='package'?context?.mailServices?.packages:ref.kind==='renewal'?context?.mailServices?.leases:null;
 if(!collection)return ref;
 let original;
 for(const row of Array.isArray(collection)?collection:Object.values(collection)){
  const id=row?.id;if(typeof id!=='string'||id.toLowerCase()!==ref.id)continue;
  if(original!==undefined&&original!==id)notificationFail('NOTIFICATION_SOURCE_AMBIGUOUS','Two saved records share this reference. No email was prepared or sent. Ask the owner to review the original records.',409);
  original=id;
 }
 return ref;
}
