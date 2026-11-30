import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {calculateFreightAndCrate, lookupFreightClass} from '../dist/freight-crating-core.mjs';
import {calculateDrawerCount} from '../dist/z-report-core.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Freight / LTL & Custom Crating maps NMFC density tiers, computes crate build costs, and flags oversize warnings', () => {
  assert.equal(lookupFreightClass(52).freightClass, 50);
  assert.equal(lookupFreightClass(15).freightClass, 70);
  assert.equal(lookupFreightClass(10.5).freightClass, 92.5);
  assert.equal(lookupFreightClass(6.2).freightClass, 150);
  assert.equal(lookupFreightClass(1.5).freightClass, 400);

  const calc = calculateFreightAndCrate({
    itemLengthIn: 44,
    itemWidthIn: 30,
    itemHeightIn: 34,
    itemWeightLb: 185,
    crateStyle: 'export_ispm15',
    laborRatePerHourCents: 9000,
    carrierLinehaulCents: 40000,
    markupPercent: 25,
    liftgateDelivery: true,
    residentialDelivery: true
  });

  assert.ok(calc);
  assert.equal(calc.outerDimensionsIn.length, 49);
  assert.equal(calc.outerDimensionsIn.width, 35);
  assert.equal(calc.outerDimensionsIn.height, 43);
  assert.ok(calc.totalWeightLb > 185);
  assert.ok(calc.freightClass >= 70 && calc.freightClass <= 200);
  assert.equal(calc.accessorialTotalCents, 20500); // $95 + $110
  // ($400 + $205) * 1.25 = $756.25 (75625 cents)
  assert.equal(calc.freightCustomerCents, 75625);
  assert.equal(calc.totalCustomerQuoteCents, calc.cratingSubtotalCents + 75625);

  const huge = calculateFreightAndCrate({
    itemLengthIn: 100,
    itemWidthIn: 40,
    itemHeightIn: 82,
    itemWeightLb: 2600,
    crateStyle: 'palletize'
  });
  assert.ok(huge.warnings.length >= 2, 'Overlength, tall, and >2500 lb freight should produce warnings');
});

test('End-of-Shift Z-Report Cash Drawer Counter computes exact integer-cent totals, over/short variance, and safe deposit', () => {
  // Balanced drawer: $200 float + $137.45 net cash sales = $337.45 expected
  const balanced = calculateDrawerCount({
    openingFloatCents: 20000,
    netCashSalesCents: 13745,
    counts: { b100: 1, b50: 1, b20: 7, b10: 2, b5: 4, b1: 6, c25: 5, c10: 1, c5: 2, c1: 0 }
    // 100 + 50 + 140 + 20 + 20 + 6 = $336.00 bills; 1.25 + 0.10 + 0.10 = $1.45 coins => $337.45 total
  });
  assert.equal(balanced.billsCents, 33600);
  assert.equal(balanced.coinsCents, 145);
  assert.equal(balanced.totalCountedCents, 33745);
  assert.equal(balanced.varianceCents, 0);
  assert.equal(balanced.varianceStatus, 'balanced');
  assert.equal(balanced.depositToSafeCents, 13745);

  // Short drawer (-$5.00)
  const shortRes = calculateDrawerCount({
    openingFloatCents: 20000,
    netCashSalesCents: 5000,
    counts: { b100: 2, b20: 2, b5: 1 } // $245.00 vs $250.00 expected
  });
  assert.equal(shortRes.varianceCents, -500);
  assert.equal(shortRes.varianceStatus, 'short');
  assert.equal(shortRes.depositToSafeCents, 4500);

  // Over drawer (+$2.25)
  const overRes = calculateDrawerCount({
    openingFloatCents: 10000,
    netCashSalesCents: 2000,
    counts: { b100: 1, b20: 1, b1: 2, c25: 1 } // $122.25 vs $120.00 expected
  });
  assert.equal(overRes.varianceCents, 225);
  assert.equal(overRes.varianceStatus, 'over');
});

test('ShipSimple 2.53.0 CSS files have balanced braces, offline CSP safety, and print isolation', () => {
  for (const rel of ['dist/freight-crating-ui.css', 'dist/z-report-ui.css']) {
    const css = readFileSync(path.join(root, rel), 'utf8');
    let depth = 0;
    for (const ch of css) {
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
      assert.ok(depth >= 0, `${rel} unbalanced closing brace`);
    }
    assert.equal(depth, 0, `${rel} should have balanced braces`);
    assert.match(css, /@media print/, `${rel} should isolate print styles`);
    assert.doesNotMatch(css, /url\(\s*['"]?https?:/i, `${rel} must be offline CSP safe`);
  }
});
