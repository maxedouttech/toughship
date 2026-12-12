import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {COUNTER_ICON_NAMES} from '../dist/counter-icons.mjs';
import {closingScope, evaluateClosingChecklist, isSameLocalDay} from '../dist/closing-checklist-core.mjs';
import {loadClosingSnapshot} from '../dist/closing-checklist-ui.mjs';
import {buildPackageBoard} from '../lib/package-board.mjs';
import {createOperationsStore} from '../lib/operations.mjs';
import {buildRepeatShipmentDraft, describeHeldDraft} from '../dist/repeat-shipment-core.mjs';
import {addServiceToRegisterCart} from '../dist/shredding-scale-ui.mjs';

test('3.5 Guided End-of-Day Closing Checklist evaluates live store counts and reaches 5/5 when all checks pass', () => {
  const validIcons = new Set(COUNTER_ICON_NAMES);
  const nowMs = new Date(2026, 11, 1, 17, 45).getTime();

  // Mid-day / unfinished state
  const busy = evaluateClosingChecklist({
    nowMs,
    openCartsCount: 2,
    tillOpen: true,
    packageSummary: {readyForCarrierBoxes: 3, needsWorkBoxes: 1, unconfirmedLabelGroups: 0},
    lastBackupAt: nowMs - 36 * 60 * 60 * 1000,
    backupConfigured: true,
    checkedManualIds: [],
  });
  assert.equal(busy.totalCount, 5);
  assert.equal(busy.readyCount, 0);
  assert.equal(busy.allReady, false);
  assert.equal(busy.steps[0].status, 'attention');
  assert.match(busy.steps[0].badge, /4 waiting/i);
  assert.equal(busy.steps[1].status, 'attention');
  assert.equal(busy.steps[2].status, 'attention');
  assert.equal(busy.steps[4].status, 'attention');
  for (const step of busy.steps) {
    assert.ok(validIcons.has(step.iconName), `Closing checklist icon "${step.iconName}" must be valid`);
  }

  // All 5 complete state
  const done = evaluateClosingChecklist({
    nowMs,
    openCartsCount: 0,
    tillOpen: false,
    packageSummary: buildPackageBoard().summary,
    lastBackupAt: nowMs - 15 * 60 * 1000,
    backupConfigured: true,
    checkedManualIds: ['z_report'],
  });
  assert.equal(done.readyCount, 5);
  assert.equal(done.allReady, true);
  // An inactive drawer could be unopened or previously closed. Neither proves a count.
  const drawer = done.steps.find(step => step.id === 'cash_drawer');
  assert.doesNotMatch(drawer.detail, /already counted/i);
  assert.equal(drawer.actionId, 'open-till');
  assert.equal(evaluateClosingChecklist({tillOpen: null}).steps[2].status, 'manual');
  assert.equal(isSameLocalDay(nowMs - 15 * 60 * 1000, nowMs), true);
  assert.equal(isSameLocalDay(nowMs - 48 * 60 * 60 * 1000, nowMs), false);
});

test('closing uses the store day for backup timestamps and scopes manual checks to a register and mode', () => {
  const timeZone = 'America/Los_Angeles';
  const state = {station: {id:'A'}, settings:{origin:{timeZone}}};
  const nowMs = Date.parse('2026-12-12T01:00:00Z');
  const scope = closingScope(state, nowMs);
  assert.equal(scope.day, '2026-12-11');
  assert.notEqual(scope.key, closingScope({...state,station:{id:'B'}},nowMs).key);
  assert.notEqual(scope.key, closingScope({...state,practice:{id:'P'}},nowMs).key);
  assert.equal(closingScope(state, Date.parse('2026-12-12T08:00:00Z')).day, '2026-12-12');
  const backup = lastBackupAt => evaluateClosingChecklist({timeZone,nowMs,lastBackupAt}).steps[4];
  assert.equal(backup(Date.parse('2026-12-11T23:00:00Z')).status, 'ready');
  assert.equal(backup(Date.parse('2026-12-11T07:59:59Z')).status, 'attention');
  assert.equal(backup(nowMs + 60000).status, 'attention');
  assert.equal(isSameLocalDay(Date.parse('2026-03-08T08:30:00Z'),Date.parse('2026-03-09T06:30:00Z'),timeZone),true);
});

