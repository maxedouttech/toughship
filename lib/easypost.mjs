import {assertOriginalShippingCredentials} from './shipping-source-binding.mjs';
import {createHash,randomUUID} from 'node:crypto';
import {CarrierError} from './carriers/common.mjs';
import {parseMoneyToCents} from '../dist/quote-core.mjs';
import {normalizeSender} from '../dist/sender-core.mjs';
import {getShipmentPackages} from './packages.mjs';
import {validateZpl,validateLabelImageBase64,MAX_ZPL_BYTES} from './printer.mjs';
import {normalizeInternationalCustoms,easyPostCustomsInfo} from '../dist/customs-core.mjs';
import {packagingCarrierCompatible,packagingDescription} from '../dist/packaging-core.mjs';
import {postagePngToZpl,MAX_USPS_POSTAGE_PNG_BYTES} from './usps-mail-label.mjs';
import {upsImageTo300Zpl,MAX_UPS_IMAGE_BYTES} from './ups-label-raster.mjs';
import {optionalCarrierEnabled,postalEligibility,uspsServiceAllowed,MEASURED_USPS_PACKAGING} from '../dist/mailing-policy.mjs';

// This adapter deliberately never uses EasyPost's default/wallet accounts.
// Store-owned FedEx/FASC and UPS/ASO accounts must be explicitly selected.
export const EASYPOST_CARRIERS=Object.freeze(['fedex','ups','usps','dhl']);
const NAMES={fedex:'FedEx',ups:'UPS',usps:'USPS',dhl:'DHLExpress'};
const TYPES={fedex:'FedexAccount',ups:'UpsAccount',usps:'UspsAccount',dhl:'DhlExpressAccount'};
const FILE_HOSTS=new Set(['easypost-files.s3.us-west-2.amazonaws.com','easypost-files.s3-us-west-2.amazonaws.com']);
const isObject=v=>v&&typeof v==='object'&&!Array.isArray(v);
const id=(value,prefix)=>typeof value==='string'&&new RegExp(`^${prefix}_[A-Za-z0-9]{8,64}$`).test(value);
const plain=(value,max=100)=>typeof value==='string'&&value.length<=max&&!/[\u0000-\u001f\u007f<>]/.test(value)?value.trim():'';
const fail=(code,message)=>{throw new CarrierError(code,message);};
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const mode=c=>c.environment==='sandbox'?'test':'production';

export function safeEasyPostConfig(input,previous={}){
  if(!isObject(input)||!['sandbox','production'].includes(input.environment))fail('INVALID_CREDENTIALS','Choose Test or Live for the EasyPost connection.');
  const raw=input.apiKey;
  if(raw!==undefined&&(typeof raw!=='string'||raw.length>512||/[\s\u0000-\u001f\u007f]/.test(raw)))fail('INVALID_CREDENTIALS','Paste the EasyPost API key without spaces or line breaks.');
  const apiKey=raw||previous.apiKey||'';
  if(!/^[A-Za-z0-9_-]{20,512}$/.test(apiKey))fail('INVALID_CREDENTIALS','Enter the EasyPost API key from the store’s own account.');
  if((apiKey.startsWith('EZTK')&&input.environment!=='sandbox')||(apiKey.startsWith('EZAK')&&input.environment!=='production'))fail('INVALID_CREDENTIALS','The EasyPost Test or Live key does not match the selected environment.');
  if(!isObject(input.carrierAccounts)||Object.keys(input.carrierAccounts).some(key=>!EASYPOST_CARRIERS.includes(key)))fail('INVALID_CREDENTIALS','Choose only supported store-owned carrier account IDs.');
  const optionalInput=input.optionalCarriers===undefined?(previous.optionalCarriers||{usps:false,dhl:false}):input.optionalCarriers;
  if(!isObject(optionalInput)||Object.keys(optionalInput).some(key=>!['usps','dhl'].includes(key))||['usps','dhl'].some(key=>optionalInput[key]!==undefined&&typeof optionalInput[key]!=='boolean'))fail('INVALID_CREDENTIALS','Explicitly choose whether the optional USPS and DHL carrier accounts are enabled.');
  const optionalCarriers={usps:optionalInput.usps===true,dhl:optionalInput.dhl===true};
  const carrierAccounts={};
  for(const carrier of EASYPOST_CARRIERS){const value=input.carrierAccounts[carrier];if(value===undefined||value==='')continue;if(['usps','dhl'].includes(carrier)&&input.optionalCarriers===undefined&&!previous.optionalCarriers)fail('INVALID_CREDENTIALS','Review the optional carrier settings before adding USPS or DHL.');if(!id(value,'ca'))fail('INVALID_CREDENTIALS','Copy the carrier account ID beginning with ca_ from EasyPost.');carrierAccounts[carrier]=value;}
  if(new Set(Object.values(carrierAccounts)).size!==Object.values(carrierAccounts).length)fail('INVALID_CREDENTIALS','Each carrier must use its own separate carrier account ID.');
  if(typeof input.resaleConfirmed!=='boolean')fail('INVALID_CREDENTIALS','Confirm whether the selected store-owned accounts permit resale and markup.');
  for(const carrier of ['usps','dhl'])if(optionalCarriers[carrier]&&!carrierAccounts[carrier])fail('INVALID_CREDENTIALS','An enabled optional carrier needs its own approved carrier account ID.');
  return {apiKey,environment:input.environment,carrierAccounts,resaleConfirmed:input.resaleConfirmed,...(input.optionalCarriers!==undefined||previous.optionalCarriers?{optionalCarriers}:{})};
}

export function easyPostPublicState(data){
  const c=data.easypost;
  return {configured:!!c?.apiKey&&c.resaleConfirmed===true&&EASYPOST_CARRIERS.some(key=>optionalCarrierEnabled(c,key)&&id(c.carrierAccounts?.[key],'ca')),environment:c?.environment||'sandbox',carrierAccounts:Object.fromEntries(EASYPOST_CARRIERS.filter(key=>id(c?.carrierAccounts?.[key],'ca')).map(key=>[key,c.carrierAccounts[key]])),resaleConfirmed:c?.resaleConfirmed===true,optionalCarriers:{usps:c?.optionalCarriers?.usps===true,dhl:c?.optionalCarriers?.dhl===true}};
}

export function easyPostCredentials(data,carrier){
  if(!easyPostPublicState(data).configured||!EASYPOST_CARRIERS.includes(carrier)||!optionalCarrierEnabled(data.easypost,carrier)||!id(data.easypost?.carrierAccounts?.[carrier],'ca'))return null;
  const nonZpl=Boolean(data.shipping?.labelProtocol&&data.shipping.labelProtocol!=='zpl');
  return {...structuredClone(data.easypost),provider:'easypost',carrier,accountId:data.easypost.carrierAccounts[carrier],labelDpi:data.shipping?.dpi===300?300:203,...(nonZpl?{labelFormat:'PNG'}:{})};
}

async function readBytes(response,maxBytes){
  if(Number(response.headers?.get('content-length')||0)>maxBytes)fail('INVALID_RESPONSE','EasyPost returned an unexpectedly large response.');
  if(response.body?.getReader){const reader=response.body.getReader(),chunks=[];let size=0;try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes){await reader.cancel();fail('INVALID_RESPONSE','EasyPost returned an unexpectedly large response.');}chunks.push(Buffer.from(value));}return Buffer.concat(chunks);}finally{reader.releaseLock();}}
  const bytes=Buffer.from(await response.arrayBuffer());if(bytes.length>maxBytes)fail('INVALID_RESPONSE','EasyPost returned an unexpectedly large response.');return bytes;
}

