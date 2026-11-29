import { CarrierError, requestJson, parseUsd } from './common.mjs';
import { resolveCachedOAuthToken } from './oauth-cache.mjs';
import {assertLegacyPackaging, getShipmentPackages } from '../packages.mjs';

const HOSTS = Object.freeze({ production: 'https://onlinetools.ups.com', sandbox: 'https://wwwcie.ups.com' });
const IMPORT_WARNING = 'Transportation estimate only. Recipient duties, taxes, brokerage and other import charges are not included.';
const SERVICE_NAMES = Object.freeze({
  '01': 'UPS Next Day Air', '02': 'UPS 2nd Day Air', '03': 'UPS Ground',
  '07': 'UPS Worldwide Express', '08': 'UPS Worldwide Expedited', '11': 'UPS Standard',
  '12': 'UPS 3 Day Select', '13': 'UPS Next Day Air Saver', '14': 'UPS Next Day Air Early',
  '54': 'UPS Worldwide Express Plus', '59': 'UPS 2nd Day Air A.M.', '65': 'UPS Worldwide Saver',
});

function fail(code, message) { throw new CarrierError(code, message); }

function validate(shipment, credentials) {
  assertLegacyPackaging(shipment);
  const parcels = getShipmentPackages(shipment);
  if (!credentials || !Object.hasOwn(HOSTS, credentials.environment)
      || !['clientId', 'clientSecret', 'accountNumber'].every(key => typeof credentials[key] === 'string' && credentials[key].trim())) {
    fail('NOT_CONFIGURED', 'UPS needs a client ID, client secret, linked account number and environment in Store setup.');
  }
  if (shipment?.origin?.countryCode !== 'US' || !/^[A-Z]{2}$/.test(shipment?.destination?.countryCode ?? '')
      || !/^\d{4}-\d{2}-\d{2}$/.test(shipment?.shipDate ?? '')
      || shipment?.packaging !== 'CUSTOM' || parcels.some(parcel => parcel.dimensions?.unit !== 'IN'
        || ![parcel.weight?.pounds, parcel.dimensions?.length, parcel.dimensions?.width, parcel.dimensions?.height]
          .every(value => typeof value === 'number' && Number.isFinite(value) && value > 0))) {
    fail('INVALID_SHIPMENT', 'UPS needs a US origin, destination country, shipping date, package weight and all three dimensions.');
  }
  if (!['none', 'signature', 'adult'].includes(shipment.signature)
      || (shipment.declaredValueCents !== null && shipment.declaredValueCents !== undefined
        && (!Number.isSafeInteger(shipment.declaredValueCents) || shipment.declaredValueCents < 0))) {
    fail('INVALID_SHIPMENT', 'Review the signature choice and declared value before requesting UPS rates.');
  }
  if (shipment.pickupMethod !== undefined && !['scheduled', 'dropoff'].includes(shipment.pickupMethod)) {
    fail('INVALID_SHIPMENT', 'Choose scheduled carrier pickup or carrier drop-off for UPS.');
  }
  if (shipment.destination.countryCode !== 'US') {
    if (!['goods', 'documents'].includes(shipment.contents?.kind)
        || !Number.isSafeInteger(shipment.contents?.valueCents) || shipment.contents.valueCents < 0) {
      fail('INVALID_CUSTOMS', 'UPS international rates need the contents type and customs value.');
    }
    if (shipment.contents.valueCents < 100) {
      fail('UNSUPPORTED_OPTION', 'UPS international rate and transit estimates require a customs value of at least $1. Use the UPS website for this package; do not change its actual customs value.');
    }
    if (shipment.dutiesPayer !== 'recipient') {
      fail('UNSUPPORTED_OPTION', 'This UPS comparison supports recipient-paid import duties only.');
    }
  }
}

function address(value, recipient = false) {
  const result = { CountryCode: value.countryCode };
  if (value.streetLines?.length) result.AddressLine = value.streetLines;
  if (value.city) result.City = value.city;
  if (value.state) result.StateProvinceCode = value.state;
  if (value.postalCode) result.PostalCode = value.postalCode;
  if (recipient && value.residential === true) result.ResidentialAddressIndicator = '';
  return result;
}

