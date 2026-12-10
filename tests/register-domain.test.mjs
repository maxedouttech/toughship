import test from 'node:test';
import assert from 'node:assert/strict';
import { drawerView, expectedDrawerCash, tillTotals } from '../lib/register-drawer.mjs';
import { assertReviewed, paidCart, pricedCart, tax, taxRule } from '../lib/register-pricing.mjs';
import { planRefund, refundApprovalAmount } from '../lib/register-refunds.mjs';
import {
  assertNoCardShippingConflict,
  assertNoCardSourceConflict,
  assertReservedStock,
  paymentSummary,
  planCounterPayment,
} from '../lib/register-payment-rules.mjs';

const lineId = '11111111-2222-4333-8444-555555555555';

test('percentage tax rounds once per line, including tiny rates and exact half cents', () => {
  assert.equal(tax(10, taxRule({ percent: '5' })), 1);
  assert.equal(tax(10, taxRule({ percent: '4.9999' })), 0);
  assert.equal(tax(1_000_000_000, taxRule({ percent: '0.0001' })), 1_000);
  assert.equal(tax(900, taxRule({ exempt: true })), 0);
  for (const percent of ['100.0001', '0.00001', '-1', '1e1']) {
    assert.throws(() => taxRule({ percent }), { code: 'REGISTER_INVALID_TAX' });
  }
});

test('a price review uses current catalog values and retains external tax snapshots', () => {
  const item = { id: 'box', active: true, name: 'Box', unitPriceCents: 115, category: 'products' };
  const state = {
    catalog: { revision: 3, items: [item] },
    settings: { revision: 2, configured: true, taxRules: { products: taxRule({ percent: '5' }) } },
  };
  const cart = {
    catalogRevision: 2, taxRevision: 2,
    lines: [
      { itemId: 'box', quantity: 2, unitPriceCents: 130, discount: { unitDiscountCents: 10 } },
      {
        sourceType: 'customer-accounts', quantity: 1, unitPriceCents: 200, category: 'services',
        sourceTax: { taxSnapshotId: 'recorded', taxCents: 9 },
      },
    ],
  };
  const before = structuredClone({ state, cart });
  const view = pricedCart(state, cart);
  assert.equal(view.totalCents, 430);
  assert.equal(view.lines[0].taxCents, 11);
  assert.deepEqual(view.lines[1].taxRule, { kind: 'source_snapshot', taxSnapshotId: 'recorded' });
  assert.ok(view.needsReview && view.reviewRequired);
  assert.throws(() => assertReviewed(state, cart), { code: 'REGISTER_PRICE_REVIEW_REQUIRED' });
  view.lines[0].discount.unitDiscountCents = 0;
  view.lines[0].taxRule.percent = '0';
  assert.deepEqual({ state, cart }, before);
  item.unitPriceCents = 5;
  const changed = pricedCart(state, cart).lines[0];
  assert.ok(changed.discountInvalid && changed.unavailable);
  assert.equal(changed.totalCents, 0);
});

test('pending and paid terminal carts keep their original price without exposing provider details', () => {
  for (const provider of ['square', 'stripe']) {
    const frozen = { lines: [{ name: 'Mailers' }], subtotalCents: 425, taxCents: 34, totalCents: 459 };
    const attempt = { status: 'pending', amountCents: 459, frozen, deviceId: 'private' };
    const cart = { [provider + 'Attempt']: attempt, lines: [] };
    const pending = pricedCart({}, cart);
    assert.equal(pending.totalCents, 459);
    assert.equal(pending.needsReview, false);
    assert.equal(pending[provider + 'Attempt'], undefined);
    assert.equal(pending[provider + 'Payment'].deviceId, undefined);
    pending.lines[0].name = 'Changed display';
    attempt.status = 'paid';
    const paid = paidCart(cart, frozen);
    assert.equal(paid.lines[0].name, 'Mailers');
    assert.equal(paid.totalCents, 459);
  }
});

test('split cash and check change is limited to the cash portion in whole cents', () => {
  const check = { method: 'check', amountCents: 750, reference: ' 0041 ' };
  const cash = { method: 'cash', amountCents: 500 };
  const payment = planCounterPayment({ tenders: [check, cash] }, 899, true);
  assert.equal(payment.changeCents, 351);
  assert.equal(payment.tenders[0].reference, '0041');
  assert.deepEqual(paymentSummary(payment), { status: 'paid', cashAppliedCents: 149, checkAppliedCents: 750 });
  assert.throws(() => planCounterPayment({ tenders: [check, cash] }, 749, true), {
    code: 'REGISTER_CHECK_OVERPAYMENT',
  });
  assert.throws(() => planCounterPayment({ tenders: [check] }, 750, false), {
    code: 'REGISTER_CHECKS_DISABLED',
  });
  assert.throws(() => planCounterPayment({ tenderedCents: 899.5 }, 899), {
    code: 'REGISTER_INVALID_AMOUNT',
  });
  assert.throws(() => planCounterPayment({ tenderedCents: 898 }, 899), { code: 'REGISTER_PAYMENT_SHORT' });
});

