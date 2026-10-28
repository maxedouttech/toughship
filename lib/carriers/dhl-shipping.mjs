import {CarrierError,requestJson,parseUsd} from './common.mjs';
import {assertLegacyPackaging,getShipmentPackages,totalPackageWeight,totalPackageValue} from '../packages.mjs';

const fail=(code,message)=>{throw new CarrierError(code,message);};
const MAX_BYTES=8*1024*1024;
function unknown(trackingNumber) {
  const error=new CarrierError('PURCHASE_UNKNOWN','DHL may have created this shipment. Do not create another label. Reconcile the saved job reference in MyDHL or contact DHL first.');
  if(trackingNumber)error.recovery={carrier:'dhl',trackingNumber,shipmentId:trackingNumber};
  return error;
}

function party(value) {
  const contact=value?.contact;
  if(!contact?.name || !contact.phone || !value.streetLines?.length || value.streetLines.length>3 || value.streetLines.some(line=>typeof line!=='string'||line.length>45) || !value.city || value.city.length>45)fail('INVALID_SHIPMENT','DHL labels need accurate names, phone numbers, street addresses of up to three 45-character lines, and city names of 45 characters or fewer.');
  const postalAddress={postalCode:value.postalCode||'',cityName:value.city,countryCode:value.countryCode,addressLine1:value.streetLines[0]};
  if(value.streetLines[1])postalAddress.addressLine2=value.streetLines[1];
  if(value.streetLines[2])postalAddress.addressLine3=value.streetLines[2];
  if(value.state)postalAddress.provinceCode=value.state;
  const contactInformation={fullName:contact.name,companyName:contact.company||contact.name,phone:contact.phone};
  if(contact.email)contactInformation.email=contact.email;
  return {postalAddress,contactInformation};
}

