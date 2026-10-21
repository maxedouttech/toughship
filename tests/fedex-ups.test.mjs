import test from 'node:test';
import assert from 'node:assert/strict';
import { getRates as fedexRates } from '../lib/carriers/fedex.mjs';
import { getRates as upsRates } from '../lib/carriers/ups.mjs';

const credentials = { environment: 'sandbox', clientId: 'fixture-client', clientSecret: 'fixture-secret-DO-NOT-ECHO', accountNumber: 'A12345' };
const shipment = {
  shipDate: '2026-10-21',
  origin: { streetLines: ['100 Main St'], city: 'Modesto', state: 'CA', postalCode: '95354', countryCode: 'US' },
  destination: { streetLines: ['20 Broadway'], city: 'New York', state: 'NY', postalCode: '10001', countryCode: 'US', residential: true },
  weight: { pounds: 2.5 }, dimensions: { length: 12, width: 8, height: 6, unit: 'IN' },
  packaging: 'CUSTOM', declaredValueCents: null, signature: 'none', pickupMethod: 'dropoff',
  contents: { description: 'Cotton shirts', valueCents: 5000, kind: 'goods', countryOfManufacture: 'VN' }, dutiesPayer: 'recipient',
};

function fixture(payload, { auth = { access_token: 'fixture-bearer' }, status = 200 } = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, ...init });
    return new Response(JSON.stringify(calls.length === 1 ? auth : payload), { status: calls.length === 1 ? 200 : status });
  };
  return { calls, fetchImpl };
}

function fedexReply(overrides = {}) {
  return { output: { rateReplyDetails: [{
    serviceType: 'FEDEX_GROUND', serviceName: 'FedEx Ground',
    signatureOptionType: 'SERVICE_DEFAULT',
    commit: { dateDetail: { dayFormat: '2026-10-26T18:00:00' }, transitDays: { description: '3 Business Days' } },
    ratedShipmentDetails: [
      { rateType: 'LIST', totalNetCharge: 99.99, shipmentRateDetail: { currency: 'USD' } },
      { rateType: 'ACCOUNT', totalNetCharge: 15.81, totalBaseCharge: 12.32, totalNetChargeWithDutiesAndTaxes: 30.81,
        shipmentRateDetail: { currency: 'USD', totalSurcharges: 3.49 } },
    ], ...overrides,
  }] } };
}

function upsReply(overrides = {}) {
  return { RateResponse: {
    Response: { ResponseStatus: { Code: '1' } },
    RatedShipment: [{
      Service: { Code: '03', Description: '' },
      TransportationCharges: { CurrencyCode: 'USD', MonetaryValue: '12.00' },
      ServiceOptionsCharges: { CurrencyCode: 'USD', MonetaryValue: '3.81' },
      TotalCharges: { CurrencyCode: 'USD', MonetaryValue: '99.99' },
      NegotiatedRateCharges: { TotalCharge: { CurrencyCode: 'USD', MonetaryValue: '15.81' } },
      TimeInTransit: { ServiceSummary: { EstimatedArrival: { Arrival: { Date: '20261026' }, BusinessDaysInTransit: '3' } } },
      ...overrides,
    }],
  } };
}

test('FedEx requests account-only rates, includes actual addresses and uses net total once', async () => {
  const f = fixture(fedexReply());
  const result = await fedexRates(shipment, credentials, f);
  assert.equal(f.calls.length, 2);
  assert.equal(f.calls[0].url, 'https://apis-sandbox.fedex.com/oauth/token');
  assert.deepEqual(Object.fromEntries(new URLSearchParams(f.calls[0].body)), {
    grant_type: 'client_credentials', client_id: credentials.clientId, client_secret: credentials.clientSecret,
  });
  assert.equal(f.calls[1].url, 'https://apis-sandbox.fedex.com/rate/v1/rates/quotes');
  const body = JSON.parse(f.calls[1].body);
  assert.deepEqual(body.requestedShipment.rateRequestType, ['ACCOUNT']);
  assert.equal(body.rateRequestControlParameters.returnTransitTimes, true);
  assert.equal(body.requestedShipment.recipient.address.residential, true);
  assert.deepEqual(body.requestedShipment.shipper.address.streetLines, shipment.origin.streetLines);
  assert.equal(body.requestedShipment.shipDateStamp, shipment.shipDate);
  assert.equal(body.requestedShipment.pickupType, 'DROPOFF_AT_FEDEX_LOCATION');
  assert.deepEqual(body.requestedShipment.requestedPackageLineItems[0].weight, { units: 'LB', value: 2.5 });
  assert.equal(result.rates[0].baseCents, 1581);
  assert.equal(result.rates[0].pricingBasis, 'account');
  assert.equal(result.rates[0].deliveryDate, '2026-10-26');
  assert.match(result.warnings.join(' '), /drop-off/);
  assert.ok(!JSON.stringify(result).includes(credentials.accountNumber));
  assert.ok(f.calls.every(call => !/ship\/|label|pickup\/v/.test(call.url)));
});

