import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRegisterRefundRequest, selectedRefundLines } from '../dist/register-refund-request.mjs';
import { createRegisterStore } from '../lib/register-store.mjs';
import { readOriginalRefund } from '../lib/financial-queries.mjs';

const request = body => ({ requestId: randomUUID(), ...body });
async function saleFixture() {
  const register = await createRegisterStore({ memory: true });
  await register.configure(request({
    expectedRevision: 0,
    taxRules: Object.fromEntries(['products', 'packing', 'postage', 'services'].map(key => [key, { exempt: true }])),
  }));
  let cart = await register.createCart(request());
  cart = await register.addService(cart.id, request({ expectedRevision: cart.revision, name: 'Synthetic service', amountCents: 600 }));
  const sale = await register.pay(cart.id, request({ expectedRevision: cart.revision, tenderedCents: 600 }));
  const payload = { method: 'cash', reason: 'Test return', lines: [{ lineId: sale.lines[0].id, quantity: 1 }] };
  return { register, sale, payload };
}
const current = () => true;

test('uncertain card approval keeps its request, while another receipt can be refunded', async () => {
  const first = {id: randomUUID()}, second = {id: randomUUID()};
  const card = {method: 'card', reason: 'Synthetic card refund'};
  const attempts = [];
  const controller = createRegisterRefundRequest({
    requestId: randomUUID,
    async submit(own, value) {
      attempts.push({...own});
      if (value.method === 'card' && !own.approvalId) {
        own.approvalId = 'issued-card-approval';
        throw Object.assign(Error('Provider result needs review'), {status: 409, code: 'REGISTER_APPROVAL_CHANGED'});
      }
      return {saleId: own.saleId, requestId: own.requestId};
    },
    async read() { throw Object.assign(Error('No refund yet'), {status: 404, code: 'REGISTER_REFUND_NOT_FOUND'}); },
  });
  await assert.rejects(controller.save(first, card, current), {code: 'REGISTER_APPROVAL_CHANGED'});
  const cash = await controller.save(second, {method: 'cash'}, current);
  assert.equal(cash.saleId, second.id);
  assert.notEqual(cash.requestId, attempts[0].requestId);
  await assert.rejects(controller.save(first, {...card, reason:'Different'}, current), /earlier refund/);
  const saved = await controller.save(first, card, current);
  assert.equal(saved.requestId, attempts[0].requestId);
  assert.equal(attempts.length, 3);
  assert.equal(attempts[2].approvalId, 'issued-card-approval');
});

test('only the matching saved refund on a later page releases an unresolved request', async () => {
  const sale = {id: randomUUID()};
  const attempts = [];
  const controller = createRegisterRefundRequest({
    requestId: randomUUID,
    async submit(own) {
      attempts.push(own.requestId);
      if (attempts.length === 1) throw Error('Lost reply');
      return {saleId: own.saleId, requestId: own.requestId};
    },
    async read() { throw Error('Offline'); },
  });
  const first = {method: 'cash', reason: 'First unit'};
  const next = {method: 'cash', reason: 'Second unit'};
  await assert.rejects(controller.save(sale, first, current), /Lost reply/);
  controller.receiptOpened({...sale, refunds: [{requestId: randomUUID()}]});
  controller.receiptOpened({id: randomUUID(), refunds: [{requestId: attempts[0]}]});
  await assert.rejects(controller.save(sale, next, current), /earlier refund/);
  controller.receiptOpened({...sale, refunds: [{requestId: attempts[0]}]});
  const second = await controller.save(sale, next, current);
  assert.notEqual(second.requestId, attempts[0]);
  assert.equal(attempts.length, 2);
});

