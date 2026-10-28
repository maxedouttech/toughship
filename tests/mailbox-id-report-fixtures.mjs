import {randomUUID} from 'node:crypto';
import {createMailServicesStore} from '../lib/mail-services-store.mjs';
import {createMailServices} from '../lib/mail-services.mjs';
export const ID_REVIEW_NOW=Date.UTC(2026,9,28,18),ID_REVIEW_DATE='2026-10-28';
export async function mailboxIdFixture({now=()=>ID_REVIEW_NOW}={}){
  const raw=await createMailServicesStore({memory:true}),mail=createMailServices(raw,{now}),leases=[],plan=await mail.saveRatePlan({staff:'SYNTHETIC OWNER',name:'Synthetic no-charge rental',size:'Small',periodUnit:'days',periodCount:365,amountCents:0,enabled:true});
  const seed=[
    {number:'101',name:'EXPIRED AND DUE SYNTHETIC',primaryExpiry:'2026-10-27',secondaryExpiry:'2026-10-28',reviewed:true},
    {number:'102',name:'FUTURE SYNTHETIC',primaryExpiry:'2030-01-01',secondaryExpiry:'2030-01-01',reviewed:true},
    {number:'103',name:'NO EXPIRY SYNTHETIC',primaryNoExpiry:true,secondaryNoExpiry:true,reviewed:true},
    {number:'104',name:'MISSING SYNTHETIC'},
    {number:'105',name:'UNCHECKED SYNTHETIC',primaryExpiry:'2030-01-01',secondaryExpiry:'2030-01-01'},
    {number:'106',name:'CLOSED SYNTHETIC',primaryExpiry:'2026-01-01',secondaryExpiry:'2026-01-01',reviewed:true,closed:true},
    {number:'107',name:'BOUNDARY SYNTHETIC',primaryExpiry:'2026-11-27',secondaryExpiry:'2026-11-28',reviewed:true}
  ];
  for(const row of seed){const box=await mail.saveMailbox({staff:'SYNTHETIC OWNER',number:row.number,size:'Small',active:true}),saved=await mail.createLease({requestId:randomUUID(),staff:'SYNTHETIC OWNER',mailboxId:box.id,ratePlanId:plan.id,startDate:'2026-10-01',customer:{name:row.name,phone:'+12095550100',email:'synthetic-'+row.number+'@example.test',address:'DO NOT EXPOSE PRIVATE HOME ADDRESS'},occupants:[],authorizedPickup:[],authorizationConfirmed:true}),identity={form1583Reference:row.reviewed?'SYNTHETIC PROTECTED REFERENCE':'',form1583Date:row.reviewed?'2026-10-01':'',primaryExpiry:row.primaryExpiry||'',secondaryExpiry:row.secondaryExpiry||'',primaryNoExpiry:row.primaryNoExpiry===true,secondaryNoExpiry:row.secondaryNoExpiry===true,reviewConfirmed:row.reviewed===true};
    await mail.saveCompliance(saved.lease.id,{staff:'SYNTHETIC OWNER',reason:'Synthetic actual document checklist for isolated QA',agreement:{acknowledged:false,reference:'',date:''},identity});if(row.closed)await mail.closeLease(saved.lease.id,{staff:'SYNTHETIC OWNER',reason:'Synthetic closed rental'});leases.push({id:saved.lease.id,mailboxId:box.id,...row});}
  return {raw,mail,leases};
}