test('UPS requests negotiated rates and uses their all-in total rather than public or component charges', async () => {
  const f = fixture(upsReply());
  const result = await upsRates(shipment, credentials, f);
  assert.equal(f.calls[0].url, 'https://wwwcie.ups.com/security/v1/oauth/token');
  assert.equal(f.calls[0].headers.Authorization, `Basic ${Buffer.from(`${credentials.clientId}:${credentials.clientSecret}`).toString('base64')}`);
  assert.deepEqual(Object.fromEntries(new URLSearchParams(f.calls[0].body)), { grant_type: 'client_credentials' });
  assert.equal(f.calls[1].url, 'https://wwwcie.ups.com/api/rating/v2409/Shoptimeintransit');
  const request = JSON.parse(f.calls[1].body).RateRequest;
  assert.equal(request.CustomerClassification.Code, '00');
  assert.equal(request.PickupType.Code, '03');
  assert.equal(request.Shipment.Shipper.ShipperNumber, credentials.accountNumber);
  assert.equal(request.Shipment.PaymentDetails.ShipmentCharge[0].BillShipper.AccountNumber, credentials.accountNumber);
  assert.ok(Object.hasOwn(request.Shipment.ShipmentRatingOptions, 'NegotiatedRatesIndicator'));
  assert.ok(Object.hasOwn(request.Shipment.ShipTo.Address, 'ResidentialAddressIndicator'));
  assert.equal(request.Shipment.DeliveryTimeInformation.Pickup.Date, '20261021');
  assert.equal(request.Shipment.Package[0].Dimensions.Length, '12');
  assert.equal(result.rates[0].baseCents, 1581);
  assert.equal(result.rates[0].serviceName, 'UPS Ground');
  assert.equal(result.rates[0].pricingBasis, 'account');
  assert.equal(result.rates[0].deliveryDate, '2026-10-26');
  assert.ok(!JSON.stringify(result).includes(credentials.clientSecret));
  assert.ok(f.calls.every(call => !/shipments|label|pickup\/v/.test(call.url)));
});

test('production endpoints and scheduled-pickup basis are explicit without booking pickup', async () => {
  for (const [fn, response, expectedHost] of [[fedexRates, fedexReply(), 'apis.fedex.com'], [upsRates, upsReply(), 'onlinetools.ups.com']]) {
    const f = fixture(response);
    const result = await fn({ ...shipment, pickupMethod: 'scheduled' }, { ...credentials, environment: 'production' }, f);
    assert.ok(f.calls.every(call => new URL(call.url).hostname === expectedHost));
    const body = JSON.parse(f.calls[1].body);
    assert.equal(body.requestedShipment?.pickupType ?? body.RateRequest.PickupType.Code, fn === fedexRates ? 'USE_SCHEDULED_PICKUP' : '01');
    assert.match(result.warnings.join(' '), /pickup.*fees.*not included/i);
  }
});

test('FedEx carries declared value and signature and excludes an unconfirmed signature', async () => {
  const f = fixture(fedexReply({ signatureOptionType: 'ADULT' }));
  const result = await fedexRates({ ...shipment, signature: 'adult', declaredValueCents: 12345 }, credentials, f);
  const parcel = JSON.parse(f.calls[1].body).requestedShipment.requestedPackageLineItems[0];
  assert.deepEqual(parcel.declaredValue, { amount: 123.45, currency: 'USD' });
  assert.deepEqual(parcel.packageSpecialServices, { specialServiceTypes: ['SIGNATURE_OPTION'], signatureOptionType: 'ADULT' });
  assert.equal(result.rates.length, 1);
  await assert.rejects(fedexRates({ ...shipment, signature: 'signature' }, credentials, fixture(fedexReply())), { code: 'OPTION_NOT_CONFIRMED' });
});

