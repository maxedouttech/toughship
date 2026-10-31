import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createOperationsStore} from '../lib/operations.mjs';
import {createOperationsApi} from '../lib/operations-api.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {easyPostApiFixture} from './easypost-fixture.mjs';

const receive=extra=>({requestKey:randomUUID(),retailer:'amazon',carrier:'ups',trackingNumbers:['1Z999AA10123456784','1Z999AA10123456785'],packageCount:2,customerName:'Synthetic return customer',note:'Both physical labels checked',staff:'CLIENT NAME',returnLabelConfirmed:true,...extra});
const request=extra=>({requestId:randomUUID(),...extra});

test('exact return request lookup preserves receiver and later edits across a different employee without repeating receipt',async t=>{
 const f=await easyPostApiFixture(t,{useRealRegister:true});
 const a=(await f.request('/api/staff/people',request({name:'Synthetic Returns Alex',role:'counter',active:true,pin:'246810'}))).body,b=(await f.request('/api/staff/people',request({name:'Synthetic Returns Blair',role:'counter',active:true,pin:'135790'}))).body;
 await f.request('/api/staff/settings',request({expectedRevision:0,enabled:true,autoLockMinutes:1}));await f.request('/api/lock',{});
 const input=receive(),route='/api/operations/returns/requests/'+input.requestKey;
 assert.equal((await f.request(route)).status,401);
 await f.request('/api/staff/sign-in',{staffId:a.id,pin:'246810'});
 assert.equal((await f.request('/api/operations/returns/requests/')).status,404);assert.equal((await f.request('/api/operations/returns/requests/not-a-request')).status,404);
 assert.deepEqual((await f.request(route)).body,{record:null});
 const received=(await f.request('/api/operations/returns',input)).body.record;
 await f.request('/api/staff/lock',{});assert.equal((await f.request(route)).status,401);
 await f.request('/api/staff/sign-in',{staffId:b.id,pin:'135790'});
 const found=await f.request(route);assert.equal(found.status,200);assert.equal(found.body.record.id,received.id);assert.equal(found.body.record.receivedBy.staffId,a.id);assert.equal(found.body.record.events.length,1);assert.equal(found.body.record.packageCount,2);assert.deepEqual(found.body.record.trackingNumbers,input.trackingNumbers);assert.equal(found.body.record.returnRequests,undefined);
 const edit=receive({id:received.id,note:'Blair checked the intact second box'}),edited=(await f.request('/api/operations/returns',edit)).body.record;
 assert.equal(edited.receivedBy.staffId,a.id);assert.equal(edited.events.at(-1).actor.staffId,b.id);
 for(const key of [input.requestKey,edit.requestKey]){const result=(await f.request('/api/operations/returns/requests/'+key)).body.record;assert.equal(result.id,received.id);assert.equal(result.note,edit.note);assert.deepEqual(result.events,edited.events);assert.equal(result.returnRequests,undefined);}
 assert.deepEqual((await f.request('/api/operations/returns/requests/'+randomUUID())).body,{record:null});
 const records=(await f.request('/api/operations/search',{returnsOnly:true,includeClosed:true})).body;assert.equal(records.total,1);assert.equal(records.records[0].receivedBy.staffId,a.id);
 assert.equal((await f.request('/api/register/sales')).body.sales.length,0);assert.equal(f.buyCount(),0);
});

test('return lookup is a read only view and never exposes internal accepted-request logs',async()=>{
 const operations=await createOperationsStore({memory:true}),input=receive(),actor={kind:'staff',authenticated:true,staffId:randomUUID(),name:'Synthetic Receiver',role:'counter'},saved=await operations.saveReturn(input,{actor}),before=operations.read();
 assert.equal(operations.returnRequest(input.requestKey).id,saved.id);assert.equal(operations.returnRequest(randomUUID()),null);assert.equal(operations.returnRequest(input.requestKey).returnRequests,undefined);assert.deepEqual(operations.read(),before);assert.throws(()=>operations.returnRequest('not-a-request'));
});

test('delayed request lookup rechecks the staff session before exposing a saved return',async()=>{
 const operations=await createOperationsStore({memory:true}),input=receive();await operations.saveReturn(input);let release,allowed=true,sent=false;const delayed=new Promise(resolve=>release=resolve),api=createOperationsApi({store:createMemoryStore(),operationsStore:delayed,memory:true,security:{}}),session={counterPermissionCheckNow(){if(!allowed)throw Object.assign(Error('Sign in again'),{code:'STAFF_SIGN_IN_REQUIRED',status:401});return {kind:'staff',authenticated:true};}};
 const pending=api.handle({method:'GET'},{writeHead(){},end(){sent=true;}},new URL('http://127.0.0.1/api/operations/returns/requests/'+input.requestKey),session);await new Promise(resolve=>setImmediate(resolve));allowed=false;release(operations);await assert.rejects(pending,{code:'STAFF_SIGN_IN_REQUIRED'});assert.equal(sent,false);
});