async function request(route,c,{method='GET',body,...options}={}){
  if(!/^\/(?:addresses|trackers\/trk_[A-Za-z0-9]{8,64}|carrier_accounts(?:\/ca_[A-Za-z0-9]{8,64})?|(?:shipments|orders)(?:\/(?:shp|order)_[A-Za-z0-9]{8,64}(?:\/(?:buy|refund))?)?)$/.test(route)||route==='/addresses'&&method!=='POST'||route.startsWith('/trackers/')&&method!=='GET')fail('INVALID_ENDPOINT','The EasyPost action has an invalid address.');
  if(!c?.apiKey)fail('INVALID_CREDENTIALS','Set up the EasyPost connection first.');
  const signal=AbortSignal.timeout(Math.max(50,Math.min(options.timeoutMs||12000,30000)));
  try{
    const response=await(options.fetchImpl||fetch)(`https://api.easypost.com/v2${route}`,{method,headers:{Authorization:`Basic ${Buffer.from(`${c.apiKey}:`).toString('base64')}`,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal});
    if(!response.ok){
      if(response.status===401||response.status===403)fail('AUTH_FAILED','EasyPost rejected the connection. Check the key, Test or Live setting, and account access in Store setup.');
      if(response.status===429)fail('RATE_LIMITED','EasyPost is busy. Wait a moment and try again.');
      if(response.status>=500)fail('CARRIER_UNAVAILABLE','EasyPost is temporarily unavailable. No automatic retry will be made.');
      fail('SHIPMENT_REJECTED','EasyPost could not complete this request. Check the shipment and selected store-owned carrier account.');
    }
    const bytes=await readBytes(response,8*1024*1024);
    try{return JSON.parse(bytes.toString('utf8'));}catch{fail('INVALID_RESPONSE','EasyPost returned an unreadable response.');}
  }catch(error){if(error?.name==='CarrierError')throw error;fail(signal.aborted?'TIMEOUT':'NETWORK_ERROR',signal.aborted?'EasyPost took too long to respond.':'The EasyPost connection was interrupted.');}
}

function accountSummary(account){
  const carrier=EASYPOST_CARRIERS.find(key=>account?.type===TYPES[key]);
  // The billing type and exact BYOCA type are both checked. A readable name
  // containing "FedEx" or "UPS" is not evidence of resale eligibility.
  if(!carrier||!id(account.id,'ca')||account.billing_type!=='carrier')return null;
  return {id:account.id,carrier,name:plain(account.description,120)||NAMES[carrier]};
}

export async function listEasyPostAccounts(c,options={}){
  const response=await request('/carrier_accounts',c,options);
  if(!Array.isArray(response)||response.length>1000)fail('INVALID_RESPONSE','EasyPost returned an unsupported carrier-account list.');
  return {accounts:response.map(accountSummary).filter(Boolean),environment:c.environment};
}

export async function verifyEasyPostAccounts(c,options={}){
  for(const carrier of EASYPOST_CARRIERS){const accountId=c.carrierAccounts[carrier];if(!accountId||!optionalCarrierEnabled(c,carrier))continue;const summary=accountSummary(await request(`/carrier_accounts/${accountId}`,c,options));if(!summary||summary.id!==accountId||summary.carrier!==carrier)fail('INVALID_CREDENTIALS','Select the store’s own FedEx or UPS account with direct carrier billing. Default discounted and wallet accounts cannot be used for resale here.');}
}

const TEST_SHIPMENT=Object.freeze({
  from_address:{name:'Sample Shipping Desk',street1:'417 Montgomery Street',street2:'5th Floor',city:'San Francisco',state:'CA',zip:'94104',country:'US',phone:'4155550100'},
  to_address:{name:'Sample Receiving Desk',street1:'179 N Harbor Dr',city:'Redondo Beach',state:'CA',zip:'90277',country:'US',phone:'3105550100'},
  parcel:{weight:16,length:10,width:8,height:6},
  options:{currency:'USD',label_format:'PNG',label_size:'4x6'}
});
const TEST_CARRIERS=new Map([['USPS','USPS'],['FedExDefault','FedEx'],['FedEx','FedEx'],['UPS','UPS'],['UPSDAP','UPS'],['DHLExpress','DHL Express']]);
const TEST_SERVICE_NAMES=new Map([['GroundAdvantage','Ground Advantage'],['Priority','Priority Mail'],['Express','Priority Mail Express'],['FEDEX_GROUND','Ground'],['SMART_POST','Ground Economy'],['FEDEX_EXPRESS_SAVER','Express Saver'],['FEDEX_2_DAY','2Day'],['FEDEX_2_DAY_AM','2Day AM']]);
const MAX_TEST_LABEL_BYTES=2*1024*1024;

export function validateEasyPostTestKey(key){
  const apiKey=typeof key==='string'?key.trim():'';
  if(!/^EZTK[A-Za-z0-9_-]{16,508}$/.test(apiKey))fail('EASYPOST_TEST_KEY_REQUIRED','Copy a Test API Key from EasyPost. It starts with EZTK.');
  return apiKey;
}

function checkTestShipment(value,shipmentId=value?.id){
  if(!id(shipmentId,'shp')||value?.id!==shipmentId||value.mode!=='test')fail('EASYPOST_TEST_UNCONFIRMED','EasyPost did not confirm the sample shipment was in Test mode.');
}

function testRate(rate,shipmentId){
  const carrier=TEST_CARRIERS.get(rate?.carrier),service=plain(rate?.service,100);
  if(!carrier||!service||!id(rate.id,'rate')||rate.mode!=='test'||rate.currency!=='USD'||rate.shipment_id!=null&&rate.shipment_id!==shipmentId||typeof rate.rate!=='string'||rate.rate.length>14)return null;
  const baseCents=parseMoneyToCents(rate.rate);
  if(baseCents===null)return null;
  const serviceName=TEST_SERVICE_NAMES.get(service)||service.replace(/_/g,' ').replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().replace(/\b\w/g,letter=>letter.toUpperCase());
  return {rateId:rate.id,providerCarrier:rate.carrier,carrier,service,serviceName,baseCents};
}

async function testRequest(route,key,{assertCurrent,...options}){
  assertCurrent?.();
  try{
    const response=await request(route,{apiKey:validateEasyPostTestKey(key)},options);
    assertCurrent?.();
    return response;
  }catch(error){
    if(error.code==='AUTH_FAILED')fail('EASYPOST_TEST_KEY_REJECTED','EasyPost did not accept that Test API Key. Copy it again from Test API Keys.');
    if(error.code==='SHIPMENT_REJECTED')fail('EASYPOST_TEST_SHIPMENT_REJECTED','EasyPost could not complete this sample shipment. If you were making a label, you can try another test service.');
    throw error;
  }
}

// This path intentionally omits carrier-account IDs. EasyPost supplies its
// test rates and it never enters the store's approved live-account workflow.
export async function getEasyPostTestRates(key,options={}){
  const sample=await testRequest('/shipments',key,{...options,method:'POST',body:{shipment:TEST_SHIPMENT}});
  checkTestShipment(sample);
  if(sample.postage_label||sample.selected_rate||sample.tracking_code||!Array.isArray(sample.rates))fail('EASYPOST_TEST_UNCONFIRMED','EasyPost did not return a new sample shipment with test rates.');
  const rates=sample.rates.map(rate=>testRate(rate,sample.id)).filter(Boolean);
  const unique=new Set();
  return {shipmentId:sample.id,rates:rates.filter(rate=>{if(unique.has(rate.rateId))return false;unique.add(rate.rateId);return true;}).sort((a,b)=>a.baseCents-b.baseCents).slice(0,40)};
}

export async function getEasyPostTestLabel(key,shipmentId,quote,{recover=false,assertCurrent,fetchImpl=fetch,timeoutMs=12000}={}){
  if(!id(shipmentId,'shp')||!id(quote?.rateId,'rate'))fail('EASYPOST_TEST_RATE_REQUIRED','Choose one of the sample rates again.');
  const route=`/shipments/${shipmentId}`;
  const sample=await testRequest(recover?route:`${route}/buy`,key,{assertCurrent,fetchImpl,timeoutMs,...(recover?{}:{method:'POST',body:{rate:{id:quote.rateId}}})});
  checkTestShipment(sample,shipmentId);
  const selected=testRate(sample.selected_rate,shipmentId),label=sample.postage_label;
  if(!selected||selected.rateId!==quote.rateId||selected.providerCarrier!==quote.providerCarrier||selected.service!==quote.service||selected.baseCents!==quote.baseCents)fail('EASYPOST_TEST_RATE_UNCONFIRMED','EasyPost did not confirm the selected test rate. Start a new test and choose another service.');
  if(!id(label?.id,'pl')||label.mode!=null&&label.mode!=='test')fail('EASYPOST_TEST_LABEL_UNCONFIRMED','EasyPost did not confirm a test label for this shipment.');
  const labelSize=label.label_size;
  if(labelSize!=='4x6'&&!(selected.carrier==='UPS'&&labelSize==='4x7'))fail('EASYPOST_TEST_LABEL_SIZE','This test service returned a label size ShipSimple cannot fit on the Zebra. Start a new test and choose another service.');
  if(label.label_file_type!=null&&label.label_file_type!=='image/png')fail('EASYPOST_TEST_LABEL_FORMAT','This test service returned an unsupported label format. Start a new test and choose another service.');
  let target;
  try{target=new URL(label.label_png_url||label.label_url);}catch{fail('EASYPOST_TEST_LABEL_UNCONFIRMED','EasyPost did not return a printable test label.');
  }
  if(target.protocol!=='https:'||target.port||target.username||target.password||!FILE_HOSTS.has(target.hostname)||!/^\/files\/postage_label\/[A-Za-z0-9/_-]+\.png$/.test(target.pathname)||target.hash)fail('EASYPOST_TEST_LABEL_UNCONFIRMED','EasyPost did not return a test label from its approved label server.');
  assertCurrent?.();
  let image;
  try{
    const response=await fetchImpl(target.href,{method:'GET',redirect:'error',signal:AbortSignal.timeout(timeoutMs)});
    if(!response.ok)fail('EASYPOST_TEST_LABEL_UNAVAILABLE','The sample label could not be downloaded. Try preparing the same test label again.');
    image=await readBytes(response,MAX_TEST_LABEL_BYTES);
  }catch(error){
    if(error?.name==='CarrierError')throw error;
    fail('EASYPOST_TEST_LABEL_UNAVAILABLE','The sample label download was interrupted. Try preparing the same test label again.');
  }
  assertCurrent?.();
  return {image,labelSize};
}

function address(p,{requireContact=true}={}){
  const c=p?.contact||{},name=plain(c.name,70),phone=plain(c.phone,25);
  if(!p?.streetLines?.[0]||!p.city||['US','CA'].includes(p.countryCode)&&!p.postalCode||!(/^[A-Z]{2}$/).test(p.countryCode||''))fail('INVALID_SHIPMENT','Complete the shipping and return addresses before finding automatic prices.');
  if(requireContact&&(name.length<2||phone.replace(/\D/g,'').length<8))fail('INVALID_SHIPMENT','Enter the name and phone number for the customer, recipient and store before finding automatic prices.');
  return {name,company:plain(c.company,70),phone,email:plain(c.email,100),street1:p.streetLines[0],street2:p.streetLines[1]||'',city:p.city,state:p.state,zip:p.postalCode,country:p.countryCode,...(typeof p.residential==='boolean'?{residential:p.residential}:{})};
}

function labelDate(s){
  const [y,m,d]=s.shipDate.split('-').map(Number),utc=Date.UTC(y,m-1,d,12);
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:s.origin.timeZone||'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(utc).map(p=>[p.type,p.value]));
  const displayed=Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day),Number(parts.hour),Number(parts.minute),Number(parts.second));
  return new Date(utc+(utc-displayed)).toISOString();
}

