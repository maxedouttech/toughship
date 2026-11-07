// Read-only Square reconciliation. This client cannot start a checkout, refund or transfer.
import {accountingFail} from './accounting-export-format.mjs';

const BASE = 'https://connect.squareup.com';
const PAGE_SIZE = 100;
const MAX_PAGES = 4;
const MAX_PAYOUTS = 30;
const MAX_BODY_BYTES = 1024 * 1024;
const ID = /^[A-Za-z0-9_:-]{1,255}$/;
const DATE = /^\d{4}-\d\d-\d\dT/;
const STATUS = new Set(['SENT', 'PAID', 'FAILED']);
const isId = value => typeof value === 'string' && ID.test(value);
const isInstant = value => typeof value === 'string' && DATE.test(value) && Number.isFinite(Date.parse(value));
const invalid = () => accountingFail('SQUARE_PAYOUT_RESPONSE', 'Square returned deposit details ShipSimple could not verify. Check this period in Square.', 502);
const tooMany = () => accountingFail('SQUARE_PAYOUT_LIMIT', 'This period has more deposit activity than ShipSimple can verify here. Open Square to review the complete deposits.', 409);

function usd(value) {
  const currency = value?.currency ?? value?.currency_code;
  if (currency !== 'USD' || (value.currency_code != null && value.currency_code !== currency) || !Number.isSafeInteger(value.amount)) invalid();
  return value.amount;
}

async function responseBody(response) {
  if (Number(response.headers.get('content-length')) > MAX_BODY_BYTES || !response.body) {
    void response.body?.cancel().catch(() => {});
    invalid();
  }
  const reader = response.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_BODY_BYTES) {
        void reader.cancel().catch(() => {});
        invalid();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  let result;
  try { result = JSON.parse(Buffer.concat(chunks, length).toString('utf8')); }
  catch { invalid(); }
  if (!result || typeof result !== 'object' || Array.isArray(result) || (result.errors != null && (!Array.isArray(result.errors) || result.errors.length))) invalid();
  return result;
}

export async function readSquarePayouts({config, begin, end, fetchImpl = fetch, check = () => {}, timeoutMs = 12000}) {
  const {locationId, accessToken} = config ?? {};
  if (!isId(locationId) || typeof accessToken !== 'string' || !/^[A-Za-z0-9._~+/=-]{8,1024}$/.test(accessToken)) {
    accountingFail('SQUARE_PAYOUT_CONNECTION', 'Connect the store’s live Square location before checking deposits.', 409);
  }
  if (!isInstant(begin) || !isInstant(end) || Date.parse(begin) >= Date.parse(end)) invalid();
  const signal = AbortSignal.timeout(timeoutMs);

  async function page(path, params) {
    check();
    let response;
    try {
      response = await fetchImpl(`${BASE}${path}?${params}`, {
        method: 'GET', signal, redirect: 'error',
        headers: {Authorization: `Bearer ${accessToken}`, 'Square-Version': '2026-09-16', Accept: 'application/json'},
      });
    } catch {
      accountingFail('SQUARE_PAYOUT_UNAVAILABLE', 'Square deposits could not be reached. Try again or check the period in Square.', 503);
    }
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      if (response.status === 401 || response.status === 403) accountingFail('SQUARE_PAYOUT_ACCESS', 'Square did not grant access to deposits. Check the saved connection and its payout permission.', 403);
      accountingFail('SQUARE_PAYOUT_UNAVAILABLE', 'Square could not provide the deposit details. Check the period in Square.', 503);
    }
    let result;
    try { result = await responseBody(response); }
    catch (error) {
      if (error.code === 'SQUARE_PAYOUT_RESPONSE') throw error;
      accountingFail('SQUARE_PAYOUT_UNAVAILABLE', 'Square did not finish sending the deposit details. Try again or check the period in Square.', 503);
    }
    check();
    return result;
  }

  async function list(path, field, initial, maximum, project) {
    const rows = [], ids = new Set(), cursors = new Set();
    const params = new URLSearchParams({...initial, limit: String(PAGE_SIZE)});
    for (let i = 0; i < MAX_PAGES; i++) {
      const result = await page(path, params);
      const values = result[field] ?? [];
      if (!Array.isArray(values) || values.length > PAGE_SIZE) invalid();
      if (rows.length + values.length > maximum) tooMany();
      for (const value of values) {
        const row = project(value);
        if (ids.has(row.id)) invalid();
        ids.add(row.id);
        rows.push(row);
      }
      const cursor = result.cursor;
      if (cursor == null || cursor === '') return rows;
      if (typeof cursor !== 'string' || cursor.length > 2048 || cursors.has(cursor)) invalid();
      cursors.add(cursor);
      params.set('cursor', cursor);
    }
    tooMany();
  }

  const payouts = await list('/v2/payouts', 'payouts', {location_id: locationId, begin_time: begin, end_time: end}, MAX_PAYOUTS, value => {
    if (!isId(value?.id) || value.location_id !== locationId || !isInstant(value.created_at) || !STATUS.has(value.status) || Date.parse(value.created_at) < Date.parse(begin) || Date.parse(value.created_at) > Date.parse(end)) invalid();
    return {id: value.id, status: value.status, createdAt: value.created_at, amountCents: usd(value.amount_money)};
  });

  for (const payout of payouts) {
    payout.entries = await list(`/v2/payouts/${encodeURIComponent(payout.id)}/payout-entries`, 'payout_entries', {}, PAGE_SIZE * MAX_PAGES, value => {
      if (!isId(value?.id) || value.payout_id !== payout.id || typeof value.type !== 'string' || !/^[A-Z_]{1,60}$/.test(value.type)) invalid();
      const paymentId = value.type === 'CHARGE' ? value.type_charge_details?.payment_id : value.type === 'REFUND' ? value.type_refund_details?.payment_id : null;
      const refundId = value.type === 'REFUND' ? value.type_refund_details?.refund_id : null;
      if ((['CHARGE', 'REFUND'].includes(value.type) && !isId(paymentId)) || (value.type === 'REFUND' && !isId(refundId))) invalid();
      return {id: value.id, type: value.type, paymentId, refundId, grossCents: usd(value.gross_amount_money), feeCents: usd(value.fee_amount_money), netCents: usd(value.net_amount_money)};
    });
  }
  return payouts;
}
