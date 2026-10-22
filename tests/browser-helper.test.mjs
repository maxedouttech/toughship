import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createBrowserHelper,normalizeHelperShipment,validateHelperPageUrl} from '../lib/browser-helper.mjs';
import {carrierForUrl,parseRateBlocks} from '../browser-helper/rate-parser.mjs';
import {createTabBindings} from '../browser-helper/tab-bindings.mjs';
const session={id:'counter-session'},other={id:'other-session'};
const shipment={origin:'95354',destination:'10001',country:'US',weightLb:'2',weightOz:'4',length:'12',width:'8',height:'6',shipDate:'2026-10-21',addressType:'residential',packaging:'own',destinationStreet:'123 Example Street',destinationCity:'New York',destinationState:'NY',customsConfirmed:false};
const payload=snapshotId=>({snapshotId,carrier:'fedex',pageUrl:'https://www.fedex.com/en-us/online/rating.html?secret=not-stored#token',candidates:[{serviceName:'FedEx Ground',baseAmountUSD:'12.34',evidenceText:'FedEx Ground Final total USD 12.34'}]});

test('helper package is opaque, bounded, allowlisted, session bound, and stable until expiry',()=>{
  let clock=1000;const helper=createBrowserHelper({now:()=>clock}),first=helper.setPackage(session,{shipment:{...shipment,password:'secret',contact:{email:'private@example.test'},ticketNumber:'private-ticket'}});
  assert.match(first.snapshotId,/^[a-f0-9]{48}$/);assert.equal(JSON.stringify(first).includes('secret'),false);assert.equal(JSON.stringify(first).includes('private'),false);assert.equal(first.expiresAt,601000);
  assert.equal(helper.setPackage(session,{shipment:{...shipment}}).snapshotId,first.snapshotId);assert.throws(()=>helper.getPackage(other),{code:'HELPER_PACKAGE_EXPIRED'});
  first.shipment.destination='changed';assert.equal(helper.getPackage(session).shipment.destination,'10001');clock=601000;assert.throws(()=>helper.getPackage(session),{code:'HELPER_PACKAGE_EXPIRED'});
});
test('captured rate requires explicit review and never creates a shipping transaction',()=>{
  const helper=createBrowserHelper({now:()=>1000}),prepared=helper.setPackage(session,{shipment}),result=helper.capture(session,payload(prepared.snapshotId));assert.equal(result.capture.status,'pending_review');assert.equal(result.capture.pageUrl,'https://www.fedex.com/en-us/online/rating.html');
  assert.throws(()=>helper.accept(session,{snapshotId:prepared.snapshotId,captureId:result.capture.id,candidateIndex:0}),{code:'HELPER_REVIEW_REQUIRED'});
  assert.throws(()=>helper.accept(session,{snapshotId:prepared.snapshotId,captureId:result.capture.id,candidateIndex:0,confirmed:true}),{code:'HELPER_PRICE_BASIS_REQUIRED'});
  const accepted=helper.accept(session,{snapshotId:prepared.snapshotId,captureId:result.capture.id,candidateIndex:0,confirmed:true,pricingBasis:'retail'});assert.equal(accepted.candidate.baseCents,1234);assert.equal(accepted.pricingBasis,'retail');assert.equal(accepted.source,'browser_helper');assert.equal(accepted.requiresReview,true);assert.equal(accepted.label,undefined);
  assert.throws(()=>helper.accept(session,{snapshotId:prepared.snapshotId,captureId:result.capture.id,candidateIndex:0,confirmed:true,pricingBasis:'account'}),{code:'HELPER_ALREADY_REVIEWED'});
  assert.deepEqual(helper.accept(session,{snapshotId:prepared.snapshotId,captureId:result.capture.id,candidateIndex:0,confirmed:true,pricingBasis:'retail'}),accepted,'A lost response can be recovered without changing the reviewed result');
  const recovered=helper.list(session).captures[0];assert.equal(recovered.acceptedCandidateIndex,0);assert.equal(recovered.acceptedPricingBasis,'retail');
});
test('carrier tab binding rejects A rates under package B, other tabs/carriers, worker restart and expiry',()=>{
  let clock=1000;const pairings=createTabBindings({now:()=>clock}),a={snapshotId:'package-A',expiresAt:601000},b={snapshotId:'package-B',expiresAt:601000};
  pairings.bind(12,'usps',a);assert.equal(pairings.require(12,'usps',a).snapshotId,a.snapshotId);assert.throws(()=>pairings.require(13,'usps',a),{code:'HELPER_TAB_NOT_PAIRED'});
  assert.throws(()=>pairings.require(12,'usps',b),{code:'HELPER_TAB_PACKAGE_CHANGED'});assert.throws(()=>pairings.require(12,'usps',a),{code:'HELPER_TAB_NOT_PAIRED'});
  pairings.bind(12,'usps',b);assert.throws(()=>pairings.require(12,'ups',b),{code:'HELPER_TAB_PACKAGE_CHANGED'});
  pairings.bind(12,'usps',b);const restarted=createTabBindings({now:()=>clock});assert.throws(()=>restarted.require(12,'usps',b),{code:'HELPER_TAB_NOT_PAIRED'});clock=601000;assert.equal(pairings.size,0);
});
test('carrier tab pairing memory is capped at 100 and expired bindings are swept',()=>{
  let clock=1000;const pairings=createTabBindings({now:()=>clock});for(let i=0;i<101;i++)pairings.bind(i,'fedex',{snapshotId:'same',expiresAt:2000});assert.equal(pairings.size,100);assert.throws(()=>pairings.require(0,'fedex',{snapshotId:'same',expiresAt:2000}),{code:'HELPER_TAB_NOT_PAIRED'});clock=2000;assert.equal(pairings.size,0);
});
test('idempotent review never switches to another service or pricing basis',()=>{
  const helper=createBrowserHelper(),prepared=helper.setPackage(session,{shipment}),capture=helper.capture(session,{...payload(prepared.snapshotId),candidates:[...payload(prepared.snapshotId).candidates,{serviceName:'FedEx 2Day',baseAmountUSD:'25.00',evidenceText:'FedEx 2Day USD 25.00 total'}]}).capture;
  const request={snapshotId:prepared.snapshotId,captureId:capture.id,candidateIndex:1,confirmed:true,pricingBasis:'account'},first=helper.accept(session,request);assert.deepEqual(helper.accept(session,request),first);assert.throws(()=>helper.accept(session,{...request,candidateIndex:0}),{code:'HELPER_ALREADY_REVIEWED'});assert.throws(()=>helper.accept(session,{...request,pricingBasis:'retail'}),{code:'HELPER_ALREADY_REVIEWED'});
});
test('changed or expired packages invalidate captures and cross-session acceptance',()=>{
  let clock=1000;const helper=createBrowserHelper({now:()=>clock}),first=helper.setPackage(session,{shipment}),capture=helper.capture(session,payload(first.snapshotId)).capture;
  const next=helper.setPackage(session,{shipment:{...shipment,width:'9'}});assert.notEqual(next.snapshotId,first.snapshotId);assert.deepEqual(helper.list(session).captures,[]);assert.throws(()=>helper.capture(session,payload(first.snapshotId)),{code:'HELPER_PACKAGE_CHANGED'});assert.throws(()=>helper.accept(other,{snapshotId:first.snapshotId,captureId:capture.id,candidateIndex:0,confirmed:true}),{code:'HELPER_PACKAGE_EXPIRED'});
  clock+=600000;assert.throws(()=>helper.capture(session,payload(next.snapshotId)),{code:'HELPER_PACKAGE_EXPIRED'});
});
test('backend rejects unsupported URLs, malformed evidence, amounts, and oversized captures',()=>{
  for(const url of ['http://www.fedex.com/rating','https://www.fedex.com.evil.test/rating','https://user:pw@www.fedex.com/rating','https://www.fedex.com:444/rating','https://www.fedex.com/checkout'])assert.throws(()=>validateHelperPageUrl('fedex',url),{code:'INVALID_CARRIER_PAGE'});
  const helper=createBrowserHelper(),prepared=helper.setPackage(session,{shipment});for(const amount of ['12.345','-12.00','1e3','0.00','1000001.00'])assert.throws(()=>helper.capture(session,{...payload(prepared.snapshotId),candidates:[{serviceName:'FedEx Ground',baseAmountUSD:amount,evidenceText:'USD total'}]}),{code:'INVALID_HELPER_RATE'});
  assert.throws(()=>helper.capture(session,{...payload(prepared.snapshotId),candidates:Array(21).fill(payload(prepared.snapshotId).candidates[0])}),{code:'INVALID_HELPER_RATE'});assert.throws(()=>normalizeHelperShipment({...shipment,length:'<script>'}),{code:'INVALID_HELPER_DATA'});
});
test('visible rate parser supports four carrier fixtures and rejects unclear or foreign currencies',()=>{
  for(const[carrier,block,name]of [['fedex','FedEx Ground Total USD $12.34','FedEx Ground'],['ups','UPS Ground US$ 18.42','UPS Ground'],['dhl','DHL EXPRESS WORLDWIDE 42.00 USD','DHL EXPRESS WORLDWIDE'],['usps','USPS Ground Advantage $8.50 USD','USPS Ground Advantage']]){const rates=parseRateBlocks([block,block],carrier);assert.equal(rates.length,1);assert.equal(rates[0].serviceName,name);}
  for(const block of ['FedEx Ground $12.34','FedEx Ground CAD $12.34','FedEx Ground USD 12.34 / FedEx 2Day USD 25.00','FedEx Ground Base USD 12.34 Surcharge $3.00','FedEx Ground USD 0.00','USD 12.34'])assert.deepEqual(parseRateBlocks([block],'fedex'),[]);
  // Observed on the official UPS public calculator, October 21, 2026: the visible
  // tiles contained dates/prices but neither a named service nor explicit USD.
  assert.deepEqual(parseRateBlocks(['Friday, 10/23\nBEAT THE WEEKEND\n$93.03\nBy End of Day\nStart Shipping','Tuesday, 10/27\n$26.88\nBy End of Day\nStart Shipping'],'ups'),[]);
});
test('extension permissions are temporary and local; no network bypass, cookies or carrier form submission',async()=>{
  const manifest=JSON.parse(await readFile(new URL('../browser-helper/manifest.json',import.meta.url),'utf8'));assert.deepEqual(manifest.permissions,['activeTab','scripting']);assert.deepEqual(manifest.host_permissions,['http://127.0.0.1:4173/*']);assert.equal(manifest.externally_connectable,undefined);
  const tools=await readFile(new URL('../browser-helper/page-tools.mjs',import.meta.url),'utf8');assert.doesNotMatch(tools,/\.click\(|\.submit\(|requestSubmit\(|\bfetch\(|\.cookie\b|chrome\.cookies/);assert.equal(carrierForUrl('https://www.ups.com/us/en/shipping/quote'),'ups');assert.equal(carrierForUrl('https://ups.com.evil.test'),null);assert.equal(carrierForUrl('http://www.fedex.com'),null);
});


test('helper retains only a strict customer-return flag and never sender identity or address',()=>{
  const sender={name:'PRIVATE CUSTOMER',phone:'2095550199',address:{streetLines:['987 PRIVATE RETURN','Unit 8'],city:'Private City',state:'CA',postalCode:'90210',countryCode:'US'}};
  const normalized=normalizeHelperShipment({...shipment,sender,customReturnAddress:false});
  assert.equal(normalized.customReturnAddress,true);assert.equal(normalized.origin,shipment.origin);
  for(const value of ['PRIVATE CUSTOMER','2095550199','987 PRIVATE RETURN','Unit 8','Private City','90210'])assert.equal(JSON.stringify(normalized).includes(value),false,value);
  assert.equal(Object.hasOwn(normalized,'sender'),false);
  assert.equal(normalizeHelperShipment({...shipment,customReturnAddress:true}).customReturnAddress,true);
  for(const value of ['true','false',1,0,{},null])assert.equal(normalizeHelperShipment({...shipment,customReturnAddress:value}).customReturnAddress,false);
  assert.equal(normalizeHelperShipment({...shipment,sender:{address:{countryCode:'US'}}}).customReturnAddress,false,'Default country alone is not an entered sender');
  for(const senderPart of [{name:'Name'},{phone:'2095550100'},{address:{streetLines:['Street']}},{address:{city:'City'}},{address:{state:'CA'}},{address:{postalCode:'90210'}}])assert.equal(normalizeHelperShipment({...shipment,sender:senderPart}).customReturnAddress,true);
});

test('customer-return flag survives normalization and snapshot fingerprint for one or multiple boxes',()=>{
  const helper=createBrowserHelper(),first=helper.setPackage(session,{shipment}),withSender=helper.setPackage(session,{shipment:{...shipment,sender:{name:'PRIVATE CUSTOMER'}}});
  assert.equal(first.shipment.customReturnAddress,false);assert.equal(withSender.shipment.customReturnAddress,true);
  assert.notEqual(first.snapshotId,withSender.snapshotId);assert.notEqual(first.fingerprint,withSender.fingerprint);
  assert.equal(helper.getPackage(session).shipment.customReturnAddress,true);
  assert.equal(helper.setPackage(session,{shipment:withSender.shipment}).snapshotId,withSender.snapshotId,'Normalized requests retain the flag');
  const multi=helper.setPackage(session,{shipment:{...shipment,customReturnAddress:true,packages:[shipment,{...shipment,weightLb:'7',height:'10'}]}});
  assert.equal(multi.packageCount,2);assert.equal(multi.shipment.customReturnAddress,true);
  assert.equal(helper.setPackage(session,{shipment:multi.shipment}).snapshotId,multi.snapshotId);
});
