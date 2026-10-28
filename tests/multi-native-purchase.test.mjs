import {fixturePaymentLedger} from './register-test-ledger.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createShippingService} from '../lib/shipping.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createSecurity} from '../lib/security.mjs';
import * as dhlAdapter from '../lib/carriers/dhl-shipping.mjs';
import * as fedexAdapter from '../lib/carriers/fedex-shipping.mjs';
import * as upsAdapter from '../lib/carriers/ups-shipping.mjs';

const now=()=>Date.parse('2026-10-21T20:00:00Z');
const contact={name:'Fixture Sender',phone:'2095550100',email:'sender@example.test'};
const recipientContact={name:'Fixture Recipient',phone:'2125550100',email:'recipient@example.test'};
const origin={streetLines:['100 Fixture St'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',timeZone:'America/Los_Angeles',contact};
const queue={name:'Isolated fixture ZD421',driverName:'ZDesigner ZD421-203dpi ZPL',dpi:203,isZebra:true,model:'ZD421'};
const zpl=sequence=>Buffer.from(`^XA^FO20,20^FDINTEGRATION FIXTURE BOX ${sequence} - NOT POSTAGE^FS^XZ`).toString('base64');
const json=value=>new Response(JSON.stringify(value),{status:200,headers:{'Content-Type':'application/json'}});
const definitions={
  dhl:{adapter:dhlAdapter,serviceCode:'P',credentials:{environment:'production',username:'fixture-user',password:'fixture-secret',accountNumber:'123456789'},purchaseUrl:'https://express.api.dhl.com/mydhlapi/shipments',tracking:['JD014600004617230711','JD014600004617230712'],reply:()=>({shipmentTrackingNumber:'1234567890',packages:[{referenceNumber:2,trackingNumber:'JD014600004617230712'},{referenceNumber:1,trackingNumber:'JD014600004617230711'}],documents:[2,1].map(index=>({packageReferenceNumber:index,imageFormat:'ZPL',typeCode:'label',content:zpl(index)})),shipmentCharges:[{currencyType:'BILLC',priceCurrency:'USD',price:42.37}]})},
  fedex:{adapter:fedexAdapter,serviceCode:'FEDEX_GROUND',credentials:{environment:'production',clientId:'fixture-client',clientSecret:'fixture-secret',accountNumber:'123456789'},authUrl:'https://apis.fedex.com/oauth/token',purchaseUrl:'https://apis.fedex.com/ship/v1/shipments',tracking:['794953535000','794953535001'],reply:()=>({output:{transactionShipments:[{serviceType:'FEDEX_GROUND',shipDatestamp:'2026-10-22',masterTrackingNumber:'794953535000',pieceResponses:[2,1].map(index=>({packageSequenceNumber:index,trackingNumber:`79495353500${index-1}`,masterTrackingNumber:'794953535000',packageDocuments:[{contentType:'LABEL',docType:'ZPLII',encodedLabel:zpl(index),trackingNumber:`79495353500${index-1}`}]})),completedShipmentDetail:{shipmentRating:{actualRateType:'PAYOR_ACCOUNT_SHIPMENT',shipmentRateDetails:[{rateType:'PAYOR_ACCOUNT_SHIPMENT',currency:'USD',totalNetCharge:42.37}]}}}]}})},
  ups:{adapter:upsAdapter,serviceCode:'03',credentials:{environment:'production',clientId:'fixture-client',clientSecret:'fixture-secret',accountNumber:'123456789'},authUrl:'https://onlinetools.ups.com/security/v1/oauth/token',purchaseUrl:'https://onlinetools.ups.com/api/shipments/v2409/ship',tracking:['1Z12345E0205271688','1Z12345E0205271689'],reply:()=>({ShipmentResponse:{Response:{ResponseStatus:{Code:'1'}},ShipmentResults:{ShipmentIdentificationNumber:'1Z12345E0205271688',PackageResults:[1,2].map(index=>({TrackingNumber:index===1?'1Z12345E0205271688':'1Z12345E0205271689',ShippingLabel:{ImageFormat:{Code:'ZPL'},GraphicImage:zpl(index)}})),NegotiatedRateCharges:{TotalCharge:{CurrencyCode:'USD',MonetaryValue:'42.37'}}}}})},
};

for(const [carrier,definition]of Object.entries(definitions))for(const packageCount of [1,2])test(`${carrier.toUpperCase()} real adapter completes a ${packageCount}-box engine purchase and queues every original label exactly once`,async()=>{
  const boxes=[{sequenceNumber:1,weight:{pounds:2.5},dimensions:{length:11,width:8,height:5,unit:'IN'},declaredValueCents:2000},{sequenceNumber:2,weight:{pounds:7.25},dimensions:{length:12,width:8,height:5,unit:'IN'},declaredValueCents:3000}].slice(0,packageCount);
  const quoteId=randomUUID(),session={id:'isolated-native-purchase-session',managerUnlocked:false};
  const shipment={shipDate:'2026-10-22',origin,destination:{streetLines:['200 Fixture St'],city:'New York',state:'NY',postalCode:'10001',countryCode:'US',residential:true},...boxes[0],...(packageCount>1?{packages:boxes}:{}),packageCount,packaging:'CUSTOM',signature:'none',pickupMethod:'dropoff',dutiesPayer:'recipient',contents:{kind:'goods',description:'Cotton shirts',valueCents:5000}};
  const store=createMemoryStore({settings:{origin,configured:true,markupPercent:'20',flatFee:'1.23',pickupMethod:'dropoff'},shipping:{printerName:queue.name,dpi:203,widthInches:4,heightInches:6,verifiedAt:'2026-10-21T19:00:00.000Z',enabledCarriers:[carrier],dhl4x6Validated:true},carriers:{[carrier]:definition.credentials}});
  const shipmentStore=createMemoryShipmentStore(),calls=[],printed=[];let preparedId='';
  const quoteRecord={quote:{id:quoteId,carrier,serviceCode:definition.serviceCode,serviceName:'Isolated native group',baseCents:4237,totalCents:5207},shipment,carrierOptions:{}};
  const service=createShippingService({paymentLedger:fixturePaymentLedger,store,security:createSecurity({store}),shipmentStore,now,getQuote:id=>{assert.equal(id,quoteId);return structuredClone(quoteRecord);},shippingAdapters:{[carrier]:definition.adapter},fetchImpl:async(url,init)=>{
    calls.push({url,...init});
    if(url===definition.authUrl){assert.equal(init.method,'POST');return json({access_token:'fixture-token'});}
    // No network fallback: every unexpected host or endpoint fails this fixture.
    assert.equal(url,definition.purchaseUrl);assert.equal(init.method,'POST');
    const body=JSON.parse(init.body),parcels=body.requestedShipment?.requestedPackageLineItems??body.ShipmentRequest?.Shipment.Package??body.content?.packages;
    assert.equal(parcels.length,packageCount);assert.deepEqual(parcels.map(box=>Number(box.weight?.value??box.PackageWeight?.Weight??box.weight)),[2.5,7.25].slice(0,packageCount));
    assert.equal((await shipmentStore.get(preparedId)).status,'purchasing');assert.equal(store.read().shippingHold.id,preparedId);
    const reply=definition.reply();
    if(packageCount===1){
      if(carrier==='dhl'){reply.packages=reply.packages.filter(piece=>piece.referenceNumber===1);reply.documents=reply.documents.filter(document=>document.packageReferenceNumber===1);}
      if(carrier==='fedex')reply.output.transactionShipments[0].pieceResponses=reply.output.transactionShipments[0].pieceResponses.filter(piece=>piece.packageSequenceNumber===1);
      if(carrier==='ups')reply.ShipmentResponse.ShipmentResults.PackageResults=reply.ShipmentResponse.ShipmentResults.PackageResults.slice(0,1);
    }
    return json(reply);
  },printer:{listPrinters:async()=>[queue],printZpl:async request=>{
    const saved=await shipmentStore.get(preparedId),sequenceNumber=printed.length+1;
    assert.equal(saved.status,'purchased');assert.equal(saved.packageCount,packageCount);assert.equal(saved.labels.length,packageCount);assert.equal(saved.printProgress.boxes[sequenceNumber-1].status,'printing');
    assert.equal(request.dataBase64,zpl(sequenceNumber));printed.push(request);return {windowsJobId:7000+sequenceNumber};
  }}});
  async function request(route,payload){let status,body;const response={writeHead(value){status=value;},end(value){body=JSON.parse(value);}};await service.handle({method:'POST'},response,new URL(route,'http://127.0.0.1:4173'),session,payload);return {status,body};}
  const prepared=await request('/api/shipments/prepare',{quoteId,recipientContact,contentsAllowed:true,ticketNumber:'NATIVE-GROUP-FIXTURE'});assert.equal(prepared.status,200);preparedId=prepared.body.id;
  const paid={paymentConfirmed:true,customerTotalCents:5207,paymentReference:'FIXTURE - NO PAYMENT'};
  const purchased=await request(`/api/shipments/${preparedId}/purchase`,paid);
  assert.equal(purchased.status,200);assert.equal(purchased.body.status,'purchased');assert.equal(purchased.body.packageCount,packageCount);assert.equal(purchased.body.labelCount,packageCount);assert.equal(purchased.body.printStatus,'queued');assert.equal(purchased.body.printProgress.queuedCount,packageCount);assert.equal(purchased.body.customerTotalCents,5207);assert.equal(purchased.body.carrierChargeCents,4237);assert.deepEqual(purchased.body.trackingNumbers,definition.tracking.slice(0,packageCount));assert.equal(store.read().shippingHold,undefined);
  assert.deepEqual(printed.map(item=>item.dataBase64),[zpl(1),zpl(2)].slice(0,packageCount));assert.equal(calls.filter(call=>call.url===definition.purchaseUrl).length,1);assert.equal(calls.length,carrier==='dhl'?1:2);
  const saved=await shipmentStore.get(preparedId);assert.equal(saved.packages.length,packageCount);assert.deepEqual(saved.labels.map(item=>[item.packageSequenceNumber,item.trackingNumber]),[[1,definition.tracking[0]],[2,definition.tracking[1]]].slice(0,packageCount));
  await request(`/api/shipments/${preparedId}/purchase`,paid);assert.equal(printed.length,packageCount);assert.equal(calls.filter(call=>call.url===definition.purchaseUrl).length,1);
});
