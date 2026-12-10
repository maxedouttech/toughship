/**
 * End-of-Shift Cash Drawer Denomination Counter & Z-Report Reconciliation Math.
 * Pure integer-cent arithmetic — zero floating point rounding drift.
 */

export const CASH_DENOMINATIONS = Object.freeze([
  { key: 'b100', label: '$100 bills', unitCents: 10000, group: 'bills' },
  { key: 'b50', label: '$50 bills', unitCents: 5000, group: 'bills' },
  { key: 'b20', label: '$20 bills', unitCents: 2000, group: 'bills' },
  { key: 'b10', label: '$10 bills', unitCents: 1000, group: 'bills' },
  { key: 'b5', label: '$5 bills', unitCents: 500, group: 'bills' },
  { key: 'b1', label: '$1 bills', unitCents: 100, group: 'bills' },
  { key: 'c25', label: 'Quarters (25¢)', unitCents: 25, group: 'coins' },
  { key: 'c10', label: 'Dimes (10¢)', unitCents: 10, group: 'coins' },
  { key: 'c5', label: 'Nickels (5¢)', unitCents: 5, group: 'coins' },
  { key: 'c1', label: 'Pennies (1¢)', unitCents: 1, group: 'coins' }
]);

const safeQty = v => {
  const n = Math.floor(Number(v) || 0);
  return Number.isFinite(n) && n > 0 ? Math.min(100000, n) : 0;
};

const safeCents = v => {
  const n = Math.round(Number(v) || 0);
  return Number.isSafeInteger(n) ? n : 0;
};

export function calculateDrawerCount({
  counts = {},
  openingFloatCents = 0,
  netCashSalesCents = 0,
  netMovementCents = 0,
  savedCountCents
} = {}) {
  let billsCents = 0;
  let coinsCents = 0;
  const lines = [];

  for (const denom of CASH_DENOMINATIONS) {
    const qty = safeQty(counts[denom.key]);
    const subtotalCents = qty * denom.unitCents;
    if (denom.group === 'bills') billsCents += subtotalCents;
    else coinsCents += subtotalCents;
    lines.push({ ...denom, qty, subtotalCents });
  }

  const totalCountedCents = Number.isSafeInteger(savedCountCents) ? savedCountCents : billsCents + coinsCents;
  const safeFloat = Math.max(0, safeCents(openingFloatCents));
  const safeNetCash = safeCents(netCashSalesCents);
  const expectedDrawerCents = safeFloat + safeNetCash + safeCents(netMovementCents);
  const varianceCents = totalCountedCents - expectedDrawerCents;
  const varianceStatus = varianceCents === 0 ? 'balanced' : varianceCents > 0 ? 'over' : 'short';
  const depositToSafeCents = Math.max(0, totalCountedCents - safeFloat);

  return {
    lines,
    billsCents,
    coinsCents,
    totalCountedCents,
    openingFloatCents: safeFloat,
    netCashSalesCents: safeNetCash,
    expectedDrawerCents,
    varianceCents,
    varianceStatus,
    depositToSafeCents
  };
}

function thisRegister(id, stationId) {
  return Boolean(id && id !== 'all' && id !== 'unassigned' && (!stationId || id === stationId));
}

// The payments report includes its own sales summary. Keep it on one snapshot
// so a sale between two requests can't make the breakdown disagree with the total.
function dailySales(report, stationId) {
  const {summary, rows, filters} = report || {};
  if (!thisRegister(filters?.stationId, stationId) || !summary || !Array.isArray(rows) ||
      !rows.length || report.hasMore || !rows.every(row =>
        typeof row?.method === 'string' && row.method && Number.isSafeInteger(row.netCollectedCents)
      )) return null;
  const {netSalesCents, netTaxCents, netCollectedCents} = summary;
  if (![netSalesCents, netTaxCents, netCollectedCents].every(Number.isSafeInteger) ||
      netSalesCents + netTaxCents !== netCollectedCents ||
      rows.reduce((sum, row) => sum + row.netCollectedCents, 0) !== netCollectedCents) return null;
  return {summary, rows, today: report.today, timeZone: report.timeZone};
}

// A drawer may span midnight, or there may be multiple shifts today.
// Only use a saved closing count from today's most recent shift when no drawer is open.
function drawerSnapshot(till, stationId, sales) {
  if (!thisRegister(till?.stationFilter, stationId)) return null;
  let shift = till.current;
  if (till.open === false && shift === null) {
    const latest = till.shifts?.[0];
    if (!latest || !sales?.today || !sales.timeZone) return {status: 'none'};
    const closedAt = latest.closure?.createdAt;
    if (latest.status !== 'closed' || !Number.isSafeInteger(closedAt)) return null;
    let date;
    try {
      date = new Intl.DateTimeFormat('sv-SE', {timeZone: sales.timeZone}).format(closedAt);
    } catch {
      return null;
    }
    if (date !== sales.today) return {status: 'none'};
    shift = latest;
  } else if (till.open !== true || shift?.status !== 'open') return null;
  if (shift.stationId && shift.stationId !== till.stationFilter) return null;
  const {openingCashCents, expectedCashCents, status, closure} = shift;
  const {cashSalesCents, cashRefundedCents, cashInCents, cashOutCents} =
    (status === 'closed' ? closure.totals : shift.totals) || {};
  if (![openingCashCents, cashSalesCents, cashRefundedCents, cashInCents, cashOutCents]
    .every(n => Number.isSafeInteger(n) && n >= 0)) return null;
  const netCashSalesCents = cashSalesCents - cashRefundedCents;
  const netMovementCents = cashInCents - cashOutCents;
  if (!Number.isSafeInteger(expectedCashCents) ||
      openingCashCents + netCashSalesCents + netMovementCents !== expectedCashCents) return null;
  const savedCountCents = status === 'closed' ? closure.countedCashCents : undefined;
  if (status === 'closed' && (!Number.isSafeInteger(savedCountCents) || savedCountCents < 0 ||
      closure.expectedCashCents !== expectedCashCents || savedCountCents - expectedCashCents !== closure.differenceCents)) return null;
  return {status, openingFloatCents: openingCashCents, netCashSalesCents, netMovementCents, savedCountCents};
}

export async function loadZReport(api, stationId) {
  async function read(path) {
    try { return await api(path, undefined, 'GET'); }
    catch { return null; }
  }
  const [report, till] = await Promise.all([
    read('/api/register/retail-reports?kind=payments&stationId=current'),
    read('/api/register/till?stationId=current'),
  ]);
  const sales = dailySales(report, stationId);
  const drawer = drawerSnapshot(till, stationId || (sales && report.filters.stationId), sales);
  return {sales, drawer};
}
