// Expected-defect diagnostic on e870a37. One explicit test entry, memory only.
// No send/queue/retry HTTP action or production change; accepted seed is fake.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {once} from 'node:events';
import {notificationFixture} from './notifications-fixture.mjs';
import {settings} from './easypost-fixture.mjs';
import {validateRegisterState} from '../lib/register.mjs';
import {validateCustomerAccountsSnapshot,validateCustomerAccountsRegisterLinks} from '../lib/customer-accounts.mjs';
import {createCustomerAccountsStore} from '../lib/customer-accounts-store.mjs';
import {createMailServicesStore,validateMailServicesSnapshot} from '../lib/mail-services-store.mjs';
import {validateNotificationsSnapshot,validateNotificationsLinks} from '../lib/notifications-state.mjs';
import {notificationDigest,emailKey} from '../lib/notifications-format.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {releaseToken} from '../lib/release-compatibility.mjs';
const copy=value=>structuredClone(value),hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex'),req=value=>({requestId:randomUUID(),staff:'QA',...value});
function replaceIds(value,pairs){if(Array.isArray(value))return value.map(row=>replaceIds(row,pairs));if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([key,row])=>[pairs.get(key)||key,replaceIds(row,pairs)]));return typeof value==='string'&&pairs.has(value)?pairs.get(value):value;}
const row=(rows,id)=>rows.find(value=>value.id===id);
async function fixture(t){
 const f=await notificationFixture();await f.configure();const invoices=[f.invoice],messages=[],consents=[];
 for(const suffix of ['B','C','D']){const customer=await f.accounts.saveCustomer(req({name:'SYNTHETIC record '+suffix,email:'record-'+suffix.toLowerCase()+'@example.test',consentConfirmed:true})),input={customerId:customer.id,items:[{serviceId:'print-bw',pages:2,copies:1}]},preview=await f.accounts.previewInvoice(input);invoices.push(await f.accounts.createInvoice(req({...input,expectedOptionsFingerprint:preview.optionsFingerprint})));}
 for(const invoice of invoices){const preview=await f.engine.preview({source:{kind:'invoice',id:invoice.id}},{}),consent=await f.engine.saveConsent({requestId:randomUUID(),source:preview.source.ref,recipient:preview.recipient,kinds:['invoice'],expectedRevision:0,permissionConfirmed:true,automaticConfirmed:true},{});consents.push(consent);messages.push(await f.engine.queue({requestId:randomUUID(),source:preview.source,recipient:preview.recipient,standingConsentId:consent.id,permissionConfirmed:true},{}));}
 // This calls only the fixture's inert test transport before diagnosis. Its
 // accepted original is never mapped, dispatched again, cancelled or changed.
 await f.send(messages[2]);assert.equal(f.counts().sendCalls,1);const seedAccepted=copy(row(f.storage.read().messages,messages[2].id));
 const messageLower='abcdefaa-abcd-4abc-8abc-abcdefabcdef',messageUpper=messageLower.toUpperCase(),consentLower='bcdefaaa-bcde-4bcd-8bcd-bcdefabcdefa',consentUpper=consentLower.toUpperCase();
 const snapshot=replaceIds(f.storage.snapshot(),new Map([[messages[0].id,messageUpper],[messages[1].id,messageLower],[consents[0].id,consentUpper],[consents[1].id,consentLower]]));for(const message of snapshot.messages)message.messageId=`<shipsimple.${message.id}@${message.sender.email.split('@')[1]}>`;for(const action of snapshot.actions)if(action.kind==='queue'&&[messageUpper,messageLower].includes(action.resultId)){const message=row(snapshot.messages,action.resultId);action.fingerprint=notificationDigest({source:message.source.ref,fingerprint:message.source.fingerprint,recipient:emailKey(message.recipient),standingConsentId:message.consent.id,previewId:null});}assert.deepEqual(row(snapshot.messages,messages[2].id),seedAccepted);
 validateRegisterState(f.register.read());validateCustomerAccountsSnapshot(f.accounts.read());validateCustomerAccountsRegisterLinks(f.accounts.read(),f.register.read());validateNotificationsSnapshot(snapshot);
 const accounts=await createCustomerAccountsStore({memory:true});await accounts.update(state=>Object.assign(state,f.accounts.read()));const mail=await createMailServicesStore({memory:true}),jobs=createMemoryShipmentStore();validateMailServicesSnapshot(mail.read());
 const context=()=>({registerState:f.register.read(),customerAccounts:accounts.read(),mailServices:mail.read(),shipments:[]});validateNotificationsLinks(snapshot,context());await f.storage.update(state=>Object.assign(state,snapshot));
 const sourceBefore=hash(context()),acceptedBefore=copy(row(snapshot.messages,messages[2].id)),store=createMemoryStore({settings:copy(settings)});const security=createSecurity({store});await security.setupManager('824691');const staffStore=await createStaffStore({memory:true}),staff=createStaffService(staffStore),person=await staff.savePerson({managerUnlocked:true},req({name:'SYNTHETIC notification record employee',role:'supervisor',pin:'246810',active:true}));await staff.configure({managerUnlocked:true},req({expectedRevision:0,enabled:true,autoLockMinutes:0}));
 let forbiddenSmtp=0,outsideFetch=0,prints=0;
 const api=createApi({store,security,registerStore:f.register,customerAccountsStore:accounts,mailServicesStore:mail,shipmentStore:jobs,notificationsStore:f.storage,staffStore,requireStaffIdentity:true,coordinatedBackground:true,now:f.now,fetchImpl:async()=>{outsideFetch++;throw Error('Outside network forbidden');},notificationTransport:{mode:'test',verify:async()=>{forbiddenSmtp++;throw Error('SMTP verify forbidden');},send:async()=>{forbiddenSmtp++;throw Error('SMTP send forbidden');}},printer:{listPrinters:async()=>[],printZpl:async()=>{prints++;throw Error('Printing forbidden');}}}),server=await createAppServer({store,security,apiHandler:api,releaseOptions:{enforceBrowser:true}});
 server.listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;assert.ok(![4173,4174,4175].includes(port));
 const check=()=>{validateNotificationsSnapshot(f.storage.read());validateNotificationsLinks(f.storage.read(),context());assert.equal(hash(context()),sourceBefore);assert.deepEqual(row(f.storage.read().messages,messages[2].id),acceptedBefore);assert.equal(f.counts().sendCalls,1);assert.equal(forbiddenSmtp,0);assert.equal(outsideFetch,0);assert.equal(prints,0);};
 t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await api.close();check();});
 const origin='http://127.0.0.1:'+port,initial=await fetch(origin+'/api/session'),cookie=initial.headers.get('set-cookie').split(';')[0],csrf=(await initial.json()).csrfToken,headers={cookie,origin,'content-type':'application/json','x-csrf-token':csrf,'x-shipsimple-browser-release':releaseToken(server.releaseIdentity)};
 const call=async(path,payload,extra={})=>{const response=await fetch(origin+path,{method:payload===undefined?'GET':'POST',headers:{...headers,...extra},...(payload===undefined?{}:{body:JSON.stringify(payload)}),signal:AbortSignal.timeout(15000)});return {status:response.status,body:await response.json()};};assert.equal((await call('/api/staff/sign-in',{staffId:person.id,pin:'246810'})).status,200);assert.equal((await call('/api/unlock',{pin:'824691'})).status,200);
 return {f,call,check,read:()=>f.storage.read(),messageUpper,messageLower,consentUpper,consentLower,acceptedId:messages[2].id,uniqueMessageId:messages[3].id,uniqueConsentId:consents[3].id};
}

