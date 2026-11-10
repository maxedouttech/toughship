import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createStripeTerminalClient, StripeTerminalError} from '../lib/stripe-terminal.mjs';

const TEST_KEY = 'rk_test_FixtureValue';
const LIVE_KEY = 'sk_live_FixtureValue';
const expected = {
  id: 'pi_FixtureA',
  deviceId: 'tmr_FixtureA',
  locationId: 'tml_FixtureA',
  referenceId: 'sale-test-1',
  amountCents: 1850,
  idempotencyKey: 'stripe-attempt-1',
};

function intentFixture(overrides = {}) {
  return {
    object: 'payment_intent',
    id: expected.id,
    amount: expected.amountCents,
    amount_received: 0,
    currency: 'usd',
    status: 'requires_payment_method',
    livemode: false,
    payment_method_types: ['card_present'],
    capture_method: 'automatic',
    confirmation_method: 'automatic',
    metadata: {
      shipsimple_reference: expected.referenceId,
      shipsimple_reader: expected.deviceId,
      shipsimple_location: expected.locationId,
    },
    client_secret: 'provider-secret-is-never-returned',
    ...overrides,
  };
}

function readerFixture(overrides = {}) {
  return {
    id: expected.deviceId,
    object: 'terminal.reader',
    status: 'online',
    location: expected.locationId,
    device_type: 'simulated_wisepos_e',
    livemode: false,
    label: 'Front counter',
    action: null,
    ...overrides,
  };
}

function readerAction(status = 'in_progress', id = expected.id) {
  return {type: 'process_payment_intent', status, process_payment_intent: {payment_intent: id}};
}

function chargeFixture(overrides = {}) {
  return {
    id: 'ch_FixtureA',
    object: 'charge',
    payment_intent: expected.id,
    currency: 'usd',
    amount: expected.amountCents,
    amount_captured: expected.amountCents,
    amount_refunded: 0,
    refunded: false,
    disputed: false,
    livemode: false,
    status: 'succeeded',
    paid: true,
    captured: true,
    payment_method_details: {type: 'card_present', card_present: {last4: '4242'}},
    ...overrides,
  };
}

const listFixture = (data, hasMore = false) => ({object: 'list', has_more: hasMore, data});

function clientFixture(handler, {environment = 'sandbox', accessToken = TEST_KEY, beforeWrite} = {}) {
  const calls = [];
  const client = createStripeTerminalClient({
    environment, accessToken, beforeWrite,
    fetchImpl: async (rawUrl, options) => {
      const url = new URL(rawUrl);
      const {method, headers, body, redirect} = options;
      assert.equal(url.origin, 'https://api.stripe.com');
      assert.equal(redirect, 'error');
      assert.equal(headers.Authorization, 'Bearer ' + accessToken);
      assert.equal(headers['Stripe-Version'], '2026-10-28.endive');
      const call = {method, url, params: body, key: headers['Idempotency-Key']};
      if (method === 'POST') {
        assert.equal(headers['Content-Type'], 'application/x-www-form-urlencoded');
        assert.ok(body instanceof URLSearchParams);
        assert.ok(call.key);
      }
      calls.push(call);
      const response = await handler(call);
      return response instanceof Response ? response : Response.json(response);
    },
  });
  return {client, calls};
}

test('Stripe mode mismatch and publishable keys fail before any reader request', async () => {
  const fetchImpl = () => assert.fail('Never send invalid Stripe credentials');
  assert.throws(
    () => createStripeTerminalClient({environment: 'sandbox', accessToken: LIVE_KEY, fetchImpl}),
    {code: 'STRIPE_TERMINAL_SETUP'},
  );
  assert.throws(
    () => createStripeTerminalClient({environment: 'production', accessToken: 'pk_live_FixtureValue', fetchImpl}),
    {code: 'STRIPE_TERMINAL_SETUP'},
  );
  const {client, calls} = clientFixture(fetchImpl, {environment: 'production', accessToken: LIVE_KEY});
  await assert.rejects(client.createSimulatedReader(expected), {code: 'STRIPE_TERMINAL_TEST_ONLY'});
  await assert.rejects(client.simulatePayment(expected), {code: 'STRIPE_TERMINAL_TEST_ONLY'});
  assert.equal(calls.length, 0);
});

