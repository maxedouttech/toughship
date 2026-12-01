// ShipSimple 3.1 Carrier Invoice Audit & Profit-Leak Catcher (Pure Core)
// Parses UPS & FedEx weekly billing CSVs, matches against saved ShipSimple shipments,
// flags DIM re-bills, residential/AHS/address surcharges, and computes realized margin.

export class CarrierAuditError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = 'CarrierAuditError';
    this.code = code;
    this.status = status;
  }
}

export function parseCsvRows(csvText) {
  const text = String(csvText ?? '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some(cell => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some(cell => cell.length > 0)) rows.push(row);
  return rows;
}

function parseMoneyToCents(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return 0;
  const negative = /^\(.*\)$/.test(s) || s.startsWith('-');
  const cleaned = s.replace(/[$,()\s+-]/g, '');
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return 0;
  const cents = Math.round(num * 100);
  return negative ? -cents : cents;
}

function parseNum(raw) {
  const num = Number(String(raw ?? '').replace(/[^0-9.-]/g, ''));
  return Number.isFinite(num) ? num : null;
}

function findColumn(headers, patterns) {
  const norm = headers.map(h => h.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim());
  for (const pat of patterns) {
    const idx = norm.findIndex(h => pat.test(h));
    if (idx >= 0) return idx;
  }
  return -1;
}

function classifyLeakFlags({description = '', origWeight = null, billedWeight = null}) {
  const flags = [];
  const d = description.toLowerCase();
  if ((origWeight !== null && billedWeight !== null && billedWeight > origWeight + 0.5) || /\b(?:dim|dimensional|weight correction|shipping charge correction|audit)\b/.test(d)) {
    flags.push('DIM_REBILL');
  }
  if (/residential/.test(d)) flags.push('RESIDENTIAL');
  if (/additional handling|\bahs\b|large package|oversize|over maximum/.test(d)) flags.push('ADDITIONAL_HANDLING');
  if (/address correction|invalid address|missing suite|apt/.test(d)) flags.push('ADDRESS_CORRECTION');
  if (/delivery area|\bdas\b|extended area|remote/.test(d)) flags.push('DELIVERY_AREA');
  return flags;
}

function normalizeTracking(raw) {
  return String(raw ?? '').replace(/[\s-]+/g, '').toUpperCase();
}

function detectCarrierFromTracking(tracking, fallback = 'carrier') {
  if (/^1Z[0-9A-Z]{16}$/.test(tracking)) return 'ups';
  if (/^(?:96\d{18,20}|\d{12}|\d{15}|\d{20})$/.test(tracking) && !/^9[1-5]/.test(tracking)) return 'fedex';
  if (/^9[1-5]\d{18,21}$/.test(tracking)) return 'usps';
  if (/^(?:JD\d{14,20}|\d{10})$/.test(tracking)) return 'dhl';
  return fallback;
}

export function buildCarrierInvoiceAudit({csvText, shipments = [], carrierHint = '', businessName = 'ShipSimple Counter', now = Date.now()} = {}) {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    throw new CarrierAuditError('EMPTY_INVOICE_CSV', 'Upload or paste a carrier billing CSV with a header row and at least one charge line.');
  }

  const headers = rows[0];
  const trackingCol = findColumn(headers, [
    /^tracking\s*(?:number|id|#)?$/,
    /express or ground tracking/,
    /shipment tracking/,
    /tracking/,
  ]);
  const amountCol = findColumn(headers, [
    /^net\s*(?:charge|amount)/,
    /billed\s*(?:charge|amount)/,
    /total\s*charge/,
    /invoice\s*amount/,
    /charge\s*amount/,
    /^amount$/,
  ]);
  const descCol = findColumn(headers, [
    /charge\s*desc/,
    /adjustment\s*reason/,
    /service\s*desc/,
    /description/,
    /category/,
  ]);
  const origWtCol = findColumn(headers, [/original\s*weight/, /entered\s*weight/, /customer\s*weight/]);
  const billedWtCol = findColumn(headers, [/billed\s*weight/, /rated\s*weight/, /audited\s*weight/]);

  if (trackingCol < 0 || amountCol < 0) {
    throw new CarrierAuditError('MISSING_INVOICE_COLUMNS', 'Could not find Tracking Number and Net/Billed Charge columns in this CSV.');
  }

  // Index saved ShipSimple shipments by normalized tracking number
  const byTracking = new Map();
  for (const s of shipments) {
    const candidates = [
      s?.trackingNumber,
      ...(Array.isArray(s?.trackingNumbers) ? s.trackingNumbers : []),
      ...(Array.isArray(s?.boxes) ? s.boxes.map(b => b?.trackingNumber) : []),
    ].map(normalizeTracking).filter(Boolean);
    for (const trk of candidates) {
      if (!byTracking.has(trk)) byTracking.set(trk, s);
    }
  }

  // Group invoice rows by tracking number
  const grouped = new Map();
  let parsedLines = 0;
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const tracking = normalizeTracking(r[trackingCol]);
    if (!tracking || tracking.length < 8) continue;
    parsedLines++;
    const cents = parseMoneyToCents(r[amountCol]);
    const desc = descCol >= 0 ? String(r[descCol] || '') : '';
    const origWt = origWtCol >= 0 ? parseNum(r[origWtCol]) : null;
    const billedWt = billedWtCol >= 0 ? parseNum(r[billedWtCol]) : null;

    let entry = grouped.get(tracking);
    if (!entry) {
      entry = {
        tracking,
        carrier: detectCarrierFromTracking(tracking, carrierHint || 'carrier'),
        actualBilledCents: 0,
        descriptions: [],
        flags: new Set(),
        origWeight: origWt,
        billedWeight: billedWt,
        lineCount: 0,
      };
      grouped.set(tracking, entry);
    }
    entry.actualBilledCents += cents;
    entry.lineCount++;
    if (desc) entry.descriptions.push(desc);
    if (origWt !== null && entry.origWeight === null) entry.origWeight = origWt;
    if (billedWt !== null && (entry.billedWeight === null || billedWt > entry.billedWeight)) entry.billedWeight = billedWt;
    for (const f of classifyLeakFlags({description: desc, origWeight: origWt, billedWeight: billedWt})) {
      entry.flags.add(f);
    }
  }

  if (!grouped.size) {
    throw new CarrierAuditError('NO_TRACKING_ROWS', 'No valid tracking numbers were found in the uploaded CSV.');
  }

  const items = [];
  let totalQuotedCents = 0;
  let totalActualBilledCents = 0;
  let totalCustomerChargedCents = 0;
  let totalOverbillCents = 0;
  let matchedCount = 0;
  let unmatchedCount = 0;
  let lossCount = 0;
  const flagCounts = {DIM_REBILL: 0, RESIDENTIAL: 0, ADDITIONAL_HANDLING: 0, ADDRESS_CORRECTION: 0, DELIVERY_AREA: 0};

  for (const entry of grouped.values()) {
    const saved = byTracking.get(entry.tracking) || null;
    const quotedCostCents = saved
      ? (Number.isSafeInteger(saved.carrierCostCents) ? saved.carrierCostCents : (Number.isSafeInteger(saved.quote?.baseCents) ? saved.quote.baseCents : 0))
      : 0;
    const customerChargedCents = saved
      ? (Number.isSafeInteger(saved.customerTotalCents) ? saved.customerTotalCents : (Number.isSafeInteger(saved.quote?.totalCents) ? saved.quote.totalCents : 0))
      : 0;

    const varianceCents = saved ? (entry.actualBilledCents - quotedCostCents) : entry.actualBilledCents;
    const realizedProfitCents = saved ? (customerChargedCents - entry.actualBilledCents) : -entry.actualBilledCents;
    const flags = [...entry.flags];
    if (!saved) flags.push('UNMATCHED_SHIPMENT');
    if (saved && realizedProfitCents < 0) {
      flags.push('MARGIN_LOSS');
      lossCount++;
    }
    for (const f of entry.flags) {
      if (Object.hasOwn(flagCounts, f)) flagCounts[f]++;
    }

    if (saved) matchedCount++;
    else unmatchedCount++;

    totalQuotedCents += quotedCostCents;
    totalActualBilledCents += entry.actualBilledCents;
    totalCustomerChargedCents += customerChargedCents;
    if (saved && varianceCents > 0) totalOverbillCents += varianceCents;

    items.push({
      tracking: entry.tracking,
      carrier: saved?.carrier || entry.carrier,
      matched: !!saved,
      shipmentId: saved?.id || null,
      recipient: saved?.recipient?.name || saved?.destination?.name || '',
      quotedCostCents,
      actualBilledCents: entry.actualBilledCents,
      customerChargedCents,
      varianceCents,
      realizedProfitCents,
      origWeight: entry.origWeight,
      billedWeight: entry.billedWeight,
      flags,
      notes: [...new Set(entry.descriptions)].slice(0, 3).join('; '),
    });
  }

  // Sort biggest variance / margin leaks to the top
  items.sort((a, b) => b.varianceCents - a.varianceCents || a.realizedProfitCents - b.realizedProfitCents);

  return {
    generatedAt: now,
    businessName,
    summary: {
      parsedLines,
      uniqueShipments: items.length,
      matchedCount,
      unmatchedCount,
      lossCount,
      totalQuotedCents,
      totalActualBilledCents,
      totalCustomerChargedCents,
      totalVarianceCents: totalActualBilledCents - totalQuotedCents,
      totalOverbillCents,
      realizedProfitCents: totalCustomerChargedCents - totalActualBilledCents,
      flagCounts,
    },
    items,
  };
}

function csvCell(val) {
  let s = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export function carrierAuditToCsv(report) {
  const header = [
    'Tracking Number',
    'Carrier',
    'Matched',
    'Recipient',
    'Quoted Carrier Cost',
    'Actual Billed',
    'Carrier Variance',
    'Customer Charged',
    'Realized Margin',
    'Leak Flags',
    'Invoice Notes',
  ];
  const money = c => ((Number(c) || 0) / 100).toFixed(2);
  const lines = [header.map(csvCell).join(',')];
  for (const item of report?.items || []) {
    lines.push([
      item.tracking,
      String(item.carrier || '').toUpperCase(),
      item.matched ? 'Yes' : 'Unmatched',
      item.recipient,
      money(item.quotedCostCents),
      money(item.actualBilledCents),
      money(item.varianceCents),
      money(item.customerChargedCents),
      money(item.realizedProfitCents),
      (item.flags || []).join(' | '),
      item.notes,
    ].map(csvCell).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}
