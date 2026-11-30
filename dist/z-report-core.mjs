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
  openingFloatCents = 20000,
  netCashSalesCents = 0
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

  const totalCountedCents = billsCents + coinsCents;
  const safeFloat = Math.max(0, safeCents(openingFloatCents));
  const safeNetCash = safeCents(netCashSalesCents);
  const expectedDrawerCents = safeFloat + safeNetCash;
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
