import { add, fail, mul, quantity, uuid } from './register-values.mjs';

function remainingLines(state, sale) {
  const refunded = new Map();
  for (const refund of Object.values(state.refunds)) {
    if (refund.saleId !== sale.id) continue;
    for (const { lineId, quantity } of refund.lines) {
      refunded.set(lineId, (refunded.get(lineId) || 0) + quantity);
    }
  }
  return sale.lines.map(line => ({ ...line, refundedQuantity: refunded.get(line.id) || 0 }));
}

const wholeShare = (cents, part, total) =>
  Number((BigInt(cents) * BigInt(part) + BigInt(Math.floor(total / 2))) / BigInt(total));

// The difference between cumulative shares makes partial refunds add up to
// the original tax, regardless of how the customer splits the return.
function refundLineAmount(line, units) {
  const subtotal = mul(line.unitPriceCents, units);
  const lineTax =
    wholeShare(line.taxCents, line.refundedQuantity + units, line.quantity) -
    wholeShare(line.taxCents, line.refundedQuantity, line.quantity);
  return { subtotal, lineTax };
}

export function refundApprovalAmount(state, sale, payload) {
  const lines = remainingLines(state, sale);
  const seen = new Set();
  let amountCents = 0;
  if (!Array.isArray(payload.lines) || !payload.lines.length || payload.lines.length > 100)
    fail('REGISTER_INVALID_REFUND', 'Choose the exact items to refund.');
  for (const value of payload.lines) {
    const line = lines.find(row => row.id === uuid(value.lineId)),
      q = quantity(value.quantity);
    if (!line || seen.has(line.id) || q > line.quantity - line.refundedQuantity)
      fail('REGISTER_REFUND_EXCEEDS_SALE', 'Review the original remaining item quantities.');
    seen.add(line.id);
    const { subtotal, lineTax } = refundLineAmount(line, q);
    amountCents = add(amountCents, add(subtotal, lineTax));
  }
  return amountCents;
}

export function planRefund(state, sale, payload) {
  if (!Array.isArray(payload.lines) || !payload.lines.length || payload.lines.length > 100)
    fail('REGISTER_INVALID_REFUND', 'Choose the items and quantities to refund.');
  const original = remainingLines(state, sale),
    seen = new Set(),
    lines = [];
  let subtotalCents = 0,
    taxCents = 0;
  for (const item of payload.lines) {
    const line = original.find(l => l.id === uuid(item.lineId, 'sale line ID'));
    if (!line || seen.has(line.id)) fail('REGISTER_INVALID_REFUND', 'Choose each original sale line once.');
    seen.add(line.id);
    const q = quantity(item.quantity);
    if (q > line.quantity - line.refundedQuantity)
      fail('REGISTER_REFUND_EXCEEDS_SALE', 'The refund exceeds the original item quantity.');
    const fulfillment = line.shipping ? state.fulfillments[line.shipping.shipmentId] : null;
    if (fulfillment && ['reserved', 'unknown'].includes(fulfillment.status))
      fail(
        'REGISTER_SHIPPING_CHECK_REQUIRED',
        'A shipping purchase is running or uncertain. Reconcile its carrier status before refunding this payment.',
        409
      );
    const { subtotal, lineTax } = refundLineAmount(line, q);
    subtotalCents = add(subtotalCents, subtotal);
    taxCents = add(taxCents, lineTax);
    lines.push({
      lineId: line.id,
      name: line.name,
      quantity: q,
      subtotalCents: subtotal,
      taxCents: lineTax,
      totalCents: add(subtotal, lineTax),
      restocked:
        payload.restock === true &&
        !!(line.itemId || line.packingStockItemId) &&
        line.inventoryTracked === true,
    });
  }
  return { original, lines, subtotalCents, taxCents, totalCents: add(subtotalCents, taxCents) };
}

export function cardRefundResult(state, sale, cart, fields) {
  const records = Object.values(state.refunds).filter(row => row.saleId === sale.id);
  return {
    sale: structuredClone(sale),
    row: cart[fields.current] ? structuredClone(cart[fields.current]) : null,
    refundedCents: records.reduce((total, row) => add(total, row.totalCents), 0),
    knownRefundIds: [
      ...records.map(row => row[fields.saved]),
      ...(cart[fields.failed] || []).map(row => row.refundId),
    ].filter(Boolean),
  };
}
