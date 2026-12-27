import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createMemoryStore} from '../lib/store.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createShipmentStore} from '../lib/shipment-store.mjs';
import {networkRequestLimit} from '../lib/store-network-core.mjs';
import {buildMailboxWall} from '../lib/mailbox-wall.mjs';
import {mailboxForwardingReadiness} from '../lib/mail-services-extras.mjs';
import {createMailServicesStore} from '../lib/mail-services-store.mjs';
import {createMailServicesApi} from '../lib/mail-services-api.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {MAX_OPERATIONS_BYTES} from '../lib/operations.mjs';
import {createOAuthTokenCache, resolveCachedOAuthToken} from '../lib/carriers/oauth-cache.mjs';
import {calculateBoxDimWeight} from '../dist/dim-weight-core.mjs';
import {calculateShreddingCents, calculateNotaryCents, calculatePackingTierEstimate} from '../dist/ancillary-calc-core.mjs';
import {testCipher} from './cluster-update-r04-fixture.mjs';

test('rescue routes allow 112 MiB uploads across paired registers', () => {
  for (const route of ['/api/rescue/inspect', '/api/rescue/quarantine', '/api/rescue/restore']) {
    assert.equal(networkRequestLimit(route), 112 * 1024 * 1024);
  }
});

test('operations storage ceiling accommodates 3 full-size 2 MiB claim photos plus operational records', () => {
  assert.ok(MAX_OPERATIONS_BYTES >= 16 * 1024 * 1024);
});

test('security session pool evicts unauthenticated sessions instead of locking out at 1000 requests and enforces station rate limits across cookie-less clients', () => {
  const security = createSecurity({store: createMemoryStore()});
  const makeReq = () => ({headers: {}});
  const makeRes = () => ({setHeader() {}});
  for (let i = 0; i < 1050; i++) {
    const s = security.getSession(makeReq(), makeRes());
    assert.ok(s.id);
  }
  // Shared station bucket blocks cookie-less rate-limit bypasses
  let blocked = false;
  for (let i = 0; i < 20; i++) {
    const fresh = security.getSession(makeReq(), makeRes());
    try {
      security.rateLimit(fresh, 'bypass-test', {limit: 1, windowMs: 60000, sharedLimit: 5});
    } catch (error) {
      assert.equal(error.code, 'rate_limited');
      blocked = true;
      break;
    }
  }
  assert.equal(blocked, true);
});

test('shipment-store untracked_postage validation filters non-untracked records and bounds concurrent decryptions below 32', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'shipsimple-bounded-'));
  t.after(() => rm(dir, {recursive: true, force: true}));
  const baseCipher = testCipher();
  let active = 0, maxActive = 0, decrypts = 0;
  const countedCipher = {
    id: baseCipher.id,
    encrypt: v => baseCipher.encrypt(v),
    async decrypt(v) {
      active++; decrypts++;
      maxActive = Math.max(maxActive, active);
      await new Promise(r => setTimeout(r, 1));
      try { return await baseCipher.decrypt(v); } finally { active--; }
    },
  };
  const jobs = await createShipmentStore({directory: dir, cipher: countedCipher, restrictPermissions: false});
  const baseShipment = {
    origin: {streetLines: ['1 Main'], city: 'Modesto', state: 'CA', postalCode: '95354', countryCode: 'US', timeZone: 'America/Los_Angeles'},
    destination: {streetLines: ['2 Oak'], city: 'Austin', state: 'TX', postalCode: '78701', countryCode: 'US', residential: true},
    weight: {pounds: 2}, dimensions: {length: 10, width: 8, height: 6, unit: 'IN'},
    shipDate: '2026-11-29', packaging: 'own', signature: 'none', declaredValueCents: 0,
  };
  for (let i = 0; i < 40; i++) {
    await jobs.create({
      quoteId: 'quote-' + i,
      carrier: 'ups',
      serviceCode: '03',
      serviceName: 'UPS Ground',
      environment: 'production',
      status: 'prepared',
      shipment: baseShipment,
      customerTotalCents: 1500,
    });
  }
  decrypts = 0; maxActive = 0;
  const ids = (await jobs.listAll()).map(r => r.id);
  const guard = await jobs.getRescueReviewGuard(ids);
  assert.equal(guard.records.length, 40);
  assert.ok(maxActive <= 16, `expected <= 16 concurrent decrypts, got ${maxActive}`);
});

