import {bindRegisterReadAccess} from './register.mjs';
import {accountingDayProjector} from './accounting-reader-context.mjs';
import {captureAccountingAuthority} from './accounting-capture-authority.mjs';
import {AccountingExportError, accountingDate, accountingFail, accountingSum} from './accounting-export-format.mjs';
import {readSquarePayouts} from './square-payouts.mjs';
import {activeSquareAttempt,activeSquareRefund} from './square-register-state.mjs';
import {activeStripeAttempt,activeStripeRefund} from './register-card-state.mjs';

export const STORE_DAY_CLOSEOUT_PATH = '/api/store-day-closeout';
const DAY = 86400000;
const MAX_ROWS = 2000;

function localDayStart(date, dayAt) {
  const utc = Date.parse(date + 'T00:00:00Z');
  let lower = utc - DAY, upper = utc + DAY;
  while (lower < upper) {
    const middle = Math.floor((lower + upper) / 2);
    if (dayAt(middle) < date) lower = middle + 1;
    else upper = middle;
  }
  return lower;
}

function selectDay(url, now, dayAt) {
  const query = url.searchParams;
  const today = dayAt(now);
  if ([...query.keys()].some(key => !['day', 'square'].includes(key)) || query.getAll('day').length > 1 || query.getAll('square').length > 1 || (query.has('square') && query.get('square') !== '1')) {
    accountingFail('CLOSEOUT_INPUT', 'Choose one store date and whether to check Square deposits.');
  }
  const day = query.has('day') ? accountingDate(query.get('day')) : today;
  if (day > today || day < '1970-01-03') accountingFail('CLOSEOUT_DATE', 'Choose a store date through today.');
  return {day, today, wantsSquare: query.has('square')};
}

function send(res, status, result) {
  res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
  res.end(JSON.stringify(result));
  return true;
}

export function summarizeCarrierBillDay(ledger, day) {
  const voided = new Set(ledger.voids.map(row => row.billId));
  const bills = ledger.bills.filter(bill => bill.invoiceDate === day && !voided.has(bill.id));
  const total = key => accountingSum(bills.map(bill => bill.totals[key]));
  return {
    count: bills.length, chargeCents: total('chargeCents'), taxCents: total('taxCents'),
    creditCents: total('creditCents'), netCents: total('netCents'),
    unmatchedLines: bills.reduce((count, bill) => count + bill.rows.filter(line => !line.match).length, 0),
  };
}

async function registerDay(reader, day, dayAt, check) {
  async function collect(map, keep, project) {
    const rows = [];
    for await (const page of reader.scan(map, {predicate: keep, pageSize: 100, pageBytes: 2 * 1024 * 1024})) {
      check();
      if (rows.length + page.length > MAX_ROWS) accountingFail('CLOSEOUT_LIMIT', 'This day has more activity than this view can verify. Open Reports for the full records.', 413);
      for (const original of page) {
        const row = await project(original);
        if (row) rows.push(row);
      }
      check();
    }
    return rows;
  }

  const onDay = row => dayAt(row.createdAt) === day;
  const drawers = await collect('tillClosures', onDay, row => ({
    id: row.id, register: row.stationName || 'Register', at: row.createdAt,
    expectedCents: row.expectedCashCents, countedCents: row.countedCashCents, differenceCents: row.differenceCents,
  }));
  const cashCounts = await collect('settlements', onDay, row => ({
    id: row.id, register: row.stationName || 'Register', at: row.createdAt, from: row.from, to: row.to,
    expectedCents: row.expectedCashCents, countedCents: row.countedCashCents, differenceCents: row.differenceCents,
  }));
  const cardSales = await collect('sales', row => ['square', 'stripe'].includes(row.payment?.provider) && onDay(row), row => {
    const amountCents = row.payment.cardAppliedCents;
    return row.payment.provider === 'stripe' ? {provider: 'stripe', amountCents} : {
      id: row.payment.paymentId, locationId: row.payment.locationId,
      receipt: row.receiptNumber, at: row.createdAt, amountCents,
    };
  });
  const sales = cardSales.filter(row => row.provider !== 'stripe');
  const stripeSales = cardSales.filter(row => row.provider === 'stripe');
  const cardRefunds = await collect('refunds', row => row.method === 'card' && onDay(row), async row => {
    const original = await reader.get('sales', row.saleId);
    if(original?.payment?.provider==='stripe'&&typeof row.stripeRefundId==='string')return {provider:'stripe',amountCents:-row.totalCents};
    if (original?.payment?.provider !== 'square' || typeof row.squareRefundId !== 'string') {
      accountingFail('CLOSEOUT_ORIGINAL_REQUIRED', 'A saved card refund needs its original receipt. Review it before reconciling this day.', 409);
    }
    return {
      id: row.squareRefundId, paymentId: original.payment.paymentId, locationId: original.payment.locationId,
      receipt: original.receiptNumber, at: row.createdAt, amountCents: -row.totalCents,
    };
  });
  const refunds=cardRefunds.filter(row=>row.provider!=='stripe'),stripeRefunds=cardRefunds.filter(row=>row.provider==='stripe');
  const startedOnDay = at => at != null && dayAt(at) === day;
  const pending = await collect('carts', cart => startedOnDay(activeSquareAttempt(cart)?.startedAt) || startedOnDay(activeStripeAttempt(cart)?.startedAt) || startedOnDay(activeSquareRefund(cart)?.record.createdAt) || startedOnDay(activeStripeRefund(cart)?.record.createdAt), cart => ({
    payment: startedOnDay(activeSquareAttempt(cart)?.startedAt),
    stripePayment: startedOnDay(activeStripeAttempt(cart)?.startedAt),
    refund: startedOnDay(activeSquareRefund(cart)?.record.createdAt),
    stripeRefund: startedOnDay(activeStripeRefund(cart)?.record.createdAt),
  }));
  return {drawers, cashCounts, sales, stripeSales, refunds, stripeRefunds, pending};
}

