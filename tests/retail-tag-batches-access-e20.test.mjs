import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {easyPostApiFixture} from './easypost-fixture.mjs';

const request=value=>({requestId:randomUUID(),...value});
test('actual tag request bodies retain the original employee and same-person generation under the same owner lease',async t=>{
 const f=await easyPostApiFixture(t,{useRealRegister:true}),people=[];
 for(const[name,pin]of [['SYNTHETIC tag Alex','246810'],['SYNTHETIC tag Casey','369852']])people.push({...((await f.request('/api/staff/people',request({name,pin,role:'supervisor',active:true}))).body),pin});
 assert.equal((await f.request('/api/staff/settings',request({expectedRevision:0,enabled:true,autoLockMinutes:0}))).status,200);
 const first=await fetch(f.base+'/api/session'),cookie=first.headers.get('set-cookie').split(';')[0],csrf=(await first.json()).csrfToken;
 const raw=async(path,payload)=>{const response=await fetch(f.base+path,{method:payload===undefined?'GET':'POST',headers:{cookie,...(payload===undefined?{}:{origin:f.base,'content-type':'application/json','x-csrf-token':csrf})},...(payload===undefined?{}:{body:JSON.stringify(payload)})});return {status:response.status,body:await response.json()};};
 assert.equal((await raw('/api/unlock',{pin:'824691'})).status,200);
 const sign=person=>raw('/api/staff/sign-in',{staffId:person.id,pin:person.pin});assert.equal((await sign(people[0])).status,200);
 const ownerLease=(await raw('/api/session')).body.manager.leaseId,originalRead=f.security.readJson;let entered;
 f.security.readJson=function(req,...args){if(entered&&req.url.startsWith('/api/retail-tag-batches')){const resolve=entered;entered=null;resolve();}return originalRead.call(this,req,...args);};
 t.after(()=>{f.security.readJson=originalRead;});
 async function delayed(change){
  let arrival;const arrived=new Promise(resolve=>arrival=resolve);entered=arrival;
  const body=Buffer.from(JSON.stringify(request({expectedRevision:null,labelSizeId:'3x2',includeBarcodes:true})));let outgoing;
  const reply=new Promise((resolve,reject)=>{outgoing=http.request(f.base+'/api/retail-tag-batches/profile',{method:'POST',headers:{cookie,origin:f.base,'content-type':'application/json','x-csrf-token':csrf,'content-length':body.length}},res=>{let text='';res.on('data',chunk=>text+=chunk);res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(text)}));});outgoing.on('error',reject);outgoing.write(body.subarray(0,1));});
  try{await arrived;await change();assert.equal((await raw('/api/session')).body.manager.leaseId,ownerLease);outgoing.end(body.subarray(1));return await reply;}finally{if(!outgoing.writableEnded)outgoing.end(body.subarray(1));}
 }
 for(const person of [people[1],people[0]]){
  assert.equal((await sign(people[0])).status,200);
  const result=await delayed(async()=>assert.equal((await sign(person)).status,200));
  assert.equal(result.status,409,JSON.stringify(result.body));assert.equal(result.body.code,'STAFF_SIGN_IN_CHANGED');
  const state=(await raw('/api/retail-tag-batches/state')).body;assert.deepEqual(state.batches,[]);assert.equal(state.profile,null);
 }
 assert.equal(f.calls.length,0);assert.equal(f.prints(),0);
});
