import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createSecurity,hashPin} from '../lib/security.mjs';
import {mailboxIdFixture,ID_REVIEW_NOW} from './mailbox-id-report-fixtures.mjs';
async function fixture(t){
  const f=await mailboxIdFixture(),clock={value:ID_REVIEW_NOW},now=()=>clock.value,store=createMemoryStore({settings:{businessName:'SYNTHETIC ID REPORT',origin:{timeZone:'America/Los_Angeles'}},managerPinHash:await hashPin('824691')});let expireOnRead=false;
  const readSnapshot=()=>{const value=f.raw.snapshot();if(expireOnRead){expireOnRead=false;clock.value+=61000;}return value;},mailServicesStore={...f.raw,read:readSnapshot,snapshot:readSnapshot},security=createSecurity({store,now}),api=createApi({store,security,now,mailServicesStore,fetchImpl:async()=>{throw Error('External services are forbidden');},printer:{listPrinters:async()=>[],printZpl:async()=>{throw Error('Physical printing is forbidden');}}}),server=await createAppServer({store,security,apiHandler:api});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(async()=>{await api.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
  const base='http://127.0.0.1:'+server.address().port;let cookie='',csrf='';const request=async(route,payload)=>{const method=payload===undefined?'GET':'POST',response=await fetch(base+route,{method,headers:{cookie,...(method==='POST'?{origin:base,'content-type':'application/json','x-csrf-token':csrf}:{})},...(method==='POST'?{body:JSON.stringify(payload)}:{})});if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];const body=await response.json();if(body.csrfToken)csrf=body.csrfToken;return {status:response.status,body};};
  await request('/api/session');assert.equal((await request('/api/unlock',{pin:'824691'})).status,200);const staff=[];for(const role of ['counter','supervisor'])staff.push((await request('/api/staff/people',{requestId:randomUUID(),name:'SYNTHETIC '+role,role,active:true,pin:'246810'})).body);assert.equal((await request('/api/staff/settings',{requestId:randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:1})).status,200);return {...f,request,staff,expireRead:()=>expireOnRead=true};
}
test('actual main owner report/CSV reject counter and supervisor and expose only needed current customer/date fields',async t=>{
  const f=await fixture(t),before=f.raw.snapshot();assert.equal((await f.request('/api/mailbox-id-report')).status,200);await f.request('/api/lock',{});
  for(const person of f.staff){assert.equal((await f.request('/api/staff/sign-in',{staffId:person.id,pin:'246810'})).status,200);for(const route of ['/api/mailbox-id-report','/api/mailbox-id-report/export']){const response=await f.request(route);assert.equal(response.status,401,JSON.stringify(response.body));assert.equal(JSON.stringify(response.body).includes('EXPIRED AND DUE'),false);}}
  await f.request('/api/unlock',{pin:'824691'});const report=await f.request('/api/mailbox-id-report?asOf=2026-10-28&filter=all'),csv=await f.request('/api/mailbox-id-report/export?asOf=2026-10-28&filter=expired');assert.equal(report.status,200);assert.equal(report.body.rows.length,6);assert.equal(csv.status,200);assert.ok(csv.body.csvText.includes('EXPIRED AND DUE SYNTHETIC'));for(const value of [report.body,csv.body]){const text=JSON.stringify(value);assert.equal(text.includes('DO NOT EXPOSE'),false);assert.equal(text.includes('SYNTHETIC PROTECTED REFERENCE'),false);}assert.deepEqual(f.raw.snapshot(),before);
});
test('actual main report denies earlier staff expiry despite later owner deadline after canonical source read',async t=>{
  const f=await fixture(t);await f.request('/api/lock',{});await f.request('/api/staff/sign-in',{staffId:f.staff[0].id,pin:'246810'});await f.request('/api/unlock',{pin:'824691'});f.expireRead();const response=await f.request('/api/mailbox-id-report/export');assert.equal(response.status,401,JSON.stringify(response.body));assert.equal(JSON.stringify(response.body).includes('SYNTHETIC'),false);assert.equal((await f.request('/api/session')).body.manager.unlocked,false);
});