function buildRequest(s,c,reference){
  if(!EASYPOST_CARRIERS.includes(c?.carrier)||!optionalCarrierEnabled(c,c.carrier)||c.resaleConfirmed!==true||!id(c.accountId,'ca'))fail('INVALID_CREDENTIALS','Select an enabled store-owned carrier account approved for resale.');
  if(s.destination?.countryCode!=='US'&&s.customs?.version!==2)fail('EASYPOST_INTERNATIONAL_REQUIRES_WEBSITE','List the customs contents of every box before finding automatic international prices.');
  const pieces=getShipmentPackages(s);
  if(c.carrier==='usps'&&pieces.length!==1)fail('USPS_GROUPED_UNSUPPORTED','USPS does not support a grouped multi-box Order. Prepare each original package separately; no rate or purchase request was sent.');
  if(c.carrier==='usps'&&s.destination?.countryCode!=='US')fail('USPS_INTERNATIONAL_WEBSITE_REQUIRED','Use the USPS website for this international shipment. Domestic tracked USPS labels are supported here; international customs and tracking require their separate mailing workflow.');
  if(c.carrier==='dhl'&&(s.signature!=='none'||pieces.some(p=>p.packagingChoice?.additionalHandling)))fail('UNSUPPORTED_OPTION','Use the DHL website for this signature or nonstandard handling request. These options will not be silently omitted.');
  if(c.carrier==='usps')for(const piece of pieces){const sides=[piece.dimensions.length,piece.dimensions.width,piece.dimensions.height].sort((a,b)=>b-a);if(piece.weight.pounds>70||sides[0]>108||sides[0]+2*(sides[1]+sides[2])>130)fail('USPS_PACKAGE_LIMIT','Domestic USPS parcels must not exceed 70 pounds or USPS size limits. Check the actual packed measurements.');try{postalEligibility(piece.packagingChoice,piece);}catch(error){fail('USPS_MAILING_ELIGIBILITY',error.message);}if(piece.packagingChoice?.uspsMailing&&s.signature!=='none')fail('UNSUPPORTED_OPTION','Certified Mail already specifies its mailing service. Remove the separate signature choice before rating.');if(piece.packagingChoice?.uspsMailing&&piece.packagingChoice?.predefinedPackage?.startsWith('Express'))fail('USPS_MAILING_ELIGIBILITY','Certified Mail applies to eligible First-Class Mail and Priority Mail, not Priority Mail Express.');}
  if(!packagingCarrierCompatible(pieces.map(piece=>piece.packagingChoice),c.carrier))fail('PACKAGING_CARRIER_MISMATCH','The selected branded packaging belongs to another carrier. Every package must be compatible with the chosen carrier; no rate request was sent to this carrier.');
  let customs;if(s.destination?.countryCode!=='US'){try{customs=normalizeInternationalCustoms(s.customs,pieces);}catch(error){fail('CUSTOMS_REQUIRED',error.message);}if(s.origin.countryCode!=='US'||s.dutiesPayer!=='recipient')fail('UNSUPPORTED_OPTION','Automatic international shipping uses a US store origin and recipient-paid import duties.');}
  if(pieces.some(p=>p.declaredValueCents!==null&&p.declaredValueCents!==undefined&&p.declaredValueCents!==0))fail('UNSUPPORTED_OPTION','Use the carrier website when declared value or extra insurance is needed. ShipSimple will not silently omit it from an automatic label.');
  const sender=normalizeSender(s.sender),from=address(s.origin),to=address(s.destination);
  const returning=sender?address({...sender.address,contact:{name:sender.name,phone:sender.phone}}):from;
  const untrackedPostage=c.carrier==='usps'&&pieces.length===1&&pieces[0].packagingChoice?.postageOnly===true;
  const rasterPng=!untrackedPostage&&(c.labelFormat==='PNG'||s.label?.format==='PNG');
  const upsRaster=!rasterPng&&c.carrier==='ups'&&c.labelDpi===300;
  const options={currency:'USD',label_format:untrackedPostage||upsRaster||rasterPng?'PNG':'ZPL',label_size:untrackedPostage?'6x4':(upsRaster||(rasterPng&&c.carrier==='ups'))?'4x7':'4x6',label_date:labelDate(s)};
  if(customs){options.incoterm='DAP';if(customs.invoiceNumber)options.invoice_number=customs.invoiceNumber;}
  if(s.signature==='signature')options.delivery_confirmation='SIGNATURE';else if(s.signature==='adult')options.delivery_confirmation='ADULT_SIGNATURE';else if(s.signature!=='none')fail('UNSUPPORTED_OPTION','Choose a supported signature option.');
  if(c.carrier==='fedex')options.dropoff_type=s.pickupMethod==='scheduled'?'REGULAR_PICKUP':'RETAIL_LOCATION';
  // Dimensions use the API's documented one-decimal precision. Weight also
  // rounds conservatively up to 0.1 oz here, with that policy shown in quotes.
  const roundUp=value=>Math.ceil(value*10)/10;
  const children=pieces.map(p=>{
    const choice=p.packagingChoice,measuredUsps=choice?.kind==='carrier'&&choice.carrier==='usps'&&Object.hasOwn(MEASURED_USPS_PACKAGING,choice.predefinedPackage),parcel=['carrier','postal'].includes(choice?.kind)&&choice.predefinedPackage!=='Parcel'&&!measuredUsps?{predefined_package:choice.predefinedPackage,weight:roundUp(p.weight.pounds*16)}:{length:roundUp(p.dimensions.length),width:roundUp(p.dimensions.width),height:roundUp(p.dimensions.height),weight:roundUp(p.weight.pounds*16)},pieceOptions={...options};
    if(choice?.additionalHandling===true)pieceOptions.additional_handling=true;
    if(choice?.uspsMailing){pieceOptions.certified_mail=true;pieceOptions.return_receipt=choice.uspsMailing.electronicReturnReceipt;}if(choice?.kind==='postal'&&choice.machinable!==undefined)pieceOptions.machinable=choice.machinable;
    // Do not silently opt the shop into inferred One Rate eligibility. The
    // carrier may still return its own eligible price; no local flat fee is made.
    if(choice?.kind==='carrier'&&c.carrier==='fedex')pieceOptions.carrier_options={fedex:{exclude_fedex_one_rate:true}};
    return {reference:`${reference}-B${p.sequenceNumber}`,parcel,options:pieceOptions,...(customs?{customs_info:easyPostCustomsInfo(customs,customs.boxes[p.sequenceNumber-1])}:{})};
  });
  const common={reference,to_address:to,from_address:from,return_address:returning,carrier_accounts:[c.accountId]};
  const packagingProof=pieces.some(piece=>piece.packagingChoice)?{packagingProof:pieces}:{};
  return pieces.length>1?{kind:'order',body:{order:{...common,shipments:children}},children,upsRaster,...(rasterPng?{rasterPng:true}:{}),...packagingProof}:{kind:'shipment',body:{shipment:{...common,...children[0],reference}},children:[{...children[0],reference}],upsRaster,...(rasterPng?{rasterPng:true}:{}),...(untrackedPostage?{untrackedPostage:true}:{}),...packagingProof};
}
const requestProof=built=>digest(built.packagingProof?{body:built.body,packaging:built.packagingProof}:built.body);

