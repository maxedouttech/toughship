import {normalizeCardPresentReceipt} from '../dist/card-receipt.mjs';

const API_BASE = 'https://api.stripe.com/v1';
const API_VERSION = '2026-10-28.endive';
const READERS = '/terminal/readers';
const LOCATIONS = '/terminal/locations';
const INTENTS = '/payment_intents';
const REFUNDS = '/refunds';
const MAX_RESPONSE_BYTES = 1024 * 1024;

const SMART_READERS = new Set([
  'bbpos_wisepos_e', 'stripe_s700', 'stripe_s710', 'stripe_t600',
  'verifone_m425', 'verifone_p630', 'verifone_ux700', 'verifone_v660p',
]);
const SIMULATED_READERS = new Set([
  'simulated_wisepos_e', 'simulated_stripe_s700', 'simulated_stripe_s710', 'simulated_stripe_t600',
  'simulated_verifone_m425', 'simulated_verifone_p630', 'simulated_verifone_ux700', 'simulated_verifone_v660p',
]);
const INTENT_STATES = new Set([
  'requires_payment_method', 'requires_confirmation', 'requires_action', 'processing',
  'requires_capture', 'succeeded', 'canceled',
]);
const REFUND_STATES = new Set(['pending', 'requires_action', 'succeeded', 'failed', 'canceled']);
const ACTION_STATES = new Set(['in_progress', 'succeeded', 'failed']);
const ACTION_FAILURES = new Set(['customer_canceled', 'card_declined', 'connection_error']);
const PROCESS_ACTION = 'process_payment_intent';
const UUID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;

export class StripeTerminalError extends Error {
  constructor(code, message, status = 502, ambiguous = false) {
    super(message);
    this.name = 'StripeTerminalError';
    this.code = code;
    this.status = status;
    this.ambiguous = ambiguous;
  }
}

function fail(code, message, status, ambiguous) {
  throw new StripeTerminalError('STRIPE_TERMINAL_' + code, message, status, ambiguous);
}

function invalidResponse(ambiguous = false) {
  fail('RESPONSE', 'Stripe returned details ShipSimple could not verify. Check the original payment before trying again.', 502, ambiguous);
}

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const stripeId = (value, prefix) => typeof value === 'string' && value.length <= 128
  && value.startsWith(prefix + '_') && /^[a-z]+_[A-Za-z0-9]+$/.test(value);
const requestKey = value => typeof value === 'string' && /^[A-Za-z0-9_:-]{1,128}$/.test(value);
const nameFor = (value, fallback) => typeof value === 'string'
  ? value.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 128) || fallback : fallback;

function requireId(value, prefix) {
  if (!stripeId(value, prefix)) fail('INPUT', 'ShipSimple could not identify this Stripe request.', 400);
  return value;
}

function requireKey(value) {
  if (!requestKey(value)) fail('INPUT', 'ShipSimple could not identify this Stripe request.', 400);
  return value;
}

function checkIntentInput({id, deviceId, locationId, referenceId, amountCents}, {creating = false} = {}) {
  if (!creating) requireId(id, 'pi');
  requireId(deviceId, 'tmr');
  requireId(locationId, 'tml');
  requireKey(referenceId);
  if (!Number.isSafeInteger(amountCents) || amountCents < 50 || amountCents > 99_999_999) {
    fail('AMOUNT', 'Stripe requires a sale total from $0.50 to $999,999.99.', 400);
  }
}

function checkRefundCharge({paymentId, chargeId}) {
  requireId(paymentId, 'pi');
  requireId(chargeId, 'ch');
}

function checkRefundInput(expected) {
  checkRefundCharge(expected);
  const {amountCents, attemptId} = expected;
  if (typeof attemptId !== 'string' || !UUID.test(attemptId)) {
    fail('INPUT', 'ShipSimple could not identify the original refund request.', 400);
  }
  if (!Number.isSafeInteger(amountCents) || amountCents < 1 || amountCents > 99_999_999) {
    fail('AMOUNT', 'Enter a positive amount to refund to the original card.', 400);
  }
}

function cardPresentReceipt(details, hostedReceiptUrl) {
  const emv = details?.receipt;
  return normalizeCardPresentReceipt({
    brand: details?.brand,
    last4: details?.last4,
    applicationName: emv?.application_preferred_name,
    aid: emv?.dedicated_file_name,
    accountType: emv?.account_type,
    hostedReceiptUrl,
  }, 'stripe');
}

