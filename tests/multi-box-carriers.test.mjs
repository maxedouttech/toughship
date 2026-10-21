import test from 'node:test';
import assert from 'node:assert/strict';
import {getRates as fedexRates} from '../lib/carriers/fedex.mjs';
import {getRates as upsRates} from '../lib/carriers/ups.mjs';
import {getRates as dhlRates} from '../lib/carriers/dhl.mjs';
import {createShipment as fedexCreate,voidShipment as fedexVoid} from '../lib/carriers/fedex-shipping.mjs';
import {createShipment as upsCreate} from '../lib/carriers/ups-shipping.mjs';
import {createShipment as dhlCreate} from '../lib/carriers/dhl-shipping.mjs';

const credentials={environment:'sandbox',clientId:'fixture-client',clientSecret:'fixture-secret',accountNumber:'123456789'};
const dhlCredentials={environment:'sandbox',username:'fixture-user',password:'fixture-secret',accountNumber:'123456789'};
const now=()=>Date.parse('2026-10-21T20:00:00Z');
const piece=(sequenceNumber,weight,declaredValueCents)=>({sequenceNumber,weight:{pounds:weight},dimensions:{length:10+sequenceNumber,width:8,height:5,unit:'IN'},declaredValueCents});
function shipment(carrier='fedex'){
  const boxes=[piece(1,2.5,2000),piece(2,7.25,3000)];
  return {reference:'fixture-mps-001',serviceCode:carrier==='fedex'?'FEDEX_GROUND':carrier==='ups'?'03':'P',shipDate:'2026-10-22',
    origin:{streetLines:['100 Fixture St'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',timeZone:'America/Los_Angeles',contact:{name:'Fixture Sender',phone:'2095550100',email:'sender@example.test'}},
    destination:{streetLines:['200 Fixture St'],city:'New York',state:'NY',postalCode:'10001',countryCode:'US',residential:true,contact:{name:'Fixture Recipient',phone:'2125550100',email:'recipient@example.test'}},
    ...boxes[0],packages:boxes,packageCount:2,packaging:'CUSTOM',signature:carrier==='dhl'?'none':'adult',pickupMethod:'dropoff',dutiesPayer:'recipient',contents:{kind:'goods',description:'Cotton shirts',valueCents:5000,countryOfManufacture:'VN'},label:{format:'ZPL',widthInches:4,heightInches:6,dpi:203}};
}
const zpl=index=>Buffer.from(`^XA^FO20,20^FDFIXTURE BOX ${index} - NOT POSTAGE^FS^XZ`).toString('base64');
const json=value=>new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}});
function fixture(reply,{dhl=false}={}){
  const calls=[];
  return {calls,now,fetchImpl:async(url,init)=>{calls.push({url,...init});return json(!dhl&&calls.length===1?{access_token:'fixture-token'}:reply);}};
}
const fedexRateReply=()=>({output:{rateReplyDetails:[{serviceType:'FEDEX_GROUND',signatureOptionType:'ADULT',ratedShipmentDetails:[{rateType:'ACCOUNT',currency:'USD',totalNetCharge:42.37,shipmentRateDetail:{currency:'USD',totalSurcharges:12.37}}]}]}});
const upsRateReply=()=>({RateResponse:{Response:{ResponseStatus:{Code:'1'}},RatedShipment:[{Service:{Code:'03'},NegotiatedRateCharges:{TotalCharge:{CurrencyCode:'USD',MonetaryValue:'42.37'}},RatedPackage:[{TotalCharges:{CurrencyCode:'USD',MonetaryValue:'99.00'}},{TotalCharges:{CurrencyCode:'USD',MonetaryValue:'99.00'}}]}]}});
const dhlRateReply=()=>({products:[{productCode:'P',productName:'DHL EXPRESS WORLDWIDE',totalPrice:[{currencyType:'BILLC',priceCurrency:'USD',price:42.37}],detailedPriceBreakdown:[{currencyType:'BILLC',priceCurrency:'USD',breakdown:[{serviceCode:'II',price:5}]}]}]});
function fedexReply(){return {output:{transactionShipments:[{serviceType:'FEDEX_GROUND',shipDatestamp:'2026-10-22',masterTrackingNumber:'794953535000',pieceResponses:[1,2].map(index=>({packageSequenceNumber:index,trackingNumber:`79495353500${index-1}`,masterTrackingNumber:'794953535000',packageDocuments:[{contentType:'LABEL',docType:'ZPLII',encodedLabel:zpl(index),trackingNumber:`79495353500${index-1}`}]})),completedShipmentDetail:{shipmentRating:{actualRateType:'PAYOR_ACCOUNT_SHIPMENT',shipmentRateDetails:[{rateType:'PAYOR_ACCOUNT_SHIPMENT',currency:'USD',totalNetCharge:42.37}]}}}]}};}
function upsReply(){return {ShipmentResponse:{Response:{ResponseStatus:{Code:'1'}},ShipmentResults:{ShipmentIdentificationNumber:'1Z12345E0205271688',PackageResults:[1,2].map(index=>({TrackingNumber:index===1?'1Z12345E0205271688':'1Z12345E0205271689',ShippingLabel:{ImageFormat:{Code:'ZPL'},GraphicImage:zpl(index)}})),NegotiatedRateCharges:{TotalCharge:{CurrencyCode:'USD',MonetaryValue:'42.37'}}}}};}
function dhlReply(){return {shipmentTrackingNumber:'1234567890',packages:[1,2].map(index=>({referenceNumber:index,trackingNumber:`JD01460000461723071${index}`})),documents:[1,2].map(index=>({packageReferenceNumber:index,imageFormat:'ZPL',typeCode:'label',content:zpl(index)})),shipmentCharges:[{currencyType:'BILLC',priceCurrency:'USD',price:42.37}]};}