const normal=value=>String(value??'').trim().replace(/\s+/g,' ').toUpperCase();
function sameAddress(actual,expected){return !!actual&&['name','company','street1','street2','city','state','zip','country','email'].every(key=>normal(actual[key])===normal(expected[key]))&&String(actual.phone||'').replace(/\D/g,'')===String(expected.phone||'').replace(/\D/g,'')&&(expected.residential===undefined||actual.residential===expected.residential);}
function sameParcel(actual,expected){return !!actual&&(expected.predefined_package?actual.predefined_package===expected.predefined_package:!actual.predefined_package)&&Object.keys(expected).filter(key=>key!=='predefined_package').every(key=>Number.isFinite(Number(actual[key]))&&Math.abs(Number(actual[key])-expected[key])<0.00001);}
function sameCustoms(actual,expected,c){
  if(!actual||actual.mode!==undefined&&actual.mode!==mode(c)||['contents_type','customs_signer','eel_pfc','non_delivery_option','restriction_type'].some(key=>normal(actual[key])!==normal(expected[key]))||actual.customs_certify!==true||!Array.isArray(actual.customs_items)||actual.customs_items.length!==expected.customs_items.length)return false;
  const itemKey=item=>JSON.stringify([normal(item.description),String(item.hs_tariff_number||'').replace(/[. ]/g,''),normal(item.origin_country),Number(item.quantity),parseMoneyToCents(String(item.value)),Number(item.weight),item.currency===undefined||item.currency===null?'USD':normal(item.currency)]);
  return JSON.stringify(actual.customs_items.map(itemKey).sort())===JSON.stringify(expected.customs_items.map(itemKey).sort());
}
function checkedRemote(remote,built,c,meta){
  const body=built.body[built.kind],expectedId=meta?.remoteId;
  if(!isObject(remote)||!id(remote.id,built.kind==='order'?'order':'shp')||expectedId&&remote.id!==expectedId||remote.mode!==mode(c)||!sameAddress(remote.to_address,body.to_address)||!sameAddress(remote.from_address,body.from_address)||!sameAddress(remote.return_address,body.return_address))fail('INVALID_RESPONSE','EasyPost did not confirm the same addresses and Test or Live environment. Find fresh prices.');
  const children=built.kind==='order'?remote.shipments:[remote];
  if(!Array.isArray(children)||children.length!==built.children.length||new Set(children.map(child=>child.id)).size!==children.length)fail('INVALID_RESPONSE','EasyPost did not confirm every box separately.');
  return built.children.map((expected,index)=>{
    const child=children.find(child=>child.reference===expected.reference);
    if(!child||!id(child.id,'shp')||child.mode!==mode(c)||!sameParcel(child.parcel,expected.parcel)||meta?.children?.[index]?.id&&meta.children[index].id!==child.id)fail('INVALID_RESPONSE','EasyPost could not match every returned box to its entered weight and size.');
    if(built.untrackedPostage&&(child.options?.label_format!=='PNG'||child.options?.label_size!=='6x4'))fail('USPS_POSTAGE_FORMAT_NOT_CONFIRMED','The provider did not confirm the requested original USPS postage image format.');
    if(built.upsRaster&&(child.options?.label_format!=='PNG'||child.options?.label_size!=='4x7'))fail('UPS_IMAGE_FORMAT_NOT_CONFIRMED','The provider did not confirm the original UPS image requested for this 300 DPI printer. Find fresh prices.');
    if(built.rasterPng&&(child.options?.label_format!=='PNG'||!['4x6','4x7'].includes(child.options?.label_size)))fail('LABEL_FORMAT_NOT_CONFIRMED','The provider did not confirm the requested original PNG label format for this printer. Find fresh prices.');
    if(c.carrier==='usps')for(const key of ['certified_mail','return_receipt']){const actual=child.options?.[key],requested=expected.options[key]===true;if(requested?actual!==true:actual!==undefined&&actual!==null&&actual!==false)fail('USPS_OPTIONS_NOT_CONFIRMED','The provider changed a requested or unrequested USPS mailing extra. Find fresh prices; no extra fee is added or omitted silently.');}
    if(expected.options.certified_mail===true&&(child.options?.certified_mail!==true||(child.options?.return_receipt===true)!==expected.options.return_receipt)||expected.options.machinable!==undefined&&child.options?.machinable!==expected.options.machinable)fail('USPS_OPTIONS_NOT_CONFIRMED','The provider did not confirm the exact Certified Mail, electronic return receipt and physical mailing choices. No option will be silently omitted.');
    if(expected.options.delivery_confirmation&&child.options?.delivery_confirmation!==expected.options.delivery_confirmation)fail('OPTION_NOT_CONFIRMED','EasyPost did not confirm the requested signature option. Use the carrier website for this shipment.');
    if(expected.options.additional_handling===true&&child.options?.additional_handling!==true)fail('PACKAGING_NOT_CONFIRMED','EasyPost did not confirm the requested additional handling for this package. Use the carrier website; its packing classification will not be omitted.');
    if(expected.options.carrier_options?.fedex?.exclude_fedex_one_rate===true&&child.options?.carrier_options?.fedex?.exclude_fedex_one_rate!==true)fail('PACKAGING_NOT_CONFIRMED','EasyPost did not confirm the selected FedEx packaging options. Use the carrier website for this package.');
    if(expected.customs_info&&(!sameCustoms(child.customs_info,expected.customs_info,c)||child.options?.incoterm!=='DAP'||expected.options.invoice_number&&child.options?.invoice_number!==expected.options.invoice_number))fail('CUSTOMS_NOT_CONFIRMED','EasyPost did not confirm the same itemized contents and recipient-paid duties for every box. Find fresh prices.');
    return {id:child.id,sequenceNumber:index+1,reference:expected.reference};
  });
}

