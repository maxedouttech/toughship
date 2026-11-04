import {shippingSourceReview} from '../lib/shipping-source-binding.mjs';
import {fixturePaymentLedger} from './register-test-ledger.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore, ShipmentStoreError} from '../lib/shipment-store.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createShippingService} from '../lib/shipping.mjs';
import {createTestLabel} from '../lib/printer.mjs';
import {CarrierError} from '../lib/carriers/common.mjs';

const primary = {name: 'Fixture Zebra A', driverName: 'ZDesigner ZD421-203dpi ZPL', portName: 'USB001', dpi: 203, isZebra: true, model: 'ZD421'};
const secondary = {...primary, name: 'Fixture Zebra B', portName: 'USB002'};
const manager = {id: 'fixture-manager', managerUnlocked: true};
const staff = {id: 'fixture-staff', managerUnlocked: false};
const contact = {name: 'Fixture Contact', phone: '2095550100', email: 'fixture@example.test'};
const label = createTestLabel({dpi: 203});

function deferred() {let resolve; const promise = new Promise(done => {resolve = done;}); return {promise, resolve};}
async function fixture({shipping = {}, inventory = async () => [primary, secondary], validate = () => {}, voidUnsupported = false} = {}) {
  const quoteId = randomUUID();
  const settings = {origin: {streetLines: ['1 Fixture Street'], city: 'Modesto', state: 'CA', postalCode: '95354', countryCode: 'US', timeZone: 'America/Los_Angeles', contact}, configured: true, pickupMethod: 'dropoff', markupPercent: '20', flatFee: '0.00'};
  const ready = {printerName: primary.name, dpi: 203, widthInches: 4, heightInches: 6, enabledCarriers: ['ups'], verifiedAt: '2099-01-01T00:00:00.000Z', ...shipping};
  const store = createMemoryStore({settings, carriers: {ups: {environment: 'production', clientId: 'FAKE_CLIENT', clientSecret: 'FAKE_SECRET', accountNumber: 'FAKE_ACCOUNT'}}, shipping: ready});
  const shipmentStore = createMemoryShipmentStore(); let purchases = 0, prints = 0, voids = 0;
  const quoteRecord = {quote: {id: quoteId, carrier: 'ups', serviceCode: '03', serviceName: 'Fixture Ground', baseCents: 1000, totalCents: 1200, environment: 'production'}, shipment: {shipDate: '2099-01-01', origin: structuredClone(settings.origin), destination: {streetLines: ['2 Fixture Street'], city: 'New York', state: 'NY', postalCode: '10001', countryCode: 'US', residential: false}, weight: {pounds: 2}, dimensions: {length: 12, width: 9, height: 6, unit: 'IN'}, signature: 'none', packaging: 'CUSTOM', pickupMethod: 'dropoff', contents: {kind: 'goods', description: 'Fixture contents', valueCents: 1000}, dutiesPayer: 'recipient'}};
  const security=createSecurity({store}),ownerSession=security.getSession({headers:{}},{setHeader(){}});await security.setupManager('824691');await security.unlock(ownerSession,'824691');
  const service = createShippingService({paymentLedger:fixturePaymentLedger,store, security, shipmentStore, getQuote: id => {assert.equal(id, quoteId); return structuredClone(quoteRecord);}, printer: {listPrinters: inventory, createTestLabel, printZpl: async () => {prints++; return {status: 'queued', windowsJobId: 100 + prints};}}, shippingAdapters: {ups: {validateShipment: validate, async createShipment() {purchases++; return {carrier: 'ups', trackingNumber: 'FIXTURE-NOT-POSTAGE', shipmentId: 'FIXTURE-SHIP', labels: [{format: 'ZPL', dataBase64: label, dpi: 203}], documents: [], carrierChargeCents: 1000, currency: 'USD', warnings: []};}, async voidShipment() {voids++; if (voidUnsupported) throw new CarrierError('VOID_UNSUPPORTED', 'Use the carrier website for this cancellation.'); return {status: 'void_requested', warnings: []};}}}, fetchImpl: async () => {throw new Error('Real network calls are forbidden in recovery tests.');}});
  async function request(route, payload, session = staff, method = 'POST') {
    if(session===manager)session=ownerSession;
    let status, body;
    const response = {writeHead(code) {status = code;}, end(value) {body = JSON.parse(value);}};
    try {const handled = await service.handle({method}, response, new URL(route, 'http://127.0.0.1:4173'), session, payload); assert.equal(handled, true); return {status, body};}
    catch (error) {return {status: error.status || 500, body: {code: error.code, error: error.message}};}
  }
  async function prepare() {const result = await request('/api/shipments/prepare', {quoteId, recipientContact: contact, contentsAllowed: true}); assert.equal(result.status, 200, JSON.stringify(result.body)); return result.body;}
  return {store, shipmentStore, request, prepare, purchases: () => purchases, prints: () => prints, voids: () => voids, quoteId};
}

