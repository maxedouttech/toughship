import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {validatePackage} from '../dist/quote-core.mjs';
import {normalizeShipment,validateSettings} from '../lib/shipment.mjs';
import {getShipmentPackages,totalPackageWeight,totalPackageValue} from '../lib/packages.mjs';
import {normalizeHelperShipment} from '../lib/browser-helper.mjs';
import {getRates as uspsRates} from '../lib/carriers/usps.mjs';
import {validateShipment as uspsShipping} from '../lib/carriers/usps-shipping.mjs';
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';

const box={weightLb:'2',weightOz:'0',length:'12',width:'9',height:'6',declaredValue:'100.00'};
const second={weightLb:'7',weightOz:'3.333',length:'20.25',width:'15',height:'8',declaredValue:'500.00'};
const input={origin:'95354',destination:'10001',country:'US',destinationCity:'New York',destinationState:'NY',destinationStreet:'20 Example Street',...box,packages:[box,second],shipDate:'2099-01-01',addressType:'residential',packaging:'own',signature:'none',contentsKind:'goods',contents:'Books'};
const settings=validateSettings({businessName:'Fixture',origin:{streetLines:['123 Fixture St'],city:'Modesto',state:'CA',postalCode:'95354',timeZone:'America/Los_Angeles'},markupPercent:'20',flatFee:'1.23',pickupMethod:'dropoff'});
const json=value=>new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}});

test('every box is independently validated and cannot contradict the first-box fields',()=>{
  assert.equal(validatePackage(input,'2026-10-21').valid,true);
  assert.equal(validatePackage({...input,packages:[box,{...second,height:''}]},'2026-10-21').valid,false);
  assert.match(validatePackage({...input,packages:[box,{...second,height:''}]},'2026-10-21').errors['packages.1.height'],/Box 2/);
  assert.equal(validatePackage({...input,packages:[{...box,weightLb:'99'},second]},'2026-10-21').valid,false);
  for(const packages of [null,{},[],Array(21).fill(box),[box,null],[box,{...second,declaredValue:'1e3'}]])assert.equal(validatePackage({...input,packages},'2026-10-21').valid,false);
});

test('normalization preserves unequal boxes, rounds each packed weight upward and retains legacy one-box shape',()=>{
  const normalized=normalizeShipment({...input,origin:'00000'},settings,'2026-10-21'),pieces=getShipmentPackages(normalized);
  assert.equal(normalized.origin.postalCode,'95354');assert.deepEqual(pieces.map(p=>p.sequenceNumber),[1,2]);
  assert.equal(pieces[0].weight.pounds,2);assert.equal(pieces[1].weight.pounds,7.2084);assert.equal(pieces[1].dimensions.length,20.25);
  assert.equal(totalPackageWeight(normalized),9.2084);assert.equal(totalPackageValue(normalized),60000);
  const single=normalizeShipment({...input,packages:undefined},settings,'2026-10-21');assert.equal(single.packages,undefined);assert.equal(getShipmentPackages(single).length,1);
  assert.throws(()=>getShipmentPackages({...normalized,packages:[pieces[0],{...pieces[1],sequenceNumber:1}]}),{code:'INVALID_SHIPMENT'});
});

test('the browser helper retains and independently validates every prepared box',()=>{
  const prepared=normalizeHelperShipment(input);assert.equal(prepared.packages.length,2);assert.equal(prepared.packages[1].weightLb,'7');assert.equal(prepared.packages[1].length,'20.25');
  assert.throws(()=>normalizeHelperShipment({...input,packages:{}}),{code:'INVALID_HELPER_PACKAGE'});
  assert.throws(()=>normalizeHelperShipment({...input,packages:[box,{...second,height:''}]}),{code:'INVALID_HELPER_PACKAGE'});
});

