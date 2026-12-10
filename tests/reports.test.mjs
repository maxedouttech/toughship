import test from 'node:test';
import assert from 'node:assert/strict';
import {createCipheriv, createDecipheriv, randomBytes, randomUUID} from 'node:crypto';
import {mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {buildReport, reportToCsv, createReportStore, createMemoryReportStore} from '../lib/reports.mjs';

const record = overrides => ({id: randomUUID(), createdAt: Date.parse('2026-10-21T18:00:00Z'), carrier: 'ups', status: 'purchased', source: 'api', serviceName: 'Ground', customerTotalCents: 1200, carrierEstimateCents: 1000, carrierChargeCents: 1005, payment: {confirmed: true, reference: 'SILVER-123'}, ...overrides});
function testCipher() {
  const key = randomBytes(32);
  return {id: 'explicit-report-test-aes-gcm', async encrypt(text) {const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv); return Buffer.concat([iv, cipher.update(text, 'utf8'), cipher.final(), cipher.getAuthTag()]).toString('base64');}, async decrypt(text) {const bytes = Buffer.from(text, 'base64'), cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12)); cipher.setAuthTag(bytes.subarray(-16)); return Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()]).toString('utf8');}};
}
async function temporary(t) {
  const directory = await mkdtemp(path.join(tmpdir(), 'shipsimple-reports-test-'));
  t.after(async () => {const resolved = path.resolve(directory); if (!resolved.startsWith(path.join(path.resolve(tmpdir()), 'shipsimple-reports-test-'))) throw new Error('Unexpected cleanup path'); await rm(resolved, {recursive: true, force: true});});
  return directory;
}

test('reports separate confirmed API differences, staff reported website amounts, and estimates', () => {
  const report = buildReport({records: [record(), record({source: 'website', status: 'external_completed', externalCompletionConfirmed: true, carrier: 'usps', carrierChargeCents: null, staffReportedCarrierCostCents: 800}), record({carrierChargeCents: null}), record({status: 'prepared', carrierChargeCents: 999}), record({payment: {confirmed: false}})]});
  assert.equal(report.totals.rowCount, 5);
  assert.equal(report.totals.confirmedCount, 1);
  assert.equal(report.totals.confirmedCustomerChargeCents, 1200);
  assert.equal(report.totals.confirmedCarrierChargeCents, 1005);
  assert.equal(report.totals.confirmedDifferenceCents, 195);
  assert.equal(report.totals.staffReportedCount, 1);
  assert.equal(report.totals.staffReportedCustomerChargeCents, 1200);
  assert.equal(report.totals.staffReportedCarrierChargeCents, 800);
  assert.equal(report.totals.staffReportedDifferenceCents, 400);
  assert.equal(report.totals.estimatedCount, 1);
  assert.equal(report.totals.pendingCount, 1);
  assert.equal(report.totals.reviewCount, 1);
  assert.equal(report.totals.paymentUnattestedCount, 1);
  assert.equal(report.totals.pendingCarrierEstimateCents, 3000);
  assert.equal(report.rows.find(row => row.source === 'website').carrierConfirmedChargeCents, null);
  assert.match(report.notice, /original payment receipt to verify them/);
  assert.match(report.notice, /not accounting profit/);
});

test('void, refund, unknown and unattended website states never count confirmed differences', () => {
  const statuses = ['voided', 'void_requested', 'refund_pending', 'refunded', 'purchase_unknown', 'purchase_failed', 'unrecognized'];
  const records = statuses.map(status => record({status}));
  records.push(record({source: 'website', status: 'external_completed', externalCompletionConfirmed: false}));
  records.push(record({source: 'website', status: 'purchased', externalCompletionConfirmed: true}));
  records.push(record({source: 'website', status: 'external_completed', externalCompletionConfirmed: true, payment: {confirmed: false}}));
  const report = buildReport({records});
  assert.equal(report.totals.confirmedCount, 0);
  assert.equal(report.totals.confirmedDifferenceCents, 0);
  assert.equal(report.totals.staffReportedCount, 0);
  assert.equal(report.totals.staffReportedDifferenceCents, 0);
  assert.equal(report.totals.voidOrRefundCount, 4);
  for (const row of report.rows) {assert.equal(row.confirmedDifferenceCents, null); assert.equal(row.staffReportedDifferenceCents, null);}
});

test('date filters include complete store days across both DST transitions', () => {
  for (const [day, start, end] of [
    ['2026-03-08', '2026-03-08T08:00:00Z', '2026-03-09T06:59:59.999Z'],
    ['2026-11-01', '2026-11-01T07:00:00Z', '2026-11-02T07:59:59.999Z'],
  ]) {
    const lo = Date.parse(start), hi = Date.parse(end);
    const report = buildReport({records: [record({createdAt: lo - 1}), record({createdAt: lo}), record({createdAt: hi}), record({createdAt: hi + 1})], from: day, to: day, timeZone: 'America/Los_Angeles'});
    assert.equal(report.rows.length, 2); assert.ok(report.rows.every(row => row.storeDay === day));
  }
  const tokyo = buildReport({records: [record({createdAt: '2026-10-20T15:00:00Z'})], from: '2026-10-21', to: '2026-10-21', timeZone: 'Asia/Tokyo'});
  assert.equal(tokyo.rows.length, 1);
});

