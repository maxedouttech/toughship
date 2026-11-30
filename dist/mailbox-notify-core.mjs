/**
 * Customer Package Arrival & Aged Hold Notification Templates.
 * Pure formatting helpers for SMS, email drafts, and daily batch pickup digests.
 */

const CARRIER_NAMES = { ups: 'UPS', fedex: 'FedEx', usps: 'USPS', dhl: 'DHL Express' };

export function resolveAlertTier(ageDays = 0, explicit = 'auto') {
  if (['arrival', 'reminder_7d', 'final_14d'].includes(explicit)) return explicit;
  const age = Number(ageDays) || 0;
  if (age >= 14) return 'final_14d';
  if (age >= 7) return 'reminder_7d';
  return 'arrival';
}

export function buildPickupAlertMessage({
  customerName = 'Customer',
  packageCount = 1,
  carrier = '',
  shelf = '',
  ageDays = 0,
  storeName = 'our store',
  storePhone = '',
  template = 'auto'
} = {}) {
  const name = String(customerName || 'Customer').trim() || 'Customer';
  const count = Math.max(1, Number(packageCount) || 1);
  const pkgPhrase = count === 1 ? '1 package' : `${count} packages`;
  const carrierLabel = CARRIER_NAMES[String(carrier || '').toLowerCase()] || (carrier ? String(carrier).toUpperCase() : '');
  const via = carrierLabel ? ` via ${carrierLabel}` : '';
  const loc = shelf ? ` (Shelf/Box ${shelf})` : '';
  const phoneNote = storePhone ? ` Call us at ${storePhone} with any questions.` : '';
  const tier = resolveAlertTier(ageDays, template);

  if (tier === 'final_14d') {
    const subject = `Final Pickup Reminder: ${pkgPhrase} waiting at ${storeName}`;
    const smsText = `Hi ${name}, final reminder: you have ${pkgPhrase}${via}${loc} waiting at ${storeName} for ${Math.max(14, Number(ageDays) || 14)}+ days. Please pick up soon with photo ID so we don't have to return to sender.${phoneNote}`;
    const emailBody = `Hi ${name},\n\nThis is a final reminder that ${pkgPhrase}${via}${loc} has been held for pickup at ${storeName} for ${Math.max(14, Number(ageDays) || 14)} days.\n\nPlease stop by with a valid photo ID at your earliest convenience, or call us to arrange forwarding or an extension.${phoneNote}\n\nThank you,\n${storeName}`;
    return { tier, subject, smsText, emailBody };
  }

  if (tier === 'reminder_7d') {
    const subject = `Friendly Reminder: ${pkgPhrase} waiting at ${storeName}`;
    const smsText = `Hi ${name}, friendly reminder that ${pkgPhrase}${via}${loc} is still waiting for pickup at ${storeName} (${Math.max(7, Number(ageDays) || 7)} days). Please bring photo ID when you stop by.${phoneNote}`;
    const emailBody = `Hi ${name},\n\nJust a quick reminder that ${pkgPhrase}${via}${loc} is ready and waiting for pickup at ${storeName}.\n\nPlease bring a valid photo ID when you visit.${phoneNote}\n\nBest regards,\n${storeName}`;
    return { tier, subject, smsText, emailBody };
  }

  const subject = `Package Ready for Pickup at ${storeName}`;
  const smsText = `Hi ${name}, good news! ${pkgPhrase}${via} has arrived and is ready for pickup at ${storeName}${loc}. Please bring a valid photo ID.${phoneNote}`;
  const emailBody = `Hi ${name},\n\nGood news — ${pkgPhrase}${via} has arrived and is ready for pickup at ${storeName}${loc}.\n\nPlease bring a valid photo ID when you stop by.${phoneNote}\n\nThank you,\n${storeName}`;
  return { tier, subject, smsText, emailBody };
}

export function buildBatchHoldDigest({
  records = [],
  storeName = 'ShipSimple Counter',
  storePhone = '',
  generatedAt = Date.now()
} = {}) {
  const list = Array.isArray(records) ? records : [];
  const aged = list.filter(r => (Number(r?.ageDays) || 0) >= 7);
  const recent = list.filter(r => (Number(r?.ageDays) || 0) < 7);
  const dateStr = new Date(generatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

  const lines = [
    `${storeName} — Customer Pickup & Hold Digest (${dateStr})`,
    `Total waiting: ${list.length} customer hold(s) · ${aged.length} waiting 7+ days`,
    ''
  ];

  const formatRow = r => {
    const pkg = `${Math.max(1, Number(r.packageCount) || 1)} pkg`;
    const shelf = r.shelf ? ` · Shelf ${r.shelf}` : '';
    const age = Number.isFinite(Number(r.ageDays)) ? (Number(r.ageDays) === 0 ? ' · Today' : ` · ${r.ageDays}d`) : '';
    const car = r.carrier ? ` · ${String(r.carrier).toUpperCase()}` : '';
    return `• ${r.customerName || 'Customer'} — ${pkg}${car}${shelf}${age}`;
  };

  if (aged.length) {
    lines.push('PRIORITY FOLLOW-UP (7+ DAYS ON SHELF):');
    for (const r of aged) lines.push(formatRow(r));
    lines.push('');
  }
  if (recent.length) {
    lines.push('RECENT ARRIVALS (<7 DAYS):');
    for (const r of recent) lines.push(formatRow(r));
    lines.push('');
  }
  if (!list.length) lines.push('No customer packages are currently waiting on the shelf.');
  if (storePhone) lines.push(`Store phone: ${storePhone}`);
  return lines.join('\n');
}
