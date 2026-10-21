import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createOperationsStore,validateOperationsSnapshot} from '../lib/operations.mjs';

async function completeSnapshot(){
  const ops=await createOperationsStore({memory:true,now:()=>1792605600000});
  const record=await ops.saveIntake({type:'shipment',customerName:'Snapshot Fixture',customerPhone:'2025550199',packageCount:1,carrier:'ups',packedBy:'store',contents:'Fixture mug',addressApproved:true,packingApproved:true,requestKey:randomUUID(),staff:'QA'});
  await ops.link(record.id,{staff:'QA'},{id:randomUUID(),packageCount:1,status:'external_completed',carrier:'ups',trackingNumber:'FIXTURE-ONE'});
  await ops.saveClaim(record.id,{staff:'QA',note:'Fixture packing damage evidence',status:'waiting',carrierReference:'CASE-QA',followUpDate:'2026-10-23',photoConsent:true,photo:{mime:'image/png',base64:Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0,73,72,68,82]).toString('base64')}});
  await ops.reconcile(record.id,{staff:'QA',actualInvoiceCostCents:1000,carrierRefundCents:0,customerRefundCents:100,packingCostCents:20,silverRefundReference:'REFUND-QA',note:'Fixture invoice'});
  await ops.adjustInventory({itemId:'box-small',name:'Small box',quantity:10.125,reorderPoint:2,staff:'QA',reason:'Fixture count'});
  await ops.saveStaff({name:'QA',staff:'QA'});
  const dropoff=await ops.saveIntake({type:'dropoff',packageCount:1,carrier:'usps',trackingNumbers:['FIXTURE-DROP'],staff:'QA'});await ops.handover(dropoff.id,{staff:'QA',confirmed:true,actualBoxCount:1});
  return ops.read();
}
const source=await completeSnapshot();
test('complete generated operations snapshot validates without modification',()=>{const before=JSON.stringify(source);assert.equal(validateOperationsSnapshot(source),source);assert.equal(JSON.stringify(source),before);});
const cases=[
  ['claims must be objects',state=>{state.intakes[0].claims=[null];}],
  ['claim photo collections must be arrays',state=>{state.intakes[0].claims[0].photos={};}],
  ['claim states must be supported',state=>{state.intakes[0].claims[0].status='unknown';}],
  ['follow-up dates must exist',state=>{state.intakes[0].claims[0].followUpDate='2026-02-30';}],
  ['photos require matching PNG or JPEG signatures',state=>{state.intakes[0].claims[0].photos[0].base64=Buffer.from('not an actual PNG document').toString('base64');}],
  ['photo identifiers cannot be repeated',state=>{state.intakes[0].claims[0].photos.push(state.intakes[0].claims[0].photos[0]);}],
  ['invoice money remains integer cents',state=>{state.intakes[0].reconciliation.actualInvoiceCostCents='1000';}],
  ['customer refunds keep a Silver reference',state=>{state.intakes[0].reconciliation.silverRefundReference='';}],
  ['inventory quantities cannot be negative',state=>{state.inventory[0].quantity=-1;}],
  ['staff names cannot contain markup',state=>{state.staff[0].name='<script>'; }],
  ['staff identifiers remain unique',state=>{state.staff.push({...state.staff[0],name:'Different name'});}],
  ['audit timestamps remain finite integers',state=>{state.audit[0].at='2026-10-21';}],
  ['record events cannot reference another intake',state=>{state.intakes[0].events[0].recordId=randomUUID();}],
  ['handoff must retain physical box count',state=>{state.intakes[1].handover.actualBoxCount=2;}],
  ['staff handoff never claims carrier acceptance verification',state=>{state.intakes[1].handover.carrierAcceptanceVerified=true;}],
  ['handed-over records keep their handoff history',state=>{delete state.intakes[1].handover;}],
  ['intake approvals remain explicit booleans',state=>{state.intakes[0].addressApproved='true';}],
];
for(const [name,mutate]of cases)test(`protected snapshot rejects corruption: ${name}`,()=>{const value=structuredClone(source);mutate(value);assert.throws(()=>validateOperationsSnapshot(value),{code:'OPERATIONS_STORAGE_UNAVAILABLE'});});
