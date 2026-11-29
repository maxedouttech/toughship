import {CarrierError, requestJson, parseUsd} from './common.mjs';
import {resolveCachedOAuthToken} from './oauth-cache.mjs';
import {assertLegacyPackaging,getShipmentPackages} from '../packages.mjs';

const domesticClasses=['USPS_GROUND_ADVANTAGE','PRIORITY_MAIL','PRIORITY_MAIL_EXPRESS'];
const internationalClasses=['FIRST-CLASS_PACKAGE_INTERNATIONAL_SERVICE','PRIORITY_MAIL_INTERNATIONAL','PRIORITY_MAIL_EXPRESS_INTERNATIONAL'];
const names={USPS_GROUND_ADVANTAGE:'USPS Ground Advantage',PRIORITY_MAIL:'USPS Priority Mail',PRIORITY_MAIL_EXPRESS:'USPS Priority Mail Express','FIRST-CLASS_PACKAGE_INTERNATIONAL_SERVICE':'USPS First-Class Package International',PRIORITY_MAIL_INTERNATIONAL:'USPS Priority Mail International',PRIORITY_MAIL_EXPRESS_INTERNATIONAL:'USPS Priority Mail Express International'};
const matchesBasis=(actual,requested)=>requested==='COMMERCIAL' ? ['COMMERCIAL','COMMERCIAL_BASE','COMMERCIAL_PLUS'].includes(actual) : actual===requested;

function usablePackage(rate, mailClass, international) {
  if(rate?.mailClass !== mailClass) return false;
  const description=rate.description || '';
  if(/flat.?rate|cubic|ecompro|presort|\bDDU\b|\bDNDC\b|\bDSCF\b|\bNDC\b|\bSCF\b/i.test(description)) return false;
  if(rate.destinationEntryFacilityType && !['NONE',...(international ? ['INTERNATIONAL_SERVICE_CENTER'] : [])].includes(rate.destinationEntryFacilityType)) return false;
  const supported=international ? ['SP','PA','LE'] : ['SP','PA','DR','OS'];
  return rate.rateIndicator ? supported.includes(rate.rateIndicator) : /single[ -]?piece/i.test(description);
}

function extrasFor(shipment, mailClass, international) {
  const extras=[];
  if(!international) {
    const express=mailClass==='PRIORITY_MAIL_EXPRESS';
    extras.push(express ? 986 : 920); // Explicit set prevents returning every available, billable add-on.
    if(shipment.signature === 'signature') extras.push(express ? 981 : 921);
    if(shipment.signature === 'adult') extras.push(922);
  }
  if(shipment.declaredValueCents > 0) {
    extras.push(!international && mailClass==='PRIORITY_MAIL_EXPRESS' ? 925 : shipment.declaredValueCents <= 50_000 ? 930 : 931);
  }
  return extras;
}

