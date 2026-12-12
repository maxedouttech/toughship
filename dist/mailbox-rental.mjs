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

// Use the same calendar arithmetic at the counter and inside the store write.
// The end date starts the next rental period. All prices are in integer cents.
export function rentalPeriod(plan, startDate, prorateUntilDate = '') {
  const day = 86400000;
  const start = new Date(startDate + 'T00:00:00Z');
  if (!Number.isFinite(start.getTime()) || start.toISOString().slice(0, 10) !== startDate)
    throw new RangeError('Choose a valid rental start date.');
  const fullEnd = new Date(start);
  if (plan.periodUnit === 'days') fullEnd.setUTCDate(start.getUTCDate() + plan.periodCount);
  else {
    fullEnd.setUTCMonth(start.getUTCMonth() + plan.periodCount + 1, 0);
    fullEnd.setUTCDate(Math.min(start.getUTCDate(), fullEnd.getUTCDate()));
  }
  const fullEndDate = fullEnd.toISOString().slice(0, 10);
  const endDate = prorateUntilDate || fullEndDate;
  const end = new Date(endDate + 'T00:00:00Z');
  if (
    !Number.isFinite(end.getTime()) || end.toISOString().slice(0, 10) !== endDate ||
    end <= start || end > fullEnd || fullEnd.getUTCFullYear() > 9999
  )
    throw new RangeError('The rental end date must be after the start and within one full rate period.');
  const fullDays = (fullEnd - start) / day, billedDays = (end - start) / day;
  const amountCents = Number(
    (BigInt(plan.amountCents) * BigInt(billedDays) * 2n + BigInt(fullDays)) / (2n * BigInt(fullDays))
  );
  return {
    startDate, endDate, fullEndDate, fullDays, billedDays, fullPriceCents: plan.amountCents,
    amountCents, prorated: endDate !== fullEndDate, rounding: 'Nearest cent, half up', endDateExclusive: true,
  };
}

export function rentalReview(plan, period) {
  return {
    ratePlanId: plan.id, periodUnit: plan.periodUnit, periodCount: plan.periodCount,
    fullPriceCents: period.fullPriceCents, startDate: period.startDate, endDate: period.endDate,
    amountCents: period.amountCents,
  };
}

export function rentalStatus(lease, today) {
  const closed = lease.status === 'closed';
  const review = !closed && !!lease.paymentReviewRequired;
  const pending = lease.status === 'pending_payment';
  const linked = !!lease.squareBillingLinked;
  const localRenewal = lease.status === 'active' && !linked && !review;
  const due = localRenewal && (lease.due ?? (!!lease.endDate && lease.endDate <= today));
  const label = closed ? 'Closed'
    : review ? 'Payment needs review'
    : pending ? 'Payment needed'
    : linked ? 'Square billing linked'
    : due ? (lease.endDate < today ? 'Renewal overdue' : 'Renewal due today')
    : 'Active';
  return {
    label, due, localRenewal, attention: pending || review || due,
    dateLabel: localRenewal ? 'Renewal due' : 'Recorded end date',
  };
}

export function leaseStatus(lease, today) {
  return rentalStatus(lease, today).label;
}
