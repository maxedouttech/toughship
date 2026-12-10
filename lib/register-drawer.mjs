// Drawer arithmetic is per shift. Station selection stays with the authorized caller.
export function tillTotals(state) {
  const totals = new Map(
    Object.keys(state.tillShifts || {}).map(id => [
      id,
      {
        saleCount: 0,
        refundCount: 0,
        cashSalesCents: 0,
        checkSalesCents: 0,
        cashRefundedCents: 0,
        checkRefundedCents: 0,
        cashInCents: 0,
        cashOutCents: 0,
      },
    ])
  );
  for (const sale of Object.values(state.sales)) {
    const record = totals.get(sale.shiftId);
    if (record) {
      record.saleCount++;
      record.cashSalesCents += sale.payment.cashAppliedCents;
      record.checkSalesCents += sale.payment.checkAppliedCents;
    }
  }
  for (const refund of Object.values(state.refunds)) {
    const record = totals.get(refund.shiftId);
    if (record) {
      record.refundCount++;
      record[refund.method === 'cash' ? 'cashRefundedCents' : 'checkRefundedCents'] += refund.totalCents;
    }
  }
  for (const movement of Object.values(state.cashMovements)) {
    const record = totals.get(movement.shiftId);
    if (record) record[movement.direction === 'in' ? 'cashInCents' : 'cashOutCents'] += movement.amountCents;
  }
  return totals;
}

export function expectedDrawerCash(shift, totals) {
  return (
    shift.openingCashCents +
    totals.cashSalesCents -
    totals.cashRefundedCents +
    totals.cashInCents -
    totals.cashOutCents
  );
}

export function drawerView(state, shift, allTotals) {
  if (!shift) return null;
  const totals = (allTotals || tillTotals(state)).get(shift.id),
    movements = Object.values(state.cashMovements)
      .filter(record => record.shiftId === shift.id)
      .sort((a, b) => a.createdAt - b.createdAt),
    closure = Object.values(state.tillClosures).find(record => record.shiftId === shift.id) || null;
  const expectedCashCents = expectedDrawerCash(shift, totals);
  return {
    ...structuredClone(shift),
    status: closure ? 'closed' : 'open',
    expectedCashCents,
    totals,
    movements: structuredClone(movements),
    closure: closure ? structuredClone(closure) : null,
  };
}
