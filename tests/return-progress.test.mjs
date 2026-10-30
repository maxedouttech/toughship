import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createOperationsStore} from '../lib/operations.mjs';

const receive=()=>({requestKey:randomUUID(),retailer:'amazon',carrier:'ups',trackingNumbers:['1Z999AA10123456784','1Z999AA10123456785'],packageCount:2,staff:'Sample staff',returnLabelConfirmed:true});
test('prepaid retail returns cannot enter shipment sale or quote progress',async()=>{
 const ops=await createOperationsStore({memory:true}),record=await ops.saveReturn(receive()),before=ops.snapshot();
 for(const status of ['needs_packing','ready','paid'])await assert.rejects(ops.setStatus(record.id,{staff:'Sample staff',status,confirmed:true}),{code:'RETURN_PROGRESS'});
 assert.deepEqual(ops.snapshot(),before);
});
test('cancelling a received retail return needs explicit confirmation and preserves its custody history',async()=>{
 const ops=await createOperationsStore({memory:true}),record=await ops.saveReturn(receive());
 await assert.rejects(ops.setStatus(record.id,{staff:'Sample staff',status:'cancelled'}),{code:'CONFIRM_RETURN_CANCEL'});
 const cancelled=await ops.setStatus(record.id,{staff:'Sample staff',status:'cancelled',confirmed:true});
 assert.equal(cancelled.status,'cancelled');assert.deepEqual(cancelled.trackingNumbers,record.trackingNumbers);assert.deepEqual(cancelled.returnDetails,record.returnDetails);assert.equal(cancelled.events[0].action,'store_received');assert.equal(cancelled.events.at(-1).status,'cancelled');
 await assert.rejects(ops.handover(record.id,{staff:'Sample staff',actualBoxCount:2,confirmed:true}));
});
test('return pickup still requires every counted box and records only the staff handoff',async()=>{
 const ops=await createOperationsStore({memory:true}),record=await ops.saveReturn(receive());
 await assert.rejects(ops.handover(record.id,{staff:'Sample staff',actualBoxCount:1,confirmed:true}),{code:'HANDOVER_COUNT_MISMATCH'});
 const handed=await ops.handover(record.id,{staff:'Sample staff',actualBoxCount:2,confirmed:true});
 assert.equal(handed.status,'handed_over');assert.equal(handed.handover.carrierAcceptanceVerified,false);assert.equal(handed.refund,undefined);
 await assert.rejects(ops.setStatus(record.id,{staff:'Sample staff',status:'cancelled',confirmed:true}),{code:'INTAKE_CLOSED'});
});
