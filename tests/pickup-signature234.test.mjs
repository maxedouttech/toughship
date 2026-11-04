import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createMailServices,validateMailServicesSnapshot} from '../lib/mail-services.mjs';
import {createMailServicesStore} from '../lib/mail-services-store.mjs';

async function fixture(){
 const storage=await createMailServicesStore({memory:true}),service=createMailServices(storage);
 await service.saveSettings({staff:'Synthetic Owner',storage:{initialCents:0,dailyCents:0,freeDays:0},signatureRequired:true,typedSignatureAllowed:true});
 const row=await service.receive({requestId:randomUUID(),staff:'Synthetic Receiver',trackingNumber:'SYNTHETIC-KEYBOARD-PICKUP',carrier:'other',kind:'hold',customerName:'Synthetic Customer',shelf:'A-1'});
 return {storage,service,row,input:{requestId:randomUUID(),staff:'Synthetic Counter',pickedUpBy:'Synthetic Customer',identityChecked:true,signature:{kind:'typed',name:'Synthetic Customer'},signatureConsent:true}};
}

test('keyboard signature satisfies required pickup only with matching authorization and consent',async()=>{
 const {service,row,input}=await fixture();
 for(const [patch,code]of [[{identityChecked:false},'PICKUP_IDENTITY_REQUIRED'],[{pickedUpBy:'Another Person'},'PICKUP_SIGNATURE_NAME_MISMATCH'],[{signature:{kind:'typed',name:'Another Person'}},'PICKUP_SIGNATURE_NAME_MISMATCH'],[{signatureConsent:false},'PICKUP_SIGNATURE_CONSENT'],[{signature:null},'PICKUP_SIGNATURE_REQUIRED']]){
  await assert.rejects(service.pickup(row.id,{...input,...patch}),{code});
  assert.equal(service.snapshot().packages[0].status,'received');
 }
 const picked=await service.pickup(row.id,input);
 assert.equal(picked.status,'picked_up');assert.equal(picked.pickup.signatureCaptured,true);assert.equal(picked.pickup.signatureMethod,'typed');assert.equal(picked.pickup.signature,undefined);
 const saved=service.snapshot();assert.deepEqual(saved.packages[0].pickup.signature,input.signature);assert.equal(saved.packages[0].pickup.staff,'Synthetic Counter');assert.deepEqual(saved.packages[0].pickup.signaturePolicy,{kind:'typed-name-with-consent-v1',...saved.settings.typedSignaturePolicy});
 assert.equal(validateMailServicesSnapshot(structuredClone(saved)).packages[0].pickup.signature.kind,'typed');
 const before=saved.audit.length;await service.pickup(row.id,input);assert.equal(service.snapshot().audit.length,before);
});

test('typed signature cannot bypass unpaid custody or contain mixed and malformed data',async()=>{
 const {service,row,input}=await fixture();
 for(const signature of [{kind:'typed',name:' '},{kind:'typed',name:'<script>'},{kind:'typed',name:'Synthetic Customer',strokes:[]},{kind:'unknown',strokes:[[{x:0,y:0},{x:1,y:1}]]}])await assert.rejects(service.pickup(row.id,{...input,signature}));
 await service.saveSettings({staff:'Synthetic Owner',storage:{initialCents:100,dailyCents:0,freeDays:0},signatureRequired:true,typedSignatureAllowed:true});
 const pending=await service.receive({requestId:randomUUID(),staff:'Synthetic Receiver',trackingNumber:'SYNTHETIC-DUE-PICKUP',carrier:'other',kind:'hold',customerName:'Synthetic Customer',shelf:'A-3'});
 await assert.rejects(service.pickup(pending.id,input),{code:'MAIL_SERVICE_PAYMENT_REQUIRED'});assert.equal((await service.packageDetail(pending.id)).package.status,'received');
});

test('owner policy is required and is rechecked before a pending typed pickup saves',async()=>{const {service,row,input}=await fixture();await service.saveSettings({staff:'Synthetic Owner',storage:{initialCents:0,dailyCents:0,freeDays:0},signatureRequired:true,typedSignatureAllowed:false});await assert.rejects(service.pickup(row.id,input),{code:'PICKUP_TYPED_SIGNATURE_NOT_ALLOWED'});assert.equal(service.snapshot().packages[0].status,'received');await service.saveSettings({staff:'Synthetic Approving Owner',storage:{initialCents:0,dailyCents:0,freeDays:0},signatureRequired:true,typedSignatureAllowed:true});await service.pickup(row.id,input);assert.equal(service.snapshot().packages[0].pickup.signaturePolicy.approvedBy,'Synthetic Approving Owner');assert.equal(service.snapshot().packages[0].pickup.requestId,input.requestId);});