test('unresolved protected records remain visible for review and never contribute confirmed or staff reported totals', () => {
  const report=buildReport({records:[record({storageStatus:'incomplete'}),record({source:'website',status:'external_completed',externalCompletionConfirmed:true,staffReportedCarrierCostCents:800,storageStatus:'incomplete'})]});
  assert.equal(report.rows.length,2);assert.equal(report.totals.reviewCount,2);assert.equal(report.totals.confirmedCount,0);assert.equal(report.totals.staffReportedCount,0);
  for(const row of report.rows){assert.equal(row.storageStatus,'incomplete');assert.equal(row.financialStatus,'review_required');assert.equal(row.carrierConfirmedChargeCents,null);assert.equal(row.carrierStaffReportedChargeCents,null);assert.equal(row.confirmedDifferenceCents,null);assert.equal(row.staffReportedDifferenceCents,null);}
  assert.match(reportToCsv(report),/review_required/);
});

test('strict dates, invalid time zones, malformed cents and overflow fail without silent rounding', () => {
  for (const date of ['2026-02-29', '2026-13-01', '2026-1-01', '0000-01-01', '2026-10-21T00:00Z']) assert.throws(() => buildReport({records: [], from: date}), /date/);
  assert.throws(() => buildReport({records: [], from: '2026-10-22', to: '2026-10-21'}), /end date/);
  assert.throws(() => buildReport({records: [], timeZone: 'Invalid/Zone'}), /time zone/);
  for (const amount of [1.1, -1, NaN, Infinity, '100', Number.MAX_SAFE_INTEGER + 1]) assert.throws(() => buildReport({records: [record({carrierChargeCents: amount})]}), /cents/);
  assert.throws(() => buildReport({records: [record({customerTotalCents: Number.MAX_SAFE_INTEGER}), record()]}), error => error.code === 'REPORT_TOTAL_TOO_LARGE');
  assert.throws(() => buildReport({records: [record({createdAt: '2026-10-21T10:00:00'})]}), /explicit time zone/);
  const same = record(); assert.throws(() => buildReport({records: [same, same]}), /unique IDs/);
});

test('all supplied records are aggregated and filters match carrier, status and primary Silver ticket', () => {
  const records = Array.from({length: 357}, (_, i) => record({carrier: i % 2 ? 'fedex' : 'ups', ticketNumber: `TICKET-${i}`, payment: {confirmed: true, reference: 'fallback'}, ticketReference: 'secondary'}));
  assert.equal(buildReport({records: records.values()}).totals.rowCount, 357);
  const filtered = buildReport({records, carrier: 'FEDEX', status: 'purchased', ticketQuery: 'ticket-101'});
  assert.equal(filtered.rows.length, 1); assert.equal(filtered.rows[0].ticketReference, 'TICKET-101');
  assert.equal(buildReport({records, ticketQuery: 'fallback'}).rows.length, 0);
  const negative = buildReport({records: [record({carrierChargeCents: 1400})]});
  assert.equal(negative.totals.confirmedDifferenceCents, -200);
});

test('legacy private payment references are never promoted to Silver tickets or exported', () => {
  const privateReference='PRIVATE-LEGACY-PAYMENT-REFERENCE';
  const input=record({payment:{confirmed:true,reference:privateReference}});
  const report=buildReport({records:[input]});assert.equal(report.rows[0].ticketReference,'');
  assert.equal(buildReport({records:[input],ticketQuery:privateReference}).rows.length,0);
  assert.equal(JSON.stringify(report).includes(privateReference),false);assert.equal(reportToCsv(report).includes(privateReference),false);
});

test('CSV escapes formulas and quoted newlines and exports no recipient or label content', () => {
  const report = buildReport({records: [record({ticketNumber: ' \t=HYPERLINK("https://invalid.test")', trackingNumber: '@SUM(1,2)', serviceName: 'Ground "special",\r\nsecond line', recipient: {name: 'PRIVATE-NAME', address: 'PRIVATE-ADDRESS', phone: 'PRIVATE-PHONE', email: 'PRIVATE-EMAIL'}, shipment: {recipient: {name: 'PRIVATE-SHIPMENT-NAME'}}, labels: [{dataBase64: 'PRIVATE-LABEL'}]})]});
  const csv = reportToCsv(report);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('"\' \t=HYPERLINK(""https://invalid.test"")"'));
  assert.ok(csv.includes('"\'@SUM(1,2)"'));
  assert.ok(csv.includes('"Ground ""special"",\r\nsecond line"'));
  assert.ok(csv.includes('"10.05"')); assert.ok(csv.includes('"1.95"'));
  for (const value of ['PRIVATE-NAME', 'PRIVATE-ADDRESS', 'PRIVATE-PHONE', 'PRIVATE-EMAIL', 'PRIVATE-SHIPMENT-NAME', 'PRIVATE-LABEL']) {assert.ok(!csv.includes(value)); assert.ok(!JSON.stringify(report).includes(value));}
  assert.match(csv, /staff reported/i); assert.match(csv, /not profit/);
  const invalid = structuredClone(report); invalid.totals.confirmedDifferenceCents++;
  assert.throws(() => reportToCsv(invalid), /totals do not match/);
});

