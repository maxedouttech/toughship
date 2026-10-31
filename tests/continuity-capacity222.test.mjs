import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm,readFile} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {buildContinuityCapacity,getContinuityCapacity,createContinuityCapacityReader} from '../lib/continuity-capacity.mjs';

test('capacity warnings use measured safe fields and preserve earlier business generations',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'shipsimple-continuity-capacity222-'));t.after(()=>rm(root,{recursive:true,force:true}));const active=path.join(root,'active'),current=path.join(active,'generation-'+randomUUID()),old=path.join(active,'generation-'+randomUUID());for(const folder of [current,old]){await mkdir(folder,{recursive:true});await writeFile(path.join(folder,'private.protected.json'),'SYNTHETIC PRIVATE DATA');}await writeFile(path.join(root,'metadata.protected.json'),'OTHER');const value=await getContinuityCapacity({directory:root,activeDirectory:current});assert.equal(value.complete,true);assert.equal(value.files,3);assert.equal(value.preservedBusinessCopies,2);assert.equal(value.olderBusinessCopies,1);assert.equal(value.preservedBusinessBytes,44);assert.equal(value.totalBytes,49);assert.ok(!JSON.stringify(value).includes(root));assert.ok(!JSON.stringify(value).includes('PRIVATE'));assert.equal((await readFile(path.join(old,'private.protected.json'))).toString(),'SYNTHETIC PRIVATE DATA');
});

test('large footprint, old working copies and low free space produce clear bounded warnings',()=>{
 const value=buildContinuityCapacity({available:true,complete:true,checkedAt:1,totalBytes:5*1024**3,olderBusinessCopies:10,diskFreeBytes:128*1024**2,privatePath:'SYNTHETIC secret'});assert.equal(value.status,'review');assert.deepEqual(value.warnings.map(row=>row.code),['CONTINUITY_STORAGE_GROWING','CONTINUITY_WORKING_COPIES_RETAINED','CONTINUITY_DISK_SPACE_LOW']);assert.ok(!JSON.stringify(value).includes('privatePath'));assert.ok(!JSON.stringify(value).includes('secret'));assert.equal(buildContinuityCapacity({available:true,complete:false}).status,'attention');
});

test('size scan limits report incomplete rather than a false complete zero-size result',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'shipsimple-continuity-capacity222-'));t.after(()=>rm(root,{recursive:true,force:true}));await writeFile(path.join(root,'one.protected.json'),'SYNTHETIC');await writeFile(path.join(root,'two.protected.json'),'SYNTHETIC');const value=await getContinuityCapacity({directory:root,maximumEntries:1});assert.equal(value.available,true);assert.equal(value.complete,false);assert.equal(value.status,'attention');assert.ok(value.warnings.some(row=>row.code==='CONTINUITY_STORAGE_CHECK_INCOMPLETE'));
});

test('status reader keeps scans off the fast path and refreshes no more than once a minute',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'shipsimple-continuity-capacity222-'));t.after(()=>rm(root,{recursive:true,force:true}));let now=1000;const reader=createContinuityCapacityReader({directory:root,now:()=>now});assert.equal(reader.latest().available,false);await writeFile(path.join(root,'one.protected.json'),'SYNTHETIC');assert.equal((await reader.refresh()).files,1);await writeFile(path.join(root,'two.protected.json'),'SYNTHETIC');assert.equal((await reader.refresh()).files,1);now+=60001;assert.equal((await reader.refresh()).files,2);const copy=reader.latest();copy.files=0;assert.equal(reader.latest().files,2);
});