test('manual check labels distinguish clerk confirmation from live evidence', async () => {
  const snapshot = await loadClosingSnapshot(async path => path.includes('backups') ? {configured:false,folder:'default'} : {});
  assert.equal(snapshot.backupConfigured,false);
  const checkedManualIds = ['daily_backup','z_report','cash_drawer'];
  const evaluated = evaluateClosingChecklist({...snapshot,checkedManualIds});
  for (const step of evaluated.steps.slice(2)) assert.equal(step.badge,'Checked manually');
  assert.match(evaluated.steps[4].detail,/could not verify/);
  assert.equal(evaluateClosingChecklist({...snapshot,tillOpen:true,checkedManualIds}).steps[2].status,'attention');
});

test('closing uses every physical box across days and keeps unchecked labels separate', async () => {
  const now = Date.now();
  const operations = await createOperationsStore({memory: true, now: () => now - 2 * 86400000});
  for (const suffix of ['FIRST', 'SECOND']) {
    await operations.saveIntake({
      type: 'dropoff', customerName: 'Sample', staff: 'Alex', carrier: 'ups',
      packageCount: 2, trackingNumbers: [suffix + '-A', suffix + '-B'],
    });
  }
  const board = buildPackageBoard({operations: operations.read(), view: 'pickups', limit: 1, now});
  assert.equal(board.records.length, 1);
  assert.equal(board.hasMore, true);
  const snapshot = await loadClosingSnapshot(async path => {
    if (path === '/api/operations/packages?view=pickups&limit=1') return board;
    if (path === '/api/register/carts') return {carts: [{status: 'open', lines: []}, {status: 'open', lines: [{}]}]};
    if (path === '/api/register/state') return {till: {open: false}};
    throw Error('Backup access unavailable');
  });
  const {steps} = evaluateClosingChecklist({...snapshot, checkedManualIds: ['carrier_handoff']});
  assert.equal(steps[0].status, 'attention');
  assert.equal(steps[0].actionId, 'open-pickups');
  assert.match(steps[0].badge, /4 waiting/);
  assert.equal(snapshot.openCartsCount, 1);
  assert.equal(snapshot.tillOpen, false);
  const packageSummary = {...buildPackageBoard().summary, unconfirmedLabelGroups: 1};
  const labels = evaluateClosingChecklist({packageSummary}).steps[0];
  assert.equal(labels.status, 'attention');
  assert.equal(labels.actionId, 'open-labels');
  assert.doesNotMatch(labels.badge, /waiting for carrier/);
});

test('missing, incomplete and malformed closing data cannot clear pickups or unpaid sales', async () => {
  for (const api of [
    async () => { throw Error('Disconnected'); },
    async () => ({}),
    async () => ({carts: [{}], summary: {readyForCarrierBoxes: 0}}),
    async () => ({carts: [null], summary: buildPackageBoard().summary, incompleteShipmentHistory: true}),
  ]) {
    const snapshot = await loadClosingSnapshot(api);
    const result = evaluateClosingChecklist({
      ...snapshot, checkedManualIds: ['carrier_handoff', 'cash_drawer', 'z_report', 'daily_backup'],
    });
    assert.equal(result.allReady, false);
    assert.equal(result.steps[0].status, 'attention');
    assert.equal(result.steps[1].status, 'attention');
    assert.equal(result.steps[0].allowManualCheck, false);
  }
});