async function singleRates(shipment, credentials, options = {}, sharedAuth) {
  if(!credentials || !['production','sandbox'].includes(credentials.environment) || !credentials.clientId || !credentials.clientSecret || !['RETAIL','COMMERCIAL','CONTRACT'].includes(credentials.pricingType)) {
    throw new CarrierError('SETUP_REQUIRED','Finish the USPS API connection and choose the actual postage pricing type in Store setup.');
  }
  if(credentials.pricingType === 'CONTRACT' && !/^\d+$/.test(credentials.accountNumber || '')) throw new CarrierError('SETUP_REQUIRED','USPS contract pricing requires the EPS payment account associated with the contract.');
  const international=shipment.origin.countryCode !== shipment.destination.countryCode;
  if(international && shipment.signature !== 'none') throw new CarrierError('UNSUPPORTED_OPTIONS','USPS international signature options need confirmation on the USPS website. Automatic USPS international rates are unavailable for this signature request.');
  const base=`https://${credentials.environment==='sandbox' ? 'apis-tem' : 'apis'}.usps.com`;
  const authorize=async()=>({access_token:await resolveCachedOAuthToken(['usps',credentials.environment,credentials.clientId,credentials.clientSecret],()=>requestJson(`${base}/oauth2/v3/token`,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({client_id:credentials.clientId,client_secret:credentials.clientSecret,grant_type:'client_credentials'})},options),options)});
  const token=await(sharedAuth?(sharedAuth.promise??=authorize()):authorize());
  if(!token || typeof token.access_token !== 'string' || !token.access_token || /[\r\n]/.test(token.access_token)) throw new CarrierError('AUTH_FAILED','USPS did not authorize the API connection. Check app access and credentials in Store setup.');
  const classes=international ? internationalClasses : domesticClasses;
  const outcomes=await Promise.allSettled(classes.map(async mailClass=>{
    const extraServices=extrasFor(shipment,mailClass,international);
    const payload={originZIPCode:shipment.origin.postalCode.slice(0,5),weight:shipment.weight.pounds,length:shipment.dimensions.length,width:shipment.dimensions.width,height:shipment.dimensions.height,mailClass,priceType:credentials.pricingType,mailingDate:shipment.shipDate,extraServices};
    if(international) Object.assign(payload,{foreignPostalCode:shipment.destination.postalCode || '',destinationCountryCode:shipment.destination.countryCode,requestDutiesTaxesFees:false});
    else payload.destinationZIPCode=shipment.destination.postalCode.slice(0,5);
    if(shipment.declaredValueCents > 0) payload.itemValue=shipment.declaredValueCents/100;
    if(credentials.pricingType==='CONTRACT') Object.assign(payload,{accountType:'EPS',accountNumber:credentials.accountNumber});
    // International total-rates may enumerate every add-on when no extras are requested.
    // The documented base-rates-list operation returns complete base totals without them.
    const baseOnly=international && extraServices.length===0;
    if(baseOnly) { delete payload.extraServices; delete payload.requestDutiesTaxesFees; }
    const operation=baseOnly ? 'base-rates-list' : 'total-rates';
    const response=await requestJson(`${base}/${international ? 'international-prices' : 'prices'}/v3/${operation}/search`,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json',Authorization:`Bearer ${token.access_token}`},body:JSON.stringify(payload)},options);
    if(!response || !Array.isArray(response.rateOptions)) throw new CarrierError('INVALID_RESPONSE','USPS returned an incomplete pricing response. Confirm this service on the USPS website.');
    const candidates=[];
    for(const option of response.rateOptions) {
      if(!option || !Array.isArray(option.rates) || option.rates.length!==1) continue;
      const rate=option.rates[0];
      if(!usablePackage(rate,mailClass,international) || !matchesBasis(rate.priceType,credentials.pricingType)) continue;
      // Prices APIs are denominated in USD. Explicitly reject a contradictory currency if supplied.
      if([option.currency,option.currencyCode,rate.currency,rate.currencyCode].some(value=>value && value!=='USD')) continue;
      const included=Array.isArray(option.extraServices) ? option.extraServices : [];
      const required=extraServices.filter(code=>![920,986].includes(code));
      if(required.some(code=>!included.some(extra=>String(extra?.extraService)===String(code) && parseUsd(extra.price)!==null && !(extra.warnings?.length)))) continue;
      if(included.some(extra=>parseUsd(extra?.price)===null || (parseUsd(extra.price)>0 && !extraServices.includes(Number(extra.extraService))))) continue;
      // totalBasePrice already includes fees. totalPrice includes the requested extra services.
      const baseCents=parseUsd(option.totalPrice ?? (required.length===0 && included.every(extra=>parseUsd(extra?.price)===0) ? option.totalBasePrice : null));
      if(!Number.isSafeInteger(baseCents) || baseCents<=0) continue;
      const warnings=[];
      if(international) warnings.push('Import duties, taxes, brokerage, and destination charges are excluded; the recipient may need to pay them.');
      if(credentials.pricingType!=='CONTRACT') warnings.push(credentials.pricingType==='RETAIL' ? 'Published USPS retail postage. This is not a negotiated account rate.' : 'Published USPS commercial postage. Confirm that the postage purchase method qualifies for these rates.');
      if((Array.isArray(rate.warnings) && rate.warnings.length) || (Array.isArray(option.warnings) && option.warnings.length) || included.some(extra=>extra?.warnings?.length)) warnings.push('USPS returned a pricing notice. Confirm service eligibility and the final price before purchasing postage.');
      const carrierOptions=Object.fromEntries(['rateIndicator','processingCategory','destinationEntryFacilityType','priceType','SKU'].filter(key=>typeof rate[key]==='string').map(key=>[key,rate[key]]));
      candidates.push({carrier:'usps',serviceCode:mailClass,serviceName:names[mailClass],baseCents,currency:'USD',deliveryDate:null,deliveryText:null,pricingBasis:credentials.pricingType==='CONTRACT' ? 'account' : credentials.pricingType.toLowerCase(),carrierOptions,warnings});
    }
    // Several equivalent single-piece options can exist. Pick the carrier's eligible lowest total.
    candidates.sort((a,b)=>a.baseCents-b.baseCents);
    return candidates[0] || null;
  }));
  const failures=outcomes.filter(result=>result.status==='rejected');
  const fatal=failures.find(result=>['AUTH_FAILED','CANCELLED'].includes(result.reason?.code));
  if(fatal) throw fatal.reason;
  const rates=outcomes.filter(result=>result.status==='fulfilled' && result.value).map(result=>result.value);
  if(!rates.length && failures.length) throw failures[0].reason;
  return {rates,warnings:[...(failures.length ? ['Some USPS services could not be priced. The available services are shown; use the USPS website to confirm other options.'] : []),...(!rates.length ? ['USPS returned no eligible prices for your own box with the requested options and pricing type. Confirm this shipment on the USPS website.'] : [])]};
}

