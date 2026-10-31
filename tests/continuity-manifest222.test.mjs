import test from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {diffContinuityManifests} from '../lib/continuity-source.mjs';

test('manifest comparison keeps changed records distinct from deleted and untouched paths',()=>{
 const previous=[{path:'original-a',sha256:'same'},{path:'original-b',sha256:'old'},{path:'removed',sha256:'old'}],current=[{path:'original-a',sha256:'same'},{path:'original-b',sha256:'new'},{path:'new',sha256:'new'}],before=JSON.stringify({previous,current});assert.deepEqual(diffContinuityManifests(current,previous),{changedPaths:['original-b','new'],deletedPaths:['removed']});assert.equal(JSON.stringify({previous,current}),before);assert.deepEqual(diffContinuityManifests(current,current),{changedPaths:[],deletedPaths:[]});assert.deepEqual(diffContinuityManifests([],previous),{changedPaths:[],deletedPaths:['original-a','original-b','removed']});
});

test('100,000-record synthetic manifest comparison uses bounded linear path reads',t=>{
 const count=100000;let reads=0;const row=(path,sha256)=>({get path(){reads++;return path;},sha256}),previous=Array.from({length:count},(_,i)=>row('original-record-'+i,'unchanged')),current=Array.from({length:count-1},(_,i)=>row('original-record-'+i,i===17?'changed':'unchanged'));current.push(row('new-original-record','new'));const started=performance.now(),difference=diffContinuityManifests(current,previous),duration=performance.now()-started;assert.deepEqual(difference,{changedPaths:['original-record-17','new-original-record'],deletedPaths:['original-record-99999']});assert.ok(reads<=count*5,'Path reads stay linear instead of searching every original for every current record.');t.diagnostic('Synthetic manifest only: '+duration.toFixed(1)+' ms, '+reads+' path reads; this does not benchmark full file capture or financial replay.');
});
