import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {CARRIER_PACKAGING,normalizePackagingChoice} from '../dist/packaging-core.mjs';
import {MEASURED_USPS_PACKAGING,uspsServiceAllowed} from '../dist/mailing-policy.mjs';
import {normalizeShipment} from '../lib/shipment.mjs';
import {getShipmentPackages} from '../lib/packages.mjs';
import {getEasyPostRates,validateEasyPostShipment,createEasyPostShipment} from '../lib/easypost.mjs';
import {createEasyPostFixture,settings,packageDetails,boxes,accountIds,liveKey} from './easypost-fixture.mjs';

const ids={...accountIds,usps:'ca_uspsmeasured0001',dhl:'ca_dhlmeasured00001'};
const credentials=carrier=>({carrier,environment:'production',apiKey:liveKey,accountId:ids[carrier],carrierAccounts:ids,resaleConfirmed:true,optionalCarriers:{usps:true,dhl:true}});
const choice=code=>({kind:'carrier',carrier:'usps',predefinedPackage:code,carrierPackagingConfirmed:true});
const shipment=(code,patch={})=>normalizeShipment({...packageDetails,...patch,packagingDetails:{version:1,packages:[{sequenceNumber:1,...choice(code)}]}},settings,'2099-01-02');
const prepared=(s,rate)=>({...s,serviceCode:rate.serviceCode,carrierOptions:structuredClone(rate.carrierOptions),label:{format:'ZPL',dpi:203,widthInches:4,heightInches:6}});
const network=(options={})=>createEasyPostFixture({accountIds:ids,services:{usps:'Priority'},...options});
const rounded=piece=>({length:Math.ceil(piece.dimensions.length*10)/10,width:Math.ceil(piece.dimensions.width*10)/10,height:Math.ceil(piece.dimensions.height*10)/10,weight:Math.ceil(piece.weight.pounds*160)/10});
const rateServices=['Priority','Express','GroundAdvantage','PriorityMailInternational','ExpressMailInternational','priority'];

test('measured USPS aliases are explicit allowlisted carrier choices and still require actual-package confirmation',()=>{
 assert.deepEqual(MEASURED_USPS_PACKAGING,{PriorityMailBox:'Priority',ExpressMailBox:'Express'});for(const code of Object.keys(MEASURED_USPS_PACKAGING)){const metadata=CARRIER_PACKAGING.find(row=>row.carrier==='usps'&&row.code===code);assert.equal(metadata.measured,true);assert.match(metadata.label,/packaging — measured/);assert.equal(Object.isFrozen(metadata),true);assert.deepEqual(normalizePackagingChoice({version:1,...choice(code)}),{version:1,...choice(code)});for(const value of [undefined,false,'true'])assert.throws(()=>normalizePackagingChoice({version:1,...choice(code),carrierPackagingConfirmed:value}),{code:'PACKAGING_REQUIRED'});assert.throws(()=>normalizePackagingChoice({version:1,...choice(code),carrier:'ups'}),{code:'PACKAGING_REQUIRED'});assert.throws(()=>normalizePackagingChoice({version:1,...choice(code),predefinedPackage:code+'Invented'}),{code:'PACKAGING_REQUIRED'});}
});

test('measured USPS rating sends only actual dimensions and weight and binds the branded choice in frozen request proof',async()=>{
 for(const [code,service]of Object.entries(MEASURED_USPS_PACKAGING)){const s=shipment(code,{length:'10.01',width:'7.51',height:'4.21',weightLb:'1',weightOz:'1.1'}),f=network({services:{usps:service}}),rate=(await getEasyPostRates(s,credentials('usps'),{fetchImpl:f.fetchImpl})).rates[0],body=f.calls[0].body;assert.deepEqual(body.shipment.parcel,rounded(getShipmentPackages(s)[0]));assert.equal(Object.hasOwn(body.shipment.parcel,'predefined_package'),false);assert.equal(JSON.stringify(body).includes(code),false);assert.equal(rate.carrierOptions.requestFingerprint,createHash('sha256').update(JSON.stringify({body,packaging:getShipmentPackages(s)})).digest('hex'));assert.equal(rate.serviceCode,service);assert.equal(rate.baseCents,10000);assert.equal(s.packagingChoice.kind,'carrier');assert.equal(s.packagingChoice.predefinedPackage,code);assert.equal(f.buyCount(),0);}
});

