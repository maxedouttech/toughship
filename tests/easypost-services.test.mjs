import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  DEFAULT_EASYPOST_SERVICES,
  isEasyPostQuoteEnabled,
  listServicesForCarrier,
  normalizeEasyPostServicesConfig,
  serviceKey,
} from '../dist/easypost-services-core.mjs';
import {createEasyPostServicesStore} from '../lib/easypost-services.mjs';

test('3.6 EasyPost shipping services catalog supports hiding carriers, hiding specific services, and adding custom services', () => {
  assert.ok(DEFAULT_EASYPOST_SERVICES.length >= 25);

  const cfg = normalizeEasyPostServicesConfig({
    hiddenCarriers: ['dhl'],
    hiddenServices: [serviceKey('usps', 'USPS Media Mail'), serviceKey('ups', 'NextDayAirEarlyAM')],
    customServices: [
      {carrier: 'ups', code: 'SurePost', label: 'UPS SurePost'},
      {carrier: 'fedex', code: 'FEDEX_GROUND_ECONOMY', label: 'FedEx Ground Economy'},
    ],
  });

  // Hidden carrier blocked
  assert.equal(isEasyPostQuoteEnabled({carrier: 'dhl', service: 'ExpressWorldwideNonDoc', serviceName: 'DHL Express Worldwide'}, cfg), false);

  // Hidden specific service blocked whether matched by label or EasyPost service code
  assert.equal(isEasyPostQuoteEnabled({carrier: 'usps', service: 'MediaMail', serviceName: 'Media Mail'}, cfg), false);
  assert.equal(isEasyPostQuoteEnabled({carrier: 'ups', service: 'NextDayAirEarlyAM', serviceName: 'Next Day Air Early'}, cfg), false);

  // Enabled services stay visible
  assert.equal(isEasyPostQuoteEnabled({carrier: 'usps', service: 'Priority', serviceName: 'Priority Mail'}, cfg), true);
  assert.equal(isEasyPostQuoteEnabled({carrier: 'ups', service: 'Ground', serviceName: 'UPS Ground'}, cfg), true);

  // Custom & live-discovered services appear in carrier list
  const upsList = listServicesForCarrier('ups', cfg, [
    {carrier: 'ups', service: 'GroundSaver', serviceName: 'UPS Ground Saver'},
  ]);
  assert.ok(upsList.some(s => s.label === 'UPS SurePost' && s.custom === true && s.enabled === true));
  assert.ok(upsList.some(s => s.label === 'UPS Ground Saver' && s.discovered === true && s.enabled === true));
  assert.ok(upsList.some(s => s.label === 'UPS Next Day Air Early' && s.enabled === false));
});

test('3.6 EasyPost services sidecar store persists atomically and survives reload', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'shipsimple-ep-services-'));
  try {
    const store1 = createEasyPostServicesStore({directory: dir});
    const saved = await store1.save({
      hiddenCarriers: ['dhl'],
      hiddenServices: [serviceKey('usps', 'MediaMail')],
      customServices: [{carrier: 'fedex', code: 'FEDEX_GROUND_ECONOMY', label: 'FedEx Ground Economy'}],
    });
    assert.deepEqual(saved.hiddenCarriers, ['dhl']);
    assert.equal(saved.customServices.length, 1);

    const store2 = createEasyPostServicesStore({directory: dir});
    const reopened = await store2.read();
    assert.deepEqual(reopened.hiddenCarriers, ['dhl']);
    assert.deepEqual(reopened.hiddenServices, ['usps:mediamail']);
    assert.equal(reopened.customServices[0].label, 'FedEx Ground Economy');
  } finally {
    await fs.rm(dir, {recursive: true, force: true});
  }
});

test('3.6 easypost-services-ui.css stays balanced, offline-safe, and print-safe', async () => {
  const css = await fs.readFile(path.resolve('dist/easypost-services-ui.css'), 'utf8');
  const opens = (css.match(/\{/g) || []).length;
  const closes = (css.match(/\}/g) || []).length;
  assert.equal(opens, closes, 'CSS braces must be balanced');
  assert.ok(css.includes('@media screen'), 'Screen styles must be inside @media screen');
  assert.ok(css.includes('@media print'), 'Print block must hide manager UI');
  assert.ok(!/https?:\/\//i.test(css), 'CSS must be 100% offline');
});
