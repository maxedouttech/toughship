import test from 'node:test';
import assert from 'node:assert/strict';
import {createShipment as createDhl,voidShipment as voidDhl,validateShipment as validateDhl} from '../lib/carriers/dhl-shipping.mjs';
import {createShipment as createUsps,voidShipment as voidUsps,validateShipment as validateUsps} from '../lib/carriers/usps-shipping.mjs';
import {CarrierError} from '../lib/carriers/common.mjs';

const zpl='^XA^FO20,20^FDTEST CARRIER FIXTURE - NOT POSTAGE^FS^XZ';
const zpl64=Buffer.from(zpl).toString('base64');
const pdf64=Buffer.from('%PDF-1.4\nfixture-only').toString('base64');
const dhl={environment:'sandbox',username:'api-user',password:'api-secret',accountNumber:'123456789'};
const usps={environment:'sandbox',clientId:'api-id',clientSecret:'api-secret',accountNumber:'123456789',pricingType:'CONTRACT',crid:'12345678',mid:'123456789',manifestMid:'123456789'};
const now=()=>Date.parse('2026-10-21T20:00:00Z');
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
function shipment(carrier='usps') {
  return {reference:'job1234-5678',serviceCode:carrier==='dhl'?'P':'PRIORITY_MAIL',shipDate:'2026-10-22',origin:{streetLines:['123 First St'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',timeZone:'America/Los_Angeles',contact:{name:'Shipping Manager',company:'Ship Store',phone:'+12095550101',email:'store@example.test'}},destination:{streetLines:['456 Second St'],city:'New York',state:'NY',postalCode:'10001',countryCode:'US',residential:true,contact:{name:'Test Customer',phone:'+12125550102'}},weight:{pounds:2},dimensions:{length:12,width:9,height:4,unit:'IN'},packaging:'CUSTOM',declaredValueCents:null,signature:'none',contents:{description:'Cotton shirt',valueCents:2000,kind:'goods'},dutiesPayer:'recipient',pickupMethod:'dropoff',label:{format:'ZPL',widthInches:4,heightInches:6,dpi:203},carrierOptions:{rateIndicator:'SP',processingCategory:'MACHINABLE',destinationEntryFacilityType:'NONE',priceType:'CONTRACT',SKU:'DPXX0XXXXC00020'}};
}
function international(carrier='usps') {
  const item=shipment(carrier);item.destination.countryCode='CA';item.destination.countryName='Canada';item.destination.city='Toronto';item.destination.state='ON';item.destination.postalCode='M5V 2T6';
  if(carrier==='usps')item.serviceCode='PRIORITY_MAIL_INTERNATIONAL';
  item.customs={currency:'USD',reason:'SALE',invoiceNumber:'INV-001',aesItn:'NO EEI 30.37(a)',items:[{description:'Cotton shirt',hsCode:'610910',countryOfManufacture:'US',quantity:2,unitValueCents:1000,unitWeightPounds:0.75}]};
  return item;
}
const dhlResult=documents=>({shipmentTrackingNumber:'1234567890',documents:documents||[{imageFormat:'ZPL',typeCode:'label',content:zpl64}],shipmentCharges:[{currencyType:'BILLC',priceCurrency:'USD',price:41.89}]});
function uspsFetch(label,inspect=()=>{}) {
  return async(url,init)=>{
    inspect(url,init);
    if(url.endsWith('/oauth2/v3/token'))return json({access_token:'oauth-secret'});
    if(url.endsWith('/payments/v3/payment-authorization'))return json({paymentAuthorizationToken:'payment-secret'});
    return typeof label==='function'?label(url,init):json(label||{trackingNumber:'9205590006662202169556',postage:12.5,extraServices:[],fees:[],labelImage:zpl64});
  };
}

test('pure DHL and USPS validators surface carrier constraints before payment or network',()=>{
  assert.equal(validateDhl(shipment('dhl'),dhl,{now}),true);
  assert.equal(validateUsps(shipment(),usps),true);
  assert.throws(()=>validateDhl(shipment('dhl'),{...dhl,environment:'production'},{now}),error=>error.code==='LABEL_VALIDATION_REQUIRED');
  const badDhl=international('dhl');badDhl.customs.aesItn='long-exemption-statement-over-twenty';
  assert.throws(()=>validateDhl(badDhl,dhl,{now}),error=>error.code==='INVALID_CUSTOMS');
  const badUsps=international();badUsps.customs.invoiceNumber='this-invoice-number-is-too-long';
  assert.throws(()=>validateUsps(badUsps,usps),error=>error.code==='INVALID_CUSTOMS');
});

test('DHL creates original thermal label, never books pickup, and requests full billed rate',async()=>{
  let url,body;
  const result=await createDhl(shipment('dhl'),dhl,{now,fetchImpl:async(target,init)=>{url=target;body=JSON.parse(init.body);return json(dhlResult(),201);}});
  assert.equal(url,'https://express.api.dhl.com/mydhlapi/test/shipments');
  assert.deepEqual(body.pickup,{isRequested:false});assert.equal(body.getRateEstimates,true);
  assert.equal(body.outputImageProperties.encodingFormat,'zpl');assert.equal(body.outputImageProperties.printerDPI,200);
  assert.equal(body.outputImageProperties.imageOptions[0].templateName,'ECOM26_A6_002');
  assert.equal(body.outputImageProperties.allDocumentsInOneImage,false);
  assert.equal(body.customerDetails.receiverDetails.contactInformation.fullName,'Test Customer');
  assert.equal(result.trackingNumber,'1234567890');assert.equal(result.labels[0].dataBase64,zpl64);
  assert.equal(result.labels[0].templateWidthInches,105/25.4);
  assert.ok(result.warnings.some(warning=>warning.includes('not an exact A6')));
  assert.equal(result.carrierChargeCents,4189);
});

test('DHL production fails before charge until trusted manager printer validation policy is set',async()=>{
  let calls=0;
  const options={now,fetchImpl:async()=>{calls++;return json(dhlResult(),201);}};
  await assert.rejects(createDhl(shipment('dhl'),{...dhl,environment:'production'},options),error=>error instanceof CarrierError&&error.code==='LABEL_VALIDATION_REQUIRED');
  assert.equal(calls,0);
  await createDhl(shipment('dhl'),{...dhl,environment:'production'},{...options,dhl4x6Validated:true});
  assert.equal(calls,1);
});

test('DHL international sends accurate customs and preserves separate invoice PDF',async()=>{
  const item=international('dhl');item.declaredValueCents=25000;
  let body;
  const result=await createDhl(item,dhl,{now,fetchImpl:async(url,init)=>{body=JSON.parse(init.body);return json(dhlResult([{imageFormat:'ZPL',typeCode:'label',content:zpl64},{imageFormat:'PDF',typeCode:'invoice',content:pdf64}]),201);}});
  assert.equal(body.content.incoterm,'DAP');assert.equal(body.content.declaredValue,20);
  assert.equal(body.content.exportDeclaration.lineItems[0].weight.netValue,1.5);
  assert.equal(body.content.exportDeclaration.lineItems[0].price,10);
  assert.equal(body.content.exportDeclaration.lineItems[0].quantity.value,2);
  assert.equal(body.content.USFilingTypeValue,'NO EEI 30.37(a)');
  assert.deepEqual(body.valueAddedServices,[{serviceCode:'II',value:250,currency:'USD'}]);
  assert.deepEqual(result.documents,[{format:'PDF',dataBase64:pdf64,type:'invoice'}]);
});

test('DHL malformed or missing artifacts and network failures cannot trigger automatic repurchase',async()=>{
  for(const fetchImpl of [async()=>{throw new Error('api-secret');},async()=>json({error:'api-secret'},503),async()=>new Response('bad-json',{status:201}),async()=>json(dhlResult([{imageFormat:'PDF',typeCode:'label',content:pdf64}]),201)]) {
    await assert.rejects(createDhl(shipment('dhl'),dhl,{now,fetchImpl}),error=>error instanceof CarrierError&&error.code==='PURCHASE_UNKNOWN'&&!error.message.includes('api-secret'));
  }
  await assert.rejects(createDhl(international('dhl'),dhl,{now,fetchImpl:async()=>json(dhlResult(),201)}),error=>error.code==='PURCHASE_UNKNOWN'&&error.recovery.trackingNumber==='1234567890');
});

test('DHL rejects unsupported signature before network and never invents a cancel endpoint',async()=>{
  let count=0;
  await assert.rejects(createDhl({...shipment('dhl'),signature:'adult'},dhl,{now,fetchImpl:async()=>{count++;return json(dhlResult());}}),error=>error.code==='UNSUPPORTED_OPTIONS');
  assert.equal(count,0);
  await assert.rejects(voidDhl({trackingNumber:'1234567890'},dhl),error=>error instanceof CarrierError&&error.code==='VOID_UNSUPPORTED');
});

test('USPS authorizes EPS roles and uses exact quote ingredients and carrier ZPL203DPI',async()=>{
  const requests=[];
  const result=await createUsps(shipment(),usps,{fetchImpl:uspsFetch(null,(url,init)=>requests.push({url,body:JSON.parse(init.body),headers:init.headers}))});
  assert.equal(requests.length,3);
  assert.equal(requests[1].url,'https://apis-tem.usps.com/payments/v3/payment-authorization');
  assert.deepEqual(requests[1].body.roles.map(role=>role.roleName),['PAYER','LABEL_OWNER','RATE_HOLDER']);
  assert.ok(requests[1].body.roles.every(role=>role.accountType==='EPS'&&role.CRID===usps.crid&&role.manifestMID===usps.manifestMid));
  const create=requests[2];assert.equal(create.url,'https://apis-tem.usps.com/labels/v3/label');
  assert.equal(create.headers.Accept,'application/vnd.usps.labels+json');
  assert.equal(create.headers['X-Payment-Authorization-Token'],'payment-secret');
  assert.match(create.headers['X-Idempotency-Key'],/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/);
  assert.equal(create.body.imageInfo.imageType,'ZPL203DPI');assert.equal(create.body.imageInfo.labelType,'4X6LABEL');
  assert.equal(create.body.imageInfo.receiptOption,'NONE');assert.equal(create.body.packageDescription.rateIndicator,'SP');
  assert.equal(create.body.packageDescription.packageOptions.immediateManifest,false);
  assert.equal(result.labels[0].dataBase64,zpl64);assert.equal(result.carrierChargeCents,1250);
});

test('USPS domestic signature and coverage are explicit and missing shipping account data blocks purchase',async()=>{
  const item=shipment();item.signature='adult';item.declaredValueCents=75000;
  let body;
  const result=await createUsps(item,usps,{fetchImpl:uspsFetch({trackingNumber:'9205590006662202169556',postage:12.5,extraServices:[{name:'Adult signature',price:4},{name:'Insurance',price:6}],fees:[],labelImage:zpl64},(url,init)=>{if(url.endsWith('/label'))body=JSON.parse(init.body);})});
  assert.deepEqual(body.packageDescription.extraServices,[920,922,931]);
  assert.equal(body.packageDescription.packageOptions.packageValue,750);assert.equal(result.carrierChargeCents,2250);
  let called=false;
  await assert.rejects(createUsps(shipment(),{...usps,crid:''},{fetchImpl:async()=>{called=true;}}),error=>error.code==='SETUP_REQUIRED');
  assert.equal(called,false);
  await assert.rejects(createUsps({...shipment(),carrierOptions:null},usps),error=>error.code==='STALE_QUOTE');
});

test('USPS international retains all customs-form ZPL segments with actual ITN, values, and HS codes',async()=>{
  const item=international();item.label.dpi=300;
  const multi=Buffer.from(`${zpl}\n^XA^FDTEST CUSTOMS FIXTURE^FS^XZ`).toString('base64');
  let body;
  const result=await createUsps(item,usps,{fetchImpl:uspsFetch({internationalTrackingNumber:'EZ000012162US',postage:42.67,fees:[],extraServices:[],labelImage:multi},(url,init)=>{if(url.includes('/international-labels/'))body=JSON.parse(init.body);})});
  assert.equal(body.imageInfo.imageType,'ZPL300DPI');
  assert.equal(body.toAddress.countryISOAlpha2Code,'CA');assert.equal(body.customsForm.AESITN,'NO EEI 30.37(a)');
  assert.equal(body.customsForm.contents[0].itemTotalValue,20);assert.equal(body.customsForm.contents[0].itemTotalWeight,1.5);
  assert.equal(body.customsForm.contents[0].HSTariffNumber,'610910');assert.equal(body.packageDescription.prepayDutiesTaxesFees,false);
  assert.equal(result.labels[0].dataBase64,multi);
  const bad=international();delete bad.customs.aesItn;
  await assert.rejects(createUsps(bad,usps),error=>error.code==='INVALID_CUSTOMS');
});

test('USPS multipart fallback preserves a binary label and any separate carrier PDF',async()=>{
  const form=new FormData();
  form.append('labelMetadata',new Blob([JSON.stringify({trackingNumber:'9205590006662202169556',postage:12.5,fees:[],extraServices:[]})],{type:'application/json'}),'metadata.json');
  form.append('labelImage',new Blob([zpl],{type:'application/octet-stream'}),'label.zpl');
  form.append('customsDocument',new Blob([Buffer.from(pdf64,'base64')],{type:'application/pdf'}),'customs.pdf');
  const result=await createUsps(shipment(),usps,{fetchImpl:uspsFetch(()=>new Response(form))});
  assert.equal(result.labels[0].dataBase64,zpl64);assert.equal(result.documents[0].dataBase64,pdf64);
});

test('USPS separate fee ambiguity is visible and never substitutes the lower postage amount as full charge',async()=>{
  const result=await createUsps(shipment(),usps,{fetchImpl:uspsFetch({trackingNumber:'9205590006662202169556',postage:12.5,fees:[{name:'Oversize fee',price:4}],extraServices:[],labelImage:zpl64})});
  assert.equal(result.carrierChargeCents,null);assert.ok(result.warnings.some(message=>message.includes('unambiguous')));
});

test('USPS label POST is never retried and uncertain results become PURCHASE_UNKNOWN',async()=>{
  for(const outcome of [()=>{throw new Error('api-secret');},()=>json({error:'api-secret'},503),()=>new Response('not-json',{status:200,headers:{'Content-Type':'application/json'}}),()=>json({trackingNumber:'9205590006662202169556',labelImage:pdf64})]){
    let purchases=0;
    await assert.rejects(createUsps(shipment(),usps,{fetchImpl:uspsFetch((url,init)=>{purchases++;return outcome();})}),error=>error instanceof CarrierError&&error.code==='PURCHASE_UNKNOWN'&&!error.message.includes('api-secret'));
    assert.equal(purchases,1);
  }
  await assert.rejects(createUsps(shipment(),usps,{fetchImpl:uspsFetch(()=>json({error:'api-secret'},400))}),error=>error.code==='SHIPMENT_REJECTED'&&!error.message.includes('api-secret'));
});

test('USPS cannot silently buy a published quote using EPS account pricing',async()=>{
  for(const pricingType of ['RETAIL','COMMERCIAL']){
    let calls=0;
    const item=shipment();item.carrierOptions.priceType=pricingType;
    await assert.rejects(createUsps(item,{...usps,pricingType},{fetchImpl:async()=>{calls++;throw new Error('Must not contact USPS');}}),error=>error.code==='UNSUPPORTED_OPTIONS');
    assert.equal(calls,0);
  }
  const item=shipment();item.carrierOptions.priceType='COMMERCIAL';
  assert.throws(()=>validateUsps(item,usps),error=>error.code==='UNSUPPORTED_OPTIONS');
});

test('USPS void distinguishes confirmed cancellation from pending refund and rejects ambiguous status',async()=>{
  const record={trackingNumber:'9205590006662202169556'};
  const canceled=await voidUsps(record,usps,{fetchImpl:uspsFetch((url,init)=>{assert.equal(init.method,'DELETE');assert.equal(url,`https://apis-tem.usps.com/labels/v3/label/${record.trackingNumber}`);return json({trackingNumber:record.trackingNumber,status:'CANCELED'});})});
  assert.equal(canceled.status,'voided');assert.equal(canceled.refundConfirmed,false);
  const disputed=await voidUsps({trackingNumber:'EZ000012162US'},usps,{fetchImpl:uspsFetch((url)=>{assert.ok(url.includes('/international-labels/v3/international-label/'));return json({trackingNumber:'EZ000012162US',status:'DISPUTED',disputeId:'104660'});})});
  assert.equal(disputed.status,'refund_pending');assert.equal(disputed.refundConfirmed,false);assert.equal(disputed.disputeId,'104660');
  await assert.rejects(voidUsps(record,usps,{fetchImpl:uspsFetch({trackingNumber:record.trackingNumber,status:'OK'})}),error=>error.code==='VOID_UNKNOWN');
});