test('Stripe lists US locations and compatible readers across paginated results', async () => {
  const location = (id, country, display_name) => ({
    id, object: 'terminal.location', address: {country}, livemode: false, display_name,
  });
  const {client, calls} = clientFixture(({url}) => {
    if (url.pathname === '/v1/terminal/readers') {
      assert.equal(url.searchParams.get('location'), expected.locationId);
      return listFixture([
        readerFixture({device_type: 'stripe_t600', status: 'offline'}),
        readerFixture({id: 'tmr_FixtureB', device_type: 'stripe_m2'}),
        readerFixture({id: 'tmr_FixtureC'}),
      ]);
    }
    if (!url.searchParams.has('starting_after')) return listFixture([location('tml_FixtureCA', 'CA', 'Canada')], true);
    assert.equal(url.searchParams.get('starting_after'), 'tml_FixtureCA');
    return listFixture([location(expected.locationId, 'US', 'Front <counter>')]);
  });
  assert.deepEqual(await client.listLocations(), [{id: expected.locationId, name: 'Front counter'}]);
  const readers = await client.listReaders(expected);
  assert.deepEqual(readers.map(({id, status, simulated}) => ({id, status, simulated})), [
    {id: expected.deviceId, status: 'offline', simulated: false},
    {id: 'tmr_FixtureC', status: 'online', simulated: true},
  ]);
  assert.equal(calls.length, 3);
});

test('Stripe creates a simulated reader only in test mode, then verifies an exact reader payment', async () => {
  let action = null;
  let presented = false;
  const {client, calls} = clientFixture(({url, method, params}) => {
    switch (url.pathname) {
      case '/v1/terminal/readers':
        assert.equal(method, 'POST');
        assert.equal(params.get('registration_code'), 'simulated-wpe');
        assert.equal(params.get('location'), expected.locationId);
        return readerFixture();
      case '/v1/payment_intents':
        assert.equal(method, 'POST');
        assert.equal(params.get('amount'), '1850');
        assert.equal(params.get('currency'), 'usd');
        assert.equal(params.get('capture_method'), 'automatic');
        assert.deepEqual(params.getAll('payment_method_types[]'), ['card_present']);
        assert.equal(params.get('metadata[shipsimple_reference]'), expected.referenceId);
        assert.equal(params.get('metadata[shipsimple_reader]'), expected.deviceId);
        assert.equal(params.get('metadata[shipsimple_location]'), expected.locationId);
        return intentFixture();
      case '/v1/terminal/readers/' + expected.deviceId:
        return readerFixture({action});
      case '/v1/terminal/readers/' + expected.deviceId + '/process_payment_intent':
        assert.equal(params.get('payment_intent'), expected.id);
        assert.equal(params.get('process_config[enable_customer_cancellation]'), 'true');
        assert.equal(params.get('process_config[skip_tipping]'), 'true');
        action = readerAction();
        return readerFixture({action});
      case '/v1/test_helpers/terminal/readers/' + expected.deviceId + '/present_payment_method':
        assert.equal(params.get('type'), 'card_present');
        presented = true;
        action = readerAction('succeeded');
        return readerFixture({action});
      case '/v1/payment_intents/' + expected.id:
        if (!presented) return intentFixture();
        assert.equal(url.searchParams.get('expand[]'), 'latest_charge');
        return intentFixture({
          status: 'succeeded', amount_received: expected.amountCents, latest_charge: chargeFixture(),
        });
      default:
        assert.fail('Unexpected Stripe endpoint ' + url.pathname);
    }
  });
  assert.equal((await client.createSimulatedReader(expected)).simulated, true);
  const {id, idempotencyKey, ...binding} = expected;
  assert.deepEqual(await client.createIntent({...binding, idempotencyKey}), {
    id, status: 'requires_payment_method', ...binding,
  });
  assert.equal((await client.processIntent(expected)).action.status, 'in_progress');
  await client.processIntent(expected);
  assert.equal(calls.filter(call => call.url.pathname.endsWith('/process_payment_intent')).length, 1);
  assert.equal((await client.simulatePayment(expected)).action.status, 'succeeded');
  assert.deepEqual(await client.verifyPayment(expected), {id, status: 'succeeded', ...binding, paymentId: id});
  const keys = calls.filter(call => call.method === 'POST').map(call => call.key);
  assert.equal(new Set(keys).size, 4);
});

