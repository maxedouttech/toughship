import test from 'node:test';
import assert from 'node:assert/strict';
import {easyPostApiFixture,liveKey,accountIds} from './easypost-fixture.mjs';
test('real local readiness route is owner-only, read-only and never echoes credentials or probes providers or printers',async t=>{
  const f=await easyPostApiFixture(t,{useRealRegister:true});await f.configure();const before=f.calls.length,prints=f.prints(),settings=f.store.read();const result=await f.request('/api/readiness');assert.equal(result.status,200,JSON.stringify(result.body));assert.equal(result.body.version,1);assert.equal(result.body.summary.cashRegister,'attention');assert.match(result.body.items.find(row=>row.id==='storage').detail,/not confirmed/);const text=JSON.stringify(result.body);assert.equal(text.includes(liveKey),false);for(const value of Object.values(accountIds))assert.equal(text.includes(value),false);assert.equal(f.calls.length,before);assert.equal(f.prints(),prints);assert.deepEqual(f.store.read(),settings);assert.equal(result.headers['cache-control'],'no-store');await f.request('/api/lock',{});assert.equal((await f.request('/api/readiness')).status,401);
});