test('native MPS rates send each distinct box and use the returned shipment total once',async()=>{
  for(const [carrier,getRates,reply,creds] of [['fedex',fedexRates,fedexRateReply(),credentials],['ups',upsRates,upsRateReply(),credentials],['dhl',dhlRates,dhlRateReply(),dhlCredentials]]){
    const f=fixture(reply,{dhl:carrier==='dhl'}),result=await getRates(shipment(carrier),creds,f);
    const body=JSON.parse(f.calls.at(-1).body),parcels=body.requestedShipment?.requestedPackageLineItems??body.RateRequest?.Shipment.Package??body.packages;
    assert.equal(parcels.length,2);assert.deepEqual(parcels.map(p=>p.weight?.value??p.PackageWeight?.Weight??p.weight),carrier==='ups'?['2.5','7.25']:[2.5,7.25]);
    assert.equal(result.rates[0].packageCount,2);assert.equal(result.rates[0].baseCents,4237);assert.equal(f.calls.length,carrier==='dhl'?1:2);
    if(carrier==='fedex'){assert.equal(body.requestedShipment.totalPackageCount,2);assert.deepEqual(parcels.map(p=>p.declaredValue.amount),[20,30]);assert.ok(parcels.every(p=>p.packageSpecialServices.signatureOptionType==='ADULT'));}
    if(carrier==='ups'){assert.deepEqual(parcels.map(p=>p.PackageServiceOptions.DeclaredValue.MonetaryValue),['20.00','30.00']);assert.ok(parcels.every(p=>p.PackageServiceOptions.DeliveryConfirmation.DCISType==='3'));}
    if(carrier==='dhl')assert.equal(body.valueAddedServices[0].value,50);
  }
});