test('UPS carries declared value and correct package-level signature code without confusing shipment-level codes', async () => {
  for (const [signature, code] of [['signature', '2'], ['adult', '3']]) {
    const f = fixture(upsReply());
    const result = await upsRates({ ...shipment, signature, declaredValueCents: 12345 }, credentials, f);
    const options = JSON.parse(f.calls[1].body).RateRequest.Shipment.Package[0].PackageServiceOptions;
    assert.deepEqual(options.DeclaredValue, { CurrencyCode: 'USD', MonetaryValue: '123.45' });
    assert.equal(options.DeliveryConfirmation.DCISType, code);
    assert.match(result.rates[0].warnings.join(' '), /Confirm the same option/);
  }
});

test('international FedEx goods use actual manufacture country and customs value; import amounts are excluded', async () => {
  const international = { ...shipment, destination: { ...shipment.destination, countryCode: 'CA', postalCode: 'M5V 3L9', state: 'ON' } };
  const f = fixture(fedexReply());
  const result = await fedexRates(international, credentials, f);
  const body = JSON.parse(f.calls[1].body).requestedShipment;
  assert.equal(body.documentShipment, false);
  assert.equal(body.customsClearanceDetail.commodities[0].countryOfManufacture, 'VN');
  assert.equal(body.customsClearanceDetail.commodities[0].customsValue.amount, 50);
  assert.equal(body.customsClearanceDetail.commodities[0].description, 'Cotton shirts');
  assert.equal(result.rates[0].baseCents, 1581);
  assert.match(result.warnings.join(' '), /duties, taxes, brokerage/);
  const missingOrigin = { ...international, contents: { ...international.contents, countryOfManufacture: undefined } };
  await assert.rejects(fedexRates(missingOrigin, credentials, fixture(fedexReply())), { code: 'INVALID_CUSTOMS' });
});

test('international UPS goods send actual invoice value and explicit document classification', async () => {
  const international = { ...shipment, destination: { ...shipment.destination, countryCode: 'CA' } };
  const f = fixture(upsReply());
  const result = await upsRates(international, credentials, f);
  const body = JSON.parse(f.calls[1].body).RateRequest.Shipment;
  assert.deepEqual(body.InvoiceLineTotal, { CurrencyCode: 'USD', MonetaryValue: '50.00' });
  assert.equal(body.DeliveryTimeInformation.PackageBillType, '03');
  assert.ok(!Object.hasOwn(body, 'DocumentsOnlyIndicator'));
  assert.match(result.warnings.join(' '), /import charges are not included/);
  await assert.rejects(upsRates({ ...international, contents: { ...international.contents, valueCents: 99 } }, credentials, fixture(upsReply())), { code: 'UNSUPPORTED_OPTION' });
});

test('zero-value international documents are never given an invented customs value', async () => {
  const documents = { ...shipment, destination: { ...shipment.destination, countryCode: 'GB' }, contents: { description: 'Signed contract', valueCents: 0, kind: 'documents' } };
  const fedex = fixture(fedexReply());
  await fedexRates(documents, credentials, fedex);
  const fedexBody = JSON.parse(fedex.calls[1].body).requestedShipment;
  assert.equal(fedexBody.documentShipment, true);
  assert.equal(fedexBody.customsClearanceDetail.commodities[0].customsValue.amount, 0);
  assert.ok(!Object.hasOwn(fedexBody.customsClearanceDetail.commodities[0], 'countryOfManufacture'));
  const ups = fixture(upsReply());
  await assert.rejects(upsRates(documents, credentials, ups), error => error.code === 'UNSUPPORTED_OPTION' && /actual customs value/.test(error.message));
  assert.equal(ups.calls.length, 0, 'Do not drop the requested ship date or invent an invoice value to get a UPS rate.');
});

test('FedEx dimensions round upward once with a visible explanation', async () => {
  const f = fixture(fedexReply());
  const result = await fedexRates({ ...shipment, dimensions: { ...shipment.dimensions, length: 12.2, width: 8.9 } }, credentials, f);
  const dimensions = JSON.parse(f.calls[1].body).requestedShipment.requestedPackageLineItems[0].dimensions;
  assert.deepEqual(dimensions, { length: 13, width: 9, height: 6, units: 'IN' });
  assert.match(result.warnings.join(' '), /rounded up to whole inches/);
});

test('missing account totals fail closed even when a public rate is available', async () => {
  await assert.rejects(fedexRates(shipment, credentials, fixture(fedexReply({ ratedShipmentDetails: [{ rateType: 'LIST', totalNetCharge: 1, currency: 'USD' }] }))), { code: 'ACCOUNT_RATE_UNAVAILABLE' });
  await assert.rejects(upsRates(shipment, credentials, fixture(upsReply({ NegotiatedRateCharges: undefined }))), { code: 'ACCOUNT_RATE_UNAVAILABLE' });
});

