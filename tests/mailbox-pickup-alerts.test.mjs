import test from 'node:test';
import assert from 'node:assert/strict';
import {pickupAlertPage, pickupEmailStatus} from '../dist/mailbox-notify-ui.mjs';
import {buildShipmentHub} from '../lib/shipment-hub.mjs';
import {buildPickupAlertMessage} from '../dist/mailbox-notify-core.mjs';

test('manual pickup templates cannot inflate a package age or give premature final notices', () => {
  for (const [ageDays, template, tier] of [
    [0, 'reminder_7d', 'arrival'], [1, 'final_14d', 'arrival'], [6, 'final_14d', 'arrival'],
    [7, 'final_14d', 'reminder_7d'], [13, 'final_14d', 'reminder_7d'],
    [14, 'final_14d', 'final_14d'], [19, 'reminder_7d', 'reminder_7d'],
  ]) {
    const message = buildPickupAlertMessage({ageDays, template});
    assert.equal(message.tier, tier);
    if (tier === 'arrival') assert.doesNotMatch(message.smsText + message.emailBody, /days|final reminder/i);
    if (tier !== 'arrival') assert.ok(message.smsText.includes(ageDays + ' days'));
  }
});

const hold = {stageGroup: 'customer_pickup', inStore: true, customerName: 'Synthetic customer', packageCount: 1};
const dashboard = {settings: {connected: true, sendingEnabled: true}};
const hub = {stageGroup: 'customer_pickup', offset: 0, total: 1, hasMore: false, records: [hold]};

const packages = (count, status, start) => Array.from({length: count}, (_, index) => ({
  id: status + index, status, carrier: 'ups', receivedAt: start + index, trackingNumber: status + index
}));

test('older pickup alerts survive 500 newer completions while conflicting tracking stays excluded', () => {
  const mail = {packages: [...packages(500, 'picked_up', 2000), ...packages(102, 'received', 1000)]};
  const operations = {intakes: [{id: 'drop', carrier: 'ups', packageCount: 1, status: 'labeled',
    trackingNumbers: ['received1'], createdAt: 900, updatedAt: 900}]};
  const options = {mail, operations, stageGroup: 'customer_pickup', limit: 100, now: 4000};
  const first = buildShipmentHub(options);
  const last = buildShipmentHub({...options, offset: 100});
  assert.equal(first.total, 101);
  assert.equal(first.records.length, 100);
  assert.equal(last.hasMore, false);
  assert.equal(last.records[0].sourceId, 'received0');
  assert.ok(!first.records.some(row => row.sourceId === 'received1'));
  assert.equal(last.incompleteCustomerPickup, undefined);
  assert.deepEqual(first.summary, buildShipmentHub({...options, stageGroup: 'all'}).summary);
});

test('more than 500 eligible holds are explicitly marked incomplete in API and alert pages', async () => {
  const data = buildShipmentHub({mail: {packages: packages(501, 'received', 1000)},
    stageGroup: 'customer_pickup', offset: 400, limit: 100, now: 4000});
  assert.equal(data.incompleteCustomerPickup, true);
  assert.equal(data.total, 500);
  const page = await pickupAlertPage(async path => path === '/api/notifications' ? dashboard : data, 400);
  assert.equal(page.incomplete, true);
  assert.equal(page.hasMore, false);
});

test('pickup alerts read the correct hold page and email dashboard without sending anything', async () => {
  const calls = [];
  const api = async (path, payload, method) => {
    calls.push([path, payload, method]);
    return path === '/api/notifications' ? dashboard : {...hub, total: 101, offset: 100};
  };
  const page = await pickupAlertPage(api, 100);
  assert.deepEqual(calls, [
    ['/api/operations/shipment-hub?stageGroup=customer_pickup&limit=100&offset=100', undefined, 'GET'],
    ['/api/notifications', undefined, 'GET'],
  ]);
  assert.deepEqual(page, {records: [hold], total: 101, offset: 100, hasMore: false, email: 'Email connected'});
});

test('an unavailable email service leaves waiting packages usable and does not suggest setup', async () => {
  const page = await pickupAlertPage(async path => {
    if (path === '/api/notifications') throw Error('Unavailable');
    return hub;
  });
  assert.deepEqual(page.records, [hold]);
  assert.equal(page.email, 'Email status unavailable');
  assert.equal(pickupEmailStatus({}), 'Email status unavailable');
  assert.equal(pickupEmailStatus({...dashboard, testOnly: true}), 'Email in test mode');
  assert.equal(pickupEmailStatus({settings: {...dashboard.settings, testOnly: true}}), 'Email in test mode');
  assert.equal(pickupEmailStatus({settings: {connected: false, sendingEnabled: false}}), 'Email not connected');
  assert.equal(pickupEmailStatus({settings: {connected: true, sendingEnabled: false}}), 'Email sending paused');
});

test('missing pages, other shipment stages and packages no longer in custody fail closed', async () => {
  for (const data of [null, {}, {...hub, offset: 100}, {...hub, records: [{...hold, inStore: false}]},
    {...hub, records: [{...hold, stageGroup: 'completed'}]}]) {
    await assert.rejects(pickupAlertPage(async path => path === '/api/notifications' ? dashboard : data),
      /Could not verify/);
  }
  assert.deepEqual((await pickupAlertPage(async () => ({...hub, total: 0, records: []}))).records, []);
});
