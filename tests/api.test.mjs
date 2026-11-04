import {fixturePaymentLedger} from './register-test-ledger.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createAppServer } from '../server.mjs';
import { createApi } from '../lib/api.mjs';
import { createMemoryStore } from '../lib/store.mjs';
import { createSecurity } from '../lib/security.mjs';
import { CarrierError } from '../lib/carriers/common.mjs';

const pin = '824691';

test('a quote crossing the store midnight cannot use a ship date that has passed',async t=>{
  const fixture=await start(t,{clock:{value:Date.UTC(2099,0,2,7,59)}});
  const client=fixture.client();await client.setup();await client.connect('ups');
  const result=await client.request('/api/rates',packageDetails);
  assert.equal(result.status,200);assert.equal(result.body.quotes.length,1);
  fixture.clock.value+=2*60*1000;
  const chosen=await client.request('/api/quote',{id:result.body.quotes[0].id});
  assert.equal(chosen.status,409);assert.equal(chosen.body.code,'STALE_QUOTE');
});
const settings = {
  businessName: 'Fixture Shipping Counter',
  origin: { streetLines: ['123 Fixture Street'], city: 'Modesto', state: 'CA', postalCode: '95354', countryCode: 'US', timeZone: 'America/Los_Angeles' },
  markupPercent: '20', flatFee: '0', pickupMethod: 'dropoff',
};
const packageDetails = {
  country: 'US', destination: '10001', destinationCity: 'New York', destinationState: 'NY', destinationStreet: '20 Fixture Street',
  weightLb: '2', weightOz: '3', length: '12', width: '9', height: '6', shipDate: '2099-01-01',
  addressType: 'residential', packaging: 'own', declaredValue: '', signature: 'none', contents: '',
};
const carrierCredentials = {
  environment: 'production', clientId: 'FAKE-TEST-CLIENT-ID', clientSecret: 'FAKE-TEST-CLIENT-SECRET', accountNumber: 'FAKE-TEST-ACCOUNT',
};

function rate(carrier = 'ups', baseCents = 1000, extra = {}) {
  return { carrier, serviceCode: 'FIXTURE_SERVICE', serviceName: `Fixture ${carrier} service`, baseCents, currency: 'USD',
    deliveryDate: null, deliveryText: null, pricingBasis: 'account', warnings: [], ...extra };
}

async function start(t, { adapters = {}, clock = { value: Date.now() } } = {}) {
  const store = createMemoryStore();
  const security = createSecurity({ store, now: () => clock.value });
  const api = createApi({paymentLedger:fixturePaymentLedger,
    store, security, now: () => clock.value,
    fetchImpl: async () => { throw new Error('Unexpected outbound network request in an API test'); },
    adapters: Object.fromEntries(['dhl', 'fedex', 'ups', 'usps'].map(id => [id, adapters[id] ?? (async () => ({ rates: [rate(id)], warnings: [] }))])),
  });
  const server = await createAppServer({ store, security, apiHandler: api });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));

  function client() {
    let cookie = '';
    let csrfToken = '';
    return {
      async request(path, payload, options = {}) {
        const method = options.method ?? (payload === undefined ? 'GET' : 'POST');
        const headers = { ...(cookie ? { cookie } : {}) };
        if (method !== 'GET') Object.assign(headers, { origin: base, 'content-type': 'application/json', 'x-csrf-token': csrfToken });
        Object.assign(headers, options.headers);
        const response = await fetch(`${base}${path}`, {
          method, headers,
          ...(method !== 'GET' ? { body: options.rawBody ?? JSON.stringify(payload ?? {}) } : {}),
        });
        if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
        const body = await response.json();
        if (body.csrfToken) csrfToken = body.csrfToken;
        return { status: response.status, body, headers: response.headers };
      },
      async setup(overrides = {}) {
        await this.request('/api/session');
        const response = await this.request('/api/setup', { pin, settings: { ...settings, ...overrides } });
        assert.equal(response.status, 200, JSON.stringify(response.body));
        return response;
      },
      async connect(id = 'ups', overrides = {}) {
        const response = await this.request(`/api/carriers/${id}`, { ...carrierCredentials, ...overrides });
        assert.equal(response.status, 200, JSON.stringify(response.body));
        return response;
      },
    };
  }
  return { store, clock, base, client };
}

