import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {createShippingAssistance} from '../lib/shipping-assistance.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {trackingOutputFixture,trackingPath} from './tracking-private-output-fixture240.mjs';

const gets=f=>f.network.calls.slice(f.baseline.calls).filter(c=>c.method==='GET').length;
const privateResult=result=>JSON.stringify(result.body).includes('SYNTHETIC PRIVATE ORIGINAL CARRIER SCAN');
function denied(result){assert.ok([401,409].includes(result.status),JSON.stringify(result));assert.equal(privateResult(result),false);assert.equal(Object.hasOwn(result.body,'boxes'),false);}

test('actual main counter tracking needs no owner approval, returns both original boxes, and a fresh cache hit adds no GET',async t=>{
 const f=await trackingOutputFixture(t),result=await f.call(trackingPath(f.job.id),{});assert.equal(result.status,200,JSON.stringify(result));assert.equal(result.body.boxes.length,2);assert.equal(privateResult(result),true);assert.equal(gets(f),1);const cached=await f.call(trackingPath(f.job.id),{});assert.deepEqual(cached,result);assert.equal(gets(f),1);await f.preserve();
});
for(const mode of ['employee replacement','same employee fresh PIN','physical register revoked','policy replaced away and back'])test('actual main tracking withholds a held carrier reply after '+mode,async t=>{
 const f=await trackingOutputFixture(t),held=f.gate('provider'),pending=f.call(trackingPath(f.job.id),{});await held.entered.promise;
 if(mode==='employee replacement')await f.sign(1);else if(mode==='same employee fresh PIN')await f.sign(0);else if(mode==='physical register revoked')f.control.physicalValid=false;else{
  const before=await f.ok('/api/session');for(const revision of [1,2])await f.rawStaff.update(s=>{s.settings.permissionPolicy={version:1,revision,refundApprovalAboveCents:0,discountApprovalAboveCents:0};s.settings.revision++;});const after=await f.ok('/api/session');assert.equal(before.staff.current.signInKey,after.staff.current.signInKey);assert.equal(before.manager.leaseId,after.manager.leaseId);
 }
 held.release.resolve();denied(await pending);f.control.physicalValid=true;assert.equal(gets(f),1);await f.preserve();
});

test('actual main tracking refuses a replacement during the original private-record read before any provider GET',async t=>{
 const f=await trackingOutputFixture(t),held=f.gate('record'),pending=f.call(trackingPath(f.job.id),{});await held.entered.promise;await f.sign(1);held.release.resolve();denied(await pending);assert.equal(gets(f),0);await f.preserve();
});

test('actual main tracking withholds completed private response bytes after a fresh employee PIN',async t=>{
 const f=await trackingOutputFixture(t),held=f.gate('body'),pending=f.call(trackingPath(f.job.id),{});await held.entered.promise;await f.sign(0);held.release.resolve();denied(await pending);assert.equal(gets(f),1);await f.preserve();
});

test('actual main tracking retains the original employee before a split HTTP request body',async t=>{
 const f=await trackingOutputFixture(t),body=JSON.stringify({synthetic:'SYNTHETIC PRIVATE INPUT'}),split=Math.floor(body.length/2),headers=f.headers(),entered=f.entry();let request;
 const result=new Promise((resolve,reject)=>{request=http.request(f.origin+trackingPath(f.job.id),{method:'POST',headers:{cookie:headers.cookie,origin:f.origin,'content-type':'application/json','content-length':Buffer.byteLength(body),'x-csrf-token':headers.csrf,'x-shipsimple-browser-release':headers.release}},res=>{let text='';res.on('data',part=>text+=part);res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(text)}));});request.on('error',reject);request.write(body.slice(0,split));});
 await entered;await f.sign(1);request.end(body.slice(split));denied(await result);assert.equal(gets(f),0);await f.preserve();
});

test('actual main tracking retains counter access through an unrelated owner unlock and relock',async t=>{
 const f=await trackingOutputFixture(t),held=f.gate('provider'),pending=f.call(trackingPath(f.job.id),{});await held.entered.promise;await f.unlock();await f.ok('/api/lock',{});held.release.resolve();const result=await pending;assert.equal(result.status,200,JSON.stringify(result));assert.equal(result.body.boxes.length,2);assert.equal(gets(f),1);await f.preserve();
});

test('actual main tracking permission denial occurs before shipment or carrier reads for receiving-only staff',async t=>{
 const f=await trackingOutputFixture(t);await f.unlock();const admin=await f.ok('/api/staff/admin');await f.ok('/api/staff/permissions',{requestId:randomUUID(),expectedRevision:admin.settings.revision,enabled:true,confirmed:true,refundApprovalAboveCents:0,discountApprovalAboveCents:0});await f.sign(0);await f.unlock();await f.ok('/api/staff/people',{requestId:randomUUID(),id:f.people[0].id,name:f.people[0].name,role:'receiving',active:true});await f.sign(0);await f.ok('/api/lock',{});const held=f.gate('record'),result=await f.call(trackingPath(f.job.id),{});assert.equal(result.status,403,JSON.stringify(result));assert.equal(privateResult(result),false);assert.equal(gets(f),0);assert.equal(f.control.record,held);f.control.record=null;await f.sign(1);await f.preserve();
});

