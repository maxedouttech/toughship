import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {a04Digest,a04Plan,assertA04Inspection,a04Command,readA04Command,createA04Checkpoints,a04Distributions} from './performance-a04-support.mjs';

test('A04 plan retains original profile/sample order and refuses unbounded runs',()=>{
 const profiles=[{name:'A'},{name:'B'}];assert.deepEqual(a04Plan({profiles,samples:2}).map(row=>[row.index,row.profile.name,row.sample]),[[0,'A',0],[1,'A',1],[2,'B',0],[3,'B',1]]);
 for(const samples of [0,31,1.5,'20'])assert.throws(()=>a04Plan({profiles,samples}));
});
test('A04 preservation cannot pass with expired legacy control, changed sources/data, or hidden hardware activity',()=>{
 const value={freshSyntheticControlSession:true,controlAuthenticationOutsideTimings:true,memoryOnly:true,realStoreTouched:false,businessPreserved:true,catalogPreserved:true,noSales:true,hardwareSpools:[],startupSources:{a:'a'},currentSources:{a:'a'},startupTests:{t:'t'},currentTests:{t:'t'}};
 assert.equal(assertA04Inspection(value),true);
 for(const patch of [{freshSyntheticControlSession:false},{controlAuthenticationOutsideTimings:false},{businessPreserved:false},{catalogPreserved:false},{noSales:false},{hardwareSpools:[{}]},{currentSources:{a:'b'}},{currentTests:{t:'b'}},{realStoreTouched:true}])assert.throws(()=>assertA04Inspection({...value,...patch}));
});
test('A04 boundary commands bind exact run and a new explicit command identity',async()=>{
 const directory=await mkdtemp(path.join(tmpdir(),'shipsimple-a04-command-'));try{
 const runId=randomUUID(),filename=path.join(directory,'control.json'),valid={runId,id:'resume-2',action:'resume'};await writeFile(filename,JSON.stringify(valid));assert.deepEqual(await readA04Command(filename,runId),valid);
 for(const patch of [{runId:randomUUID()},{action:'delete'},{id:'../root'},{extra:true}])assert.throws(()=>a04Command({...valid,...patch},runId));
 await writeFile(filename,' '.repeat(1025));await assert.rejects(readA04Command(filename,runId));
 }finally{await rm(directory,{recursive:true,force:true});}
});
test('A04 checkpoints are exclusive, hash-bound, ordered and survive a later failed case',async()=>{
 const parent=await mkdtemp(path.join(tmpdir(),'shipsimple-a04-checkpoint-')),directory=path.join(parent,'run');try{
 const runId=randomUUID(),binding={sources:{a:'original'},qa:{version:'pinned'}},writer=await createA04Checkpoints({directory,runId,binding}),first=await writer.append({index:0,browser:{samples:[{original:true}]}});
 assert.equal(first.sha256,a04Digest(await readFile(path.join(directory,first.filename),'utf8')));assert.equal(JSON.parse(await readFile(path.join(directory,first.filename),'utf8')).bindingHash,a04Digest(binding));
 await assert.rejects(writer.append({index:0,browser:{replacement:true}}));await writer.append({index:1,browser:{failure:'synthetic failed second case'}});
 assert.equal(JSON.parse(await readFile(path.join(directory,'manifest-001.json'),'utf8')).entries.length,1);assert.equal(JSON.parse(await readFile(path.join(directory,'manifest-002.json'),'utf8')).entries.length,2);assert.equal(JSON.parse(await readFile(path.join(directory,first.filename),'utf8')).browser.samples[0].original,true);
 await assert.rejects(createA04Checkpoints({directory,runId,binding}));
 }finally{await rm(parent,{recursive:true,force:true});}
});
test('A04 incomplete and small-sample percentiles are explicitly exploratory',()=>{
 const metric={longTasks:{count:0,totalMs:0,maxMs:0},rendererWork:{},navigation:{}},rows=Array.from({length:20},(_,n)=>({profile:'A',cold:{pinReadyMs:n+1,signInMs:1,tasks:{},before:metric,after:metric},warm:{readyMs:1,tasks:{},before:metric,after:metric}}));
 const result=a04Distributions(rows,[{name:'A'}]);assert.equal(result.A['cold.pinReadyMs'].p95,19);assert.match(result.A['cold.pinReadyMs'].acceptance,/EXPLORATORY/);assert.match(a04Distributions(rows.slice(0,1),[{name:'A'}],{accepted:true}).A['cold.pinReadyMs'].acceptance,/EXPLORATORY/);
});
