import {createHash} from 'node:crypto';
import {CarrierError,requestJson,parseUsd} from './common.mjs';
import {resolveCachedOAuthToken} from './oauth-cache.mjs';
import {assertLegacyPackaging,getShipmentPackages} from '../packages.mjs';

const MAX_BYTES=8*1024*1024;
const DOMESTIC=new Set(['USPS_GROUND_ADVANTAGE','PRIORITY_MAIL','PRIORITY_MAIL_EXPRESS']);
const INTERNATIONAL=new Set(['FIRST-CLASS_PACKAGE_INTERNATIONAL_SERVICE','PRIORITY_MAIL_INTERNATIONAL','PRIORITY_MAIL_EXPRESS_INTERNATIONAL']);
const fail=(code,message)=>{throw new CarrierError(code,message);};
const unknown=trackingNumber=>{const error=new CarrierError('PURCHASE_UNKNOWN','USPS may have created or charged a label. Do not buy again. Check this job reference in USPS and reconcile the result first.');if(trackingNumber)error.recovery={carrier:'usps',trackingNumber,shipmentId:trackingNumber};return error;};
const baseUrl=credentials=>`https://${credentials.environment==='sandbox'?'apis-tem':'apis'}.usps.com`;

function validateCredentials(credentials) {
  if(!credentials || !['sandbox','production'].includes(credentials.environment) || !credentials.clientId || !credentials.clientSecret || !/^\d{2,18}$/.test(credentials.crid || '') || !/^(\d{6}|\d{9})$/.test(credentials.mid || '') || !/^(\d{6}|\d{9})$/.test(credentials.manifestMid || '') || !/^\d+$/.test(credentials.accountNumber || '')) fail('SETUP_REQUIRED','USPS label creation needs approved Labels and Payments API access, CRID, MID, manifest MID, and a funded EPS account in Store setup.');
}

async function authorize(credentials,options) {
  validateCredentials(credentials);
  const base=baseUrl(credentials);
  const accessToken=await resolveCachedOAuthToken(['usps',credentials.environment,credentials.clientId,credentials.clientSecret],()=>requestJson(`${base}/oauth2/v3/token`,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({client_id:credentials.clientId,client_secret:credentials.clientSecret,grant_type:'client_credentials'})},options),options);
  if(typeof accessToken!=='string' || !accessToken || /[\r\n]/.test(accessToken)) fail('AUTH_FAILED','USPS did not authorize the API connection. Check approved Labels and Payments access.');
  const roles=['PAYER','LABEL_OWNER',...(credentials.pricingType==='CONTRACT'?['RATE_HOLDER']:[])].map(roleName=>({roleName,CRID:credentials.crid,MID:credentials.mid,manifestMID:credentials.manifestMid,accountType:'EPS',accountNumber:credentials.accountNumber}));
  const payment=await requestJson(`${base}/payments/v3/payment-authorization`,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json',Authorization:`Bearer ${accessToken}`},body:JSON.stringify({roles})},options);
  if(typeof payment?.paymentAuthorizationToken!=='string' || !payment.paymentAuthorizationToken || /[\r\n]/.test(payment.paymentAuthorizationToken)) fail('AUTH_FAILED','USPS did not authorize the EPS payment account for this label. Check account enrollment and roles.');
  return {Authorization:`Bearer ${accessToken}`,'X-Payment-Authorization-Token':payment.paymentAuthorizationToken};
}

function nameParts(contact) {
  const text=contact?.name?.trim();
  if(!text || text.length>100) fail('INVALID_SHIPMENT','Enter an accurate recipient and sender contact name for USPS.');
  const split=text.indexOf(' ');
  // USPS permits a firm name instead of separate first/last fields, including single names.
  if(split<0) return {firm:contact.company || text};
  const result={firstName:text.slice(0,split),lastName:text.slice(split+1)};
  if(result.firstName.length>50 || result.lastName.length>50 || (contact.company?.length||0)>50) fail('INVALID_SHIPMENT','Shorten the USPS contact name to fit the carrier contact fields.');
  if(contact.company)result.firm=contact.company;
  return result;
}

