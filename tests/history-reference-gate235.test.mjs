import test from 'node:test';
import assert from 'node:assert/strict';
import {createCatalogReferenceGate} from '../lib/catalog-reference-gate.mjs';

test('the reference queue is bounded, stays FIFO and recovers its capacity after a rejected arrival',async()=>{
 const gate=createCatalogReferenceGate({limit:2}),first=await gate.acquire();assert.equal(gate.pending,1);const order=[],waiting=gate.acquire().then(release=>{order.push('second');return release;});assert.equal(gate.pending,2);
 await assert.rejects(gate.acquire(),{code:'REGISTER_CATALOG_BUSY'});assert.equal(gate.pending,2);assert.deepEqual(order,[]);first();first();const second=await waiting;assert.deepEqual(order,['second']);assert.equal(gate.pending,1);const thirdPending=gate.acquire().then(release=>{order.push('third');return release;});assert.equal(gate.pending,2);second();const third=await thirdPending;assert.deepEqual(order,['second','third']);assert.equal(gate.pending,1);third();assert.equal(gate.pending,0);
});

test('a failed reference-sensitive save releases the gate so the next queued save can complete',async()=>{
 const gate=createCatalogReferenceGate({limit:2}),events=[];let failNow,entered;const failure=new Promise(resolve=>failNow=resolve),ready=new Promise(resolve=>entered=resolve);
 const guarded=async work=>{const release=await gate.acquire();try{return await work();}finally{release();}};
 const failed=guarded(async()=>{events.push('first');entered();await failure;throw Error('Synthetic protected-write failure');});await ready;const next=guarded(async()=>{events.push('second');return 'saved';});assert.equal(gate.pending,2);const rejected=assert.rejects(failed,/Synthetic protected-write failure/);failNow();await rejected;assert.equal(await next,'saved');assert.deepEqual(events,['first','second']);assert.equal(gate.pending,0);
});
