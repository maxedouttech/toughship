import assert from 'node:assert/strict';
import test from 'node:test';
import {easyPostApiFixture} from './easypost-fixture.mjs';

const root = '/api/reports';
const invoice = {csvText: 'Tracking Number,Amount\n123456789012,12.34'};

test('owner report routes preserve filters, downloadable files and validation responses', async t => {
  const {request} = await easyPostApiFixture(t);
  async function ok(path, payload) {
    const {status, body} = await request(root + path, payload);
    assert.equal(status, 200, JSON.stringify(body));
    return body;
  }

  const range = 'from=2099-01-01&to=2099-01-02';
  const margin = await ok('/margin?' + range + '&format=csv');
  assert.deepEqual(Object.keys(margin).sort(), ['csv', 'filename']);
  assert.equal(margin.filename, 'ShipSimple-gross-margin-2099-01-01-to-2099-01-02.csv');
  assert.match(margin.csv, /recorded_cogs_usd/);
  const invalid = await request(root + '/margin?from=invalid');
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.code, 'MARGIN_INVALID_DATE');

  const dropoff = await ok('/dropoff-commission?' + range + '&rate_ups=42');
  assert.equal(dropoff.ratesCents.ups, 42);
  const dropoffFile = await ok('/dropoff-commission?' + range + '&format=csv');
  assert.equal(dropoffFile.filename, 'shipsimple-dropoff-commissions-2099-01-01-to-2099-01-02.csv');
  assert.equal(typeof dropoffFile.csv, 'string');

  const renewals = await ok('/cmra-renewal-hub?daysAhead=45&graceDays=2&lateFeeCents=725');
  assert.deepEqual(renewals.renewals.batch.options, {daysAhead: 45, graceDays: 2, lateFeeCents: 725});
  const analytics = await ok('/analytics?days=7');
  assert.equal(analytics.windowDays, 7);
  const analyticsFile = await ok('/analytics?days=7&format=csv');
  assert.equal(analyticsFile.filename, 'shipsimple-analytics-7d-2099-01-02.csv');
  assert.equal(typeof analyticsFile.csv, 'string');

  const audit = await ok('/carrier-audit', invoice);
  assert.equal(audit.report.summary.totalActualBilledCents, 1234);
  assert.equal(audit.filename, 'shipsimple-carrier-audit-2099-01-02.csv');
  assert.equal(typeof audit.csv, 'string');

  assert.equal((await request('/api/lock', {})).status, 200);
  for (const path of ['/margin', '/dropoff-commission', '/cmra-renewal-hub', '/analytics', '/carrier-audit']) {
    const result = await request(root + path, path === '/carrier-audit' ? invoice : undefined);
    assert.equal(result.status, 401, path);
  }
});

test('a carrier audit stops if the owner locks the register while its shipment list loads', async t => {
  const {request, shipmentStore} = await easyPostApiFixture(t);
  const entered = Promise.withResolvers();
  const resume = Promise.withResolvers();
  const listAll = shipmentStore.listAll.bind(shipmentStore);
  shipmentStore.listAll = async () => {
    entered.resolve();
    await resume.promise;
    return listAll();
  };

  const reading = request(root + '/carrier-audit', invoice);
  try {
    await Promise.race([
      entered.promise,
      reading.then(({status}) => assert.fail(`Audit returned ${status} before reading shipments`))
    ]);
    assert.equal((await request('/api/lock', {})).status, 200);
  } finally {
    resume.resolve();
  }
  const {status, body} = await reading;
  assert.equal(status, 401);
  assert.equal(body.report, undefined);
  assert.equal(body.csv, undefined);
});
