import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,writeFileSync,readdirSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';

import {
  discoverBackupTargets,
  isDedicatedBackupEntry,
  normalizeRetentionCount,
  pruneSecondaryBackups
} from '../lib/backup-targets.mjs';
import {buildShipmentHub, buildCarrierManifest} from '../lib/shipment-hub.mjs';
import {
  buildDropoffCommissionReport,
  dropoffCommissionCsv,
  normalizeCommissionRates
} from '../lib/dropoff-commission.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Pillar 1: Native Windows tray launcher, Inno Setup installer, and signing script exist and pass checks', () => {
  for (const filename of ['ToughShip.exe', 'windows/ShipSimple.exe']) {
    const exePath = path.join(root, filename);
    const bytes = readFileSync(exePath);
    assert.ok(bytes.length > 8192, filename);
    assert.equal(bytes.toString('ascii', 0, 2), 'MZ', filename);
    if (process.platform === 'win32') {
      execFileSync(exePath, ['--check'], {stdio: 'pipe', timeout: 5000});
    }
  }

  const csSource = readFileSync(path.join(root, 'windows', 'native-tray', 'ShipSimpleTray.cs'), 'utf8');
  assert.ok(csSource.includes('Local\\\\ShipSimple-Counter-Tray-'), 'Single-instance mutex present');
  assert.ok(csSource.includes('Start with Windows'), 'Windows startup toggle present');
  assert.ok(csSource.includes('/api/health'), 'Live health check polling present');

  const iss = readFileSync(path.join(root, 'windows', 'installer', 'ShipSimple.iss'), 'utf8');
  assert.match(iss, /^DefaultDirName=\{localappdata\}\\Programs\\ToughShip\s*$/m);
  assert.match(iss, /^#define AppExeName "ToughShip\.exe"\s*$/m);
  assert.match(iss, /^Source: "\.\.\\\.\.\\ToughShip\.exe"; DestDir: "\{app\}"/m);
  const shortcuts = [...iss.matchAll(/^Name: "\{(group|autodesktop)\}\\ToughShip Counter"; Filename: "([^"]+)"/gm)];
  assert.deepEqual(Object.fromEntries(shortcuts.map(([, location, target]) => [location, target])), {
    group: '{app}\\{#AppExeName}',
    autodesktop: '{app}\\{#AppExeName}'
  });

  // Both command files also support an existing installation with the legacy tray name.
  for (const filename of ['Start ToughShip.cmd', 'Start ShipSimple.cmd']) {
    const launcher = readFileSync(path.join(root, filename), 'utf8');
    const choices = [...launcher.matchAll(/^if exist "%SHIPSIMPLE_ROOT%([^"]+\.exe)" \(/gim)];
    assert.deepEqual(choices.map(match => match[1]), ['ToughShip.exe', 'windows\\ShipSimple.exe']);
  }

  const signScript = readFileSync(path.join(root, 'scripts', 'release', 'sign-windows-release.ps1'), 'utf8');
  assert.ok(signScript.includes('Get-AuthenticodeSignature'));
  assert.ok(signScript.includes('TrustedSigningMetadata'));
});