test('3.5 Repeat Shipment ("Ship Again") clones addresses, dimensions & contents while stripping old tracking/payments', () => {
  const savedJob = {
    id: '11111111-1111-4111-8111-111111111111',
    trackingNumber: '1Z999AA10123456784',
    paidReceiptId: '22222222-2222-4222-8222-222222222222',
    shipment: {
      sender: {
        name: 'Sarah Jenkins',
        phone: '555-0102',
        address: {streetLines: ['100 Main St'], city: 'Austin', state: 'TX', postalCode: '78701'},
      },
      recipient: {
        name: 'Marcus Lee',
        company: 'Lee Studio',
        phone: '555-0199',
        email: 'marcus@example.com',
        address: {streetLines: ['420 Pine Ave', 'Suite 3B'], city: 'Seattle', state: 'WA', postalCode: '98101', country: 'US'},
      },
      addressType: 'commercial',
      packages: [{weightOz: 42, length: 12, width: 10, height: 8, contents: 'Framed art print', declaredValueCents: 25000, signature: 'signature'}],
    },
  };

  const draft = buildRepeatShipmentDraft(savedJob);
  assert.equal(draft.sender.name, 'Sarah Jenkins');
  assert.equal(draft.recipientContact.name, 'Marcus Lee');
  assert.equal(draft.recipientContact.company, 'Lee Studio');
  assert.equal(draft.fields.destination, '98101');
  assert.equal(draft.fields.destinationStreet, '420 Pine Ave');
  assert.equal(draft.fields.destinationStreet2, 'Suite 3B');
  assert.equal(draft.fields.addressType, 'commercial');
  assert.equal(draft.fields.declaredValue, '250.00');
  assert.equal(draft.fields.signature, 'signature');
  assert.equal(draft.packages.length, 1);
  assert.equal(draft.packages[0].weightLb, '2');
  assert.equal(draft.packages[0].weightOz, '10');
  assert.equal(draft.packages[0].length, '12');
  assert.equal(draft.trackingNumber, undefined);
  assert.equal(draft.paidReceiptId, undefined);
  assert.deepEqual(draft.manualPrices, []);

  assert.equal(describeHeldDraft(draft), 'Sarah Jenkins → Marcus Lee (Seattle, WA)');
  assert.equal(describeHeldDraft({fields: {destination: '90210'}}), 'Package to 90210');
  assert.equal(describeHeldDraft({}), 'Held customer shipment');
});

test('3.5 closing-checklist-ui.css and customer-display.css stay balanced, offline-safe, and print-safe', async () => {
  for (const rel of ['dist/closing-checklist-ui.css', 'dist/customer-display.css']) {
    const css = await fs.readFile(path.resolve(rel), 'utf8');
    const opens = (css.match(/\{/g) || []).length;
    const closes = (css.match(/\}/g) || []).length;
    assert.equal(opens, closes, `${rel} braces must be balanced`);
    assert.ok(!/https?:\/\//i.test(css), `${rel} must be 100% offline`);
  }
  const ccCss = await fs.readFile(path.resolve('dist/closing-checklist-ui.css'), 'utf8');
  assert.ok(ccCss.includes('@media print'), 'Closing checklist must support pure-white print sign-off');
  const displayHtml = await fs.readFile(path.resolve('dist/customer-display.html'), 'utf8');
  assert.ok(displayHtml.includes('id="confirm-hazmat"'), 'Customer display must include hazmat declaration checkbox');
  assert.ok(displayHtml.includes('id="confirm-terms"'), 'Customer display must include shipping terms checkbox');
});

test('3.5.1 addServiceToRegisterCart posts Notary/Shredding to canonical /service endpoint with expectedRevision and requestId', async () => {
  const calls = [];
  const fakeApi = async (url, payload, method = 'POST') => {
    calls.push({url, payload, method});
    if (url === '/api/register/carts' && method === 'POST') {
      assert.ok(payload.requestId, 'Creating cart must send requestId');
      return {cart: {id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', revision: 1, status: 'open', lines: []}};
    }
    if (url === '/api/register/carts/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/service' && method === 'POST') {
      assert.equal(payload.expectedRevision, 1);
      assert.ok(payload.requestId);
      assert.equal(payload.name, 'Notary Public (2 signatures)');
      assert.equal(payload.amountCents, 3000);
      assert.equal(payload.taxCategory, 'services');
      return {cart: {id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', revision: 2, status: 'open', lines: [{name: payload.name, unitPriceCents: 3000}]}};
    }
    throw new Error(`Unexpected API call: ${method} ${url}`);
  };
  const cart = await addServiceToRegisterCart({
    api: fakeApi,
    getActiveCartId: () => null,
    name: 'Notary Public (2 signatures)',
    amountCents: 3000,
  });
  assert.equal(cart.id, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  assert.equal(cart.revision, 2);
  assert.equal(calls.length, 2);
});