async function responseJson(response, ambiguous) {
  if (Number(response.headers.get('content-length')) > MAX_RESPONSE_BYTES || !response.body) {
    void response.body?.cancel().catch(() => {});
    invalidResponse(ambiguous);
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) {
        void reader.cancel().catch(() => {});
        invalidResponse(ambiguous);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  let parsed;
  try {
    parsed = JSON.parse(Buffer.concat(chunks, size).toString('utf8'));
  } catch {
    invalidResponse(ambiguous);
  }
  if (!object(parsed)) invalidResponse(ambiguous);
  return parsed;
}

export function createStripeTerminalClient({
  environment, accessToken, fetchImpl = globalThis.fetch, timeoutMs = 10000, beforeWrite,
} = {}) {
  const live = environment === 'production';
  const mode = live ? 'live' : 'test';
  if ((!live && environment !== 'sandbox') || typeof accessToken !== 'string'
    || !/^(?:sk|rk)_(?:test|live)_[A-Za-z0-9]{8,512}$/.test(accessToken)
    || accessToken.split('_')[1] !== mode) {
    fail('SETUP', 'Enter the Stripe secret or restricted key for the selected Test or Live connection.', 400);
  }
  const timeout = Number.isSafeInteger(timeoutMs) ? Math.min(20000, Math.max(50, timeoutMs)) : 10000;

  async function request(path, {form, key, signal = AbortSignal.timeout(timeout), ambiguous = false} = {}) {
    if (form && beforeWrite) {
      // Some writes follow a reader or PaymentIntent read. Recheck access at
      // the dispatch boundary so a changed register cannot send the action.
      const guard = beforeWrite();
      if (typeof guard?.then === 'function') await guard;
    }
    try {
      const response = await fetchImpl(API_BASE + path, {
        method: form ? 'POST' : 'GET',
        headers: {
          Authorization: 'Bearer ' + accessToken,
          'Stripe-Version': API_VERSION,
          Accept: 'application/json',
          ...(form && {'Content-Type': 'application/x-www-form-urlencoded', 'Idempotency-Key': key}),
        },
        ...(form && {body: new URLSearchParams(form)}),
        redirect: 'error',
        signal,
      });
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          void response.body?.cancel().catch(() => {});
          fail('AUTH', 'Stripe rejected the connection. Check the key and its Terminal and payment permissions.', 403, ambiguous);
        }
        if (response.status === 429 || response.status >= 500) {
          void response.body?.cancel().catch(() => {});
          fail('UNAVAILABLE', 'Stripe is temporarily unavailable. Check the original payment when it reconnects.', 503, ambiguous);
        }
        const payload = await responseJson(response, ambiguous);
        switch (payload.error?.code) {
          case 'terminal_reader_busy':
            fail('BUSY', 'This Stripe reader is handling a payment. Check that payment before continuing.', 409, ambiguous);
            break;
          case 'terminal_reader_offline':
            fail('OFFLINE', 'The Stripe reader is offline. Check its power and internet, then check the payment again.', 409, ambiguous);
            break;
          case 'terminal_reader_timeout':
            fail('TIMEOUT', 'The Stripe reader did not answer. Check the original payment before trying again.', 503, ambiguous);
            break;
          default:
            fail('REJECTED', 'Stripe could not complete this request. Check the reader and the original payment.', 409, ambiguous);
        }
      }
      return await responseJson(response, ambiguous);
    } catch (error) {
      if (error instanceof StripeTerminalError) throw error;
      if (signal.aborted) fail('TIMEOUT', 'Stripe did not answer in time. Check the original payment before trying again.', 503, ambiguous);
      fail('CONNECTION', 'ShipSimple lost its connection to Stripe. Check the original payment before trying again.', 503, ambiguous);
    }
  }

  async function list(path, prefix, filters = {}, {ambiguous = false} = {}) {
    const signal = AbortSignal.timeout(timeout);
    const entries = [];
    const seen = new Set();
    let after;
    for (let page = 0; page < 10; page++) {
      const query = new URLSearchParams({limit: '100', ...filters, ...(after && {starting_after: after})});
      const data = await request(path + '?' + query, {signal, ambiguous});
      if (data.object !== 'list' || typeof data.has_more !== 'boolean' || !Array.isArray(data.data)
        || data.data.length > 100) invalidResponse(ambiguous);
      for (const entry of data.data) {
        if (!stripeId(entry?.id, prefix) || seen.has(entry.id)) invalidResponse(ambiguous);
        seen.add(entry.id);
        entries.push(entry);
      }
      if (!data.has_more) return entries;
      const last = data.data.at(-1)?.id;
      if (!last) invalidResponse(ambiguous);
      after = last;
    }
    fail('RESPONSE', 'Stripe returned more records than ShipSimple can safely check. Review them in Stripe.', 502, ambiguous);
  }

  function readerSummary(value, {deviceId, locationId}, ambiguous = false) {
    if (value.object !== 'terminal.reader' || !stripeId(value.id, 'tmr') || deviceId && value.id !== deviceId
      || value.location !== locationId || value.livemode !== live) invalidResponse(ambiguous);
    const simulated = SIMULATED_READERS.has(value.device_type);
    if (!SMART_READERS.has(value.device_type) && !(simulated && !live)) {
      fail('READER_TYPE', 'Choose a supported Stripe smart reader registered to this location.', 409, ambiguous);
    }
    const action = value.action;
    if (action !== null && (!object(action) || typeof action.type !== 'string' || !ACTION_STATES.has(action.status))) {
      invalidResponse(ambiguous);
    }
    let latestAction = null;
    if (action) {
      const intentId = action.type === PROCESS_ACTION ? action[PROCESS_ACTION]?.payment_intent : null;
      if (action.type === PROCESS_ACTION && !stripeId(intentId, 'pi')) invalidResponse(ambiguous);
      latestAction = {
        intentId, type: action.type, status: action.status,
        failureCode: ACTION_FAILURES.has(action.failure_code) ? action.failure_code : null,
      };
    }
    return {
      id: value.id, name: nameFor(value.label, value.id), locationId, simulated, deviceType: value.device_type,
      status: ['online', 'offline'].includes(value.status) ? value.status : 'unknown',
      action: latestAction,
    };
  }

  function intentSummary(value, {id, deviceId, locationId, referenceId, amountCents}) {
    if (value.object !== 'payment_intent' || !stripeId(value.id, 'pi') || id && value.id !== id
      || value.livemode !== live || value.currency !== 'usd' || value.amount !== amountCents
      || value.metadata?.shipsimple_reference !== referenceId || value.metadata?.shipsimple_reader !== deviceId
      || value.metadata?.shipsimple_location !== locationId
      || value.capture_method !== 'automatic' || value.confirmation_method !== 'automatic'
      || !Array.isArray(value.payment_method_types) || value.payment_method_types.length !== 1
      || value.payment_method_types[0] !== 'card_present' || !INTENT_STATES.has(value.status)
      || value.status === 'succeeded' && value.amount_received !== amountCents
      || value.status === 'canceled' && value.amount_received !== 0) invalidResponse(true);
    return {id: value.id, status: value.status, amountCents, referenceId, deviceId, locationId};
  }

  async function listLocations() {
    const locations = await list(LOCATIONS, 'tml');
    if (locations.some(value => value.object !== 'terminal.location' || value.livemode !== live)) invalidResponse();
    return locations.filter(value => value.address?.country === 'US')
      .map(value => ({id: value.id, name: nameFor(value.display_name, value.id)}));
  }

  async function listReaders({locationId}) {
    requireId(locationId, 'tml');
    const readers = await list(READERS, 'tmr', {location: locationId});
    if (readers.some(value => value.object !== 'terminal.reader' || value.livemode !== live || value.location !== locationId)) invalidResponse();
    return readers.filter(value => SMART_READERS.has(value.device_type) || !live && SIMULATED_READERS.has(value.device_type))
      .map(value => readerSummary(value, {locationId}));
  }

  async function getReader({deviceId, locationId}) {
    requireId(locationId, 'tml');
    const value = await request(READERS + '/' + requireId(deviceId, 'tmr'));
    return readerSummary(value, {deviceId, locationId});
  }

  async function createSimulatedReader({locationId, idempotencyKey}) {
    if (live) fail('TEST_ONLY', 'Use Stripe Test mode to create a sample reader.', 400);
    requireId(locationId, 'tml');
    const value = await request(READERS, {
      form: {registration_code: 'simulated-wpe', location: locationId, label: 'ShipSimple test reader'},
      key: 'shipsimple-test-reader-' + requireKey(idempotencyKey),
    });
    const reader = readerSummary(value, {locationId});
    if (!reader.simulated) invalidResponse();
    return reader;
  }

  async function createIntent(expected) {
    checkIntentInput(expected, {creating: true});
    const {deviceId, locationId, referenceId, amountCents, idempotencyKey} = expected;
    const value = await request(INTENTS, {
      form: {
        amount: amountCents, currency: 'usd', capture_method: 'automatic',
        'allowed_payment_method_types[]': 'card_present',
        'metadata[shipsimple_reference]': referenceId,
        'metadata[shipsimple_reader]': deviceId,
        'metadata[shipsimple_location]': locationId,
      },
      key: 'shipsimple-create-intent-' + requireKey(idempotencyKey), ambiguous: true,
    });
    return intentSummary(value, expected);
  }

  async function getIntent(expected) {
    checkIntentInput(expected);
    return intentSummary(await request(INTENTS + '/' + expected.id, {ambiguous: true}), expected);
  }

  async function processIntent(expected) {
    checkIntentInput(expected);
    const key = 'shipsimple-process-intent-' + requireKey(expected.idempotencyKey);
    const reader = await getReader(expected);
    if (reader.action?.status === 'in_progress') {
      if (reader.action.intentId === expected.id) return reader;
      fail('BUSY', 'This Stripe reader is handling another payment. Wait for it to finish.', 409);
    }
    const intent = await getIntent(expected);
    if (intent.status !== 'requires_payment_method') {
      fail('BUSY', 'Stripe is already handling this payment. Check its status before continuing.', 409, true);
    }
    const value = await request(READERS + '/' + expected.deviceId + '/' + PROCESS_ACTION, {
      form: {
        payment_intent: expected.id,
        'process_config[enable_customer_cancellation]': 'true',
        'process_config[skip_tipping]': 'true',
      },
      key, ambiguous: true,
    });
    const result = readerSummary(value, expected, true);
    if (result.action?.intentId !== expected.id) invalidResponse(true);
    return result;
  }

  async function cancelReaderAction(expected) {
    checkIntentInput(expected);
    const key = 'shipsimple-cancel-reader-' + requireKey(expected.idempotencyKey);
    const reader = await getReader(expected);
    if (reader.action?.intentId !== expected.id || reader.action.status !== 'in_progress') return reader;
    const value = await request(READERS + '/' + expected.deviceId + '/cancel_action', {
      form: {}, key, ambiguous: true,
    });
    return readerSummary(value, expected, true);
  }

  async function cancelIntent(expected) {
    checkIntentInput(expected);
    const key = 'shipsimple-cancel-intent-' + requireKey(expected.idempotencyKey);
    const current = await getIntent(expected);
    if (['canceled', 'succeeded'].includes(current.status)) return current;
    const value = await request(INTENTS + '/' + expected.id + '/cancel', {
      form: {cancellation_reason: 'requested_by_customer'}, key, ambiguous: true,
    });
    const result = intentSummary(value, expected);
    if (result.status !== 'canceled') invalidResponse(true);
    return result;
  }

  async function simulatePayment(expected) {
    if (live) fail('TEST_ONLY', 'Use Stripe Test mode to present a sample card.', 400);
    checkIntentInput(expected);
    const key = 'shipsimple-test-card-' + requireKey(expected.idempotencyKey);
    const reader = await getReader(expected);
    if (!reader.simulated || reader.action?.intentId !== expected.id || reader.action.status !== 'in_progress') {
      fail('TEST_ONLY', 'Start this payment on the Stripe test reader before using a sample card.', 409);
    }
    await getIntent(expected);
    const value = await request('/test_helpers' + READERS + '/' + expected.deviceId + '/present_payment_method', {
      form: {type: 'card_present'}, key, ambiguous: true,
    });
    const result = readerSummary(value, expected, true);
    if (result.action?.intentId !== expected.id) invalidResponse(true);
    return result;
  }

  async function verifyPayment(expected, {allowRefunds = false} = {}) {
    checkIntentInput(expected);
    const query = new URLSearchParams({'expand[]': 'latest_charge'});
    const value = await request(INTENTS + '/' + expected.id + '?' + query, {ambiguous: true});
    const intent = intentSummary(value, expected);
    const charge = value.latest_charge;
    const refundedCents = charge?.amount_refunded;
    if (intent.status !== 'succeeded' || charge?.object !== 'charge' || !stripeId(charge.id, 'ch')
      || charge.payment_intent !== intent.id || charge.livemode !== live || charge.currency !== 'usd'
      || charge.amount !== intent.amountCents || charge.amount_captured !== intent.amountCents
      || !Number.isSafeInteger(refundedCents) || refundedCents < 0 || refundedCents > intent.amountCents
      || charge.refunded !== (refundedCents === intent.amountCents) || (!allowRefunds && refundedCents !== 0)
      || charge.disputed !== false
      || charge.status !== 'succeeded' || charge.paid !== true || charge.captured !== true
      || charge.payment_method_details?.type !== 'card_present') {
      fail('PAYMENT_UNVERIFIED', allowRefunds
        ? 'Stripe has not confirmed the original card charge for this sale.'
        : 'Stripe has not confirmed a fully paid, unrefunded card payment for this exact sale total.', 409, true);
    }
    const receipt = cardPresentReceipt(charge.payment_method_details.card_present, charge.receipt_url);
    return {...intent, paymentId: intent.id, ...(allowRefunds && {chargeId: charge.id, refundedCents}),
      ...(receipt && {cardPresentReceipt: receipt})};
  }

  function refundDetails(value, {paymentId, chargeId}) {
    if (value?.object !== 'refund' || !stripeId(value.id, 're')
      || value.payment_intent !== paymentId || value.charge !== chargeId || value.currency !== 'usd'
      || (value.livemode !== undefined && value.livemode !== live)
      || !Number.isSafeInteger(value.amount) || value.amount < 1 || value.amount > 99_999_999
      || !REFUND_STATES.has(value.status) || (value.metadata != null && !object(value.metadata))) {
      invalidResponse(true);
    }
    const attempt = value.metadata?.shipsimple_refund;
    return {
      id: value.id, status: value.status, paymentId, chargeId, amountCents: value.amount,
      attemptId: typeof attempt === 'string' && UUID.test(attempt) ? attempt : null,
    };
  }

  function refundSummary({attemptId, ...refund}, expected) {
    if (attemptId !== expected.attemptId || (expected.refundId && refund.id !== expected.refundId)
      || refund.amountCents !== expected.amountCents) invalidResponse(true);
    return refund;
  }

  async function createRefund(expected) {
    checkRefundInput(expected);
    const {chargeId, attemptId, amountCents, idempotencyKey} = expected;
    const value = await request(REFUNDS, {
      form: {charge: chargeId, amount: amountCents, 'metadata[shipsimple_refund]': attemptId},
      key: 'shipsimple-refund-' + requireKey(idempotencyKey), ambiguous: true,
    });
    return refundSummary(refundDetails(value, expected), expected);
  }

  async function getRefund(expected) {
    checkRefundInput(expected);
    const value = await request(REFUNDS + '/' + requireId(expected.refundId, 're'), {ambiguous: true});
    return refundSummary(refundDetails(value, expected), expected);
  }

  async function readRefunds(expected) {
    checkRefundCharge(expected);
    const rows = await list(REFUNDS, 're', {charge: expected.chargeId}, {ambiguous: true});
    return rows.map(value => refundDetails(value, expected));
  }

  async function listRefunds(expected) {
    return readRefunds(expected);
  }

  async function findRefund(expected) {
    checkRefundInput(expected);
    const rows = await readRefunds(expected);
    const matches = rows.filter(refund => refund.attemptId === expected.attemptId);
    if (matches.length > 1) invalidResponse(true);
    return matches.length ? refundSummary(matches[0], expected) : null;
  }

  return {
    listLocations, listReaders, getReader, createSimulatedReader, createIntent, getIntent,
    processIntent, cancelReaderAction, cancelIntent, simulatePayment, verifyPayment,
    createRefund, getRefund, listRefunds, findRefund,
  };
}