export function matchSquareCloseout(sales, refunds, payouts, locationId) {
  const keyed = (rows, kind) => new Map(rows.map(row => [row.id, {...row, kind, matches: []}]));
  const charges = keyed(sales, 'payment'), credits = keyed(refunds, 'refund');
  if (charges.size !== sales.length || credits.size !== refunds.length) accountingFail('CLOSEOUT_ORIGINAL_REQUIRED', 'More than one local record points to the same Square payment or refund. Review the saved receipts.', 409);
  const depositRows = [], outsideRefunds = [];
  for (const payout of payouts) {
    let exactEntries = 0, reviewEntries = 0;
    for (const entry of payout.entries) {
      const row = entry.type === 'CHARGE' ? charges.get(entry.paymentId) : entry.type === 'REFUND' ? credits.get(entry.refundId) : null;
      if (!row && entry.type === 'REFUND') {
        const charge = charges.get(entry.paymentId);
        if (charge?.locationId === locationId) {
          reviewEntries++;
          outsideRefunds.push({receipt: charge.receipt, id: entry.refundId, amountCents: entry.grossCents, payoutStatus: payout.status});
        }
      }
      if (!row || row.locationId !== locationId) continue;
      const exact = row.amountCents === entry.grossCents && (row.kind === 'payment' || row.paymentId === entry.paymentId) && accountingSum([entry.grossCents, -entry.feeCents]) === entry.netCents;
      row.matches.push({payoutId: payout.id, payoutStatus: payout.status, exact, feeCents: entry.feeCents, netCents: entry.netCents});
      if (exact) exactEntries++;
      else reviewEntries++;
    }
    if (exactEntries || reviewEntries) {
      const entryNetCents = accountingSum(payout.entries.map(entry => entry.netCents));
      depositRows.push({
        id: payout.id, status: payout.status, createdAt: payout.createdAt, amountCents: payout.amountCents,
        entryNetCents, differenceCents: accountingSum([payout.amountCents, -entryNetCents]),
        matchedEntries: exactEntries, reviewEntries, otherEntries: payout.entries.length - exactEntries - reviewEntries,
      });
    }
  }
  const activity = [...charges.values(), ...credits.values()].map(row => {
    const {locationId: originalLocation, matches, ...view} = row;
    const usable = matches.filter(match => match.payoutStatus !== 'FAILED');
    const settled = usable.length === 1 && usable[0].exact && matches.every(match => match.exact);
    const status = originalLocation !== locationId ? 'other_location' : settled ? (usable[0].payoutStatus === 'PAID' ? 'matched' : 'sent') : matches.length ? 'review' : 'not_seen';
    return {...view, status, ...(settled ? {payout: usable[0]} : {})};
  }).sort((a, b) => a.at - b.at);
  return {activity, deposits: depositRows, outsideRefunds};
}

