import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, readdir, writeFile, rm} from 'node:fs/promises';
import {createCipheriv, createDecipheriv, randomBytes, randomUUID} from 'node:crypto';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createShipmentStore, createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {buildReport} from '../lib/reports.mjs';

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
  for (const secret of ['PRIVATE RECIPIENT', 'PRIVATE DESTINATION', 'PRIVATE LABEL', 'POS-REFERENCE-PRIVATE', 'dataBase64', 'shipment', 'labels']) assert.ok(!historyText.includes(secret));
  assert.deepEqual(history[0].payment, {confirmed: true});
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

test('failed update reservation leaves the original full record unchanged', async t => {
  const directory=await temporary(t),secure=testCipher();let count=0,failAt=Infinity;
  const cipher={...secure,async encrypt(value){if(++count===failAt)throw new Error('Simulated reservation failure');return secure.encrypt(value);}};
  const store=await createShipmentStore({directory,cipher,restrictPermissions:false}),created=await store.create(record());
  const filename=path.join(directory,`${created.id}.protected.json`),original=await readFile(filename,'utf8');
  failAt=count+1;
  await assert.rejects(store.update(created.id,value=>{value.status='purchased';value.carrierChargeCents=1000;}),error=>error.code==='SHIPMENT_STORAGE_UNAVAILABLE');
  assert.equal(await readFile(filename,'utf8'),original);
  const reopened=await createShipmentStore({directory,cipher:secure,restrictPermissions:false});assert.equal((await reopened.get(created.id)).status,'prepared');assert.equal((await reopened.listAll())[0].storageStatus,undefined);
});

test('an interrupted update before replacing the original reconciles the earlier durable state', async t => {
  const directory=await temporary(t),secure=testCipher();let count=0,failAt=Infinity;
  const cipher={...secure,async encrypt(value){if(++count===failAt)throw new Error('Simulated full-record failure');return secure.encrypt(value);}};
  const store=await createShipmentStore({directory,cipher,restrictPermissions:false}),created=await store.create(record());
  failAt=count+2;
  await assert.rejects(store.update(created.id,value=>{value.status='purchased';value.carrierChargeCents=1000;}),error=>error.needsManualCheck);
  const envelope=JSON.parse(await readFile(path.join(directory,'index.protected.json'),'utf8')),reserved=JSON.parse(await secure.decrypt(envelope.ciphertext));assert.equal(reserved.records[0].storageStatus,'incomplete');
  const reopened=await createShipmentStore({directory,cipher:secure,restrictPermissions:false}),metadata=await reopened.listAll();
  assert.equal((await reopened.get(created.id)).status,'prepared');assert.equal(metadata[0].status,'prepared');assert.equal(metadata[0].storageStatus,undefined);assert.equal(buildReport({records:metadata}).totals.confirmedCount,0);
});

test('a full-record save followed by index failure is reconciled on reopen and financial history cannot remain stale', async t => {
  const directory=await temporary(t),secure=testCipher();let count=0,failAt=Infinity;
  const cipher={...secure,async encrypt(value){if(++count===failAt)throw new Error('Simulated final index failure');return secure.encrypt(value);}};
  const store=await createShipmentStore({directory,cipher,restrictPermissions:false}),created=await store.create(record());
  failAt=count+3;
  await assert.rejects(store.update(created.id,value=>{value.status='purchased';value.source='api';value.ticketNumber='SILVER-ACTUALLY-SAVED';value.carrierChargeCents=1000;}),error=>error.needsManualCheck);
  const envelope=JSON.parse(await readFile(path.join(directory,'index.protected.json'),'utf8')),reserved=JSON.parse(await secure.decrypt(envelope.ciphertext));assert.equal(reserved.records[0].status,'prepared');assert.equal(reserved.records[0].storageStatus,'incomplete');
  const reopened=await createShipmentStore({directory,cipher:secure,restrictPermissions:false}),metadata=await reopened.listAll();
  assert.equal((await reopened.get(created.id)).status,'purchased');assert.equal(metadata[0].status,'purchased');assert.equal(metadata[0].ticketNumber,'SILVER-ACTUALLY-SAVED');assert.equal(metadata[0].storageStatus,undefined);assert.equal(buildReport({records:metadata}).totals.confirmedDifferenceCents,200);
  const again=await createShipmentStore({directory,cipher:secure,restrictPermissions:false});assert.equal((await again.list())[0].status,'purchased');
});

