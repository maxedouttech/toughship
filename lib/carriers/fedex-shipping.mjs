import {CarrierError, requestJson, parseUsd} from './common.mjs';

const HOSTS={production:'https://apis.fedex.com',sandbox:'https://apis-sandbox.fedex.com'};
const MAX_DOCUMENT_BYTES=7_000_000;
const error=(code,message)=>new CarrierError(code,message);
const ascii=value=>typeof value==='string'&&value.trim()&&!/[^\x20-\x7e]/.test(value);
const positive=value=>typeof value==='number'&&Number.isFinite(value)&&value>0;

// Shared by these two single-parcel adapters. Input is already server-owned, but
// validate again before making a transaction that may bill the carrier account.
export function validateShippingInput(shipment,credentials,carrier){
  if(!credentials||!['production','sandbox'].includes(credentials.environment)
    ||!['clientId','clientSecret','accountNumber'].every(key=>ascii(credentials[key])&&credentials[key].length<=4096))
    throw error('INVALID_CREDENTIALS',`Complete the ${carrier} shipping API credentials and linked account first.`);
  if(shipment?.origin?.countryCode!=='US'||!/^[A-Z]{2}$/.test(shipment?.destination?.countryCode||'')
    ||!/^[A-Z0-9_]{1,80}$/.test(shipment?.serviceCode||'')||!/^\d{4}-\d{2}-\d{2}$/.test(shipment?.shipDate||'')
    ||shipment.packaging!=='CUSTOM'||shipment.dimensions?.unit!=='IN'
    ||![shipment.weight?.pounds,shipment.dimensions?.length,shipment.dimensions?.width,shipment.dimensions?.height].every(positive)
    ||!['dropoff','scheduled'].includes(shipment.pickupMethod)||!['none','signature','adult'].includes(shipment.signature))
    throw error('INVALID_SHIPMENT','Review the selected service, shipping date, weight, dimensions and package options before buying a label.');
  if(!/^[A-Za-z0-9_-]{1,30}$/.test(shipment.reference||''))throw error('INVALID_SHIPMENT','A saved shipping job reference is required before buying a label.');
  if(shipment.carrierOptions&&Object.keys(shipment.carrierOptions).length)throw error('UNSUPPORTED_OPTION','This selected service includes carrier options that cannot be preserved by this shipping adapter. Complete this shipment on the carrier website.');
  if(shipment.label?.format!=='ZPL'||shipment.label.widthInches!==4||shipment.label.heightInches!==6||![203,300].includes(shipment.label.dpi))
    throw error('UNSUPPORTED_OPTION','Select a 4 by 6 inch Zebra ZPL label at the actual printer resolution.');
  if(carrier==='UPS'&&shipment.label.dpi!==203)throw error('UNSUPPORTED_OPTION','The UPS Shipping API integration supports 203 DPI ZPL only. Use a 203 DPI printer or the UPS website for a 300 DPI printer.');
  if(shipment.declaredValueCents!==null&&shipment.declaredValueCents!==undefined&&(!Number.isSafeInteger(shipment.declaredValueCents)||shipment.declaredValueCents<0))
    throw error('INVALID_SHIPMENT','Enter a valid declared value before buying a label.');
  if(carrier==='UPS'&&shipment.declaredValueCents>=99900)
    throw error('UNSUPPORTED_OPTION','Complete UPS shipments with a declared value of $999 or more on the UPS website so the required high-value handoff paperwork is produced. The declared value will not be reduced or omitted.');
  for(const party of [shipment.origin,shipment.destination]){
    if(!Array.isArray(party.streetLines)||party.streetLines.length<1||party.streetLines.length>3||!party.streetLines.every(line=>ascii(line)&&line.length<=(carrier==='UPS'?35:100))
      ||!ascii(party.city)||!ascii(party.contact?.name)||!ascii(party.contact?.phone)
      ||(carrier==='UPS'&&party.contact.name.length>35)||party.contact.name.length>70
      ||(party.contact.company&&(!ascii(party.contact.company)||party.contact.company.length>35))
      ||!/^\+?[\d ()-]{7,25}$/.test(party.contact.phone)
      ||(party.contact.email&&(!ascii(party.contact.email)||!/^\S+@\S+\.\S+$/.test(party.contact.email))))
      throw error('INVALID_SHIPMENT',`${carrier} needs full street addresses, contact names and valid phone numbers. Keep address lines within ${carrier==='UPS'?'35':'100'} characters and use the carrier website for non-ASCII text.`);
  }
  if(shipment.destination.countryCode!=='US'){
    if(shipment.dutiesPayer!=='recipient'||!['goods','documents'].includes(shipment.contents?.kind)||!ascii(shipment.contents.description)||!Number.isSafeInteger(shipment.contents.valueCents)||shipment.contents.valueCents<0)
      throw error('INVALID_CUSTOMS','Confirm the actual contents and recipient-paid import duties before buying an international label.');
    if(carrier==='UPS'&&shipment.contents.kind==='documents'&&(shipment.customs?.aesItn||shipment.customs?.exportComplianceStatement))
      throw error('UNSUPPORTED_OPTION','UPS document shipments with an export statement or AES filing must be completed on the UPS website. Those supplied requirements cannot be dropped.');
    if(carrier==='FedEx'&&shipment.customs?.aesItn&&shipment.customs.aesItn!==shipment.customs.exportComplianceStatement)
      throw error('INVALID_CUSTOMS','For FedEx, enter the actual ITN or FTR exemption in the export statement field. Remove a conflicting separate AES entry before continuing.');
    if(carrier==='FedEx'&&shipment.declaredValueCents>shipment.contents.valueCents)
      throw error('INVALID_CUSTOMS','FedEx international declared value cannot exceed the actual customs value. Correct the values and find fresh rates before payment.');
    if(shipment.contents.kind==='goods'){
      const c=shipment.customs;
      if(!c||c.currency!=='USD'||!['SALE','GIFT','RETURN','SAMPLE'].includes(c.reason)||!ascii(c.invoiceNumber)||c.invoiceNumber.length>30
        ||!Array.isArray(c.items)||c.items.length<1||c.items.length>50)
        throw error('INVALID_CUSTOMS','International goods need an invoice number, export reason and itemized customs declaration.');
      let total=0,weight=0;
      for(const item of c.items){
        if(!ascii(item.description)||item.description.length>105||!/^\d{6,12}$/.test(item.hsCode||'')||!/^[A-Z]{2}$/.test(item.countryOfManufacture||'')
          ||!Number.isSafeInteger(item.quantity)||item.quantity<1||item.quantity>9999||!Number.isSafeInteger(item.unitValueCents)||item.unitValueCents<=0||!positive(item.unitWeightPounds))
          throw error('INVALID_CUSTOMS','Each customs item needs an accurate description, HS code, manufacture country, quantity, unit value and unit weight.');
        total+=item.quantity*item.unitValueCents;weight+=item.quantity*item.unitWeightPounds;
      }
      if(!Number.isSafeInteger(total)||total!==shipment.contents.valueCents||weight>shipment.weight.pounds+0.0001)
        throw error('INVALID_CUSTOMS','Customs item values must match the quoted customs value, and item weight cannot exceed packed weight. Find fresh rates after changing these details.');
      if(carrier==='FedEx'&&(!ascii(c.exportComplianceStatement)||c.exportComplianceStatement.length>80))
        throw error('INVALID_CUSTOMS','FedEx international goods need the actual AES ITN or verified FTR exemption statement. No exemption is assumed.');
      if(carrier==='UPS'&&(!shipment.origin.contact.email||!shipment.destination.contact.email))
        throw error('INVALID_CUSTOMS','UPS international goods require sender and recipient email addresses for customs communication.');
      if(carrier==='UPS'&&c.aesItn)throw error('UNSUPPORTED_OPTION','UPS shipments requiring AES/EEI filing must be completed on the UPS website. The supplied ITN will not be dropped or treated as a completed filing.');
    }
  }
}