test('USPS measured Priority and Express prices are filtered to their exact domestic service family',async()=>{
 for(const [code,allowed]of Object.entries(MEASURED_USPS_PACKAGING)){const s=shipment(code),f=network({rateMutation(root){const base=root.rates[0];root.rates=rateServices.map((service,index)=>({...base,id:base.id+index,service}));}}),rates=(await getEasyPostRates(s,credentials('usps'),{fetchImpl:f.fetchImpl})).rates;assert.deepEqual(rates.map(rate=>rate.serviceCode),[allowed]);for(const service of rateServices)assert.equal(uspsServiceAllowed(service,s.packagingChoice,getShipmentPackages(s)[0]),service===allowed);assert.equal(f.buyCount(),0);}
});

test('changing measured size, weight or branded family invalidates the quote before any remote read or purchase',async()=>{
 for(const mutate of [s=>s.dimensions.length+=1,s=>s.weight.pounds+=1,s=>s.packagingChoice.predefinedPackage='ExpressMailBox',s=>delete s.packagingChoice]){const f=network(),s=shipment('PriorityMailBox'),rate=(await getEasyPostRates(s,credentials('usps'),{fetchImpl:f.fetchImpl})).rates[0],p=prepared(s,rate),before=f.calls.length;mutate(p);await assert.rejects(createEasyPostShipment(p,credentials('usps'),{fetchImpl:f.fetchImpl}),{code:'STALE_QUOTE'});assert.equal(f.calls.length,before);assert.equal(f.buyCount(),0);}
});

test('a forged wrong-family selection refuses in pure validation and before a purchase read or buy',async()=>{
 for(const [code,wrong]of [['PriorityMailBox','Express'],['ExpressMailBox','Priority']]){const f=network({services:{usps:MEASURED_USPS_PACKAGING[code]}}),s=shipment(code),rate=(await getEasyPostRates(s,credentials('usps'),{fetchImpl:f.fetchImpl})).rates[0],p=prepared(s,rate),before=f.calls.length;p.serviceCode=p.carrierOptions.serviceCode=wrong;assert.throws(()=>validateEasyPostShipment(p,credentials('usps')),{code:'STALE_QUOTE'});await assert.rejects(createEasyPostShipment(p,credentials('usps'),{fetchImpl:f.fetchImpl}),{code:'STALE_QUOTE'});assert.equal(f.calls.length,before);assert.equal(f.buyCount(),0);}
});

test('remote measured-package changes or invented predefined codes never become a quote or a buy',async()=>{
 for(const mutation of [root=>root.parcel.length+=.1,root=>root.parcel.weight+=1,root=>root.parcel.predefined_package='PriorityMailBox']){const rateFixture=network({rateMutation:mutation});await assert.rejects(getEasyPostRates(shipment('PriorityMailBox'),credentials('usps'),{fetchImpl:rateFixture.fetchImpl}),{code:'INVALID_RESPONSE'});assert.equal(rateFixture.buyCount(),0);const readFixture=network({readMutation:mutation}),s=shipment('PriorityMailBox'),rate=(await getEasyPostRates(s,credentials('usps'),{fetchImpl:readFixture.fetchImpl})).rates[0];await assert.rejects(createEasyPostShipment(prepared(s,rate),credentials('usps'),{fetchImpl:readFixture.fetchImpl}),{code:'INVALID_RESPONSE'});assert.equal(readFixture.buyCount(),0);}
});

test('a correct measured Priority or Express selection buys only its matching original synthetic label',async()=>{
 for(const [code,service]of Object.entries(MEASURED_USPS_PACKAGING)){const f=network({services:{usps:service}}),s=shipment(code),rate=(await getEasyPostRates(s,credentials('usps'),{fetchImpl:f.fetchImpl})).rates[0],result=await createEasyPostShipment(prepared(s,rate),credentials('usps'),{fetchImpl:f.fetchImpl});assert.equal(result.packageCount,1);assert.equal(result.labels.length,1);assert.equal(f.buyCount(),1);assert.equal(f.calls.filter(call=>call.url.endsWith('/buy')).length,1);assert.deepEqual(f.calls.find(call=>call.url.endsWith('/buy')).body,{rate:{id:rate.carrierOptions.rateId}});assert.ok(f.calls.filter(call=>call.body?.shipment).every(call=>!Object.hasOwn(call.body.shipment.parcel,'predefined_package')));}
});

