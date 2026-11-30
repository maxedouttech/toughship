import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {HS_TARIFF_CATALOG, estimateCustomsSummary, searchHsTariffCodes} from '../dist/hs-tariff-core.mjs';
import {buildStoreAnalytics, storeAnalyticsCsv} from '../lib/store-analytics.mjs';
import {buildBatchHoldDigest, buildPickupAlertMessage, resolveAlertTier} from '../dist/mailbox-notify-core.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('HS Tariff Helper finds 6-digit codes, lithium cautions, and country de minimis duty previews', () => {
  assert.ok(HS_TARIFF_CATALOG.length >= 35);
  const laptops = searchHsTariffCodes('macbook');
  assert.equal(laptops[0].code, '8471.30');
  assert.ok(laptops[0].caution.toLowerCase().includes('lithium'));

  const sneakers = searchHsTariffCodes('sneakers');
  assert.equal(sneakers[0].code, '6404.11');

  const summary = estimateCustomsSummary({
    countryCode: 'CA',
    incoterms: 'DAP',
    items: [
      { description: 'MacBook Pro', hsCode: '8471.30', originCountry: 'US', quantity: 1, unitValueUsd: 1200, weightLb: 4.5 },
      { description: 'Cotton T-shirts', hsCode: '6109.10', originCountry: 'US', quantity: 2, unitValueUsd: 25, weightLb: 0.5 }
    ]
  });
  assert.equal(summary.totalQuantity, 3);
  assert.equal(summary.totalValueCents, 125000);
  assert.equal(summary.totalWeightLb, 5.5);
  assert.equal(summary.likelyDutiable, true);
  assert.ok(summary.cautions.some(c => c.toLowerCase().includes('lithium')));
});

test('Store Analytics aggregates net revenue, carrier mix, peak hours, categories, and CSV accurately', () => {
  const now = Date.parse('2026-11-29T20:00:00Z'); // 12 PM PT
  const report = buildStoreAnalytics({
    days: 7,
    now,
    timeZone: 'America/Los_Angeles',
    businessName: 'Maple & Main Shipping',
    registerState: {
      sales: [
        {
          id: 's1',
          totalCents: 4500,
          paidAt: Date.parse('2026-11-29T19:15:00Z'), // 11 AM PT
          lines: [
            { kind: 'shipping', subtotalCents: 3000 },
            { kind: 'retail', category: 'Boxes & Packing', subtotalCents: 1500 }
          ]
        },
        {
          id: 's2',
          totalCents: 2500,
          paidAt: Date.parse('2026-11-29T19:45:00Z'), // 11 AM PT
          lines: [{ kind: 'shipping', subtotalCents: 2500 }]
        },
        { id: 's-void', voided: true, totalCents: 99999, paidAt: now }
      ],
      refunds: [{ id: 'r1', totalCents: 500, createdAt: Date.parse('2026-11-29T20:10:00Z') }]
    },
    operationsState: {
      intakes: [
        { id: 'i1', type: 'dropoff', carrier: 'ups', packageCount: 4, status: 'handed_over', createdAt: now },
        { id: 'i2', type: 'return', carrier: 'fedex', packageCount: 2, status: 'ready', createdAt: now }
      ]
    },
    shipments: [
      { id: 'j1', status: 'purchased', carrier: 'usps', packageCount: 2, createdAt: now }
    ],
    mailState: {
      mailboxes: [{ id: 'm1', status: 'active' }, { id: 'm2', status: 'rented' }, { id: 'm3', status: 'available' }]
    }
  });

  assert.equal(report.summary.grossSalesCents, 7000);
  assert.equal(report.summary.refundsCents, 500);
  assert.equal(report.summary.netRevenueCents, 6500);
  assert.equal(report.summary.saleCount, 2);
  assert.equal(report.summary.avgTicketCents, 3250);
  assert.equal(report.summary.totalPackages, 8);
  assert.equal(report.summary.dropoffPackages, 4);
  assert.equal(report.summary.returnPackages, 2);
  assert.equal(report.summary.outboundPackages, 2);
  assert.equal(report.summary.activeMailboxes, 2);
  assert.equal(report.dailyTrend.length, 7);

  const ups = report.carrierMix.find(c => c.carrier === 'ups');
  assert.equal(ups.packages, 4);
  assert.equal(ups.sharePct, 50);

  assert.equal(report.categoryMix[0].category, 'Shipping');
  assert.equal(report.categoryMix[0].cents, 5500);

  const csv = storeAnalyticsCsv(report);
  assert.ok(csv.includes('Date,Sales Count,Gross Sales USD,Refunds USD,Net Revenue USD,Packages Handled'));
  assert.ok(csv.includes('65.00'));
});

test('Customer Pickup Alert Center selects age-based templates, builds daily hold digest, and 2.52.0 CSS is balanced & print-safe', () => {
  assert.equal(resolveAlertTier(1, 'auto'), 'arrival');
  assert.equal(resolveAlertTier(8, 'auto'), 'reminder_7d');
  assert.equal(resolveAlertTier(16, 'auto'), 'final_14d');

  const arrival = buildPickupAlertMessage({
    customerName: 'Jordan Lee',
    packageCount: 2,
    carrier: 'ups',
    shelf: 'B-12',
    ageDays: 0,
    storeName: 'Maple & Main',
    storePhone: '(209) 555-0100'
  });
  assert.equal(arrival.tier, 'arrival');
  assert.ok(arrival.smsText.includes('2 packages via UPS'));
  assert.ok(arrival.smsText.includes('Shelf/Box B-12'));

  const digest = buildBatchHoldDigest({
    storeName: 'Maple & Main',
    records: [
      { customerName: 'Jordan Lee', packageCount: 2, carrier: 'ups', shelf: 'B-12', ageDays: 1 },
      { customerName: 'Taylor Smith', packageCount: 1, carrier: 'fedex', shelf: 'A-04', ageDays: 10 }
    ]
  });
  assert.ok(digest.includes('PRIORITY FOLLOW-UP (7+ DAYS ON SHELF):'));
  assert.ok(digest.includes('Taylor Smith'));
  assert.ok(digest.includes('Jordan Lee'));

  for (const rel of ['dist/customs-invoice-ui.css', 'dist/store-analytics-ui.css', 'dist/counter-tools-251.css']) {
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
