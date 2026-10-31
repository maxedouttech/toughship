import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {registerContinuityWriteRoot,runContinuityOperation,renameContinuityRecord,checkpointContinuityEffect,currentContinuityOperation} from '../lib/continuity-context.mjs';

async function fixture(t){
 const directory=await mkdtemp(path.join(os.tmpdir(),'shipsimple-fence222-'));
 t.after(async()=>{assert.equal(path.dirname(path.resolve(directory)),path.resolve(os.tmpdir()));assert.match(path.basename(directory),/^shipsimple-fence222-/);await rm(directory,{recursive:true,force:true});});
 return directory;
}
test('configured records refuse out-of-gate and wrong-controller writes while standalone records work',async t=>{
 const directory=await fixture(t),business=path.join(directory,'shared'),temp=path.join(directory,'pending'),target=path.join(business,'state.protected.json');
 const {mkdir}=await import('node:fs/promises');await mkdir(business);await writeFile(temp,'confirmed');
 let calls=0;const controller={assertWritable(){calls++;}},unregister=registerContinuityWriteRoot(business,controller);t.after(unregister);
 await assert.rejects(renameContinuityRecord(temp,target),{code:'CONTINUITY_UNCOORDINATED_WRITE'});
 await assert.rejects(runContinuityOperation({assertWritable(){}},{},()=>renameContinuityRecord(temp,target)),{code:'CONTINUITY_UNCOORDINATED_WRITE'});
 assert.equal(calls,0);await runContinuityOperation(controller,{},()=>renameContinuityRecord(temp,target));assert.equal(await readFile(target,'utf8'),'confirmed');assert.ok(calls>=2);
 const standalone=path.join(directory,'standalone');await writeFile(temp,'standalone');await renameContinuityRecord(temp,standalone);assert.equal(await readFile(standalone,'utf8'),'standalone');
});
test('lease is rechecked after the write lock is acquired and the lock always releases',async t=>{
 const directory=await fixture(t),temp=path.join(directory,'pending'),target=path.join(directory,'record');await writeFile(temp,'pending');let allowed=true,released=0;
 const controller={assertWritable(){if(!allowed)throw Object.assign(Error('Lease ended'),{code:'TEST_LEASE_ENDED'});},async lockRecordWrite(){allowed=false;return()=>released++;}},unregister=registerContinuityWriteRoot(directory,controller);t.after(unregister);
 await assert.rejects(runContinuityOperation(controller,{},()=>renameContinuityRecord(temp,target)),{code:'TEST_LEASE_ENDED'});assert.equal(released,1);assert.equal(await readFile(temp,'utf8'),'pending');
});
test('external effects wait for a confirmed checkpoint and recheck authority before continuing',async()=>{
 let checks=0,confirmed=false;const controller={assertWritable(){checks++;}},operation={async checkpointBeforeEffect(value){assert.deepEqual(value,{kind:'carrier-purchase',effectId:'synthetic-purchase'});await Promise.resolve();confirmed=true;}};
 await runContinuityOperation(controller,operation,async()=>{assert.equal(currentContinuityOperation().operation,operation);await checkpointContinuityEffect('carrier-purchase','synthetic-purchase');assert.equal(confirmed,true);});assert.equal(checks,2);assert.equal(currentContinuityOperation(),null);
 await assert.rejects(runContinuityOperation(controller,{},()=>checkpointContinuityEffect('email','synthetic-email')),{code:'CONTINUITY_EFFECT_NOT_READY'});
});
test('checkpoint failure prevents the caller from starting its external effect',async()=>{
 let effect=false;const controller={assertWritable(){}},operation={async checkpointBeforeEffect(){throw Object.assign(Error('No separate durable copy'),{code:'TEST_NO_COPY'});}};
 await assert.rejects(runContinuityOperation(controller,operation,async()=>{await checkpointContinuityEffect('label-print','synthetic-print');effect=true;}),{code:'TEST_NO_COPY'});assert.equal(effect,false);
});