test('API initializes a real HttpOnly CSRF session and protects setup mutations', async t => {
  const app = await start(t);
  const manager = app.client();
  const initial = await manager.request('/api/session');
  assert.equal(initial.status, 200);
  assert.match(initial.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
  assert.equal(initial.headers.get('cache-control'), 'no-store');
  assert.match(initial.body.csrfToken, /^[a-f0-9]{64}$/);
  assert.deepEqual(initial.body.manager, { configured: false, credentialEpoch:null, unlocked: false, expiresAt:0 });
  const missingToken = await manager.request('/api/setup', { pin, settings }, { headers: { 'x-csrf-token': '' } });
  assert.equal(missingToken.status, 403);
  assert.equal(missingToken.body.code, 'csrf_rejected');
  const crossOrigin = await manager.request('/api/setup', { pin, settings }, { headers: { origin: 'https://untrusted.example' } });
  assert.equal(crossOrigin.status, 403);
  assert.equal(crossOrigin.body.code, 'origin_rejected');
  assert.equal(app.store.read().managerPinHash, null);
  const setup = await manager.setup();
  assert.deepEqual(setup.body.manager, { configured: true, credentialEpoch:app.store.read().ownerSecurity.epoch, unlocked: true, expiresAt:app.clock.value+1800000, idleMinutes:30, leaseId:setup.body.manager.leaseId }); assert.match(setup.body.manager.leaseId,/^[a-f0-9]{48}$/);
  assert.equal(setup.body.settings.markupPercent, '20');
  assert.ok(!app.store.read().managerPinHash.includes(pin));
  const repeated = await manager.request('/api/setup', { pin: '999999', settings });
  assert.equal(repeated.status, 409);
  assert.equal(repeated.body.code, 'already_configured');
});

test('manager credentials remain private in session/setup/settings/carrier responses', async t => {
  const app = await start(t);
  const manager = app.client();
  await manager.setup();
  const connected = await manager.connect('ups');
  assert.equal(connected.body.carriers.find(carrier => carrier.id === 'ups').configured, true);
  assert.equal(app.store.read().carriers.ups.clientSecret, carrierCredentials.clientSecret);
  for (const response of [connected, await manager.request('/api/session'), await manager.request('/api/settings', { ...settings, flatFee: '1.25' })]) {
    const body = JSON.stringify(response.body);
    for (const privateValue of [carrierCredentials.clientSecret, carrierCredentials.clientId, carrierCredentials.accountNumber, app.store.read().managerPinHash, pin]) {
      assert.ok(!body.includes(privateValue), 'Public API response must not return stored credentials or PIN hashes.');
    }
  }
});

test('staff can quote but cannot change rates, origin, credentials or carrier connections', async t => {
  const app = await start(t);
  const manager = app.client();
  await manager.setup();
  await manager.connect();
  const staff = app.client();
  const staffSession = await staff.request('/api/session');
  assert.equal(staffSession.body.manager.unlocked, false);
  for (const [path, payload, options] of [
    ['/api/settings', { ...settings, markupPercent: '0' }, {}],
    ['/api/carriers/ups', { ...carrierCredentials, clientSecret: 'FAKE-REPLACEMENT' }, {}],
    ['/api/carriers/ups', {}, { method: 'DELETE' }],
  ]) {
    const response = await staff.request(path, payload, options);
    assert.equal(response.status, 401);
    assert.equal(response.body.code, 'manager_locked');
  }
  assert.equal(app.store.read().settings.markupPercent, '20');
  assert.equal(app.store.read().carriers.ups.clientSecret, carrierCredentials.clientSecret);
  const search = await staff.request('/api/rates', packageDetails);
  assert.equal(search.status, 200);
  assert.equal(search.body.quotes.length, 1);
  const lock = await manager.request('/api/lock', {});
  assert.equal(lock.body.manager.unlocked, false);
  assert.equal((await manager.request('/api/settings', settings)).status, 401);
  const unlocked = await manager.request('/api/unlock', { pin });
  assert.equal(unlocked.status, 200);
  assert.equal(unlocked.body.manager.unlocked, true);
});

test('server applies protected 20 percent markup plus handling fee and ignores client price overrides', async t => {
  let normalized;
  const app = await start(t, { adapters: { ups: async shipment => { normalized = shipment; return { rates: [rate('ups', 1234)], warnings: [] }; } } });
  const manager = app.client();
  await manager.setup({ flatFee: '2.50' });
  await manager.connect();
  const search = await manager.request('/api/rates', {
    ...packageDetails, origin: '00000', markupPercent: '0', flatFee: '0', baseCents: 1, totalCents: 1,
    settings: { markupPercent: '0', origin: { postalCode: '00000' } },
  });
  assert.equal(search.status, 200);
  const quote = search.body.quotes[0];
  assert.equal(quote.baseCents, 1234);
  assert.equal(quote.markupCents, 497, '20% of $12.34 rounds once to $2.47, plus $2.50 handling.');
  assert.equal(quote.totalCents, 1731);
  assert.equal(normalized.origin.postalCode, '95354');
  assert.equal(normalized.weight.pounds, 2.1875);
  assert.equal(normalized.signature, 'none');
  const selected = await manager.request('/api/quote', { id: quote.id, totalCents: 1, copyAmount: '0.01' });
  assert.equal(selected.status, 200);
  assert.equal(selected.body.copyAmount, '17.31');
  assert.match(selected.body.shippingNote, /17\.31 USD before POS tax/);
  assert.match(selected.body.shippingNote, /Price quote only\. Check shipment history/);
});

test('one carrier failure does not discard other rates and responses contain only safe errors', async t => {
  const app = await start(t, { adapters: {
    ups: async () => ({ rates: [rate('ups', 2000)], warnings: ['Fixture transport warning'] }),
    fedex: async () => { throw new CarrierError('AUTH_FAILED', 'Fixture account connection rejected.'); },
    usps: async () => { throw new Error('FAKE-SECRET-UPSTREAM-DIAGNOSTIC'); },
  } });
  const manager = app.client();
  await manager.setup();
  await manager.connect('ups');
  await manager.connect('fedex');
  await manager.connect('usps');
  const response = await manager.request('/api/rates', packageDetails);
  assert.equal(response.status, 200);
  assert.equal(response.body.quotes.length, 1);
  assert.equal(response.body.quotes[0].carrier, 'ups');
  assert.equal(response.body.quotes[0].totalCents, 2400);
  assert.ok(response.body.quotes[0].warnings.includes('Fixture transport warning'));
  assert.equal(response.body.carriers.find(carrier => carrier.id === 'fedex').status, 'error');
  assert.equal(response.body.carriers.find(carrier => carrier.id === 'fedex').code, 'AUTH_FAILED');
  assert.equal(response.body.carriers.find(carrier => carrier.id === 'usps').status, 'error');
  assert.equal(response.body.carriers.find(carrier => carrier.id === 'dhl').status, 'not_configured');
  assert.ok(!JSON.stringify(response.body).includes('FAKE-SECRET-UPSTREAM'));
  assert.ok(!JSON.stringify((await manager.request('/api/session')).body).includes('FAKE-SECRET-UPSTREAM'));
});

test('a quote belongs to the browser session that requested it and to its latest package search', async t => {
  const app = await start(t);
  const manager = app.client();
  await manager.setup();
  await manager.connect();
  const first = await manager.request('/api/rates', packageDetails);
  const firstId = first.body.quotes[0].id;
  const other = app.client();
  await other.request('/api/session');
  const stolen = await other.request('/api/quote', { id: firstId });
  assert.equal(stolen.status, 409);
  assert.equal(stolen.body.code, 'STALE_QUOTE');
  const second = await manager.request('/api/rates', { ...packageDetails, weightLb: '5' });
  assert.equal(second.status, 200);
  const old = await manager.request('/api/quote', { id: firstId });
  assert.equal(old.status, 409);
  assert.equal(old.body.code, 'STALE_QUOTE');
  assert.equal((await manager.request('/api/quote', { id: second.body.quotes[0].id })).status, 200);
});

test('expired quote totals are rejected using the server clock', async t => {
  const app = await start(t);
  const manager = app.client();
  await manager.setup();
  await manager.connect();
  const search = await manager.request('/api/rates', packageDetails);
  const quote = search.body.quotes[0];
  assert.equal(search.body.expiresAt - search.body.createdAt, 15 * 60 * 1000);
  app.clock.value = quote.expiresAt;
  const stale = await manager.request('/api/quote', { id: quote.id });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.code, 'STALE_QUOTE');
});

