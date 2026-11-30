/**
 * Live Store Analytics & Peak Hours Aggregator.
 * Combines register sales/refunds, shipments, carrier drop-offs/returns, and mailboxes
 * into daily revenue trends, carrier volume shares, category mix, and peak-hour heatmaps.
 */

const CARRIERS = ['ups', 'fedex', 'usps', 'dhl'];
const CARRIER_NAMES = { ups: 'UPS', fedex: 'FedEx', usps: 'USPS', dhl: 'DHL Express' };
const DAY = 86400000;

function csvCell(v) {
  const s = String(v ?? '').replace(/\r?\n/g, ' ');
  const safe = /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
  return /[",]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
}

function zoneParts(ts, timeZone = 'America/Los_Angeles') {
  const ms = typeof ts === 'number' ? ts : Date.parse(ts);
  if (!Number.isFinite(ms)) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hour12: false
    }).formatToParts(new Date(ms));
    const y = parts.find(p => p.type === 'year')?.value;
    const m = parts.find(p => p.type === 'month')?.value;
    const d = parts.find(p => p.type === 'day')?.value;
    let hr = Number(parts.find(p => p.type === 'hour')?.value ?? 12);
    if (hr === 24) hr = 0;
    return { date: `${y}-${m}-${d}`, hour: hr, ms };
  } catch {
    const dt = new Date(ms);
    return { date: dt.toISOString().slice(0, 10), hour: dt.getUTCHours(), ms };
  }
}

function formatHourLabel(h) {
  if (h === 0) return '12 AM';
  if (h < 12) return `${h} AM`;
  if (h === 12) return '12 PM';
  return `${h - 12} PM`;
}

