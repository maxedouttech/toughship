import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {confirmDisposableBrowserEvidence,disposableBrowserRootRemoved} from '../scripts/release/browser-isolation.mjs';

test('recovery fixture static favicon cannot replace the original API cookie or CSRF identity', {timeout:30000},async t=>{
 const child=spawn(process.execPath,['tests/recovery-kit-r02-browser-server.mjs'],{cwd:process.cwd(),windowsHide:true,stdio:['ignore','pipe','pipe']}),exited=once(child,'exit');let text='',errors='',metadata,readyResolve,readyReject;
 const ready=new Promise((resolve,reject)=>{readyResolve=resolve;readyReject=reject;}),timer=setTimeout(()=>readyReject(Error('Owned recovery fixture did not start. '+errors)),10000);timer.unref();
 child.stderr.on('data',bytes=>errors+=bytes);child.once('error',readyReject);child.stdout.on('data',bytes=>{text+=bytes;if(!metadata&&text.includes('\n')){try{metadata=JSON.parse(text.split('\n')[0]);clearTimeout(timer);readyResolve(metadata);}catch(error){readyReject(error);}}});
 t.after(async()=>{clearTimeout(timer);assert.ok(metadata,'The owned fixture must identify itself for cleanup.');await fetch(metadata.origin+'/qa/shutdown',{signal:AbortSignal.timeout(5000)});const [code]=await exited;assert.equal(code,0,errors);assert.equal(await disposableBrowserRootRemoved(metadata.isolation),true);});
 await ready;assert.equal(new URL(metadata.origin).hostname,'127.0.0.1');assert.ok(![4173,4174,4175].includes(metadata.port));await confirmDisposableBrowserEvidence(metadata.isolation);
 const icon=await fetch(metadata.origin+'/favicon.ico');assert.equal(icon.headers.getSetCookie().length,0,'Static requests must not create an unrelated browser API session.');
 const initial=await fetch(metadata.origin+'/api/session'),state=await initial.json(),cookie=initial.headers.getSetCookie().map(line=>line.split(';')[0]).join('; ');assert.ok(cookie);assert.match(state.csrfToken,/^[a-f0-9]{64}$/);
 const [again,parallelIcon]=await Promise.all([fetch(metadata.origin+'/api/session',{headers:{cookie}}),fetch(metadata.origin+'/favicon.ico')]);assert.equal((await again.json()).csrfToken,state.csrfToken);assert.equal(parallelIcon.headers.getSetCookie().length,0);
 const unlock=await fetch(metadata.origin+'/api/unlock',{method:'POST',headers:{cookie,origin:metadata.origin,'content-type':'application/json','x-csrf-token':state.csrfToken},body:JSON.stringify({pin:metadata.pin})});assert.equal(unlock.status,200);assert.equal((await unlock.json()).unlocked,true);
 const checkpoint=await fetch(metadata.origin+'/qa/checkpoint',{method:'POST',headers:{cookie,origin:metadata.origin,'content-type':'application/json','x-csrf-token':state.csrfToken},body:'{}'});assert.equal(checkpoint.status,200);
});