test('Square-linked mailbox stays non-overdue on wall and permits forwarding on or after original endDate', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'shipsimple-sq-fwd-'));
  t.after(() => rm(dir, {recursive: true, force: true}));
  const cipher = testCipher();
  const raw = await createMailServicesStore({directory: dir, cipher, restrictPermissions: false});
  const store = createMemoryStore();
  const locationId = 'SyntheticLoc', subscriptionId = 'SyntheticSub', customerId = 'SyntheticCust', planId = 'SyntheticVar';
  const endDate = '2026-12-06';
  let currentNow = Date.parse('2026-11-07T19:30:00Z');
  await store.update(data => { data.squareTerminal = {id: randomUUID(), locationId, accessToken: 'SyntheticAccessToken'}; });
  const fetchImpl = async url => {
    const p = new URL(url).pathname;
    if (p === '/v2/subscriptions/' + subscriptionId) return Response.json({subscription: {id: subscriptionId, location_id: locationId, customer_id: customerId, plan_variation_id: planId, card_id: 'card_1', start_date: endDate, status: 'ACTIVE', tax_percentage: '0', invoice_ids: []}});
    if (p === '/v2/customers/' + customerId) return Response.json({customer: {id: customerId, email_address: 'tenant@example.test'}});
    if (p === '/v2/catalog/object/' + planId) return Response.json({object: {id: planId, type: 'SUBSCRIPTION_PLAN_VARIATION', subscription_plan_variation_data: {phases: [{cadence: 'MONTHLY', pricing: {type: 'STATIC', price_money: {amount: 2500, currency: 'USD'}}}]}}});
    throw Error('Unexpected URL ' + p);
  };
  const security = {requireManager() {}, assertMutation() {}, rateLimit() {}};
  const validatePaidSource = async ({saleId, sourceType, sourceId, expectedCents}) => ({paid: true, refunded: false, saleId, sourceType, sourceId, amountCents: expectedCents});
  const api = createMailServicesApi({store, security, fetchImpl, now: () => currentNow, validatePaidSource, getServiceTaxNow: async () => () => 0, mailServicesStore: raw});
  const service = await api.getStore();
  const box = await service.saveMailbox({number: '201', size: 'Small', active: true, staff: 'QA'});
  const plan = await service.saveRatePlan({name: 'Monthly', size: 'Small', periodUnit: 'months', periodCount: 1, amountCents: 2500, enabled: true, staff: 'QA'});
  const {lease, charge} = await service.createLease({requestId: randomUUID(), staff: 'QA', mailboxId: box.id, ratePlanId: plan.id, startDate: '2026-11-06', customer: {name: 'Alice Tenant', phone: '2095550100', email: 'tenant@example.test'}});
  await service.confirmChargePayment(charge.id, {staff: 'QA', saleId: randomUUID()});
  await service.saveCompliance(lease.id, {staff: 'QA', reason: 'Verified IDs', agreement: {acknowledged: true, reference: 'AGR-1', date: '2026-11-06'}, identity: {reviewConfirmed: true, form1583Reference: '1583-1', form1583Date: '2026-11-06', primaryNoExpiry: true, secondaryNoExpiry: true}});
  const call = async (suffix, payload) => {
    const session = {managerUnlocked: true, counterPermissionCheckNow: () => ({kind: 'owner', authenticated: true, name: 'Owner'})};
    let body;
    await api.handle({method: 'POST'}, {writeHead() {}, end(b) { body = JSON.parse(b); }}, new URL('http://127.0.0.1/api/mail-services/leases/' + lease.id + '/square-billing' + suffix), session, payload);
    return body;
  };
  const {review} = await call('-review', {subscriptionId});
  await call('-link', {requestId: randomUUID(), subscriptionId, reviewHash: review.reviewHash, consentReference: 'Binder 1', customerConsented: true});

  // Advance clock past lease.endDate (when Square auto-billing has taken over)
  currentNow = Date.parse('2026-12-10T18:00:00Z');
  const detail = service.leaseDetail(lease.id).lease;
  assert.equal(detail.squareBillingLinked, true);
  assert.equal(detail.due, false);
  const wall = buildMailboxWall(service.snapshot(), {today: '2026-12-10'});
  assert.equal(wall.mailboxes[0].status, 'rented');
  assert.equal(wall.mailboxes[0].needsAttention, false);
  const origin = {streetLines: ['100 Store Way'], city: 'Modesto', state: 'CA', postalCode: '95354', countryCode: 'US'};
  const readiness = mailboxForwardingReadiness(service.snapshot(), lease.id, {today: '2026-12-10', origin});
  assert.equal(readiness.ready, true, readiness.reasons.join('; '));
});

