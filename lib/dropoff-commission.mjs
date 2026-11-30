/**
 * Drop-Off & Carrier Access Point Commission Reconciliation Report
 * Tallies carrier drop-offs and prepaid returns (UPS Access Point, FedEx HAL, USPS, DHL)
 * by date range with configurable per-package commission payout rates and formula-safe CSV export.
 */

export const COMMISSION_CARRIERS = ['ups', 'fedex', 'usps', 'dhl'];

export const CARRIER_PROGRAM_LABELS = {
  ups: { carrierName: 'UPS', program: 'UPS Access Point / Authorized Drop-Off' },
  fedex: { carrierName: 'FedEx', program: 'FedEx OnSite / HAL / Drop-Off' },
  usps: { carrierName: 'USPS', program: 'USPS Approved Postal Provider' },
  dhl: { carrierName: 'DHL Express', program: 'DHL ServicePoint Drop-Off' }
};

export const DEFAULT_COMMISSION_RATES_CENTS = {
  ups: 100,   // $1.00 / pkg
  fedex: 100, // $1.00 / pkg
  usps: 50,   // $0.50 / pkg
  dhl: 100    // $1.00 / pkg
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function csvCell(v) {
  const s = String(v ?? '').replace(/\r?\n/g, ' ');
  const safe = /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
  return /[",]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
}

function dateKeyInZone(ts, timeZone = 'America/Los_Angeles') {
  const ms = typeof ts === 'number' ? ts : Date.parse(ts);
  if (!Number.isFinite(ms)) return '';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date(ms));
    const y = parts.find(p => p.type === 'year')?.value;
    const m = parts.find(p => p.type === 'month')?.value;
    const d = parts.find(p => p.type === 'day')?.value;
    return y && m && d ? `${y}-${m}-${d}` : '';
  } catch {
    return new Date(ms).toISOString().slice(0, 10);
  }
}

export function normalizeCommissionRates(input = {}) {
  const out = { ...DEFAULT_COMMISSION_RATES_CENTS };
  if (!input || typeof input !== 'object') return out;
  for (const carrier of COMMISSION_CARRIERS) {
    const raw = input[carrier];
    if (raw === undefined || raw === null || raw === '') continue;
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 100000) {
      out[carrier] = Math.round(parsed);
    }
  }
  return out;
}