function plannedDate(shipment,options) {
  if(!shipment.origin.timeZone)fail('SETUP_REQUIRED','Choose the store time zone before creating a DHL shipment.');
  try {
    const format=new Intl.DateTimeFormat('en-CA',{timeZone:shipment.origin.timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',timeZoneName:'longOffset'});
    const parts=time=>Object.fromEntries(format.formatToParts(new Date(time)).map(part=>[part.type,part.value]));
    const now=(options.now||Date.now)(),today=parts(now),day=`${today.year}-${today.month}-${today.day}`;
    const local=parts(shipment.shipDate===day?now+30*60000:`${shipment.shipDate}T12:00:00Z`);
    if(shipment.shipDate===day&&`${local.year}-${local.month}-${local.day}`!==day)fail('INVALID_SHIPMENT','Select tomorrow as the DHL shipping date; today is too close to midnight.');
    const time=shipment.shipDate===day?`${local.hour}:${local.minute}:${local.second}`:'12:00:00';
    return `${shipment.shipDate}T${time}${local.timeZoneName==='GMT'?'GMT+00:00':local.timeZoneName}`;
  }catch(error){if(error instanceof CarrierError)throw error;fail('INVALID_SHIPMENT','Choose a valid store time zone and shipping date for DHL.');}
}

function makeRequest(shipment,credentials,options) {
  assertLegacyPackaging(shipment);
  const pieces=getShipmentPackages(shipment),insured=totalPackageValue(shipment)||0;
  if(!credentials||!['sandbox','production'].includes(credentials.environment)||!credentials.username||!credentials.password||!/^\d{9}$/.test(credentials.accountNumber||''))fail('SETUP_REQUIRED','Connect approved MyDHL Shipping API credentials and a nine-digit DHL shipping account.');
  if(credentials.environment==='production'&&options.dhl4x6Validated!==true)fail('LABEL_VALIDATION_REQUIRED','DHL uses an A6 carrier template. A manager must first test its full barcode and content fit on this printer and 4 × 6 inch stock, then enable the validated DHL printer policy. No DHL shipment was created.');
  if(shipment.label?.format!=='ZPL'||shipment.label.widthInches!==4||shipment.label.heightInches!==6||![203,300].includes(shipment.label.dpi))fail('UNSUPPORTED_LABEL','Choose ZPL and the printer’s actual DPI before requesting a DHL thermal label.');
  if(shipment.signature!=='none')fail('UNSUPPORTED_OPTIONS','This DHL signature option is not enabled for automatic shipment creation. Use MyDHL for this shipment.');
  if(insured>0&&shipment.contents?.kind==='documents')fail('UNSUPPORTED_OPTIONS','DHL protected documents require confirmation through MyDHL. No shipment was created.');
  if(!/^[A-Za-z0-9-]{1,30}$/.test(shipment.reference||'')||!/^\w{1,6}$/.test(shipment.serviceCode||''))fail('INVALID_SHIPMENT','Choose a DHL service from a fresh quote and use the saved job reference.');
  const international=shipment.destination.countryCode!=='US',goods=international&&shipment.contents.kind==='goods';
  if(international&&shipment.dutiesPayer!=='recipient')fail('UNSUPPORTED_OPTIONS','DHL automatic labels currently require recipient-paid duties and taxes.');
  const content={packages:pieces.map(piece=>({...(pieces.length>1?{referenceNumber:piece.sequenceNumber}:{}),weight:Math.ceil(piece.weight.pounds*1000)/1000,dimensions:{length:piece.dimensions.length,width:piece.dimensions.width,height:piece.dimensions.height}})),isCustomsDeclarable:goods,description:shipment.contents.description||'Documents',incoterm:'DAP',unitOfMeasurement:'imperial'};
  if(goods) {
    const customs=shipment.customs;
    if(!customs||customs.currency!=='USD'||!Array.isArray(customs.items)||!customs.items.length||customs.items.length>30||!customs.invoiceNumber||customs.invoiceNumber.length>35||!customs.aesItn||customs.aesItn.length>20)fail('INVALID_CUSTOMS','DHL international goods need accurate customs items, USD invoice details, and the actual AES ITN or exemption of 20 characters or fewer.');
    const reasons={SALE:'commercial_purpose_or_sale',GIFT:'gift',RETURN:'return',SAMPLE:'sample'};
    if(!reasons[customs.reason])fail('INVALID_CUSTOMS','Choose the accurate reason for exporting these DHL goods.');
    let total=0,totalWeight=0;
    const lineItems=customs.items.map((item,index)=>{
      if(!item.description||item.description.length>512||!Number.isInteger(item.quantity)||item.quantity<1||!Number.isSafeInteger(item.unitValueCents)||item.unitValueCents<=0||!Number.isFinite(item.unitWeightPounds)||item.unitWeightPounds<=0||!/^\d{6,14}$/.test(item.hsCode||'')||!/^[A-Z]{2}$/.test(item.countryOfManufacture||''))fail('INVALID_CUSTOMS','Each DHL customs item needs an accurate description, quantity, value, weight, HS code, and country of manufacture.');
      total+=item.unitValueCents*item.quantity;
      totalWeight+=item.unitWeightPounds*item.quantity;
      return {number:index+1,description:item.description,price:item.unitValueCents/100,quantity:{value:item.quantity,unitOfMeasurement:'PCS'},commodityCodes:[{typeCode:'outbound',value:item.hsCode}],manufacturerCountry:item.countryOfManufacture,weight:{netValue:Math.ceil(item.unitWeightPounds*item.quantity*1000)/1000},exportReasonType:reasons[customs.reason]};
    });
    if(!Number.isSafeInteger(total)||total<=0||total!==shipment.contents.valueCents||totalWeight>totalPackageWeight(shipment)+0.0001)fail('INVALID_CUSTOMS','Customs item values must match the shipment customs value, and their combined weight cannot exceed the combined packed box weight.');
    content.declaredValue=total/100;content.declaredValueCurrency='USD';content.USFilingTypeValue=customs.aesItn;
    content.exportDeclaration={lineItems,invoice:{number:customs.invoiceNumber,date:shipment.shipDate},exportReasonType:reasons[customs.reason],shipmentType:customs.reason==='SALE'?'commercial':'personal'};
  }
  const imageOptions=[{typeCode:'label',templateName:'ECOM26_A6_002'},{typeCode:'waybillDoc',templateName:'ARCH_6X4',isRequested:false}];
  if(goods)imageOptions.push({typeCode:'invoice',templateName:'COMMERCIAL_INVOICE_P_10',isRequested:true,invoiceType:shipment.customs.reason==='SALE'?'commercial':'proforma'});
  const payload={plannedShippingDateAndTime:plannedDate(shipment,options),pickup:{isRequested:false},productCode:shipment.serviceCode,accounts:[{typeCode:'shipper',number:credentials.accountNumber}],getRateEstimates:true,customerReferences:[{value:shipment.reference,typeCode:'CU'}],customerDetails:{shipperDetails:party(shipment.origin),receiverDetails:party(shipment.destination)},content,outputImageProperties:{printerDPI:shipment.label.dpi===203?200:300,encodingFormat:'zpl',imageOptions,splitTransportAndWaybillDocLabels:true,allDocumentsInOneImage:false,splitInvoiceAndReceipt:true}};
  if(pieces.length>1)payload.getAdditionalInformation=[{typeCode:'linkLabelsByPieces',isRequested:true}];
  if(insured>0)payload.valueAddedServices=[{serviceCode:'II',value:insured/100,currency:'USD'}];
  return payload;
}

function decode(value,tracking) {
  if(typeof value!=='string'||!/^[A-Za-z0-9+/\r\n]*={0,2}$/.test(value))throw unknown(tracking);
  const bytes=Buffer.from(value,'base64');if(!bytes.length||bytes.length>MAX_BYTES)throw unknown(tracking);
  return bytes;
}

export function validateShipment(shipment,credentials,options={}) {
  makeRequest(shipment,credentials,options);
  return true;
}

export async function createShipment(shipment,credentials,options={}) {
  validateShipment(shipment,credentials,options);
  const payload=makeRequest(shipment,credentials,options);
  if(options.signal?.aborted)fail('CANCELLED','The DHL shipment request was cancelled before it was sent.');
  const url=`https://express.api.dhl.com/mydhlapi${credentials.environment==='sandbox'?'/test':''}/shipments`;
  let result;
  try {result=await requestJson(url,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json','Message-Reference':shipment.reference,Authorization:`Basic ${Buffer.from(`${credentials.username}:${credentials.password}`).toString('base64')}`},body:JSON.stringify(payload)},{...options,maxResponseBytes:MAX_BYTES,timeoutMs:options.timeoutMs||30000});}
  catch(error){if(['NETWORK_ERROR','TIMEOUT','CANCELLED','INVALID_RESPONSE','CARRIER_UNAVAILABLE'].includes(error?.code))throw unknown();throw error;}
  const tracking=result?.shipmentTrackingNumber;
  if(typeof tracking!=='string'||!/^\d{10}$/.test(tracking))throw unknown();
  try {
    const expected=getShipmentPackages(shipment).length;
    const packages=[],seenSequences=new Set(),seenTracking=new Set();
    if(expected>1||Array.isArray(result.packages)&&result.packages.length){
      if(!Array.isArray(result.packages)||result.packages.length!==expected)throw unknown(tracking);
      for(const item of result.packages){
        const sequenceNumber=expected===1?(item?.referenceNumber??1):item?.referenceNumber;
        if(!Number.isInteger(sequenceNumber)||sequenceNumber<1||sequenceNumber>expected||seenSequences.has(sequenceNumber)||typeof item?.trackingNumber!=='string'||!/^[A-Z0-9]{1,40}$/.test(item.trackingNumber)||seenTracking.has(item.trackingNumber))throw unknown(tracking);
        seenSequences.add(sequenceNumber);seenTracking.add(item.trackingNumber);packages.push({sequenceNumber,trackingNumber:item.trackingNumber});
      }
      packages.sort((a,b)=>a.sequenceNumber-b.sequenceNumber);
    }else packages.push({sequenceNumber:1,trackingNumber:tracking});
    const rawDocuments=[...(Array.isArray(result.documents)?result.documents:[]),...(Array.isArray(result.packages)?result.packages.flatMap(item=>Array.isArray(item.documents)?item.documents:[]):[])];
    const labels=[],documents=[],seen=new Set();
    for(const document of rawDocuments) {
      const bytes=decode(document?.content,tracking),format=String(document.imageFormat).toUpperCase();
      const key=`${format}:${document.packageReferenceNumber??''}:${document.content}`;if(seen.has(key))continue;seen.add(key);
      if(format==='ZPL' && String(document.typeCode).toLowerCase()==='label') {
        const sequenceNumber=expected===1?(document.packageReferenceNumber??1):document.packageReferenceNumber;
        const parcel=packages.find(item=>item.sequenceNumber===sequenceNumber);
        if(!parcel)throw unknown(tracking);
        if(!bytes.includes(Buffer.from('^XA'))||!bytes.includes(Buffer.from('^XZ')))throw unknown(tracking);
        labels.push({format:'ZPL',dataBase64:bytes.toString('base64'),widthInches:4,heightInches:6,dpi:shipment.label.dpi,templateName:'ECOM26_A6_002',templateMedia:'A6 (105 × 148 mm); fit must be validated',templateWidthInches:105/25.4,templateHeightInches:148/25.4,packageSequenceNumber:sequenceNumber,trackingNumber:parcel.trackingNumber});
      } else if(format==='PDF'&&bytes.subarray(0,5).toString()==='%PDF-')documents.push({format:'PDF',dataBase64:bytes.toString('base64'),type:String(document.typeCode||'document')});
      else throw unknown(tracking); // Keep or reconcile every artifact; do not discard customs documents.
    }
    if(packages.some(parcel=>labels.filter(label=>label.packageSequenceNumber===parcel.sequenceNumber).length!==1))throw unknown(tracking);
    if(new Set(labels.map(label=>label.dataBase64)).size!==labels.length)throw unknown(tracking);
    labels.sort((a,b)=>a.packageSequenceNumber-b.packageSequenceNumber);
    const totals=(Array.isArray(result.shipmentCharges)?result.shipmentCharges:[]).filter(item=>item?.currencyType==='BILLC'&&item.priceCurrency==='USD');
    const cents=totals.length===1?parseUsd(totals[0].price):null;
    const carrierChargeCents=Number.isSafeInteger(cents)&&cents>0?cents:null;
    const warnings=['Original DHL A6 ZPL is unchanged. The listed 4 × 6 dimensions describe the target stock, not an exact A6 image size; physically validate the full label and all barcodes before production use.','No pickup was booked. Use the store’s existing scheduled pickup or carrier drop-off.'];
    if(carrierChargeCents===null)warnings.push('DHL did not return a complete USD billing amount. Reconcile the carrier account and final invoice.');
    if(goodsShipment(shipment)) {
      if(!documents.some(document=>document.type==='invoice'))throw unknown(tracking);
      warnings.push('Print and attach every returned customs invoice as required. The recipient is responsible for duties and taxes.');
    }
    if(result.warnings?.length)warnings.push('DHL returned a shipment notice. Review the shipment in MyDHL before handing over the package.');
    return {carrier:'dhl',trackingNumber:tracking,masterTrackingNumber:tracking,shipmentId:tracking,packageCount:expected,packages,labels,documents,carrierChargeCents,currency:'USD',warnings};
  }catch(error){if(error?.code==='PURCHASE_UNKNOWN')throw error;throw unknown(tracking);}
}

const goodsShipment=shipment=>shipment.destination.countryCode!=='US'&&shipment.contents.kind==='goods';

export async function voidShipment() {
  fail('VOID_UNSUPPORTED','The MyDHL REST API has no shipment-label cancellation operation. Check or cancel this shipment directly in MyDHL or with DHL support, and reconcile any charge separately. No pickup or shipment was canceled by ShipSimple.');
}