test('a previous lost cash reply cannot be abandoned without definitive recovery', async () => {
  const sale = {id: randomUUID()};
  const payload = {method:'cash', reason:'Synthetic cash refund'};
  const ids = [];
  const controller = createRegisterRefundRequest({
    requestId: randomUUID,
    async submit(own) {
      ids.push(own.requestId);
      if (ids.length === 1) throw Error('Lost response');
      if (ids.length <= 3)
        throw Object.assign(Error('Approval expired'), {status:409, code:'REGISTER_APPROVAL_CHANGED'});
      return {requestId:own.requestId};
    },
    async read() {
      if (ids.length < 3) throw Error('Offline');
      throw Object.assign(Error('No original refund'), {status:404, code:'REGISTER_REFUND_NOT_FOUND'});
    },
  });
  await assert.rejects(controller.save(sale, payload, current), /Lost response/);
  await assert.rejects(controller.save(sale, payload, current), /Approval expired/);
  await assert.rejects(controller.save(sale, {...payload, reason:'Changed'}, current), /earlier refund/);
  await assert.rejects(controller.save(sale, payload, current), /Approval expired/);
  assert.equal(new Set(ids).size, 1);
  const fresh = await controller.save(sale, payload, current);
  assert.notEqual(fresh.requestId, ids[0]);
});

test('reject invalid return fields before allocating any request, then submit only the correction', async () => {
  const { register, sale, payload } = await saleFixture();
  let ids = 0, submissions = 0, focused = false;
  const controller = createRegisterRefundRequest({
    requestId() { ids++; return randomUUID(); },
    submit(own, value) {
      submissions++;
      return register.refund(own.saleId, { ...value, requestId: own.requestId });
    },
    read: async () => assert.fail('no uncertain result'),
  });
  const input = { focus: () => { focused = true; } };
  const fields = [{ id: sale.lines[0].id, remaining: 1, input }];
  function save(value) {
    input.value = value;
    return controller.save(sale, { ...payload, lines: selectedRefundLines(fields) }, current);
  }
  for (const value of ['2', '-1', '0.25', 'NaN']) {
    focused = false;
    assert.throws(() => save(value), /whole quantity from 0 to 1/);
    assert.equal(focused, true);
  }
  assert.equal(ids, 0);
  assert.equal((await save('1')).totalCents, 600);
  assert.equal(ids, 1);
  assert.equal(submissions, 1);
  assert.equal(Object.keys(register.read().refunds).length, 1);
});

test('a definite register rejection releases the original request for correction', async () => {
  const { register, sale, payload } = await saleFixture();
  const ids = [];
  const controller = createRegisterRefundRequest({
    requestId: randomUUID,
    submit(own, value) {
      ids.push(own.requestId);
      return register.refund(own.saleId, { ...value, requestId: own.requestId });
    },
    read: async () => assert.fail('a validation error needs no lookup'),
  });
  await assert.rejects(controller.save(sale, { ...payload, reason: '<>' }, current), { code: 'REGISTER_INVALID' });
  assert.equal((await controller.save(sale, payload, current)).totalCents, 600);
  assert.equal(new Set(ids).size, 2);
  assert.equal(Object.keys(register.read().refunds).length, 1);
});

for (const lookupFails of [false, true]) {
  test('a lost response keeps one refund and one request even when lookup ' + (lookupFails ? 'fails' : 'succeeds'), async () => {
    const { register, sale, payload } = await saleFixture();
    const ids = [];
    const controller = createRegisterRefundRequest({
      requestId: randomUUID,
      async submit(own, value) {
        ids.push(own.requestId);
        const saved = await register.refund(own.saleId, { ...value, requestId: own.requestId });
        if (ids.length === 1) throw Error('Response interrupted');
        return saved;
      },
      async read(saleId, requestId) {
        if (lookupFails) throw Error('Offline');
        return readOriginalRefund(register, { saleId, requestId });
      },
    });
    if (lookupFails) {
      await assert.rejects(controller.save(sale, payload, current), /interrupted/);
      await assert.rejects(controller.save(sale, { ...payload, reason: 'New' }, current), /earlier refund/);
    }
    const saved = await controller.save(sale, payload, current);
    assert.equal(saved.totalCents, 600);
    assert.equal(ids.length, lookupFails ? 2 : 1);
    assert.deepEqual([...new Set(ids)], [saved.requestId]);
    assert.equal(Object.keys(register.read().refunds).length, 1);
  });
}
