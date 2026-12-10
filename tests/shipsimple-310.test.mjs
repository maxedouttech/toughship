import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {runInNewContext} from 'node:vm';

import {classifyBarcode, parseCarrier2dBarcode} from '../dist/scan-router-core.mjs';
import {calculateSplitTender} from '../dist/register-split-tender-core.mjs';
import {buildCarrierInvoiceAudit, carrierAuditToCsv} from '../lib/carrier-audit-core.mjs';
import {createKioskQueueApi} from '../lib/kiosk-queue.mjs';
import {createIsolatedLanKioskServer} from '../lib/kiosk-lan-server.mjs';
import {createPrinterRoutingApi} from '../lib/printer-routing.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createSecurity} from '../lib/security.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('3.1 2D PDF417 carrier label parser extracts UPS and FedEx tracking, carrier, and ZIP', () => {
  const ups2d = '[)>\x1e01\x1d9698101\x1d840\x1d003\x1d1Z999AA10123456784\x1dUPSN\x1d123456\x1d';
  const parsedUps = parseCarrier2dBarcode(ups2d);
  assert.equal(parsedUps.kind, 'tracking');
  assert.equal(parsedUps.carrier, 'ups');
  assert.equal(parsedUps.normalized, '1Z999AA10123456784');
  assert.equal(parsedUps.format, 'pdf417_2d');

  const fedex2d = '[)>\x1e01\x1d0295354\x1d840\x1d01\x1d794644790138\x1dFDE\x1d95354\x1d';
  const parsedFdx = classifyBarcode(fedex2d);
  assert.equal(parsedFdx.kind, 'tracking');
  assert.equal(parsedFdx.carrier, 'fedex');
  assert.equal(parsedFdx.normalized, '794644790138');
  assert.equal(parsedFdx.postalCode, '95354');
});

test('3.1 Carrier Invoice Audit matches saved shipments, flags DIM/AHS/Residential leaks, and exports formula-safe CSV', () => {
  const csv = [
    'Tracking Number,Net Charge Amount,Original Weight,Billed Weight,Charge Description',
    '1Z999AA10123456784,$24.50,4,10,"Dimensional Weight Adjustment, Residential"',
    '1Z999AA10123456784,$4.25,4,10,Residential Delivery Surcharge',
    '794644790138,$42.00,12,18,Additional Handling Surcharge',
    '9400111899562847192014,$8.10,2,2,=cmd|injection',
  ].join('\r\n');

  const shipments = [
    {id: 's1', carrier: 'ups', trackingNumber: '1Z999AA10123456784', recipient: {name: 'Alex Morgan'}, carrierCostCents: 1600, customerTotalCents: 2400},
    {id: 's2', carrier: 'fedex', trackingNumber: '794644790138', recipient: {name: 'Sam Rivera'}, carrierCostCents: 2500, customerTotalCents: 3600},
  ];

  const report = buildCarrierInvoiceAudit({csvText: csv, shipments, businessName: 'Maple & Main'});
  assert.equal(report.summary.uniqueShipments, 3);
  assert.equal(report.summary.matchedCount, 2);
  assert.equal(report.summary.unmatchedCount, 1);
  assert.equal(report.summary.lossCount, 2);
  assert.equal(report.summary.flagCounts.DIM_REBILL, 2);
  assert.equal(report.summary.flagCounts.RESIDENTIAL, 1);
  assert.equal(report.summary.flagCounts.ADDITIONAL_HANDLING, 1);

  const upsRow = report.items.find(r => r.tracking === '1Z999AA10123456784');
  assert.equal(upsRow.actualBilledCents, 2875);
  assert.equal(upsRow.varianceCents, 1275);
  assert.equal(upsRow.realizedProfitCents, -475);
  assert.ok(upsRow.flags.includes('MARGIN_LOSS'));

  const outCsv = carrierAuditToCsv(report);
  assert.ok(outCsv.includes("'=cmd|injection"), 'Formula injection must be neutralized');
});