function normalizeRate(rate,c){
  const cents=typeof rate?.rate==='string'?parseMoneyToCents(rate.rate):null;
  return id(rate?.id,'rate')&&rate.mode===mode(c)&&rate.carrier===NAMES[c.carrier]&&rate.carrier_account_id===c.accountId&&rate.currency==='USD'&&cents!==null&&cents>0&&plain(rate.service,100)?{...rate,baseCents:cents}:null;
}

const piecesForPolicy=s=>getShipmentPackages(s)[0].packagingChoice;
const uspsRateAllowed=(s,service)=>{const piece=getShipmentPackages(s)[0];return uspsServiceAllowed(service,piece.packagingChoice,piece);};

export async function getEasyPostRates(s,c,options={}){
  const reference=`SS${randomUUID().replaceAll('-','')}`,built=buildRequest(s,c,reference);
  const remote=await request(`/${built.kind==='order'?'orders':'shipments'}`,c,{...options,method:'POST',body:built.body});
  const children=checkedRemote(remote,built,c);
  const rates=(Array.isArray(remote.rates)?remote.rates:[]).map(rate=>normalizeRate(rate,c)).filter(rate=>rate&&(c.carrier!=='usps'||uspsRateAllowed(s,rate.service)));
  const packingWarnings=built.packagingProof?built.packagingProof.filter(piece=>piece.packagingChoice).map(piece=>`Package ${piece.sequenceNumber}: ${packagingDescription(piece.packagingChoice)}. ${piece.packagingChoice.postageOnly?'Original USPS First-Class postage requested for this individual piece. No tracking service or extra mailing fee is included.':piece.packagingChoice.kind==='postal'&&piece.packagingChoice.predefinedPackage!=='Parcel'?'Measured USPS letter or large envelope with Certified Mail requested. Physical eligibility is reviewed by staff; USPS decides acceptance.':piece.packagingChoice.uspsMailing?'Measured package with USPS Certified Mail requested. Review all physical mailing requirements.':piece.packagingChoice.kind==='carrier'?'Exact carrier packaging requested with actual packed weight; the carrier decides service and price. No flat-rate eligibility is promised.':'Rated as a measured custom parcel with additional handling requested; no letter or flat-rate eligibility is assumed.'}`):[];
  return {rates:rates.map(rate=>({carrier:c.carrier,serviceCode:rate.service,serviceName:c.carrier==='usps'?(({First:'USPS First-Class Mail',Priority:'USPS Priority Mail',Express:'USPS Priority Mail Express',GroundAdvantage:'USPS Ground Advantage'}[rate.service]||rate.service)+(piecesForPolicy(s)?.postageOnly?' — no tracking':piecesForPolicy(s)?.uspsMailing?' + Certified Mail'+(piecesForPolicy(s).uspsMailing.electronicReturnReceipt?' + electronic return receipt':''):'')):rate.service,baseCents:rate.baseCents,currency:'USD',pricingBasis:'account',packageCount:children.length,purchaseSupported:true,deliveryDays:Number.isSafeInteger(rate.delivery_days)&&rate.delivery_days>0&&rate.delivery_days<=365?rate.delivery_days:null,deliveryText:Number.isInteger(rate.delivery_days)&&rate.delivery_days>0?`Estimated ${rate.delivery_days} business day${rate.delivery_days===1?'':'s'}`:null,carrierOptions:{provider:'easypost',...(built.untrackedPostage?{mailpieceKind:'untracked_first'}:{}),kind:built.kind,remoteId:remote.id,rateId:rate.id,serviceCode:rate.service,carrierAccountId:c.accountId,environment:c.environment,reference,children,requestFingerprint:requestProof(built),baseCents:rate.baseCents},warnings:['EasyPost store-owned account rate. Provider fees and later carrier invoice adjustments may be additional.','For automatic pricing, entered measurements are rounded up to the next tenth of an inch or ounce when needed.',...packingWarnings,...(c.carrier==='usps'&&piecesForPolicy(s)?.uspsMailing?['USPS Certified Mail requested. Apply the required physical Certified labels and endorsements. An electronic return receipt is not a green-card return receipt, and this purchase is not proof of USPS acceptance or a postal counter postmark.']:[])]})),warnings:[]};
}

export function validateEasyPostShipment(s,c){
  const meta=s?.carrierOptions;
  if(meta?.provider!=='easypost'||meta.environment!==c?.environment||meta.carrierAccountId!==c?.accountId||meta.serviceCode!==s.serviceCode||!id(meta.remoteId,meta.kind==='order'?'order':'shp')||!id(meta.rateId,'rate'))fail('STALE_QUOTE','The EasyPost account or chosen price changed. Find fresh prices.');
  const isPngLabel=s.label?.format==='PNG'&&c.labelFormat==='PNG';
  if((!isPngLabel&&(!(s.label?.dpi===203||c.carrier==='ups'&&s.label?.dpi===300&&c.labelDpi===300)||s.label?.format!=='ZPL'))||(isPngLabel&&![203,300].includes(s.label?.dpi))||s.label?.widthInches!==4||s.label?.heightInches!==6)fail('UNSUPPORTED_DPI','Choose a tested 4 × 6 label printer. UPS ZPL supports 203 or 300 DPI; other automatic ZPL labels require 203 DPI.');
  const built=buildRequest(s,c,meta.reference);
  if((meta.mailpieceKind==='untracked_first')!==!!built.untrackedPostage)fail('STALE_QUOTE','The quoted tracked or untracked mailing type changed. Find fresh rates.');
  if(built.kind!==meta.kind||requestProof(built)!==meta.requestFingerprint)fail('STALE_QUOTE','The recipient, return address, boxes or shipping options changed after the price was requested. Find fresh prices.');
  if(c.carrier==='usps'&&!uspsRateAllowed(s,meta.serviceCode))fail('STALE_QUOTE','This USPS service does not match the reviewed mailing class and extra services.');
  return built;
}