test('manager account checks recover durable holds in every interrupted state without buying or discarding purchased labels', async () => {
  for (const state of ['prepared', 'purchasing', 'purchase_unknown', 'purchase_rejected', 'purchased']) {
    const app = await fixture(), prepared = await app.prepare();
    await app.shipmentStore.update(prepared.id, value => {value.status = state; if (state === 'purchased') {value.trackingNumber = 'SAVED-TRACKING'; value.labels = [{format: 'ZPL', dataBase64: label, dpi: 203}];}});
    await app.store.update(value => {value.shippingHold = {id: prepared.id, carrier: 'ups'};});
    const payload = {originalSourceBinding:shippingSourceReview(await app.shipmentStore.get(prepared.id)).sourceBinding,originalAccountChecked:true,allBoxesAndTrackingChecked:true,newKeyLookupIsNotProof:true,confirmed: true, outcome: state === 'purchased' ? 'handled_on_carrier' : 'not_created', note: 'Manager checked this exact reference in the carrier account.'};
    assert.equal((await app.request(`/api/shipments/${prepared.id}/resolve`, payload)).status, 401);
    assert.equal(app.store.read().shippingHold.id, prepared.id);
    if (state === 'purchased') assert.equal((await app.request(`/api/shipments/${prepared.id}/resolve`, {...payload, outcome: 'not_created'}, manager)).body.code, 'PURCHASE_EXISTS');
    const result = await app.request(`/api/shipments/${prepared.id}/resolve`, payload, manager);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(result.body.status, state === 'purchased' ? 'purchased' : 'purchase_not_created');
    assert.equal(app.store.read().shippingHold, undefined);
    assert.equal(app.purchases(), 0); assert.equal(app.prints(), 0);
    if (state === 'purchased') assert.equal((await app.shipmentStore.get(prepared.id)).labels[0].dataBase64, label);
  }
});

test('printer inspection confirmation cannot verify a different queue changed by an already pending settings write', async () => {
  const app = await fixture({shipping: {verifiedAt: undefined, test: {id: 'prior-test', windowsJobId: 17}}});
  const gate = deferred(), entered = deferred();
  const change = app.store.update(async value => {entered.resolve(); await gate.promise; value.shipping = {...value.shipping, printerName: secondary.name}; delete value.shipping.test; delete value.shipping.verifiedAt;});
  await entered.promise;
  const confirming = app.request('/api/printer/confirm', {confirmed: true, testId: 'prior-test'}, manager);
  gate.resolve(); await change;
  const result = await confirming;
  assert.equal(result.status, 400, JSON.stringify(result.body));
  assert.equal(app.store.read().shipping.printerName, secondary.name);
  assert.equal(app.store.read().shipping.verifiedAt, undefined);
});

test('saving printer policy does not resurrect verification removed during its inventory lookup', async () => {
  const entered = deferred(), gate = deferred();
  const app = await fixture({shipping: {test: {id: 'old-test', windowsJobId: 17}}, inventory: async () => {entered.resolve(); await gate.promise; return [primary, secondary];}});
  const saving = app.request('/api/shipping/setup', {printerName: primary.name, dpi: 203, widthInches: 4, heightInches: 6, enabledCarriers: ['ups'], dhl4x6Validated: false}, manager);
  await entered.promise;
  await app.store.update(value => {delete value.shipping.verifiedAt; delete value.shipping.test;});
  gate.resolve(); const result = await saving;
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.shipping.verified, false);
  assert.equal(app.store.read().shipping.test, undefined);
});

test('disabling purchases during an inventory lookup cannot bill the stale prepared shipment', async () => {
  const entered = deferred(), gate = deferred(); let wait = false;
  const app = await fixture({inventory: async () => {if (wait) {entered.resolve(); await gate.promise;} return [primary, secondary];}}), prepared = await app.prepare();
  wait = true;
  const buying = app.request(`/api/shipments/${prepared.id}/purchase`, {paymentConfirmed: true, customerTotalCents: prepared.customerTotalCents});
  await entered.promise;
  await app.store.update(value => {value.shipping.enabledCarriers = [];});
  gate.resolve(); const result = await buying;
  assert.equal(result.status, 409, JSON.stringify(result.body));
  assert.equal(app.purchases(), 0); assert.equal(app.prints(), 0);
  assert.equal((await app.shipmentStore.get(prepared.id)).status, 'prepared');
});

