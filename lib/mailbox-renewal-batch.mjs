// ShipSimple 3.2 USPS CMRA Form 1583 Radar & Monthly Mailbox Renewal / Late-Fee Batch Engine
import {
  buildMailboxIdReport,
  summarizeCmraReadiness,
  cmraQuarterlyRosterCsv,
  mailboxIdToday,
} from './mailbox-id-report.mjs';

const DAY_MS = 86400000;

function csvCell(val) {
  let s = String(val ?? '');
  if (/^[\s]*[=+\-@\t\r]/.test(s)) s = "'" + s;
  if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

function money(cents) {
  const n = Number.isSafeInteger(cents) ? cents : 0;
  return (n < 0 ? '-$' : '$') + (Math.abs(n) / 100).toFixed(2);
}

/**
 * Computes monthly/period mailbox renewals and grace-period late fees across all non-closed leases.
 */
export function buildMailboxRenewalBatch({
  mailServices,
  business = {},
  daysAhead = 30,
  graceDays = 5,
  lateFeeCents = 1500,
  now = Date.now(),
} = {}) {
  const safeDaysAhead = Math.max(1, Math.min(180, Number.isFinite(Number(daysAhead)) ? Math.trunc(Number(daysAhead)) : 30));
  const safeGraceDays = Math.max(0, Math.min(60, Number.isFinite(Number(graceDays)) ? Math.trunc(Number(graceDays)) : 5));
  const safeLateFee = Math.max(0, Math.min(50000, Number.isFinite(Number(lateFeeCents)) ? Math.trunc(Number(lateFeeCents)) : 1500));

  const timeZone = business.origin?.timeZone || 'America/Los_Angeles';
  const today = mailboxIdToday(now, timeZone);
  const todayMs = Date.parse(today + 'T00:00:00Z');
  const storeName = business.businessName || 'our store';

  const boxes = new Map((mailServices?.mailboxes || []).map(b => [b.id, b]));
  const plans = new Map((mailServices?.plans || []).map(p => [p.id, p]));

  const rows = [];
  let overdueCount = 0;
  let dueSoonCount = 0;
  let pendingPaymentCount = 0;
  let totalBaseCents = 0;
  let totalLateFeesCents = 0;
  let totalDueCents = 0;

  for (const lease of mailServices?.leases || []) {
    if (!lease || lease.status === 'closed') continue;
    const box = boxes.get(lease.mailboxId);
    const plan = plans.get(lease.planId);
    const boxNumber = String(box?.number || lease.mailboxNumber || 'PMB');
    const customerName = String(lease.customer?.name || 'Mailbox Customer');
    const email = String(lease.customer?.email || '');
    const phone = String(lease.customer?.phone || '');
    const endDate = typeof lease.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(lease.endDate) ? lease.endDate : '';

    const daysUntilDue = endDate ? Math.round((Date.parse(endDate + 'T00:00:00Z') - todayMs) / DAY_MS) : null;
    const overdueDays = daysUntilDue !== null && daysUntilDue < 0 ? Math.abs(daysUntilDue) : 0;

    let bucket = 'current';
    if (lease.status === 'pending_payment') {
      bucket = 'pending_payment';
      pendingPaymentCount++;
    } else if (daysUntilDue !== null && daysUntilDue < 0) {
      bucket = 'overdue';
      overdueCount++;
    } else if (daysUntilDue !== null && daysUntilDue <= safeDaysAhead) {
      bucket = 'due_soon';
      dueSoonCount++;
    }

    const baseRenewalCents = Number.isSafeInteger(lease.renewalPriceCents)
      ? lease.renewalPriceCents
      : Number.isSafeInteger(lease.priceCents)
        ? lease.priceCents
        : Number.isSafeInteger(plan?.priceCents)
          ? plan.priceCents
          : Number.isSafeInteger(box?.monthlyRateCents)
            ? box.monthlyRateCents
            : 2500;

    const lateFeeAppliedCents = (bucket === 'overdue' && overdueDays > safeGraceDays) ? safeLateFee : 0;
    const rowTotalDueCents = bucket === 'current' ? 0 : (baseRenewalCents + lateFeeAppliedCents);

    if (bucket !== 'current') {
      totalBaseCents += baseRenewalCents;
      totalLateFeesCents += lateFeeAppliedCents;
      totalDueCents += rowTotalDueCents;
    }

    const noticeText = bucket === 'overdue'
      ? `Hi ${customerName}, your Mailbox #${boxNumber} renewal at ${storeName} was due on ${endDate} (${overdueDays} day${overdueDays === 1 ? '' : 's'} past due). Renewal amount: ${money(baseRenewalCents)}${lateFeeAppliedCents ? ` + ${money(lateFeeAppliedCents)} late fee` : ''} = ${money(rowTotalDueCents)}. Please stop by or call us to renew and keep your mail service active.`
      : bucket === 'pending_payment'
        ? `Hi ${customerName}, your Mailbox #${boxNumber} rental at ${storeName} is awaiting payment of ${money(rowTotalDueCents)}. Please stop by the counter to complete payment.`
        : `Hi ${customerName}, friendly reminder that your Mailbox #${boxNumber} at ${storeName} renews on ${endDate} (${daysUntilDue} day${daysUntilDue === 1 ? '' : 's'} remaining). Renewal rate: ${money(baseRenewalCents)}. Stop by anytime to renew early!`;

    rows.push({
      leaseId: lease.id,
      mailboxNumber: boxNumber,
      leaseStatus: lease.status,
      customerName,
      email,
      phone,
      endDate,
      daysUntilDue,
      overdueDays,
      bucket,
      baseRenewalCents,
      lateFeeCents: lateFeeAppliedCents,
      totalDueCents: rowTotalDueCents,
      noticeText,
    });
  }

  // Sort: overdue first (most overdue at top), then pending_payment, then due_soon, then current
  const order = {overdue: 0, pending_payment: 1, due_soon: 2, current: 3};
  rows.sort((a, b) =>
    order[a.bucket] - order[b.bucket]
    || (a.daysUntilDue ?? 9999) - (b.daysUntilDue ?? 9999)
    || a.mailboxNumber.localeCompare(b.mailboxNumber, undefined, {numeric: true}),
  );

  return {
    today,
    businessName: storeName,
    options: {daysAhead: safeDaysAhead, graceDays: safeGraceDays, lateFeeCents: safeLateFee},
    summary: {
      totalLeases: rows.length,
      actionableCount: overdueCount + dueSoonCount + pendingPaymentCount,
      overdueCount,
      pendingPaymentCount,
      dueSoonCount,
      totalBaseCents,
      totalLateFeesCents,
      totalDueCents,
    },
    rows,
  };
}

export function mailboxRenewalBatchCsv(batch) {
  const header = [
    'Batch Date',
    'Mailbox',
    'Customer Name',
    'Email',
    'Phone',
    'Status',
    'Renewal End Date',
    'Days Until Due',
    'Renewal Amount',
    'Late Fee',
    'Total Due',
  ];
  const fmt = c => ((Number(c) || 0) / 100).toFixed(2);
  const lines = [header.map(csvCell).join(',')];
  for (const r of batch?.rows || []) {
    if (r.bucket === 'current') continue;
    lines.push([
      batch.today,
      r.mailboxNumber,
      r.customerName,
      r.email,
      r.phone,
      r.bucket,
      r.endDate,
      r.daysUntilDue === null ? '' : String(r.daysUntilDue),
      fmt(r.baseRenewalCents),
      fmt(r.lateFeeCents),
      fmt(r.totalDueCents),
    ].map(csvCell).join(','));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

export function buildCmraRenewalHubReport({mailServices, business = {}, daysAhead = 60, graceDays = 5, lateFeeCents = 1500, now = Date.now()} = {}) {
  const idReport = buildMailboxIdReport({
    mailServices,
    business,
    filters: {daysAhead: Math.min(365, Math.max(30, Number(daysAhead) || 60)), filter: 'all'},
    now,
  });
  const cmraSummary = summarizeCmraReadiness(idReport);
  const bcgCsv = cmraQuarterlyRosterCsv({mailServices, business, daysAhead: Math.min(365, Math.max(30, Number(daysAhead) || 60)), now});
  const renewalBatch = buildMailboxRenewalBatch({mailServices, business, daysAhead, graceDays, lateFeeCents, now});
  const renewalCsv = mailboxRenewalBatchCsv(renewalBatch);
  return {
    generatedAt: now,
    businessName: business.businessName || 'ShipSimple Counter',
    cmra: {summary: cmraSummary, report: idReport, bcgCsv},
    renewals: {batch: renewalBatch, csv: renewalCsv},
  };
}