export function buildStoreAnalytics({
  registerState = {},
  operationsState = {},
  mailState = {},
  shipments = [],
  days = 30,
  timeZone = 'America/Los_Angeles',
  businessName = 'ShipSimple Counter',
  now = Date.now()
} = {}) {
  const windowDays = [7, 14, 30, 90].includes(Number(days)) ? Number(days) : 30;
  const dailyMap = new Map();
  const orderedDates = [];

  for (let offset = windowDays - 1; offset >= 0; offset--) {
    const ts = now - offset * DAY;
    const info = zoneParts(ts, timeZone);
    if (!info) continue;
    if (!dailyMap.has(info.date)) {
      const shortLabel = new Intl.DateTimeFormat('en-US', { timeZone, month: 'short', day: 'numeric' }).format(new Date(ts));
      dailyMap.set(info.date, {
        date: info.date,
        shortLabel,
        grossSalesCents: 0,
        refundsCents: 0,
        netRevenueCents: 0,
        salesCount: 0,
        packages: 0
      });
      orderedDates.push(info.date);
    }
  }

  const startDate = orderedDates[0] || '';
  const endDate = orderedDates[orderedDates.length - 1] || '';

  const hourly = [];
  for (let h = 7; h <= 19; h++) {
    hourly.push({ hour: h, label: formatHourLabel(h), events: 0, revenueCents: 0, intensity: 0 });
  }
  const bumpHour = (hr, rev = 0) => {
    const clamped = Math.max(7, Math.min(19, hr));
    const bucket = hourly[clamped - 7];
    if (bucket) {
      bucket.events += 1;
      bucket.revenueCents += rev;
    }
  };

  const categoryTotals = new Map();
  const addCategory = (name, cents) => {
    const key = String(name || 'General').trim() || 'General';
    categoryTotals.set(key, (categoryTotals.get(key) || 0) + cents);
  };

  let grossSalesCents = 0;
  let refundsCents = 0;
  let saleCount = 0;

  const salesList = Array.isArray(registerState?.sales)
    ? registerState.sales
    : Object.values(registerState?.sales || {});
  for (const sale of salesList) {
    if (!sale || sale.voided || sale.status === 'voided') continue;
    const info = zoneParts(sale.paidAt || sale.completedAt || sale.createdAt, timeZone);
    if (!info || info.date < startDate || info.date > endDate) continue;
    const total = Number.isSafeInteger(sale.totalCents)
      ? sale.totalCents
      : Number.isSafeInteger(sale.subtotalCents)
        ? sale.subtotalCents
        : 0;
    grossSalesCents += total;
    saleCount += 1;
    const bucket = dailyMap.get(info.date);
    if (bucket) {
      bucket.grossSalesCents += total;
      bucket.netRevenueCents += total;
      bucket.salesCount += 1;
    }
    bumpHour(info.hour, total);

    const lines = Array.isArray(sale.lines) ? sale.lines : [];
    if (lines.length) {
      for (const line of lines) {
        const amt = Number.isSafeInteger(line?.subtotalCents) ? line.subtotalCents : (Number.isSafeInteger(line?.totalCents) ? line.totalCents : 0);
        const cat = line?.kind === 'shipping'
          ? 'Shipping'
          : line?.kind === 'mailbox'
            ? 'Mailboxes'
            : line?.category || 'Retail & Packing';
        addCategory(cat, amt);
      }
    } else if (total > 0) {
      addCategory('Counter Sales', total);
    }
  }

  const refundsList = Array.isArray(registerState?.refunds)
    ? registerState.refunds
    : Object.values(registerState?.refunds || {});
  for (const ref of refundsList) {
    if (!ref) continue;
    const info = zoneParts(ref.createdAt || ref.refundedAt, timeZone);
    if (!info || info.date < startDate || info.date > endDate) continue;
    const amt = Number.isSafeInteger(ref.totalCents) ? ref.totalCents : (Number.isSafeInteger(ref.amountCents) ? ref.amountCents : 0);
    refundsCents += amt;
    const bucket = dailyMap.get(info.date);
    if (bucket) {
      bucket.refundsCents += amt;
      bucket.netRevenueCents -= amt;
    }
  }

  const carrierCounts = { ups: 0, fedex: 0, usps: 0, dhl: 0 };
  let outboundPackages = 0;
  let dropoffPackages = 0;
  let returnPackages = 0;
  const countedShipmentIds = new Set();

  for (const intake of operationsState?.intakes || []) {
    if (!intake || intake.status === 'cancelled') continue;
    const info = zoneParts(intake.createdAt || intake.updatedAt, timeZone);
    if (!info || info.date < startDate || info.date > endDate) continue;
    const count = Math.max(1, Number(intake.packageCount) || 1);
    const kind = String(intake.type || '').toLowerCase();
    if (kind === 'dropoff') dropoffPackages += count;
    else if (kind === 'return') returnPackages += count;
    else outboundPackages += count;

    if (intake.shipmentId) countedShipmentIds.add(intake.shipmentId);
    const c = String(intake.carrier || '').toLowerCase();
    if (CARRIERS.includes(c)) carrierCounts[c] += count;
    const bucket = dailyMap.get(info.date);
    if (bucket) bucket.packages += count;
    bumpHour(info.hour, 0);
  }

  for (const job of shipments || []) {
    if (!job || countedShipmentIds.has(job.id)) continue;
    if (!['purchased', 'external_completed'].includes(job.status)) continue;
    const info = zoneParts(job.createdAt || job.updatedAt, timeZone);
    if (!info || info.date < startDate || info.date > endDate) continue;
    const count = Math.max(1, Number(job.packageCount) || 1);
    outboundPackages += count;
    const c = String(job.carrier || '').toLowerCase();
    if (CARRIERS.includes(c)) carrierCounts[c] += count;
    const bucket = dailyMap.get(info.date);
    if (bucket) bucket.packages += count;
    bumpHour(info.hour, 0);
  }

  const totalPackages = outboundPackages + dropoffPackages + returnPackages;
  const totalCarrierPackages = Object.values(carrierCounts).reduce((a, b) => a + b, 0);
  const carrierMix = CARRIERS.map(c => ({
    carrier: c,
    carrierName: CARRIER_NAMES[c],
    packages: carrierCounts[c],
    sharePct: totalCarrierPackages > 0 ? Math.round((carrierCounts[c] / totalCarrierPackages) * 1000) / 10 : 0
  }));

  const maxHourEvents = Math.max(1, ...hourly.map(h => h.events));
  let peakHour = hourly[0];
  for (const h of hourly) {
    h.intensity = Math.round((h.events / maxHourEvents) * 100) / 100;
    if (h.events > (peakHour?.events || -1)) peakHour = h;
  }

  const mailboxes = Array.isArray(mailState?.mailboxes) ? mailState.mailboxes : [];
  const activeMailboxes = mailboxes.filter(m => m && ['active', 'rented', 'occupied'].includes(String(m.status || '').toLowerCase())).length;

  const netRevenueCents = grossSalesCents - refundsCents;
  const avgTicketCents = saleCount > 0 ? Math.round(netRevenueCents / saleCount) : 0;

  const categoryMix = [...categoryTotals.entries()]
    .map(([category, cents]) => ({ category, cents }))
    .sort((a, b) => b.cents - a.cents)
    .slice(0, 6);

  return {
    format: 'shipsimple-store-analytics-v1',
    businessName,
    timeZone,
    windowDays,
    filters: { from: startDate, to: endDate },
    summary: {
      grossSalesCents,
      refundsCents,
      netRevenueCents,
      saleCount,
      avgTicketCents,
      totalPackages,
      outboundPackages,
      dropoffPackages,
      returnPackages,
      activeMailboxes,
      peakHourLabel: peakHour && peakHour.events > 0 ? peakHour.label : 'No activity yet'
    },
    dailyTrend: orderedDates.map(d => dailyMap.get(d)),
    carrierMix,
    hourlyHeatmap: hourly,
    categoryMix
  };
}

export function storeAnalyticsCsv(report) {
  const header = ['Date', 'Sales Count', 'Gross Sales USD', 'Refunds USD', 'Net Revenue USD', 'Packages Handled'];
  const lines = [header.map(csvCell).join(',')];
  for (const d of report?.dailyTrend || []) {
    lines.push([
      d.date,
      d.salesCount,
      (d.grossSalesCents / 100).toFixed(2),
      (d.refundsCents / 100).toFixed(2),
      (d.netRevenueCents / 100).toFixed(2),
      d.packages
    ].map(csvCell).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}