test('protected report snapshots reopen with only safe metadata and no plaintext report content', async t => {
  const directory = await temporary(t), cipher = testCipher();
  const store = await createReportStore({directory, cipher, restrictPermissions: false, now: () => 12345});
  const input = buildReport({records: [record({ticketNumber: 'REPORT-PRIVATE-TICKET', trackingNumber: 'REPORT-PRIVATE-TRACKING'})]});
  input.recipient = {name: 'DO-NOT-PERSIST'};
  const saved = await store.save(input); input.rows[0].ticketReference = 'changed';
  const reopened = await createReportStore({directory, cipher, restrictPermissions: false});
  const loaded = await reopened.get(saved.id);
  assert.equal(loaded.rows[0].ticketReference, 'REPORT-PRIVATE-TICKET'); assert.equal(loaded.savedAt, 12345);
  assert.equal(loaded.recipient, undefined);
  const metadata = await reopened.list(); assert.equal(metadata[0].rowCount, 1);
  assert.ok(!JSON.stringify(metadata).includes('REPORT-PRIVATE-TICKET'));
  assert.ok(!JSON.stringify(metadata).includes('REPORT-PRIVATE-TRACKING'));
  for (const filename of await readdir(directory)) {
    const raw = await readFile(path.join(directory, filename), 'utf8');
    for (const secret of ['REPORT-PRIVATE-TICKET', 'REPORT-PRIVATE-TRACKING', 'DO-NOT-PERSIST', 'customerChargeCents']) assert.ok(!raw.includes(secret));
  }
  loaded.rows[0].ticketReference = 'mutated'; assert.equal((await reopened.get(saved.id)).rows[0].ticketReference, 'REPORT-PRIVATE-TICKET');
  assert.equal(await reopened.get(randomUUID()), null);
});

test('corrupt report snapshots, wrong ciphers and unsafe paths fail closed without replacing files', async t => {
  const directory = await temporary(t), cipher = testCipher(), store = await createReportStore({directory, cipher, restrictPermissions: false});
  const saved = await store.save(buildReport({records: [record()]}));
  await assert.rejects(store.get('../settings'), error => error.code === 'INVALID_REPORT_ID');
  await assert.rejects(store.list({limit: 101}), error => error.code === 'INVALID_LIST_LIMIT');
  await assert.rejects(createReportStore({directory, cipher: testCipher(), restrictPermissions: false}), error => error.code === 'REPORT_STORAGE_UNAVAILABLE');
  const filename = path.join(directory, `${saved.id}.protected.json`);
  await writeFile(filename, 'ORIGINAL-CORRUPTION');
  await assert.rejects(store.get(saved.id), error => error.code === 'REPORT_STORAGE_UNAVAILABLE');
  await assert.rejects(createReportStore({directory, cipher, restrictPermissions: false}), error => error.code === 'REPORT_STORAGE_UNAVAILABLE');
  assert.equal(await readFile(filename, 'utf8'), 'ORIGINAL-CORRUPTION');
});

test('failed encrypted saves leave no partial snapshot and subsequent saves recover', async t => {
  const directory = await temporary(t), cipher = testCipher(); let fail = true;
  const store = await createReportStore({directory, cipher: {...cipher, async encrypt(value) {if (fail) throw new Error('SECRET-DIAGNOSTIC'); return cipher.encrypt(value);}}, restrictPermissions: false});
  const input = buildReport({records: [record()]});
  await assert.rejects(store.save(input), error => error.code === 'REPORT_STORAGE_UNAVAILABLE' && !error.message.includes('SECRET-DIAGNOSTIC'));
  assert.deepEqual(await readdir(directory), []); fail = false;
  assert.equal((await store.save(input)).rows.length, 1); assert.equal((await store.list()).length, 1);
});

test('memory report store serializes independent immutable snapshots and returns clones', async () => {
  let clock = 0; const store = createMemoryReportStore([], {now: () => ++clock});
  const input = buildReport({records: [record()]});
  const [first, second] = await Promise.all([store.save(input), store.save(input)]);
  assert.notEqual(first.id, second.id);
  assert.deepEqual((await store.list()).map(report => report.id), [second.id, first.id]);
  first.rows[0].customerChargeCents = 1; assert.equal((await store.get(first.id)).rows[0].customerChargeCents, 1200);
  await assert.rejects(store.get('not-a-uuid'), error => error.code === 'INVALID_REPORT_ID');
});

test('Windows DPAPI report snapshot roundtrip uses the Windows user protection boundary', {skip: process.platform !== 'win32'}, async t => {
  const directory = await temporary(t), store = await createReportStore({directory});
  const saved = await store.save(buildReport({records: [record({ticketNumber: 'WINDOWS-PROTECTED-REPORT'})]}));
  const reopened = await createReportStore({directory});
  assert.equal((await reopened.get(saved.id)).rows[0].ticketReference, 'WINDOWS-PROTECTED-REPORT');
});