function makeRequest(shipment, credentials) {
  const parcels = getShipmentPackages(shipment).map(piece => {
  const parcel = {
    PackagingType: { Code: '02' },
    Dimensions: {
      UnitOfMeasurement: { Code: 'IN' },
      Length: String(piece.dimensions.length), Width: String(piece.dimensions.width), Height: String(piece.dimensions.height),
    },
    PackageWeight: { UnitOfMeasurement: { Code: 'LBS' }, Weight: String(piece.weight.pounds) },
  };
  const serviceOptions = {};
  if (piece.declaredValueCents !== null && piece.declaredValueCents !== undefined) {
    serviceOptions.DeclaredValue = { CurrencyCode: 'USD', MonetaryValue: (piece.declaredValueCents / 100).toFixed(2) };
  }
  if (shipment.signature !== 'none') {
    serviceOptions.DeliveryConfirmation = { DCISType: shipment.signature === 'adult' ? '3' : '2' };
  }
  if (Object.keys(serviceOptions).length) parcel.PackageServiceOptions = serviceOptions;
  return parcel;
  });
  const requestShipment = {
    Shipper: { ShipperNumber: credentials.accountNumber, Address: address(shipment.origin) },
    ShipFrom: { Address: address(shipment.origin) },
    ShipTo: { Address: address(shipment.destination, true) },
    PaymentDetails: { ShipmentCharge: [{ Type: '01', BillShipper: { AccountNumber: credentials.accountNumber } }] },
    ShipmentRatingOptions: { NegotiatedRatesIndicator: '' },
    DeliveryTimeInformation: {
      PackageBillType: shipment.contents?.kind === 'documents' ? '02' : '03',
      Pickup: { Date: shipment.shipDate.replaceAll('-', '') },
    },
    Package: parcels,
  };
  if (shipment.destination.countryCode !== 'US') {
    if (shipment.contents.kind === 'documents') requestShipment.DocumentsOnlyIndicator = '';
    // Preserve both the real customs value and the requested shipping date.
    // Values below the API minimum are rejected before making a request.
    requestShipment.InvoiceLineTotal = { CurrencyCode: 'USD', MonetaryValue: (shipment.contents.valueCents / 100).toFixed(2) };
  }
  return { RateRequest: {
    Request: { RequestOption: 'Shoptimeintransit', SubVersion: '2409' },
    PickupType: { Code: shipment.pickupMethod === 'scheduled' ? '01' : '03' },
    CustomerClassification: { Code: '00' },
    Shipment: requestShipment,
  } };
}

function dateFromUps(value) {
  if (typeof value !== 'string' || !/^\d{8}$/.test(value)) return null;
  const day = `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`;
  const parsed = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day ? day : null;
}

function cleanText(value, fallback) {
  return typeof value === 'string' && value.trim() ? value.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 120) : fallback;
}