function address(value,international=false) {
  if(!value?.streetLines?.[0] || value.streetLines.length>2 || value.streetLines.some(line=>typeof line!=='string'||line.length>50) || !value.city || value.city.length>28) fail('INVALID_SHIPMENT','USPS labels need street addresses with at most two 50-character lines and a city of 28 characters or fewer.');
  const result={...nameParts(value.contact),streetAddress:value.streetLines[0],city:value.city};
  if(value.streetLines[1])result.secondaryAddress=value.streetLines[1];
  const phone=value.contact?.phone?.replace(/[ ()-]/g,'');
  if(!phone || !/^\+?[0-9]{6,15}$/.test(phone)) fail('INVALID_SHIPMENT','Enter valid sender and recipient phone numbers, including the country code for international addresses.');
  result.phone=phone;
  if(value.contact.email)result.email=value.contact.email;
  if(international) {
    Object.assign(result,{countryISOAlpha2Code:value.countryCode,country:value.countryName || new Intl.DisplayNames(['en'],{type:'region'}).of(value.countryCode),postalCode:value.postalCode || ''});
    if(value.state)result.province=value.state;
  } else {
    if(!/^\d{5}(-\d{4})?$/.test(value.postalCode||'') || !/^[A-Z]{2}$/.test(value.state||''))fail('INVALID_SHIPMENT','USPS needs a valid ZIP code and state for each US address.');
    result.ZIPCode=value.postalCode.slice(0,5);result.state=value.state;
    if(value.postalCode.length>5)result.ZIPPlus4=value.postalCode.slice(6);
  }
  return result;
}

function extras(shipment,international) {
  const result=[];
  const express=shipment.serviceCode==='PRIORITY_MAIL_EXPRESS';
  if(!international) {
    result.push(express?986:920);
    if(shipment.signature==='signature') result.push(express?981:921);
    if(shipment.signature==='adult')result.push(922);
  }
  if(shipment.declaredValueCents>0)result.push(!international&&express?925:shipment.declaredValueCents<=50000?930:931);
  return result;
}

