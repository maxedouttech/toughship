import { RegisterError } from './register-error.mjs';
import { PRIMARY_STATION_ID } from './station-context.mjs';

export function stationMatches(record, filter) {
  return filter === 'all' || (filter === 'unassigned' ? record.stationId === undefined : record.stationId === filter);
}

export function reportDate(value) {
  if (value) {
    const instant = Date.parse(value + 'T00:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(instant) || new Date(instant).toISOString().slice(0, 10) !== value) {
      throw new RegisterError('REGISTER_INVALID_DATE', 'Use a calendar date in YYYY-MM-DD form.');
    }
  }
  return value;
}

export function validateReportDateOrder(from, to) {
  if (from && to && from > to) throw new RegisterError('REGISTER_INVALID_DATE', 'The end date must follow the start date.');
}

export function reportDateFormatter(timeZone) {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  } catch {
    throw new RegisterError('REGISTER_INVALID_DATE', 'Choose a valid store time zone.');
  }
}

export function reportRecordFilter({ from, to, shiftId, stationFilter, station, includeUnassigned, formatter }) {
  // Records saved before register setup can belong to the original standalone drawer.
  const includeLegacy = includeUnassigned === true && stationFilter === PRIMARY_STATION_ID &&
    station.stationId === PRIMARY_STATION_ID && !station.sharedStore;
  return record => {
    const date = formatter.format(record.createdAt);
    return (stationMatches(record, stationFilter) || (includeLegacy && record.stationId === undefined)) &&
      (!shiftId || record.shiftId === shiftId) && (!from || date >= from) && (!to || date <= to);
  };
}

export function emptyReportTotals() {
  return {
    saleCount: 0, refundCount: 0, subtotalCents: 0, taxCents: 0, grossSalesCents: 0,
    refundSubtotalCents: 0, refundTaxCents: 0, refundTotalCents: 0, netSalesCents: 0,
    cashReceivedCents: 0, checkReceivedCents: 0, cardReceivedCents: 0,
    cashRefundedCents: 0, checkRefundedCents: 0, cardRefundedCents: 0,
    cashInCents: 0, cashOutCents: 0, expectedCashCents: 0,
  };
}

export function addReportSale(totals, sale, addMoney) {
  totals.saleCount++;
  totals.subtotalCents = addMoney(totals.subtotalCents, sale.subtotalCents);
  totals.taxCents = addMoney(totals.taxCents, sale.taxCents);
  totals.grossSalesCents = addMoney(totals.grossSalesCents, sale.totalCents);
  totals.cashReceivedCents = addMoney(totals.cashReceivedCents, sale.payment.cashAppliedCents);
  totals.checkReceivedCents = addMoney(totals.checkReceivedCents, sale.payment.checkAppliedCents);
  totals.cardReceivedCents = addMoney(totals.cardReceivedCents, sale.payment.cardAppliedCents ?? 0);
}

export function addReportRefund(totals, refund, addMoney) {
  totals.refundCount++;
  totals.refundSubtotalCents = addMoney(totals.refundSubtotalCents, refund.subtotalCents);
  totals.refundTaxCents = addMoney(totals.refundTaxCents, refund.taxCents);
  totals.refundTotalCents = addMoney(totals.refundTotalCents, refund.totalCents);
  const tender = refund.method === 'cash' ? 'cashRefundedCents' : refund.method === 'card' ? 'cardRefundedCents' : 'checkRefundedCents';
  totals[tender] = addMoney(totals[tender], refund.totalCents);
}

export function finishReportTotals(totals) {
  totals.netSalesCents = totals.grossSalesCents - totals.refundTotalCents;
  totals.expectedCashCents = totals.cashReceivedCents - totals.cashRefundedCents + totals.cashInCents - totals.cashOutCents;
}

export function reportSaleSummary(sale) {
  const { id, receiptNumber, createdAt, totalCents, stationId, stationName } = sale;
  return { id, receiptNumber, createdAt, totalCents, ...(stationId ? { stationId, stationName } : {}) };
}

export function reportLowStock(catalog) {
  return catalog.items.filter(item => item.active && item.trackStock && item.stockQuantity <= item.reorderPoint)
    .map(({ id, name, stockQuantity, reorderPoint }) => ({ id, name, stockQuantity, reorderPoint }));
}

export function needsShippingFulfillment(record) {
  return !['purchased', 'completed', 'refunded'].includes(record.status);
}