test('Stripe rejects incorrect payment identity, wrong mode, non-exact or refunded payment proof', async () => {
  for (const overrides of [
    {livemode: true},
    {amount: 1849},
    {amount_received: 1849},
    {metadata: {}},
    {payment_method_types: ['card_present', 'card']},
    {latest_charge: chargeFixture({captured: false})},
    {latest_charge: chargeFixture({payment_intent: 'pi_Other'})},
    {latest_charge: chargeFixture({amount_refunded: 1})},
    {latest_charge: chargeFixture({disputed: true})},
  ]) {
    const {client} = clientFixture(() => intentFixture({
      status: 'succeeded', amount_received: expected.amountCents, latest_charge: chargeFixture(), ...overrides,
    }));
    await assert.rejects(client.verifyPayment(expected), error => {
      assert.ok(error instanceof StripeTerminalError);
      assert.ok(error.ambiguous);
      return true;
    });
  }
});

test('Stripe cancellation leaves another sale on the reader and only cancels its own intent', async () => {
  const {client, calls} = clientFixture(({url, method}) => {
    if (url.pathname.startsWith('/v1/terminal/readers/')) {
      assert.equal(method, 'GET');
      return readerFixture({action: readerAction('in_progress', 'pi_Other')});
    }
    return intentFixture(method === 'POST' ? {status: 'canceled'} : {});
  });
  await assert.rejects(client.processIntent(expected), {code: 'STRIPE_TERMINAL_BUSY'});
  await assert.rejects(client.simulatePayment(expected), {code: 'STRIPE_TERMINAL_TEST_ONLY'});
  assert.equal((await client.cancelReaderAction(expected)).action.intentId, 'pi_Other');
  assert.equal((await client.cancelIntent(expected)).status, 'canceled');
  assert.deepEqual(calls.filter(call => call.method === 'POST').map(call => call.url.pathname), [
    '/v1/payment_intents/' + expected.id + '/cancel',
  ]);
});

test('Stripe stops reader dispatch if authorization changes during its provider preflight', async () => {
  let authorized = true;
  const changed = new Error('Test employee signed out');
  const {client, calls} = clientFixture(({url, method}) => {
    assert.equal(method, 'GET');
    if (url.pathname.startsWith('/v1/terminal/readers/')) return readerFixture();
    authorized = false;
    return intentFixture();
  }, {
    async beforeWrite() {
      if (!authorized) throw changed;
    },
  });
  await assert.rejects(client.processIntent(expected), error => error === changed);
  assert.deepEqual(calls.map(call => call.method), ['GET', 'GET']);
});

test('Stripe preserves ambiguous provider timeouts without exposing provider error text', async () => {
  const providerText = 'sensitive upstream details';
  const {client} = clientFixture(({url, method}) => {
    if (method === 'POST') return Response.json({
      error: {code: 'terminal_reader_timeout', message: providerText},
    }, {status: 400});
    return url.pathname.startsWith('/v1/terminal/readers/') ? readerFixture() : intentFixture();
  });
  await assert.rejects(client.processIntent(expected), error => {
    assert.equal(error.code, 'STRIPE_TERMINAL_TIMEOUT');
    assert.ok(error.ambiguous);
    assert.ok(!error.message.includes(providerText));
    return true;
  });
});
