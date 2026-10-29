import {NOTIFICATION_KINDS,notificationFail,notificationText,object,notificationDigest} from './notifications-format.mjs';

export const MESSAGE_PLACEHOLDERS=Object.freeze(['customer_name','store_name']);
const copy=(intro,closing)=>Object.freeze({intro,closing});
export const READY_EMAIL_TEMPLATES=Object.freeze({
 receipt:{name:'Paid receipt',description:'A saved payment receipt, including any recorded refunds.',...copy('Thank you for visiting {store_name}. Here is your payment receipt.','Please keep this email for your records. Contact the store with your receipt number if you need help.')},
 invoice:{name:'Invoice and payment reminder',description:'The issued invoice and its verified remaining balance.',...copy('Hello {customer_name}, here is your latest invoice and balance from {store_name}.','If you have a question or have already arranged payment, please contact the store so we can check your records.')},
 package:{name:'Package ready for pickup',description:'A notice for a package currently waiting at the store.',...copy('Hello {customer_name}, a package is waiting for you at {store_name}.','Please contact the store if you have a question about pickup.')},
 renewal:{name:'Mailbox renewal reminder',description:'The current mailbox rental end date, without changing it.',...copy('Hello {customer_name}, this is a friendly reminder from {store_name} about your mailbox rental.','If you have already arranged your renewal, please contact the store so we can confirm your rental dates.')},
 delivery:{name:'Shipping and tracking update',description:'The checked carrier status for every original box.',...copy('Hello {customer_name}, here is a tracking update from {store_name}.','Use the tracking numbers above for the latest carrier information. Contact the store if you need help.')}
});
export function normalizeMessageCopy(value){
 if(!object(value)||Object.keys(value).some(key=>!['intro','closing'].includes(key)))notificationFail('NOTIFICATION_TEMPLATE_INVALID','Change only the greeting and closing. Saved record facts stay fixed.');
 const result={intro:notificationText(value.intro,'the greeting',500),closing:notificationText(value.closing,'the closing',500)};
 for(const text of Object.values(result)){const tokens=[...text.matchAll(/\{([^{}]*)\}/g)].map(match=>match[1]);if(tokens.some(token=>!MESSAGE_PLACEHOLDERS.includes(token))||text.replace(/\{(?:customer_name|store_name)\}/g,'').match(/[{}]/))notificationFail('NOTIFICATION_TEMPLATE_PLACEHOLDER','Use only {customer_name} and {store_name}. Amounts and tracking details are added from saved records.');}
 return result;
}
export function defaultMessageCopy(kind){const value=READY_EMAIL_TEMPLATES[kind];if(!value)notificationFail('NOTIFICATION_TEMPLATE_INVALID','Choose one of the ready-made email types.');return {intro:value.intro,closing:value.closing};}
export function messageCopyFor(settings,kind){return settings?.templates?.[kind]?normalizeMessageCopy(settings.templates[kind]):defaultMessageCopy(kind);}
export function normalizeMessageTemplates(value){if(value===undefined)return {};if(!object(value)||Object.keys(value).some(kind=>!NOTIFICATION_KINDS.includes(kind)))notificationFail('NOTIFICATION_TEMPLATE_INVALID','Choose only supported email types.');return Object.fromEntries(Object.entries(value).map(([kind,copy])=>[kind,normalizeMessageCopy(copy)]));}
export function expandMessageCopy(value,proof){
 const customer=proof.kind==='invoice'?proof.record?.customer?.name:proof.kind==='package'?proof.record?.customerName:proof.kind==='renewal'?proof.customerName:proof.kind==='delivery'?proof.record?.recipientContact?.name:'',values={customer_name:customer||'there',store_name:proof.business?.name||'the store'};
 return Object.fromEntries(Object.entries(normalizeMessageCopy(value)).map(([key,text])=>[key,text.replace(/\{(customer_name|store_name)\}/g,(_all,token)=>values[token])]));
}
export function messageEventProof(proof){if(!proof?.wording)return proof;const {wording,...base}=proof;return base;}
export function messageBaseFingerprint(source){return notificationDigest({ref:source.ref,proof:messageEventProof(source.proof),party:source.party});}
export function messageDedupKey(source,recipientKey){return notificationDigest({ref:source.ref,fingerprint:source.templateVersion===2?messageBaseFingerprint(source):source.fingerprint,recipient:recipientKey});}
export function sampleMessageProof(kind,businessName='Your store'){
 const business={name:notificationText(businessName||'Your store','the store name',100,true),phone:'(209) 555-0100'},at=Date.UTC(2099,0,15,18),line={id:'sample-line',name:'Packing supplies',quantity:2,subtotalCents:1000,taxCents:80,totalCents:1080};
 if(kind==='receipt')return {kind,business,record:{receiptNumber:'SAMPLE-1001',createdAt:at,lines:[line],subtotalCents:1000,taxCents:80,totalCents:1080},refunds:[]};
 if(kind==='invoice')return {kind,business,record:{number:'SAMPLE-2001',customer:{name:'Alex Customer'},lines:[line],totalCents:1080,dueDate:'2099-01-22'},ledger:[]};
 if(kind==='package')return {kind,business,record:{customerName:'Alex Customer',carrier:'UPS',trackingNumber:'SAMPLE-TRACKING-ONLY'}};
 if(kind==='renewal')return {kind,business,customerName:'Alex Customer',mailboxNumber:'101',endDate:'2099-01-31'};
 if(kind==='delivery')return {kind,business,record:{recipientContact:{name:'Alex Customer'}},tracking:{boxes:[{sequenceNumber:1,trackingNumber:'SAMPLE-TRACKING-ONLY',status:'in_transit',updatedAt:'2099-01-15'}]}};
 notificationFail('NOTIFICATION_TEMPLATE_INVALID','Choose a supported sample template.');
}
