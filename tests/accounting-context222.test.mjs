import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createAccountingSources} from '../lib/accounting-context.mjs';
const range={from:'2026-10-28',to:'2026-10-28',includeStaff:false},old=Date.parse('2025-01-01T18:00:00Z'),now=Date.parse('2026-10-28T18:00:00Z'),later=Date.parse('2026-10-30T18:00:00Z');
function fixture(records,{sales={}}={}){const reads=[],state={sales,refunds:{referenceRefund:{saleId:'prior-sale'}}},index=records.map(({id,createdAt,updatedAt,saleId})=>({id,createdAt,updatedAt,saleId})),byId=new Map(records.map(job=>[job.id,job])),getSources=createAccountingSources({getSettings:()=>({businessName:'SYNTHETIC export',origin:{timeZone:'America/Los_Angeles'}}),getRegister:()=>({read:()=>structuredClone(state)}),getAccounts:()=>({read:()=>({reference:'original accounts retained'})}),getPurchasing:()=>({snapshot:()=>({reference:'original purchasing retained'})}),getStaff:()=>({report:(_session,input)=>({...input,reference:'staff retained'})}),getShipments:()=>({listAll:async()=>structuredClone(index),get:async id=>{reads.push(id);return structuredClone(byId.get(id));}})});return {reads,state,index,byId,getSources};}
const job=patch=>({id:randomUUID(),createdAt:old,updatedAt:old,events:[],...patch});
test('a short accounting range works after more than 10000 lifetime shipments without reading irrelevant originals',async()=>{
 const records=Array.from({length:10001},()=>job()),selected=job({createdAt:now,updatedAt:now});records.push(selected);const f=fixture(records),before=structuredClone(f.state),source=await f.getSources(range,{});assert.deepEqual(source.shipments.map(row=>row.id),[selected.id]);assert.deepEqual(f.reads,[selected.id]);assert.deepEqual(source.registerState,before);assert.deepEqual(f.state,before);assert.equal(source.customerAccounts.reference,'original accounts retained');assert.equal(source.inventoryPurchasing.reference,'original purchasing retained');
});
test('exact events qualify an old shipment even when its latest update is after the export range',async()=>{
 const selected=job({updatedAt:later,events:[{at:now,action:'carrier_refund_reported',status:'refunded'}]}),outside=job({updatedAt:later,events:[{at:later,action:'printed'}]}),f=fixture([selected,outside]),source=await f.getSources(range,{});assert.equal(f.reads.length,2);assert.deepEqual(source.shipments.map(row=>row.id),[selected.id]);assert.equal(source.shipments[0].events[0].action,'carrier_refund_reported');
});
test('an activity sale retains its original shipment reference regardless of shipment create/update date',async()=>{
 const saleId=randomUUID(),oldJob=job({saleId}),futureJob=job({saleId,createdAt:later,updatedAt:later}),f=fixture([oldJob,futureJob],{sales:{[saleId]:{id:saleId,createdAt:now}}}),source=await f.getSources(range,{});assert.equal(source.shipments.length,2);assert.equal(f.reads.length,2);assert.ok(source.shipments.every(row=>row.saleId===saleId));
});
test('accounting shipment matching uses the store calendar day and preserves explicit employee-time range',async()=>{
 const previousDay=job({createdAt:Date.parse('2026-10-28T01:00:00Z'),updatedAt:Date.parse('2026-10-28T01:00:00Z')}),sameDay=job({createdAt:Date.parse('2026-10-29T01:00:00Z'),updatedAt:Date.parse('2026-10-29T01:00:00Z')}),f=fixture([previousDay,sameDay]),source=await f.getSources({...range,includeStaff:true},{});assert.deepEqual(source.shipments.map(row=>row.id),[sameDay.id]);assert.equal(source.staffTime.from,range.from);assert.equal(source.staffTime.to,range.to);
});
test('more than 10000 actually matching shipments still fail with a shorter-range instruction',async()=>{
 const f=fixture(Array.from({length:10001},()=>job({createdAt:now,updatedAt:now})));await assert.rejects(f.getSources(range,{}),error=>error.code==='ACCOUNTING_TOO_LARGE'&&error.status===413&&/shorter date range/.test(error.message));
});
test('a missing relevant original fails visibly while unrelated old originals are not required for this range',async()=>{
 const selected=job({createdAt:now,updatedAt:now}),outside=job(),f=fixture([selected,outside]);f.byId.delete(outside.id);assert.equal((await f.getSources(range,{})).shipments.length,1);f.byId.delete(selected.id);await assert.rejects(f.getSources(range,{}),{code:'ACCOUNTING_SOURCE_INCONSISTENT'});
});
