import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {notificationRef} from '../lib/notifications-format.mjs';
import {validateNotificationsLinks} from '../lib/notifications-state.mjs';
import {createNotifications} from '../lib/notifications.mjs';
import {createNotificationSources} from '../lib/notification-context.mjs';
import {buildNotificationSource} from '../lib/notifications-sources.mjs';
import {notificationCaseFixture} from './notification-source-ambiguity2402-fixture.mjs';

const preview=(f,id)=>f.call('/api/notifications/preview',{source:{kind:'invoice',id}});
const queue=(f,p,id=randomUUID())=>f.call('/api/notifications/queue',{requestId:id,previewId:p.body.previewId,sourceFingerprint:p.body.sourceFingerprint,permissionConfirmed:true});
const send=(f,id,requestId=randomUUID())=>f.call('/api/notifications/messages/'+id+'/send',{requestId,reviewed:true});

test('actual-main refuses both selected spellings of all four case-ambiguous source families',async t=>{
 const f=await notificationCaseFixture(t);
 for(const c of f.cases){
  const listed=await f.call('/api/notifications/sources?kind='+c.kind);assert.equal(listed.status,200);assert.ok(listed.body.sources.some(row=>row.id===c.upper));assert.ok(listed.body.sources.some(row=>row.id===c.lower));
  for(const id of [c.upper,c.lower]){const result=await f.call('/api/notifications/preview',{source:{kind:c.kind,id},...(c.recipient?{recipient:c.recipient}:{})});assert.equal(result.status,409,JSON.stringify(result));assert.equal(result.body.code,'NOTIFICATION_SOURCE_AMBIGUOUS');assert.equal(result.body.previewId,undefined);assert.equal(result.body.text,undefined);assert.equal(result.body.recipient,undefined);}
 }
 await f.checkUnchanged();assert.deepEqual(f.counts(),{forbiddenTransportCalls:0,outsideCalls:0,fakeSendCalls:0});
});

test('unique lowercase sources and ref grammar remain unchanged alongside unrelated ambiguous sources',async t=>{
 const f=await notificationCaseFixture(t),c=f.cases[1],value=await preview(f,f.uniqueInvoiceId);assert.equal(value.status,200);assert.equal(value.body.source.id,f.uniqueInvoiceId);assert.equal(value.body.recipient,c.actualLowerRecipient);
 for(const kind of ['receipt','invoice','package','renewal','delivery']){assert.equal(notificationRef({kind,id:c.upper}).id,c.lower);assert.throws(()=>notificationRef({kind,id:c.upper,recipient:'invented@example.test'}),{code:'NOTIFICATION_SOURCE_INVALID'});assert.throws(()=>notificationRef({kind,id:'../'+c.lower}),{code:'NOTIFICATION_REFERENCE_INVALID'});}
 const all=await f.call('/api/notifications/sources?kind=delivery');assert.equal(all.status,200);assert.equal(all.body.sources.filter(row=>row.id===f.deliveryId).length,1);
 await assert.rejects(Promise.resolve().then(()=>f.jobs.create({id:f.deliveryId.toUpperCase(),quoteId:randomUUID(),createdAt:f.f.now(),status:'purchased',carrier:'ups',shipment:{},labels:[]})),{code:'DUPLICATE_QUOTE'});await f.checkUnchanged();
});

test('a collision introduced after preview cannot be newly adopted by queue',async t=>{
 const f=await notificationCaseFixture(t,{invoiceTwin:false}),p=await preview(f,f.cases[1].lower);assert.equal(p.status,200);const before=f.f.storage.snapshot();await f.setInvoiceTwin(true);const result=await queue(f,p);assert.equal(result.status,409);assert.equal(result.body.code,'NOTIFICATION_SOURCE_AMBIGUOUS');assert.deepEqual(f.f.storage.snapshot(),before);await f.checkUnchanged();
});

test('an existing queued message refuses a newly ambiguous source before claiming a send attempt',async t=>{
 const f=await notificationCaseFixture(t,{invoiceTwin:false}),p=await preview(f,f.cases[1].lower),q=await queue(f,p);assert.equal(q.status,200,JSON.stringify(q));const before=f.f.storage.snapshot();await f.setInvoiceTwin(true);const result=await send(f,q.body.message.id);assert.equal(result.status,409);assert.equal(result.body.code,'NOTIFICATION_SOURCE_AMBIGUOUS');assert.deepEqual(f.f.storage.snapshot(),before);assert.equal(f.counts().fakeSendCalls,0);await f.checkUnchanged();
});

test('preconnect recheck catches a later collision and retains a not-started attempt without sending',async t=>{
 let f;f=await notificationCaseFixture(t,{invoiceTwin:false,beforeConnect:()=>f.setInvoiceTwin(true)});const p=await preview(f,f.cases[1].lower),q=await queue(f,p);assert.equal(q.status,200);const result=await send(f,q.body.message.id);assert.equal(result.status,200,JSON.stringify(result));assert.equal(result.body.message.status,'failed');assert.equal(result.body.message.attempts[0].status,'not_started');assert.equal(result.body.message.attempts[0].code,'NOTIFICATION_GATE_ENDED');assert.deepEqual(f.counts(),{forbiddenTransportCalls:0,outsideCalls:0,fakeSendCalls:1});const again=await send(f,q.body.message.id);assert.equal(again.status,409);assert.equal(f.counts().fakeSendCalls,1);await f.checkUnchanged();
});