test('foreign currency is never relabelled as dollars', async () => {
  await assert.rejects(fedexRates(shipment, credentials, fixture(fedexReply({ ratedShipmentDetails: [{ rateType: 'ACCOUNT', totalNetCharge: 10, shipmentRateDetail: { currency: 'CAD' } }] }))), { code: 'CURRENCY_UNSUPPORTED' });
  await assert.rejects(upsRates(shipment, credentials, fixture(upsReply({ NegotiatedRateCharges: { TotalCharge: { CurrencyCode: 'CAD', MonetaryValue: '10.00' } } }))), { code: 'CURRENCY_UNSUPPORTED' });
});

test('invalid amounts, extra precision and negative amounts cannot become quotes', async () => {
  for (const amount of ['-10', '1e3', '10.001', 'NaN', 0]) {
    await assert.rejects(fedexRates(shipment, credentials, fixture(fedexReply({ ratedShipmentDetails: [{ rateType: 'ACCOUNT', totalNetCharge: amount, currency: 'USD' }] }))), { code: 'INVALID_RESPONSE' });
    await assert.rejects(upsRates(shipment, credentials, fixture(upsReply({ NegotiatedRateCharges: { TotalCharge: { CurrencyCode: 'USD', MonetaryValue: amount } } }))), { code: 'INVALID_RESPONSE' });
  }
});

test('empty responses fail honestly rather than inventing a price or delivery date', async () => {
  await assert.rejects(fedexRates(shipment, credentials, fixture({ output: { rateReplyDetails: [] } })), { code: 'NO_RATES' });
  await assert.rejects(upsRates(shipment, credentials, fixture({ RateResponse: { RatedShipment: [] } })), { code: 'NO_RATES' });
  const noDateFedex = await fedexRates(shipment, credentials, fixture(fedexReply({ commit: {}, operationalDetail: {} })));
  assert.equal(noDateFedex.rates[0].deliveryDate, null);
  assert.equal(noDateFedex.rates[0].deliveryText, null);
  const noDateUps = await upsRates(shipment, credentials, fixture(upsReply({ TimeInTransit: {} })));
  assert.equal(noDateUps.rates[0].deliveryDate, null);
  assert.equal(noDateUps.rates[0].deliveryText, null);
});

test('carrier errors and thrown fetch errors never expose secret-bearing carrier messages', async () => {
  const secret = credentials.clientSecret;
  const errors = [
    [fedexRates, { errors: [{ code: secret, message: `${secret} ${credentials.accountNumber}` }] }],
    [upsRates, { response: { errors: [{ code: secret, message: secret }] } }],
  ];
  for (const [fn, response] of errors) {
    await assert.rejects(fn(shipment, credentials, fixture(response)), error => error.code === 'CARRIER_REJECTED' && !error.message.includes(secret));
    await assert.rejects(fn(shipment, credentials, { fetchImpl: async () => { throw new Error(secret); } }), error => error.code === 'NETWORK_ERROR' && !error.message.includes(secret));
    await assert.rejects(fn(shipment, credentials, fixture(response, { status: 401 })), error => error.code === 'AUTH_FAILED' && !error.message.includes(secret));
  }
});

test('invalid authorization replies and unconfigured credentials fail without a rate call', async () => {
  for (const fn of [fedexRates, upsRates]) {
    const f = fixture({}, { auth: { access_token: 'bad\r\ntoken' } });
    await assert.rejects(fn(shipment, credentials, f), { code: 'AUTH_FAILED' });
    assert.equal(f.calls.length, 1);
    const noCall = fixture({});
    await assert.rejects(fn(shipment, { ...credentials, clientSecret: '' }, noCall), { code: 'NOT_CONFIGURED' });
    assert.equal(noCall.calls.length, 0);
  }
});

test('unsupported signature choices, units and pickup types are not quietly dropped', async () => {
  for (const fn of [fedexRates, upsRates]) {
    for (const invalid of [
      { ...shipment, signature: 'unknown' },
      { ...shipment, dimensions: { ...shipment.dimensions, unit: 'CM' } },
      { ...shipment, pickupMethod: 'book-one-now' },
    ]) {
      const f = fixture({});
      await assert.rejects(fn(invalid, credentials, f), { code: 'INVALID_SHIPMENT' });
      assert.equal(f.calls.length, 0);
    }
  }
});
