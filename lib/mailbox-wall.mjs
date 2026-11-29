import {createHash} from 'node:crypto';
import {activeMailboxBilling} from './square-mailbox-billing.mjs';

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const ordered=mailboxes=>[...mailboxes].sort((a,b)=>a.number.localeCompare(b.number,'en-US',{numeric:true,sensitivity:'base'})||a.id.localeCompare(b.id));
export class MailboxWallError extends Error{constructor(code,message,status=400){super(message);this.name='MailServicesError';this.code=code;this.status=status;}}
const fail=(code,message,status)=>{throw new MailboxWallError(code,message,status);};
const invalid=()=>fail('MAILBOX_WALL_INVALID','Choose a wall name, 1–12 boxes per row and each saved mailbox once.');
function text(value){if(typeof value!=='string')invalid();const result=value.trim().normalize('NFC');if(!result||result.length>40||/[\u0000-\u001f\u007f-\u009f<>]/u.test(result))invalid();return result;}
function integer(value,min,max){if(!Number.isSafeInteger(value)||value<min||value>max)invalid();return value;}
function id(value){if(typeof value!=='string'||!UUID.test(value))invalid();return value.toLowerCase();}
function order(value,mailboxes,{complete=false}={}){if(!Array.isArray(value)||value.length>1200)invalid();const ids=new Set(mailboxes.map(box=>box.id)),seen=new Set(),result=value.map(value=>{if(value===null)return null;const key=id(value);if(!ids.has(key)||seen.has(key))invalid();seen.add(key);return key;});if(complete&&seen.size!==ids.size)fail('MAILBOX_WALL_CATALOG_CHANGED','The mailbox list changed. Reopen Arrange wall and review the current boxes.',409);return result;}

export function mailboxCatalogFingerprint(mailboxes){return digest([...mailboxes].map(({id,number,size,active})=>({id,number,size,active})).sort((a,b)=>a.id.localeCompare(b.id)));}
export function validateMailboxWallLayout(value,mailboxes){
 if(value===undefined)return undefined;if(!object(value)||Object.keys(value).sort().join(',')!==['version','revision','title','columns','order','updatedAt'].sort().join(','))invalid();
 if(value.version!==1)invalid();integer(value.revision,1,100000000);text(value.title);integer(value.columns,1,12);order(value.order,mailboxes);integer(value.updatedAt,0,8640000000000000);return value;
}
export function normalizeMailboxWallInput(payload,mailboxes,{complete=true}={}){
 if(!object(payload)||Object.keys(payload).some(key=>!['requestId','expectedRevision','catalogFingerprint','title','columns','order','staff'].includes(key)))invalid();
 const requestId=id(payload.requestId),expectedRevision=integer(payload.expectedRevision,0,100000000),title=text(payload.title),columns=integer(payload.columns,1,12),slots=order(payload.order,mailboxes,{complete});
 if(typeof payload.catalogFingerprint!=='string'||!/^[a-f0-9]{64}$/.test(payload.catalogFingerprint))invalid();
 const normalized={requestId,expectedRevision,catalogFingerprint:payload.catalogFingerprint,title,columns,order:slots};return {...normalized,requestFingerprint:digest(normalized)};
}
export function mailboxWallLayout(state){
 const stored=state.settings.mailboxWall;validateMailboxWallLayout(stored,state.mailboxes);const sorted=ordered(state.mailboxes),saved=[...(stored?.order||[])],seen=new Set(saved.filter(Boolean)),appended=sorted.filter(box=>!seen.has(box.id)).map(box=>box.id);while(saved.length+appended.length>1200)saved.splice(saved.lastIndexOf(null),1);
 return {revision:stored?.revision||0,title:stored?.title||'Mailbox wall',columns:stored?.columns||5,order:[...saved,...appended],customized:!!stored,autoAddedCount:stored?appended.length:0};
}
export function mailboxWallPaymentFingerprint(state){return digest({leases:state.leases.filter(lease=>lease.status!=='closed').map(lease=>({id:lease.id,status:lease.status,paymentReviewRequired:lease.paymentReviewRequired===true,endDate:lease.endDate})),charges:state.charges.filter(charge=>charge.kind!=='storage').map(({id,recordId,status,saleId,amountCents,revision})=>({id,recordId,status,saleId,amountCents,revision}))});}
export function buildMailboxWall(state,{today,capturedAt=Date.now(),paymentReviewIds=[]}={}){
 if(typeof today!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(today))invalid();
 const reviews=new Set(paymentReviewIds),leases=new Map(state.leases.filter(lease=>lease.status!=='closed').map(lease=>[lease.mailboxId,lease])),charges=new Map(),waiting=new Map();
 for(const charge of state.charges)if(charge.kind!=='storage'){if(!charges.has(charge.recordId))charges.set(charge.recordId,[]);charges.get(charge.recordId).push(charge);}
 for(const record of state.packages)if(record.status==='received'&&record.mailboxId)waiting.set(record.mailboxId,(waiting.get(record.mailboxId)||0)+1);
 const summary={available:0,rented:0,paymentNeeded:0,paymentReview:0,renewalDue:0,renewalSoon:0,inactive:0,waitingPackages:0,attention:0,total:state.mailboxes.length},labels={available:'Available',rented:'Rented',payment_needed:'Payment needed',payment_review:'Payment needs review',renewal_due:'Renewal due',inactive:'Not in use'},keys={payment_needed:'paymentNeeded',payment_review:'paymentReview',renewal_due:'renewalDue'};
 const mailboxes=ordered(state.mailboxes).map(box=>{
  const lease=leases.get(box.id),billingLinked=!!activeMailboxBilling(lease),related=lease?charges.get(lease.id)||[]:[],review=!!lease&&(lease.paymentReviewRequired===true||reviews.has(lease.id)||related.some(charge=>charge.status==='payment_reversed')),pending=!!lease&&(lease.status==='pending_payment'||related.some(charge=>charge.status==='pending')),days=lease?Math.round((Date.parse(lease.endDate+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000):null,renewalSoon=lease?.status==='active'&&!billingLinked&&days>0&&days<=7,status=!box.active?'inactive':review?'payment_review':pending?'payment_needed':lease?.status==='active'&&!billingLinked&&days<=0?'renewal_due':lease?'rented':'available',waitingCount=waiting.get(box.id)||0,needsAttention=['payment_needed','payment_review','renewal_due'].includes(status)||renewalSoon;
  summary[keys[status]||status]++;if(renewalSoon)summary.renewalSoon++;summary.waitingPackages+=waitingCount;if(needsAttention)summary.attention++;
  return {id:box.id,number:box.number,size:box.size,active:box.active,status,statusLabel:labels[status],leaseId:lease?.id||null,customerName:lease?.customer.name||'',endDate:lease?.endDate||null,daysUntilDue:days,renewalSoon,waitingCount,needsAttention,...(billingLinked?{squareBillingLinked:true}:{})};
 });
 return {layout:mailboxWallLayout(state),mailboxes,summary,catalogFingerprint:mailboxCatalogFingerprint(state.mailboxes),today,capturedAt,availabilityNote:'Available means available for a new rental. Package counts show saved items waiting for pickup; they do not sense what is physically inside a mailbox.'};
}