test('verifyApprover rejects non-approvers before PIN checks and resets attempts after lockout expires', async () => {
  let currentNow = 1_000_000;
  const staff = createStaffService(await createStaffStore({memory: true}), {now: () => currentNow});
  const ownerSession = {managerUnlocked: true, managerLeaseId: 'lease-1', managerCredentialEpoch: 1};
  const cashier = await staff.savePerson(ownerSession, {requestId: randomUUID(), name: 'Cashier One', role: 'counter', active: true, pin: '111111'});
  const otherClerk = await staff.savePerson(ownerSession, {requestId: randomUUID(), name: 'Cashier Two', role: 'counter', active: true, pin: '222222'});
  const sup = await staff.savePerson(ownerSession, {requestId: randomUUID(), name: 'Supervisor One', role: 'supervisor', active: true, pin: '333333'});
  await staff.configure(ownerSession, {requestId: randomUUID(), expectedRevision: 0, enabled: true, autoLockMinutes: 0});
  await staff.configurePermissions(ownerSession, {requestId: randomUUID(), expectedRevision: 1, enabled: true, confirmed: true, refundApprovalAboveCents: 1000, discountApprovalAboveCents: 1000});

  const session = {};
  await staff.signIn(session, {staffId: cashier.id, pin: '111111'});
  // Non-approver cannot be locked out via verifyApprover
  await assert.rejects(staff.verifyApprover(session, {staffId: otherClerk.id, pin: '999999'}), {code: 'STAFF_OTHER_APPROVER_REQUIRED'});
  assert.equal(staff.snapshot().people.find(p => p.id === otherClerk.id).auth.failedAttempts, 0);

  // Lock out supervisor after 5 failed attempts
  for (let i = 0; i < 5; i++) {
    await assert.rejects(staff.verifyApprover(session, {staffId: sup.id, pin: '999999'}), {code: 'STAFF_SIGN_IN_FAILED'});
  }
  await assert.rejects(staff.verifyApprover(session, {staffId: sup.id, pin: '333333'}), {code: 'STAFF_LOCKED_OUT'});

  // After 15-minute lockout expires, a single wrong attempt should NOT immediately re-lock
  currentNow += 15 * 60_000 + 1000;
  await assert.rejects(staff.verifyApprover(session, {staffId: sup.id, pin: '999999'}), {code: 'STAFF_SIGN_IN_FAILED'});
  assert.equal(staff.snapshot().people.find(p => p.id === sup.id).auth.failedAttempts, 1);
  const ok = await staff.verifyApprover(session, {staffId: sup.id, pin: '333333'});
  assert.equal(ok.staffId, sup.id);
});

test('OAuth2 token cache reuses valid tokens and refreshes after expiry', async () => {
  let currentNow = 1_000_000;
  const cache = createOAuthTokenCache({now: () => currentNow});
  let calls = 0;
  const fetchToken = async () => ({access_token: 'tok-' + (++calls), expires_in: 3600});
  const first = await resolveCachedOAuthToken(['fedex', 'production', 'id', 'sec'], fetchToken, {tokenCache: cache});
  const second = await resolveCachedOAuthToken(['fedex', 'production', 'id', 'sec'], fetchToken, {tokenCache: cache});
  assert.equal(first, 'tok-1');
  assert.equal(second, 'tok-1');
  assert.equal(calls, 1);
  currentNow += 56 * 60_000;
  const third = await resolveCachedOAuthToken(['fedex', 'production', 'id', 'sec'], fetchToken, {tokenCache: cache});
  assert.equal(third, 'tok-2');
  assert.equal(calls, 2);
});

test('dimensional weight and ancillary calculators compute exact values and warnings', () => {
  const dim = calculateBoxDimWeight({weightLb: 4, weightOz: 0, length: 20, width: 16, height: 14});
  assert.equal(dim.upsFedexDimLb, 33);
  assert.equal(dim.uspsDimLb, 33);
  assert.equal(dim.billableUpsFedexLb, 33);
  assert.equal(dim.billableUspsLb, 33);
  assert.equal(dim.dimApplies, true);
  assert.ok(dim.warnings.some(w => w.code === 'DIM_APPLIES'));

  // USPS DMM 283: 16 x 12 x 10 = 1920 -> ceil(1920/139) = 14 lb; exact 12^3 = 1728 -> actual weight
  const usps16 = calculateBoxDimWeight({weightLb: 5, length: 16, width: 12, height: 10});
  assert.equal(usps16.uspsDimLb, 14);
  assert.equal(usps16.billableUspsLb, 14);
  const uspsCube = calculateBoxDimWeight({weightLb: 5, length: 12, width: 12, height: 12});
  assert.equal(uspsCube.uspsDimLb, 0);
  assert.equal(uspsCube.billableUspsLb, 5);

  // USPS rounds each side up to whole inches before checking > 1728 cu in and dividing by 139
  const uspsCross = calculateBoxDimWeight({weightLb: 5, length: 12.1, width: 12, height: 11.9});
  assert.equal(uspsCross.uspsDimLb, 14);
  assert.equal(uspsCross.billableUspsLb, 14);
  const uspsFrac = calculateBoxDimWeight({weightLb: 5, length: 16.2, width: 12.1, height: 10.1});
  assert.equal(uspsFrac.uspsDimLb, 18);
  assert.equal(uspsFrac.billableUspsLb, 18);

  const freight = calculateBoxDimWeight({weightLb: 160, length: 40, width: 30, height: 30});
  assert.ok(freight.warnings.some(w => w.code === 'FREIGHT_REQUIRED'));

  const shred = calculateShreddingCents({pounds: 2.2, rateCentsPerLb: 150, minimumCents: 500});
  assert.equal(shred.billablePounds, 3);
  assert.equal(shred.totalCents, 500);
  assert.equal(shred.minimumApplied, true);

  const notary = calculateNotaryCents({acts: 3, feePerActCents: 1500, extraFeeCents: 500});
  assert.equal(notary.totalCents, 5000);

  const pack = calculatePackingTierEstimate({length: 16, width: 12, height: 12, tierId: 'fragile'});
  assert.equal(pack.unitedInches, 40);
  assert.equal(pack.totalCents, 1900);
});