function requestBody(shipment) {
  const international=shipment.destination.countryCode!=='US';
  if(!(international?INTERNATIONAL:DOMESTIC).has(shipment.serviceCode))fail('UNSUPPORTED_OPTIONS','Choose a supported USPS service from a fresh automatic quote.');
  if(!['none','signature','adult'].includes(shipment.signature) || (international&&shipment.signature!=='none'))fail('UNSUPPORTED_OPTIONS','This USPS signature option cannot be created automatically. Use the USPS website for this shipment.');
  if(!['ZPL','PNG'].includes(shipment.label?.format)||shipment.label.widthInches!==4||shipment.label.heightInches!==6||![203,300].includes(shipment.label.dpi))fail('UNSUPPORTED_LABEL','USPS direct printing needs a 4 × 6 inch ZPL or PNG label and the printer’s 203 or 300 DPI setting.');
  if(!/^[A-Za-z0-9-]{1,30}$/.test(shipment.reference||''))fail('INVALID_SHIPMENT','A valid shipping job reference is required before USPS label creation.');
  const ingredients=shipment.carrierOptions;
  if(!ingredients || !['SP','PA','DR','OS','LE'].includes(ingredients.rateIndicator) || !['MACHINABLE','NONSTANDARD','NON_MACHINABLE','IRREGULAR'].includes(ingredients.processingCategory) || !['NONE',...(international?['INTERNATIONAL_SERVICE_CENTER']:[])].includes(ingredients.destinationEntryFacilityType))fail('STALE_QUOTE','This USPS quote does not include the exact package pricing ingredients needed for a label. Find fresh automatic rates first.');
  const packageDescription={weightUOM:'lb',weight:shipment.weight.pounds,dimensionsUOM:'in',length:shipment.dimensions.length,width:shipment.dimensions.width,height:shipment.dimensions.height,mailClass:shipment.serviceCode,mailingDate:shipment.shipDate,rateIndicator:ingredients.rateIndicator,processingCategory:ingredients.processingCategory,destinationEntryFacilityType:ingredients.destinationEntryFacilityType,extraServices:extras(shipment,international),customerReference:[{referenceNumber:shipment.reference}],packageOptions:{immediateManifest:false}};
  if(shipment.declaredValueCents>0)packageDescription.packageOptions.packageValue=shipment.declaredValueCents/100;
  const payload={imageInfo:{imageType:shipment.label.format==='PNG'?'PNG':`ZPL${shipment.label.dpi}DPI`,labelType:'4X6LABEL',suppressPostage:false},fromAddress:address(shipment.origin),toAddress:address(shipment.destination,international),packageDescription};
  if(!international)Object.assign(payload.imageInfo,{receiptOption:'NONE',suppressMailDate:false,returnLabel:false});
  if(international) {
    if(shipment.dutiesPayer!=='recipient')fail('UNSUPPORTED_OPTIONS','USPS automatic labels currently require recipient-paid import duties and taxes.');
    const customs=shipment.customs;
    if(!customs || !Array.isArray(customs.items)||!customs.items.length||customs.items.length>30 || customs.currency!=='USD' || !customs.aesItn || customs.aesItn.length>35 || !customs.invoiceNumber || customs.invoiceNumber.length>15)fail('INVALID_CUSTOMS','USPS international labels need accurate customs items, a USD invoice number of 15 characters or fewer, and the actual AES ITN or exemption.');
    const contents=customs.items.map(item=>{
      if(!item.description || item.description.length>30 || !Number.isInteger(item.quantity)||item.quantity<1||item.quantity>9999 || !Number.isSafeInteger(item.unitValueCents)||item.unitValueCents<=0 || !Number.isFinite(item.unitWeightPounds)||item.unitWeightPounds<=0 || !/^\d{6,14}$/.test(item.hsCode||'') || !/^[A-Z]{2}$/.test(item.countryOfManufacture||''))fail('INVALID_CUSTOMS','USPS customs items need a description of 30 characters or fewer, quantity, actual value and weight, HS code, and manufacture country.');
      return {itemDescription:item.description,itemQuantity:item.quantity,itemTotalValue:item.unitValueCents*item.quantity/100,itemTotalWeight:item.unitWeightPounds*item.quantity,weightUOM:'lb',HSTariffNumber:item.hsCode,countryofOrigin:item.countryOfManufacture};
    });
    const types={SALE:'MERCHANDISE',GIFT:'GIFT',RETURN:'RETURNED_GOODS',SAMPLE:'COMMERCIAL_SAMPLE'};
    const customsContentType=shipment.contents.kind==='documents'?'NON_NEGOTIABLE_DOCUMENT':types[customs.reason];
    if(!customsContentType)fail('INVALID_CUSTOMS','Choose the accurate customs reason before creating this USPS label.');
    payload.customsForm={customsContentType,AESITN:customs.aesItn,invoiceNumber:customs.invoiceNumber,contents};
    packageDescription.prepayDutiesTaxesFees=false;
    // Preserve carrier's defaults for undeliverable mail; no destructive ABANDON choice is invented.
  }
  return payload;
}

