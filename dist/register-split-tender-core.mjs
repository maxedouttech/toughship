// ToughShip 3.1 Pure Integer-Cent Split-Tender (Cash + Card / Check) Calculator

export function calculateSplitTender({totalCents, cashCents, secondMethod = 'card'} = {}) {
  const total = Number.isSafeInteger(totalCents) && totalCents > 0 ? totalCents : 0;
  const cash = Number.isSafeInteger(cashCents) && cashCents >= 0 ? cashCents : 0;
  if (!total) {
    return {valid: false, reason: 'Add items to the sale first.', totalCents: 0, cashCents: 0, remainingCents: 0, changeCents: 0, secondMethod};
  }
  if (cash <= 0) {
    return {valid: false, reason: 'Enter a cash amount greater than $0.00.', totalCents: total, cashCents: 0, remainingCents: total, changeCents: 0, secondMethod};
  }
  if (cash >= total) {
    return {
      valid: false,
      reason: 'Cash covers the full total — finish as a standard Cash sale.',
      totalCents: total,
      cashCents: cash,
      remainingCents: 0,
      changeCents: cash - total,
      secondMethod,
    };
  }
  const remainingCents = total - cash;
  return {
    valid: true,
    reason: '',
    totalCents: total,
    cashCents: cash,
    remainingCents,
    changeCents: 0,
    secondMethod,
    summary: `Estimate only. With $${(cash / 100).toFixed(2)} in cash, $${(remainingCents / 100).toFixed(2)} would remain. No cash has been recorded.` +
      (secondMethod === 'check' ? '' : ` Pay by card uses the full $${(total / 100).toFixed(2)}.`),
  };
}
