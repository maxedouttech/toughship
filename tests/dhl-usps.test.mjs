import test from 'node:test';
import assert from 'node:assert/strict';
import {getRates as dhlRates} from '../lib/carriers/dhl.mjs';
import {getRates as uspsRates} from '../lib/carriers/usps.mjs';
import {CarrierError} from '../lib/carriers/common.mjs';

const shipment=()=>({shipDate:'2026-10-22',origin:{streetLines:['123 Main St'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',timeZone:'America/Los_Angeles'},destination:{streetLines:['456 First Ave'],city:'New York',state:'NY',postalCode:'10001',countryCode:'US',residential:true},weight:{pounds:2.75},dimensions:{length:12,width:9,height:4,unit:'IN'},packaging:'CUSTOM',declaredValueCents:null,signature:'none',contents:{description:'Shirt',valueCents:4500,kind:'goods',countryOfManufacture:'US'},dutiesPayer:'recipient',pickupMethod:'dropoff'});
const dhlCredentials={environment:'sandbox',username:'test-user',password:'test-secret',accountNumber:'123456789'};
const uspsCredentials={environment:'sandbox',clientId:'test-id',clientSecret:'test-secret',pricingType:'COMMERCIAL'};
const now=()=>Date.parse('2026-10-21T20:00:00Z');
const response=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
const dhlProduct=(overrides={})=>({productCode:'P',productName:'DHL EXPRESS WORLDWIDE',totalPrice:[{currencyType:'BILLC',priceCurrency:'USD',price:48.73},{currencyType:'PULCL',priceCurrency:'USD',price:99.99}],totalPriceBreakdown:[{currencyType:'BILLC',priceCurrency:'USD',priceBreakdown:[{typeCode:'SPRQT',price:30}]}],deliveryCapabilities:{estimatedDeliveryDateAndTime:'2026-10-26T18:00:00'},...overrides});
const uspsOption=(mailClass,extras=[],overrides={})=>({totalBasePrice:14,totalPrice:19.37,rates:[{mailClass,description:'Machinable Single-piece',priceType:'COMMERCIAL',price:11,fees:[{price:3,name:'Nonstandard charge'}],rateIndicator:mailClass==='PRIORITY_MAIL_EXPRESS'?'PA':'SP',destinationEntryFacilityType:'NONE'}],extraServices:extras.map(code=>({extraService:String(code),price:code===920||code===986 ? 0 : 2.5,warnings:[]})),...overrides});

test('DHL sends one rate-only payload and selects total BILLC USD rather than freight/public price',async()=>{
  const calls=[];
  const {rates}=await dhlRates(shipment(),dhlCredentials,{now,fetchImpl:async(url,init)=>{calls.push({url,init});return response({products:[dhlProduct()]});}});
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,'https://express.api.dhl.com/mydhlapi/test/rates');
  assert.equal(calls[0].init.method,'POST');
  const payload=JSON.parse(calls[0].init.body);
  assert.equal(payload.customerDetails.receiverDetails.addressLine1,'456 First Ave');
  assert.deepEqual(payload.accounts,[{typeCode:'shipper',number:'123456789'}]);
  assert.equal(payload.unitOfMeasurement,'imperial');
  assert.equal(payload.packages[0].weight,2.75);
  assert.equal(payload.plannedShippingDateAndTime,'2026-10-22T12:00:00GMT-07:00');
  assert.equal(payload.isCustomsDeclarable,false);
  assert.equal(rates[0].baseCents,4873);
  assert.equal(rates[0].pricingBasis,'account');
  assert.equal(rates[0].deliveryDate,'2026-10-26');
});

test('DHL uses the shipping date DST offset and future time on same-day requests',async()=>{
  const item=shipment();item.shipDate='2026-11-05';
  let body;
  await dhlRates(item,dhlCredentials,{now,fetchImpl:async(url,init)=>{body=JSON.parse(init.body);return response({products:[]});}});
  assert.equal(body.plannedShippingDateAndTime,'2026-11-05T12:00:00GMT-08:00');
  item.shipDate='2026-10-21';
  await dhlRates(item,dhlCredentials,{now,fetchImpl:async(url,init)=>{body=JSON.parse(init.body);return response({products:[]});}});
  assert.equal(body.plannedShippingDateAndTime,'2026-10-21T13:30:00GMT-07:00');
});

test('DHL international customs value is separate from requested protection; total must confirm insurance',async()=>{
  const item=shipment();item.destination.countryCode='CA';item.destination.postalCode='M5V 2T6';item.declaredValueCents=50_001;
  let payload;
  const options={now,fetchImpl:async(url,init)=>{payload=JSON.parse(init.body);return response({products:[dhlProduct({detailedPriceBreakdown:[{currencyType:'BILLC',priceCurrency:'USD',breakdown:[{serviceCode:'II',price:7.5}]}]})]});}};
  const {rates}=await dhlRates(item,dhlCredentials,options);
  assert.deepEqual(payload.valueAddedServices,[{serviceCode:'II',value:500.01,currency:'USD'}]);
  assert.deepEqual(payload.monetaryAmount,[{typeCode:'declaredValue',value:45,currency:'USD'},{typeCode:'insuredValue',value:500.01,currency:'USD'}]);
  assert.equal(payload.isCustomsDeclarable,true);
  assert.ok(rates[0].warnings.some(text=>text.includes('duties')));
  await assert.rejects(dhlRates(item,dhlCredentials,{now,fetchImpl:async()=>response({products:[dhlProduct()]})}),error=>error instanceof CarrierError && error.code==='INVALID_RESPONSE');
});

test('DHL refuses unsupported options before sending and never converts foreign billing prices',async()=>{
  let called=false;
  const options={now,fetchImpl:async()=>{called=true;return response({products:[dhlProduct({totalPrice:[{currencyType:'BILLC',priceCurrency:'EUR',price:20},{currencyType:'PULCL',priceCurrency:'USD',price:30}]})]});}};
  await assert.rejects(dhlRates({...shipment(),signature:'adult'},dhlCredentials,options),error=>error instanceof CarrierError && error.code==='UNSUPPORTED_OPTIONS');
  assert.equal(called,false);
  await assert.rejects(dhlRates(shipment(),dhlCredentials,options),error=>error instanceof CarrierError && error.code==='INVALID_RESPONSE');
  await assert.rejects(dhlRates(shipment(),dhlCredentials,{now,fetchImpl:async()=>response({products:[dhlProduct({totalPrice:{}})]})}),CarrierError);
});

test('USPS requests current REST token and three domestic classes concurrently; preserves final totals',async()=>{
  const calls=[];
  const {rates}=await uspsRates(shipment(),uspsCredentials,{fetchImpl:async(url,init)=>{
    const body=JSON.parse(init.body);calls.push({url,body});
    if(url.includes('/oauth2/'))return response({access_token:'abc',token_type:'Bearer'});
    assert.ok(!('accountNumber' in body));
    assert.deepEqual(body.extraServices,body.mailClass==='PRIORITY_MAIL_EXPRESS'?[986]:[920]);
    return response({rateOptions:[uspsOption(body.mailClass,body.extraServices)]});
  }});
  assert.equal(calls.length,4);
  assert.equal(calls[0].url,'https://apis-tem.usps.com/oauth2/v3/token');
  assert.deepEqual(calls[0].body,{client_id:'test-id',client_secret:'test-secret',grant_type:'client_credentials'});
  assert.ok(calls.slice(1).every(call=>call.url==='https://apis-tem.usps.com/prices/v3/total-rates/search'));
  assert.equal(rates.length,3);
  assert.equal(rates[0].baseCents,1937);
  assert.equal(rates[0].pricingBasis,'commercial');
  assert.equal(rates[0].deliveryDate,null);
  assert.equal(rates[0].deliveryText,null);
});

test('USPS includes domestic insurance/signature codes and rejects rates missing requested coverage',async()=>{
  const item={...shipment(),signature:'signature',declaredValueCents:75_000};
  let count=0;
  const {rates}=await uspsRates(item,uspsCredentials,{fetchImpl:async(url,init)=>{
    if(url.includes('/oauth2/'))return response({access_token:'abc'});
    const body=JSON.parse(init.body);count++;
    assert.equal(body.itemValue,750);
    assert.deepEqual(body.extraServices,body.mailClass==='PRIORITY_MAIL_EXPRESS'?[986,981,925]:[920,921,931]);
    return response({rateOptions:[uspsOption(body.mailClass,body.mailClass==='PRIORITY_MAIL' ? [920] : body.extraServices)]});
  }});
  assert.equal(count,3);
  assert.equal(rates.length,2);
  assert.ok(!rates.some(rate=>rate.serviceCode==='PRIORITY_MAIL'));
});

test('USPS rejects carrier packaging, presort, foreign currency and silently downgraded contract pricing',async()=>{
  const credentials={...uspsCredentials,pricingType:'CONTRACT',accountNumber:'1234567890'};
  const {rates}=await uspsRates(shipment(),credentials,{fetchImpl:async(url,init)=>{
    if(url.includes('/oauth2/'))return response({access_token:'abc'});
    const body=JSON.parse(init.body);
    assert.equal(body.accountType,'EPS');assert.equal(body.accountNumber,'1234567890');
    const good=uspsOption(body.mailClass,body.extraServices);good.rates[0].priceType='CONTRACT';
    const flat=structuredClone(good);flat.totalPrice=1;flat.rates[0].rateIndicator='FS';flat.rates[0].description='Small Flat Rate Box';
    const presort=structuredClone(good);presort.totalPrice=2;presort.rates[0].destinationEntryFacilityType='DESTINATION_DELIVERY_UNIT';
    const foreign=structuredClone(good);foreign.totalPrice=3;foreign.currency='EUR';
    const fallback=uspsOption(body.mailClass,body.extraServices);fallback.totalPrice=4;
    return response({rateOptions:[flat,presort,foreign,fallback,good]});
  }});
  assert.equal(rates.length,3);
  assert.ok(rates.every(rate=>rate.baseCents===1937 && rate.pricingBasis==='account'));
  await assert.rejects(uspsRates(shipment(),{...credentials,accountNumber:''}),error=>error instanceof CarrierError && error.code==='SETUP_REQUIRED');
});

test('USPS international uses separate API, insurance codes, published basis, and no delivery inventions',async()=>{
  const item=shipment();item.destination.countryCode='CA';item.destination.postalCode='M5V 2T6';item.declaredValueCents=25_000;
  const {rates}=await uspsRates(item,{...uspsCredentials,pricingType:'RETAIL'},{fetchImpl:async(url,init)=>{
    if(url.includes('/oauth2/'))return response({access_token:'abc'});
    assert.equal(url,'https://apis-tem.usps.com/international-prices/v3/total-rates/search');
    const body=JSON.parse(init.body);
    assert.equal(body.destinationCountryCode,'CA');assert.equal(body.foreignPostalCode,'M5V 2T6');
    assert.equal(body.requestDutiesTaxesFees,false);assert.deepEqual(body.extraServices,[930]);
    const option=uspsOption(body.mailClass,[930]);option.rates[0].priceType='RETAIL';
    return response({rateOptions:[option]});
  }});
  assert.equal(rates.length,3);
  assert.equal(rates[0].pricingBasis,'retail');
  assert.ok(rates[0].warnings.some(text=>text.includes('duties')));
  await assert.rejects(uspsRates({...item,signature:'adult'},uspsCredentials),error=>error instanceof CarrierError && error.code==='UNSUPPORTED_OPTIONS');
});

test('USPS does not display all add-ons returned for an empty international extras selection',async()=>{
  const item=shipment();item.destination.countryCode='CA';
  const {rates}=await uspsRates(item,uspsCredentials,{fetchImpl:async(url,init)=>{
    if(url.includes('/oauth2/'))return response({access_token:'abc'});
    const body=JSON.parse(init.body);
    return response({rateOptions:[uspsOption(body.mailClass,[930])]});
  }});
  assert.equal(rates.length,0);
});

test('USPS ordinary international package uses base-rates-list to avoid every eligible add-on',async()=>{
  const item=shipment();item.destination.countryCode='CA';
  const {rates}=await uspsRates(item,uspsCredentials,{fetchImpl:async(url,init)=>{
    if(url.includes('/oauth2/'))return response({access_token:'abc'});
    assert.equal(url,'https://apis-tem.usps.com/international-prices/v3/base-rates-list/search');
    const body=JSON.parse(init.body);
    assert.ok(!('extraServices' in body));assert.ok(!('requestDutiesTaxesFees' in body));
    const option=uspsOption(body.mailClass);delete option.totalPrice;delete option.extraServices;
    return response({rateOptions:[option]});
  }});
  assert.equal(rates.length,3);assert.equal(rates[0].baseCents,1400);
});

test('carrier failure bodies and credentials never appear in adapter errors',async()=>{
  for(const [adapter,credentials] of [[dhlRates,dhlCredentials],[uspsRates,uspsCredentials]]){
    await assert.rejects(adapter(shipment(),credentials,{now,fetchImpl:async()=>response({error:'test-secret PII unexpected'},401)}),error=>error instanceof CarrierError && error.code==='AUTH_FAILED' && !/test-secret|PII/.test(error.message));
  }
});
