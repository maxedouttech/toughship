import {normalizeCardPresentReceipt} from '../dist/card-receipt.mjs';

const API_HOSTS = Object.freeze({
  production: 'https://connect.squareup.com',
  sandbox: 'https://connect.squareupsandbox.com',
});
const API_VERSION = '2026-09-16';
const CHECKOUTS = '/v2/terminals/checkouts';
const REFUNDS = '/v2/refunds';
const DEVICE_CODES = '/v2/devices/codes';
const MAX_RESPONSE_BYTES = 1024 * 1024;
const CHECKOUT_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const CLOCK_SKEW_MS = 2 * 60 * 1000;
const CHECKOUT_STATES = new Set(['PENDING', 'IN_PROGRESS', 'CANCEL_REQUESTED', 'CANCELED', 'COMPLETED']);
const CANCEL_REASONS = new Set(['BUYER_CANCELED', 'SELLER_CANCELED', 'TIMED_OUT']);
const DEVICE_CODE_STATES = new Set(['UNPAIRED', 'PAIRED', 'EXPIRED', 'UNKNOWN']);
const REFUND_STATES = new Set(['PENDING', 'COMPLETED', 'REJECTED', 'FAILED']);
const RECOVERY_PAYMENT_STATES = new Set(['APPROVED', 'PENDING', 'COMPLETED', 'CANCELED', 'FAILED']);

export const SQUARE_TERMINAL_SANDBOX_DEVICE_ID = '9fa747a2-25ff-48ee-b078-04381f7c828f';

export class SquareTerminalError extends Error {
  constructor(code, message, status = 502, ambiguous = false) {
    super(message);
    this.name = 'SquareTerminalError';
    this.code = code;
    this.status = status;
    this.ambiguous = ambiguous;
  }
}

const fail = (...args) => { throw new SquareTerminalError(...args); };
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isId = (value, limit = 255) => typeof value === 'string' && value.length <= limit && /^[A-Za-z0-9_:-]+$/.test(value);
const exactUsd = (money, amount) => money?.amount === amount && money.currency === 'USD';
const zeroUsd = money => money == null || exactUsd(money, 0);

function requiredId(value, limit) {
  if (!isId(value, limit)) fail('SQUARE_TERMINAL_INPUT', 'ToughShip could not identify this Square request.', 400);
  return encodeURIComponent(value);
}

function safeName(value, fallback) {
  if (typeof value !== 'string') return fallback;
  return value.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 128) || fallback;
}

function invalidResponse(ambiguous = false) {
  fail('SQUARE_TERMINAL_RESPONSE', 'Square returned a response ToughShip could not verify. Check the original request before trying again.', 502, ambiguous);
}

async function responseJson(response, ambiguous) {
  if (Number(response.headers.get('content-length')) > MAX_RESPONSE_BYTES || !response.body) invalidResponse(ambiguous);
  const reader = response.body.getReader(), chunks = [];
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
  try { parsed = JSON.parse(Buffer.concat(chunks, size).toString('utf8')); }
  catch { invalidResponse(ambiguous); }
  if (!isObject(parsed)) invalidResponse(ambiguous);
  return parsed;
}

function deviceCodeSummary(value, locationId, expectedId) {
  const status = value?.status;
  const code = typeof value?.code === 'string' && /^[A-Z0-9]{4,16}$/.test(value.code) ? value.code : null;
  const pairBy = typeof value?.pair_by === 'string' && Number.isFinite(Date.parse(value.pair_by)) ? value.pair_by : null;
  const deviceId = status === 'PAIRED' && isId(value.device_id) ? value.device_id : null;
  if (!isId(value?.id) || expectedId && value.id !== expectedId || value.product_type !== 'TERMINAL_API' || value.location_id !== locationId || !DEVICE_CODE_STATES.has(status)) invalidResponse();
  if (status === 'UNPAIRED' && (!code || !pairBy) || status === 'PAIRED' && !deviceId) invalidResponse();
  return {id: value.id, status, code: status === 'UNPAIRED' ? code : null, pairBy, deviceId, locationId};
}