function uncertain(c,meta,remote){const error=new CarrierError('PURCHASE_UNKNOWN','The EasyPost purchase result needs a carrier-account check. A label or charge may exist. Do not buy again.');error.recovery={carrier:c.carrier,shipmentId:meta.remoteId,trackingNumber:plain(remote?.tracking_code,100),trackingNumbers:(Array.isArray(remote?.shipments)?remote.shipments:[]).map(child=>plain(child.tracking_code,100)).filter(Boolean)};return error;}

async function downloadLabel(url,options){
  let target;try{target=new URL(url);}catch{fail('INVALID_RESPONSE','The EasyPost label file address is invalid.');}
  if(target.protocol!=='https:'||target.port||target.username||target.password||!FILE_HOSTS.has(target.hostname)||!/^\/files\/postage_label\/[A-Za-z0-9/_-]+\.zpl$/.test(target.pathname)||target.hash)fail('INVALID_RESPONSE','The EasyPost label file was not on an approved label host.');
  const signal=AbortSignal.timeout(Math.max(50,Math.min(options.timeoutMs||12000,30000)));
  try{const response=await(options.fetchImpl||fetch)(target.href,{method:'GET',redirect:'error',signal});if(!response.ok)fail('INVALID_RESPONSE','The purchased label could not be downloaded.');const bytes=await readBytes(response,MAX_ZPL_BYTES),encoded=bytes.toString('base64');validateZpl(encoded);return encoded;}catch(error){if(error?.name==='CarrierError'||error?.name==='PrintError')throw error;fail('NETWORK_ERROR','The purchased label download was interrupted.');}
}
async function downloadUpsPng(url,options){
 let target;try{target=new URL(url);}catch{fail('INVALID_RESPONSE','The original UPS image address is invalid.');}
 if(target.protocol!=='https:'||target.port||target.username||target.password||!FILE_HOSTS.has(target.hostname)||!/^\/files\/postage_label\/[A-Za-z0-9/_-]+\.png$/.test(target.pathname)||target.hash)fail('INVALID_RESPONSE','The original UPS image was not on an approved label host.');
 const response=await(options.fetchImpl||fetch)(target.href,{method:'GET',redirect:'error',signal:AbortSignal.timeout(Math.max(50,Math.min(options.timeoutMs||12000,30000)))});if(!response.ok)fail('INVALID_RESPONSE','The purchased UPS image could not be downloaded.');return readBytes(response,MAX_UPS_IMAGE_BYTES);
}
async function readUntrackedPostage(s,c,built,remote,mapping,options){
  const meta=s.carrierOptions,label=remote.postage_label,selected=normalizeRate(remote.selected_rate,c);
  if(c.carrier!=='usps'||meta.kind!=='shipment'||meta.mailpieceKind!=='untracked_first'||meta.serviceCode!=='First'||mapping.length!==1||!selected||selected.service!=='First'||remote.tracking_code!=null&&remote.tracking_code!==''||!id(label?.id,'pl')||label.label_resolution!==203||label.label_size!=='6x4'||!label.label_png_url||remote.forms?.length)throw uncertain(c,meta,remote);
  let target;try{target=new URL(label.label_png_url);}catch{throw uncertain(c,meta,remote);}
  if(target.protocol!=='https:'||target.port||target.username||target.password||!FILE_HOSTS.has(target.hostname)||!/^\/files\/postage_label\/[A-Za-z0-9/_-]+\.png$/.test(target.pathname)||target.search||target.hash)throw uncertain(c,meta,remote);
  const response=await(options.fetchImpl||fetch)(target.href,{method:'GET',redirect:'error',signal:AbortSignal.timeout(Math.max(50,Math.min(options.timeoutMs||12000,30000)))});if(!response.ok)throw uncertain(c,meta,remote);const png=await readBytes(response,MAX_USPS_POSTAGE_PNG_BYTES),raster=postagePngToZpl(png);
  const saved={kind:'untracked_postage',format:'ZPL',dataBase64:raster.dataBase64,dpi:203,widthInches:4,heightInches:6,packageSequenceNumber:1,trackingNumber:null,providerShipmentId:remote.id,postageLabelId:label.id,originalPngBase64:png.toString('base64'),originalSha256:raster.originalSha256,derivedZplSha256:raster.derivedZplSha256,sourceWidth:raster.sourceWidth,sourceHeight:raster.sourceHeight,rotation:raster.rotation};
  return {kind:'untracked_postage',carrier:'usps',shipmentId:remote.id,trackingNumber:null,trackingNumbers:[],packageCount:1,packages:[{sequenceNumber:1,trackingNumber:null}],labels:[saved],documents:[],currency:'USD',carrierChargeCents:selected.baseCents,easypostShipmentIds:[remote.id],warnings:['USPS First-Class postage for this individual mailpiece. No tracking is included. This is not a USPS acceptance scan or a postal counter postmark.','Original carrier PNG and its exact-size derived Zebra graphic are saved. Never use another copy as postage for a different mailpiece. Check the physical postage before mailing.']};
}

async function downloadForm(form,c,options){
  if(!id(form?.id,'form')||form.mode!==mode(c)||!['cn22','commercial_invoice','high_value_report','nafta_certificate_of_origin','order_summary'].includes(form.form_type))fail('INVALID_RESPONSE','The carrier returned an unsupported shipping document. Check the original shipment in EasyPost.');
  if(form.submitted_electronically===true&&!form.form_url)return {electronic:true,type:form.form_type};
  let target;try{target=new URL(form.form_url);}catch{fail('INVALID_RESPONSE','The original shipping document address is invalid.');}
  if(target.protocol!=='https:'||target.port||target.username||target.password||!FILE_HOSTS.has(target.hostname)||!/^\/files\/(?:form|forms)\/[A-Za-z0-9/_-]+\.pdf$/.test(target.pathname)||target.hash)fail('INVALID_RESPONSE','The original shipping document was not on an approved document host.');
  const response=await(options.fetchImpl||fetch)(target.href,{method:'GET',redirect:'error',signal:AbortSignal.timeout(Math.max(50,Math.min(options.timeoutMs||12000,30000)))});
  if(!response.ok)fail('INVALID_RESPONSE','The purchased shipping document could not be downloaded.');const bytes=await readBytes(response,3*1024*1024);
  if(!bytes.subarray(0,5).equals(Buffer.from('%PDF-')))fail('INVALID_RESPONSE','The purchased shipping document was not a PDF.');
  return {type:form.form_type,format:'PDF',dataBase64:bytes.toString('base64'),submittedElectronically:form.submitted_electronically===true};
}

