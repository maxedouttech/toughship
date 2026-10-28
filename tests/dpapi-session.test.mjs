import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {Writable,PassThrough} from 'node:stream';
import {performance} from 'node:perf_hooks';
import {createDpapiSession} from '../lib/dpapi-session.mjs';
import {createWindowsCipher} from '../lib/store.mjs';

function fake({onRequest,stall=false}={}){
 const calls=[],children=[];let active=0,maxActive=0;
 const spawnImpl=(file,args,options)=>{calls.push({file,args,options});const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.killed=false;child.unref=()=>{};child.kill=()=>{child.killed=true;queueMicrotask(()=>child.emit('close',1));};child.stdin=new Writable({write(bytes,_encoding,done){const request=JSON.parse(bytes.toString());active++;maxActive=Math.max(maxActive,active);onRequest?.(request,child);done();if(!stall)setImmediate(()=>{active--;child.stdout.write(JSON.stringify({id:request.id,ok:true,values:request.values})+'\n');});}});children.push(child);return child;};
 return {spawnImpl,calls,children,maxActive:()=>maxActive};
}
test('private DPAPI pipe reuses one hidden trusted process and serializes values without argument leakage',async()=>{
 const f=fake(),session=createDpapiSession({spawnImpl:f.spawnImpl}),secret=Buffer.from('SYNTHETIC-SECRET-ONLY').toString('base64');
 try{const values=await Promise.all(Array.from({length:20},()=>session.run('encrypt',[secret],1024)));assert.equal(f.calls.length,1);assert.equal(f.maxActive(),1);assert.ok(values.every(v=>v[0]===secret));const call=f.calls[0];assert.equal(call.options.windowsHide,true);assert.deepEqual(call.options.stdio,['pipe','pipe','pipe']);assert.ok(call.args.includes('-EncodedCommand'));assert.ok(!JSON.stringify(call.args).includes(secret));assert.ok(!JSON.stringify(call.args).includes('SYNTHETIC-SECRET-ONLY'));assert.ok(!call.args.includes('-ExecutionPolicy'));}finally{session.close();}
});
test('wrong reply identity fails closed, rejects queued requests, and allows a new clean process',async()=>{
 let wrong=true;const f=fake({stall:true,onRequest(r,c){setImmediate(()=>c.stdout.write(JSON.stringify({id:wrong?'wrong':r.id,ok:true,values:r.values})+'\n'));}}),s=createDpapiSession({spawnImpl:f.spawnImpl});
 try{const results=await Promise.allSettled([s.run('encrypt',['eA=='],1024),s.run('encrypt',['eQ=='],1024)]);assert.ok(results.every(v=>v.status==='rejected'));assert.ok(f.children[0].killed);wrong=false;assert.deepEqual(await s.run('decrypt',['eA=='],1024),['eA==']);assert.equal(f.calls.length,2);}finally{s.close();}
});
test('worker timeout and shutdown reject pending work without copying diagnostics or retrying it',async()=>{
 const f=fake({stall:true}),s=createDpapiSession({spawnImpl:f.spawnImpl,timeoutMs:20});try{const p=s.run('encrypt',['eA=='],1024);f.children[0].stderr.write('SYNTHETIC SENSITIVE DIAGNOSTIC');await assert.rejects(p,e=>!e.message.includes('SENSITIVE'));assert.equal(f.calls.length,1);assert.ok(f.children[0].killed);const queued=s.run('encrypt',['eQ=='],1024);s.close();await assert.rejects(queued);await assert.rejects(()=>s.run('encrypt',['eA=='],1024));}finally{s.close();}
});
test('pipe bounds and unexpected output are rejected before values can be accepted',async()=>{
 const f=fake({stall:true}),s=createDpapiSession({spawnImpl:f.spawnImpl});try{for(const args of [['other',['eA=='],1024],['encrypt',['bad'],1024],['encrypt',Array(129).fill('eA=='),1024],['encrypt',['eA=='],16]])await assert.rejects(()=>s.run(...args));assert.equal(f.calls.length,0);const pending=s.run('encrypt',['eA=='],1024);f.children[0].stdout.write('not a valid response\n');await assert.rejects(pending);assert.ok(f.children[0].killed);}finally{s.close();}
});
test('idle pipe closes and the next request starts a fresh worker',async()=>{
 const f=fake(),s=createDpapiSession({spawnImpl:f.spawnImpl,idleMs:15});try{await s.run('encrypt',['eA=='],1024);await new Promise(r=>setTimeout(r,35));assert.ok(f.children[0].stdin.writableEnded);await s.run('encrypt',['eA=='],1024);assert.equal(f.calls.length,2);}finally{s.close();}
});
test('real Windows session DPAPI preserves old CurrentUser ciphertext, UTF8, batches and size guards',{skip:process.platform!=='win32'},async()=>{
 const fast=createWindowsCipher({maxBytes:65536}),old=createWindowsCipher({maxBytes:65536,reuseProcess:false}),values=['SYNTHETIC ONLY','accent é and null\u0000 character',''];
 const oldRecord=await old.encrypt(values[1]);assert.equal(await fast.decrypt(oldRecord),values[1]);
 const start=performance.now(),encrypted=await fast.encryptMany(values);assert.deepEqual(await fast.decryptMany(encrypted),values);assert.equal(await old.decrypt(encrypted[0]),values[0]);assert.equal(fast.id,old.id);
 await Promise.all(Array.from({length:12},async(_,i)=>assert.equal(await fast.decrypt(await fast.encrypt('synthetic '+i)),'synthetic '+i)));
 assert.ok(performance.now()-start<15000,'Warm sequence completes within the existing per-request timeout');await assert.rejects(()=>fast.encrypt('x'.repeat(65537)));await assert.rejects(()=>fast.decrypt('not base64'));await assert.rejects(()=>fast.encryptMany(Array(129).fill('x')));
});