export function decodeCarrierBinary(value,format){
  if(typeof value!=='string')return null;
  const compact=value.replace(/[\r\n\t ]/g,'');
  if(!compact||compact.length>MAX_DOCUMENT_BYTES*4/3+4||compact.length%4||!/^[A-Za-z0-9+/]*={0,2}$/.test(compact))return null;
  const data=Buffer.from(compact,'base64');
  if(data.length>MAX_DOCUMENT_BYTES||data.toString('base64')!==compact)return null;
  if(format==='ZPL'&&(!data.includes(Buffer.from('^XA'))||!data.includes(Buffer.from('^XZ'))))return null;
  if(format==='PDF'&&!data.subarray(0,5).equals(Buffer.from('%PDF-')))return null;
  return data.toString('base64');
}

export function unknownPurchase(carrier,recovery){
  const result=error('PURCHASE_UNKNOWN',`${carrier} shipment outcome needs checking. The account may have been charged. Do not buy again; reconcile this job with the carrier first.`);
  if(recovery)result.recovery=recovery;
  return result;
}

function address(p){return {streetLines:p.streetLines,city:p.city,...(p.state?{stateOrProvinceCode:p.state}:{}),...(p.postalCode?{postalCode:p.postalCode}:{}),countryCode:p.countryCode,residential:p.residential===true};}
function contact(p){return {personName:p.contact.name,phoneNumber:p.contact.phone.replace(/[^\d+]/g,''),...(p.contact.company?{companyName:p.contact.company}:{}),...(p.contact.email?{emailAddress:p.contact.email}:{})};}
function party(p){return {address:address(p),contact:contact(p)};}