test('accepted original email and queue request recover exactly once even after a source becomes ambiguous',async t=>{
 const f=await notificationCaseFixture(t,{invoiceTwin:false,accepted:true}),p=await preview(f,f.cases[1].lower),queueRequest=randomUUID(),q=await queue(f,p,queueRequest);assert.equal(q.status,200);const sendRequest=randomUUID(),sent=await send(f,q.body.message.id,sendRequest);assert.equal(sent.status,200);assert.equal(sent.body.message.status,'sent');await f.setInvoiceTwin(true);const accepted=f.f.storage.snapshot();const recovered=await queue(f,p,queueRequest);assert.equal(recovered.status,200);assert.equal(recovered.body.recovered,true);assert.equal(recovered.body.message.id,q.body.message.id);for(const requestId of [sendRequest,randomUUID()]){const replay=await send(f,q.body.message.id,requestId);assert.equal(replay.status,200);assert.equal(replay.body.message.status,'sent');}const request=await f.call('/api/notifications/requests/'+queueRequest);assert.equal(request.status,200);assert.equal(request.body.message.id,q.body.message.id);assert.deepEqual(f.f.storage.snapshot(),accepted);validateNotificationsLinks(accepted,f.sourceContext());assert.equal(f.counts().fakeSendCalls,1);await f.checkUnchanged();
});

test('accepted fake-provider outcome persists if original employee ends after connection gate; late output is masked',async t=>{
 let f;f=await notificationCaseFixture(t,{invoiceTwin:false,accepted:true,afterGate:async()=>{const result=await f.call('/api/staff/sign-out',{});assert.equal(result.status,200);}});const p=await preview(f,f.cases[1].lower),q=await queue(f,p);assert.equal(q.status,200);const result=await send(f,q.body.message.id);assert.equal(result.status,401,JSON.stringify(result));const accepted=f.f.storage.snapshot().messages.find(row=>row.id===q.body.message.id);assert.equal(accepted.status,'sent');assert.equal(accepted.attempts.length,1);assert.equal(accepted.attempts[0].status,'accepted');assert.equal((await f.signIn()).status,200);await f.setInvoiceTwin(true);const recovered=await send(f,q.body.message.id);assert.equal(recovered.status,200);assert.equal(recovered.body.message.status,'sent');assert.equal(f.counts().fakeSendCalls,1);await f.checkUnchanged();
});

test('selected context retains complete case twins and automatic assembly still handles an unrelated unique invoice',async t=>{
 const f=await notificationCaseFixture(t,{invoiceTwin:false});let fakeAccepted=0;
 const engine=createNotifications(f.f.storage,{now:f.f.now,getSources:async()=>f.sourceContext(),authorizeCounter:async()=>({name:'Synthetic counter'}),authorizeOwner:async()=>({name:'Synthetic owner'}),transport:{mode:'test',verify:async()=>{throw Error('Unexpected verification');},send:async(_settings,_message,gate)=>{await gate.beforeConnect();fakeAccepted++;return {status:'accepted',code:'SYNTHETIC_ACCEPTED',responseCode:250};}}});
 const lower=f.cases[1].lower,current=await engine.preview({source:{kind:'invoice',id:lower}},{});await engine.saveConsent({requestId:randomUUID(),source:current.source.ref,recipient:current.recipient,kinds:['invoice'],expectedRevision:0,permissionConfirmed:true,automaticConfirmed:true},{});
 await engine.savePolicy({requestId:randomUUID(),expectedRevision:f.f.storage.read().settings.revision,enabled:true,automaticKinds:['invoice'],approvedTemplates:['receipt','invoice','package','renewal','delivery'],renewalDaysBefore:7,confirmed:true},{});await f.setInvoiceTwin(true);
 const selected=createNotificationSources({getBusiness:()=>({businessName:'Synthetic'}),getRegister:async()=>f.register,getAccounts:async()=>f.accountsStore,getMail:async()=>f.actualMail,getShipments:async()=>f.jobs,getTracking:async()=>{throw Error('Tracking forbidden');}});
 for(const discovery of [false,true]){const context=await selected({sourceRefs:[{kind:'invoice',id:lower}],discovery,kind:'invoice'});assert.ok(context.customerAccounts.invoices.some(row=>row.id===f.cases[1].upper));assert.ok(context.customerAccounts.invoices.some(row=>row.id===lower));assert.throws(()=>buildNotificationSource({kind:'invoice',id:lower},context),{code:'NOTIFICATION_SOURCE_AMBIGUOUS'});}
 const tick=await engine.tick();assert.equal(tick.queued,1);assert.equal(tick.sent,1);assert.equal(fakeAccepted,1);const accepted=f.f.storage.snapshot();assert.equal(accepted.messages.length,1);assert.equal(accepted.messages[0].source.ref.id,f.uniqueInvoiceId);assert.equal(accepted.messages[0].status,'sent');validateNotificationsLinks(accepted,f.sourceContext());await engine.tick();assert.equal(fakeAccepted,1);await f.checkUnchanged();
});