async function purchaseResponse(url,init,options) {
  if(options.signal?.aborted)fail('CANCELLED','The label request was cancelled before it was sent.');
  const timeout=AbortSignal.timeout(Math.max(100,Math.min(options.timeoutMs||30000,60000)));
  const signal=options.signal?AbortSignal.any([timeout,options.signal]):timeout;
  try {
    const result=await (options.fetchImpl||fetch)(url,{...init,redirect:'error',signal});
    if(!result.ok) {
      if([400,401,403,404,409,422,429].includes(result.status))fail(result.status===401||result.status===403?'AUTH_FAILED':result.status===429?'RATE_LIMITED':'SHIPMENT_REJECTED','USPS rejected the label request. Check the package details, API permissions, and EPS account before trying again.');
      throw unknown();
    }
    if(Number(result.headers.get('content-length')||0)>MAX_BYTES)throw unknown();
    let bytes;
    if(result.body?.getReader) {
      const reader=result.body.getReader(),chunks=[];let size=0;
      try {while(true){const item=await reader.read();if(item.done)break;size+=item.value.byteLength;if(size>MAX_BYTES){await reader.cancel();throw unknown();}chunks.push(Buffer.from(item.value));}bytes=Buffer.concat(chunks);}
      finally{reader.releaseLock();}
    }else{bytes=Buffer.from(await result.arrayBuffer());if(bytes.length>MAX_BYTES)throw unknown();}
    const type=result.headers.get('content-type')||'';
    if(type.includes('json'))return {metadata:JSON.parse(bytes.toString('utf8')),files:[]};
    if(!type.startsWith('multipart/form-data;'))throw unknown();
    const form=await new Response(bytes,{headers:{'Content-Type':type}}).formData();
    let metadata;const files=[];
    for(const [name,value]of form.entries()) {
      if(name==='labelMetadata')metadata=JSON.parse(typeof value==='string'?value:await value.text());
      else if(typeof value!=='string')files.push({name,bytes:Buffer.from(await value.arrayBuffer())});
    }
    if(!metadata)throw unknown();
    return {metadata,files};
  }catch(error){if(error instanceof CarrierError)throw error;throw unknown();}
}