function requestBody(s,c){
  const parcel={sequenceNumber:1,groupPackageCount:1,weight:{units:'LB',value:s.weight.pounds},dimensions:{length:Math.ceil(s.dimensions.length),width:Math.ceil(s.dimensions.width),height:Math.ceil(s.dimensions.height),units:'IN'},customerReferences:[{customerReferenceType:'CUSTOMER_REFERENCE',value:s.reference}]};
  if(s.destination.countryCode==='CA')parcel.subPackagingType='CARTON';
  if(s.declaredValueCents!==null&&s.declaredValueCents!==undefined)parcel.declaredValue={currency:'USD',amount:s.declaredValueCents/100};
  if(s.signature!=='none')parcel.packageSpecialServices={specialServiceTypes:['SIGNATURE_OPTION'],signatureOptionType:s.signature==='adult'?'ADULT':'DIRECT'};
  const requestedShipment={shipDatestamp:s.shipDate,shipper:party(s.origin),recipients:[party(s.destination)],pickupType:s.pickupMethod==='scheduled'?'USE_SCHEDULED_PICKUP':'DROPOFF_AT_FEDEX_LOCATION',serviceType:s.serviceCode,packagingType:'YOUR_PACKAGING',shippingChargesPayment:{paymentType:'SENDER'},totalWeight:s.weight.pounds,totalPackageCount:1,rateRequestType:['ACCOUNT'],labelSpecification:{labelFormatType:'COMMON2D',imageType:'ZPLII',labelStockType:'STOCK_4X6',resolution:s.label.dpi,labelPrintingOrientation:'TOP_EDGE_OF_TEXT_FIRST'},requestedPackageLineItems:[parcel]};
  if(s.destination.countryCode!=='US'){
    const goods=s.contents.kind==='goods';
    const commodities=goods?s.customs.items.map(item=>({description:item.description,harmonizedCode:item.hsCode,countryOfManufacture:item.countryOfManufacture,quantity:item.quantity,quantityUnits:'PCS',numberOfPieces:1,unitPrice:{currency:'USD',amount:item.unitValueCents/100},customsValue:{currency:'USD',amount:item.unitValueCents*item.quantity/100},weight:{units:'LB',value:item.unitWeightPounds*item.quantity}})):[{description:s.contents.description,quantity:1,quantityUnits:'PCS',numberOfPieces:1,customsValue:{currency:'USD',amount:(s.contents.valueCents||0)/100},weight:{units:'LB',value:s.weight.pounds}}];
    requestedShipment.customsClearanceDetail={isDocumentOnly:!goods,dutiesPayment:{paymentType:'RECIPIENT',payor:{responsibleParty:party(s.destination)}},commodities,totalCustomsValue:{currency:'USD',amount:s.contents.valueCents/100},commercialInvoice:{originatorName:s.origin.contact.name,...(goods?{shipmentPurpose:{SALE:'SOLD',GIFT:'GIFT',RETURN:'NOT_SOLD',SAMPLE:'SAMPLE'}[s.customs.reason],comments:[`Export purpose: ${s.customs.reason}`],customerReferences:[{customerReferenceType:'INVOICE_NUMBER',value:s.customs.invoiceNumber}]}:{})}};
    if(goods){
      requestedShipment.customsClearanceDetail.exportDetail={exportComplianceStatement:s.customs.exportComplianceStatement};
      requestedShipment.shippingDocumentSpecification={shippingDocumentTypes:['COMMERCIAL_INVOICE'],commercialInvoiceDetail:{documentFormat:{stockType:'PAPER_LETTER',docType:'PDF',locale:'en_US',dispositions:[{dispositionType:'RETURNED'}]}}};
    }
    if(!goods&&s.customs?.exportComplianceStatement)requestedShipment.customsClearanceDetail.exportDetail={exportComplianceStatement:s.customs.exportComplianceStatement};
  }
  return {labelResponseOptions:'LABEL',shipAction:'CONFIRM',processingOptionType:'SYNCHRONOUS_ONLY',accountNumber:{value:c.accountNumber},requestedShipment};
}

