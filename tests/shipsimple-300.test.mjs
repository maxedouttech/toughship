import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {classifyBarcode, scanDestination} from '../dist/scan-router-core.mjs';
import {workspaceIdForOpenDialogs} from '../dist/counter-shell-300.mjs';
import {generateQrMatrix, renderQrSvg} from '../dist/qr-svg-core.mjs';

test('scan destinations preserve the actual lookup and clear unrelated Hub filters', () => {
  const lookup = value => scanDestination(classifyBarcode(value));
  assert.equal(lookup('  '), null);
  assert.deepEqual(lookup('MB-101A'), {target: 'mailboxes', options: {tab: 'mailboxes', boxNumber: '101A'}});
  assert.deepEqual(lookup('SS-20261211-000001'), {target: 'register', options: {history: true, receiptNumber: 'SS-20261211-000001'}});
  for (const productLookup of ['036000291452', 'QA217-TAPE', 'SKU-1234567890', 'SKU-123456789012']) {
    assert.deepEqual(lookup(productLookup), {target: 'register', options: {productLookup}});
  }
  const tracking = '1Z999AA10123456784';
  assert.deepEqual(lookup(tracking), {target: 'hub', options: {
    query: tracking, stageGroup: 'all', carrier: '', kind: '', dropoff: {tracking, carrier: 'ups'},
  }});
  assert.equal(lookup('unknown!').options.dropoff, undefined);
  const envelope = '1002826010780003801700794999188861';
  for (const prefix of ['', ']C0', ']C1']) {
    assert.deepEqual(lookup(prefix + envelope).options.dropoff, {tracking: '794999188861', carrier: 'fedex'});
    assert.deepEqual(lookup(prefix + tracking).options.dropoff, {tracking, carrier: 'ups'});
  }
  for (const raw of ['1234567890123456789012345678901234', '101' + envelope.slice(3), ']C2' + envelope]) {
    assert.equal(lookup(raw).options.dropoff, undefined);
    assert.equal(lookup(raw).options.query, raw);
  }
  assert.equal(lookup('9400111899560438600329').options.dropoff.carrier, '');
});
import {
  normalizePrinterRouting,
  buildCashDrawerKickBytes,
  buildEscPosReceipt,
} from '../lib/printer-routing.mjs';
import {createKioskQueueApi, validateKioskSubmission} from '../lib/kiosk-queue.mjs';
import {createSqliteSearchIndex} from '../lib/sqlite-index.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('3.0 Scan-Anything Classifier detects UPS, USPS GS1-128, FedEx, DHL, Mailboxes, Receipts, and GS1 UPC/EAN', () => {
  const ups = classifyBarcode('1Z999AA10123456784');
  assert.equal(ups.kind, 'tracking');
  assert.equal(ups.carrier, 'ups');

  const uspsGs1 = classifyBarcode('420953549400111899562847192014');
  assert.equal(uspsGs1.kind, 'tracking');
  assert.equal(uspsGs1.carrier, 'usps');
  assert.equal(uspsGs1.normalized, '9400111899562847192014');

  const uspsIntl = classifyBarcode('EA123456789US');
  assert.equal(uspsIntl.kind, 'tracking');
  assert.equal(uspsIntl.carrier, 'usps');

  const fedex15 = classifyBarcode('794644790138123');
  assert.equal(fedex15.kind, 'tracking');
  assert.equal(fedex15.carrier, 'fedex');

  const dhl = classifyBarcode('1234567890');
  assert.equal(dhl.kind, 'tracking');
  assert.equal(dhl.carrier, 'dhl');

  const mb = classifyBarcode('MB-104');
  assert.equal(mb.kind, 'mailbox');
  assert.equal(mb.boxNumber, '104');

  const rcpt = classifyBarcode('R-20261130-001');
  assert.equal(rcpt.kind, 'receipt');

  // Valid UPC-A (036000291452 -> check digit 2)
  const upc = classifyBarcode('036000291452');
  assert.equal(upc.kind, 'retail');
  assert.equal(upc.route, 'register_item');
});

