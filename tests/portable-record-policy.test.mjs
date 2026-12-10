import test from 'node:test';
import assert from 'node:assert/strict';
import { BUSINESS_SNAPSHOTS, portableEnvelope } from '../lib/portable-records.mjs';
import { CAPACITY_FAMILIES, buildCapacityRegistry } from '../lib/capacity-registry.mjs';
import {
  checkPortableBusinessEnvelope,
  isPortableBusinessRecord,
  validatePortableBusinessEntries,
} from '../lib/backups.mjs';
import { staffPermission, privateOutputPolicy, delegatedStaffTask } from '../lib/staff-permissions.mjs';
import { continuityRequestEffects } from '../lib/business-route-effects.mjs';

// Each snapshot needs a capacity row, a representative API action and an
// independently specified permission. Staff changes have their own owner check.
const routes = {
  claims: ['claims', 'counter'],
  stocktakes: ['stocktakes/post', 'owner'],
  'contents-reviews': ['contents-reviews', 'counter'],
  'carrier-programs': ['carrier-programs', 'owner'],
  commissioning: ['store-trial/result', 'owner'],
  drafts: ['work-drafts/save', 'counter'],
  recovery: ['backups/test-recovery', 'owner'],
  operations: ['operations/intakes', 'counter'],
  returns: ['return-charges/settings', 'owner'],
  mail: ['mail-services/packages', 'counter'],
  staff: ['staff/people', null],
  accounts: ['customer-accounts/customers', 'counter'],
  'retail-tags': ['retail-tag-batches/prepare', 'owner'],
  purchasing: ['inventory-purchasing/orders', 'catalog'],
  designer: ['label-designer/templates', 'owner'],
  'shelf-labels': ['package-shelf-labels/preview', 'counter'],
  closeout: ['carrier-closeout/forms', 'counter'],
  billing: ['carrier-billing/commit', 'owner'],
  notifications: ['notifications/queue', 'counter'],
  'mail-extras': ['mail-services-extras/forwarding', 'counter'],
};

test('every protected snapshot has a route policy, capacity reporting and recovery coverage', () => {
  const rows = buildCapacityRegistry().rows;
  const paths = new Set(BUSINESS_SNAPSHOTS.map((record) => record.path));
  assert.equal(paths.size, BUSINESS_SNAPSHOTS.length);
  assert.deepEqual(BUSINESS_SNAPSHOTS.map((record) => record.id).sort(), Object.keys(routes).sort());

  // Guard the reverse direction too. A newly introduced capacity family
  // must not be omitted silently by either backup or the spare register.
  for (const family of CAPACITY_FAMILIES) {
    if (family.path) assert.ok(isPortableBusinessRecord(family.path), family.id);
  }

  for (const rule of BUSINESS_SNAPSHOTS) {
    const { id, path, format } = rule;
    const [action, permission] = routes[id];
    const url = new URL('/api/' + action, 'http://localhost');
    assert.equal(staffPermission('POST', url), permission, id);
    assert.deepEqual(
      continuityRequestEffects('POST', url.pathname),
      { recordIntent: true, capture: true },
      id
    );
    assert.ok(
      rows.some((row) => row.id === id && row.scope === 'shared-business'),
      id
    );
    if (id !== 'staff') {
      const family = CAPACITY_FAMILIES.find((f) => f.id === id);
      assert.equal(family.path, path);
      if (rule.maxBytes !== undefined) assert.equal(family.byteLimit, rule.maxBytes);
    }
    const envelope = { format, cipher: 'test', ciphertext: '' };
    assert.ok(isPortableBusinessRecord(path), path);
    assert.ok(checkPortableBusinessEnvelope(path, envelope), path);
    assert.throws(() => checkPortableBusinessEnvelope(path, { ...envelope, format: 'unknown' }), {
      code: 'BACKUP_INVALID_DATA',
    });
    assert.throws(
      () => validatePortableBusinessEntries([{ path, envelope, data: { version: -1 } }]),
      { code: 'BACKUP_INVALID_DATA', message: rule.invalid },
      path
    );
  }
});

test('only known portable records are admitted, with the right journal identity and exact version', () => {
  const uuid = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const shipment = 'shipments/' + uuid + '.protected.json';
  const envelope = { format: 'shipsimple-shipment-store-v1', kind: 'record', cipher: 'test', ciphertext: '' };
  assert.ok(checkPortableBusinessEnvelope(shipment, envelope));
  assert.throws(() => checkPortableBusinessEnvelope('shipments/index.protected.json', envelope), {
    code: 'BACKUP_INVALID_DATA',
  });
  for (const path of [
    null,
    undefined,
    ['claims/state.protected.json'],
    {},
    '',
    'other/state.protected.json',
    'claims/../claims/state.protected.json',
    'claims/state.protected.json.old',
    'shipments/bad.protected.json',
    'register/checkpoint-parts/' + uuid + '.protected.json',
  ]) {
    assert.equal(isPortableBusinessRecord(path), false);
    assert.throws(() => checkPortableBusinessEnvelope(path, envelope), { code: 'BACKUP_INVALID_DATA' });
  }
  const checkpoint = 'register/checkpoint.protected.json';
  const versions = portableEnvelope(checkpoint).formats;
  assert.equal(versions.length, 3);
  for (const format of versions)
    assert.ok(checkPortableBusinessEnvelope(checkpoint, { ...envelope, format }));
  versions.push('bogus');
  assert.throws(() => checkPortableBusinessEnvelope(checkpoint, { ...envelope, format: 'bogus' }), {
    code: 'BACKUP_INVALID_DATA',
  });
});

test('private replies keep owner-only scope, exact route boundaries and delegated access', () => {
  for (const path of [
    '/api/printers',
    '/api/providers/easypost/accounts',
    '/api/address-database/status',
    '/api/readiness',
    '/api/reports',
    '/api/reports/sales',
    '/api/mail-services-extras/renewals/export',
    '/api/customer-import',
    '/api/accounting-export',
    '/api/mailbox-forms/a',
    '/api/mailbox-id-report',
    '/api/shipping-overview',
    '/api/carrier-billing',
  ]) {
    assert.equal(privateOutputPolicy(path, 'counter').owner, true, path);
  }
  for (const path of [
    '/api/claims',
    '/api/claims/export',
    '/api/search/fast',
    '/api/kiosk/queue/a/claim',
    '/api/kiosk/queue',
    '/api/register/retail-reports/comparison',
    '/api/operations',
    '/api/notifications',
    '/api/label-designer',
    '/api/carrier-closeout',
    '/api/counter-utilities',
    '/api/mail-services-extras',
  ]) {
    assert.deepEqual(privateOutputPolicy(path, 'counter'), { owner: false, checkOwnerOnDemand: true }, path);
    assert.equal(privateOutputPolicy(path, 'owner').owner, true, path);
  }
  for (const path of [
    '/api/claims-other',
    '/api/reportset',
    '/api/kiosk/queue2',
    '/api/kiosk/submit',
    '/api/readiness/more',
  ]) {
    assert.equal(privateOutputPolicy(path, 'counter'), null, path);
  }
  const url = new URL(
    'http://localhost/api/mail-services-extras/forwarding/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/cancel'
  );
  const staffTask = delegatedStaffTask('POST', url);
  assert.deepEqual(staffTask, { permission: 'customer_admin', counter: true });
  for (const staffTaskOwner of [true, false]) {
    assert.deepEqual(privateOutputPolicy(url.pathname, staffTask.permission, { staffTask, staffTaskOwner }), {
      owner: staffTaskOwner,
    });
  }
});
