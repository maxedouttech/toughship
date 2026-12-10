import { normalizeCardPresentReceipt } from '../dist/card-receipt.mjs';
import { catalogItemById, catalogStockTarget } from './catalog-lifecycle.mjs';
import { activeCardAttempt, activeStripeAttempt, cardStockReservations } from './register-card-state.mjs';
import { add, fail, money, object, text } from './register-values.mjs';

// The cash register can return change only from the cash portion of a payment.
export function planCounterPayment(payload, totalCents, acceptChecks) {
  const raw = payload.tenders ?? [
    { method: payload.tenderType || 'cash', amountCents: payload.tenderedCents },
  ];
  const tenders = [];
  if (!Array.isArray(raw) || !raw.length || raw.length > 10)
    fail('REGISTER_INVALID_TENDER', 'Choose cash or an enabled check payment.');
  let tenderedCents = 0,
    cashTender = 0,
    checkTender = 0;
  for (const entry of raw) {
    if (!object(entry) || !['cash', 'check'].includes(entry.method))
      fail(
        'REGISTER_CARD_NOT_CONNECTED',
        'Card payments are not connected. Use cash, or an enabled check payment.'
      );
    if (entry.method === 'check' && !acceptChecks)
      fail('REGISTER_CHECKS_DISABLED', 'Check payments need manager setup first.');
    const amountCents = money(entry.amountCents, 'payment amount'),
      reference = text(entry.reference, 'check number', 80, entry.method === 'check');
    if (!amountCents) fail('REGISTER_INVALID_TENDER', 'Each payment amount must be more than zero.');
    tenders.push({ method: entry.method, amountCents, ...(reference ? { reference } : {}) });
    tenderedCents = add(tenderedCents, amountCents);
    if (entry.method === 'cash') cashTender = add(cashTender, amountCents);
    else checkTender = add(checkTender, amountCents);
  }
  if (tenderedCents < totalCents)
    fail('REGISTER_PAYMENT_SHORT', 'The payment is less than the sale total.');
  const changeCents = tenderedCents - totalCents;
  if (changeCents > cashTender || checkTender > totalCents)
    fail(
      'REGISTER_CHECK_OVERPAYMENT',
      'Checks cannot be exchanged for cash change. Reduce the check amount.'
    );
  return { tenders, tenderedCents, changeCents, cashTender, checkTender };
}

export function paymentSummary({ cashTender, checkTender, changeCents, tenderedCents, card }) {
  const provider = card?.provider || 'square';
  const cardPresentReceipt = normalizeCardPresentReceipt(card?.cardPresentReceipt, provider);
  return {
    status: 'paid',
    cashAppliedCents: cashTender - changeCents,
    checkAppliedCents: checkTender,
    ...(card
      ? {
          provider,
          cardAppliedCents: tenderedCents,
          paymentId: card.id,
          locationId: card.locationId,
          deviceId: card.deviceId,
          ...(provider === 'stripe'
            ? { connectionId: card.connectionId }
            : { checkoutId: card.checkoutId }),
          ...(cardPresentReceipt ? { cardPresentReceipt } : {}),
        }
      : {}),
  };
}

// Startup validation and the final pre-commit guard must use the same stock test.
function unavailableReservation(state) {
  for (const [itemId, units] of cardStockReservations(state)) {
    const item = catalogItemById(state, itemId);
    if (!item?.active || !item.trackStock || !(catalogStockTarget(state, itemId)?.stockQuantity >= units))
      return { itemId };
  }
  return null;
}

export function assertReservedStock(state) {
  const unavailable = unavailableReservation(state);
  if (!unavailable) return;
  const { itemId } = unavailable;
  if (
    Object.values(state.carts).some(cart =>
      activeStripeAttempt(cart)?.frozen.lines.some(
        line => line.inventoryTracked && (line.itemId || line.packingStockItemId) === itemId
      )
    )
  )
    fail(
      'REGISTER_STRIPE_STOCK_RESERVED',
      'Some of this stock is held for a Stripe payment. Check the payment before changing the count or selling those units.',
      409
    );
  fail(
    'REGISTER_SQUARE_STOCK_RESERVED',
    'Some of this stock is held for a Square payment. Check the payment before changing the count or selling those units.',
    409
  );
}

function shipmentKeys(group) {
  return [group.shipmentId, group.quoteId, group.canonicalFingerprint, group.shipmentFingerprint].filter(Boolean);
}

export function assertNoCardShippingConflict(state, cart) {
  const groups = cart.lines.map(line => line.shipping).filter(Boolean);
  if (!groups.length) return;
  const keys = new Set(groups.flatMap(shipmentKeys));
  for (const other of Object.values(state.carts)) {
    if (other.id === cart.id) continue;
    const pending = activeCardAttempt(other);
    if (!pending?.frozen.groups.some(group => shipmentKeys(group).some(key => keys.has(key)))) continue;
    if (activeStripeAttempt(other))
      fail(
        'REGISTER_STRIPE_PAYMENT_ACTIVE',
        'A Stripe payment already holds this shipment. Check that payment on its original register.',
        409
      );
    fail(
      'REGISTER_SQUARE_PAYMENT_ACTIVE',
      'A Square payment already holds this shipment. Check that payment on its original register.',
      409
    );
  }
}

export function assertNoCardSourceConflict(state, cart) {
  const lines = cart.lines.filter(line => line.sourceType);
  if (!lines.length) return;
  for (const other of Object.values(state.carts)) {
    if (other.id === cart.id) continue;
    const pending = activeCardAttempt(other);
    if (
      pending?.frozen.lines.some(
        line =>
          line.sourceType &&
          lines.some(
            source =>
              source.sourceType === line.sourceType &&
              (source.sourceId === line.sourceId ||
                (source.sourceInvoiceId && source.sourceInvoiceId === line.sourceInvoiceId))
          )
      )
    )
      fail(
        'REGISTER_SOURCE_PAYMENT_PENDING',
        'Check the original card payment before collecting this invoice or mailbox charge again.',
        409
      );
  }
}
