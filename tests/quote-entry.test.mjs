import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createQuoteEntry} from '../lib/quote-entry.mjs';
import {createBrowserHelper} from '../lib/browser-helper.mjs';

const first={weightLb:'2',weightOz:'3',length:'12',width:'9',height:'6',declaredValue:''};
const second={weightLb:'4',weightOz:'0',length:'15',width:'8',height:'7',declaredValue:'50.00'};
const shipment={origin:'95354',destination:'10001',country:'US',...first,shipDate:'2099-01-01',addressType:'residential',packaging:'own',contents:'Books',signature:'none',destinationStreet:'20 Example Street',destinationStreet2:'Suite 2',destinationCity:'New York',destinationState:'NY',contentsKind:'goods',customsValue:'',manufactureCountry:'US',customsConfirmed:false,originDetails:{streetLines:['123 Store Street'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US'},packages:[first,second]};
const session={id:'quote-entry-session'},other={id:'other-quote-entry-session'};
function fixture(options={}){
  const clock={value:1000},helper=createBrowserHelper({now:()=>clock.value}),prepared=helper.setPackage(session,{shipment}),sync={comparisonReady:true,draftId:randomUUID()},policy={held:false};
  const service=createQuoteEntry({now:()=>clock.value,getSyncStatus:async()=>({...sync}),getPreparedPackage:async current=>helper.getPackage(current),assertAllowed:async()=>{if(policy.held)throw Object.assign(new Error('Paid shipment held.'),{code:'HELD'});},...options});
  const payload={draftId:sync.draftId,snapshotId:prepared.snapshotId};
  return{clock,helper,prepared,sync,policy,service,payload};
}
const read=(service,plan,current=session)=>service.get(current,{planId:plan.id,capability:'enter-once-v1'});

test('quote-entry plans use only current prepared details, preserve unequal boxes, and expose recipient contact through the new capability only',async()=>{
  const f=fixture(),plan=await f.service.create(session,{...f.payload,recipientContact:{name:'  Alice Example  ',phone:' +1 209 555 0100 '}});
  assert.match(plan.id,/^[a-f0-9]{48}$/);assert.equal(plan.draftId,f.payload.draftId);assert.equal(plan.snapshotId,f.prepared.snapshotId);assert.equal(plan.createdAt,1000);assert.equal(plan.expiresAt,601000);assert.equal(plan.packageCount,2);
  assert.deepEqual(plan.shipment.packages,[first,second]);assert.deepEqual(plan.shipment.originDetails,shipment.originDetails);assert.deepEqual(plan.shipment.recipientContact,{name:'Alice Example',phone:'+1 209 555 0100'});
  assert.equal(f.helper.getPackage(session).shipment.recipientContact,undefined,'Ordinary helper packages retain their existing contact privacy');
  plan.shipment.packages[1].weightLb='999';plan.shipment.recipientContact.name='Changed outside service';
  const current=await read(f.service,plan);assert.equal(current.shipment.packages[1].weightLb,'4');assert.equal(current.shipment.recipientContact.name,'Alice Example');
  assert.deepEqual(Object.keys(current).sort(),['createdAt','draftId','expiresAt','id','packageCount','shipment','snapshotId']);
});

test('quote-entry requires a current comparison UI, exact draft and exact immutable package snapshot',async()=>{
  const f=fixture();f.sync.comparisonReady=false;await assert.rejects(f.service.create(session,f.payload),{code:'QUOTE_ENTRY_UPDATE_REQUIRED'});
  f.sync.comparisonReady=true;await assert.rejects(f.service.create(session,{...f.payload,draftId:randomUUID()}),{code:'QUOTE_ENTRY_DRAFT_CHANGED'});await assert.rejects(f.service.create(session,{...f.payload,snapshotId:'a'.repeat(48)}),{code:'QUOTE_ENTRY_PACKAGE_CHANGED'});
  const plan=await f.service.create(session,f.payload);f.sync.draftId=randomUUID();await assert.rejects(read(f.service,plan),{code:'QUOTE_ENTRY_DRAFT_CHANGED'});
  f.sync.draftId=f.payload.draftId;await assert.rejects(read(f.service,plan),{code:'QUOTE_ENTRY_EXPIRED'},'A restored draft cannot revive a revoked plan');
});

test('quote-entry plan access is session-bound and capability-gated without disturbing a newer plan',async()=>{
  const f=fixture(),plan=await f.service.create(session,f.payload);
  await assert.rejects(read(f.service,plan,other),{code:'QUOTE_ENTRY_EXPIRED'});
  for(const request of [{planId:plan.id},{planId:plan.id,capability:'old-helper'},{planId:'a'.repeat(47),capability:'enter-once-v1'},{planId:plan.id,capability:'enter-once-v1',senderSafety:'separate-v1'}])await assert.rejects(f.service.get(session,request));
  const replacement=await f.service.create(session,{...f.payload,recipientContact:{}});assert.notEqual(plan.id,replacement.id);await assert.rejects(read(f.service,plan),{code:'QUOTE_ENTRY_EXPIRED'});assert.equal((await read(f.service,replacement)).id,replacement.id);assert.equal(replacement.shipment.recipientContact,undefined);
});

test('quote-entry rejects secrets, sender details, requested-carrier controls and unbounded or marked-up contacts',async()=>{
  const f=fixture();
  for(const extra of [{shipment},{sender:{name:'PRIVATE'}},{recipient:{name:'PRIVATE'}},{originDetails:shipment.originDetails},{carriers:['dhl']},{ticketNumber:'PRIVATE'},{markupPercent:'20'},{accountNumber:'PRIVATE'},{billing:'PRIVATE'},{password:'PRIVATE'},{expiresAt:999999}])await assert.rejects(f.service.create(session,{...f.payload,...extra}),{code:'INVALID_QUOTE_ENTRY'});
  for(const recipientContact of [null,[],{email:'PRIVATE'},{name:'<Alice>'},{name:'Alice\nExample'},{name:'Alice\u0085Example'},{name:'Ａ'.repeat(81)},{name:'ﬃ'.repeat(30)},{phone:'1'.repeat(41)},{phone:123},{name:{toString(){return 'Alice';}}}])await assert.rejects(f.service.create(session,{...f.payload,recipientContact}));
  const normalized=await f.service.create(session,{...f.payload,recipientContact:{name:' Ａlice ',phone:'   '}});assert.deepEqual(normalized.shipment.recipientContact,{name:'Alice'});
});

test('quote-entry plans expire with the prepared snapshot and permanently revoke on held or changed package state',async()=>{
  const f=fixture();f.clock.value+=120000;let plan=await f.service.create(session,f.payload);assert.equal(plan.expiresAt,f.prepared.expiresAt,'Creating a plan never extends the source package lifetime');
  f.policy.held=true;await assert.rejects(read(f.service,plan),{code:'HELD'});f.policy.held=false;await assert.rejects(read(f.service,plan),{code:'QUOTE_ENTRY_EXPIRED'});
  plan=await f.service.create(session,f.payload);f.helper.setPackage(session,{shipment:{...shipment,height:'8',packages:[{...first,height:'8'},second]}});await assert.rejects(read(f.service,plan),{code:'QUOTE_ENTRY_PACKAGE_CHANGED'});
  const expiring=fixture(),expired=await expiring.service.create(session,expiring.payload);expiring.clock.value=expired.expiresAt;await assert.rejects(read(expiring.service,expired),{code:'QUOTE_ENTRY_EXPIRED'});
});

test('quote-entry catches a draft reset or a newly held state during asynchronous lookups',async()=>{
  const clock={value:1000},draftId=randomUUID(),helper=createBrowserHelper({now:()=>clock.value}),prepared=helper.setPackage(session,{shipment});let currentDraft=draftId,held=false;
  const service=createQuoteEntry({now:()=>clock.value,getSyncStatus:async()=>({comparisonReady:true,draftId:currentDraft}),getPreparedPackage:async()=>{currentDraft=randomUUID();return prepared;}});
  await assert.rejects(service.create(session,{draftId,snapshotId:prepared.snapshotId}),{code:'QUOTE_ENTRY_DRAFT_CHANGED'});
  const secondService=createQuoteEntry({now:()=>clock.value,getSyncStatus:async()=>({comparisonReady:true,draftId}),getPreparedPackage:async()=>{held=true;return prepared;},assertCurrent:()=>{if(held)throw Object.assign(new Error('Held during lookup.'),{code:'HELD'});}});
  await assert.rejects(secondService.create(session,{draftId,snapshotId:prepared.snapshotId}),{code:'HELD'});
});

test('quote-entry memory is bounded to 1000 sessions and expired plans free capacity',async()=>{
  const clock={value:1000},draftId=randomUUID(),prepared={snapshotId:'a'.repeat(48),shipment,packageCount:2,expiresAt:601000},service=createQuoteEntry({now:()=>clock.value,getSyncStatus:async()=>({comparisonReady:true,draftId}),getPreparedPackage:async()=>prepared});
  for(let i=0;i<1000;i++)await service.create({id:`session-${i}`},{draftId,snapshotId:prepared.snapshotId});
  await assert.rejects(service.create({id:'overflow'},{draftId,snapshotId:prepared.snapshotId}),{code:'QUOTE_ENTRY_BUSY'});
  assert.ok((await service.create({id:'session-0'},{draftId,snapshotId:prepared.snapshotId})).id,'Existing sessions can replace their one plan at capacity');
  clock.value=601001;prepared.expiresAt=clock.value+600000;assert.ok((await service.create({id:'overflow'},{draftId,snapshotId:prepared.snapshotId})).id);
});