test('Pillar 2: Backup target discovery, sidecar entry matching, and safe retention pruning', async () => {
  assert.equal(isDedicatedBackupEntry('ShipSimple-2026-11-29T12-00-00-000Z-11111111-1111-4111-8111-111111111111.shipbackup'), true);
  assert.equal(isDedicatedBackupEntry('ShipSimple-2026-11-29T12-00-00-000Z-11111111-1111-4111-8111-111111111111.shipbackup.sha256'), true);
  assert.equal(isDedicatedBackupEntry('notes.txt'), false);

  assert.equal(normalizeRetentionCount(30), 30);
  assert.equal(normalizeRetentionCount(0), 0);
  assert.equal(normalizeRetentionCount(2), 5);
  assert.equal(normalizeRetentionCount(999), 365);

  const targets = discoverBackupTargets({
    platform: 'win32',
    env: { USERPROFILE: 'C:\\Users\\Clerk', OneDrive: 'C:\\Users\\Clerk\\OneDrive' },
    exists: p => p.includes('OneDrive') || p.includes('Dropbox'),
    probeDrives: () => [{ Name: 'E:\\', Label: 'STORE_USB', FreeGB: 58.4 }],
    primaryFolder: 'C:\\Users\\Clerk\\AppData\\Local\\ShipSimple Backups'
  });
  assert.ok(targets.some(t => t.kind === 'usb' && t.path.startsWith('E:')));
  assert.ok(targets.some(t => t.id === 'onedrive' && t.path.includes('OneDrive')));

  const tmp = mkdtempSync(path.join(os.tmpdir(), 'ss-prune-'));
  try {
    const names = [];
    for (let i = 1; i <= 8; i++) {
      const name = `ShipSimple-2026-11-0${i}T12-00-00-000Z-00000000-0000-4000-8000-00000000000${i}.shipbackup`;
      names.push(name);
      writeFileSync(path.join(tmp, name), 'encrypted-data');
      writeFileSync(path.join(tmp, `${name}.sha256`), `deadbeef  ${name}\n`);
    }
    writeFileSync(path.join(tmp, 'unrelated.txt'), 'keep me');

    const result = await pruneSecondaryBackups({
      folder: tmp,
      keepCount: 5,
      protectedFilename: names[0] // oldest file explicitly protected
    });
    assert.equal(result.pruned.length, 2, 'Prunes oldest non-protected files down to keepCount + protected');
    const remaining = readdirSync(tmp);
    assert.ok(remaining.includes(names[0]), 'Protected filename must never be pruned');
    assert.ok(remaining.includes(names[7]), 'Newest backup retained');
    assert.ok(remaining.includes('unrelated.txt'), 'Non-ShipSimple files are never touched');
    assert.ok(!remaining.includes(names[1]), 'Oldest unprotected backup pruned');
    assert.ok(!remaining.includes(`${names[1]}.sha256`), 'Matching .sha256 sidecar pruned alongside backup');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('Pillar 3A: Shipment Hub surfaces live carrier tracking statuses, exception alerts, and End-of-Day Carrier Manifest', () => {
  const now = Date.now();
  const shipments = [
    {
      id: '11111111-1111-4111-8111-111111111111',
      status: 'purchased',
      carrier: 'ups',
      serviceName: 'UPS Ground',
      customerName: 'Alice Carter',
      recipientName: 'Bob Lane',
      destinationCity: 'Seattle',
      destinationState: 'WA',
      destinationPostalCode: '98101',
      packageCount: 2,
      packages: [
        { sequenceNumber: 1, trackingNumber: '1Z999AA10123456784', weightOz: 48 },
        { sequenceNumber: 2, trackingNumber: '1Z999AA10123456785', weightOz: 32 }
      ],
      printStatus: 'queued',
      physicalLabelConfirmed: true,
      customerPriceCents: 2450,
      createdAt: now - 3600000,
      updatedAt: now - 1800000,
      tracking: {
        status: 'exception',
        statusDetail: 'Weather delay in transit',
        currentIssueCount: 1,
        allBoxesDelivered: false,
        observedAt: now - 600000,
        boxes: [{ sequenceNumber: 1, trackingNumber: '1Z999AA10123456784', status: 'exception', statusDetail: 'Weather delay in transit' }]
      }
    },
    {
      id: '22222222-2222-4222-8222-222222222222',
      status: 'purchased',
      carrier: 'fedex',
      serviceName: 'FedEx 2Day',
      customerName: 'Diego Morales',
      recipientName: 'Eva Park',
      destinationCity: 'Austin',
      destinationState: 'TX',
      destinationPostalCode: '78701',
      packageCount: 1,
      packages: [{ sequenceNumber: 1, trackingNumber: '794644790138', weightOz: 16 }],
      printStatus: 'queued',
      physicalLabelConfirmed: true,
      customerPriceCents: 3100,
      createdAt: now - 7200000,
      updatedAt: now - 1200000,
      tracking: {
        status: 'in_transit',
        statusDetail: 'Departed Memphis hub',
        currentIssueCount: 0,
        allBoxesDelivered: false,
        observedAt: now - 300000
      }
    }
  ];

  const operations = {
    intakes: [
      {
        id: '33333333-3333-4333-8333-333333333333',
        type: 'shipping',
        status: 'labeled',
        carrier: 'ups',
        customerName: 'Alice Carter',
        shipmentId: shipments[0].id,
        packageCount: 2,
        trackingNumbers: ['1Z999AA10123456784', '1Z999AA10123456785'],
        createdAt: now - 3500000,
        updatedAt: now - 1700000
      },
      {
        id: '44444444-4444-4444-8444-444444444444',
        type: 'shipping',
        status: 'labeled',
        carrier: 'fedex',
        customerName: 'Diego Morales',
        shipmentId: shipments[1].id,
        packageCount: 1,
        trackingNumbers: ['794644790138'],
        createdAt: now - 7100000,
        updatedAt: now - 1100000
      }
    ],
    pickups: []
  };

  const hub = buildShipmentHub({ operations, shipments, now, stageGroup: 'active' });
  assert.equal(hub.summary.tracking.tracked, 2);
  assert.equal(hub.summary.tracking.exceptions, 1);
  assert.equal(hub.summary.tracking.inTransit, 1);

  const exceptionsOnly = buildShipmentHub({ operations, shipments, now, stageGroup: 'exceptions' });
  assert.equal(exceptionsOnly.records.length, 1);
  assert.equal(exceptionsOnly.records[0].trackingException, true);
  assert.equal(exceptionsOnly.records[0].trackingStatusLabel, 'Exception / Delay');

  const manifest = buildCarrierManifest({
    records: hub.records,
    businessName: 'Oak Street Pack & Ship',
    staffName: 'Sam',
    generatedAt: now
  });
  assert.equal(manifest.format, 'shipsimple-carrier-manifest-v1');
  assert.equal(manifest.totalShipments, 2);
  assert.equal(manifest.totalBoxes, 3);
  assert.equal(manifest.groups.length, 2);
  assert.equal(manifest.groups[0].carrier, 'ups');
  assert.equal(manifest.groups[0].boxCount, 2);
  assert.equal(manifest.groups[1].carrier, 'fedex');
  assert.equal(manifest.groups[1].boxCount, 1);
});

test('Pillar 3B: Drop-Off Commission Reconciliation calculates payouts and formula-safe CSV', () => {
  const rates = normalizeCommissionRates({ ups: 125, fedex: 100, usps: 50, dhl: 150 });
  assert.equal(rates.ups, 125);
  assert.equal(rates.dhl, 150);

  const report = buildDropoffCommissionReport({
    from: '2026-11-01',
    to: '2026-11-30',
    ratesCents: rates,
    timeZone: 'America/Los_Angeles',
    intakes: [
      { id: '1', type: 'dropoff', carrier: 'ups', packageCount: 4, status: 'handed_over', createdAt: '2026-11-10T18:00:00Z' },
      { id: '2', type: 'return', carrier: 'ups', packageCount: 2, status: 'ready', createdAt: '2026-11-10T19:00:00Z' },
      { id: '3', type: 'dropoff', carrier: 'fedex', packageCount: 3, status: 'handed_over', createdAt: '2026-11-12T20:00:00Z' },
      { id: '4', type: 'dropoff', carrier: 'ups', packageCount: 5, status: 'cancelled', createdAt: '2026-11-12T21:00:00Z' }, // ignored
      { id: '5', type: 'dropoff', carrier: 'usps', packageCount: 2, status: 'handed_over', createdAt: '2026-10-15T20:00:00Z' } // outside range
    ]
  });

  assert.equal(report.summary.totalPackages, 9);
  assert.equal(report.summary.totalDropoffPackages, 7);
  assert.equal(report.summary.totalReturnPackages, 2);
  assert.equal(report.summary.totalHandedOverPackages, 7);
  assert.equal(report.summary.totalInStorePackages, 2);
  // UPS: 6 * $1.25 = $7.50 (750), FedEx: 3 * $1.00 = $3.00 (300) => $10.50 (1050)
  assert.equal(report.summary.totalEstimatedPayoutCents, 1050);

  const csv = dropoffCommissionCsv(report);
  assert.ok(csv.includes('Carrier,Program,Drop-off Visits'));
  assert.ok(csv.includes('UPS,UPS Access Point / Authorized Drop-Off,1,4,1,2,6,4,2,1.25,7.50'));
  assert.ok(csv.includes('TOTAL,2026-11-01 to 2026-11-30,,7,,2,9,7,2,,10.50'));
});

test('Pillar 3B: Customer Address Confirmation & Signature Display maintains strict CSP and balanced CSS', () => {
  const html = readFileSync(path.join(root, 'dist', 'customer-display.html'), 'utf8');
  assert.ok(html.includes("connect-src 'none'"), 'Customer display keeps strict offline connect-src none CSP');
  assert.ok(html.includes('id="display-confirm"'));
  assert.ok(html.includes('id="display-signature"'));
  assert.ok(html.includes('id="confirm-approve"'));

  const js = readFileSync(path.join(root, 'dist', 'customer-display.mjs'), 'utf8');
  assert.ok(js.includes('shipsimple-display-v1'));
  assert.ok(js.includes('shipsimple-display-address-confirm-v1'));
  assert.ok(js.includes('shipsimple-display-address-confirmed-v1'));

  for (const rel of ['dist/customer-display.css', 'dist/shipment-hub-ui.css', 'dist/ui-consistency.css']) {
    const css = readFileSync(path.join(root, rel), 'utf8');
    const opens = (css.match(/\{/g) || []).length;
    const closes = (css.match(/\}/g) || []).length;
    assert.equal(opens, closes, `${rel} should have balanced CSS braces`);
  }
});