export function buildDropoffCommissionReport({
  intakes = [],
  from = '',
  to = '',
  ratesCents = {},
  timeZone = 'America/Los_Angeles',
  now = Date.now()
} = {}) {
  const today = dateKeyInZone(now, timeZone) || new Date(now).toISOString().slice(0, 10);
  const startDate = DATE_RE.test(from) ? from : today.slice(0, 8) + '01';
  const endDate = DATE_RE.test(to) ? to : today;
  const rates = normalizeCommissionRates(ratesCents);

  const buckets = new Map();
  for (const c of COMMISSION_CARRIERS) {
    buckets.set(c, {
      carrier: c,
      carrierName: CARRIER_PROGRAM_LABELS[c].carrierName,
      program: CARRIER_PROGRAM_LABELS[c].program,
      dropoffVisits: 0,
      dropoffPackages: 0,
      returnVisits: 0,
      returnPackages: 0,
      totalVisits: 0,
      totalPackages: 0,
      handedOverPackages: 0,
      inStorePackages: 0,
      rateCents: rates[c],
      estimatedPayoutCents: 0
    });
  }

  const dailyMap = new Map();

  for (const intake of intakes || []) {
    if (!intake || intake.status === 'cancelled') continue;
    const kind = String(intake.type || intake.kind || '').toLowerCase();
    if (kind !== 'dropoff' && kind !== 'return') continue;

    const carrier = String(intake.carrier || '').toLowerCase();
    if (!buckets.has(carrier)) continue;

    const dayKey = dateKeyInZone(intake.createdAt || intake.updatedAt, timeZone);
    if (!dayKey || dayKey < startDate || dayKey > endDate) continue;

    const pkgCount = Math.max(1, Number(intake.packageCount) || (Array.isArray(intake.trackingNumbers) ? intake.trackingNumbers.length : 0) || 1);
    const bucket = buckets.get(carrier);
    bucket.totalVisits += 1;
    bucket.totalPackages += pkgCount;
    if (kind === 'return') {
      bucket.returnVisits += 1;
      bucket.returnPackages += pkgCount;
    } else {
      bucket.dropoffVisits += 1;
      bucket.dropoffPackages += pkgCount;
    }
    if (intake.status === 'handed_over') {
      bucket.handedOverPackages += pkgCount;
    } else {
      bucket.inStorePackages += pkgCount;
    }

    if (!dailyMap.has(dayKey)) {
      dailyMap.set(dayKey, { date: dayKey, ups: 0, fedex: 0, usps: 0, dhl: 0, totalPackages: 0, estimatedPayoutCents: 0 });
    }
    const dayRow = dailyMap.get(dayKey);
    dayRow[carrier] += pkgCount;
    dayRow.totalPackages += pkgCount;
    dayRow.estimatedPayoutCents += pkgCount * rates[carrier];
  }

  const rows = [];
  let totalVisits = 0;
  let totalDropoffPackages = 0;
  let totalReturnPackages = 0;
  let totalPackages = 0;
  let totalHandedOverPackages = 0;
  let totalEstimatedPayoutCents = 0;

  for (const c of COMMISSION_CARRIERS) {
    const row = buckets.get(c);
    row.estimatedPayoutCents = row.totalPackages * row.rateCents;
    totalVisits += row.totalVisits;
    totalDropoffPackages += row.dropoffPackages;
    totalReturnPackages += row.returnPackages;
    totalPackages += row.totalPackages;
    totalHandedOverPackages += row.handedOverPackages;
    totalEstimatedPayoutCents += row.estimatedPayoutCents;
    rows.push(row);
  }

  const daily = [...dailyMap.values()].sort((a, b) => b.date.localeCompare(a.date));

  return {
    format: 'shipsimple-dropoff-commission-v1',
    timeZone,
    filters: { from: startDate, to: endDate },
    ratesCents: rates,
    summary: {
      totalVisits,
      totalDropoffPackages,
      totalReturnPackages,
      totalPackages,
      totalHandedOverPackages,
      totalInStorePackages: totalPackages - totalHandedOverPackages,
      totalEstimatedPayoutCents
    },
    rows,
    daily,
    notices: [
      'Estimated commission payouts multiply each carrier’s recorded drop-off and prepaid return package count by your configured per-package rate.',
      'Reconcile this total against monthly UPS Access Point, FedEx OnSite/HAL, USPS, and DHL commission statements before booking final revenue.',
      'Cancelled intake records are automatically excluded.'
    ]
  };
}

export function dropoffCommissionCsv(report) {
  const header = [
    'Carrier',
    'Program',
    'Drop-off Visits',
    'Drop-off Packages',
    'Return Visits',
    'Return Packages',
    'Total Packages',
    'Handed to Carrier',
    'Still in Store',
    'Rate Per Package (USD)',
    'Estimated Payout (USD)'
  ];
  const lines = [header.map(csvCell).join(',')];
  for (const r of report?.rows || []) {
    lines.push([
      r.carrierName,
      r.program,
      r.dropoffVisits,
      r.dropoffPackages,
      r.returnVisits,
      r.returnPackages,
      r.totalPackages,
      r.handedOverPackages,
      r.inStorePackages,
      (r.rateCents / 100).toFixed(2),
      (r.estimatedPayoutCents / 100).toFixed(2)
    ].map(csvCell).join(','));
  }
  const s = report?.summary;
  if (s) {
    lines.push([
      'TOTAL',
      `${report.filters?.from || ''} to ${report.filters?.to || ''}`,
      '',
      s.totalDropoffPackages,
      '',
      s.totalReturnPackages,
      s.totalPackages,
      s.totalHandedOverPackages,
      s.totalInStorePackages,
      '',
      (s.totalEstimatedPayoutCents / 100).toFixed(2)
    ].map(csvCell).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}
