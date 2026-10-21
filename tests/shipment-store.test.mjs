import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, readdir, writeFile, rm} from 'node:fs/promises';
import {createCipheriv, createDecipheriv, randomBytes, randomUUID} from 'node:crypto';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createShipmentStore, createMemoryShipmentStore} from '../lib/shipment-store.mjs';

function testCipher() {
  const key = randomBytes(32);
  return {id: 'explicit-shipment-test-aes-gcm', async encrypt(text) {const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv); return Buffer.concat([iv, cipher.update(text, 'utf8'), cipher.final(), cipher.getAuthTag()]).toString('base64');}, async decrypt(text) {const bytes = Buffer.from(text, 'base64'), cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12)); cipher.setAuthTag(bytes.subarray(-16)); return Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()]).toString('utf8');}};
}
async function temporary(t) {
  const directory = await mkdtemp(path.join(tmpdir(), 'shipsimple-jobs-test-'));
  t.after(async () => {const resolved = path.resolve(directory); if (!resolved.startsWith(path.join(path.resolve(tmpdir()), 'shipsimple-jobs-test-'))) throw new Error('Unexpected cleanup path'); await rm(resolved, {recursive: true, force: true});});
  return directory;
}
const record = (quoteId = randomUUID()) => ({quoteId, carrier: 'ups', status: 'prepared', serviceName: 'Ground', customerTotalCents: 1200, carrierEstimateCents: 1000, printStatus: 'not_printed', shipment: {recipient: {name: 'PRIVATE RECIPIENT', street: 'PRIVATE DESTINATION'}}, payment: {confirmed: true, reference: 'POS-REFERENCE-PRIVATE'}, labels: [{format: 'ZPL', dataBase64: Buffer.from('PRIVATE LABEL').toString('base64')}], documents: [], events: []});

test('shipment records persist encrypted, reopen and list only non-address metadata', async t => {
  const directory = await temporary(t), cipher = testCipher();
  const store = await createShipmentStore({directory, cipher, restrictPermissions: false});
  const created = await store.create(record());
  await store.update(created.id, value => {value.status = 'purchased'; value.trackingNumber = '1Z-TRACKING'; value.printStatus = 'queued'; value.windowsJobId = 39;});
  const reopened = await createShipmentStore({directory, cipher, restrictPermissions: false});
  assert.equal((await reopened.get(created.id)).status, 'purchased');
  const history = await reopened.list();
  assert.equal(history[0].trackingNumber, '1Z-TRACKING'); assert.equal(history[0].windowsJobId, 39);
  const historyText = JSON.stringify(history);
  for (const secret of ['PRIVATE RECIPIENT', 'PRIVATE DESTINATION', 'PRIVATE LABEL', 'POS-REFERENCE-PRIVATE', 'dataBase64', 'shipment', 'labels', 'payment']) assert.ok(!historyText.includes(secret));
  for (const filename of await readdir(directory)) {
    const raw = await readFile(path.join(directory, filename), 'utf8');
    for (const secret of ['PRIVATE RECIPIENT', 'PRIVATE DESTINATION', 'PRIVATE LABEL', '1Z-TRACKING', 'dataBase64']) assert.ok(!raw.includes(secret));
  }
  const copy = await reopened.get(created.id); copy.shipment.recipient.name = 'changed';
  assert.equal((await reopened.get(created.id)).shipment.recipient.name, 'PRIVATE RECIPIENT');
});

test('duplicate prepare attempts are rejected concurrently and after restart', async t => {
  const directory = await temporary(t), cipher = testCipher(), store = await createShipmentStore({directory, cipher, restrictPermissions: false});
  const quoteId = randomUUID(), attempts = await Promise.allSettled([store.create(record(quoteId)), store.create(record(quoteId))]);
  assert.equal(attempts.filter(value => value.status === 'fulfilled').length, 1);
  const existing = await store.findByQuoteId(quoteId);
  const reopened = await createShipmentStore({directory, cipher, restrictPermissions: false});
  await assert.rejects(reopened.create(record(quoteId)), error => error.code === 'DUPLICATE_QUOTE' && error.existingId === existing.id);
  assert.equal((await reopened.findByQuoteId(quoteId)).id, existing.id);
});

