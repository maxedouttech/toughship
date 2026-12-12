import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {buildCustomerRateCards, customerRateOptions} from '../dist/customer-display-rates-core.mjs';
import {calculateShreddingPrice, calculateQuickService} from '../dist/shredding-scale-core.mjs';
import {
  buildMailboxRenewalBatch,
  mailboxRenewalBatchCsv,
  buildCmraRenewalHubReport,
} from '../lib/mailbox-renewal-batch.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Customer estimates only use fresh, reviewed, packing-inclusive prices from the current quote mode', () => {
  const rate = {
    id: 'q-2day', carrier: 'fedex', serviceName: 'FEDEX_2_DAY', environment: 'production',
    baseCents: 1000, totalCents: 1550, deliveryDays: 2, pricingBasis: 'account', markupPercent: '20',
    shippingCustomerTotalCents: 1200, packingTotalCents: 350, expiresAt: 2000,
  };
  const automatic = customerRateOptions([
    rate, {...rate, expiresAt: 1000}, {...rate, environment: 'sandbox'}, {...rate, totalCents: null},
  ], {automatic: true, now: 1000, selectedId: rate.id});
  assert.deepEqual(automatic, [{
    optionId: rate.id, carrier: 'fedex', carrierName: 'FedEx', serviceName: 'FedEx 2Day',
    totalCents: 1550, deliveryDays: 2, deliveryText: 'Est. 2 business days', expiresAt: 2000, selected: true,
  }]);
  const quote = {...rate, valid: true, customerTotalCents: 1790, selected: true};
  const manual = customerRateOptions([
    quote, {...quote, valid: false}, {...quote, expiresAt: 999}, {...quote, customerTotalCents: null},
  ], {automatic: false, now: 1000});
  assert.equal(manual.length, 1);
  assert.equal(manual[0].selected, true);
  assert.equal(manual[0].optionId, 'manual-fedex');
  assert.equal(buildCustomerRateCards(manual)[0].totalCents, 1790);
  assert.doesNotMatch(JSON.stringify(manual), /baseCents|account|markup|shippingCustomerTotalCents|1000|1550/);
});

test('3.2 Customer Display Rate Cards pick Best Value & Fastest cleanly with zero wholesale leakage', () => {
  const cards = buildCustomerRateCards([
    {id: 'q1', carrier: 'ups', serviceName: 'UPS Ground', totalCents: 1850, baseCents: 1200, deliveryDays: 4},
    {id: 'q2', carrier: 'usps', serviceName: 'USPS Ground Advantage', totalCents: 1240, baseCents: 800, deliveryDays: 5},
    {id: 'q3', carrier: 'fedex', serviceName: 'FedEx Priority Overnight', totalCents: 6490, baseCents: 4400, deliveryDays: 1},
    {id: 'q4', carrier: 'ups', serviceName: 'UPS 2nd Day Air', totalCents: 3120, baseCents: 2100, deliveryDays: 2},
    {id: 'q5', carrier: 'usps', serviceName: 'USPS Ground Advantage', totalCents: 1240, baseCents: 800, deliveryDays: 5},
  ], {maxCards: 4});

  assert.equal(cards.length, 4);
  assert.equal(cards[0].badge, 'Best Value');
  const one = buildCustomerRateCards(cards, {maxCards:1});
  assert.equal(one.length, 1);
  assert.equal(one[0].badge, '');
  assert.equal(cards[0].totalCents, 1240);
  assert.equal(cards[cards.length - 1].badge, 'Fastest');
  assert.equal(cards[cards.length - 1].totalCents, 6490);
  for (const c of cards) {
    assert.equal('baseCents' in c, false, 'Wholesale carrier cost must never leak to customer display');
  }

  const html = readFileSync(path.join(root, 'dist/customer-display.html'), 'utf8');
  assert.ok(html.includes('id="display-rates"'));
  assert.ok(html.includes("default-src 'self'"));
});

