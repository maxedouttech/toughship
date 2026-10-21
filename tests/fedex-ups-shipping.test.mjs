import test from 'node:test';
import assert from 'node:assert/strict';
import {createShipment as createFedex,voidShipment as voidFedex} from '../lib/carriers/fedex-shipping.mjs';
import {createShipment as createUps,voidShipment as voidUps} from '../lib/carriers/ups-shipping.mjs';

const zpl=Buffer.from('^XA^FO30,30^FDTEST FIXTURE ONLY^FS^XZ').toString('base64');
const pdf=Buffer.from('%PDF-1.7\nFixture only\n%%EOF').toString('base64');
const credentials={environment:'sandbox',clientId:'FAKE-API-CLIENT',clientSecret:'FAKE-API-SECRET',accountNumber:'FAKE-ACCOUNT'};
const shipment={serviceCode:'FEDEX_GROUND',reference:'fixture-job-reference-001',shipDate:'2026-10-21',
  origin:{streetLines:['100 Fixture St'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',contact:{name:'Fixture Sender',company:'Fixture Store',phone:'2095550100',email:'sender@example.test'}},
  destination:{streetLines:['200 Fixture St'],city:'New York',state:'NY',postalCode:'10001',countryCode:'US',residential:true,contact:{name:'Fixture Recipient',phone:'2125550100',email:'recipient@example.test'}},
  weight:{pounds:2.5},dimensions:{length:12.2,width:8,height:6,unit:'IN'},packaging:'CUSTOM',signature:'adult',declaredValueCents:5000,pickupMethod:'scheduled',dutiesPayer:'recipient',contents:{kind:'goods',description:'Cotton shirts',valueCents:5000},label:{format:'ZPL',widthInches:4,heightInches:6,dpi:203}};
function fixture(reply,{status=200,auth={access_token:'fixture-bearer'},postError=false}={}){
  const calls=[];
  const fetchImpl=async(url,init)=>{calls.push({url,...init});if(calls.length===1)return new Response(JSON.stringify(auth));if(postError)throw new Error('FAKE-SECRET-NETWORK-DIAGNOSTIC');return new Response(typeof reply==='string'?reply:JSON.stringify(reply),{status});};
  return {calls,fetchImpl};
}
function fedexReply(extra={}){return {output:{transactionShipments:[{serviceType:'FEDEX_GROUND',shipDatestamp:shipment.shipDate,masterTrackingNumber:'794953535000',pieceResponses:[{trackingNumber:'794953535000',packageDocuments:[{contentType:'LABEL',docType:'ZPLII',encodedLabel:zpl,trackingNumber:'794953535000'}]}],completedShipmentDetail:{shipmentRating:{actualRateType:'PAYOR_ACCOUNT_SHIPMENT',shipmentRateDetails:[{rateType:'PAYOR_ACCOUNT_SHIPMENT',currency:'USD',totalNetCharge:15.81,totalSurcharges:3.49}]}},...extra}]}};}
function upsReply(extra={}){return {ShipmentResponse:{Response:{ResponseStatus:{Code:'1'}},ShipmentResults:{ShipmentIdentificationNumber:'1Z12345E0205271688',PackageResults:[{TrackingNumber:'1Z12345E0205271688',ShippingLabel:{ImageFormat:{Code:'ZPL'},GraphicImage:zpl}}],NegotiatedRateCharges:{TotalCharge:{CurrencyCode:'USD',MonetaryValue:'15.81'}},...extra}}};}
const upsShipment=()=>({...structuredClone(shipment),serviceCode:'03'});
const international=()=>({...structuredClone(shipment),destination:{...structuredClone(shipment.destination),countryCode:'CA',postalCode:'M5V 3L9',state:'ON'},customs:{currency:'USD',reason:'SALE',invoiceNumber:'FIXTURE-INVOICE-001',exportComplianceStatement:'NO_EEI_30_37_A',items:[{description:'Cotton shirts',hsCode:'610910',countryOfManufacture:'VN',quantity:2,unitValueCents:2500,unitWeightPounds:0.75}]}});

test('FedEx creates once with the selected service, correct signature/value/date, reference and requested ZPL resolution',async()=>{
  const f=fixture(fedexReply());const result=await createFedex({...shipment,label:{...shipment.label,dpi:300}},credentials,f);
  assert.equal(f.calls.length,2);assert.equal(f.calls[1].url,'https://apis-sandbox.fedex.com/ship/v1/shipments');
  const body=JSON.parse(f.calls[1].body),s=body.requestedShipment,p=s.requestedPackageLineItems[0];
  assert.equal(body.labelResponseOptions,'LABEL');assert.equal(body.shipAction,'CONFIRM');assert.equal(body.processingOptionType,'SYNCHRONOUS_ONLY');
  assert.equal(s.shipDatestamp,shipment.shipDate);assert.equal(s.serviceType,'FEDEX_GROUND');assert.equal(s.pickupType,'USE_SCHEDULED_PICKUP');
  assert.equal(s.labelSpecification.resolution,300);assert.equal(s.labelSpecification.imageType,'ZPLII');assert.equal(s.labelSpecification.labelStockType,'STOCK_4X6');
  assert.equal(p.dimensions.length,13);assert.equal(p.packageSpecialServices.signatureOptionType,'ADULT');assert.equal(p.declaredValue.amount,50);assert.equal(p.customerReferences[0].value,shipment.reference);
  assert.equal(s.shippingChargesPayment.paymentType,'SENDER');assert.equal(s.shipper.contact.personName,'Fixture Sender');
  assert.equal(result.trackingNumber,'794953535000');assert.equal(result.labels[0].dataBase64,zpl);assert.equal(result.labels[0].dpi,300);assert.equal(result.carrierChargeCents,1581);
  assert.ok(!JSON.stringify(result).includes(credentials.clientSecret));
});

test('UPS creates once with validation, date, package-level signature, correlation reference and genuine 4x6 ZPL',async()=>{
  const f=fixture(upsReply());const result=await createUps(upsShipment(),credentials,f);
  assert.equal(f.calls.length,2);assert.equal(f.calls[1].url,'https://wwwcie.ups.com/api/shipments/v2409/ship');
  const body=JSON.parse(f.calls[1].body).ShipmentRequest,s=body.Shipment,p=s.Package[0];
  assert.equal(body.Request.RequestOption,'validate');assert.equal(s.Service.Code,'03');assert.equal(s.ShipmentDate,'20261021');
  assert.deepEqual(body.LabelSpecification,{LabelImageFormat:{Code:'ZPL'},LabelStockSize:{Height:'6',Width:'4'}});
  assert.equal(p.PackageServiceOptions.DeliveryConfirmation.DCISType,'3');assert.equal(p.PackageServiceOptions.DeclaredValue.MonetaryValue,'50.00');assert.equal(p.ReferenceNumber[0].Value,shipment.reference);
  assert.equal(s.PaymentInformation.ShipmentCharge[0].BillShipper.AccountNumber,credentials.accountNumber);
  assert.equal(result.trackingNumber,'1Z12345E0205271688');assert.equal(result.labels[0].dataBase64,zpl);assert.equal(result.carrierChargeCents,1581);
});

test('international FedEx transmits actual item customs, recipient duties and verified export statement and retains PDF invoice',async()=>{
  const s=international();const f=fixture(fedexReply({shipmentDocuments:[{contentType:'COMMERCIAL_INVOICE',docType:'PDF',encodedLabel:pdf}]}));const result=await createFedex(s,credentials,f);
  const body=JSON.parse(f.calls[1].body).requestedShipment,c=body.customsClearanceDetail;
  assert.equal(c.dutiesPayment.paymentType,'RECIPIENT');assert.equal(c.exportDetail.exportComplianceStatement,'NO_EEI_30_37_A');
  assert.equal(c.commodities[0].quantity,2);assert.equal(c.commodities[0].customsValue.amount,50);assert.equal(c.commodities[0].unitPrice.amount,25);assert.equal(c.commodities[0].weight.value,1.5);assert.equal(c.commodities[0].countryOfManufacture,'VN');assert.equal(c.commodities[0].harmonizedCode,'610910');
  assert.equal(body.shippingDocumentSpecification.shippingDocumentTypes[0],'COMMERCIAL_INVOICE');assert.equal(body.requestedPackageLineItems[0].subPackagingType,'CARTON');
  assert.equal(result.documents[0].type,'commercial_invoice');assert.equal(result.documents[0].dataBase64,pdf);
});

test('international UPS preserves real invoice items and returns original carrier PDF without assuming paperless enrollment',async()=>{
  const s={...international(),serviceCode:'07'};const f=fixture(upsReply({Form:{Image:{ImageFormat:{Code:'PDF'},GraphicImage:pdf}}}));const result=await createUps(s,credentials,f);
  const body=JSON.parse(f.calls[1].body).ShipmentRequest.Shipment,form=body.ShipmentServiceOptions.InternationalForms;
  assert.deepEqual(form.FormType,['01']);assert.equal(form.Product[0].Unit.Value,'25.00');assert.equal(form.Product[0].Unit.Number,'2');assert.equal(form.Product[0].CommodityCode,'610910');assert.equal(form.TermsOfShipment,'DAP');assert.equal(form.InvoiceNumber,'FIXTURE-INVOICE-001');
  assert.equal(body.ReferenceNumber[0].Value,shipment.reference);assert.ok(!body.Package[0].ReferenceNumber);assert.equal(body.PaymentInformation.ShipmentCharge.length,1);assert.ok(!form.AdditionalDocumentIndicator);
  assert.equal(result.documents[0].dataBase64,pdf);
});

test('validation refuses incomplete contacts, wrong DPI, unknown carrier options and fabricated customs before any transaction',async()=>{
  for(const [fn,base]of [[createFedex,shipment],[createUps,upsShipment()]]){
    for(const change of [{destination:{...base.destination,streetLines:[]}},{destination:{...base.destination,contact:{name:'Incomplete'}}},{label:{format:'PDF'}},{reference:''},{carrierOptions:{ignoredFlag:true}}]){
      const f=fixture({});await assert.rejects(fn({...base,...change},credentials,f),e=>['INVALID_SHIPMENT','UNSUPPORTED_OPTION'].includes(e.code));assert.equal(f.calls.length,0);
    }
  }
  const unsupported=fixture({});await assert.rejects(createUps({...upsShipment(),label:{...shipment.label,dpi:300}},credentials,unsupported),{code:'UNSUPPORTED_OPTION'});assert.equal(unsupported.calls.length,0);
  const highValue=fixture({});await assert.rejects(createUps({...upsShipment(),declaredValueCents:99900},credentials,highValue),{code:'UNSUPPORTED_OPTION'});assert.equal(highValue.calls.length,0);
  const missing=international();delete missing.customs.exportComplianceStatement;await assert.rejects(createFedex(missing,credentials,fixture({})),{code:'INVALID_CUSTOMS'});
  const falseValues=international();falseValues.customs.items[0].unitValueCents=2400;await assert.rejects(createFedex(falseValues,credentials,fixture({})),{code:'INVALID_CUSTOMS'});
  await assert.rejects(createFedex({...international(),declaredValueCents:5001},credentials,fixture({})),{code:'INVALID_CUSTOMS'});
  await assert.rejects(createFedex({...international(),customs:{...international().customs,aesItn:'DIFFERENT-ITN'}},credentials,fixture({})),{code:'INVALID_CUSTOMS'});
  await assert.rejects(createUps({...international(),serviceCode:'07',customs:{...international().customs,aesItn:'X20261021123456'}},credentials,fixture({})),{code:'UNSUPPORTED_OPTION'});
});

test('network, invalid JSON and HTTP failure after purchase send are unknown and never retried',async()=>{
  for(const[fn,s]of [[createFedex,shipment],[createUps,upsShipment()]]){
    for(const opts of [{postError:true},{status:503},{status:400},{status:401}]){
      const f=fixture({error:credentials.clientSecret},opts);
      await assert.rejects(fn(s,credentials,f),e=>e.code==='PURCHASE_UNKNOWN'&&!e.message.includes(credentials.clientSecret));assert.equal(f.calls.length,2);
    }
    const bad=fixture('<html>not a carrier reply</html>');await assert.rejects(fn(s,credentials,bad),{code:'PURCHASE_UNKNOWN'});assert.equal(bad.calls.length,2);
  }
});

test('OAuth failures occur before purchase and do not claim a shipment exists',async()=>{
  for(const[fn,s]of [[createFedex,shipment],[createUps,upsShipment()]]){
    const f=fixture({}, {auth:{access_token:'bad\r\ntoken'}});await assert.rejects(fn(s,credentials,f),{code:'AUTH_FAILED'});assert.equal(f.calls.length,1);
  }
});

test('missing, wrong-format and URL-only labels fail unknown with returned tracking recovery retained',async()=>{
  for(const label of [{contentType:'LABEL',docType:'PDF',encodedLabel:pdf},{contentType:'LABEL',docType:'ZPLII',url:'https://assets.example/label'},{contentType:'LABEL',docType:'ZPLII',encodedLabel:'not-base64'}]){
    const f=fixture(fedexReply({pieceResponses:[{trackingNumber:'794953535000',packageDocuments:[label]}]}));
    await assert.rejects(createFedex(shipment,credentials,f),e=>e.code==='PURCHASE_UNKNOWN'&&e.recovery.trackingNumber==='794953535000');assert.equal(f.calls.length,2);
  }
  const f=fixture(upsReply({PackageResults:[{TrackingNumber:'1Z12345E0205271688',ShippingLabel:{ImageFormat:{Code:'GIF'},GraphicImage:zpl}}]}));
  await assert.rejects(createUps(upsShipment(),credentials,f),e=>e.code==='PURCHASE_UNKNOWN'&&e.recovery.shipmentId==='1Z12345E0205271688');
});

test('missing tracking, invoice or unexpected multi-package/service responses are not fabricated into success',async()=>{
  await assert.rejects(createFedex(shipment,credentials,fixture({output:{}})),{code:'PURCHASE_UNKNOWN'});
  await assert.rejects(createFedex(shipment,credentials,fixture(fedexReply({serviceType:'STANDARD_OVERNIGHT'}))),{code:'PURCHASE_UNKNOWN'});
  await assert.rejects(createFedex(international(),credentials,fixture(fedexReply())),e=>e.code==='PURCHASE_UNKNOWN'&&e.recovery.trackingNumber==='794953535000');
  await assert.rejects(createUps(upsShipment(),credentials,fixture(upsReply({ShipmentIdentificationNumber:undefined}))),e=>e.code==='PURCHASE_UNKNOWN'&&e.recovery.trackingNumber==='1Z12345E0205271688');
  await assert.rejects(createUps({...international(),serviceCode:'07'},credentials,fixture(upsReply())),{code:'PURCHASE_UNKNOWN'});
});

test('billing uses a returned USD actual/negotiated total once and never relabels foreign currency',async()=>{
  const noCurrency=fixture(fedexReply({completedShipmentDetail:{shipmentRating:{actualRateType:'ACCOUNT',shipmentRateDetails:[{rateType:'ACCOUNT',currency:'CAD',totalNetCharge:5}]}}}));
  const f=await createFedex(shipment,credentials,noCurrency);assert.equal(f.carrierChargeCents,null);
  const u=await createUps(upsShipment(),credentials,fixture(upsReply({NegotiatedRateCharges:{TotalCharge:{CurrencyCode:'CAD',MonetaryValue:'5.00'}}})));assert.equal(u.carrierChargeCents,null);
});

test('FedEx cancellation is a single PUT and only a true carrier confirmation counts; refund is not promised',async()=>{
  const f=fixture({output:{cancelledShipment:true}});const result=await voidFedex({carrier:'fedex',trackingNumber:'794953535000'},credentials,f);
  assert.equal(f.calls[1].method,'PUT');assert.ok(f.calls[1].url.endsWith('/ship/v1/shipments/cancel'));assert.equal(JSON.parse(f.calls[1].body).deletionControl,'DELETE_ALL_PACKAGES');assert.equal(result.status,'voided');assert.match(result.warnings.join(' '),/does not promise a refund/);
  await assert.rejects(voidFedex({carrier:'fedex',trackingNumber:'794953535000'},credentials,fixture({output:{cancelledShipment:false}})),{code:'VOID_REJECTED'});
});

test('UPS void needs both success statuses and uses a fixed DELETE URL, with unknown transport outcomes preserved',async()=>{
  const record={carrier:'ups',shipmentId:'1Z12345E0205271688',trackingNumber:'1Z12345E0205271688'};
  const f=fixture({VoidShipmentResponse:{Response:{ResponseStatus:{Code:'1'}},SummaryResult:{Status:{Code:'1'}}}});
  const result=await voidUps(record,credentials,f);assert.equal(result.status,'voided');assert.equal(f.calls[1].method,'DELETE');assert.equal(f.calls[1].url,'https://wwwcie.ups.com/api/shipments/v2409/void/cancel/1Z12345E0205271688');
  await assert.rejects(voidUps(record,credentials,fixture({VoidShipmentResponse:{Response:{ResponseStatus:{Code:'1'}},SummaryResult:{Status:{Code:'0'}}}})),{code:'VOID_REJECTED'});
  await assert.rejects(voidUps(record,credentials,fixture({}, {postError:true})),{code:'VOID_UNKNOWN'});
  await assert.rejects(voidUps({...record,shipmentId:'https://attacker.example'},credentials,fixture({})),{code:'INVALID_SHIPMENT'});
});