test('serialized shipment updates preserve purchasing and print recovery states', async t => {
  const directory = await temporary(t), cipher = testCipher(), store = await createShipmentStore({directory, cipher, restrictPermissions: false});
  const created = await store.create(record());
  await Promise.all([store.update(created.id, value => {value.status = 'purchase_unknown'; value.events.push({action: 'purchase', status: 'unknown'});}), store.update(created.id, value => {value.printStatus = 'printing'; value.events.push({action: 'print', status: 'pending'});})]);
  const reopened = await createShipmentStore({directory, cipher, restrictPermissions: false}), saved = await reopened.get(created.id);
  assert.equal(saved.status, 'purchase_unknown'); assert.equal(saved.printStatus, 'printing'); assert.equal(saved.events.length, 2);
  await assert.rejects(store.update(created.id, value => {value.quoteId = 'another-quote';}), error => error.code === 'IMMUTABLE_SHIPMENT_ID');
  await store.update(created.id, value => {value.printStatus = 'print_unknown';});
  assert.equal((await store.get(created.id)).printStatus, 'print_unknown');
});

test('an interrupted create reserves the original quote and cannot silently start a second shipment', async t => {
  const directory = await temporary(t), cipher = testCipher();
  let encryptions = 0;
  const failing = {...cipher, async encrypt(value) {if (++encryptions === 2) throw new Error('Simulated document write failure'); return cipher.encrypt(value);}};
  const store = await createShipmentStore({directory, cipher: failing, restrictPermissions: false}), input = record();
  await assert.rejects(store.create(input), error => error.needsManualCheck);
  const reopened = await createShipmentStore({directory, cipher, restrictPermissions: false});
  assert.equal((await reopened.list())[0].storageStatus, 'incomplete');
  await assert.rejects(reopened.create(input), error => error.code === 'DUPLICATE_QUOTE');
  await assert.rejects(reopened.findByQuoteId(input.quoteId), error => error.code === 'SHIPMENT_REQUIRES_REVIEW' && error.needsManualCheck);
});

test('corrupt records and orphaned files fail closed without replacement', async t => {
  const directory = await temporary(t), cipher = testCipher(), store = await createShipmentStore({directory, cipher, restrictPermissions: false});
  const created = await store.create(record()), filename = path.join(directory, `${created.id}.protected.json`);
  await writeFile(filename, 'ORIGINAL CORRUPT RECORD');
  const reopened = await createShipmentStore({directory, cipher, restrictPermissions: false});
  await assert.rejects(reopened.get(created.id), error => error.code === 'SHIPMENT_REQUIRES_REVIEW');
  assert.equal(await readFile(filename, 'utf8'), 'ORIGINAL CORRUPT RECORD');
  await writeFile(path.join(directory, `${randomUUID()}.protected.json`), 'orphaned encrypted record');
  await assert.rejects(createShipmentStore({directory, cipher, restrictPermissions: false}), error => error.code === 'SHIPMENT_STORAGE_UNAVAILABLE' && error.needsManualCheck);
});

test('IDs, document bounds and history limits are checked before unsafe file access', async t => {
  const directory = await temporary(t), store = await createShipmentStore({directory, cipher: testCipher(), restrictPermissions: false, maxRecordBytes: 256});
  await assert.rejects(store.get('../settings'), error => error.code === 'INVALID_SHIPMENT_ID');
  await assert.rejects(store.create(record()), error => error.code === 'SHIPMENT_RECORD_TOO_LARGE');
  await assert.rejects(store.list({limit: 1000}), error => error.code === 'INVALID_LIST_LIMIT');
  assert.deepEqual(await readdir(directory), []);
});

test('memory shipment store has duplicate, clone and serialized update semantics without disk', async () => {
  const store = createMemoryShipmentStore(), input = record(), created = await store.create(input);
  input.shipment.recipient.name = 'changed'; assert.equal((await store.get(created.id)).shipment.recipient.name, 'PRIVATE RECIPIENT');
  await assert.rejects(store.create(record(input.quoteId)), error => error.code === 'DUPLICATE_QUOTE');
  await Promise.all([store.update(created.id, value => {value.status = 'purchased';}), store.update(created.id, value => {value.printStatus = 'print_unknown';})]);
  assert.equal((await store.findByQuoteId(input.quoteId)).status, 'purchased');
  assert.equal((await store.list())[0].printStatus, 'print_unknown');
  assert.equal(await store.get(randomUUID()), null);
});

test('Windows DPAPI shipment storage handles a label record larger than the settings pipe limit', {skip: process.platform !== 'win32'}, async t => {
  const directory = await temporary(t), store = await createShipmentStore({directory});
  const input = record(); input.labels[0].dataBase64 = Buffer.alloc(900000, 65).toString('base64');
  const created = await store.create(input), reopened = await createShipmentStore({directory});
  assert.equal((await reopened.get(created.id)).labels[0].dataBase64.length, input.labels[0].dataBase64.length);
});
