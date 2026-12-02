import {CarrierError,requestJson,parseUsd} from './common.mjs';
import {resolveCachedOAuthToken} from './oauth-cache.mjs';
import {validateShippingInput,decodeCarrierBinary,unknownPurchase} from './fedex-shipping.mjs';
import {getShipmentPackages} from '../packages.mjs';
import {upsImageTo300Zpl} from '../ups-label-raster.mjs';
import {decodeImageToMonochromeBitmap,encodeMonochromePng} from '../label-raster.mjs';

const HOSTS={production:'https://onlinetools.ups.com',sandbox:'https://wwwcie.ups.com'};
const error=(code,message)=>new CarrierError(code,message);
function address(p){return {AddressLine:p.streetLines,City:p.city,...(p.state?{StateProvinceCode:p.state}:{}),...(p.postalCode?{PostalCode:p.postalCode}:{}),CountryCode:p.countryCode,...(p.residential?{ResidentialAddressIndicator:''}:{})};}
function party(p){return {Name:p.contact.company||p.contact.name,AttentionName:p.contact.name,Phone:{Number:p.contact.phone.replace(/\D/g,'')},...(p.contact.email?{EMailAddress:p.contact.email}:{}),Address:address(p)};}

function requestBody(s,c){
  const pieces=getShipmentPackages(s);
  const parcels=pieces.map(piece=>{
  const parcel={Description:s.contents?.description||'Package',Packaging:{Code:'02'},Dimensions:{UnitOfMeasurement:{Code:'IN'},Length:String(piece.dimensions.length),Width:String(piece.dimensions.width),Height:String(piece.dimensions.height)},PackageWeight:{UnitOfMeasurement:{Code:'LBS'},Weight:String(piece.weight.pounds)}};
  const serviceOptions={};
  if(piece.declaredValueCents!==null&&piece.declaredValueCents!==undefined)serviceOptions.DeclaredValue={CurrencyCode:'USD',MonetaryValue:(piece.declaredValueCents/100).toFixed(2)};
  if(s.signature!=='none')serviceOptions.DeliveryConfirmation={DCISType:s.signature==='adult'?'3':'2'};
  if(Object.keys(serviceOptions).length)parcel.PackageServiceOptions=serviceOptions;
  if(s.destination.countryCode==='US')parcel.ReferenceNumber=[{Value:pieces.length>1?`${s.reference}-${piece.sequenceNumber}`:s.reference}];
  return parcel;
  });
  const shipment={Description:s.contents?.description||'Package',Shipper:{...party(s.origin),ShipperNumber:c.accountNumber},ShipFrom:party(s.origin),ShipTo:party(s.destination),PaymentInformation:{ShipmentCharge:[{Type:'01',BillShipper:{AccountNumber:c.accountNumber}}]},Service:{Code:s.serviceCode},ShipmentRatingOptions:{NegotiatedRatesIndicator:''},ShipmentDate:s.shipDate.replaceAll('-',''),Package:parcels};
  // UPS reference placement differs for US/US versus international shipments.
  if(s.destination.countryCode!=='US')shipment.ReferenceNumber=[{Value:s.reference}];
  if(s.destination.countryCode!=='US'){
    if(s.contents.kind==='documents')shipment.DocumentsOnlyIndicator='';
    else{
      const products=s.customs.items.map((item,index)=>({Description:item.description.match(/.{1,35}/g),Unit:{Number:String(item.quantity),UnitOfMeasurement:{Code:'PCS'},Value:(item.unitValueCents/100).toFixed(2)},CommodityCode:item.hsCode,OriginCountryCode:item.countryOfManufacture,PartNumber:`${s.reference}-${index+1}`}));
      const forms={FormType:['01'],InvoiceNumber:s.customs.invoiceNumber,InvoiceDate:s.shipDate.replaceAll('-',''),ReasonForExport:s.customs.reason,CurrencyCode:'USD',Product:products,TermsOfShipment:'DAP',Contacts:{SoldTo:party(s.destination)}};
      if(s.customs.exportComplianceStatement)forms.DeclarationStatement=s.customs.exportComplianceStatement;
      shipment.ShipmentServiceOptions={InternationalForms:forms};
    }
  }
  const LabelSpecification=s.label.dpi===300||s.label.format==='PNG'?{LabelImageFormat:{Code:'GIF'},HTTPUserAgent:'Mozilla/4.5'}:{LabelImageFormat:{Code:'ZPL'},LabelStockSize:{Height:'6',Width:'4'}};
  return {ShipmentRequest:{Request:{RequestOption:'validate',SubVersion:'2409',TransactionReference:{CustomerContext:s.reference}},Shipment:shipment,LabelSpecification}};
}