async function authorize(credentials,options){
  const auth=await requestJson(`${HOSTS[credentials.environment]}/oauth/token`,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:new URLSearchParams({grant_type:'client_credentials',client_id:credentials.clientId,client_secret:credentials.clientSecret}).toString()},options);
  if(typeof auth?.access_token!=='string'||!auth.access_token||/[\r\n]/.test(auth.access_token))throw error('AUTH_FAILED','FedEx could not authorize shipping access. No shipment request was sent.');
  return auth.access_token;
}

export function validateShipment(shipment,credentials,options={}){
  validateShippingInput(shipment,credentials,'FedEx');
  requestBody(shipment,credentials);
}

/** One carrier purchase attempt only. The caller must journal and confirm payment first. */
export async function createShipment(shipment,credentials,options={}){
  validateShipment(shipment,credentials,options);
  const body=requestBody(shipment,credentials);
  const token=await authorize(credentials,options);
  let response;
  try{response=await requestJson(`${HOSTS[credentials.environment]}/ship/v1/shipments`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json',Accept:'application/json','x-customer-transaction-id':shipment.reference},body:JSON.stringify(body)},{...options,maxResponseBytes:10_000_000});}
  catch{throw unknownPurchase('FedEx');}
  const transactions=response?.output?.transactionShipments;
  const tx=Array.isArray(transactions)&&transactions.length===1?transactions[0]:null;
  const pieces=tx?.pieceResponses;
  const piece=Array.isArray(pieces)&&pieces.length===1?pieces[0]:null;
  const tracking=piece?.trackingNumber??tx?.masterTrackingNumber;
  const validTracking=typeof tracking==='string'&&/^\d{12,34}$/.test(tracking);
  const recovery=validTracking?{carrier:'fedex',trackingNumber:tracking,shipmentId:tx?.masterTrackingNumber||tracking}:undefined;
  if(!tx||!piece||!validTracking||response.errors?.length||tx.serviceType!==shipment.serviceCode||(tx.shipDatestamp&&tx.shipDatestamp!==shipment.shipDate))throw unknownPurchase('FedEx',recovery);
  if((piece.packageDocuments!==undefined&&!Array.isArray(piece.packageDocuments))||(tx.shipmentDocuments!==undefined&&!Array.isArray(tx.shipmentDocuments)))throw unknownPurchase('FedEx',recovery);
  const labels=[],documents=[];
  for(const doc of [...(piece.packageDocuments||[]),...(tx.shipmentDocuments||[])]){
    if(doc.contentType==='LABEL'){
      if(doc.trackingNumber&&doc.trackingNumber!==tracking)throw unknownPurchase('FedEx',recovery);
      const data=doc.docType==='ZPLII'?decodeCarrierBinary(doc.encodedLabel,'ZPL'):null;
      if(!data)throw unknownPurchase('FedEx',recovery);
      labels.push({format:'ZPL',dataBase64:data,widthInches:4,heightInches:6,dpi:shipment.label.dpi});
    }else if(doc.docType==='PDF'&&doc.encodedLabel){
      const data=decodeCarrierBinary(doc.encodedLabel,'PDF');
      if(!data)throw unknownPurchase('FedEx',recovery);
      documents.push({format:'PDF',dataBase64:data,type:doc.contentType==='COMMERCIAL_INVOICE'?'commercial_invoice':'carrier_document'});
    }
  }
  if(!labels.length||(shipment.destination.countryCode!=='US'&&shipment.contents.kind==='goods'&&!documents.some(doc=>doc.type==='commercial_invoice')))throw unknownPurchase('FedEx',recovery);
  const rating=tx.completedShipmentDetail?.shipmentRating;
  const ratingDetails=Array.isArray(rating?.shipmentRateDetails)?rating.shipmentRateDetails:[];
  const actual=ratingDetails.find(rate=>rate.rateType===rating.actualRateType)
    ??ratingDetails.find(rate=>['PAYOR_ACCOUNT_SHIPMENT','RATED_ACCOUNT_SHIPMENT','ACCOUNT'].includes(rate.rateType));
  const cents=actual?.currency==='USD'?parseUsd(actual.totalNetCharge):null;
  const warnings=['Carrier creation accepted. Final invoice adjustments can still apply. A printed label does not confirm carrier pickup.'];
  if(cents===null)warnings.push('FedEx did not return a confirmed USD shipping charge. Check the carrier account for final billing.');
  if(response.output.alerts?.length||tx.alerts?.length)warnings.push('FedEx returned shipment notices. Review the shipment on the carrier website before handing it over.');
  if(shipment.destination.countryCode!=='US')warnings.push('Recipient import duties, taxes and clearance fees may be additional. Print and review every required customs document.');
  return {carrier:'fedex',trackingNumber:tracking,shipmentId:recovery.shipmentId,labels,documents,carrierChargeCents:cents,currency:'USD',warnings};
}

export async function voidShipment(record,credentials,options={}){
  if(record?.carrier!=='fedex'||!/^\d{12,34}$/.test(record?.trackingNumber||''))throw error('INVALID_SHIPMENT','A saved FedEx tracking number is required to request cancellation.');
  if(!credentials||!Object.hasOwn(HOSTS,credentials.environment)||!['clientId','clientSecret','accountNumber'].every(key=>ascii(credentials[key])))throw error('INVALID_CREDENTIALS','Use the FedEx account credentials that created this shipment.');
  const token=await authorize(credentials,options);
  let response;
  try{response=await requestJson(`${HOSTS[credentials.environment]}/ship/v1/shipments/cancel`,{method:'PUT',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({accountNumber:{value:credentials.accountNumber},trackingNumber:record.trackingNumber,deletionControl:'DELETE_ALL_PACKAGES',senderCountryCode:'US',emailShipment:false})},options);}
  catch{throw error('VOID_UNKNOWN','FedEx cancellation outcome needs checking. Check this tracking number on the carrier account before requesting another cancellation. No refund is promised.');}
  if(response?.output?.cancelledShipment!==true)throw error('VOID_REJECTED','FedEx did not confirm cancellation. Check carrier status and cancellation eligibility.');
  return {status:'voided',warnings:['FedEx confirmed shipment cancellation. This does not promise a refund; confirm billing adjustments with FedEx.']};
}