export function createStoreDayCloseoutApi({security, now = Date.now, getRegister, getSettings, getSquareConfig, getCarrierBilling, assertReadable = () => {}, fetchImpl} = {}) {
  return {async handle(req, res, url, session) {
    if (req.method !== 'GET' || url.pathname !== STORE_DAY_CLOSEOUT_PATH) return false;
    try {
      const delegated = session.delegatedTaskAssertNow?.().delegated === true;
      const permission = delegated ? 'reports' : 'owner';
      const access = bindRegisterReadAccess(session, permission), authority = captureAccountingAuthority();
      function check() {
        session.privateOutputAssertNow?.(!delegated);
        access.check();
        authority.check();
        if (delegated) {
          session.delegatedTaskAssertNow();
        } else {
          security.requireManager(session);
          const actor = session.counterPermissionCheckNow?.('owner');
          if (actor?.then) actor.catch?.(() => {});
          if (actor?.kind !== 'owner' || actor.authenticated !== true) accountingFail('CLOSEOUT_OWNER_REQUIRED', 'Unlock Store settings with the owner PIN to see closeout.', 401);
          const cost = session.counterPermissionCheckNow('cost_view');
          if (cost?.then) cost.catch?.(() => {});
          if (!cost || cost.then || cost.authenticated !== true) accountingFail('CLOSEOUT_OWNER_REQUIRED', 'Owner cost access is required to see closeout.', 401);
        }
        assertReadable();
        return true;
      }
      check();
      const asOf = now(), initialSettings = getSettings(), timeZone = initialSettings.origin?.timeZone || 'America/Los_Angeles';
      const dayAt = accountingDayProjector(timeZone), {day, today, wantsSquare} = selectDay(url, asOf, dayAt);
      if (delegated && wantsSquare) accountingFail('CLOSEOUT_OWNER_REQUIRED', 'Only the owner can check Square deposits.', 401);
      if (wantsSquare) security.rateLimit(session, 'store-day-square-payouts', {limit: 4, windowMs: 60_000});
      const [register, billing] = await Promise.all([getRegister(), delegated ? null : getCarrierBilling()]);
      check();
      const billGuard = billing?.captureReadGuard();
      const carrier = billing ? summarizeCarrierBillDay(billing.read(), day) : null;
      const reader = await register.financialSnapshot({session: access.session, permission, authorizeNow: check});
      const local = await registerDay(reader, day, dayAt, check);
      const config = delegated ? null : getSquareConfig();
      const activity = delegated ? [] : [...local.sales.map(row => ({...row, kind: 'payment'})), ...local.refunds.map(row => ({...row, kind: 'refund'}))];
      let square = {status: delegated ? 'local' : config ? 'ready' : 'disconnected', activity, deposits: []};
      if (config && wantsSquare) {
        const checkConfig = () => {
          check();
          if (getSquareConfig()?.id !== config.id) accountingFail('CLOSEOUT_CONNECTION_CHANGED', 'The Square connection changed. Reopen closeout before checking deposits.', 409);
        };
        const start = localDayStart(day, dayAt), end = Math.min(start + 15 * DAY, asOf + 1);
        try {
          const payouts = await readSquarePayouts({config, begin: new Date(start).toISOString(), end: new Date(end).toISOString(), fetchImpl, check: checkConfig});
          square = {status: 'checked', windowEnd: new Date(end).toISOString(), ...matchSquareCloseout(local.sales, local.refunds, payouts, config.locationId)};
        } catch (error) {
          if (!(error instanceof AccountingExportError) || !error.code?.startsWith('SQUARE_PAYOUT_')) throw error;
          square = {...square, status: 'unavailable', warning: error.message};
        }
        checkConfig();
      }
      check();
      reader.checkCurrent();
      billGuard?.assertDeliveryCurrent();
      if ((getSettings().origin?.timeZone || 'America/Los_Angeles') !== timeZone) accountingFail('CLOSEOUT_DATE_CHANGED', 'The store time zone changed. Open closeout again.', 409);
      const {drawers, cashCounts, sales, stripeSales, refunds, stripeRefunds, pending} = local;
      const card = {paymentsCents: accountingSum(sales.map(row => row.amountCents)), refundsCents: accountingSum(refunds.map(row => -row.amountCents)),
        pendingPayments: pending.filter(row=>row.payment).length, pendingRefunds: pending.filter(row=>row.refund).length};
      const stripe = {paymentsCents: accountingSum(stripeSales.map(row => row.amountCents)), paymentCount: stripeSales.length,
        pendingPayments: pending.filter(row => row.stripePayment).length,refundsCents:accountingSum(stripeRefunds.map(row=>-row.amountCents)),
        refundCount:stripeRefunds.length,pendingRefunds:pending.filter(row=>row.stripeRefund).length};
      square.activity = square.activity.map(({locationId, paymentId, ...row}) => row);
      return send(res, 200, {day, today, timeZone, drawers, cashCounts, card, square, stripe, carrier});
    } catch (error) {
      if (error?.code === 'SOURCE_SNAPSHOT_CHANGED') return send(res, 409, {code: 'CLOSEOUT_SOURCE_CHANGED', error: 'Saved records changed during closeout. Open the current day again.'});
      if (error instanceof AccountingExportError) return send(res, error.status || 400, {code: error.code, error: error.message});
      throw error;
    }
  }};
}