async function authorize(credentials,options){
  const token=await resolveCachedOAuthToken(['ups',credentials.environment,credentials.clientId,credentials.clientSecret,credentials.accountNumber],()=>requestJson(`${HOSTS[credentials.environment]}/security/v1/oauth/token`,{method:'POST',headers:{Authorization:`Basic ${Buffer.from(`${credentials.clientId}:${credentials.clientSecret}`,'utf8').toString('base64')}`,'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json','x-merchant-id':credentials.accountNumber},body:'grant_type=client_credentials'},options),options);
  if(typeof token!=='string'||!token||/[\r\n]/.test(token))throw error('AUTH_FAILED','UPS could not authorize shipping access. No shipment request was sent.');
  return token;
}

export function validateShipment(shipment,credentials,options={}){
  validateShippingInput(shipment,credentials,'UPS');
  if(!/^\d{2,3}$/.test(shipment.serviceCode))throw error('UNSUPPORTED_OPTION','Choose a supported UPS parcel service before buying a label.');
  requestBody(shipment,credentials);
}

/** Exactly one billable carrier attempt; references are correlation, not idempotency keys. */
export async function createShipment(shipment,credentials,options={}){
  validateShipment(shipment,credentials,options);
  const body=requestBody(shipment,credentials);
  const token=await authorize(credentials,options);
  let response;
  try{response=await requestJson(`${HOSTS[credentials.environment]}/api/shipments/v2409/ship`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json',Accept:'application/json',transactionSrc:'ShipSimple',transId:shipment.reference},body:JSON.stringify(body)},{...options,maxResponseBytes:10_000_000});}
  catch{throw unknownPurchase('UPS');}
  const result=response?.ShipmentResponse?.ShipmentResults;
  const rawPackages=result?.PackageResults;
  const packages=Array.isArray(rawPackages)?rawPackages:rawPackages&&typeof rawPackages==='object'?[rawPackages]:[];
  const expected=getShipmentPackages(shipment).length;
  const tracking=packages[0]?.TrackingNumber;
  const shipmentId=result?.ShipmentIdentificationNumber;
  const isTracking=value=>typeof value==='string'&&/^1Z[A-Z0-9]{16}$/.test(value);
  const recovery=isTracking(tracking)?{carrier:'ups',trackingNumber:tracking,shipmentId:isTracking(shipmentId)?shipmentId:null}:undefined;
  if(response?.ShipmentResponse?.Response?.ResponseStatus?.Code!=='1'||!isTracking(tracking)||!isTracking(shipmentId)||packages.length!==expected)throw unknownPurchase('UPS',recovery);
  if(result.HighValueReport||(Array.isArray(result.ControlLogReceipt)?result.ControlLogReceipt.length:result.ControlLogReceipt))throw unknownPurchase('UPS',recovery);
  const labels=[],normalizedPackages=[],seenTracking=new Set();
  for(const [index,parcel] of packages.entries()){
    if(!isTracking(parcel?.TrackingNumber)||seenTracking.has(parcel.TrackingNumber)||(parcel.PackageSequenceNumber!==undefined&&parcel.PackageSequenceNumber!==index+1))throw unknownPurchase('UPS',recovery);
    let label;if(shipment.label.format==='PNG'){const original=parcel.ShippingLabel?.ImageFormat?.Code==='GIF'?decodeCarrierBinary(parcel.ShippingLabel.GraphicImage,'GIF'):null;if(!original)throw unknownPurchase('UPS',recovery);try{const bmp=decodeImageToMonochromeBitmap(Buffer.from(original,'base64'),{targetDpi:shipment.label.dpi});label={format:'PNG',dataBase64:encodeMonochromePng(bmp).toString('base64'),widthInches:4,heightInches:6,dpi:shipment.label.dpi};}catch{throw unknownPurchase('UPS',recovery);}}
    else if(shipment.label.dpi===300){const original=parcel.ShippingLabel?.ImageFormat?.Code==='GIF'?decodeCarrierBinary(parcel.ShippingLabel.GraphicImage,'GIF'):null;if(!original)throw unknownPurchase('UPS',recovery);try{label=upsImageTo300Zpl(Buffer.from(original,'base64'),'GIF');}catch{throw unknownPurchase('UPS',recovery);}}
    else{const encoded=parcel.ShippingLabel?.ImageFormat?.Code==='ZPL'?decodeCarrierBinary(parcel.ShippingLabel.GraphicImage,'ZPL'):null;if(!encoded)throw unknownPurchase('UPS',recovery);label={format:'ZPL',dataBase64:encoded,widthInches:4,heightInches:6,dpi:203};}
    seenTracking.add(parcel.TrackingNumber);
    normalizedPackages.push({sequenceNumber:index+1,trackingNumber:parcel.TrackingNumber});
    labels.push({...label,packageSequenceNumber:index+1,trackingNumber:parcel.TrackingNumber});
  }
  recovery.packages=normalizedPackages;
  if(new Set(labels.map(label=>label.dataBase64)).size!==labels.length)throw unknownPurchase('UPS',recovery);
  const documents=[];
  const form=result.Form?.Image;
  if(form){
    const pdf=form.ImageFormat?.Code==='PDF'?decodeCarrierBinary(form.GraphicImage,'PDF'):null;
    if(!pdf)throw unknownPurchase('UPS',recovery);
    documents.push({format:'PDF',dataBase64:pdf,type:'commercial_invoice'});
  }
  if(shipment.destination.countryCode!=='US'&&shipment.contents.kind==='goods'&&!documents.length)throw unknownPurchase('UPS',recovery);
  const negotiated=result.NegotiatedRateCharges?.TotalCharge;
  const total=negotiated??result.ShipmentCharges?.TotalCharges;
  const cents=total?.CurrencyCode==='USD'?parseUsd(total.MonetaryValue):null;
  const warnings=['UPS accepted this shipping transaction. Final invoice adjustments can still apply. A printed label does not confirm carrier pickup.'];
  if(shipment.label.dpi===300)warnings.push('The UPS original image is saved unchanged. Its checked black-and-white image is prepared for 4 × 6 stock at 300 DPI without smoothing; only a completely blank optional tail is omitted. Inspect the complete physical label and scan its barcode before handing over the package.');
  if(!negotiated)warnings.push('UPS returned published charges instead of a negotiated charge. Review the amount in the carrier account.');
  if(cents===null)warnings.push('UPS did not return a confirmed USD shipping charge. Check the carrier account for final billing.');
  if(response.ShipmentResponse.Response.Alert?.length)warnings.push('UPS returned shipment notices. Review this shipment on the carrier website before handing it over.');
  if(shipment.destination.countryCode!=='US')warnings.push('Recipient pays import duties and taxes under DAP/default receiver billing. The shipper may remain liable if the recipient does not pay. Review and print required customs documents.');
  if(expected>1)warnings.push('UPS labels are kept in the carrier response order. Match each original label and its printed package weight/reference to the correct box before attaching it.');
  return {carrier:'ups',trackingNumber:tracking,masterTrackingNumber:shipmentId,shipmentId,packageCount:expected,packages:normalizedPackages,labels,documents,carrierChargeCents:cents,currency:'USD',warnings};
}

export async function voidShipment(record,credentials,options={}){
  if(record?.carrier!=='ups'||!/^1Z[A-Z0-9]{16}$/.test(record?.shipmentId||''))throw error('INVALID_SHIPMENT','A saved UPS shipment identification number is required to request a void.');
  if(!credentials||!Object.hasOwn(HOSTS,credentials.environment)||!['clientId','clientSecret','accountNumber'].every(key=>typeof credentials[key]==='string'&&credentials[key]&&!/[\r\n]/.test(credentials[key])))throw error('INVALID_CREDENTIALS','Use the UPS account credentials that created this shipment.');
  const token=await authorize(credentials,options);
  let response;
  try{response=await requestJson(`${HOSTS[credentials.environment]}/api/shipments/v2409/void/cancel/${encodeURIComponent(record.shipmentId)}`,{method:'DELETE',headers:{Authorization:`Bearer ${token}`,Accept:'application/json',transactionSrc:'ShipSimple'}},options);}
  catch{throw error('VOID_UNKNOWN','UPS void outcome needs checking. Check the tracking number on the carrier account before another void attempt. No refund is promised.');}
  const result=response?.VoidShipmentResponse;
  if(result?.Response?.ResponseStatus?.Code!=='1'||result?.SummaryResult?.Status?.Code!=='1')throw error('VOID_REJECTED','UPS did not confirm the shipment void. Check its carrier status and void eligibility.');
  return {status:'voided',warnings:['UPS confirmed the shipment void. This does not promise a refund; confirm billing adjustments with UPS.']};
}
