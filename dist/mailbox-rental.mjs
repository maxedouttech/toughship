export async function linkCurrentRentalPayments(api, detail, staff) {
  let linked = false;
  if (detail?.lease?.status === 'closed' || detail?.lease?.paymentReviewRequired) return false;
  for (const charge of detail?.charges || []) {
    if (
      charge.status !== 'pending' ||
      !['rental', 'renewal'].includes(charge.kind) ||
      !Number.isSafeInteger(charge.amountCents) ||
      charge.amountCents <= 0
    )
      continue;
    const proof = await api(
      '/api/register/source/mail-services/' + encodeURIComponent(charge.id) + '/payment',
      undefined,
      'GET'
    );
    if (proof?.paid !== true || proof.requiresReview === true || !/^[a-f0-9-]{36}$/i.test(proof.saleId || ''))
      continue;
    // This only links an existing receipt. The service rechecks the exact current
    // source, amount and unrefunded paid proof before applying a rental period.
    await api('/api/mail-services/charges/' + encodeURIComponent(charge.id) + '/confirm-payment', {
      saleId: proof.saleId,
      staff: typeof staff === 'function' ? staff() : staff,
    });
    linked = true;
  }
  return linked;
}

export function paperworkComplete(lease, today) {
  return !!(
    lease?.agreement?.acknowledged &&
    lease.agreement.reference &&
    lease.agreement.date &&
    lease.identity?.reviewConfirmed &&
    lease.identity.form1583Reference &&
    lease.identity.form1583Date &&
    (lease.identity.primaryNoExpiry || lease.identity.primaryExpiry >= today) &&
    (lease.identity.secondaryNoExpiry || lease.identity.secondaryExpiry >= today)
  );
}

export function leaseStatus(lease, today) {
  if (lease.status === 'pending_payment') return 'Payment needed';
  if (lease.status === 'closed') return 'Closed';
  if (lease.paymentReviewRequired) return 'Payment needs review';
  return lease.endDate && lease.endDate < today
    ? 'Renewal overdue'
    : lease.endDate === today
      ? 'Renewal due today'
      : 'Active';
}
