import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {buildShipmentHub, shipmentHubCsv} from '../lib/shipment-hub.mjs';

test('buildShipmentHub unifies intakes, saved shipments, mail holds, and unpaid shipping carts with exact KPIs', () => {
  const now = Date.UTC(2026, 10, 29, 18, 0, 0);
  const DAY = 86400000;
  const shipIdReady = randomUUID();
  const shipIdUnchecked = randomUUID();
  const intakePack = randomUUID();
  const intakeReady = randomUUID();
  const intakeDone = randomUUID();
  const mailHoldOld = randomUUID();
  const cartUnpaid = randomUUID();

  const data = {
    now,
    operations: {
      intakes: [
        {
          id: intakePack,
          type: 'shipping',
          status: 'needs_packing',
          carrier: 'fedex',
          customerName: 'Alice Fragile',
          packageCount: 1,
          trackingNumbers: [],
          createdAt: now - 3600000,
          updatedAt: now - 1800000
        },
        {
          id: intakeReady,
          type: 'shipping',
          status: 'labeled',
          carrier: 'ups',
          shipmentId: shipIdReady,
          customerName: 'Bob Ready',
          packageCount: 2,
          trackingNumbers: ['1Z999AA10123456784', '1Z999AA10123456785'],
          createdAt: now - 7200000,
          updatedAt: now - 900000
        },
        {
          id: intakeDone,
          type: 'dropoff',
          status: 'handed_over',
          carrier: 'usps',
          customerName: 'Clara Dropoff',
          packageCount: 1,
          trackingNumbers: ['9400111899223197428490'],
          createdAt: now - 10800000,
          updatedAt: now - 600000,
          handover: { at: now - 600000, staff: 'Jamie Demo' }
        }
      ],
      pickups: []
    },
    shipments: [
      {
        id: shipIdReady,
        status: 'purchased',
        carrier: 'ups',
        serviceName: 'UPS Ground',
        customerPriceCents: 2450,
        destinationCity: 'Sacramento',
        destinationState: 'CA',
        destinationPostalCode: '95814',
        recipientName: 'Acme Corp',
        packageCount: 2,
        printStatus: 'queued',
        physicalLabelConfirmed: true,
        packages: [
          { sequenceNumber: 1, trackingNumber: '1Z999AA10123456784', weightOz: 32 },
          { sequenceNumber: 2, trackingNumber: '1Z999AA10123456785', weightOz: 48 }
        ],
        createdAt: now - 7200000,
        updatedAt: now - 900000
      },
      {
        id: shipIdUnchecked,
        status: 'purchased',
        carrier: 'fedex',
        serviceName: 'FedEx 2Day',
        customerPriceCents: 3890,
        destinationCity: 'Austin',
        destinationState: 'TX',
        destinationPostalCode: '78701',
        customerName: 'Derek Paid',
        recipientName: 'Elena Receiver',
        packageCount: 1,
        printStatus: 'queued',
        physicalLabelConfirmed: true,
        packages: [{ sequenceNumber: 1, trackingNumber: '794644790138', weightOz: 24 }],
        createdAt: now - 1200000,
        updatedAt: now - 1200000
      }
    ],
    mail: {
      mailboxes: [{ id: 'mb-1', number: '104' }],
      packages: [
        {
          id: mailHoldOld,
          kind: 'mailbox',
          mailboxId: 'mb-1',
          status: 'received',
          carrier: 'ups',
          customerName: 'Frank Holder',
          trackingNumber: '1Z12345E0205271688',
          shelf: 'B2',
          receivedAt: now - 9 * DAY,
          updatedAt: now - 9 * DAY
        }
      ]
    },
    registerCarts: [
      {
        id: cartUnpaid,
        status: 'open',
        customerName: 'Grace Checkout',
        stationName: 'Register 1',
        totalCents: 1925,
        updatedAt: now - 300000,
        lines: [{ kind: 'shipping', carrier: 'fedex', name: 'FedEx Ground Shipment', quantity: 1 }]
      }
    ]
  };

  const active = buildShipmentHub({ ...data, stageGroup: 'active' });
  assert.equal(active.summary.totalRecords, 6);
  assert.equal(active.summary.totalActive, 5);
  assert.equal(active.summary.actionNeeded.total, 3);
  assert.equal(active.summary.actionNeeded.needsPacking, 1);
  assert.equal(active.summary.actionNeeded.unconfirmedLabels, 1);
  assert.equal(active.summary.actionNeeded.unpaidCarts, 1);
  assert.equal(active.summary.readyForCarrier.total, 1);
  assert.equal(active.summary.readyForCarrier.boxes, 2);
  assert.equal(active.summary.readyForCarrier.byCarrier.ups, 2);
  assert.equal(active.summary.customerPickup.total, 1);
  assert.equal(active.summary.customerPickup.agedOver7Days, 1);
  assert.equal(active.summary.completed.total, 1);
  assert.equal(active.summary.completed.todayCount, 1);

  // Priority sorting: action_needed (priority 1) comes before ready_pickup (2) and customer_pickup (3)
  assert.deepEqual(
    active.records.map(r => r.stageGroup),
    ['action_needed', 'action_needed', 'action_needed', 'ready_pickup', 'customer_pickup']
  );

  // Enriched shipment details
  const readyRow = active.records.find(r => r.shipmentId === shipIdReady);
  assert.equal(readyRow.service, 'UPS Ground');
  assert.equal(readyRow.destination, 'Sacramento, CA 95814');
  assert.equal(readyRow.weightLabel, '5 lb');
  assert.equal(readyRow.priceCents, 2450);
  assert.equal(readyRow.nextAction, 'Carrier pickup');

  const checkInRow = active.records.find(r => r.shipmentId === shipIdUnchecked);
  assert.equal(checkInRow.canCheckIn, true);
  assert.equal(checkInRow.nextActionKind, 'check_in');

  // Filtering by carrier and search
  const bySearch = buildShipmentHub({ ...data, stageGroup: 'all', query: 'Austin' });
  assert.equal(bySearch.records.length, 1);
  assert.equal(bySearch.records[0].customerName, 'Derek Paid');

  const byCarrier = buildShipmentHub({ ...data, stageGroup: 'all', carrier: 'usps' });
  assert.equal(byCarrier.records.length, 1);
  assert.equal(byCarrier.records[0].stageGroup, 'completed');

  // Reject invalid filter values
  assert.throws(() => buildShipmentHub({ ...data, stageGroup: 'invalid' }), /valid shipment hub filter/i);
  assert.throws(() => buildShipmentHub({ ...data, carrier: 'invalid' }), /valid shipment hub filter/i);
});