test('changing protected markup or credentials invalidates existing prices', async t => {
  const app = await start(t);
  const manager = app.client();
  await manager.setup();
  await manager.connect();
  const first = await manager.request('/api/rates', packageDetails);
  await manager.request('/api/settings', { ...settings, markupPercent: '25' });
  const stale = await manager.request('/api/quote', { id: first.body.quotes[0].id });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.code, 'STALE_QUOTE');
  const second = await manager.request('/api/rates', packageDetails);
  assert.equal(second.body.quotes[0].totalCents, 1250);
  await manager.connect('ups', { clientSecret: 'FAKE-TEST-NEW-SECRET' });
  assert.equal((await manager.request('/api/quote', { id: second.body.quotes[0].id })).status, 409);
});

test('changing or removing an account while rates are in flight cannot authorize an old-account price', async t => {
  for (const mutation of ['replace', 'disconnect']) {
    let enter;
    let release;
    const entered = new Promise(resolve => { enter = resolve; });
    const held = new Promise(resolve => { release = resolve; });
    const app = await start(t, { adapters: { ups: async () => {
      enter();
      await held;
      return { rates: [rate('ups', 1000)], warnings: [] };
    } } });
    const manager = app.client();
    await manager.setup();
    await manager.connect();
    const pending = manager.request('/api/rates', packageDetails);
    await entered;
    if (mutation === 'replace') await manager.connect('ups', { accountNumber: 'FAKE-TEST-OTHER-ACCOUNT' });
    else assert.equal((await manager.request('/api/carriers/ups', {}, { method: 'DELETE' })).status, 200);
    release();
    const search = await pending;
    assert.ok([200, 409].includes(search.status));
    if (search.status === 200) {
      assert.ok(search.body.quotes.length > 0);
      const selected = await manager.request('/api/quote', { id: search.body.quotes[0].id });
      assert.equal(selected.status, 409, `${mutation}: a result from the previous account must not be accepted.`);
      assert.ok(!Object.hasOwn(selected.body, 'copyAmount'));
    }
  }
});

