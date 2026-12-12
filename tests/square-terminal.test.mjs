import assert from 'node:assert/strict';
import test from 'node:test';
import {createSquareTerminalClient, SQUARE_TERMINAL_SANDBOX_DEVICE_ID} from '../lib/square-terminal.mjs';

const locationId = 'COUNTER_STORE';
const deviceId = 'COUNTER_DEVICE';
const id = 'SquareCheckout01';
const paymentId = 'SquarePayment01';
const referenceId = '58d92a4a-aa83-44e9-a961-fe0253278374';
const amountCents = 797;
const cents = amount => ({amount, currency: 'USD'});
const expected = {id, referenceId, locationId, deviceId, amountCents};
const pending = {
  id, location_id: locationId, reference_id: referenceId,
  device_options: {device_id: deviceId}, amount_money: cents(amountCents), status: 'PENDING',
};
const paid = {
  id: paymentId, terminal_checkout_id: id, reference_id: referenceId, location_id: locationId, device_details: {device_id: deviceId},
  status: 'COMPLETED', source_type: 'CARD', amount_money: cents(amountCents), total_money: cents(amountCents),
};
const paymentProof = {...expected, id: paymentId, checkoutId: id};

function fixture(replies, options = {}) {
  const calls = [];
  const client = createSquareTerminalClient({environment: 'production', accessToken: 'fixture-token', ...options, fetchImpl: async (url, init) => {
    calls.push({url, method: init.method, headers: init.headers, redirect: init.redirect, body: init.body && JSON.parse(init.body)});
    const next = replies.shift();
    assert.ok(next, 'Unexpected provider request');
    if (next instanceof Error) throw next;
    return next instanceof Response ? next : Response.json(next);
  }});
  return {client, calls};
}

test('Square refund retries and evidence keep the exact original reason across updates', async () => {
  for (const [marker,brand,other] of [[{},'ShipSimple','ToughShip'],[{squareReasonVersion:2},'ToughShip','ShipSimple']]) {
    const request = {attemptId:referenceId, paymentId, locationId, amountCents, version:'Version1', ...marker};
    const reason = brand+' refund '+referenceId;
    const refund = {id:'Refund1', payment_id:paymentId, location_id:locationId, amount_money:cents(amountCents), status:'COMPLETED', reason};
    const mismatched = {...refund, reason:other+' refund '+referenceId};
    const {client,calls} = fixture([{refund},{refund},{refund:mismatched},{refund},{refund:mismatched}]);
    const proof = {id:refund.id,status:refund.status};
    assert.deepEqual(await client.createRefund(request), proof);
    assert.deepEqual(calls[0].body,{idempotency_key:referenceId,payment_id:paymentId,amount_money:cents(amountCents),
      reason,payment_version_token:'Version1'});
    assert.deepEqual(await client.findRefund(request,[refund.id]),proof);
    assert.equal(await client.findRefund(request,[refund.id]),undefined);
    assert.deepEqual(await client.getRefund({...request,refundId:refund.id}),proof);
    await assert.rejects(client.getRefund({...request,refundId:refund.id}),{code:'SQUARE_TERMINAL_RESPONSE'});
    await assert.rejects(client.createRefund({...request,squareReasonVersion:3}),{code:'SQUARE_TERMINAL_RESPONSE'});
    assert.equal(calls.length,5,'An unsupported marker cannot reach Square');
  }
});

test('Square connects only to its fixed hosts and shows active US card-processing locations', async () => {
  const valid = {id: locationId, name: 'Main Counter', currency: 'USD', country: 'US', status: 'ACTIVE', capabilities: ['CREDIT_CARD_PROCESSING']};
  const {client, calls} = fixture([{locations: [valid, {...valid, id: 'OTHER', status: 'INACTIVE'}, {...valid, id: 'CANADA', currency: 'CAD'}, {...valid, id: 'NO_CARDS', capabilities: []}]}]);
  assert.deepEqual(await client.listLocations(), [{id: locationId, name: 'Main Counter'}]);
  assert.equal(calls[0].url, 'https://connect.squareup.com/v2/locations');
  assert.equal(calls[0].headers.Authorization, 'Bearer fixture-token');
  assert.equal(calls[0].headers['Square-Version'], '2026-09-16');
  assert.equal(calls[0].redirect, 'error');
  assert.throws(() => createSquareTerminalClient({environment: 'https://example.test', accessToken: 'fixture-token'}), {code: 'SQUARE_TERMINAL_SETUP'});
  assert.throws(() => createSquareTerminalClient({environment: 'production', accessToken: 'injected\r\nHeader'}), {code: 'SQUARE_TERMINAL_SETUP'});
});