/** USPS rates each actual box separately; only services available for EVERY box survive. */
export async function getRates(shipment,credentials,options={}){
  assertLegacyPackaging(shipment);
  const packages=getShipmentPackages(shipment);
  if(packages.length===1)return singleRates(shipment,credentials,options);
  const controller=new AbortController(),deadline=AbortSignal.timeout(35000),signal=AbortSignal.any([controller.signal,deadline,...(options.signal?[options.signal]:[])]),sharedAuth={},results=new Array(packages.length);
  let next=0,failure=null;
  await Promise.all(Array.from({length:Math.min(3,packages.length)},async()=>{
    while(!signal.aborted){const index=next++;if(index>=packages.length)return;const piece=packages[index];
      try{results[index]=await singleRates({...shipment,packages:undefined,...piece},credentials,{...options,signal},sharedAuth);}
      catch(error){failure??=new CarrierError(error?.code||'CARRIER_UNAVAILABLE',`USPS Box ${index+1} could not be fully priced. ${error?.name==='CarrierError'?error.message:'Check all boxes on the USPS website.'}`);controller.abort();return;}
    }
  }));
  if(failure)throw failure;
  if(results.filter(Boolean).length!==packages.length)throw new CarrierError('TIMEOUT','USPS could not price every box in time. Check the full shipment on its website.');
  const maps=results.map(result=>new Map(result.rates.map(rate=>[`${rate.serviceCode}:${rate.pricingBasis}`,rate]))),rates=[];
  for(const[key,first]of maps[0]){
    const matching=maps.map(map=>map.get(key));if(matching.some(value=>!value))continue;
    const baseCents=matching.reduce((sum,rate)=>sum+rate.baseCents,0);if(!Number.isSafeInteger(baseCents)||baseCents<=0)continue;
    rates.push({...first,baseCents,packageCount:packages.length,deliveryDate:null,deliveryText:null,carrierOptions:{multiPieceWebsiteOnly:true},warnings:[...new Set(matching.flatMap(rate=>rate.warnings||[])),`USPS total combines ${packages.length} individually priced boxes using the same service. Complete their separate labels on the USPS website; grouped automatic purchases are not enabled.`]});
  }
  return {rates,warnings:[...new Set(results.flatMap(result=>result.warnings||[])),...(!rates.length?['No USPS service could be priced for every box. No partial shipment total was shown.']:[])]};
}