/** Fetches negotiated transportation estimates only. Never creates a shipment or label. */
export async function getRates(shipment, credentials, options = {}) {
  validate(shipment, credentials);
  const host = HOSTS[credentials.environment];
  const token = await resolveCachedOAuthToken(
    ['ups', credentials.environment, credentials.clientId, credentials.clientSecret, credentials.accountNumber],
    () => requestJson(`${host}/security/v1/oauth/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${credentials.clientId}:${credentials.clientSecret}`, 'utf8').toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json', 'x-merchant-id': credentials.accountNumber,
      },
      body: new URLSearchParams({ grant_type: 'client_credentials' }).toString(),
    }, options),
    options,
  );
  if (typeof token !== 'string' || !token || /[\r\n]/.test(token)) {
    fail('AUTH_FAILED', 'UPS could not authorize these API credentials. Check the linked account and API access.');
  }
  const request = makeRequest(shipment, credentials);
  const requestOption = request.RateRequest.Request.RequestOption;
  const response = await requestJson(`${host}/api/rating/v2409/${requestOption}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json', transactionSrc: 'ShipSimple' },
    body: JSON.stringify(request),
  }, options);
  if ((Array.isArray(response?.response?.errors) && response.response.errors.length)
      || (response?.RateResponse?.Response?.ResponseStatus?.Code && response.RateResponse.Response.ResponseStatus.Code !== '1')) {
    fail('CARRIER_REJECTED', 'UPS could not rate this package. Review its address, dimensions and selected options, then check the UPS website if needed.');
  }
  const warnings = [shipment.pickupMethod === 'scheduled'
    ? 'UPS estimate uses daily carrier pickup. Separate pickup fees are not included.'
    : 'UPS estimate uses carrier counter drop-off. Pickup fees are not included.'];
  if (shipment.destination.countryCode !== 'US') warnings.push(IMPORT_WARNING);
  if (response?.RateResponse?.Response?.Alert?.length) {
    warnings.push('UPS returned a carrier notice. Confirm details on its website before accepting the package.');
  }
  const rawRates = response?.RateResponse?.RatedShipment;
  const details = Array.isArray(rawRates) ? rawRates : rawRates && typeof rawRates === 'object' ? [rawRates] : [];
  const rates = [];
  let skippedAccount = false;
  let skippedCurrency = false;
  let skippedAmount = false;
  for (const detail of details) {
    const code = detail?.Service?.Code;
    if (typeof code !== 'string' || !/^[A-Z0-9]{1,3}$/i.test(code)) continue;
    // Never fall back to public TotalCharges after asking for an account rate.
    const total = detail.NegotiatedRateCharges?.TotalCharge;
    if (!total) { skippedAccount = true; continue; }
    if (total.CurrencyCode !== 'USD') { skippedCurrency = true; continue; }
    const cents = parseUsd(total.MonetaryValue);
    if (cents === null || cents <= 0) { skippedAmount = true; continue; }
    const arrival = detail.TimeInTransit?.ServiceSummary?.EstimatedArrival;
    const date = requestOption === 'Shoptimeintransit' ? dateFromUps(arrival?.Arrival?.Date) : null;
    const transitDays = arrival?.BusinessDaysInTransit;
    const rateWarnings = [...warnings];
    if (detail.RatedShipmentAlert?.length) {
      rateWarnings.push('UPS returned a service notice. Verify service availability and any restrictions on its website.');
    }
    if (shipment.signature !== 'none') {
      rateWarnings.push(`Requested ${shipment.signature === 'adult' ? 'adult signature' : 'signature required'} in the UPS rate. Confirm the same option when purchasing the label.`);
    }
    rates.push({
      carrier: 'ups', serviceCode: code,
      packageCount: getShipmentPackages(shipment).length,
      serviceName: cleanText(detail.Service.Description, SERVICE_NAMES[code] ?? `UPS service ${code}`),
      baseCents: cents, currency: 'USD', deliveryDate: date,
      deliveryText: requestOption === 'Shoptimeintransit' && /^\d{1,2}$/.test(String(transitDays ?? ''))
        ? `Estimated ${Number(transitDays)} business day${Number(transitDays) === 1 ? '' : 's'}` : null,
      pricingBasis: 'account', warnings: rateWarnings,
    });
  }
  if (skippedAccount) warnings.push('Some UPS services did not return a negotiated account rate and were excluded. Public prices are never substituted.');
  if (skippedCurrency) warnings.push('Some UPS services returned a currency other than USD and were excluded.');
  if (skippedAmount) warnings.push('Some UPS services returned an invalid total and were excluded.');
  if (!rates.length) {
    if (skippedAccount) fail('ACCOUNT_RATE_UNAVAILABLE', 'UPS returned no negotiated account rates. Confirm negotiated-rate access and that this account is linked to the API app; public prices were not substituted.');
    if (skippedCurrency) fail('CURRENCY_UNSUPPORTED', 'UPS returned no usable USD account rates. Check the account currency and package on the UPS website.');
    if (skippedAmount) fail('INVALID_RESPONSE', 'UPS returned no usable shipment total. Check the UPS website before quoting.');
    fail('NO_RATES', 'UPS returned no available account services for these package details.');
  }
  return { rates, warnings };
}