test('Square pairs a Terminal API device code to the exact requested location', async () => {
  const unpaired = {id: 'SquareDeviceCode01', code: 'ABCDEF', status: 'UNPAIRED', location_id: locationId, product_type: 'TERMINAL_API', pair_by: '2026-11-07T17:00:00Z'};
  const paired = {...unpaired, status: 'PAIRED', device_id: deviceId};
  const {client, calls} = fixture([{device_code: unpaired}, {device_code: paired}, {device_code: {...paired, location_id: 'OTHER_LOCATION'}}]);
  const result = await client.createDeviceCode({locationId, name: 'Front counter', idempotencyKey: referenceId});
  assert.equal(result.code, 'ABCDEF');
  assert.equal(result.deviceId, null);
  assert.deepEqual(calls[0].body, {idempotency_key: referenceId, device_code: {name: 'Front counter', product_type: 'TERMINAL_API', location_id: locationId}});
  const current = await client.getDeviceCode({id: result.id, locationId});
  assert.equal(current.deviceId, deviceId);
  assert.equal(current.code, null);
  await assert.rejects(client.getDeviceCode({id: result.id, locationId}), {code: 'SQUARE_TERMINAL_RESPONSE'});
});

test('Square submits the exact register total with the same request key and confirms the linked payment', async () => {
  const hostedReceiptUrl = 'https://squareup.com/receipt/preview/FixtureReceipt';
  const payment = {...paid, terminal_checkout_id: undefined, receipt_url: hostedReceiptUrl,
    card_details: {card: {card_brand: 'VISA', last_4: '1234', exp_month: 11, fingerprint: 'keep-private'}}};
  const {client, calls} = fixture([{checkout: pending}, {checkout: {...pending, status: 'COMPLETED', payment_ids: [paymentId]}}, {payment}]);
  assert.deepEqual(await client.createCheckout({...expected, id: undefined, idempotencyKey: referenceId}), {id, status: 'PENDING', locationId, paymentIds: [], cancelReason: null});
  assert.equal(calls[0].url, 'https://connect.squareup.com/v2/terminals/checkouts');
  assert.equal(calls[0].body.idempotency_key, referenceId);
  assert.deepEqual(calls[0].body.checkout, {
    amount_money: cents(amountCents), reference_id: referenceId, payment_type: 'CARD_PRESENT', payment_options: {autocomplete: true},
    device_options: {device_id: deviceId, tip_settings: {allow_tipping: false}, allow_auto_card_surcharge: false, skip_receipt_screen: true},
  });
  const checkout = await client.getCheckout(expected);
  assert.deepEqual(checkout.paymentIds, [paymentId]);
  assert.equal(checkout.status, 'COMPLETED');
  assert.deepEqual(await client.verifyPayment(paymentProof), {id: paymentId, status: 'COMPLETED', amountCents, locationId,
    cardPresentReceipt:{brand:'visa',last4:'1234',hostedReceiptUrl}});
  assert.equal(calls[2].url, 'https://connect.squareup.com/v2/payments/' + paymentId);
});

test('Square checks each identity, amount, status and refund field before reporting a payment', async () => {
  const mismatches = [
    {reference_id: 'other'}, {location_id: 'other'}, {terminal_checkout_id: 'other'}, {device_details: {device_id: 'other'}},
    {status: 'APPROVED'}, {amount_money: cents(700)}, {total_money: {amount: amountCents, currency: 'CAD'}}, {tip_money: cents(1)},
    {refunded_money: cents(1)}, {refund_ids: ['another_refund']}, {source_type: 'EXTERNAL'},
  ];
  const {client} = fixture(mismatches.map(diff => ({payment: {...paid, ...diff}})));
  for (const _ of mismatches) await assert.rejects(client.verifyPayment(paymentProof), {code: 'SQUARE_TERMINAL_PAYMENT_UNVERIFIED', ambiguous: true});
});

test('Square distinguishes a timeout cancel from a confirmed terminal cancellation', async () => {
  const {client, calls} = fixture([
    {checkout: {...pending, status: 'CANCEL_REQUESTED'}},
    {checkout: {...pending, status: 'CANCELED', cancel_reason: 'TIMED_OUT'}},
    {checkout: {...pending, status: 'COMPLETED', payment_ids: [paymentId]}},
  ]);
  const canceled = await client.cancelCheckout(expected);
  assert.equal(canceled.status, 'CANCEL_REQUESTED');
  assert.equal(calls[0].url, 'https://connect.squareup.com/v2/terminals/checkouts/' + id + '/cancel');
  assert.equal((await client.getCheckout(expected)).cancelReason, 'TIMED_OUT');
  assert.equal((await client.getCheckout(expected)).status, 'COMPLETED');
});

test('Square locates an interrupted original checkout across pages and verifies its current identity', async () => {
  const startedAt = Date.parse('2026-11-07T17:00:00Z'), now = () => startedAt + 60000;
  const {client, calls} = fixture([
    {checkouts: [{...pending, id: 'DifferentCheckout01', reference_id: 'another'}], cursor: 'next-page'},
    {checkouts: [{...pending, location_id: undefined}]},
    {checkout: {...pending, status: 'COMPLETED', payment_ids: [paymentId]}},
  ], {now});
  const found = await client.findCheckout({...expected, id: undefined, startedAt});
  assert.deepEqual(found, {id, status: 'COMPLETED', locationId, paymentIds: [paymentId], cancelReason: null});
  assert.deepEqual(calls[0].body, {limit: 100, query: {filter: {device_id: deviceId, created_at: {start_at: '2026-11-07T16:58:00.000Z'}}}});
  assert.equal(calls[1].body.cursor, 'next-page');
  assert.deepEqual(calls.map(call => call.method), ['POST', 'POST', 'GET']);
});