test('FedEx single-shot MPS preserves sequence/labels and uses aggregate weight and account charge',async()=>{
  const reply=fedexReply();reply.output.transactionShipments[0].pieceResponses.reverse();
  const f=fixture(reply),result=await fedexCreate(shipment(),credentials,f),body=JSON.parse(f.calls[1].body);
  assert.equal(f.calls.length,2);assert.equal(body.oneLabelAtATime,false);assert.equal(body.processingOptionType,'SYNCHRONOUS_ONLY');
  assert.equal(body.requestedShipment.totalWeight,9.75);assert.equal(body.requestedShipment.totalPackageCount,2);assert.equal(body.requestedShipment.totalDeclaredValue.amount,50);
  assert.deepEqual(body.requestedShipment.requestedPackageLineItems.map(p=>p.sequenceNumber),[1,2]);
  assert.deepEqual(result.labels.map(label=>[label.packageSequenceNumber,label.trackingNumber,label.dataBase64]),[[1,'794953535000',zpl(1)],[2,'794953535001',zpl(2)]]);
  assert.deepEqual(result.packages.map(p=>p.sequenceNumber),[1,2]);assert.equal(result.packageCount,2);assert.equal(result.carrierChargeCents,4237);assert.equal(result.masterTrackingNumber,'794953535000');
});

test('FedEx missing/duplicate piece identifiers, labels and unexpected counts stay unknown with no repurchase',async()=>{
  const changes=[pieces=>pieces.pop(),pieces=>delete pieces[1].packageSequenceNumber,pieces=>pieces[1].packageSequenceNumber=1,pieces=>pieces[1].trackingNumber=pieces[0].trackingNumber,pieces=>pieces[1].packageDocuments=[],pieces=>pieces[1].packageDocuments[0].encodedLabel=zpl(1),pieces=>pieces[1].packageDocuments[0].trackingNumber='794953535099'];
  for(const change of changes){const reply=fedexReply();change(reply.output.transactionShipments[0].pieceResponses);const f=fixture(reply);await assert.rejects(fedexCreate(shipment(),credentials,f),e=>e.code==='PURCHASE_UNKNOWN'&&e.recovery.shipmentId==='794953535000');assert.equal(f.calls.length,2);}
});

test('FedEx cancellation targets saved master tracking with DELETE_ALL_PACKAGES',async()=>{
  const f=fixture({output:{cancelledShipment:true}});await fedexVoid({carrier:'fedex',trackingNumber:'794953535001',masterTrackingNumber:'794953535000',shipmentId:'794953535000'},credentials,f);
  const body=JSON.parse(f.calls[1].body);assert.equal(body.trackingNumber,'794953535000');assert.equal(body.deletionControl,'DELETE_ALL_PACKAGES');assert.equal(f.calls.length,2);
});

test('UPS native MPS returns one distinct original label/tracking per box and a shipment charge',async()=>{
  const f=fixture(upsReply()),result=await upsCreate(shipment('ups'),credentials,f),body=JSON.parse(f.calls[1].body).ShipmentRequest.Shipment;
  assert.deepEqual(body.Package.map(p=>p.PackageWeight.Weight),['2.5','7.25']);assert.deepEqual(body.Package.map(p=>p.ReferenceNumber[0].Value),['fixture-mps-001-1','fixture-mps-001-2']);
  assert.deepEqual(result.labels.map(p=>p.packageSequenceNumber),[1,2]);assert.deepEqual(result.labels.map(p=>p.dataBase64),[zpl(1),zpl(2)]);assert.equal(result.packages.length,2);assert.equal(result.packageCount,2);assert.equal(result.carrierChargeCents,4237);assert.equal(f.calls.length,2);
});

test('UPS duplicate/missing labels and tracking fail unknown rather than successful partial output',async()=>{
  for(const change of [p=>p.pop(),p=>p[1].TrackingNumber=p[0].TrackingNumber,p=>delete p[1].ShippingLabel,p=>p[1].ShippingLabel.GraphicImage=zpl(1),p=>p[1].PackageSequenceNumber=1]){
    const reply=upsReply();change(reply.ShipmentResponse.ShipmentResults.PackageResults);const f=fixture(reply);await assert.rejects(upsCreate(shipment('ups'),credentials,f),{code:'PURCHASE_UNKNOWN'});assert.equal(f.calls.length,2);
  }
});

