import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {STAFF_PRESETS} from '../dist/staff-policy-core.mjs';
import {createMultiRegister233Fixture} from './multi-register233-fixture.mjs';

const request = (fields = {}) => ({requestId: randomUUID(), ...fields});
const denied = error => error.status === 401 || error.status === 403;
const manager = 0, counter = 1, other = 2;

test('an employee PIN can use the delegated tools on paired registers and revocation applies everywhere', async t => {
  const fixture = await createMultiRegister233Fixture({
    enforceRelease: true,
    businessNow: () => Date.parse('2026-10-27T20:00:00Z'),
  });
  t.after(() => fixture.stop());
  const call = fixture.request;
  const {ownerPin, people} = fixture.metadata;
  const [supervisor, clerk] = people;
  const sign = (register, employee) => call(register, '/api/staff/sign-in', {staffId: employee.id, pin: employee.pin});
  const protectedCart = () => call(manager, '/api/register/carts/' + fixture.metadata.preservedCartId);
  const initialCart = await protectedCart();
  const admin = await call(manager, '/api/staff/admin');
  await call(manager, '/api/staff/permissions', request({
    expectedRevision: admin.settings.revision,
    enabled: true, confirmed: true, refundApprovalAboveCents: 0, discountApprovalAboveCents: 0,
  }));
  await sign(manager, supervisor);
  await call(manager, '/api/unlock', {pin: ownerPin});
  await call(manager, '/api/staff/people', request({
    id: supervisor.id, name: supervisor.name, role: supervisor.role, active: true,
    permissions: [...STAFF_PRESETS.supervisor, 'cost_view'],
  }));
  await sign(manager, supervisor);
  await call(manager, '/api/unlock', {pin: ownerPin});

  const clerkPermissions = (permissions) => call(manager, '/api/staff/people', request({
    id: clerk.id, name: clerk.name, role: clerk.role, active: true, permissions,
  }));
  const customerPath = '/api/customer-accounts/customers';
  const closeoutPath = '/api/store-day-closeout';
  const createCustomer = async name => (await call(manager, customerPath, request({
    name, phone: '2095550103', consentConfirmed: true,
  }))).customer;
  const archive = (register, customer) => call(register, customerPath + '/' + customer.id + '/archive',
    request({expectedRevision: customer.revision, reason: 'Customer requested to stop new work', staff: 'Forged name must not be used'}));
  const printerPath = '/api/printer/sample';
  const print = register => call(register, printerPath, request({confirmed: true}));
  const shipping = async register => (await call(register, '/api/session')).shipping;

  const selectedPrinter = {printerName: 'Second Zebra', dpi: 203, widthInches: 4, heightInches: 6};
  await sign(counter, supervisor);
  await call(counter, '/api/unlock', {pin: ownerPin});
  await call(counter, '/api/shipping/setup', selectedPrinter);
  const {test: initialPrint} = await call(counter, '/api/printer/test', request({confirmed: true}));
  await call(counter, '/api/printer/confirm', {testId: initialPrint.id, confirmed: true});
  const verifiedPrinter = await shipping(counter);
  assert.equal(verifiedPrinter.verified, true);
  await call(counter, '/api/lock', {});
  await sign(counter, clerk);
  assert.equal((await call(counter, '/api/staff/state')).ownerUnlocked, false);

  const keptCustomer = await createCustomer('Synthetic customer kept on file');
  await assert.rejects(archive(counter, keptCustomer), denied);
  await assert.rejects(print(counter), denied);
  await assert.rejects(call(counter, closeoutPath), denied);
  assert.equal((await call(manager, customerPath + '/' + keptCustomer.id)).customer.active, true);

  await clerkPermissions(['counter', 'customer_admin', 'printer_test', 'reports']);
  await sign(counter, clerk);
  await sign(other, clerk);
  const clerkState = await call(counter, '/api/staff/state');
  assert.equal(clerkState.ownerUnlocked, false);
  assert.deepEqual([...clerkState.permissions].sort(), ['counter', 'customer_admin', 'printer_test', 'reports']);

  const storedCustomer = (await archive(counter, keptCustomer)).customer;
  assert.equal(storedCustomer.active, false);
  assert.equal(storedCustomer.consent.staff, clerk.name);
  assert.deepEqual((await call(other, customerPath + '/' + keptCustomer.id)).customer, storedCustomer);
  await assert.rejects(call(counter, '/api/customer-accounts/prices', {}), denied);
  await assert.rejects(call(counter, '/api/staff/admin'), denied);

  await assert.rejects(call(counter, printerPath, request({confirmed: true, printerName: 'Main Zebra'})),
    error => error.status === 400);
  await assert.rejects(print(other), error => error.status === 409 || error.status === 400);
  await print(counter);
  assert.deepEqual(await shipping(counter), verifiedPrinter);
  assert.equal((await shipping(manager)).printerName, '');
  assert.equal((await shipping(other)).printerName, '');
  const status = await fetch(fixture.metadata.nodes[0].origin + '/api/qa-network/status').then(response => response.json());
  assert.deepEqual(status.spools.map(({station, printerName}) => [station, printerName]),
    [['Second', 'Second Zebra'], ['Second', 'Second Zebra']]);
  await assert.rejects(call(counter, '/api/printer/test', request({confirmed: true})), denied);
  await assert.rejects(call(counter, '/api/shipping/setup', selectedPrinter), denied);

  const closeout = await call(other, closeoutPath);
  assert.ok(Array.isArray(closeout.drawers));
  assert.equal(closeout.carrier, null);
  assert.notEqual(closeout.square?.status, 'checked');
  await assert.rejects(call(other, closeoutPath + '?square=1'), denied);
  await assert.rejects(call(other, '/api/accounting-export/preview', {}), denied);
  assert.ok((await call(manager, closeoutPath)).carrier);

  await call(manager, '/api/mail-services/settings', {
    storage: {initialCents: 0, dailyCents: 0, freeDays: 0}, signatureRequired: false,
  });
  const {ratePlan} = await call(manager, '/api/mail-services/rate-plans', {
    name: 'Synthetic forwarding plan', size: 'Small', periodUnit: 'months', periodCount: 1, amountCents: 0, enabled: true,
  });
  const {mailbox} = await call(manager, '/api/mail-services/mailboxes', {number: '101', size: 'Small', active: true});
  const {lease} = await call(manager, '/api/mail-services/leases', request({
    mailboxId: mailbox.id, ratePlanId: ratePlan.id, startDate: '2026-10-01',
    customer: {name: 'Synthetic Tenant', phone: '2095550101', address: '10 Customer Lane, Modesto CA 95354'},
    occupants: [], authorizedPickup: [], authorizationConfirmed: true,
  }));
  await call(manager, '/api/mail-services/leases/' + lease.id + '/compliance', {
    reason: 'Checked written agreement and identity',
    agreement: {acknowledged: true, reference: 'SYNTHETIC-AGREEMENT', date: '2026-10-01'},
    identity: {reviewConfirmed: true, form1583Reference: 'SYNTHETIC-FORM', form1583Date: '2026-10-01',
      primaryExpiry: '2027-10-01', secondaryExpiry: '2027-10-01'},
  });
  const {package: parcel} = await call(manager, '/api/mail-services/packages', request({
    kind: 'mailbox', mailboxId: mailbox.id, expectedLeaseId: lease.id,
    carrier: 'ups', trackingNumber: 'SYNTHETIC-INCOMING', shelf: 'A1',
  }));
  const {forwarding} = await call(counter, '/api/mail-services-extras/forwarding', request({
    leaseId: lease.id, packageIds: [parcel.id],
    destination: {name: lease.customer.name, phone: lease.customer.phone, address: {
      streetLines: ['900 Synthetic Avenue'], city: 'Sacramento', state: 'CA', postalCode: '95814',
      countryCode: 'US', residential: true,
    }},
    approvalReference: 'Synthetic written forwarding instruction', customerApproved: true, addressReviewed: true,
  }));
  const forwardingPath = '/api/mail-services-extras/forwarding/' + forwarding.id;
  await sign(other, supervisor);
  await assert.rejects(call(other, forwardingPath + '/cancel', request({reason: 'Clerk access required'})), denied);
  assert.equal((await call(counter, forwardingPath)).forwarding.status, 'draft');
  await sign(other, clerk);
  const cancellation = await call(other, forwardingPath + '/cancel', request({reason: 'Customer changed their mind'}));
  assert.equal(cancellation.forwarding.cancelled.staff, clerk.name);
  assert.equal(cancellation.forwarding.status, 'cancelled');
  const forwardedRecord = await call(counter, forwardingPath);
  assert.equal(forwardedRecord.packages[0].status, 'received');
  await assert.rejects(call(counter, '/api/mail-services-extras/customers/export'), denied);

  const protectedCustomer = await createCustomer('Synthetic customer after revocation');
  await clerkPermissions(['counter']);
  await assert.rejects(archive(counter, protectedCustomer), denied);
  await assert.rejects(call(other, closeoutPath), denied);
  await sign(counter, clerk);
  await sign(other, clerk);
  await assert.rejects(archive(counter, protectedCustomer), denied);
  await assert.rejects(print(counter), denied);
  await assert.rejects(call(other, closeoutPath), denied);
  await assert.rejects(call(other, forwardingPath + '/cancel', request({reason: 'Permissions were removed'})), denied);
  assert.equal((await call(manager, customerPath + '/' + protectedCustomer.id)).customer.active, true);
  assert.deepEqual(await protectedCart(), initialCart);
});