test('an older slow carrier search cannot replace a newer package result', async t => {
  let calls = 0;
  let enter;
  let release;
  const entered = new Promise(resolve => { enter = resolve; });
  const held = new Promise(resolve => { release = resolve; });
  const app = await start(t, { adapters: { ups: async () => {
    calls++;
    if (calls === 1) { enter(); await held; return { rates: [rate('ups', 5000)], warnings: [] }; }
    return { rates: [rate('ups', 1000)], warnings: [] };
  } } });
  const manager = app.client();
  await manager.setup();
  await manager.connect();
  const older = manager.request('/api/rates', packageDetails);
  await entered;
  const newer = await manager.request('/api/rates', { ...packageDetails, weightLb: '5' });
  assert.equal(newer.status, 200);
  release();
  const oldResponse = await older;
  assert.equal(oldResponse.status, 409);
  assert.equal(oldResponse.body.code, 'SUPERSEDED');
  const selected = await manager.request('/api/quote', { id: newer.body.quotes[0].id });
  assert.equal(selected.status, 200);
  assert.equal(selected.body.copyAmount, '12.00');
});

test('sandbox rates are visible as tests and cannot produce a POS copy amount', async t => {
  const app = await start(t);
  const manager = app.client();
  await manager.setup();
  await manager.connect('ups', { environment: 'sandbox' });
  const search = await manager.request('/api/rates', packageDetails);
  assert.equal(search.status, 200);
  const quote = search.body.quotes[0];
  assert.equal(quote.environment, 'sandbox');
  assert.match(quote.warnings.join(' '), /SANDBOX TEST RATE/);
  assert.ok(!Object.hasOwn(quote, 'copyAmount'));
  const selected = await manager.request('/api/quote', { id: quote.id });
  assert.equal(selected.status, 409);
  assert.equal(selected.body.code, 'SANDBOX_QUOTE');
  assert.ok(!Object.hasOwn(selected.body, 'copyAmount'));
});