test('per-box limits and combined international values/weights are checked before carrier purchase',async()=>{
  const high=shipment('ups');high.packages[1].declaredValueCents=99900;const highFixture=fixture({});await assert.rejects(upsCreate(high,credentials,highFixture),{code:'UNSUPPORTED_OPTION'});assert.equal(highFixture.calls.length,0);
  const s=shipment();s.destination={...s.destination,countryCode:'CA',state:'ON',postalCode:'M5V2T6'};s.customs={currency:'USD',reason:'SALE',invoiceNumber:'FIXTURE-INV',exportComplianceStatement:'NO EEI 30.37(a)',items:[{description:'Cotton shirts',hsCode:'610910',countryOfManufacture:'VN',quantity:2,unitValueCents:2500,unitWeightPounds:4}]};
  const reply=fedexReply();reply.output.transactionShipments[0].shipmentDocuments=[{contentType:'COMMERCIAL_INVOICE',docType:'PDF',encodedLabel:Buffer.from('%PDF-1.4\nfixture').toString('base64')}];
  const f=fixture(reply);await fedexCreate(s,credentials,f);assert.equal(JSON.parse(f.calls[1].body).requestedShipment.customsClearanceDetail.commodities[0].weight.value,8);
  s.packages[1].declaredValueCents=3001;const badValue=fixture({});await assert.rejects(fedexCreate(s,credentials,badValue),{code:'INVALID_CUSTOMS'});assert.equal(badValue.calls.length,0);
  s.packages[1].declaredValueCents=3000;s.customs.items[0].unitWeightPounds=5;const badWeight=fixture({});await assert.rejects(fedexCreate(s,credentials,badWeight),{code:'INVALID_CUSTOMS'});assert.equal(badWeight.calls.length,0);
});

test('DHL requests linked per-piece documents and maps by returned reference rather than response order',async()=>{
  const reply=dhlReply();reply.documents.reverse();reply.packages.reverse();const f=fixture(reply,{dhl:true}),result=await dhlCreate(shipment('dhl'),dhlCredentials,f),body=JSON.parse(f.calls[0].body);
  assert.deepEqual(body.content.packages.map(p=>p.referenceNumber),[1,2]);assert.deepEqual(body.getAdditionalInformation,[{typeCode:'linkLabelsByPieces',isRequested:true}]);assert.equal(body.valueAddedServices[0].value,50);
  assert.deepEqual(result.labels.map(p=>[p.packageSequenceNumber,p.trackingNumber,p.dataBase64]),[[1,'JD014600004617230711',zpl(1)],[2,'JD014600004617230712',zpl(2)]]);assert.equal(result.packageCount,2);assert.equal(result.carrierChargeCents,4237);assert.equal(f.calls.length,1);
});

test('DHL missing/duplicate piece mapping or combined label bytes require account reconciliation',async()=>{
  for(const change of [r=>r.packages.pop(),r=>delete r.documents[1].packageReferenceNumber,r=>r.documents[1].packageReferenceNumber=1,r=>r.documents[1].content=zpl(1),r=>r.packages[1].trackingNumber=r.packages[0].trackingNumber,r=>r.documents.pop()]){
    const reply=dhlReply();change(reply);const f=fixture(reply,{dhl:true});await assert.rejects(dhlCreate(shipment('dhl'),dhlCredentials,f),e=>e.code==='PURCHASE_UNKNOWN'&&e.recovery.shipmentId==='1234567890');assert.equal(f.calls.length,1);
  }
});

test('all native adapters reject invalid second boxes and more than 20 before contacting carriers',async()=>{
  for(const [carrier,rate,create,creds] of [['fedex',fedexRates,fedexCreate,credentials],['ups',upsRates,upsCreate,credentials],['dhl',dhlRates,dhlCreate,dhlCredentials]]){
    for(const mutate of [s=>s.packages[1].weight.pounds=0,s=>s.packages[1].sequenceNumber=1,s=>{s.packages=Array.from({length:21},(_,index)=>piece(index+1,1,null));s.packageCount=21;}]){
      const s=shipment(carrier);mutate(s);for(const fn of [rate,create]){const f=fixture({},{dhl:carrier==='dhl'});await assert.rejects(fn(s,creds,f),{code:'INVALID_SHIPMENT'});assert.equal(f.calls.length,0);}
    }
  }
});