test('measured carrier mismatch and every native adapter still refuse before authentication or network',async()=>{
 let calls=0;const options={fetchImpl:async()=>{calls++;throw Error('No network allowed');}};for(const code of Object.keys(MEASURED_USPS_PACKAGING)){const s=shipment(code);for(const carrier of ['fedex','ups','dhl'])await assert.rejects(getEasyPostRates(s,credentials(carrier),options),{code:'PACKAGING_CARRIER_MISMATCH'});for(const carrier of ['fedex','ups','usps','dhl']){const rates=await import('../lib/carriers/'+carrier+'.mjs'),shipping=await import('../lib/carriers/'+carrier+'-shipping.mjs');await assert.rejects(rates.getRates(s,{},options),{code:'PACKAGING_REQUIRES_EASYPOST'});assert.throws(()=>shipping.validateShipment(s,{}),{code:'PACKAGING_REQUIRES_EASYPOST'});}}assert.equal(calls,0);
});

test('unequal USPS boxes remain separate original pieces and grouped Orders are still unsupported before any call',async()=>{
 const raw={...packageDetails,packages:structuredClone(boxes),packagingDetails:{version:1,packages:boxes.map((_,index)=>({sequenceNumber:index+1,...choice('PriorityMailBox')}))}},s=normalizeShipment(raw,settings,'2099-01-02');let calls=0;await assert.rejects(getEasyPostRates(s,credentials('usps'),{fetchImpl:async()=>{calls++;}}),{code:'USPS_GROUPED_UNSUPPORTED'});assert.equal(calls,0);const f=network(),jobs=[];for(const box of boxes){const piece=shipment('PriorityMailBox',box),rate=(await getEasyPostRates(piece,credentials('usps'),{fetchImpl:f.fetchImpl})).rates[0];jobs.push(await createEasyPostShipment(prepared(piece,rate),credentials('usps'),{fetchImpl:f.fetchImpl}));}const sent=f.calls.filter(call=>call.body?.shipment).map(call=>call.body.shipment.parcel);assert.deepEqual(sent,[{length:12,width:9,height:6,weight:40},{length:18,width:13,height:10,weight:80}]);assert.equal(new Set(jobs.map(job=>job.shipmentId)).size,2);assert.equal(f.buyCount(),2);assert.equal(f.calls.some(call=>call.body?.order),false);
});

test('USPS measured aliases do not expand international or Express Certified Mail support',async()=>{
 const customs={version:2,reason:'SALE',signer:'Synthetic Shipper',exportStatement:'SYNTHETIC EXPORT REVIEW ONLY',invoiceNumber:'QA-MEASURED',confirmed:true,exportConfirmed:true,dutiesPayer:'recipient',boxes:[{sequenceNumber:1,items:[{description:'Synthetic cotton shirt',hsCode:'610910',countryOfManufacture:'US',quantity:1,unitValue:'10.00',unitWeightOunces:'3.000'}]}]},international=shipment('PriorityMailBox',{country:'CA',destination:'M5V 3L9',destinationCity:'Toronto',destinationState:'ON',customs});let calls=0;await assert.rejects(getEasyPostRates(international,credentials('usps'),{fetchImpl:async()=>{calls++;}}),{code:'USPS_INTERNATIONAL_WEBSITE_REQUIRED'});const mailing={version:1,certifiedMail:true,electronicReturnReceipt:false,physicalRequirementsConfirmed:true},express=shipment('ExpressMailBox');express.packagingChoice.uspsMailing=mailing;assert.equal(uspsServiceAllowed('Priority',express.packagingChoice,getShipmentPackages(express)[0]),false);await assert.rejects(getEasyPostRates(express,credentials('usps'),{fetchImpl:async()=>{calls++;}}),{code:'USPS_MAILING_ELIGIBILITY'});assert.equal(calls,0);
});
