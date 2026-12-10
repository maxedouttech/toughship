import { activeCardAttempt, cardCartFields } from './register-card-state.mjs';
import { add, fail, mul, object } from './register-values.mjs';

export function taxRule(input) {
  if (!object(input))
    fail('REGISTER_TAX_SETUP_REQUIRED', 'A manager must choose the tax treatment for every sales category.');

  if (input.exempt === true) return { exempt: true, percent: '0', rateMillionths: 0 };

  if (typeof input.percent !== 'string' || !/^\d{1,3}(?:\.\d{1,4})?$/.test(input.percent.trim()))
    fail(
      'REGISTER_INVALID_TAX',
      'Enter a tax percentage with up to four decimal places, or explicitly choose tax exempt.'
    );

  const parts = input.percent.trim().split('.'),
    rate = Number(parts[0]) * 10000 + Number((parts[1] || '').padEnd(4, '0'));

  if (!Number.isSafeInteger(rate) || rate > 1000000)
    fail('REGISTER_INVALID_TAX', 'Use a tax percentage from 0 to 100.');

  return { exempt: false, percent: String(Number(input.percent)), rateMillionths: rate };
}

// Tax rates are stored as millionths. Round half-up once for each line.
export const tax = (cents, rule) => Number((BigInt(cents) * BigInt(rule.rateMillionths) + 500000n) / 1000000n);

export function requireConfigured(state) {
  if (!state.settings.configured)
    fail(
      'REGISTER_SETUP_REQUIRED',
      'A manager must finish register and tax setup before taking payment.',
      409
    );
}

export function requiresPriceReview(state, cart) {
  return cart.catalogRevision !== state.catalog.revision || cart.taxRevision !== state.settings.revision;
}

export function assertReviewed(state, cart) {
  requireConfigured(state);
  if (requiresPriceReview(state, cart))
    fail(
      'REGISTER_PRICE_REVIEW_REQUIRED',
      'Item prices or tax settings changed. Review the updated sale before taking payment.',
      409
    );
}

function lineKind(line) {
  if (line.sourceType) return 'source';
  if (line.shipping) return line.shippingPart === 'packing' ? 'packing' : 'shipping';
  return line.itemId ? 'catalog' : 'service';
}

function availablePackingSupply(item) {
  return item?.active && item.trackStock && ['products', 'packing'].includes(item.category);
}

// Once a terminal has a pending payment, show exactly the amounts frozen for that attempt.
export function pricedCart(state, cart) {
  const pending = activeCardAttempt(cart);
  if (pending) {
    const { lines, subtotalCents, taxCents, totalCents } = pending.frozen;
    return {
      ...cardCartFields(cart),
      lines: structuredClone(lines),
      subtotalCents,
      taxCents,
      totalCents,
      currency: 'USD',
      taxConfigured: true,
      reviewRequired: false,
      needsReview: false,
    };
  }

  let subtotalCents = 0,
    taxCents = 0;

  const lines = cart.lines.map(line => {
    const item = line.itemId ? state.catalog.items.find(item => item.id === line.itemId) : null,
      supply = line.packingStockItemId
        ? state.catalog.items.find(item => item.id === line.packingStockItemId)
        : null,
      originalUnitPriceCents = item ? item.unitPriceCents : line.unitPriceCents,
      unitDiscountCents = line.discount?.unitDiscountCents || 0,
      discountInvalid = unitDiscountCents > originalUnitPriceCents,
      unitPriceCents = discountInvalid ? 0 : originalUnitPriceCents - unitDiscountCents,
      category = item ? item.category : line.category,
      rule = state.settings.taxRules[category];

    const subtotal = mul(unitPriceCents, line.quantity),
      lineTax = line.sourceTax ? line.sourceTax.taxCents : rule ? tax(subtotal, rule) : 0;
    subtotalCents = add(subtotalCents, subtotal);
    taxCents = add(taxCents, lineTax);

    return {
      ...structuredClone(line),
      name: item ? item.name : line.name,
      category,
      taxCategory: category,
      kind: lineKind(line),
      originalUnitPriceCents,
      unitDiscountCents,
      unitPriceCents,
      subtotalCents: subtotal,
      taxCents: lineTax,
      totalCents: add(subtotal, lineTax),
      taxRule: line.sourceTax
        ? { kind: 'source_snapshot', taxSnapshotId: line.sourceTax.taxSnapshotId }
        : rule
          ? structuredClone(rule)
          : null,
      inventoryTracked: !!(item || supply)?.trackStock,
      discountInvalid,
      unavailable:
        discountInvalid ||
        (!!line.itemId && !item?.active) ||
        (!!line.packingStockItemId && !availablePackingSupply(supply)),
    };
  });

  const needsReview = requiresPriceReview(state, cart);
  return {
    ...cardCartFields(cart),
    lines,
    subtotalCents,
    taxCents,
    totalCents: add(subtotalCents, taxCents),
    currency: 'USD',
    taxConfigured: state.settings.configured,
    reviewRequired: needsReview,
    needsReview,
  };
}

// A paid cart always shows its saved receipt, even if the catalog changed since checkout.
export const paidCart = (cart, sale) => ({
  ...cardCartFields(cart),
  lines: structuredClone(sale.lines),
  subtotalCents: sale.subtotalCents,
  taxCents: sale.taxCents,
  totalCents: sale.totalCents,
  currency: 'USD',
  needsReview: false,
  reviewRequired: false,
  receipt: sale,
});
