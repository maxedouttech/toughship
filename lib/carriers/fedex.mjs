import { CarrierError, requestJson, parseUsd } from './common.mjs';
import { resolveCachedOAuthToken } from './oauth-cache.mjs';
import {assertLegacyPackaging, getShipmentPackages } from '../packages.mjs';

const HOSTS = Object.freeze({
  production: 'https://apis.fedex.com',
  sandbox: 'https://apis-sandbox.fedex.com',
});
const ACCOUNT_RATE_TYPES = new Set(['ACCOUNT', 'PAYOR_ACCOUNT_SHIPMENT']);
const IMPORT_WARNING = 'Transportation estimate only. Recipient duties, taxes, brokerage and other import charges are not included.';

function fail(code, message) { throw new CarrierError(code, message); }

function validate(shipment, credentials) {
  assertLegacyPackaging(shipment);
  const parcels = getShipmentPackages(shipment);
  if (!credentials || !Object.hasOwn(HOSTS, credentials.environment)
      || !['clientId', 'clientSecret', 'accountNumber'].every(key => typeof credentials[key] === 'string' && credentials[key].trim())) {
    fail('NOT_CONFIGURED', 'FedEx needs an API key, API secret, linked account number and environment in Store setup.');
  }
  if (shipment?.origin?.countryCode !== 'US' || !/^[A-Z]{2}$/.test(shipment?.destination?.countryCode ?? '')
      || !/^\d{4}-\d{2}-\d{2}$/.test(shipment?.shipDate ?? '')
      || shipment?.packaging !== 'CUSTOM' || parcels.some(parcel => parcel.dimensions?.unit !== 'IN'
        || ![parcel.weight?.pounds, parcel.dimensions?.length, parcel.dimensions?.width, parcel.dimensions?.height]
          .every(value => typeof value === 'number' && Number.isFinite(value) && value > 0))) {
    fail('INVALID_SHIPMENT', 'FedEx needs a US origin, destination country, shipping date, package weight and all three dimensions.');
  }
  if (!['none', 'signature', 'adult'].includes(shipment.signature)
      || (shipment.declaredValueCents !== null && shipment.declaredValueCents !== undefined
        && (!Number.isSafeInteger(shipment.declaredValueCents) || shipment.declaredValueCents < 0))) {
    fail('INVALID_SHIPMENT', 'Review the signature choice and declared value before requesting FedEx rates.');
  }
  if (shipment.pickupMethod !== undefined && !['scheduled', 'dropoff'].includes(shipment.pickupMethod)) {
    fail('INVALID_SHIPMENT', 'Choose scheduled carrier pickup or carrier drop-off for FedEx.');
  }
  if (shipment.destination.countryCode !== 'US') {
    if (!['goods', 'documents'].includes(shipment.contents?.kind)
        || !Number.isSafeInteger(shipment.contents?.valueCents) || shipment.contents.valueCents < 0
        || (shipment.contents.kind === 'goods' && (!shipment.contents.description?.trim() || shipment.contents.valueCents <= 0))) {
      fail('INVALID_CUSTOMS', 'FedEx international rates need the contents type, an accurate description and customs value.');
    }
    if (shipment.contents.kind === 'goods' && !/^[A-Z]{2}$/.test(shipment.contents.countryOfManufacture ?? '')) {
      fail('INVALID_CUSTOMS', 'FedEx international goods need the actual country of manufacture. Enter it in package details.');
    }
    if (shipment.dutiesPayer !== 'recipient') {
      fail('UNSUPPORTED_OPTION', 'This FedEx comparison supports recipient-paid import duties only.');
    }
  }
}

function address(value, recipient = false) {
  const result = { countryCode: value.countryCode };
  if (value.streetLines?.length) result.streetLines = value.streetLines;
  if (value.city) result.city = value.city;
  if (value.state) result.stateOrProvinceCode = value.state;
  if (value.postalCode) result.postalCode = value.postalCode;
  if (recipient) result.residential = value.residential === true;
  return result;
}