test('DIAGNOSTIC message detail and cancel select the lower queued message from the upper original ID',async t=>{
 const f=await fixture(t),before=f.read(),detail=await f.call('/api/notifications/messages/'+f.messageUpper);assert.equal(detail.status,200,JSON.stringify(detail));assert.equal(detail.body.message.id,f.messageLower);assert.equal(detail.body.message.recipient,row(before.messages,f.messageLower).recipient);assert.notEqual(detail.body.message.recipient,row(before.messages,f.messageUpper).recipient);assert.deepEqual(f.read(),before);
 const cancelled=await f.call('/api/notifications/messages/'+f.messageUpper+'/cancel',{});assert.equal(cancelled.status,200,JSON.stringify(cancelled));assert.equal(cancelled.body.message.id,f.messageLower);const after=f.read();assert.deepEqual(row(after.messages,f.messageUpper),row(before.messages,f.messageUpper));assert.equal(row(after.messages,f.messageLower).status,'cancelled');assert.deepEqual(after.consents,before.consents);assert.deepEqual(after.actions,before.actions);assert.equal(after.audit.at(-1).actor,'SYNTHETIC notification record employee');f.check();console.log('NOTIFICATION_RECORD_ID_DIAGNOSTIC '+JSON.stringify({kind:'message_detail_cancel',requested:f.messageUpper,returned:cancelled.body.message.id,acceptedOriginalPreserved:true,dispatchAttempted:false}));
});

