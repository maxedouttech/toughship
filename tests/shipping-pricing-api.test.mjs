import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {easyPostApiFixture,packageDetails} from './easypost-fixture.mjs';
const rule={id:'ups-ground',carrier:'ups',service:'UPS Ground',markupPercent:'25',flatFee:'2.00',minimumPrice:'0',enabled:true};
test('automatic and manual grouped quotes use the same saved service rule once',async t=>{
  const f=await easyPostApiFixture(t,{useRealRegister:true});await f.configure();
  const saved=await f.request('/api/shipping-pricing',{expectedRevision:0,rules:[rule]});assert.equal(saved.status,200);assert.equal(saved.body.revision,1);
  const rates=await f.quote(),ups=rates.body.quotes.find(q=>q.carrier==='ups');assert.equal(ups.baseCents,10000);assert.equal(ups.totalCents,12700);assert.equal(ups.pricingRuleId,'ups-ground');
  const configured=await f.request('/api/register/settings',{requestId:randomUUID(),expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]))});assert.equal(configured.status,200);
  const cart=(await f.request('/api/register/carts',{requestId:randomUUID()})).body;
  const manual=await f.request(`/api/register/carts/${cart.id}/manual-shipping`,{requestId:randomUUID(),expectedRevision:cart.revision,manualId:randomUUID(),carrier:'ups',serviceName:'UPS Ground',carrierCostCents:10000,shipment:packageDetails,allBoxesConfirmed:true,packingLines:[],packingCatalogRevision:0});assert.equal(manual.status,200,JSON.stringify(manual.body));assert.equal(manual.body.totalCents,12700);assert.equal(f.buyCount(),0);
});
test('saving a carrier price rule invalidates older automatic prices and rejects stale manager edits',async t=>{
  const f=await easyPostApiFixture(t);await f.configure();const rates=await f.quote(),chosen=rates.body.quotes[0];
  assert.equal((await f.request('/api/shipping-pricing',{expectedRevision:0,rules:[rule]})).status,200);
  assert.equal((await f.request('/api/quote',{id:chosen.id})).body.code,'STALE_QUOTE');
  assert.equal((await f.request('/api/shipping-pricing',{expectedRevision:0,rules:[]})).status,400);
  await f.request('/api/lock',{});assert.equal((await f.request('/api/shipping-pricing')).status,401);assert.equal((await f.request('/api/shipping-pricing',{expectedRevision:1,rules:[]})).status,401);
});
