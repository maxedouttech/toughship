import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {randomUUID} from 'node:crypto';
import {createMemoryStore} from '../lib/store.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {createApi} from '../lib/api.mjs';

// Runs the actual main handler. The controlled change occurs immediately after
// invocation, while its first resolved staff-service await is pending. It is
// distinct from the full-HTTP held-body and protected native-write cohorts.
async function fixture(t) {
  const store=createMemoryStore();
  const security=createSecurity({store});
  await security.setupManager('824691');
  const session=security.getSession({headers:{}},{setHeader(){}});
  await security.unlock(session,'824691');
  const staffStore=await createStaffStore({memory:true});
  const seed=createStaffService(staffStore);
  const person=await seed.savePerson({managerUnlocked:true},{requestId:randomUUID(),name:'Synthetic entry owner',pin:'246810',role:'supervisor',active:true});
  await seed.configure({managerUnlocked:true},{requestId:randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:0});
  let outside=0,prints=0;
  const api=createApi({store,security,staffStore,requireStaffIdentity:true,coordinatedBackground:true,localAddressDirectory:null,fetchImpl:async()=>{outside++;throw Error('Outside accounts forbidden');},printer:{listPrinters:async()=>[],printZpl:async()=>{prints++;throw Error('Physical printers forbidden');}}});
  t.after(async()=>{await api.close();assert.equal(outside,0);assert.equal(prints,0);});
  async function call(route,payload,afterStarted) {
    const body=payload===undefined?undefined:Buffer.from(JSON.stringify(payload));
    const request=Readable.from(body?[body]:[]);
    request.method=body?'POST':'GET';request.url=route;
    request.headers={host:'127.0.0.1:15551',origin:'http://127.0.0.1:15551','content-type':'application/json','x-csrf-token':session.csrfToken,...(body?{'content-length':String(body.length)}:{})};
    let status,raw;
    const response={setHeader(){},writeHead(value){status=value;},end(value){raw=String(value);}};
    const pending=api(request,response,new URL('http://127.0.0.1:15551'+route),{session});
    afterStarted?.();
    try {await pending;} catch(error) {return {status:error.status||500,code:error.code,raw:error.message};}
    const parsed=JSON.parse(raw);
    return {status,raw,body:parsed,code:parsed.code};
  }
  assert.equal((await call('/api/staff/sign-in',{staffId:person.id,pin:'246810'})).status,200);
  return {store,staffStore,session,call};
}

for(const route of ['/api/accounting-export/options','/api/accounting-export/preview']) {
  test('original main owner lease is captured before first staff await: '+route,async t=>{
    const f=await fixture(t),before=f.store.read(),staffBefore=f.staffStore.read();
    const payload=route.endsWith('/preview')?{from:'2026-11-04',to:'2026-11-04',includeStaff:false}:undefined;
    const denied=await f.call(route,payload,()=>{f.session.managerLeaseId=randomUUID();});
    assert.ok([401,409].includes(denied.status),JSON.stringify(denied));
    assert.ok(['owner_approval_changed','STAFF_SIGN_IN_CHANGED'].includes(denied.code),JSON.stringify(denied));
    assert.equal(denied.body?.previewId,undefined);assert.equal(denied.body?.businessName,undefined);
    assert.deepEqual(f.store.read(),before);assert.deepEqual(f.staffStore.read(),staffBefore);
    const fresh=await f.call(route,payload);assert.equal(fresh.status,200,JSON.stringify(fresh));
    if(payload)assert.match(fresh.body.previewId,/^[a-f0-9-]{36}$/);
  });
}

test('ordinary imported-label counter listing remains available without owner approval',async t=>{
  const f=await fixture(t);f.session.managerUntil=0;
  const result=await f.call('/api/imported-labels');
  assert.equal(result.status,200,JSON.stringify(result));assert.deepEqual(result.body.labels,[]);
});

test('carrier setup without a signed-in employee explains the required PIN instead of a generic server failure',async t=>{
  const f=await fixture(t);
  assert.equal((await f.call('/api/staff/sign-out',{})).status,200);
  assert.equal((await f.call('/api/unlock',{pin:'824691'})).status,200);
  const result=await f.call('/api/carrier-programs');
  assert.equal(result.status,401,JSON.stringify(result));
  assert.equal(result.code,'CARRIER_PROGRAM_EMPLOYEE_REQUIRED');
  assert.match(result.body.error,/employee PIN/i);
});