test('DIAGNOSTIC consent revoke selects the lower permission and cancels its queued email instead of the selected upper permission',async t=>{
 const f=await fixture(t),before=f.read(),revoked=await f.call('/api/notifications/consents/'+f.consentUpper+'/revoke',{});assert.equal(revoked.status,200,JSON.stringify(revoked));assert.equal(revoked.body.consent.id,f.consentLower);const after=f.read();assert.deepEqual(row(after.consents,f.consentUpper),row(before.consents,f.consentUpper));assert.equal(row(after.consents,f.consentLower).active,false);assert.equal(row(after.consents,f.consentLower).revision,row(before.consents,f.consentLower).revision+1);assert.deepEqual(row(after.messages,f.messageUpper),row(before.messages,f.messageUpper));assert.equal(row(after.messages,f.messageLower).status,'cancelled');assert.deepEqual(after.actions,before.actions);f.check();console.log('NOTIFICATION_RECORD_ID_DIAGNOSTIC '+JSON.stringify({kind:'consent_revoke',requested:f.consentUpper,returned:revoked.body.consent.id,lowerPartyQueuedMessageCancelled:true,acceptedOriginalPreserved:true,dispatchAttempted:false}));
});

test('unique lowercase message/permission actions still affect their own originals and preserve accepted history',async t=>{
 const f=await fixture(t),detail=await f.call('/api/notifications/messages/'+f.uniqueMessageId);assert.equal(detail.status,200);assert.equal(detail.body.message.id,f.uniqueMessageId);const accepted=await f.call('/api/notifications/messages/'+f.acceptedId);assert.equal(accepted.status,200);assert.equal(accepted.body.message.status,'sent');const cancelled=await f.call('/api/notifications/messages/'+f.uniqueMessageId+'/cancel',{});assert.equal(cancelled.status,200);assert.equal(cancelled.body.message.id,f.uniqueMessageId);const revoked=await f.call('/api/notifications/consents/'+f.uniqueConsentId+'/revoke',{});assert.equal(revoked.status,200);assert.equal(revoked.body.consent.id,f.uniqueConsentId);assert.equal(revoked.body.consent.active,false);f.check();
});

test('actual main CSRF and owner lock still refuse permission mutation without exposing source history',async t=>{
 const f=await fixture(t),before=f.read(),csrf=await f.call('/api/notifications/consents/'+f.uniqueConsentId+'/revoke',{}, {'x-csrf-token':'INVALID-CSRF'});assert.equal(csrf.status,403);assert.deepEqual(f.read(),before);assert.equal((await f.call('/api/lock',{})).status,200);const locked=await f.call('/api/notifications/consents/'+f.uniqueConsentId+'/revoke',{});assert.ok([401,403].includes(locked.status),JSON.stringify(locked));assert.equal(locked.body.consent,undefined);assert.deepEqual(f.read(),before);f.check();
});
