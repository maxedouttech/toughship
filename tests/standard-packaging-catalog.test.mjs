import test from 'node:test';
import assert from 'node:assert/strict';
import {STANDARD_PACKAGING_CATALOG as catalog,PACKAGING_CATALOG_SOURCES,standardPackagingById,catalogOutsideDimensions,catalogPrefillDimensions,catalogSizeLabel} from '../dist/standard-packaging-catalog.mjs';
import {CARRIER_PACKAGING,normalizePackagingChoice} from '../dist/packaging-core.mjs';

test('the preloaded catalog has unique stable IDs and official dated provenance without costs or weights',()=>{
  assert.equal(catalog.length,100);assert.equal(new Set(catalog.map(row=>row.id)).size,100);assert.ok(Object.isFrozen(catalog));
  for(const row of catalog){assert.ok(Object.isFrozen(row));assert.ok(Object.isFrozen(row.publishedDimensions));assert.ok(['outside','inside','unspecified'].includes(row.dimensionBasis));assert.ok(row.publishedDimensions.length===0||row.publishedDimensions.length===2||row.publishedDimensions.length===3);assert.ok(row.publishedDimensions.every(value=>typeof value==='number'&&Number.isFinite(value)&&value>0));assert.equal(row.asOf,'2026-10-28');assert.ok(PACKAGING_CATALOG_SOURCES[row.source]);const url=new URL(row.sourceUrl);assert.equal(url.protocol,'https:');assert.ok(['www.theupsstore.com','www.fedex.com','www.ups.com','pe.usps.com','store.usps.com'].includes(url.hostname));for(const key of Object.keys(row))assert.doesNotMatch(key,/price|cost|weight|inventory|stock/i);}
});
test('all published standard retail sizes are present without proprietary carrier codes',()=>{
  assert.equal(catalog.filter(row=>row.group==='Store boxes · The UPS Store').length,21);assert.equal(catalog.filter(row=>row.group==='Store boxes · FedEx Office').length,17);assert.equal(catalog.filter(row=>row.group==='Specialty store boxes · FedEx Office').length,8);
  for(const row of catalog.filter(row=>!row.carrier)){assert.equal(row.predefinedPackage,undefined);assert.deepEqual(catalogOutsideDimensions(row.id),{});}
});
test('only explicitly outside source dimensions autofill and returned objects cannot alter canonical data',()=>{
  assert.deepEqual(catalogOutsideDimensions('usps-flat-small'),{length:8.6875,width:5.4375,height:1.75});assert.deepEqual(catalogOutsideDimensions('usps-priority-cube'),{length:7.25,width:7.25,height:6.5});assert.deepEqual(catalogOutsideDimensions('fedex-small-flat'),{});assert.deepEqual(catalogOutsideDimensions('ups-small-express'),{});assert.deepEqual(catalogOutsideDimensions('readypost-medium-carton'),{});assert.deepEqual(catalogOutsideDimensions('usps-flat-envelope'),{});assert.deepEqual(catalogOutsideDimensions('unknown'),{});assert.deepEqual(catalogOutsideDimensions('__proto__'),{});
  const size=catalogOutsideDimensions('usps-priority-cube');size.length=999;assert.equal(catalogOutsideDimensions('usps-priority-cube').length,7.25);
});
test('each branded catalog row uses an approved exact carrier class and still requires physical confirmation',()=>{
  for(const row of catalog.filter(row=>row.carrier)){assert.ok(CARRIER_PACKAGING.some(item=>item.carrier===row.carrier&&item.code===row.predefinedPackage),row.id);const choice={version:1,kind:'carrier',carrier:row.carrier,predefinedPackage:row.predefinedPackage,carrierPackagingConfirmed:true};assert.equal(normalizePackagingChoice(choice).predefinedPackage,row.predefinedPackage);assert.throws(()=>normalizePackagingChoice({...choice,carrierPackagingConfirmed:false}),{code:'PACKAGING_REQUIRED'});}
});
test('USPS non-flat boxes and envelopes map to measured families rather than a flat-rate or own-box classification',()=>{
  for(const row of catalog.filter(row=>row.carrier==='usps'&&row.group.endsWith('· measured'))){assert.equal(row.predefinedPackage,row.group.includes('Express')?'ExpressMailBox':'PriorityMailBox');assert.equal(CARRIER_PACKAGING.find(item=>item.code===row.predefinedPackage).measured,true);}
  assert.equal(standardPackagingById('usps-flat-medium-side').predefinedPackage,'MediumFlatRateBox');assert.equal(standardPackagingById('usps-priority-side-large').predefinedPackage,'PriorityMailBox');assert.equal(standardPackagingById('usps-express-tube').predefinedPackage,'ExpressMailBox');assert.notEqual(standardPackagingById('usps-priority-tube').predefinedPackage,standardPackagingById('usps-express-tube').predefinedPackage);
});
test('source references never present unknown envelope thickness or carton capacity as outside size',()=>{
  for(const row of catalog.filter(row=>row.publishedDimensions.length<3))assert.equal(Object.hasOwn(catalogOutsideDimensions(row.id),'height'),false);assert.equal(catalogSizeLabel(standardPackagingById('ups-letter')),'Measure the actual package');assert.equal(standardPackagingById('usps-priority-shoe').publishedDimensions[0],14.875);assert.equal(standardPackagingById('usps-express-medium').publishedDimensions[2],5.75);
});


test('published standard boxes prefill available editable dimensions without changing outside-size provenance',()=>{
  assert.deepEqual(catalogPrefillDimensions('ups-store-6-6-6'),{length:6,width:6,height:6});
  assert.deepEqual(catalogPrefillDimensions('fedex-small-flat'),{length:12.375,width:10.875,height:1.5});
  assert.deepEqual(catalogPrefillDimensions('ups-small-express'),{length:13,width:11,height:2});
  assert.deepEqual(catalogPrefillDimensions('usps-flat-small'),{length:8.6875,width:5.4375,height:1.75});
  assert.deepEqual(catalogOutsideDimensions('fedex-small-flat'),{});
  const size=catalogPrefillDimensions('ups-store-6-6-6');size.length=999;
  assert.equal(catalogPrefillDimensions('ups-store-6-6-6').length,6);
});

test('envelope prefills leave packed thickness unknown and absent package sizes stay empty',()=>{
  assert.deepEqual(catalogPrefillDimensions('fedex-envelope'),{length:12.5,width:9.5});
  assert.deepEqual(catalogPrefillDimensions('usps-flat-envelope'),{length:12.5,width:9.5});
  assert.deepEqual(catalogPrefillDimensions('readypost-small-bubble'),{length:12,width:8.5});
  for(const entry of catalog.filter(row=>row.publishedDimensions.length<3))assert.equal(Object.hasOwn(catalogPrefillDimensions(entry.id),'height'),false);
  assert.deepEqual(catalogPrefillDimensions('ups-letter'),{});
  assert.deepEqual(catalogPrefillDimensions('unknown'),{});
  assert.deepEqual(catalogPrefillDimensions('__proto__'),{});
});