test('3.1 Isolated LAN Kiosk Server serves kiosk routes and strictly blocks all main-app routes with 404', async () => {
  const queue = createKioskQueueApi();
  const lan = createIsolatedLanKioskServer({
    kioskQueue: queue,
    getStoreInfo: () => ({businessName: 'Maple & Main Demo', city: 'Modesto', state: 'CA'}),
  });
  const started = await lan.start({port: 0, host: '127.0.0.1'});
  assert.equal(started.enabled, true);
  assert.ok(started.port > 0);

  try {
    const base = `http://127.0.0.1:${started.port}`;
    const infoRes = await fetch(base + '/api/kiosk/info');
    assert.equal(infoRes.status, 200);
    const info = await infoRes.json();
    assert.equal(info.businessName, 'Maple & Main Demo');
    assert.equal(info.lanIsolated, true);

    const submitRes = await fetch(base + '/api/kiosk/submit', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        senderName: 'Walk-In Customer',
        recipientName: 'Jane Doe',
        street1: '500 Oak Ave',
        city: 'Austin',
        state: 'TX',
        postalCode: '78701',
        country: 'US',
      }),
    });
    assert.equal(submitRes.status, 201);
    const ticket = await submitRes.json();
    assert.match(ticket.ticket, /^K-\d{4}$/);
    assert.equal(queue.list().length, 1);

    // Strictly verify zero access to store APIs or counter index
    for (const forbidden of ['/index.html', '/api/settings', '/api/register/carts', '/api/kiosk/queue', '/api/shipments',
      '/lifecycle-client.mjs', '/release-client.mjs', '/api/lifecycle/client']) {
      const blocked = await fetch(base + forbidden);
      assert.equal(blocked.status, 404, `LAN kiosk must block ${forbidden}`);
    }
  } finally {
    await lan.stop();
  }
});

test('LAN check-in needs no register modules, submits once and clears private details only on success', async () => {
  const queue = createKioskQueueApi();
  const lan = createIsolatedLanKioskServer({kioskQueue: queue});
  const {port} = await lan.start({port: 0, host: '127.0.0.1'});
  const base = 'http://127.0.0.1:' + port;
  try {
    const html = await (await fetch(base + '/')).text();
    const script = await (await fetch(base + '/kiosk.mjs')).text();
    const fields = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => [id, {
      value: '', focus() {}, addEventListener(type, action) { this[type] = action; }
    }]));
    const get = id => fields.get(id);
    const form = get('kiosk-form');
    form.reset = () => { for (const field of fields.values()) field.value = ''; };
    const calls = [];
    // Execute the served LAN script without supplying any desktop imports or credentials.
    runInNewContext(script, {
      document: {getElementById: get, querySelector: () => null},
      fetch: (url, init) => {
        calls.push(url);
        assert.ok(['/api/kiosk/info', '/api/kiosk/submit'].includes(url));
        return fetch(base + url, init);
      },
    });
    const submit = () => form.submit({preventDefault() {}});
    get('k-sender-name').value = 'Synthetic sender';
    await submit();
    assert.equal(get('kiosk-error').hidden, false);
    assert.equal(get('k-sender-name').value, 'Synthetic sender');
    assert.equal(get('k-submit').disabled, false);
    assert.equal(queue.list().length, 0);
    for (const [key, value] of Object.entries({name: 'Recipient', street1: '1 Main St', city: 'Austin',
      state: 'TX', postal: '78701', country: 'US'})) get('k-rec-' + key).value = value;
    const first = submit();
    assert.equal(get('k-submit').disabled, true);
    await Promise.all([first, submit()]);
    assert.deepEqual(calls, ['/api/kiosk/info', '/api/kiosk/submit', '/api/kiosk/submit']);
    assert.equal(queue.list().length, 1);
    assert.equal(get('kiosk-ticket-code').textContent, queue.list()[0].ticket);
    assert.equal(get('kiosk-success-card').hidden, false);
    assert.equal(get('k-sender-name').value, '');
    assert.equal(get('k-rec-street1').value, '');
    get('k-another').click();
    assert.equal(get('kiosk-ticket-code').textContent, '');
    assert.equal(get('kiosk-form-card').hidden, false);
  } finally {
    await lan.stop();
  }
});