test('USPS combines only shared services using each actual box, one token and its own declared value',async()=>{
  const shipment=normalizeShipment(input,settings,'2026-10-21'),requests=[];
  const result=await uspsRates(shipment,{environment:'sandbox',clientId:'QA-ID',clientSecret:'QA-SECRET',pricingType:'COMMERCIAL'},{fetchImpl:async(url,init)=>{
    requests.push({url,body:JSON.parse(init.body)});if(url.includes('/oauth2/'))return json({access_token:'QA-TOKEN'});
    const p=JSON.parse(init.body);if(p.weight>7&&p.mailClass==='PRIORITY_MAIL')return json({rateOptions:[]});
    return json({rateOptions:[{totalPrice:p.weight>7?'9.29':'4.11',rates:[{mailClass:p.mailClass,description:'Machinable single-piece',priceType:'COMMERCIAL',rateIndicator:'SP',destinationEntryFacilityType:'NONE'}],extraServices:p.extraServices.map(extraService=>({extraService,price:0}))}]});
  }});
  assert.equal(requests.filter(r=>r.url.includes('/oauth2/')).length,1);
  const priced=requests.filter(r=>!r.url.includes('/oauth2/'));assert.equal(priced.length,6);
  assert.deepEqual([...new Set(priced.map(r=>r.body.weight))].sort((a,b)=>a-b),[2,7.2084]);assert.deepEqual([...new Set(priced.map(r=>r.body.itemValue))].sort((a,b)=>a-b),[100,500]);
  const ground=result.rates.find(rate=>rate.serviceCode==='USPS_GROUND_ADVANTAGE');assert.equal(ground.baseCents,1340);assert.equal(ground.packageCount,2);assert.equal(result.rates.some(rate=>rate.serviceCode==='PRIORITY_MAIL'),false);
  assert.match(ground.warnings.join(' '),/individually priced/);
  assert.throws(()=>uspsShipping(shipment,{}),{code:'UNSUPPORTED_SHIPMENT'});
});

test('USPS cannot present a partial total when any box fails',async()=>{
  const shipment=normalizeShipment(input,settings,'2026-10-21');
  await assert.rejects(uspsRates(shipment,{environment:'sandbox',clientId:'QA-ID',clientSecret:'QA-SECRET',pricingType:'COMMERCIAL'},{fetchImpl:async(url,init)=>{
    if(url.includes('/oauth2/'))return json({access_token:'QA-TOKEN'});const p=JSON.parse(init.body);if(p.weight>7)return new Response('unavailable',{status:503});return json({rateOptions:[]});
  }}),error=>/Box 2/.test(error.message));
});

async function start(t){
  const fixture=await createShippingBrowserFixture({log:()=>{}});fixture.server.listen(0,'127.0.0.1');await once(fixture.server,'listening');t.after(()=>new Promise(resolve=>{fixture.server.closeAllConnections();fixture.server.close(resolve);}));
  const base=`http://127.0.0.1:${fixture.server.address().port}`;let cookie='',token='';
  const request=async(path,body)=>{const response=await fetch(base+path,{method:body?'POST':'GET',headers:{cookie,...(body?{Origin:base,'Content-Type':'application/json','X-CSRF-Token':token}:{})},body:body?JSON.stringify(body):undefined});if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];const data=await response.json();token=data.csrfToken||token;return {status:response.status,body:data};};
  await request('/api/session');return {...fixture,request};
}

test('API prices the whole group once, applies one handling fee and returns all-box copy context',async t=>{
  const f=await start(t);await f.store.update(d=>{d.settings.flatFee='1.23';});
  const rated=await f.request('/api/rates',input);assert.equal(rated.status,200);const quote=rated.body.quotes.find(q=>q.carrier==='ups');assert.equal(quote.packageCount,2);assert.equal(quote.baseCents,1777);assert.equal(quote.totalCents,2255);
  const copied=await f.request('/api/quote',{id:quote.id});assert.equal(copied.status,200);assert.match(copied.body.shippingNote,/2 boxes/);assert.match(copied.body.shippingNote,/Box 2: 7.2084 lb/);
  assert.equal(rated.body.quotes.find(q=>q.carrier==='usps').purchaseSupported,false);
});

test('API excludes a rate without proof that it covers the full requested group',async t=>{
  const f=await start(t);f.adapters.ups=async()=>({rates:[{carrier:'ups',serviceCode:'03',serviceName:'Single box only fixture',baseCents:1000,currency:'USD'}]});
  const rated=await f.request('/api/rates',input);assert.equal(rated.status,200);assert.equal(rated.body.quotes.some(q=>q.carrier==='ups'),false);assert.equal(rated.body.carriers.find(c=>c.id==='ups').status,'no_services');assert.equal(f.counters.purchases,0);
});
