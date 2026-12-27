import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {calculateClaimDeadline, createClaimsStore} from '../lib/claims.mjs';
import {createClaimsApi} from '../lib/claims-api.mjs';
import {analyzeBoxMetrics, recommendBoxes} from '../dist/box-fitter-core.mjs';
import {estimateStamp, formatQuoteSheetText} from '../dist/quote-sheet-ui.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Claims API honors explicit memory mode and refuses an unconfigured disk store', async () => {
  const api = createClaimsApi({
    memory: true,
    store: {get directory() { throw new Error('Memory mode accessed the disk location'); }}
  });
  const engine = await api.getStore();
  assert.equal(engine.list().total, 0);
  assert.equal(await api.getStore(), engine);
  await assert.rejects(createClaimsApi({store: {}}).getStore(), {code: 'STORAGE_DIRECTORY_REQUIRED'});
});

test('Carrier Claims Manager calculates carrier filing deadlines, persists encrypted claims, updates payouts, and exports formula-safe CSV', async () => {
  const fedexLost = calculateClaimDeadline('fedex', 'lost', '2026-11-01');
  assert.equal(fedexLost.policyDays, 270);
  const upsDamaged = calculateClaimDeadline('ups', 'damaged', '2026-11-01');
  assert.equal(upsDamaged.policyDays, 60);
  assert.equal(upsDamaged.deadlineDate, '2026-12-31');

  const tmp = mkdtempSync(path.join(os.tmpdir(), 'ss-claims-'));
  try {
    const store1 = await createClaimsStore({
      directory: path.join(tmp, 'claims'),
      restrictPermissions: false,
      now: () => Date.parse('2026-11-29T18:00:00Z')
    });

    const reqId = '11111111-1111-4111-8111-111111111111';
    const created = await store1.createClaim({
      requestId: reqId,
      carrier: 'ups',
      reason: 'damaged',
      trackingNumber: '1Z999AA10123456784',
      customerName: '=HYPERLINK("bad","Alice")',
      customerContact: '209-555-0144',
      shipDate: '2026-11-25',
      claimAmountCents: 18500,
      description: 'Crushed corner on monitor box'
    }, { actor: { name: 'Jamie Demo' }, stationName: 'Counter 1' });

    assert.equal(created.claimCode, 'CLM-20261129-001');
    assert.equal(created.status, 'draft');
    assert.equal(created.claimAmountCents, 18500);

    // Idempotent duplicate requestId returns existing claim without duplicating
    const dup = await store1.createClaim({
      requestId: reqId,
      carrier: 'ups',
      reason: 'damaged',
      trackingNumber: '1Z999AA10123456784',
      customerName: 'Duplicate Attempt'
    });
    assert.equal(dup.id, created.id);

    const updated = await store1.updateClaim(created.id, {
      status: 'paid_to_store',
      carrierClaimNumber: 'UPS-CLM-88291',
      payoutReceivedCents: 18500,
      customerReimbursedCents: 18500,
      note: 'UPS check deposited; refunded customer in cash'
    }, { actor: { name: 'Owner' } });

    assert.equal(updated.status, 'paid_to_store');
    assert.equal(updated.carrierClaimNumber, 'UPS-CLM-88291');
    assert.equal(updated.payoutReceivedCents, 18500);
    assert.equal(updated.history.length, 2);

    // Reload from encrypted disk file and verify plaintext never leaks on disk
    const onDisk = readFileSync(path.join(tmp, 'claims', 'state.protected.json'), 'utf8');
    assert.ok(!onDisk.includes('1Z999AA10123456784'), 'Tracking number must be encrypted at rest');

    const store2 = await createClaimsApi({
      store: {directory: tmp},
      restrictPermissions: false,
      now: () => Date.parse('2026-11-29T18:00:00Z')
    }).getStore();
    const listed = store2.list({ status: 'open' });
    assert.equal(listed.total, 1);
    assert.equal(listed.summary.totalPayoutReceivedCents, 18500);
    assert.equal(listed.summary.totalCustomerReimbursedCents, 18500);
    assert.equal(listed.summary.pendingPayoutCents, 0);

    const exported = store2.exportCsv();
    assert.ok(exported.csv.includes("'=HYPERLINK"), 'Formula cells neutralized in claims CSV');
    assert.ok(exported.csv.includes('UPS-CLM-88291'));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('Smart Box Fitter calculates UPS/FedEx DIM, USPS DIM (>1 cu ft), surcharge alerts, and 3D rotation fit', () => {
  // 16 x 12 x 12 = 2304 in3 -> UPS/FedEx ceil(2304/139)=17 lb, USPS ceil(2304/139)=17 lb
  const m = analyzeBoxMetrics(12, 16, 12, 5);
  assert.equal(m.volumeCuIn, 2304);
  assert.equal(m.upsFedexDimLb, 17);
  assert.equal(m.uspsDimLb, 17);
  assert.equal(m.uspsBillableLb, 17);
  assert.equal(m.dimTriggerUpsFedex, true);
  assert.equal(m.dimTriggerUsps, true);
  assert.equal(m.warnings.some(w => w.level === 'warn' || w.level === 'danger'), false);

  // USPS DMM 283: divisor 139 over 1 cu ft, rounding each side up to whole inches first
  const ex = analyzeBoxMetrics(16, 12, 10, 5);
  assert.equal(ex.volumeCuIn, 1920);
  assert.equal(ex.uspsDimLb, 14);
  assert.equal(ex.uspsBillableLb, 14);
  assert.ok(ex.warnings.some(w => w.level === 'info' && w.text.includes('14 lb')));

  // Exactly 1 cu ft (12 x 12 x 12 = 1728 in3) does not trigger USPS DIM
  const cube = analyzeBoxMetrics(12, 12, 12, 5);
  assert.equal(cube.uspsDimLb, 0);
  assert.equal(cube.uspsBillableLb, 5);
  assert.equal(cube.dimTriggerUsps, false);

  // Fractional sides: raw 12.1 x 12 x 11.9 = 1727.88 in3 <= 1728, but USPS rounds each side up -> 13 x 12 x 12 = 1872 > 1728 -> ceil(1872/139) = 14 lb
  const crossThreshold = analyzeBoxMetrics(12.1, 12, 11.9, 5);
  assert.equal(crossThreshold.uspsDimLb, 14);
  assert.equal(crossThreshold.uspsBillableLb, 14);
  assert.equal(crossThreshold.dimTriggerUsps, true);
  assert.ok(crossThreshold.warnings.some(w => w.level === 'info' && w.text.includes('14 lb')));

  // Fractional sides over 1 cu ft: 16.2 x 12.1 x 10.1 -> 17 x 13 x 11 = 2431 -> ceil(2431/139) = 18 lb
  const fractional = analyzeBoxMetrics(16.2, 12.1, 10.1, 5);
  assert.equal(fractional.uspsDimLb, 18);
  assert.equal(fractional.uspsBillableLb, 18);

  // Zero/invalid side yields 0 DIM
  const invalid = analyzeBoxMetrics(0, 16, 12, 5);
  assert.equal(invalid.upsFedexDimLb, 0);
  assert.equal(invalid.uspsDimLb, 0);

  // Oversize warning check: 50 x 14 x 14 => longest > 48" triggers Additional Handling
  const ah = analyzeBoxMetrics(50, 14, 14, 10);
  assert.ok(ah.warnings.some(w => w.text.includes('Additional Handling')));

  // Item 8 x 6 x 4 with fragile (2" each side -> +4" => 12 x 10 x 8 required)
  const rec = recommendBoxes({
    itemLength: 4,
    itemWidth: 8,
    itemHeight: 6,
    actualWeightLb: 3,
    padding: 'fragile',
    storePresets: [{ id: 'my-14x10x8', name: 'Store 14x10x8', length: 14, width: 10, height: 8 }]
  });
  assert.deepEqual({ l: rec.required.length, w: rec.required.width, h: rec.required.height }, { l: 12, w: 10, h: 8 });
  assert.ok(rec.matches.length >= 1);
  assert.equal(rec.matches[0].id, 'my-14x10x8', 'Store stock preset 14x10x8 should rank #1 for tightest fit');
  assert.equal(rec.customExact.length, 12);
});

test('Customer Quote Sheet formats customer-facing prices cleanly and 2.51.0 CSS stylesheets are balanced and print-safe', () => {
  const txt = formatQuoteSheetText({
    businessName: 'Maple & Main Shipping',
    storePhone: '(209) 555-0100',
    route: '95354 → Austin, TX 78701',
    packageDesc: '4 lb · 12" × 9" × 6"',
    options: [
      { carrier: 'UPS', service: 'UPS Ground', transit: '3–4 business days', customerPrice: '$18.40' },
      { carrier: 'FedEx', service: 'FedEx 2Day', transit: '2 business days', customerPrice: '$34.25' }
    ],
    generatedAt: Date.parse('2026-11-29T18:00:00Z')
  });
  assert.ok(txt.includes('Maple & Main Shipping — Shipping Estimate'));
  assert.ok(txt.includes('UPS Ground'));
  assert.doesNotMatch(txt, /UPS UPS|FedEx FedEx/);
  const timeZone = 'America/Los_Angeles', generatedAt = Date.parse('2026-01-01T03:17:00Z');
  assert.deepEqual(estimateStamp(generatedAt, timeZone), {date:'Dec 31, 2025', ref:'EST-20251231-1917'});
  assert.match(formatQuoteSheetText({generatedAt, timeZone}), /Date: Dec 31, 2025/);
  assert.ok(txt.includes('$18.40'));
  assert.ok(!txt.includes('markup') && !txt.includes('wholesale'), 'Quote sheet never leaks wholesale cost or markup');

  for (const rel of ['dist/claims-ui.css', 'dist/command-palette-ui.css', 'dist/counter-tools-251.css']) {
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