test('shipmentHubCsv neutralizes formula cells and formats values cleanly', () => {
  const csv = shipmentHubCsv([
    {
      stageLabel: 'Needs packing',
      stageGroup: 'action_needed',
      kindLabel: 'Outbound',
      customerName: '=CMD|calc',
      recipientName: 'Jane, Doe',
      destination: 'Modesto, CA 95354',
      carrier: 'ups',
      service: 'UPS Ground',
      packageCount: 2,
      weightLabel: '4 lb',
      priceCents: 1850,
      pieces: [{ sequenceNumber: 1, trackingNumber: '1Z999' }],
      shelf: 'A1',
      reference: '+1234',
      nextAction: 'Pack box',
      updatedAt: Date.UTC(2026, 10, 29, 12, 0, 0)
    }
  ]);
  assert.match(csv, /^Status,Stage,Type,Customer/);
  assert.match(csv, /'=CMD\|calc/);
  assert.match(csv, /"Jane, Doe"/);
  assert.match(csv, /18\.50/);
  assert.match(csv, /'\+1234/);
});

test('shipment-hub-ui.css has balanced braces, print isolation, and zero external URLs', async () => {
  const css = await readFile(new URL('../dist/shipment-hub-ui.css', import.meta.url), 'utf8');
  let depth = 0;
  for (const ch of css) {
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    assert.ok(depth >= 0);
  }
  assert.equal(depth, 0);
  assert.match(css, /@media screen/);
  assert.match(css, /@media print/);
  assert.doesNotMatch(css, /url\(\s*['"]?https?:/i);
});