test('listAll repairs pending updates in the current process using the actual full record', async t => {
  const directory=await temporary(t),secure=testCipher();let count=0,failAt=Infinity;
  const cipher={...secure,async encrypt(value){if(++count===failAt)throw new Error('Simulated final index failure');return secure.encrypt(value);}};
  const store=await createShipmentStore({directory,cipher,restrictPermissions:false}),created=await store.create(record());
  failAt=count+3;
  await assert.rejects(store.update(created.id,value=>{value.status='purchased';value.carrierChargeCents=1000;}));
  const metadata=await store.listAll();assert.equal(metadata[0].status,'purchased');assert.equal(metadata[0].storageStatus,undefined);assert.equal(buildReport({records:metadata}).totals.confirmedCount,1);
});

test('an incomplete website create remains visible for review and cannot count an unpersisted completed shipment', async t => {
  const directory=await temporary(t),secure=testCipher();let count=0;
  const cipher={...secure,async encrypt(value){if(++count===2)throw new Error('Simulated website original failure');return secure.encrypt(value);}};
  const store=await createShipmentStore({directory,cipher,restrictPermissions:false}),input={...record(),source:'website',status:'external_completed',externalCompletionConfirmed:true,staffReportedCarrierCostCents:1000,carrierChargeCents:null};
  await assert.rejects(store.create(input),error=>error.needsManualCheck);
  const reopened=await createShipmentStore({directory,cipher:secure,restrictPermissions:false}),metadata=await reopened.listAll();assert.equal(metadata.length,1);assert.equal(metadata[0].storageStatus,'incomplete');
  const report=buildReport({records:metadata});assert.equal(report.rows.length,1);assert.equal(report.rows[0].financialStatus,'review_required');assert.equal(report.rows[0].storageStatus,'incomplete');assert.equal(report.rows[0].carrierStaffReportedChargeCents,null);assert.equal(report.totals.confirmedCount,0);assert.equal(report.totals.staffReportedCount,0);assert.equal(report.totals.reviewCount,1);
  await assert.rejects(reopened.findByQuoteId(input.quoteId),error=>error.code==='SHIPMENT_REQUIRES_REVIEW');await assert.rejects(reopened.create(input),error=>error.code==='DUPLICATE_QUOTE');
});