test('manager printer tests require an explicit request and physical confirmation of the latest test', async () => {
  const app = await fixture({shipping: {verifiedAt: undefined}});
  assert.equal((await app.request('/api/printers', undefined, staff, 'GET')).status, 401);
  assert.equal((await app.request('/api/printer/test', {confirmed: true})).status, 401);
  assert.equal((await app.request('/api/printer/test', {confirmed: false}, manager)).body.code, 'CONFIRM_TEST');
  assert.equal(app.prints(), 0);
  const first = await app.request('/api/printer/test', {confirmed: true}, manager);
  assert.equal(first.status, 200); assert.equal(app.prints(), 1); assert.equal(app.store.read().shipping.verifiedAt, undefined);
  assert.equal((await app.request('/api/printer/confirm', {confirmed: false, testId: first.body.test.id}, manager)).body.code, 'TEST_REQUIRED');
  const second = await app.request('/api/printer/test', {confirmed: true}, manager);
  assert.equal(app.prints(), 2);
  assert.equal((await app.request('/api/printer/confirm', {confirmed: true, testId: first.body.test.id}, manager)).body.code, 'TEST_REQUIRED');
  const confirmed = await app.request('/api/printer/confirm', {confirmed: true, testId: second.body.test.id}, manager);
  assert.equal(confirmed.status, 200); assert.equal(confirmed.body.shipping.verified, true);
  assert.equal(app.purchases(), 0);
});

test('stock and DPI mismatches fail before a printer or carrier side effect', async () => {
  const app = await fixture();
  const payload = {printerName: primary.name, dpi: 203, widthInches: 4, heightInches: 6, enabledCarriers: ['ups']};
  assert.equal((await app.request('/api/shipping/setup', {...payload, widthInches: 8.5}, manager)).body.code, 'LABEL_SIZE_REQUIRED');
  assert.equal((await app.request('/api/shipping/setup', {...payload, dpi: 300}, manager)).body.code, 'PRINTER_REQUIRED');
  assert.equal(app.store.read().shipping.dpi, 203);
  assert.equal(app.purchases(), 0); assert.equal(app.prints(), 0);
});

test('carrier-specific pure validation rejects an unsupported shipment before a job or paid purchase is created', async () => {
  let validations = 0;
  const app = await fixture({validate() {validations++; throw new CarrierError('UNSUPPORTED_SHIPMENT', 'Use the carrier workflow for these fixture options.');}});
  const result = await app.request('/api/shipments/prepare', {quoteId: app.quoteId, recipientContact: contact, contentsAllowed: true});
  assert.equal(result.body.code, 'UNSUPPORTED_SHIPMENT'); assert.equal(validations, 1);
  assert.deepEqual(await app.shipmentStore.list(), []); assert.equal(app.purchases(), 0); assert.equal(app.prints(), 0);
});

test('an unsupported manager void preserves the purchased label for reprint without buying again', async () => {
  const app = await fixture({voidUnsupported: true}), prepared = await app.prepare();
  await app.request(`/api/shipments/${prepared.id}/purchase`, {paymentConfirmed: true, customerTotalCents: prepared.customerTotalCents});
  assert.equal((await app.request(`/api/shipments/${prepared.id}/void`, {confirmed: true})).status, 401);
  const result = await app.request(`/api/shipments/${prepared.id}/void`, {requestId:randomUUID(),confirmed:true,unusedConfirmed:true,labelsRemovedConfirmed:true,carrierAccountChecked:true,reason:'Owner checked this unused shipment in the original account.'}, manager);
  assert.equal(result.status, 200); assert.equal(result.body.status, 'purchased'); assert.equal(app.voids(), 1);
  assert.equal((await app.shipmentStore.get(prepared.id)).labels[0].dataBase64, label);
  assert.equal(app.purchases(), 1);
});

test('two journal failures after a Windows queue acceptance cannot downgrade uncertainty to a freely retryable print failure', async () => {
  const app = await fixture(), prepared = await app.prepare(), originalUpdate = app.shipmentStore.update;
  let failures = 0;
  app.shipmentStore.update = async (id, mutator) => {
    const saved = await originalUpdate(id, mutator);
    // Model full-record persistence followed by encrypted-index write failure.
    if (['queued', 'print_unknown'].includes(saved.printStatus) && ++failures <= 2) throw new ShipmentStoreError('SHIPMENT_STORAGE_UNAVAILABLE', 'Simulated journal index failure.', {needsManualCheck: true});
    return saved;
  };
  const result = await app.request(`/api/shipments/${prepared.id}/purchase`, {paymentConfirmed: true, customerTotalCents: prepared.customerTotalCents});
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.status, 'purchased'); assert.equal(result.body.printStatus, 'print_unknown');
  assert.equal(app.purchases(), 1); assert.equal(app.prints(), 1);
  const unconfirmed = await app.request(`/api/shipments/${prepared.id}/print`, {});
  assert.equal(unconfirmed.body.code, 'CHECK_PRINTER_FIRST'); assert.equal(app.prints(), 1);
});