test('Square refuses to resolve duplicate, mismatched, truncated or expired checkout searches', async () => {
  const startedAt = Date.parse('2026-11-07T17:00:00Z'), now = () => startedAt + 60000;
  const search = {...expected, id: undefined, startedAt};
  const {client, calls} = fixture([
    {checkouts: [pending, {...pending, id: 'DifferentCheckout01'}]},
    {checkouts: [{...pending, amount_money: cents(1)}]},
    {checkouts: [], cursor: 'page2'}, {checkouts: [], cursor: 'page3'}, {checkouts: [], cursor: 'page4'},
    {checkouts: []},
  ], {now});
  await assert.rejects(client.findCheckout(search), {code: 'SQUARE_TERMINAL_SEARCH_UNCERTAIN', ambiguous: true});
  await assert.rejects(client.findCheckout(search), {code: 'SQUARE_TERMINAL_RESPONSE', ambiguous: true});
  await assert.rejects(client.findCheckout(search), {code: 'SQUARE_TERMINAL_SEARCH_UNCERTAIN', ambiguous: true});
  await assert.rejects(client.findCheckout({...search, startedAt: '2026-01-01T00:00:00Z'}), {code: 'SQUARE_TERMINAL_SEARCH_UNCERTAIN', ambiguous: true});
  assert.equal(await client.findCheckout(search), null);
  assert.equal(calls.length, 6);
});

test('Square recovery searches the original location and checks the canonical payment across pages', async () => {
  const startedAt=Date.parse('2026-11-07T17:00:00Z'), now=()=>startedAt+180_000;
  const lookup={...expected,startedAt};
  const failed={...paid,status:'FAILED',total_money:undefined};
  const {client,calls}=fixture([
    {payments:[{...paid,terminal_checkout_id:'Unrelated',reference_id:'Unrelated'}],cursor:'Page2'},
    {payments:[failed]},
    {payment:failed},
    {payments:[failed,{...failed,id:'ConflictingPayment'}]},
    {payment:{...failed,terminal_checkout_id:undefined}},
  ],{now});
  assert.deepEqual(await client.findRecoveryPayment(lookup),{paymentId,providerStatus:'FAILED',referenceId,checkoutId:id,locationId,amountCents});
  const first=new URL(calls[0].url),second=new URL(calls[1].url);
  assert.equal(first.pathname,'/v2/payments');
  assert.equal(first.searchParams.get('location_id'),locationId);
  assert.equal(first.searchParams.get('begin_time'),'2026-11-07T16:58:00.000Z');
  assert.equal(second.searchParams.get('cursor'),'Page2');
  assert.equal(calls[2].url,'https://connect.squareup.com/v2/payments/'+paymentId);
  await assert.rejects(client.findRecoveryPayment(lookup),{code:'SQUARE_TERMINAL_RESPONSE',ambiguous:true});
  await assert.rejects(client.getRecoveryPayment({...lookup,paymentId}),{code:'SQUARE_TERMINAL_RESPONSE',ambiguous:true});
});

test('Square Sandbox keeps sample payments separate and enforces the documented device and amount', async () => {
  const testDevice = SQUARE_TERMINAL_SANDBOX_DEVICE_ID;
  const {client, calls} = fixture([{checkout: {...pending, device_options: {device_id: testDevice}}}], {environment: 'sandbox'});
  await assert.rejects(client.createDeviceCode({locationId, idempotencyKey: referenceId}), {code: 'SQUARE_TERMINAL_SANDBOX_PAIRING'});
  await assert.rejects(client.createCheckout({...expected, idempotencyKey: referenceId}), {code: 'SQUARE_TERMINAL_SANDBOX_INPUT'});
  await assert.rejects(client.createCheckout({...expected, idempotencyKey: referenceId, deviceId: testDevice, amountCents: 2501}), {code: 'SQUARE_TERMINAL_SANDBOX_INPUT'});
  assert.equal((await client.createCheckout({...expected, idempotencyKey: referenceId, deviceId: testDevice})).status, 'PENDING');
  assert.deepEqual(calls.map(call => call.url), ['https://connect.squareupsandbox.com/v2/terminals/checkouts']);
});

test('Square sanitizes provider errors and keeps an uncertain create result eligible for reconciliation', async () => {
  const {client} = fixture([
    new Error('fixture-token should not be reported'),
    new Response('fixture-token', {status: 401}),
    new Response('fixture-token', {headers: {'Content-Length': String(1024 * 1024 + 1)}}),
  ]);
  for (const code of ['SQUARE_TERMINAL_CONNECTION', 'SQUARE_TERMINAL_AUTH', 'SQUARE_TERMINAL_RESPONSE']) {
    await assert.rejects(client.createCheckout({...expected, idempotencyKey: referenceId}), error => {
      assert.equal(error.code, code);
      assert.equal(error.ambiguous, true);
      assert.doesNotMatch(error.message, /fixture-token/);
      return true;
    });
  }
});