test('3.2 USPS CMRA 1583 Radar & Monthly Mailbox Renewal Batch calculates grace-period late fees and formula-safe CSV', () => {
  const fixedNow = Date.parse('2026-12-01T12:00:00Z');
  const mailServices = {
    mailboxes: [
      {id: '11111111-1111-4111-8111-111111111111', number: '101', active: true, monthlyRateCents: 3000},
      {id: '22222222-2222-4222-8222-222222222222', number: '102', active: true, monthlyRateCents: 2500},
      {id: '33333333-3333-4333-8333-333333333333', number: '103', active: true, monthlyRateCents: 2500},
    ],
    leases: [
      {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        mailboxId: '11111111-1111-4111-8111-111111111111',
        status: 'active',
        endDate: '2026-11-20', // 11 days overdue -> past 5-day grace -> $15 late fee
        priceCents: 3000,
        customer: {name: '=Malicious Name', email: 'a@example.com', phone: '555-0101'},
        identity: {reviewConfirmed: true, form1583Reference: '1583-101', form1583Date: '2025-01-01', primaryExpiry: '2026-11-01', secondaryExpiry: '2028-01-01'},
      },
      {
        id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        mailboxId: '22222222-2222-4222-8222-222222222222',
        status: 'active',
        endDate: '2026-12-15', // due in 14 days -> no late fee
        priceCents: 2500,
        customer: {name: 'Alex Morgan', email: 'alex@example.com', phone: '555-0102'},
        identity: {reviewConfirmed: true, form1583Reference: '1583-102', form1583Date: '2025-05-01', primaryExpiry: '2029-05-01', secondaryNoExpiry: true},
      },
      {
        id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        mailboxId: '33333333-3333-4333-8333-333333333333',
        status: 'active',
        endDate: '2027-06-01', // current -> $0 due
        priceCents: 2500,
        customer: {name: 'Current Renter', email: 'cur@example.com', phone: '555-0103'},
        identity: {reviewConfirmed: true, form1583Reference: '1583-103', form1583Date: '2025-05-01', primaryExpiry: '2029-05-01', secondaryNoExpiry: true},
      },
    ],
    plans: [],
  };

  const hub = buildCmraRenewalHubReport({
    mailServices,
    business: {businessName: 'Maple & Main', origin: {timeZone: 'UTC'}},
    daysAhead: 30,
    graceDays: 5,
    lateFeeCents: 1500,
    now: fixedNow,
  });

  assert.equal(hub.cmra.summary.totalLeases, 3);
  assert.equal(hub.cmra.summary.expiredIdLeases, 1);
  assert.equal(hub.cmra.summary.readyLeases, 2);

  const batch = hub.renewals.batch;
  assert.equal(batch.summary.overdueCount, 1);
  assert.equal(batch.summary.dueSoonCount, 1);
  assert.equal(batch.summary.totalLateFeesCents, 1500);
  assert.equal(batch.summary.totalDueCents, 7000); // 3000 + 1500 + 2500

  const csv = mailboxRenewalBatchCsv(batch);
  assert.ok(csv.includes("'=Malicious Name"), 'Renewal batch CSV must neutralize formula cells');
});

test('3.2 USB Scale Shredding-by-the-Pound tiers, bin tare, minimums, Quick Services, and 3.2 CSS checks', () => {
  // Small drop -> $5.00 minimum applied
  const small = calculateShreddingPrice({pounds: 2, ounces: 0, tareLb: 0, minimumCents: 500});
  assert.equal(small.billableLb, 2);
  assert.equal(small.minimumApplied, true);
  assert.equal(small.totalCents, 500);

  // Standard tier with 2.5 lb bin tare: 12.5 lb gross - 2.5 lb tare = 10 lb @ $1.49/lb = $14.90
  const std = calculateShreddingPrice({pounds: 12, ounces: 8, tareLb: 2.5, minimumCents: 500});
  assert.equal(std.netLb, 10);
  assert.equal(std.billableLb, 10);
  assert.equal(std.totalCents, 1490);

  // Volume tier (50 lb @ $1.19/lb = $59.50)
  const vol = calculateShreddingPrice({pounds: 50, ounces: 0, tareLb: 0});
  assert.equal(vol.rateCentsPerLb, 119);
  assert.equal(vol.totalCents, 5950);

  // Bulk tier (120 lb @ $0.99/lb = $118.80)
  const bulk = calculateShreddingPrice({pounds: 120, ounces: 0, tareLb: 0});
  assert.equal(bulk.rateCentsPerLb, 99);
  assert.equal(bulk.totalCents, 11880);

  // Notary quick service: 3 signatures @ $15.00 = $45.00
  const notary = calculateQuickService({presetId: 'notary', quantity: 3});
  assert.equal(notary.totalCents, 4500);
  assert.equal(notary.taxable, false);

  for (const rel of ['dist/cmra-renewal-ui.css', 'dist/shredding-scale-ui.css', 'dist/customer-display.css']) {
    const css = readFileSync(path.join(root, rel), 'utf8');
    let depth = 0;
    for (const ch of css) {
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
      assert.ok(depth >= 0, `Unbalanced closing brace in ${rel}`);
    }
    assert.equal(depth, 0, `Unbalanced braces in ${rel}`);
    assert.doesNotMatch(css, /url\(\s*['"]?https?:/i, `${rel} must remain offline CSP safe`);
  }
});