function makeRequest(shipment, credentials) {
  const parcels = getShipmentPackages(shipment);
  const lineItems = parcels.map(parcel => {
    const lineItem = {
    groupPackageCount: 1,
    weight: { units: 'LB', value: parcel.weight.pounds },
    dimensions: {
      length: Math.ceil(parcel.dimensions.length),
      width: Math.ceil(parcel.dimensions.width),
      height: Math.ceil(parcel.dimensions.height),
      units: 'IN',
    },
  };
  if (parcel.declaredValueCents !== null && parcel.declaredValueCents !== undefined) {
    lineItem.declaredValue = { amount: parcel.declaredValueCents / 100, currency: 'USD' };
  }
  if (shipment.signature !== 'none') {
    lineItem.packageSpecialServices = {
      specialServiceTypes: ['SIGNATURE_OPTION'],
      signatureOptionType: shipment.signature === 'adult' ? 'ADULT' : 'DIRECT',
    };
  }
  return lineItem;
  });
  const requestedShipment = {
    shipper: { address: address(shipment.origin) },
    recipient: { address: address(shipment.destination, true) },
    shipDateStamp: shipment.shipDate,
    pickupType: shipment.pickupMethod === 'scheduled' ? 'USE_SCHEDULED_PICKUP' : 'DROPOFF_AT_FEDEX_LOCATION',
    packagingType: 'YOUR_PACKAGING',
    rateRequestType: ['ACCOUNT'],
    totalPackageCount: parcels.length,
    requestedPackageLineItems: lineItems,
  };
  if (shipment.destination.countryCode !== 'US') {
    const contents = shipment.contents;
    const commodity = {
      description: contents.description?.trim() || 'Documents',
      quantity: 1,
      quantityUnits: 'PCS',
      numberOfPieces: parcels.length,
      weight: { units: 'LB', value: parcels.reduce((sum, parcel) => sum + parcel.weight.pounds, 0) },
      customsValue: { amount: contents.valueCents / 100, currency: 'USD' },
    };
    if (contents.countryOfManufacture) commodity.countryOfManufacture = contents.countryOfManufacture;
    requestedShipment.documentShipment = contents.kind === 'documents';
    requestedShipment.customsClearanceDetail = { commodities: [commodity] };
  }
  return {
    accountNumber: { value: credentials.accountNumber },
    rateRequestControlParameters: { returnTransitTimes: true, servicesNeededOnRateFailure: false },
    requestedShipment,
  };
}

function deliveryDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(value)) return null;
  const day = value.slice(0, 10);
  const parsed = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day ? day : null;
}

function cleanName(value, fallback) {
  return typeof value === 'string' && value.trim() ? value.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 120) : fallback;
}

