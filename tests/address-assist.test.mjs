import test from 'node:test';
import assert from 'node:assert/strict';
import {createAddressAssist,normalizeAddressSuggestions} from '../lib/address-assist.mjs';
const item=(extra={})=>({properties:{housenumber:'123',street:'Example Street',city:'Modesto',state:'California',postcode:'95354',countrycode:'US',...extra}});
test('address candidates preserve street details, map state names, and reject incomplete or wrong-country suggestions',()=>{
  const result=normalizeAddressSuggestions({features:[item(),item(),item({housenumber:''}),item({countrycode:'CA'}),item({state:'Unverified State'}),item({postcode:'not a ZIP'})]},'US');assert.equal(result.length,1);assert.deepEqual(result[0].address,{streetLines:['123 Example Street'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US'});
  const ca=normalizeAddressSuggestions({features:[item({countrycode:'CA',city:'Toronto',state:'Ontario',postcode:'M5V 2T6'})]},'CA');assert.equal(ca[0].address.state,'ON');
});
test('no external address query occurs without explicit manager opt-in',async()=>{
  let calls=0;const service=createAddressAssist({fetchImpl:async()=>{calls++;return new Response('{}');}});await assert.rejects(service.suggest({query:'123 Example Street',country:'US'}),{code:'ONLINE_SUGGESTIONS_DISABLED'});assert.equal(calls,0);
});
test('fixed HTTPS endpoint, bounded query, throttling and cache limit public-service requests without credential fields',async()=>{
  let calls=0,clock=10000,urlSeen,initSeen;const service=createAddressAssist({now:()=>clock,fetchImpl:async(url,init)=>{calls++;urlSeen=new URL(url);initSeen=init;return new Response(JSON.stringify({features:[item()]}));}});
  const a=await service.suggest({query:'123 Example Street',country:'US',phone:'SECRET_PHONE',apiKey:'SECRET_KEY'},{enabled:true});assert.equal(a.suggestions.length,1);assert.equal(urlSeen.origin,'https://photon.komoot.io');assert.equal(urlSeen.searchParams.get('countrycode'),'US');assert.equal(initSeen.redirect,'error');assert.equal(urlSeen.href.includes('SECRET'),false);
  await service.suggest({query:'123 Example Street',country:'US'},{enabled:true});assert.equal(calls,1);await assert.rejects(service.suggest({query:'124 Example Street',country:'US'},{enabled:true}),{code:'ADDRESS_LOOKUP_BUSY'});clock+=1101;await service.suggest({query:'124 Example Street',country:'US'},{enabled:true});assert.equal(calls,2);
});
test('service outages, invalid JSON and oversized replies retain manual entry without claiming address validation',async()=>{
  for(const response of [()=>new Response('not JSON'),()=>new Response('unavailable',{status:503}),()=>new Response('{}',{headers:{'content-length':'999999'}})]){const service=createAddressAssist({fetchImpl:async()=>response()});const r=await service.suggest({query:'123 Example Street',country:'US'},{enabled:true});assert.deepEqual(r.suggestions,[]);assert.match(r.message,/keep entering/);}
});