test('approving partial returns and then refunding them allocates each tax cent once', () => {
  for (const split of [[1, 1, 1], [2, 1], [1, 2], [3]]) {
    const line = { id: lineId, unitPriceCents: 101, quantity: 3, taxCents: 2, name: 'Box' };
    const sale = { id: 'original', lines: [line] };
    const state = { refunds: { elsewhere: { saleId: 'other', lines: [{ lineId, quantity: 3 }] } } };
    let total = 0;
    for (const [index, quantity] of split.entries()) {
      const request = { lines: [{ lineId, quantity }] };
      const plan = planRefund(state, sale, request);
      assert.equal(refundApprovalAmount(state, sale, request), plan.totalCents);
      total += plan.totalCents;
      state.refunds[index] = { saleId: sale.id, lines: plan.lines };
    }
    assert.equal(total, 305);
    for (const calculate of [planRefund, refundApprovalAmount]) {
      assert.throws(() => calculate(state, sale, { lines: [{ lineId, quantity: 1 }] }), {
        code: 'REGISTER_REFUND_EXCEEDS_SALE',
      });
    }
  }
});

test('approval alone cannot refund an uncertain postage purchase', () => {
  const line = { id: lineId, unitPriceCents: 500, quantity: 1, taxCents: 0, shipping: { shipmentId: 'job' } };
  const sale = { id: 'sale', lines: [line] };
  const request = { lines: [{ lineId, quantity: 1 }] };
  for (const status of ['unknown', 'reserved']) {
    const state = { refunds: {}, fulfillments: { job: { status } } };
    assert.equal(refundApprovalAmount(state, sale, request), 500);
    assert.throws(() => planRefund(state, sale, request), { code: 'REGISTER_SHIPPING_CHECK_REQUIRED' });
  }
});

test('pending card payments protect stock, shipment references and invoice charges on another cart', () => {
  for (const provider of ['stripe', 'square']) {
    const prefix = 'REGISTER_' + provider.toUpperCase();
    const stock = { inventoryTracked: true, packingStockItemId: 'box', quantity: 2 };
    const charge = { sourceType: 'customer-accounts', sourceId: 'deposit', sourceInvoiceId: 'invoice' };
    const frozen = { lines: [stock, charge], groups: [{ canonicalFingerprint: 'same shipment' }] };
    const attempt = { status: 'pending', frozen };
    const state = {
      catalog: { items: [{ id: 'box', active: true, stockQuantity: 1, trackStock: true }] },
      carts: { first: { id: 'first', [provider + 'Attempt']: attempt } },
    };
    const second = {
      id: 'second',
      lines: [{ shipping: { canonicalFingerprint: 'same shipment' } }, { ...charge, sourceId: 'balance' }],
    };
    assert.throws(() => assertReservedStock(state), { code: prefix + '_STOCK_RESERVED' });
    assert.throws(() => assertNoCardShippingConflict(state, second), { code: prefix + '_PAYMENT_ACTIVE' });
    assert.throws(() => assertNoCardSourceConflict(state, second), { code: 'REGISTER_SOURCE_PAYMENT_PENDING' });
    attempt.status = 'canceled';
    assertReservedStock(state);
    assertNoCardShippingConflict(state, second);
    assertNoCardSourceConflict(state, second);
  }
});

test('drawer reconciliation separates shifts, ignores checks for cash and returns detached history', () => {
  const shift = { id: 'a', openingCashCents: 1000 };
  const state = {
    tillShifts: { a: shift, b: { id: 'b', openingCashCents: 5000 } },
    tillClosures: { closed: { shiftId: 'a', countedCashCents: 1300 } },
    sales: {
      a: { shiftId: 'a', payment: { cashAppliedCents: 500, checkAppliedCents: 900 } },
      b: { shiftId: 'b', payment: { cashAppliedCents: 100, checkAppliedCents: 0 } },
    },
    refunds: { a: { shiftId: 'a', method: 'cash', totalCents: 100 } },
    cashMovements: {
      out: { shiftId: 'a', createdAt: 2, amountCents: 150, direction: 'out' },
      in: { shiftId: 'a', createdAt: 1, amountCents: 50, direction: 'in' },
    },
  };
  const totals = tillTotals(state);
  const view = drawerView(state, shift, totals);
  assert.equal(view.status, 'closed');
  assert.equal(view.expectedCashCents, 1300);
  assert.equal(expectedDrawerCash(state.tillShifts.b, totals.get('b')), 5100);
  assert.deepEqual(view.movements.map(row => row.direction), ['in', 'out']);
  view.movements[0].amountCents = 0;
  view.closure.countedCashCents = 0;
  assert.equal(state.cashMovements.in.amountCents, 50);
  assert.equal(state.tillClosures.closed.countedCashCents, 1300);
});