/** Fetches account transportation estimates only. Never creates a shipment or label. */
export async function getRates(shipment, credentials, options = {}) {
  validate(shipment, credentials);
  const host = HOSTS[credentials.environment];
  const token = await resolveCachedOAuthToken(
    ['fedex', credentials.environment, credentials.clientId, credentials.clientSecret],
    () => requestJson(`${host}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({
        grant_type: 'client_credentials', client_id: credentials.clientId, client_secret: credentials.clientSecret,
      }).toString(),
    }, options),
    options,
  );
  if (typeof token !== 'string' || !token || /[\r\n]/.test(token)) {
    fail('AUTH_FAILED', 'FedEx could not authorize these API credentials. Check the linked account and API access.');
  }
  const response = await requestJson(`${host}/rate/v1/rates/quotes`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(makeRequest(shipment, credentials)),
  }, options);
  if (Array.isArray(response?.errors) && response.errors.length) {
    fail('CARRIER_REJECTED', 'FedEx could not rate this package. Review its address, dimensions and selected options, then check the FedEx website if needed.');
  }
  const warnings = [shipment.pickupMethod === 'scheduled'
    ? 'FedEx estimate uses scheduled carrier pickup. Separate pickup fees are not included.'
    : 'FedEx estimate uses carrier drop-off. Pickup fees are not included.'];
  if (shipment.destination.countryCode !== 'US') warnings.push(IMPORT_WARNING);
  if (getShipmentPackages(shipment).some(parcel => Object.values(parcel.dimensions).some(value => typeof value === 'number' && !Number.isInteger(value)))) {
    warnings.push('FedEx dimensions were rounded up to whole inches as required by its Rate API.');
  }
  if (Array.isArray(response?.output?.alerts) && response.output.alerts.length) {
    warnings.push('FedEx returned a carrier notice. Confirm details on its website before accepting the package.');
  }
  const rates = [];
  let skippedAccount = false;
  let skippedCurrency = false;
  let skippedSignature = false;
  let skippedAmount = false;
  const details = response?.output?.rateReplyDetails;
  for (const detail of Array.isArray(details) ? details : []) {
    if (typeof detail?.serviceType !== 'string' || !/^[A-Z0-9_]{1,80}$/.test(detail.serviceType)) continue;
    if (shipment.signature !== 'none') {
      const expected = shipment.signature === 'adult' ? 'ADULT' : 'DIRECT';
      if ((detail.signatureOptionType ?? detail.operationalDetail?.signatureOptionType) !== expected) {
        skippedSignature = true;
        continue;
      }
    }
    const accountRates = (Array.isArray(detail.ratedShipmentDetails) ? detail.ratedShipmentDetails : [])
      .filter(rate => ACCOUNT_RATE_TYPES.has(rate?.rateType));
    if (!accountRates.length) { skippedAccount = true; continue; }
    let chosen;
    for (const rate of accountRates) {
      const currency = rate.currency ?? rate.shipmentRateDetail?.currency;
      if (currency !== 'USD' || (rate.shipmentRateDetail?.currency && rate.shipmentRateDetail.currency !== 'USD')) {
        skippedCurrency = true;
        continue;
      }
      // totalNetCharge includes transport surcharges. Never add totalSurcharges again
      // or select totalNetChargeWithDutiesAndTaxes for a transportation-only comparison.
      const cents = parseUsd(rate.totalNetCharge);
      if (cents === null || cents <= 0) { skippedAmount = true; continue; }
      if (!chosen || cents < chosen.baseCents) chosen = { baseCents: cents };
    }
    if (!chosen) continue;
    const date = deliveryDate(detail.commit?.dateDetail?.dayFormat)
      ?? deliveryDate(detail.operationalDetail?.deliveryDate)
      ?? deliveryDate(detail.operationalDetail?.commitDate);
    const transit = detail.commit?.transitDays?.description;
    const rateWarnings = [...warnings];
    if (Array.isArray(detail.customerMessages) && detail.customerMessages.some(message => message?.code !== 'REQUEST_COMPLETED')) {
      rateWarnings.push('FedEx returned a service notice. Verify service availability and any restrictions on its website.');
    }
    rates.push({
      carrier: 'fedex', serviceCode: detail.serviceType,
      packageCount: getShipmentPackages(shipment).length,
      serviceName: cleanName(detail.serviceName, `FedEx ${detail.serviceType.replaceAll('_', ' ')}`),
      baseCents: chosen.baseCents, currency: 'USD', deliveryDate: date,
      deliveryText: typeof transit === 'string' && transit.trim() ? `Estimated ${cleanName(transit, '')}` : null,
      pricingBasis: 'account', warnings: rateWarnings,
    });
  }
  if (skippedAccount) warnings.push('Some FedEx services did not return an account rate and were excluded. List prices are never substituted.');
  if (skippedCurrency) warnings.push('Some FedEx services returned a currency other than USD and were excluded.');
  if (skippedSignature) warnings.push('FedEx services that did not confirm the requested signature were excluded.');
  if (skippedAmount) warnings.push('Some FedEx services returned an invalid total and were excluded.');
  if (!rates.length) {
    if (skippedSignature) fail('OPTION_NOT_CONFIRMED', 'FedEx did not confirm the requested signature on a usable rate. Check the package on the FedEx website.');
    if (skippedAccount) fail('ACCOUNT_RATE_UNAVAILABLE', 'FedEx returned no usable account rates. Confirm this account is linked to the API project; list prices were not substituted.');
    if (skippedCurrency) fail('CURRENCY_UNSUPPORTED', 'FedEx returned no usable USD account rates. Check the account currency and package on the FedEx website.');
    if (skippedAmount) fail('INVALID_RESPONSE', 'FedEx returned no usable shipment total. Check the FedEx website before quoting.');
    fail('NO_RATES', 'FedEx returned no available account services for these package details.');
  }
  return { rates, warnings };
}