export async function createEasyPostShipment(s,c,options={}){
  const built=validateEasyPostShipment(s,c),meta=s.carrierOptions,path=`/${meta.kind==='order'?'orders':'shipments'}/${meta.remoteId}`;
  // A fresh read is non-billable. A failed read still leaves the local hold in
  // place; no purchase is retried from this adapter or after an interrupted job.
  const before=await request(path,c,options);checkedRemote(before,built,c,meta);
  const candidates=(before.rates||[]).map(rate=>normalizeRate(rate,c)).filter(rate=>rate&&rate.service===meta.serviceCode&&rate.baseCents===meta.baseCents&&(meta.kind==='order'||rate.id===meta.rateId));
  if(candidates.length!==1)fail('STALE_QUOTE','EasyPost no longer confirms this exact account price. Find fresh prices before buying a label.');
  if((meta.kind==='order'?before.shipments:[before]).some(child=>child.postage_label||child.selected_rate||child.tracking_code))throw uncertain(c,meta,before);
  let remote;
  try{
    remote=await request(`${path}/buy`,c,{...options,method:'POST',body:meta.kind==='order'?{carrier:NAMES[c.carrier],service:meta.serviceCode}:{rate:{id:meta.rateId}}});
    return await readPurchaseResult(s,c,built,remote,options);
  }catch{throw uncertain(c,meta,remote);}
}

async function readPurchaseResult(s,c,built,remote,options){
    const meta=s.carrierOptions,mapping=checkedRemote(remote,built,c,meta);if(built.untrackedPostage)return readUntrackedPostage(s,c,built,remote,mapping,options);const children=meta.kind==='order'?remote.shipments:[remote],packages=[],labels=[],documents=[],formIds=new Map();let documentBytes=0;
    for(const box of mapping){
      const child=children.find(child=>child.id===box.id),selected=normalizeRate(child.selected_rate,c),tracking=plain(child.tracking_code,100),label=child.postage_label;
      const raster=built.upsRaster,pngMode=built.rasterPng===true;
      if(!tracking||!selected||selected.service!==meta.serviceCode||c.carrier==='usps'&&!uspsRateAllowed(s,selected.service)||(!raster&&!pngMode&&(label?.label_size!=='4x6'||label?.label_resolution!==203||!label.label_zpl_url))||((raster||pngMode)&&(!['4x6','4x7'].includes(label?.label_size)||![200,203,300].includes(label?.label_resolution)||!label.label_png_url))||child.forms!==undefined&&!Array.isArray(child.forms))throw uncertain(c,meta,remote);
      if((child.forms?.length||0)>8)throw uncertain(c,meta,remote);
      if(s.customs?.version===2&&s.customs.reason!=='DOCUMENTS'&&!(child.forms||[]).some(form=>form.form_type==='commercial_invoice'))throw uncertain(c,meta,remote);
      for(const form of child.forms||[]){const prior=formIds.get(form.id);if(prior){if(prior!==digest(form))throw uncertain(c,meta,remote);continue;}const document=await downloadForm(form,c,options);formIds.set(form.id,digest(form));if(!document.electronic){documentBytes+=Buffer.from(document.dataBase64,'base64').length;if(documentBytes>3*1024*1024||documents.length>=32)throw uncertain(c,meta,remote);documents.push(document);}}
      let saved;if(raster){const image=await downloadUpsPng(label.label_png_url,options);saved=upsImageTo300Zpl(image,'PNG');if(saved.sourceDpi!==label.label_resolution)throw uncertain(c,meta,remote);}else if(pngMode){const image=await downloadUpsPng(label.label_png_url,options);const encoded=image.toString('base64');validateLabelImageBase64(encoded);saved={format:'PNG',dataBase64:encoded,dpi:s.label?.dpi||c.labelDpi||203,sourceDpi:label.label_resolution,widthInches:4,heightInches:6};}else saved={format:'ZPL',dataBase64:await downloadLabel(label.label_zpl_url,options),dpi:203,widthInches:4,heightInches:6};
      packages.push({sequenceNumber:box.sequenceNumber,trackingNumber:tracking});labels.push({...saved,packageSequenceNumber:box.sequenceNumber,trackingNumber:tracking});
    }
    if(new Set(packages.map(p=>p.trackingNumber)).size!==packages.length||new Set(labels.map(l=>l.dataBase64)).size!==labels.length)throw uncertain(c,meta,remote);
    const charge=meta.kind==='shipment'?normalizeRate(remote.selected_rate,c)?.baseCents:children.reduce((sum,child)=>sum+(normalizeRate(child.selected_rate,c)?.baseCents??0),0);
    return {carrier:c.carrier,shipmentId:meta.remoteId,trackingNumber:packages[0].trackingNumber,packageCount:packages.length,packages,labels,documents,currency:'USD',carrierChargeCents:charge??null,easypostShipmentIds:mapping.map(box=>box.id),warnings:['Original EasyPost labels are saved locally. Confirm the printed label on every box. Final provider fees and carrier invoice adjustments can differ from this estimate.',...(s.customs?.version===2?['International shipment: recipient pays import duties and taxes. Print and attach the required original carrier documents; follow the carrier’s instructions.']:[])]};
}

/** Recovery only retrieves the exact saved remote object. It never posts a buy,
 * creates a replacement shipment, or sends anything to the Windows printer. */
export async function recoverEasyPostShipment(job,c,options={}){
  assertOriginalShippingCredentials(job,c);
  const s=job?.shipment,built=validateEasyPostShipment(s,c),meta=s.carrierOptions;
  const remote=await request(`/${meta.kind==='order'?'orders':'shipments'}/${meta.remoteId}`,c,options);
  try{return await readPurchaseResult(s,c,built,remote,options);}catch{throw new CarrierError('RECOVERY_NOT_READY','EasyPost did not return every complete original label for this saved shipment. Keep the hold and check the EasyPost account; no new label was bought.');}
}

/** Read-only cancellation identity. This deliberately does not rebuild a new
 * rate/label request or consult today's printer/media/eligibility profile. */
export function assertEasyPostCancellationObject(job,c,remote,{sequenceNumber}={}){
  assertOriginalShippingCredentials(job,c);
  const s=job?.shipment,meta=s?.carrierOptions,pieces=meta?.children;
  if(meta?.provider!=='easypost'||meta.environment!==c?.environment||meta.carrierAccountId!==c?.accountId||!['shipment','order'].includes(meta.kind)||!Array.isArray(pieces)||!pieces.length||pieces.length>20||new Set(pieces.map(piece=>piece.id)).size!==pieces.length||pieces.some((piece,index)=>piece.sequenceNumber!==index+1||!id(piece.id,'shp')))fail('INVALID_RESPONSE','The original cancellation source is unavailable.');
  const sender=normalizeSender(s.sender),from=address(s.origin),to=address(s.destination),returning=sender?address({...sender.address,contact:{name:sender.name,phone:sender.phone}}):from;
  const checkAddresses=value=>sameAddress(value.to_address,to)&&sameAddress(value.from_address,from)&&sameAddress(value.return_address,returning);
  const checkChild=(child,expected)=>{const saved=job.packages?.find(row=>row.sequenceNumber===expected.sequenceNumber),selected=child?.selected_rate;
    if(!child||child.id!==expected.id||child.mode!==mode(c)||child.reference!==expected.reference||child.tracking_code!==saved?.trackingNumber||!saved?.trackingNumber||!checkAddresses(child)||selected?.mode!==mode(c)||selected.carrier!==NAMES[c.carrier]||selected.carrier_account_id!==c.accountId||selected.service!==meta.serviceCode||child.order_id!==undefined&&child.order_id!==null&&child.order_id!==(meta.kind==='order'?meta.remoteId:null))fail('INVALID_RESPONSE','The carrier did not confirm this exact original box and account.');
  };
  if(sequenceNumber!==undefined){const expected=pieces.find(row=>row.sequenceNumber===sequenceNumber);if(!expected)fail('INVALID_RESPONSE','The original box is unavailable.');checkChild(remote,expected);return true;}
  if(remote?.id!==meta.remoteId||remote.mode!==mode(c)||!checkAddresses(remote))fail('INVALID_RESPONSE','The original order or shipment did not match.');
  const children=meta.kind==='order'?remote.shipments:[remote];
  if(!Array.isArray(children)||children.length!==pieces.length||new Set(children.map(child=>child.id)).size!==children.length)fail('INVALID_RESPONSE','The carrier did not return the complete original box group.');
  for(const expected of pieces)checkChild(children.find(child=>child.id===expected.id),expected);return true;
}

