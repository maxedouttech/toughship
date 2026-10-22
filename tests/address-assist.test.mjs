import test from 'node:test';
import assert from 'node:assert/strict';
import {createAddressAssist,normalizeAddressSuggestions,normalizePostalPlaces} from '../lib/address-assist.mjs';
const item=(extra={})=>({properties:{housenumber:'123',street:'Example Street',city:'Modesto',state:'California',postcode:'95354',countrycode:'US',...extra}});
const query={query:'123 Example Street',country:'US',postalCode:'95354'};
const postal=(places=[{'place name':'Modesto','state abbreviation':'CA'}],extra={})=>({'country abbreviation':'US','post code':'95354',places,...extra});
const json=value=>new Response(JSON.stringify(value));

test('address candidates preserve street details, map state names, and reject incomplete or wrong-country suggestions',()=>{
  const result=normalizeAddressSuggestions({features:[item(),item(),item({housenumber:''}),item({countrycode:'CA'}),item({state:'Unverified State'}),item({postcode:'not a ZIP'})]},'US');assert.equal(result.length,1);assert.deepEqual(result[0].address,{streetLines:['123 Example Street'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US'});
  const ca=normalizeAddressSuggestions({features:[item({countrycode:'CA',city:'Toronto',state:'Ontario',postcode:'M5V 2T6'})]},'CA');assert.equal(ca[0].address.state,'ON');
});
test('strict street suggestions reject unrelated house numbers, streets, ZIPs, and states even when provider ranks them',()=>{
  const features=[item(),item({housenumber:'124'}),item({street:'Elsewhere Street'}),item({postcode:'95351'}),item({state:'Washington'}),item({street:'Example Stamford'})];
  const result=normalizeAddressSuggestions({features},'US',{...query,state:'CA'});assert.equal(result.length,1);assert.equal(result[0].address.streetLines[0],'123 Example Street');
});
test('street matching supports suffixes, direction abbreviations, ordinals and a final partial word without fuzzy street replacement',()=>{
  const features=[item({housenumber:'1010',street:'10th Street'}),item({housenumber:'1010',street:'4th Street'}),item({housenumber:'1010',street:'Tenth Avenue'})];
  assert.equal(normalizeAddressSuggestions({features},'US',{query:'1010 Tenth St',postalCode:'95354'}).length,1);
  const direction={features:[item({street:'North McHenry Avenue'}),item({street:'South McHenry Avenue'})]};
  assert.equal(normalizeAddressSuggestions(direction,'US',{query:'123 N McHen',postalCode:'95354'}).length,1);
  assert.equal(normalizeAddressSuggestions(direction,'US',{query:'123 N Main',postalCode:'95354'}).length,0);
  assert.equal(normalizeAddressSuggestions({features:[item({street:'Recipient Court'})]},'US',{query:'123 Recipient Co',postalCode:'95354'}).length,1,'Partial suffix words remain matchable after abbreviation normalization');
  assert.equal(normalizeAddressSuggestions({features},'US',{query:'1010 Tent',postalCode:'95354'}).length,2,'A partial ordinal word can match the numeric ordinal form');
});
test('ZIP restriction allows valid alternate city names; city and state constrain results without ZIP',()=>{
  const features=[item({city:'North Logan',state:'Utah',postcode:'84341'}),item({city:'Logan',state:'Utah',postcode:'84321'})];
  const matches=normalizeAddressSuggestions({features},'US',{query:'123 Example St',postalCode:'84341',city:'Logan',state:'UT'});assert.equal(matches.length,1);assert.equal(matches[0].address.city,'North Logan');
  const city=normalizeAddressSuggestions({features:[item(),item({city:'Manteca'}),item({state:'Washington'})]},'US',{query:'123 Example St',city:'Modes',state:'ca'});assert.equal(city.length,1);
});
test('both public address services require explicit manager opt-in, including cached values',async()=>{
  let calls=0;const service=createAddressAssist({fetchImpl:async()=>{calls++;return json(postal());}});
  await assert.rejects(service.suggest(query),{code:'ONLINE_SUGGESTIONS_DISABLED'});await assert.rejects(service.postal({postalCode:'95354',country:'US'}),{code:'ONLINE_SUGGESTIONS_DISABLED'});assert.equal(calls,0);
  await service.postal({postalCode:'95354',country:'US'},{enabled:true});await assert.rejects(service.postal({postalCode:'95354',country:'US'}),{code:'ONLINE_SUGGESTIONS_DISABLED'});assert.equal(calls,1);
});
test('no worldwide house guessing occurs without ZIP or city/state; invalid locality fields never reach provider',async()=>{
  let calls=0;const service=createAddressAssist({fetchImpl:async()=>{calls++;return json({features:[item()]});}});
  for(const value of [{query:'123 Example St',country:'US'},{query:'123 Example St',country:'US',city:'Modesto'},{...query,postalCode:'953'},{...query,query:'Example'},{query:'42 High Street',country:'GB'}])assert.deepEqual((await service.suggest(value,{enabled:true})).suggestions,[]);
  for(const value of [{...query,city:'<script>'},{...query,state:123},{...query,postalCode:'a'.repeat(21)}])await assert.rejects(service.suggest(value,{enabled:true}),{code:'INVALID_ADDRESS_QUERY'});
  assert.equal(calls,0);
});
test('fixed structured HTTPS endpoint sends only street/locality context and caches by every address field',async()=>{
  let calls=0,clock=10000,urlSeen,initSeen;const service=createAddressAssist({now:()=>clock,fetchImpl:async(url,init)=>{calls++;urlSeen=new URL(url);initSeen=init;return json({features:[item()]});}});
  const a=await service.suggest({...query,phone:'SECRET_PHONE',apiKey:'SECRET_KEY',street2:'SECRET_UNIT'},{enabled:true});assert.equal(a.suggestions.length,1);assert.equal(urlSeen.origin,'https://photon.komoot.io');assert.equal(urlSeen.pathname,'/structured');assert.equal(urlSeen.searchParams.get('countrycode'),'US');assert.equal(urlSeen.searchParams.get('postcode'),'95354');assert.equal(urlSeen.searchParams.get('housenumber'),'123');assert.equal(urlSeen.searchParams.get('street'),'Example Street');assert.equal(urlSeen.searchParams.get('layer'),'house');assert.equal(initSeen.redirect,'error');assert.equal(urlSeen.href.includes('SECRET'),false);
  await service.suggest(query,{enabled:true});assert.equal(calls,1);await assert.rejects(service.suggest({...query,postalCode:'95351'},{enabled:true}),error=>error.code==='ADDRESS_LOOKUP_BUSY'&&error.retryAfterMs===1100);clock+=1101;await service.suggest({...query,postalCode:'95351'},{enabled:true});assert.equal(calls,2);
  clock+=1101;await service.suggest({...query,postalCode:'',city:'Modesto',state:'CA'},{enabled:true});assert.equal(urlSeen.searchParams.get('city'),'Modesto');assert.equal(urlSeen.searchParams.get('state'),'CA');assert.equal(urlSeen.searchParams.has('postcode'),false);
});
test('postal lookup returns multiple distinct city/state choices and normalizes ZIP+4 without sending private fields',async()=>{
  let calls=0,seen,options;const service=createAddressAssist({fetchImpl:async(url,init)=>{calls++;seen=new URL(url);options=init;return json(postal([{'place name':'Modesto','state abbreviation':'CA'},{'place name':'Modesto','state abbreviation':'CA'},{'place name':'Riverbank','state abbreviation':'CA'},{'place name':'<invalid>','state abbreviation':'CA'}]));}});
  const value=await service.postal({postalCode:'95354-1234',country:'US',query:'PRIVATE STREET',name:'PRIVATE NAME',phone:'PRIVATE PHONE'},{enabled:true});assert.deepEqual(value.places,[{city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US'},{city:'Riverbank',state:'CA',postalCode:'95354',countryCode:'US'}]);assert.equal(seen.href,'https://api.zippopotam.us/us/95354');assert.equal(options.redirect,'error');assert.ok(!JSON.stringify({url:seen,options}).includes('PRIVATE'));assert.match(value.message,/more than one/);
  await service.postal({postalCode:'95354',country:'US'},{enabled:true});assert.equal(calls,1);
});
test('postal normalizer rejects wrong countries, mismatched ZIPs, missing cities and invalid state codes',()=>{
  assert.deepEqual(normalizePostalPlaces(postal([],{ 'country abbreviation':'CA'}),'95354'),[]);assert.deepEqual(normalizePostalPlaces(postal([],{ 'post code':'95351'}),'95354'),[]);assert.deepEqual(normalizePostalPlaces(postal([{'place name':'Modesto','state abbreviation':'XX'},{'place name':'','state abbreviation':'CA'}]),'95354'),[]);
});
test('street and postal lookups have independent throttles and caches',async()=>{
  let calls=0;const service=createAddressAssist({now:()=>10000,fetchImpl:async url=>{calls++;return json(new URL(url).hostname==='api.zippopotam.us'?postal():{features:[item()]});}});
  assert.equal((await service.postal({postalCode:'95354',country:'US'},{enabled:true})).places.length,1);assert.equal((await service.suggest(query,{enabled:true})).suggestions.length,1);assert.equal(calls,2);await assert.rejects(service.postal({postalCode:'95351',country:'US'},{enabled:true}),{code:'ADDRESS_LOOKUP_BUSY',retryAfterMs:1100});await service.suggest(query,{enabled:true});assert.equal(calls,2);
});
test('invalid postal inputs and arbitrary country endpoints never make external requests',async()=>{
  let calls=0;const service=createAddressAssist({fetchImpl:async()=>{calls++;return json({});}});
  for(const value of [{postalCode:'9535',country:'US'},{postalCode:'953540',country:'US'},{postalCode:'95354/../../secret',country:'US'},{postalCode:'95354',country:'CA'},{postalCode:95354,country:'US'}])await assert.rejects(service.postal(value,{enabled:true}),{code:'INVALID_POSTAL_QUERY'});
  assert.equal(calls,0);
});
test('service outages, invalid JSON and oversized replies keep manual entry without claiming verification',async()=>{
  for(const response of [()=>new Response('not JSON'),()=>new Response('unavailable',{status:503}),()=>new Response('{}',{headers:{'content-length':'999999'}}),()=>new Response('a'.repeat(250001))]){
    const service=createAddressAssist({fetchImpl:async()=>response()});const r=await service.suggest(query,{enabled:true});assert.deepEqual(r.suggestions,[]);assert.equal(r.available,false);assert.match(r.message,/keep entering/);const zip=await service.postal({postalCode:'95354',country:'US'},{enabled:true});assert.deepEqual(zip.places,[]);assert.equal(zip.available,false);assert.match(zip.message,/enter the city and state/);
  }
});
test('unknown ZIP is an editable empty lookup, not a validation verdict',async()=>{
  const service=createAddressAssist({fetchImpl:async()=>new Response('not found',{status:404})});const value=await service.postal({postalCode:'00000',country:'US'},{enabled:true});assert.deepEqual(value.places,[]);assert.match(value.message,/Enter the city and state yourself/);
});
test('international street searches retain country and locality restrictions',async()=>{
  let seen;const service=createAddressAssist({fetchImpl:async url=>{seen=new URL(url);return json({features:[item({housenumber:'42',street:'High Street',city:'London',state:'England',postcode:'SW1A 1AA',countrycode:'GB'}),item({housenumber:'42',street:'High Street',city:'London',state:'England',postcode:'SW1A 2AA',countrycode:'GB'})]});}});
  const result=await service.suggest({query:'42 High St',country:'GB',postalCode:'SW1A 1AA',city:'London',state:'england'},{enabled:true});assert.equal(result.suggestions.length,1,'International state names compare without case-sensitive mismatches');assert.equal(seen.searchParams.get('countrycode'),'GB');assert.equal(seen.searchParams.get('postcode'),'SW1A 1AA');
});