test('3.0 Full-Frame Workspace Shell maps open dialogs and keeps CSS print-safe and offline-safe', () => {
  assert.equal(workspaceIdForOpenDialogs([]), 'ship');
  assert.equal(workspaceIdForOpenDialogs(['register-dialog']), 'register');
  assert.equal(workspaceIdForOpenDialogs(['shipment-hub-dialog']), 'hub');
  assert.equal(workspaceIdForOpenDialogs(['returns-dialog']), 'dropoffs');
  assert.equal(workspaceIdForOpenDialogs(['ms-dialog']), 'mailboxes');
  assert.equal(workspaceIdForOpenDialogs(['store-analytics-dialog']), 'analytics');

  for (const rel of ['dist/counter-shell-300.css', 'dist/printer-routing-ui.css', 'dist/kiosk-queue-ui.css', 'dist/kiosk.css']) {
    const css = readFileSync(path.join(root, rel), 'utf8');
    let depth = 0;
    for (const ch of css) {
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
      assert.ok(depth >= 0, `Unbalanced closing brace in ${rel}`);
    }
    assert.equal(depth, 0, `Unbalanced braces in ${rel}`);
    assert.doesNotMatch(css, /url\(\s*['"]?https?:/i, `${rel} must be offline CSP safe`);
  }
});

test('3.0 Printer Auto-Routing normalizes slots and generates valid ESC/POS receipts & RJ-11 drawer kick bytes', () => {
  const routing = normalizePrinterRouting({
    label4x6: 'Zebra ZD421',
    receipt80mm: 'EPSON TM-T88VI',
    letterLaser: 'HP LaserJet Pro',
    autoKickDrawerOnCash: true,
    cashDrawerPin: 1,
  });
  assert.equal(routing.label4x6, 'Zebra ZD421');
  assert.equal(routing.receipt80mm, 'EPSON TM-T88VI');
  assert.equal(routing.letterLaser, 'HP LaserJet Pro');
  assert.equal(routing.autoKickDrawerOnCash, true);
  assert.equal(routing.cashDrawerPin, 1);

  const kickPin2 = buildCashDrawerKickBytes({pin: 0});
  assert.deepEqual([...kickPin2], [0x1b, 0x70, 0x00, 0x19, 0xfa]);
  const kickPin5 = buildCashDrawerKickBytes({pin: 1});
  assert.deepEqual([...kickPin5], [0x1b, 0x70, 0x01, 0x19, 0xfa]);

  const receipt = buildEscPosReceipt({
    businessName: 'Maple & Main Shipping',
    receiptNumber: 'R-3001',
    lines: [{quantity: 2, name: '12x12x12 Corrugated Box', totalCents: 998}],
    subtotalCents: 998,
    taxCents: 82,
    totalCents: 1080,
    tender: 'Cash',
    changeCents: 920,
    kickDrawer: true,
    cashDrawerPin: 0,
  });
  const text = receipt.toString('latin1');
  assert.ok(text.includes('Maple & Main Shipping'));
  assert.ok(text.includes('R-3001'));
  assert.ok(text.includes('$10.80'));
  assert.ok(receipt.subarray(-5).equals(kickPin2));
});

test('3.0 Pure Offline QR Generator and Counter Kiosk Walk-In Queue lifecycle work end-to-end', () => {
  const matrix = generateQrMatrix('http://192.168.1.24:4173/kiosk.html');
  assert.ok(matrix.size >= 21 && matrix.size <= 41);
  const svg = renderQrSvg('http://192.168.1.24:4173/kiosk.html', {pixelSize: 220});
  assert.ok(svg.startsWith('<svg ') && svg.endsWith('</svg>'));
  assert.ok(svg.includes('<path d="M'));

  const kiosk = createKioskQueueApi();
  const submitted = kiosk.submit({
    senderName: 'Jordan Taylor',
    senderPhone: '209-555-0199',
    recipientName: 'Alex Morgan',
    street1: '400 Pine St',
    city: 'Seattle',
    state: 'wa',
    postalCode: '98101',
    country: 'us',
    contents: 'Books',
    declaredValue: '75',
    servicePref: 'fastest',
  });
  assert.match(submitted.ticket, /^K-\d{4}$/);
  assert.equal(submitted.recipient.state, 'WA');
  assert.equal(submitted.package.declaredValue, '75.00');
  assert.equal(kiosk.list().length, 1);

  const claimed = kiosk.claim(submitted.id);
  assert.equal(claimed.sender.name, 'Jordan Taylor');
  assert.equal(kiosk.list().length, 0);

  assert.throws(() => validateKioskSubmission({senderName: 'Only Sender'}), /recipient/i);
});

test('3.0 Built-in node:sqlite WAL Index rebuilds, ranks exact/prefix/substring queries, and snapshots atomically', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'shipsimple-sqlite-300-'));
  const dbPath = path.join(dir, 'search-index.sqlite');
  const snapPath = path.join(dir, 'snapshot.sqlite');
  const idx = createSqliteSearchIndex({filename: dbPath});
  try {
    const stats = idx.rebuild({
      shipments: [
        {id: 'ship-1', carrier: 'ups', trackingNumber: '1Z999AA10123456784', recipient: {name: 'Alex Morgan', postalCode: '98101'}, status: 'purchased', updatedAt: 1000},
        {id: 'ship-2', carrier: 'fedex', trackingNumber: '794644790138', recipient: {name: 'Morgan Freeman', postalCode: '90210'}, status: 'saved', updatedAt: 2000},
      ],
      sales: [
        {id: 'sale-1', receiptNumber: 'R-20261130-001', totalCents: 2450, paymentMethod: 'cash', lines: [{name: 'Bubble Mailer'}], completedAt: 3000},
      ],
      intakes: [
        {id: 'int-1', carrier: 'usps', trackingNumbers: ['9400111899562847192014'], customerName: 'Sam Rivera', status: 'received', updatedAt: 4000},
      ],
      mailHolds: [
        {id: 'hold-1', boxNumber: '104', recipientName: 'Taylor Brooks', shelf: 'B2', status: 'holding', receivedAt: 5000},
      ],
      claims: [
        {id: 'clm-1', claimCode: 'CLM-20261130-001', carrierClaimNumber: 'UPS-77881', carrier: 'ups', trackingNumber: '1Z999AA10123456784', customerName: 'Alex Morgan', reason: 'damaged', status: 'filed', updatedAt: 6000},
      ],
    });
    assert.equal(stats.engine, 'node:sqlite');
    assert.equal(stats.journalMode.toLowerCase(), 'wal');
    assert.equal(stats.totalRecords, 6);

    const exactTracking = idx.search('1Z999AA10123456784');
    assert.equal(exactTracking.length, 2);
    assert.equal(exactTracking[0].code, '1Z999AA10123456784');
    assert.equal(idx.search('CLM-20261130-001')[0].id, 'clm-1');
    assert.equal(idx.search('UPS-77881')[0].id, 'clm-1');

    const byName = idx.search('Morgan');
    assert.ok(byName.length >= 2);

    const byBox = idx.search('104');
    assert.equal(byBox[0].kind, 'mailbox');

    const byReceipt = idx.search('R-20261130-001');
    assert.equal(byReceipt[0].kind, 'sale');

    idx.snapshotTo(snapPath);
    assert.equal(existsSync(snapPath), true);
  } finally {
    idx.close();
    rmSync(dir, {recursive: true, force: true});
  }
});
