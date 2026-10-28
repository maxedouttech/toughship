import test from 'node:test';
import assert from 'node:assert/strict';
import {automaticShipmentReady,createAutoQuoteScheduler} from '../dist/auto-quote-core.mjs';
import {packageDetails,settings,boxes} from './easypost-fixture.mjs';
const complete={origin:settings.origin.postalCode,...packageDetails};
const state={settings,easypost:{configured:true,optionalCarriers:{usps:false,dhl:false}},staff:{signInRequired:false}},copy=v=>structuredClone(v);
test('quiet autoquote eligibility needs complete real parties and every measured box; unfinished input has no side effects',()=>{
 assert.equal(automaticShipmentReady(complete,state),true);
 assert.equal(automaticShipmentReady({...complete,packages:boxes},state),true);
 for(const change of [p=>p.recipientContact.name='',p=>p.recipientContact.phone='12',p=>delete p.sender,p=>p.sender.address.city='',p=>p.destinationStreet='',p=>p.destinationState='C',p=>{p.weightLb='';p.weightOz='';},p=>p.length='',p=>p.shipDate='2020-01-01',p=>p.declaredValue='100001',p=>p.addressType='poBox',p=>p.packaging='carrier',p=>p.signature='madeup',p=>p.packages=[boxes[0],{...boxes[1],height:''}]]){const payload=copy(complete);change(payload);assert.equal(automaticShipmentReady(payload,state),false,change.toString());}
 assert.equal(automaticShipmentReady(complete,state,{addressReviewRequired:true}),false);assert.equal(automaticShipmentReady(complete,{...state,staff:{signInRequired:true}}),false);assert.equal(automaticShipmentReady(complete,{...state,restorePending:true}),false);
});
test('new mailing, carrier stock and international classifications are never dropped by autoquote readiness',()=>{
 const payload={...copy(complete),packagingDetails:{version:1,packages:[{sequenceNumber:1,kind:'carrier',carrier:'ups',predefinedPackage:'Pak',carrierPackagingConfirmed:false}]}};assert.equal(automaticShipmentReady(payload,state),false);payload.packagingDetails.packages[0].carrierPackagingConfirmed=true;assert.equal(automaticShipmentReady(payload,state),true);payload.packagingDetails.packages[0]={sequenceNumber:1,kind:'carrier',carrier:'dhl',predefinedPackage:'ExpressEnvelope',carrierPackagingConfirmed:true};assert.equal(automaticShipmentReady(payload,state),false);assert.equal(automaticShipmentReady({...complete,country:'CA',destination:'M5V 2T6',destinationState:'ON'},state),false);
});
test('typing coalesces to one unchanged valid shipment and reset permits a deliberately changed-back package',async()=>{
 let key='first',ready=false,runs=0,next=0;const timers=new Map(),scheduler=createAutoQuoteScheduler({ready:()=>ready,getKey:()=>key,run:()=>{runs++;},setTimer:fn=>{timers.set(++next,fn);return next;},clearTimer:id=>timers.delete(id)}),flush=()=>{for(const[id,fn]of [...timers]){timers.delete(id);fn();}};
 scheduler.schedule();assert.equal(timers.size,0);ready=true;scheduler.schedule();key='second';scheduler.schedule();scheduler.schedule();assert.equal(timers.size,1);flush();assert.equal(runs,1);scheduler.schedule();flush();assert.equal(runs,1);key='third';scheduler.reset();scheduler.schedule();key='second';scheduler.reset();scheduler.schedule();flush();assert.equal(runs,2);scheduler.reset();scheduler.schedule();ready=false;flush();assert.equal(runs,2);
});