export async function voidEasyPostShipment(job,c,options={}){
  const meta=job?.shipment?.carrierOptions;
  if(meta?.provider!=='easypost'||meta.carrierAccountId!==c?.accountId||meta.environment!==c?.environment)fail('VOID_UNSUPPORTED','Use the EasyPost account that created the labels to request the refund.');
  const firstId=meta.kind==='order'?meta.children?.[0]?.id:meta.remoteId;
  if(!id(firstId,'shp'))fail('VOID_UNSUPPORTED','This label group needs a refund check in the EasyPost dashboard.');
  let response;
  try{
    response=await request(`/shipments/${firstId}/refund`,c,{...options,method:'POST',body:{}});
  }catch{
    fail('VOID_UNKNOWN','EasyPost could not confirm the request. Check the refund status on this saved shipment before taking any other action.');
  }
  if(response?.id!==firstId||!['submitted','refunded','rejected','not_applicable'].includes(response.refund_status))
    fail('VOID_UNKNOWN','EasyPost did not confirm a refund result for the original label. Check the refund status on this saved shipment.');
  const group=meta.kind==='order';
  const messages={
    submitted:group?'Postage refund pending. Use Check cancellation status to see the result for each box.':'Postage refund pending. EasyPost received the request for this label.',
    refunded:group?'EasyPost reports a refund for the first box. Check cancellation status for every box before treating the whole shipment as refunded.':'EasyPost reports the original label refunded. Check carrier billing for the credit.',
    rejected:'EasyPost reports the postage refund was rejected. Check the original account for the reason.',
    not_applicable:'EasyPost reports that a refund does not apply to this label. Check the original account for billing details.',
  };
  return {status:response.refund_status==='refunded'&&!group?'voided':'void_requested',message:messages[response.refund_status],warnings:[]};
}

export function normalizeVerificationAddress(input){
  if(!isObject(input))fail('INVALID_SHIPMENT','Enter the delivery address before checking it.');
  const result={};for(const[key,max]of [['street1',100],['street2',100],['city',80],['state',30],['postalCode',20],['countryCode',2]]){const raw=input[key]??'';if(typeof raw!=='string'||raw.length>max||/[\u0000-\u001f\u007f<>]/.test(raw))fail('INVALID_SHIPMENT','Use plain-text delivery address fields.');result[key]=raw.trim();}
  result.countryCode=result.countryCode.toUpperCase();
  if(!result.street1||!result.city||!/^[A-Z]{2}$/.test(result.countryCode)||['US','CA'].includes(result.countryCode)&&(!result.state||!result.postalCode))fail('INVALID_SHIPMENT','Finish the delivery street, city, state and postal code first.');
  return result;
}
export async function verifyEasyPostAddress(input,c,options={}){
  const original=normalizeVerificationAddress(input);
  const remote=await request('/addresses',c,{...options,method:'POST',body:{address:{street1:original.street1,street2:original.street2,city:original.city,state:original.state,zip:original.postalCode,country:original.countryCode},verify:true}});
  if(!id(remote?.id,'adr')||remote.mode!==mode(c))fail('INVALID_RESPONSE','The address check returned an unexpected Test or Live response.');
  const suggested=normalizeVerificationAddress({street1:remote.street1,street2:remote.street2||'',city:remote.city,state:remote.state||'',postalCode:remote.zip||'',countryCode:remote.country});
  if(suggested.countryCode!==original.countryCode)fail('INVALID_RESPONSE','The address check returned a different destination country.');
  if(typeof remote.residential==='boolean')suggested.residential=remote.residential;
  const verified=c.environment==='production'&&remote.verifications?.delivery?.success===true;
  return {environment:c.environment,status:verified?'verified':'not_verified',original,suggested,changed:Object.keys(original).some(key=>normal(original[key])!==normal(suggested[key])),message:verified?'Delivery address checked by EasyPost. Review any proposed corrections.':c.environment!=='production'?'Test address response. This does not verify a real delivery address.':'EasyPost could not confirm this delivery address. Check it with the customer before continuing.'};
}

const TRACKING_STATUSES=new Set(['unknown','pre_transit','in_transit','out_for_delivery','delivered','available_for_pickup','return_to_sender','failure','cancelled','error']);
const validTime=value=>typeof value==='string'&&value.length<=50&&Number.isFinite(Date.parse(value))?value:null;
export async function readEasyPostTracking(job,c,options={}){
  assertOriginalShippingCredentials(job,c);
  if(!['purchased','void_requested','voided'].includes(job?.status))fail('TRACKING_NOT_READY','Tracking is available after the original labels have been purchased and saved.');
  const shipment=job.shipment,meta=shipment?.carrierOptions,built=validateEasyPostShipment(shipment,c),remote=await request(`/${meta.kind==='order'?'orders':'shipments'}/${meta.remoteId}`,c,options),mapping=checkedRemote(remote,built,c,meta),children=meta.kind==='order'?remote.shipments:[remote];
  const boxes=[];
  for(const box of mapping){
    const child=children.find(item=>item.id===box.id),saved=(job.packages||[]).find(item=>item.sequenceNumber===box.sequenceNumber),trackingNumber=saved?.trackingNumber||(mapping.length===1?job.trackingNumber:null);
    if(!trackingNumber||child.tracking_code!==trackingNumber)fail('INVALID_RESPONSE','The carrier tracking reference does not match this saved box.');
    let tracker=child.tracker;
    if(id(tracker?.id,'trk')&&!TRACKING_STATUSES.has(tracker.status))tracker=await request(`/trackers/${tracker.id}`,c,options);
    if(!tracker){boxes.push({sequenceNumber:box.sequenceNumber,trackingNumber,status:'unknown',message:'The carrier has not supplied tracking events yet.',events:[]});continue;}
    if(!id(tracker.id,'trk')||tracker.mode!==mode(c)||tracker.tracking_code!==trackingNumber||tracker.carrier!==NAMES[c.carrier]||tracker.shipment_id&&tracker.shipment_id!==child.id||!TRACKING_STATUSES.has(tracker.status))fail('INVALID_RESPONSE','The carrier returned tracking for a different box, carrier or environment.');
    const events=(Array.isArray(tracker.tracking_details)?tracker.tracking_details:[]).slice(-30).map(event=>({at:validTime(event.datetime),message:plain(event.message,240),status:TRACKING_STATUSES.has(event.status)?event.status:'unknown',location:[plain(event.tracking_location?.city,80),plain(event.tracking_location?.state,30),plain(event.tracking_location?.country,2)].filter(Boolean).join(', ')})).filter(event=>event.at&&event.message);
    boxes.push({sequenceNumber:box.sequenceNumber,trackingNumber,status:tracker.status,updatedAt:validTime(tracker.updated_at),estimatedDelivery:validTime(tracker.est_delivery_date),message:events.at(-1)?.message||'Carrier tracking status',events});
  }
  return {provider:'easypost',environment:c.environment,boxes};
}