function checkoutSummary(value, expected, {allowMissingLocation = false} = {}) {
  const {id, locationId, referenceId, deviceId, amountCents} = expected;
  if (!isId(value?.id) || id && value.id !== id || value.reference_id !== referenceId || value.device_options?.device_id !== deviceId || !exactUsd(value.amount_money, amountCents)) invalidResponse(true);
  if (value.location_id !== locationId && !(allowMissingLocation && value.location_id == null)) invalidResponse(true);
  if (!CHECKOUT_STATES.has(value.status) || value.payment_type != null && value.payment_type !== 'CARD_PRESENT') invalidResponse(true);
  if (!zeroUsd(value.tip_money) || value.device_options.tip_settings?.allow_tipping === true || value.device_options.allow_auto_card_surcharge === true || value.payment_options?.autocomplete === false || value.payment_options?.accept_partial_authorization === true) invalidResponse(true);
  const paymentIds = value.payment_ids === undefined ? [] : value.payment_ids;
  if (!Array.isArray(paymentIds) || paymentIds.length > 20 || paymentIds.some(paymentId => !isId(paymentId, 192))) invalidResponse(true);
  const cancelReason = value.status === 'CANCELED' && CANCEL_REASONS.has(value.cancel_reason) ? value.cancel_reason : null;
  const updatedAt = typeof value.updated_at === 'string' ? Date.parse(value.updated_at) : NaN;
  return {id: value.id, status: value.status, paymentIds, locationId, cancelReason,
    ...(cancelReason === 'TIMED_OUT' && Number.isFinite(updatedAt) ? {updatedAt} : {})};
}