test('3.1 Auto-Print 80mm Receipt prints authoritative saved sale and kicks drawer when auto-kick is enabled', async () => {
  const store = createMemoryStore({
    settings: {businessName: 'Maple & Main Shipping', origin: {streetLines: ['100 Main St'], city: 'Modesto', state: 'CA', postalCode: '95354'}},
    printerRouting: {receipt80mm: 'EPSON TM-T88VI', autoKickDrawerOnCash: true, cashDrawerPin: 0},
  });
  const security = createSecurity({store});
  const session = {id: 'sess-1', limits: new Map(), managerUnlocked: true};
  const printed = [];
  const saleId = '31111111-1111-4111-8111-111111111111';
  let originalFooter = 'Original shop footer';
  let onDiscovery = () => {};
  const api = createPrinterRoutingApi({
    store,
    security,
    getRegisterStore: async () => ({
      read: () => ({
        catalog: {items: []}, settings: {},
        sales: {
          [saleId]: {
            id: saleId, status: 'paid', payment: {status: 'paid'},
            business: {name: 'Original shop', address: {}, receiptFooter: originalFooter},
            actor: {name: 'Original cashier'}, stationName: 'West counter',
            receiptNumber: 'R-3100',
            createdAt: Date.now(),
            subtotalCents: 1000,
            taxCents: 80,
            totalCents: 1080,
            changeCents: 920,
            tenders: [{method: 'cash', amountCents: 2000}],
            lines: [{name: '12x12 Box', quantity: 2, subtotalCents: 1000}],
          },
        },
      }),
    }),
    listPrintersImpl: async () => { onDiscovery(); return [{name: 'EPSON TM-T88VI'}]; },
    sendRawImpl: async req => {
      printed.push(req);
      return {status: 'queued', windowsJobId: 42, printerName: req.printerName};
    },
  });

  let statusCode = 0;
  let bodyText = '';
  const fakeRes = {
    writeHead(code) { statusCode = code; },
    end(txt) { bodyText = txt; },
  };
  const url = new URL('http://127.0.0.1/api/printer-routing/print-sale');
  await api.handle({method: 'POST'}, fakeRes, url, session, {saleId, autoOnly: true});
  assert.equal(statusCode, 200);
  const parsed = JSON.parse(bodyText);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.kickedDrawer, true);
  assert.equal(printed.length, 1);
  assert.equal(printed[0].printerName, 'EPSON TM-T88VI');
  const rawBuf = Buffer.from(printed[0].dataBase64, 'base64');
  assert.ok(rawBuf.toString('latin1').includes('R-3100'));
  assert.deepEqual([...rawBuf.subarray(-5)], [0x1b, 0x70, 0x00, 0x19, 0xfa]);
  for (const input of [{saleId}, {saleId: 'R-3100', kickDrawer: true}]) {
    await api.handle({method: 'POST'}, fakeRes, url, session, input);
    assert.equal(JSON.parse(bodyText).kickedDrawer, false);
    const raw = Buffer.from(printed.at(-1).dataBase64, 'base64');
    assert.equal(raw.includes(Buffer.from([0x1b, 0x70])), false);
    const text = raw.toString('latin1');
    for (const expected of ['Original shop', 'Original shop footer', 'Original cashier', 'West counter', 'R-3100', '$9.20']) {
      assert.ok(text.includes(expected), expected);
    }
    assert.equal(text.includes('Maple & Main'), false);
  }
  assert.equal(printed.length, 3);
  const remote = {...session, stationId: '00000000-0000-4000-8000-000000000002', sharedStore: true};
  await api.handle({method: 'POST'}, fakeRes, url, remote, {saleId, autoOnly: true});
  assert.deepEqual(JSON.parse(bodyText), {skipped: true, reason: 'use_local_print_window'});
  await assert.rejects(api.handle({method: 'POST'}, fakeRes, url, remote, {saleId}), {code:'USE_LOCAL_PRINT_WINDOW'});
  await assert.rejects(api.handle({method: 'POST'}, fakeRes, new URL('kick-drawer',url), remote, {}), {code:'USE_LOCAL_PRINT_WINDOW'});
  let employee = 'Employee A';
  session.counterPermissionCheckNow = () => ({kind:'staff',authenticated:true,staffId:employee,name:employee,role:'cashier'});
  onDiscovery = () => { employee = 'Employee B'; };
  await assert.rejects(api.handle({method: 'POST'}, fakeRes, url, session, {saleId}), {code:'STAFF_SIGN_IN_CHANGED'});
  assert.equal(printed.length, 3);
  originalFooter = '';
  await api.handle({method:'POST'}, fakeRes, url, session, {saleId});
  const blankFooter = Buffer.from(printed.at(-1).dataBase64, 'base64').toString('latin1');
  assert.equal(blankFooter.includes('Thank you'), false);
  assert.equal(blankFooter.includes('Original shop footer'), false);
});

test('3.1 Split-Tender calculator computes exact remaining card balance and CSS stays balanced/print-safe', () => {
  const split = calculateSplitTender({totalCents: 4785, cashCents: 2000, secondMethod: 'card'});
  assert.equal(split.valid, true);
  assert.equal(split.remainingCents, 2785);
  assert.ok(split.summary.includes('$20.00') && split.summary.includes('$27.85'));

  const fullCash = calculateSplitTender({totalCents: 2000, cashCents: 2500});
  assert.equal(fullCash.valid, false);
  assert.equal(fullCash.changeCents, 500);

  const css = readFileSync(path.join(root, 'dist/carrier-audit-ui.css'), 'utf8');
  let depth = 0;
  for (const ch of css) {
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    assert.ok(depth >= 0);
  }
  assert.equal(depth, 0);
  assert.ok(css.includes('data-printing-carrier-audit="true"'));
  assert.ok(css.includes('::backdrop'));
});