function labelBytes(value,tracking,format='ZPL') {
  if(typeof value!=='string' || !/^[A-Za-z0-9+/\r\n]*={0,2}$/.test(value))throw unknown(tracking);
  const bytes=Buffer.from(value,'base64');
  if(!bytes.length || bytes.length>MAX_BYTES)throw unknown(tracking);
  if(format==='PNG'){if(!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw unknown(tracking);}
  else if(!bytes.includes(Buffer.from('^XA')) || !bytes.includes(Buffer.from('^XZ')))throw unknown(tracking);
  return bytes;
}

/** Buying is gated by the calling server's manager policy and explicit customer-payment check. */
export function validateShipment(shipment,credentials,options={}) {
  assertLegacyPackaging(shipment);
  if(getShipmentPackages(shipment).length>1)fail('UNSUPPORTED_SHIPMENT','Complete and print each USPS box on the USPS website, then record their tracking numbers together in ShipSimple. Automatic grouped USPS purchases are not enabled.');
  validateCredentials(credentials);
  requestBody(shipment);
  // Labels has no priceType/SKU selector. Its payment RATE_HOLDER controls pricing.
  // Only an explicit account contract quote can be tied to that same EPS holder.
  if(credentials.pricingType!=='CONTRACT'||shipment.carrierOptions?.priceType!=='CONTRACT')fail('UNSUPPORTED_OPTIONS','USPS automatic label purchase needs a confirmed contract quote for this EPS rate-holder account. Published retail or commercial quotes cannot force the same pricing through the Labels API; buy those labels on the USPS website.');
  return true;
}

export async function createShipment(shipment,credentials,options={}) {
  validateShipment(shipment,credentials,options);
  const payload=requestBody(shipment); // Validate every field before obtaining payment authorization.
  const headers=await authorize(credentials,options);
  const international=shipment.destination.countryCode!=='US';
  const operation=international?'international-labels/v3/international-label':'labels/v3/label';
  // This USPS header supports reconciliation/reprint. The create endpoint is NOT idempotent.
  const hash=createHash('sha256').update(`ShipSimple:${shipment.reference}`).digest('hex').slice(0,32);
  const uuid=`${hash.slice(0,8)}-${hash.slice(8,12)}-4${hash.slice(13,16)}-a${hash.slice(17,20)}-${hash.slice(20)}`;
  const result=await purchaseResponse(`${baseUrl(credentials)}/${operation}`,{method:'POST',headers:{...headers,'Content-Type':'application/json',Accept:'application/vnd.usps.labels+json','X-Idempotency-Key':uuid},body:JSON.stringify(payload)},options);
  const metadata=result.metadata,tracking=metadata?.trackingNumber||metadata?.internationalTrackingNumber;
  if(typeof tracking!=='string'||!(/^(?:\d{20,34}|[A-Z]{2}\d{9}[A-Z]{2})$/).test(tracking))throw unknown();
  const rawFiles=result.files;
  const labelFile=rawFiles.find(file=>file.name==='labelImage');
  const labelFormat=shipment.label.format==='PNG'?'PNG':'ZPL';
  const raw=labelFile ? labelBytes(labelFile.bytes.toString('base64'),tracking,labelFormat) : labelBytes(metadata.labelImage,tracking,labelFormat);
  const documents=[];
  for(const file of rawFiles.filter(file=>file.name!=='labelImage')) {
    if(file.bytes.subarray(0,5).toString()==='%PDF-')documents.push({format:'PDF',dataBase64:file.bytes.toString('base64'),type:file.name});
    else if(file.bytes.length)throw unknown(tracking); // Never silently discard a customs artifact.
  }
  if(metadata.receiptImage) {
    const receipt=Buffer.from(metadata.receiptImage,'base64');
    if(receipt.subarray(0,5).toString()!=='%PDF-')throw unknown(tracking);
    documents.push({format:'PDF',dataBase64:receipt.toString('base64'),type:'receipt'});
  }
  const postage=parseUsd(metadata.postage),extras=Array.isArray(metadata.extraServices)?metadata.extraServices:[];
  const amounts=extras.map(extra=>parseUsd(extra?.price));
  const fees=Array.isArray(metadata.fees)?metadata.fees:[];
  // Current schema does not state whether package fees are already inside postage. Never guess.
  const sum=postage!==null && amounts.every(amount=>amount!==null) && fees.length===0 ? postage+amounts.reduce((a,b)=>a+b,0) : null;
  const carrierChargeCents=Number.isSafeInteger(sum)&&sum>0?sum:null;
  const warnings=[];
  if(carrierChargeCents===null)warnings.push('USPS did not provide an unambiguous complete charge; check the EPS transaction and carrier invoice before reconciliation.');
  if(metadata.warnings?.length||extras.some(extra=>extra?.warnings?.length))warnings.push('USPS returned a shipment notice. Review this label and USPS account before handing over the package.');
  if(international)warnings.push('Print every carrier-provided ZPL segment, including customs forms. Duties and taxes remain payable by the recipient.');
  return {carrier:'usps',trackingNumber:tracking,shipmentId:tracking,labels:[{format:labelFormat,dataBase64:raw.toString('base64'),widthInches:4,heightInches:6,dpi:shipment.label.dpi}],documents,carrierChargeCents,currency:'USD',warnings};
}

export async function voidShipment(record,credentials,options={}) {
  const tracking=record?.trackingNumber;
  if(typeof tracking!=='string'||!(/^(?:\d{20,34}|[A-Z]{2}\d{9}[A-Z]{2})$/).test(tracking))fail('INVALID_SHIPMENT','Choose the saved USPS shipment to request cancellation.');
  const headers=await authorize(credentials,options);
  const international=/^[A-Z]{2}/.test(tracking);
  const operation=international?'international-labels/v3/international-label':'labels/v3/label';
  let result;
  try{result=await requestJson(`${baseUrl(credentials)}/${operation}/${encodeURIComponent(tracking)}`,{method:'DELETE',headers:{...headers,Accept:'application/json'}},options);}
  catch(error){if(['NETWORK_ERROR','TIMEOUT','INVALID_RESPONSE','CARRIER_UNAVAILABLE','CANCELLED'].includes(error?.code))fail('VOID_UNKNOWN','USPS cancellation could not be confirmed. Check this tracking number in USPS before requesting it again.');throw error;}
  if(result?.trackingNumber!==tracking||!['CANCELED','DISPUTED'].includes(result?.status))fail('VOID_UNKNOWN','USPS did not explicitly confirm cancellation or a refund request. Check the saved tracking number in USPS.');
  return {carrier:'usps',trackingNumber:tracking,status:result.status==='CANCELED'?'voided':'refund_pending',refundConfirmed:false,disputeId:result.disputeId?String(result.disputeId):null,warnings:[result.status==='DISPUTED'?'USPS submitted a refund request. A refund has not been approved.':'USPS canceled this label. Confirm billing or any refund separately in the EPS account.']};
}