export function createSquareTerminalClient({environment, accessToken, fetchImpl = globalThis.fetch, timeoutMs = 10000, now = Date.now} = {}) {
  if (typeof environment !== 'string' || !Object.hasOwn(API_HOSTS, environment) || typeof accessToken !== 'string' || !/^[A-Za-z0-9._~+\/=-]{8,1024}$/.test(accessToken)) {
    fail('SQUARE_TERMINAL_SETUP', 'Enter the Square access token for the selected Test or Live connection.', 400);
  }
  const sandbox = environment === 'sandbox';
  const timeout = Number.isSafeInteger(timeoutMs) ? Math.min(20000, Math.max(50, timeoutMs)) : 10000;

  async function request(path, {method = 'GET', body, signal = AbortSignal.timeout(timeout), ambiguous = false} = {}) {
    try {
      const response = await fetchImpl(API_HOSTS[environment] + path, {
        method,
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Square-Version': API_VERSION,
          Accept: 'application/json',
          ...(body ? {'Content-Type': 'application/json'} : {}),
        },
        ...(body ? {body: JSON.stringify(body)} : {}),
        signal,
        redirect: 'error',
      });
      if (!response.ok) {
        if(path===REFUNDS&&method==='POST'&&[400,409].includes(response.status)){
          const rejected=await responseJson(response,false);
          if(!rejected.refund&&Array.isArray(rejected.errors)&&rejected.errors.length===1&&rejected.errors[0]?.code==='VERSION_MISMATCH'){
            fail('SQUARE_REFUND_VERSION_CHANGED','The Square payment changed before the refund was sent. Review its current details.',409);
          }
          fail('SQUARE_TERMINAL_REJECTED','Square could not verify the refund. Check the original payment.',409,ambiguous);
        }
        void response.body?.cancel().catch(() => {});
        if (response.status === 401 || response.status === 403) fail('SQUARE_TERMINAL_AUTH', 'Square rejected the connection. Check the access token and its permissions.', 403, ambiguous);
        if (response.status === 429) fail('SQUARE_TERMINAL_BUSY', 'Square is busy. Wait a moment and check the original request.', 503, ambiguous);
        if (response.status >= 500) fail('SQUARE_TERMINAL_UNAVAILABLE', 'Square is temporarily unavailable. Check the original request when it reconnects.', 503, ambiguous);
        fail('SQUARE_TERMINAL_REJECTED', 'Square could not complete the request. Check the terminal and the original checkout.', 409, ambiguous);
      }
      const payload = await responseJson(response, ambiguous);
      if (payload.errors != null && (!Array.isArray(payload.errors) || payload.errors.length)) invalidResponse(ambiguous);
      return payload;
    } catch (error) {
      if (error instanceof SquareTerminalError) throw error;
      if (signal.aborted) fail('SQUARE_TERMINAL_TIMEOUT', 'Square took too long to respond. Check the original request.', 503, ambiguous);
      fail('SQUARE_TERMINAL_CONNECTION', 'ToughShip lost its connection to Square. Check the original request.', 503, ambiguous);
    }
  }

  function checkCheckoutInput({locationId, referenceId, deviceId, amountCents}) {
    requiredId(locationId, 50);
    requiredId(referenceId, 40);
    requiredId(deviceId, 255);
    if (!Number.isSafeInteger(amountCents) || amountCents <= 0) fail('SQUARE_TERMINAL_AMOUNT', 'Enter a positive whole-cent amount to send to Square.', 400);
    if (sandbox && (deviceId !== SQUARE_TERMINAL_SANDBOX_DEVICE_ID || amountCents > 2500)) fail('SQUARE_TERMINAL_SANDBOX_INPUT', 'Use the Square test device with a sample amount of $25 or less.', 400);
    if (!sandbox && deviceId === SQUARE_TERMINAL_SANDBOX_DEVICE_ID) fail('SQUARE_TERMINAL_SANDBOX_INPUT', 'Choose the paired Square Terminal for this register.', 400);
  }

  async function listLocations() {
    const result = await request('/v2/locations');
    const locations = result.locations;
    if (!Array.isArray(locations) || locations.length > 1000) invalidResponse();
    return locations.filter(location => isId(location?.id, 50) && location.status === 'ACTIVE' && location.currency === 'USD' && location.country === 'US'
      && (sandbox || Array.isArray(location.capabilities) && location.capabilities.includes('CREDIT_CARD_PROCESSING')))
      .map(location => ({id: location.id, name: safeName(location.name, location.id)}));
  }

  async function createDeviceCode({locationId, name, idempotencyKey}) {
    if (sandbox) fail('SQUARE_TERMINAL_SANDBOX_PAIRING', 'Square Test mode uses a sample terminal. Pair a physical terminal in Live mode.', 400);
    requiredId(locationId, 50);
    requiredId(idempotencyKey, 128);
    const result = await request(DEVICE_CODES, {
      method: 'POST',
      body: {idempotency_key: idempotencyKey, device_code: {name: safeName(name, 'ToughShip register'), product_type: 'TERMINAL_API', location_id: locationId}},
    });
    return deviceCodeSummary(result.device_code, locationId);
  }

  async function getDeviceCode({id, locationId}) {
    if (sandbox) fail('SQUARE_TERMINAL_SANDBOX_PAIRING', 'Square Test mode uses a sample terminal. Pair a physical terminal in Live mode.', 400);
    requiredId(locationId, 50);
    const result = await request(`${DEVICE_CODES}/${requiredId(id, 255)}`);
    return deviceCodeSummary(result.device_code, locationId, id);
  }

  async function createCheckout(expected) {
    checkCheckoutInput(expected);
    const {idempotencyKey, amountCents, referenceId, deviceId} = expected;
    requiredId(idempotencyKey, 64);
    const result = await request(CHECKOUTS, {
      method: 'POST', ambiguous: true,
      body: {
        idempotency_key: idempotencyKey,
        checkout: {
          amount_money: {amount: amountCents, currency: 'USD'},
          reference_id: referenceId,
          payment_type: 'CARD_PRESENT',
          payment_options: {autocomplete: true},
          device_options: {device_id: deviceId, tip_settings: {allow_tipping: false}, allow_auto_card_surcharge: false, skip_receipt_screen: true},
        },
      },
    });
    return checkoutSummary(result.checkout, expected);
  }

  async function getCheckout(expected, signal) {
    checkCheckoutInput(expected);
    const result = await request(`${CHECKOUTS}/${requiredId(expected.id, 255)}`, {signal, ambiguous: true});
    return checkoutSummary(result.checkout, expected);
  }

  async function cancelCheckout(expected) {
    checkCheckoutInput(expected);
    const result = await request(`${CHECKOUTS}/${requiredId(expected.id, 255)}/cancel`, {method: 'POST', body: {}, ambiguous: true});
    return checkoutSummary(result.checkout, expected);
  }

  async function findCheckout(expected) {
    checkCheckoutInput(expected);
    const startedAt = typeof expected.startedAt === 'number' ? expected.startedAt : Date.parse(expected.startedAt);
    const currentTime = now();
    const startAt = startedAt - CLOCK_SKEW_MS;
    if (!Number.isFinite(startedAt) || startAt > currentTime || currentTime - startAt >= CHECKOUT_RETENTION_MS) {
      fail('SQUARE_TERMINAL_SEARCH_UNCERTAIN', 'Square cannot verify the original checkout from its recent history. Keep this sale on hold while checking Square.', 409, true);
    }
    const signal = AbortSignal.timeout(timeout);
    const filter = {device_id: expected.deviceId, created_at: {start_at: new Date(startAt).toISOString()}};
    let cursor, found;
    for (let page = 0; page < 3; page++) {
      const result = await request(`${CHECKOUTS}/search`, {
        method: 'POST', signal, ambiguous: true,
        body: {limit: 100, query: {filter}, ...(cursor ? {cursor} : {})},
      });
      const checkouts = result.checkouts === undefined ? [] : result.checkouts;
      if (!Array.isArray(checkouts) || checkouts.length > 100) invalidResponse(true);
      for (const checkout of checkouts) {
        if (!isObject(checkout)) invalidResponse(true);
        if (checkout.reference_id !== expected.referenceId) continue;
        const match = checkoutSummary(checkout, expected, {allowMissingLocation: true});
        if (found && found.id !== match.id) fail('SQUARE_TERMINAL_SEARCH_UNCERTAIN', 'Square found more than one checkout for this sale. Keep the sale on hold while checking Square.', 409, true);
        found = match;
      }
      if (result.cursor == null || result.cursor === '') return found ? getCheckout({...expected, id: found.id}, signal) : null;
      if (typeof result.cursor !== 'string' || result.cursor.length > 2048 || result.cursor === cursor) invalidResponse(true);
      cursor = result.cursor;
    }
    fail('SQUARE_TERMINAL_SEARCH_UNCERTAIN', 'Square returned too many results to verify this checkout. Keep the sale on hold while checking Square.', 409, true);
  }

  // Call only with the payment ID from the verified completed checkout.
  async function verifyPayment(expected, {allowRefunds = false} = {}) {
    checkCheckoutInput(expected);
    const {id, checkoutId, locationId, referenceId, deviceId, amountCents} = expected;
    requiredId(checkoutId, 255);
    const {payment} = await request(`/v2/payments/${requiredId(id, 192)}`, {ambiguous: true});
    const identityMatches = payment?.id === id && payment.location_id === locationId && payment.reference_id === referenceId
      && (payment.terminal_checkout_id == null || payment.terminal_checkout_id === checkoutId)
      && (payment.device_details?.device_id == null || payment.device_details.device_id === deviceId);
    const refundIds = payment?.refund_ids ?? [];
    const refundedCents = payment?.refunded_money?.amount ?? 0;
    const originalOrNet=money=>exactUsd(money,amountCents)||allowRefunds&&exactUsd(money,amountCents-refundedCents);
    const exactPayment = originalOrNet(payment?.amount_money) && originalOrNet(payment?.total_money)
      && zeroUsd(payment?.tip_money) && Number.isSafeInteger(refundedCents) && refundedCents >= 0 && refundedCents <= amountCents
      && (payment?.refunded_money == null || exactUsd(payment.refunded_money, refundedCents))
      && Array.isArray(refundIds) && refundIds.length <= 100 && new Set(refundIds).size===refundIds.length && refundIds.every(value => isId(value))
      && (allowRefunds || refundedCents === 0 && refundIds.length === 0);
    if (!identityMatches || !exactPayment || payment.status !== 'COMPLETED' || !['CARD', 'WALLET'].includes(payment.source_type)) {
      fail('SQUARE_TERMINAL_PAYMENT_UNVERIFIED', 'Square has not confirmed a completed payment for this exact sale total. Check the original checkout.', 409, true);
    }
    const cardPresentReceipt=refundedCents||refundIds.length?undefined:normalizeCardPresentReceipt({
      brand:payment.card_details?.card?.card_brand,
      last4:payment.card_details?.card?.last_4,
      hostedReceiptUrl:payment.receipt_url
    },'square');
    return {id, status: 'COMPLETED', amountCents, locationId,...(allowRefunds?{refundIds,refundedCents,version:typeof payment.version_token==='string'&&payment.version_token.length<=512?payment.version_token:null}:{}),...(cardPresentReceipt?{cardPresentReceipt}:{})};
  }

  function recoveryPaymentSummary(payment, expected) {
    const {paymentId, id: checkoutId, locationId, referenceId, deviceId, amountCents} = expected;
    const status = payment?.status;
    if (!isId(payment?.id, 192) || paymentId && payment.id !== paymentId || payment.terminal_checkout_id !== checkoutId
      || payment.reference_id !== referenceId || payment.location_id !== locationId
      || payment.device_details?.device_id != null && payment.device_details.device_id !== deviceId
      || !RECOVERY_PAYMENT_STATES.has(status) || !['CARD', 'WALLET'].includes(payment.source_type)
      || !exactUsd(payment.amount_money, amountCents) || !zeroUsd(payment.tip_money)) invalidResponse(true);
    // A final unsuccessful payment can omit total_money. A completed payment
    // still needs the exact paid and refund checks in verifyPayment.
    if (status !== 'COMPLETED' && payment.total_money != null && !exactUsd(payment.total_money, amountCents)) invalidResponse(true);
    if (['CANCELED', 'FAILED'].includes(status) && (!zeroUsd(payment.refunded_money)
      || payment.refund_ids != null && (!Array.isArray(payment.refund_ids) || payment.refund_ids.length))) invalidResponse(true);
    return {paymentId: payment.id, providerStatus: status, referenceId, checkoutId, locationId, amountCents};
  }

  async function getRecoveryPayment(expected, signal) {
    checkCheckoutInput(expected);
    requiredId(expected.id, 255);
    const {payment} = await request(`/v2/payments/${requiredId(expected.paymentId, 192)}`, {signal, ambiguous: true});
    return recoveryPaymentSummary(payment, expected);
  }

  async function findRecoveryPayment(expected) {
    checkCheckoutInput(expected);
    requiredId(expected.id, 255);
    const age = now() - expected.startedAt;
    if (!Number.isFinite(age) || age < 0 || age >= CHECKOUT_RETENTION_MS) {
      fail('SQUARE_TERMINAL_SEARCH_UNCERTAIN', 'Square cannot check this payment from its recent history. Use the original payment ID from Square.', 409, true);
    }
    const query = new URLSearchParams({
      location_id: expected.locationId, begin_time: new Date(expected.startedAt - CLOCK_SKEW_MS).toISOString(), limit: '100',
    });
    const signal = AbortSignal.timeout(timeout), cursors = new Set();
    let match;
    for (let page = 0; page < 3; page++) {
      const result = await request('/v2/payments?' + query, {signal, ambiguous: true});
      const payments = result.payments === undefined ? [] : result.payments;
      if (!Array.isArray(payments) || payments.length > 100) invalidResponse(true);
      for (const payment of payments) {
        if (!isObject(payment)) invalidResponse(true);
        if (payment.terminal_checkout_id !== expected.id && payment.reference_id !== expected.referenceId) continue;
        const proof = recoveryPaymentSummary(payment, expected);
        if (match && proof.paymentId !== match.paymentId) invalidResponse(true);
        match = proof;
      }
      const cursor = result.cursor;
      if (cursor == null || cursor === '') return match ? getRecoveryPayment({...expected, paymentId: match.paymentId}, signal) : null;
      if (typeof cursor !== 'string' || cursor.length > 2048 || cursors.has(cursor)) invalidResponse(true);
      cursors.add(cursor);
      query.set('cursor', cursor);
    }
    fail('SQUARE_TERMINAL_SEARCH_UNCERTAIN', 'Square returned too many results to verify this checkout. Use the original payment ID from Square.', 409, true);
  }

  function refundReason({attemptId, squareReasonVersion}) {
    // Previously dispatched refunds must retain their exact idempotent request and evidence.
    if (squareReasonVersion === undefined) return `ShipSimple refund ${attemptId}`;
    if (squareReasonVersion === 2) return `ToughShip refund ${attemptId}`;
    invalidResponse(true);
  }
  function refundSummary(value, expected, {matchReason = true} = {}) {
    if (!isId(value?.id) || expected.refundId && value.id !== expected.refundId || value.payment_id !== expected.paymentId ||
        value.location_id !== expected.locationId || value.unlinked === true || !REFUND_STATES.has(value.status)) invalidResponse(true);
    const sameReason = value.reason === refundReason(expected);
    if (!matchReason && !sameReason) return null;
    if (!sameReason || !exactUsd(value.amount_money, expected.amountCents)) invalidResponse(true);
    return {id:value.id, status:value.status};
  }
  async function createRefund(expected) {
    const {paymentId, amountCents, attemptId, version} = expected;
    requiredId(paymentId, 192);
    requiredId(attemptId, 45);
    if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || typeof version!=='string'||!version||version.length>512) invalidResponse(true);
    const result = await request(REFUNDS, {method:'POST', ambiguous:true, body:{
      idempotency_key:attemptId, payment_id:paymentId, amount_money:{amount:amountCents,currency:'USD'},
      reason:refundReason(expected), payment_version_token:version,
    }});
    return refundSummary(result.refund, expected);
  }
  async function getRefund(expected) {
    const result = await request(`${REFUNDS}/${requiredId(expected.refundId,255)}`, {ambiguous:true});
    return refundSummary(result.refund,expected);
  }
  async function findRefund(expected, refundIds) {
    if (refundIds.length>12) invalidResponse(true);
    const signal=AbortSignal.timeout(timeout);
    let found;
    for (const id of refundIds) {
      const result = await request(`${REFUNDS}/${requiredId(id,255)}`, {signal,ambiguous:true});
      const match=refundSummary(result.refund,{...expected,refundId:id},{matchReason:false});
      if(match&&found) invalidResponse(true);
      if(match)found=match;
    }
    return found;
  }

  return {listLocations, createDeviceCode, getDeviceCode, createCheckout, getCheckout, cancelCheckout, findCheckout, verifyPayment, getRecoveryPayment, findRecoveryPayment, createRefund, getRefund, findRefund};
}