test('corrupt pending originals keep their reservation and review flag without replacement', async t => {
  const directory=await temporary(t),secure=testCipher();let count=0,failAt=Infinity;
  const cipher={...secure,async encrypt(value){if(++count===failAt)throw new Error('Simulated final index failure');return secure.encrypt(value);}};
  const store=await createShipmentStore({directory,cipher,restrictPermissions:false}),created=await store.create({...record(),status:'purchased',carrierChargeCents:1000});
  failAt=count+3;await assert.rejects(store.update(created.id,value=>{value.ticketNumber='NEW';}));
  const filename=path.join(directory,`${created.id}.protected.json`);await writeFile(filename,'ORIGINAL-CORRUPT-PENDING-RECORD');
  const reopened=await createShipmentStore({directory,cipher:secure,restrictPermissions:false}),metadata=await reopened.listAll();assert.equal(metadata[0].storageStatus,'incomplete');assert.equal(buildReport({records:metadata}).totals.confirmedCount,0);
  await assert.rejects(reopened.get(created.id),error=>error.code==='SHIPMENT_REQUIRES_REVIEW');assert.equal(await readFile(filename,'utf8'),'ORIGINAL-CORRUPT-PENDING-RECORD');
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

test('all-record metadata and iteration include history beyond the ordinary 100-row limit', async () => {
  const initial = Array.from({length: 205}, (_, index) => ({...record(), id: randomUUID(), createdAt: index + 1, source: 'website', status: 'external_completed', ticketNumber: `SILVER-${index}`, payment: {confirmed: true, reference: 'PRIVATE PAYMENT REFERENCE'}, externalCompletionConfirmed: true, staffReportedCarrierCostCents: 900, carrierChargeCents: null}));
  const store = createMemoryShipmentStore(initial);
  assert.equal((await store.list({limit: 100})).length, 100);
  const all = await store.listAll(); assert.equal(all.length, 205);
  assert.equal(all[0].ticketNumber, 'SILVER-204'); assert.equal(all[0].staffReportedCarrierCostCents, 900);
  assert.equal(all[0].externalCompletionConfirmed, true); assert.deepEqual(all[0].payment, {confirmed: true});
  assert.equal(JSON.stringify(all).includes('PRIVATE PAYMENT REFERENCE'), false);
  const iterated = []; for await (const saved of store.iterate({batchSize: 100})) iterated.push(saved);
  assert.equal(iterated.length, 205); assert.equal(new Set(iterated.map(saved => saved.id)).size, 205);
  iterated[0].shipment.recipient.name = 'Changed'; assert.equal((await store.get(initial[204].id)).shipment.recipient.name, 'PRIVATE RECIPIENT');
  await assert.rejects(store.iterate({batchSize: 0}).next(), error => error.code === 'INVALID_LIST_LIMIT');
});

test('legacy index metadata is atomically backfilled once from protected originals without exposing private references', async t => {
  const directory = await temporary(t), secure = testCipher(); let decryptions = 0;
  const counted = {...secure, async decrypt(text) {decryptions++; return secure.decrypt(text);}};
  const store = await createShipmentStore({directory, cipher: counted, restrictPermissions: false});
  const saved = await store.create({...record(), status: 'purchased', ticketNumber: 'SILVER-LEGACY', source: 'api', carrierChargeCents: 1000});
  const unticketed = await store.create({...record(), status: 'purchased', source: 'api', carrierChargeCents: 1000});
  const filename = path.join(directory, 'index.protected.json'), envelope = JSON.parse(await readFile(filename, 'utf8'));
  const legacy = JSON.parse(await secure.decrypt(envelope.ciphertext));
  for (const entry of legacy.records) for (const key of ['payment', 'source', 'ticketNumber', 'reportSchemaVersion']) delete entry[key];
  envelope.ciphertext = await secure.encrypt(JSON.stringify(legacy)); await writeFile(filename, JSON.stringify(envelope));
  const reopened = await createShipmentStore({directory, cipher: counted, restrictPermissions: false});
  const before = decryptions, metadata = await reopened.listAll();
  assert.equal(decryptions, before + 2); assert.equal(metadata[0].reportSchemaVersion, 1);
  const ticketed = metadata.find(value => value.id === saved.id), privateOnly = metadata.find(value => value.id === unticketed.id);
  assert.deepEqual(ticketed.payment, {confirmed: true}); assert.equal(ticketed.ticketNumber, 'SILVER-LEGACY');
  assert.equal(privateOnly.ticketNumber, undefined); assert.deepEqual(privateOnly.payment, {confirmed: true});
  assert.equal(ticketed.carrierChargeCents, 1000); assert.equal(ticketed.source, 'api');
  assert.equal(JSON.stringify(metadata).includes('POS-REFERENCE-PRIVATE'), false);
  const stable = decryptions; await reopened.listAll(); assert.equal(decryptions, stable);
  const again = await createShipmentStore({directory, cipher: counted, restrictPermissions: false}), afterOpen = decryptions;
  assert.equal((await again.listAll()).some(value => value.id === saved.id), true); assert.equal(decryptions, afterOpen);
  const iterator = again.iterate({batchSize: 1}); assert.equal((await iterator.next()).value.payment.reference, 'POS-REFERENCE-PRIVATE');
});

test('report metadata retains API attestations and separately reported website costs without full label reads', async () => {
  const store = createMemoryShipmentStore();
  await store.create({...record(), status: 'purchased', source: 'api', ticketNumber: 'SILVER-API', carrierChargeCents: 1000});
  await store.create({...record(), status: 'external_completed', source: 'website', ticketNumber: 'SILVER-WEBSITE', carrierChargeCents: null, staffReportedCarrierCostCents: 800, externalCompletionConfirmed: true});
  const report = buildReport({records: await store.listAll()});
  assert.equal(report.totals.rowCount, 2);
  assert.equal(report.totals.confirmedDifferenceCents, 200); assert.equal(report.totals.confirmedCount, 1);
  assert.equal(report.totals.staffReportedDifferenceCents, 400); assert.equal(report.totals.staffReportedCount, 1);
  assert.equal(JSON.stringify(report).includes('PRIVATE RECIPIENT'), false);
});
