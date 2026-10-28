import test from 'node:test';
import assert from 'node:assert/strict';
import {filterCarrierRates} from '../dist/rate-filter.mjs';
const quotes=[{id:'a',carrier:'ups',serviceName:'Ground',totalCents:1200,deliveryDays:3},{id:'b',carrier:'fedex',serviceName:'Overnight',totalCents:3400,deliveryDays:1},{id:'c',carrier:'ups',serviceName:'Unknown estimate',totalCents:1100,deliveryDays:null},{id:'d',carrier:'fedex',serviceName:'Two days',totalCents:2400,deliveryDays:2}];
test('default comparison sorts all returned customer prices without mutating saved quotes',()=>{assert.deepEqual(filterCarrierRates(quotes).map(q=>q.id),['c','a','d','b']);assert.equal(quotes[0].id,'a');});
test('carrier and speed filters use supplied estimates and omit unknown transit times',()=>{assert.deepEqual(filterCarrierRates(quotes,{carrier:'fedex',maxDays:2}).map(q=>q.id),['d','b']);assert.deepEqual(filterCarrierRates(quotes,{maxDays:1}).map(q=>q.id),['b']);assert.deepEqual(filterCarrierRates(quotes,{carrier:'ups',maxDays:2}),[]);});
test('fastest comparison keeps unavailable estimates last and never guesses speed from a service name',()=>{assert.deepEqual(filterCarrierRates(quotes,{sort:'fastest'}).map(q=>q.id),['b','d','a','c']);assert.equal(filterCarrierRates([{...quotes[2],serviceName:'Super fast next day'}],{maxDays:1}).length,0);});