test('automatic search without a configured carrier or provider gives an actionable setup conflict', async t => {
  const app = await start(t);
  const manager = app.client();
  await manager.setup();
  const response = await manager.request('/api/rates', packageDetails);
  assert.equal(response.status, 409);
  assert.equal(response.body.code, 'NO_CARRIERS');
  assert.match(response.body.error, /Connect .+Store setup/i);
  assert.ok(!Object.hasOwn(response.body, 'quotes'));
});

test('invalid package details fail before calling any carrier; customs details are required', async t => {
  let calls = 0;
  const app = await start(t, { adapters: { ups: async () => { calls++; return { rates: [rate()], warnings: [] }; } } });
  const manager = app.client();
  await manager.setup();
  await manager.connect();
  for (const invalid of [
    { ...packageDetails, destinationCity: '' },
    { ...packageDetails, weightLb: '-2' },
    { ...packageDetails, length: '0' },
    { ...packageDetails, addressType: 'poBox' },
    { ...packageDetails, signature: 'unsupported-signature' },
    { ...packageDetails, packaging: 'carrier' },
    { ...packageDetails, country: 'CA', destination: 'M5V 3L9', destinationState: 'ON', customsConfirmed: false },
  ]) {
    const response = await manager.request('/api/rates', invalid);
    assert.equal(response.status, 400, JSON.stringify(response.body));
    assert.equal(response.body.code, 'INVALID_SHIPMENT');
    assert.ok(Object.keys(response.body.fields).length > 0);
  }
  assert.equal(calls, 0);
});

test('malformed API bodies, missing CSRF and malformed credentials never mutate protected settings', async t => {
  const app = await start(t);
  const manager = app.client();
  await manager.setup();
  await manager.connect();
  const original = app.store.read().carriers.ups;
  for (const [options, expectedStatus] of [
    [{ rawBody: '{broken' }, 400],
    [{ rawBody: '[]' }, 400],
    [{ rawBody: '{}', headers: { 'content-type': 'text/plain' } }, 415],
    [{ rawBody: '{}', headers: { 'x-csrf-token': '' } }, 403],
  ]) {
    assert.equal((await manager.request('/api/carriers/ups', {}, options)).status, expectedStatus);
  }
  const invalid = await manager.request('/api/carriers/ups', { ...carrierCredentials, clientSecret: 'FAKE\r\nINJECTED' });
  assert.equal(invalid.status, 400);
  assert.deepEqual(app.store.read().carriers.ups, original);
});

test('untrusted carrier rows are filtered and valid rates sort by the protected customer total', async t => {
  const app = await start(t, { adapters: { ups: async () => ({
    rates: [
      rate('ups', 2000, { serviceCode: 'SLOW', serviceName: 'Fixture slow' }),
      rate('ups', 1000, { serviceCode: 'FAST', serviceName: 'Fixture fast' }),
      rate('ups', 1000, { serviceCode: 'FAST', serviceName: 'Fixture duplicate' }),
      rate('ups', -10), rate('ups', 1000.5), rate('ups', 1000, { currency: 'CAD' }),
      rate('fedex', 1), rate('ups', 1000, { serviceName: '' }), rate('ups', Number.MAX_SAFE_INTEGER),
    ], warnings: [],
  }) } });
  const manager = app.client();
  await manager.setup();
  await manager.connect();
  const search = await manager.request('/api/rates', packageDetails);
  assert.equal(search.status, 200);
  assert.deepEqual(search.body.quotes.map(quote => quote.totalCents), [1200, 2400]);
  assert.deepEqual(search.body.quotes.map(quote => quote.serviceCode), ['FAST', 'SLOW']);
});