test('actual concurrent original-staff tracking shares one provider GET without replay',async t=>{
 const f=await trackingOutputFixture(t),held=f.gate('provider'),one=f.call(trackingPath(f.job.id),{});await held.entered.promise;const entered=f.entry(),two=f.call(trackingPath(f.job.id),{});await entered;held.release.resolve();const [a,b]=await Promise.all([one,two]);assert.equal(a.status,200,JSON.stringify(a));assert.deepEqual(b,a);assert.equal(gets(f),1);await f.preserve();
});


test('actual main tracking withholds a held result when the original employee signs out, without withholding a later authorized fresh read',async t=>{
 const f=await trackingOutputFixture(t),held=f.gate('provider'),pending=f.call(trackingPath(f.job.id),{});await held.entered.promise;await f.ok('/api/staff/sign-out',{});held.release.resolve();const result=await pending;assert.equal(result.status,401,JSON.stringify(result));denied(result);assert.equal(gets(f),1);await f.sign(0);const fresh=await f.call(trackingPath(f.job.id),{});assert.equal(fresh.status,200,JSON.stringify(fresh));assert.equal(gets(f),2);await f.preserve();
});

for(const mode of ['fresh PIN','policy revision','physical register revoked'])test('actual main split tracking body rejects original '+mode+' before any carrier lookup',async t=>{
 const f=await trackingOutputFixture(t),body=JSON.stringify({synthetic:'SYNTHETIC PRIVATE INPUT'}),split=Math.floor(body.length/2),headers=f.headers(),entered=f.entry();let request;
 const result=new Promise((resolve,reject)=>{request=http.request(f.origin+trackingPath(f.job.id),{method:'POST',headers:{cookie:headers.cookie,origin:f.origin,'content-type':'application/json','content-length':Buffer.byteLength(body),'x-csrf-token':headers.csrf,'x-shipsimple-browser-release':headers.release}},res=>{let text='';res.on('data',part=>text+=part);res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(text)}));});request.on('error',reject);request.write(body.slice(0,split));});
 await entered;if(mode==='fresh PIN')await f.sign(0);else if(mode==='physical register revoked')f.control.physicalValid=false;else await f.rawStaff.update(s=>{s.settings.permissionPolicy={version:1,revision:1,refundApprovalAboveCents:0,discountApprovalAboveCents:0};s.settings.revision++;});request.end(body.slice(split));denied(await result);f.control.physicalValid=true;assert.equal(gets(f),0);await f.preserve();
});

for(const mode of ['false','rejected Promise'])test('trusted tracking read guard fails closed for '+mode+' before private storage or fetch',async()=>{
 let reads=0,gets=0;const service=createShippingAssistance({store:createMemoryStore(),getShipmentStore:async()=>{reads++;return {get:async()=>null};},fetchImpl:async()=>{gets++;throw Error('Outside fetch forbidden');}});
 await assert.rejects(service.tracking('11111111-1111-4111-8111-111111111111',{authorizeNow:()=>mode==='false'?false:Promise.reject(Error('SYNTHETIC REJECTED AUTHORITY'))}),{code:'TRACKING_READ_ACCESS_REQUIRED',status:401});await new Promise(resolve=>setImmediate(resolve));assert.equal(reads,0);assert.equal(gets,0);
});


test('actual main held tracking rejects a changed trusted logical register binding while the same employee and physical request remain',async t=>{
 const f=await trackingOutputFixture(t),held=f.gate('provider'),pending=f.call(trackingPath(f.job.id),{});await held.entered.promise;const reset=f.rebindLogicalStation();held.release.resolve();try{denied(await pending);}finally{reset();}assert.equal(gets(f),1);await f.preserve();
});


test('actual main authorized DELETE tracking is refused without a private read or GET while POST still works',async t=>{
 const f=await trackingOutputFixture(t),headers=f.headers(),held=f.gate('record'),response=await fetch(f.origin+trackingPath(f.job.id),{method:'DELETE',headers:{cookie:headers.cookie,origin:f.origin,'content-type':'application/json','x-csrf-token':headers.csrf,'x-shipsimple-browser-release':headers.release},body:'{}',signal:AbortSignal.timeout(15000)}),body=await response.json();
 assert.ok([404,405].includes(response.status),JSON.stringify({status:response.status,body}));assert.equal(privateResult({body}),false);assert.equal(f.control.record,held);assert.equal(gets(f),0);f.control.record=null;
 const positive=await f.call(trackingPath(f.job.id),{});assert.equal(positive.status,200,JSON.stringify(positive));assert.equal(positive.body.boxes.length,2);assert.equal(gets(f),1);await f.preserve();
});
