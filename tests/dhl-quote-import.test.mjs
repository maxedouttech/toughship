import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeDhlQuoteImport} from '../lib/dhl-quote-import.mjs';
import {calculateQuote} from '../dist/quote-core.mjs';

const box={weightLb:2.2,weightOz:0,length:10.08,width:5.55,height:5.47};
const candidate=(amount='132.76',serviceName='DHL EXPRESS DOMESTIC')=>({serviceName,baseAmountUSD:amount,evidenceText:`${serviceName} · Whole shipment total ${amount} USD for 1 box.`});
const payload=()=>({carrier:'dhl',pageUrl:'https://mydhl.express.dhl/us/en/shipment.html?token=PRIVATE#delivery-options',packages:[{...box}],quote:{origin:{countryName:'United States',postalCode:'95354',city:'Modesto'},destination:{countryName:'United States',postalCode:'10001',city:'New York'},shipDate:'2026-10-21',goodsValueUSD:'50.00',shipmentProtection:false,scope:'shipment',packageCount:1,pricingBasis:'website',candidates:[candidate()]}});
const changed=change=>{const value=payload();change(value);return value;};

test('visible DHL shipment quote keeps raw integer carrier cents, full proof and sanitized source without applying markup',()=>{
  const value=payload(),result=normalizeDhlQuoteImport(value);assert.equal(result.pageUrl,'https://mydhl.express.dhl/us/en/shipment.html');assert.equal(JSON.stringify(result).includes('PRIVATE'),false);assert.equal(result.quote.candidates[0].baseCents,13276);assert.equal(result.quote.candidates[0].baseAmountUSD,'132.76');assert.equal(result.quote.goodsValueUSD,'50.00');assert.equal(result.quote.pricingBasis,'website');assert.equal(result.quote.shipmentProtection,false);assert.deepEqual(result.packages,[box]);assert.equal(result.markupCents,undefined);assert.equal(result.quote.candidates[0].totalCents,undefined);assert.deepEqual(calculateQuote(result.quote.candidates[0].baseCents,'20',0),{baseCents:13276,markupCents:2655,totalCents:15931});
  value.quote.origin.city='Changed';value.packages[0].weightLb=999;assert.equal(result.quote.origin.city,'Modesto');assert.equal(result.packages[0].weightLb,2.2);
});
test('quote proof supports all boxes and explicit supported price bases and protection boolean without guessing',()=>{
  for(const pricingBasis of ['website','account','retail']){const value=payload();value.quote.pricingBasis=pricingBasis;value.quote.shipmentProtection=true;value.packages.push({...box,weightLb:7,length:20});value.quote.packageCount=2;value.quote.candidates[0].evidenceText='DHL EXPRESS DOMESTIC · Whole shipment total USD 132.76 for 2 boxes.';const normalized=normalizeDhlQuoteImport(value);assert.equal(normalized.packageCount,2);assert.equal(normalized.quote.packageCount,2);assert.equal(normalized.quote.shipmentProtection,true);assert.equal(normalized.quote.pricingBasis,pricingBasis);assert.equal(normalized.quote.candidates.length,1);}
  const value=payload();value.packages=Array.from({length:20},()=>({...box}));value.quote.packageCount=20;assert.equal(normalizeDhlQuoteImport(value).packageCount,20);
});
test('same canonical DHL service is deduplicated only when its carrier total agrees',()=>{
  const value=payload();value.quote.candidates.push(candidate('132.76','  dhl   EXPRESS DOMESTIC  '));assert.equal(normalizeDhlQuoteImport(value).quote.candidates.length,1);
  value.quote.candidates.push(candidate('133.00','DHL EXPRESS DOMESTIC'));assert.throws(()=>normalizeDhlQuoteImport(value),{code:'INVALID_DHL_QUOTE'});
  const distinct=payload();distinct.quote.candidates.push(candidate('199.99','DHL EXPRESS WORLDWIDE'));assert.equal(normalizeDhlQuoteImport(distinct).quote.candidates.length,2);
});
test('strict quote allowlists reject hidden account, recipient, marked-up and per-box data at every boundary',()=>{
  for(const mutate of [v=>{v.password='PRIVATE';},v=>{v.quote.ticketNumber='PRIVATE';},v=>{v.quote.origin.name='PRIVATE';},v=>{v.quote.destination.street='PRIVATE';},v=>{v.quote.candidates[0].baseCents=13276;},v=>{v.quote.candidates[0].markupPercent=20;},v=>{v.quote.candidates[0].totalCents=15931;},v=>{v.quote.candidates[0].scope='box';},v=>{v.packages[0].declaredValue='50.00';},v=>{delete v.quote.destination.city;},v=>{delete v.quote.goodsValueUSD;},v=>{delete v.quote.scope;}])assert.throws(()=>normalizeDhlQuoteImport(changed(mutate)));
});
test('invalid or ambiguous dates, counts, identities, units and proof never become an automatic quote',()=>{
  const mutations=[v=>{v.quote.shipDate='2026-02-30';},v=>{v.quote.shipDate='10/21/2026';},v=>{v.quote.shipDate='0999-01-01';},v=>{v.quote.packageCount=2;},v=>{v.quote.packageCount='1';},v=>{v.quote.scope='box';},v=>{v.quote.pricingBasis='commercial';},v=>{v.quote.shipmentProtection='false';},v=>{v.quote.origin.countryName='';},v=>{v.quote.destination.postalCode='123<script>';},v=>{v.quote.destination.city='New\nYork';},v=>{v.quote.destination.city='＜script＞';},v=>{v.quote.destination.postalCode='A'.repeat(21);},v=>{v.packages[0].weightUnit='kg';},v=>{v.packages=[];},v=>{v.carrier='ups';},v=>{v.pageUrl='https://mydhl.express.dhl.evil.test/quote';}];
  for(const mutate of mutations)assert.throws(()=>normalizeDhlQuoteImport(changed(mutate)));
  assert.equal(normalizeDhlQuoteImport(changed(v=>{v.quote.shipDate='2028-02-29';})).quote.shipDate,'2028-02-29');
});
test('USD totals require exact bounded positive carrier cents and matching unambiguous visible currency evidence',()=>{
  for(const amount of ['0.00','-1.00','+1.00','1e2','1.001','1,000.00','1000000.01','9999999.00',132.76])assert.throws(()=>normalizeDhlQuoteImport(changed(v=>{v.quote.candidates[0]=candidate(amount);})),{code:'INVALID_DHL_QUOTE'});
  for(const evidenceText of ['DHL EXPRESS DOMESTIC $132.76','DHL EXPRESS DOMESTIC 132.76 CAD','DHL EXPRESS DOMESTIC USD 999.00','DHL EXPRESS DOMESTIC USD 132.76 and USD 10.00','DHL EXPRESS DOMESTIC -132.76 USD','DHL EXPRESS DOMESTIC (132.76 USD)','DHL EXPRESS DOMESTIC USD 132.76 CAD 20.00','DHL EXPRESS DOMESTIC €132.76 USD'])assert.throws(()=>normalizeDhlQuoteImport(changed(v=>{v.quote.candidates[0].evidenceText=evidenceText;})),{code:'INVALID_DHL_QUOTE'});
  for(const goodsValueUSD of ['-1.00','1.111','NaN',50,'1000000.01'])assert.throws(()=>normalizeDhlQuoteImport(changed(v=>{v.quote.goodsValueUSD=goodsValueUSD;})),{code:'INVALID_DHL_QUOTE'});
  assert.equal(normalizeDhlQuoteImport(changed(v=>{v.quote.goodsValueUSD='0.00';})).quote.goodsValueUSD,'0.00');
  assert.equal(normalizeDhlQuoteImport(changed(v=>{v.quote.candidates[0]=candidate('1000000.00');})).quote.candidates[0].baseCents,100000000);
});
test('quote totals are bounded, nonempty, plainly named and do not contain executable markup',()=>{
  for(const candidates of [[],Array(21).fill(candidate()),null,{},[candidate('132.76','')],[candidate('132.76','<script>')],[{...candidate(),evidenceText:'X'.repeat(1001)}]])assert.throws(()=>normalizeDhlQuoteImport(changed(v=>{v.quote.candidates=candidates;})),{code:'INVALID_DHL_QUOTE'});
});
