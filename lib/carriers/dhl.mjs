import {CarrierError, requestJson, parseUsd} from './common.mjs';
import {assertLegacyPackaging,getShipmentPackages} from '../packages.mjs';

const invalid = () => new CarrierError('INVALID_RESPONSE', 'DHL did not return a complete USD account quote for these options. Confirm this shipment on the DHL website.');
const internationalWarning = 'Import duties, taxes, brokerage, and destination charges are excluded; the recipient may need to pay them.';

function address(value) {
  const result = {postalCode:value.postalCode || '', cityName:value.city, countryCode:value.countryCode};
  if(value.state) result.provinceCode = value.state;
  for(const [index, line] of (value.streetLines || []).slice(0,3).entries()) {
    if(line.length > 45) throw new CarrierError('UNSUPPORTED_ADDRESS','DHL needs each street address line to be 45 characters or fewer. Confirm a longer address on the DHL website.');
    result[`addressLine${index+1}`] = line;
  }
  return result;
}

// DHL requires origin-local time with its UTC offset, including the selected date's DST.
function plannedDate(shipment, options) {
  const zone = shipment.origin.timeZone || options.originTimeZone;
  if(!zone) throw new CarrierError('SETUP_REQUIRED','Choose the store time zone in Store setup before requesting DHL rates.');
  try {
    const formatter = new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',timeZoneName:'longOffset'});
    const parts = stamp => Object.fromEntries(formatter.formatToParts(new Date(stamp)).map(p=>[p.type,p.value]));
    const now = (options.now || Date.now)();
    const current = parts(now);
    const today = `${current.year}-${current.month}-${current.day}`;
    let local;
    if(shipment.shipDate === today) {
      local = parts(now + 30*60_000);
      if(`${local.year}-${local.month}-${local.day}` !== today) throw new CarrierError('SHIPMENT_REJECTED','Select the next shipping date for DHL; today is too close to midnight.');
    } else {
      local = parts(`${shipment.shipDate}T12:00:00Z`);
      local.hour = '12'; local.minute = '00'; local.second = '00';
    }
    const offset = local.timeZoneName === 'GMT' ? 'GMT+00:00' : local.timeZoneName;
    return `${shipment.shipDate}T${local.hour}:${local.minute}:${local.second}${offset}`;
  } catch(error) {
    if(error instanceof CarrierError) throw error;
    throw new CarrierError('SETUP_REQUIRED','Choose a valid store time zone in Store setup before requesting DHL rates.');
  }
}

export async function getRates(shipment, credentials, options = {}) {
  assertLegacyPackaging(shipment);
  if(!credentials || !['production','sandbox'].includes(credentials.environment) || !credentials.username || !credentials.password || !/^\d{9}$/.test(credentials.accountNumber || '')) {
    throw new CarrierError('SETUP_REQUIRED','Finish the DHL API connection in Store setup. Use MyDHL API credentials and a nine-digit shipping account.');
  }
  if(shipment.signature !== 'none') throw new CarrierError('UNSUPPORTED_OPTIONS','DHL signature options need confirmation on the DHL website. Automatic DHL rates are unavailable while a signature option is selected.');
  const pieces = getShipmentPackages(shipment);
  const insured = pieces.reduce((sum,piece)=>sum+(piece.declaredValueCents || 0),0);
  if(insured > 0 && shipment.contents?.kind === 'documents') throw new CarrierError('UNSUPPORTED_OPTIONS','DHL document protection needs confirmation on the DHL website. Automatic DHL rates cannot include this protection option.');
  const international = shipment.origin.countryCode !== shipment.destination.countryCode;
  const payload = {
    customerDetails:{shipperDetails:address(shipment.origin),receiverDetails:address(shipment.destination)},
    accounts:[{typeCode:'shipper',number:credentials.accountNumber}],
    plannedShippingDateAndTime:plannedDate(shipment, options),
    unitOfMeasurement:'imperial',
    isCustomsDeclarable:international && shipment.contents?.kind !== 'documents',
    estimatedDeliveryDate:{isRequested:true,typeCode:'QDDC'},
    nextBusinessDay:false,
    packages:pieces.map(piece=>({weight:Math.ceil(piece.weight.pounds*1000)/1000,dimensions:{length:piece.dimensions.length,width:piece.dimensions.width,height:piece.dimensions.height}}))
  };
  if(international && shipment.contents?.valueCents > 0) payload.monetaryAmount=[{typeCode:'declaredValue',value:shipment.contents.valueCents/100,currency:'USD'}];
  if(insured > 0) {
    payload.valueAddedServices=[{serviceCode:'II',value:insured/100,currency:'USD'}];
    (payload.monetaryAmount ||= []).push({typeCode:'insuredValue',value:insured/100,currency:'USD'});
  }
  const base = `https://express.api.dhl.com/mydhlapi${credentials.environment === 'sandbox' ? '/test' : ''}`;
  const response = await requestJson(`${base}/rates`,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json',Authorization:`Basic ${Buffer.from(`${credentials.username}:${credentials.password}`).toString('base64')}`},body:JSON.stringify(payload)},options);
  if(!response || !Array.isArray(response.products)) throw invalid();
  const rates=[];
  for(const product of response.products) {
    if(!product || typeof product.productCode !== 'string' || typeof product.productName !== 'string') continue;
    // BILLC is the account's billing total. PULCL is a public rate, not this account's price.
    const totals = (Array.isArray(product.totalPrice) ? product.totalPrice : []).filter(total=>total?.currencyType === 'BILLC' && total.priceCurrency === 'USD');
    if(totals.length !== 1) continue;
    const baseCents = parseUsd(totals[0].price);
    if(!Number.isSafeInteger(baseCents) || baseCents <= 0) continue;
    if(insured > 0) {
      const included = (Array.isArray(product.detailedPriceBreakdown) ? product.detailedPriceBreakdown : []).some(group=>group?.currencyType==='BILLC' && group.priceCurrency==='USD' && Array.isArray(group.breakdown) && group.breakdown.some(item=>item?.serviceCode==='II' && parseUsd(item.price) !== null));
      if(!included) continue; // Never show an uninsured freight quote as an insured total.
    }
    const estimate = product.deliveryCapabilities?.estimatedDeliveryDateAndTime;
    const deliveryDate = typeof estimate === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(estimate) ? estimate.slice(0,10) : null;
    const warnings=['DHL estimates depend on tender time, address validation, and daily cutoff. Final carrier charges can change after inspection.'];
    if(international) warnings.push(internationalWarning);
    rates.push({carrier:'dhl',serviceCode:product.productCode,serviceName:product.productName,packageCount:pieces.length,baseCents,currency:'USD',deliveryDate,deliveryText:deliveryDate ? `Estimated ${deliveryDate}` : null,pricingBasis:'account',warnings});
  }
  if(!rates.length && response.products.length) throw invalid();
  return {rates,warnings:rates.length ? [] : ['DHL returned no services for these package details and options.']};
}
