import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {CANCELLATION_CHECK_LIMITS,cancellationSource,cancellationCheckInput,cancellationAggregate,cancellationObservation,validateCancellationChecks,assertCancellationCheckCapacity,cancellationCheckReceipt,cancellationPublic,cancellationResolution,cancellationSourceReviewRequired} from '../lib/cancellation-checks.mjs';

export function originalCancellationJob(count=2){
 const children=Array.from({length:count},(_,index)=>({id:'shp_'+String(index+1).padStart(12,'0'),sequenceNumber:index+1,reference:'SYNTHETIC-BOX-'+(index+1)}));
 return {id:randomUUID(),quoteId:randomUUID(),carrier:'ups',status:'void_requested',carrierAccountFingerprint:'a'.repeat(64),voidReview:{requestId:randomUUID()},shipment:{carrierOptions:{provider:'easypost',environment:'production',carrierAccountId:'ca_SYNTHETIC00001',kind:count===1?'shipment':'order',remoteId:count===1?children[0].id:'order_SYNTHETIC00001',children}},packageCount:count,packages:children.map(row=>({sequenceNumber:row.sequenceNumber,trackingNumber:'SYNTHETIC-TRACK-'+row.sequenceNumber})),easypostShipmentIds:children.map(row=>row.id)};
}
const actor={staffId:'00000000-0000-4000-8000-000000000003',name:'SYNTHETIC named owner',role:'supervisor'},station={id:'00000000-0000-4000-8000-000000000002',name:'SYNTHETIC register'},at=Date.UTC(2026,10,4);
function input(job){return cancellationCheckInput(job,{requestId:randomUUID(),expectedCheckCount:job.cancellationChecks?.length||0,sourceBinding:cancellationSource(job).sourceBinding,confirmed:true});}
function observation(job,statuses=['submitted','refunded']){const source=cancellationSource(job);return cancellationObservation(job,input(job),{actor,station,at,boxes:source.boxes.map((box,index)=>({...box,status:statuses[index%statuses.length],reason:statuses[index%statuses.length]==='unknown'?'not_supplied':null,providerUpdatedAt:null}))});}
test('original cancellation recipe binds every saved box without current keys or profile dependencies',()=>{
 const job=originalCancellationJob(),source=cancellationSource(job);assert.equal(source.boxes.length,2);assert.equal(source.voidRequestId,job.voidReview.requestId);assert.equal(source.accountReference,job.shipment.carrierOptions.carrierAccountId);
 for(const change of [next=>next.packages[1].trackingNumber='OTHER',next=>next.shipment.carrierOptions.environment='sandbox',next=>next.shipment.carrierOptions.carrierAccountId='ca_DIFFERENT0001',next=>next.voidReview.requestId=randomUUID(),next=>next.shipment.destination={streetLines:['CHANGED ORIGINAL']},next=>next.voidReview.reason='CHANGED ORIGINAL']){const next=structuredClone(job);change(next);assert.notEqual(cancellationSource(next).sourceBinding,source.sourceBinding);}
 for(const change of [next=>next.shipment.carrierOptions.children[1].id=next.shipment.carrierOptions.children[0].id,next=>next.packages[1].trackingNumber=next.packages[0].trackingNumber,next=>next.shipment.carrierOptions.children.reverse()]){const next=structuredClone(job);change(next);assert.throws(()=>cancellationSource(next),{code:'CANCELLATION_CHECK_MANUAL_REQUIRED'});}
});
test('website, direct, untracked, missing-original and oversized groups remain manual review',()=>{
 for(const change of [job=>job.source='website',job=>job.shipment.carrierOptions.provider='direct',job=>job.kind='untracked_postage',job=>delete job.carrierAccountFingerprint,job=>delete job.voidReview]){const job=originalCancellationJob();change(job);assert.throws(()=>cancellationSource(job),{code:'CANCELLATION_CHECK_MANUAL_REQUIRED'});}
 assert.throws(()=>cancellationSource(originalCancellationJob(21)),{code:'CANCELLATION_CHECK_MANUAL_REQUIRED'});
});
test('only independently matched refunded for every box yields full-group refunded',()=>{
 for(const state of ['submitted','refunded','rejected','not_applicable','unknown'])assert.equal(cancellationAggregate([{status:state},{status:state}]),state);
 for(const states of [['refunded','submitted'],['refunded','unknown'],['rejected','submitted'],['not_applicable','refunded']])assert.equal(cancellationAggregate(states.map(status=>({status}))),'partial');
 const job=originalCancellationJob(),saved=observation(job);job.cancellationChecks=[saved];assert.equal(validateCancellationChecks(job),true);assert.equal(cancellationPublic(job).latest.aggregate,'partial');assert.equal(cancellationPublic(job).latest.boxes[1].status,'refunded');
});
test('immutable original observations reject altered request/source/status metadata and preserve original receipt identity',()=>{
 const job=originalCancellationJob(),saved=observation(job);job.cancellationChecks=[saved];const previous=structuredClone(job);job.cancellationChecks.push(observation(job,['refunded']));assert.equal(validateCancellationChecks(job,{previous}),true);
 const receipt=cancellationCheckReceipt(job,saved.requestId);receipt.actor.name='Changed local copy';assert.equal(job.cancellationChecks[0].actor.name,actor.name);
 for(const mutate of [next=>next.cancellationChecks.reverse(),next=>next.cancellationChecks[0].actor.name='OTHER',next=>next.cancellationChecks[1].boxes[0].shipmentId='shp_DIFFERENT0001',next=>next.cancellationChecks[1].boxes[0].trackingNumber='OTHER',next=>next.cancellationChecks[1].boxes[0].reason='unexpected',next=>delete next.cancellationChecks]){const next=structuredClone(job);mutate(next);assert.throws(()=>validateCancellationChecks(next,{previous}));}
 assert.throws(()=>cancellationCheckReceipt(job,randomUUID()),{code:'CANCELLATION_CHECK_NOT_FOUND'});
});
test('strict local schema cannot retain keys, money, raw provider replies or unsupported statuses',()=>{
 const job=originalCancellationJob(),originalInput={requestId:randomUUID(),expectedCheckCount:0,sourceBinding:cancellationSource(job).sourceBinding,confirmed:true};
 for(const key of ['apiKey','refundAmountCents','rawResponse','profile','approved'])assert.throws(()=>cancellationCheckInput(job,{...originalInput,[key]:true}));
 for(const mutate of [row=>row.boxes[0].status='credited',row=>row.boxes[0].rawResponse={},row=>row.boxes[0].providerUpdatedAt='yesterday',row=>row.aggregate='refunded',row=>row.source.apiKey='SECRET',row=>row.inputFingerprint='b'.repeat(64)]){const next=structuredClone(job),row=observation(next);mutate(row);next.cancellationChecks=[row];assert.throws(()=>validateCancellationChecks(next));}
});
test('actual nonempty UTF-8 history reaches its byte budget before32 observations and preflight preserves every original',()=>{
 const job=originalCancellationJob(20);job.packages.forEach((box,index)=>box.trackingNumber='漢'.repeat(40)+index);job.cancellationChecks=undefined;let failure;
 for(let index=0;index<32;index++){const request=input(job);try{assertCancellationCheckCapacity(job,request,{actor,station,at});}catch(error){failure=error;break;}job.cancellationChecks??=[];job.cancellationChecks.push(cancellationObservation(job,request,{actor,station,at,boxes:cancellationSource(job).boxes.map(box=>({...box,status:'unknown',reason:'provider_unavailable',providerUpdatedAt:'2026-11-04T00:00:00.000Z'}))}));}
 assert.equal(failure?.code,'CANCELLATION_CHECK_CAPACITY');assert.ok(job.cancellationChecks.length>1&&job.cancellationChecks.length<32);assert.ok(Buffer.byteLength(JSON.stringify(job.cancellationChecks))<CANCELLATION_CHECK_LIMITS.bytes);assert.equal(validateCancellationChecks(job),true);const before=structuredClone(job);assert.throws(()=>assertCancellationCheckCapacity(job,input(job),{actor,station,at}),{code:'CANCELLATION_CHECK_CAPACITY'});assert.deepEqual(job,before);
});
test('a32-record history is retained exactly and refused before another provider lookup can begin',()=>{
 const job=originalCancellationJob(1);job.cancellationChecks=[];for(let index=0;index<32;index++)job.cancellationChecks.push(observation(job,['submitted']));assert.equal(validateCancellationChecks(job),true);const before=structuredClone(job);assert.throws(()=>assertCancellationCheckCapacity(job,input(job),{actor,station,at}),{code:'CANCELLATION_CHECK_CAPACITY'});assert.deepEqual(job,before);
});
test('independent full-group proof resolves the request, survives pure outage and keeps a later genuine contradiction explicit',()=>{
 const job=originalCancellationJob();job.cancellationChecks=[observation(job,['refunded'])];let result=cancellationResolution(job);assert.equal(result.statusAfterCheck,'voided');assert.equal(result.groupResolved,true);job.status='voided';const verifiedId=result.verified.requestId;
 job.cancellationChecks.push(observation(job,['unknown','refunded']));result=cancellationResolution(job);assert.equal(result.statusAfterCheck,'voided');assert.equal(result.groupResolved,true);assert.equal(result.verified.requestId,verifiedId);assert.equal(cancellationSourceReviewRequired(job),false);assert.equal(cancellationPublic(job).latest.aggregate,'partial');
 job.cancellationChecks.push(observation(job,['rejected','unknown']));result=cancellationResolution(job);assert.equal(result.statusAfterCheck,'void_requested');assert.equal(result.groupResolved,false);assert.equal(result.verified.requestId,verifiedId);assert.equal(result.conflict.requestId,job.cancellationChecks[2].requestId);assert.equal(cancellationSourceReviewRequired(job),true);
 job.status='void_requested';job.cancellationChecks.push(observation(job,['refunded']));result=cancellationResolution(job);assert.equal(result.groupResolved,true);assert.equal(result.conflict,null);assert.equal(result.verified.requestId,job.cancellationChecks[3].requestId);
});
test('the extra legacy first-child hold is limited to EasyPost multi-box/order completed voids',()=>{
 const group=originalCancellationJob();group.status='voided';assert.equal(cancellationSourceReviewRequired(group),true);assert.equal(cancellationPublic(group).groupResolved,false);
 const older=structuredClone(group);delete older.voidReview;assert.equal(cancellationSourceReviewRequired(older),true);assert.equal(cancellationPublic(older).available,false);assert.equal(cancellationPublic(older).reviewRequired,true);
 const single=originalCancellationJob(1);single.status='voided';assert.equal(cancellationSourceReviewRequired(single),false);assert.equal(cancellationPublic(single).singleOriginalConfirmed,true);assert.equal(cancellationPublic(single).reviewRequired,false);
 const direct=structuredClone(group);direct.shipment.carrierOptions.provider='direct';assert.equal(cancellationSourceReviewRequired(direct),false);assert.equal(cancellationPublic(direct),null);
 for(const status of ['rejected','not_applicable','submitted']){const job=originalCancellationJob();job.cancellationChecks=[observation(job,[status])];assert.equal(cancellationResolution(job).statusAfterCheck,'void_requested');assert.equal(cancellationResolution(job).groupResolved,false);}
});
