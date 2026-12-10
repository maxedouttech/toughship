import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import test from 'node:test';
import {CARD_TERMINALS, createRegisterCardPayments} from '../dist/register-card-payments.mjs';

function register(t, provider, respond) {
  const saved = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', {configurable: true, value: {
    getItem: key => saved.get(key),
    setItem: (key, value) => saved.set(key, value),
    removeItem: key => saved.delete(key)
  }});
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'sessionStorage', previous);
    else delete globalThis.sessionStorage;
  });

  const calls = [], receipts = [], updates = [];
  const cart = {id: randomUUID(), status: 'open', revision: 9, totalCents: 1359};
  const sale = {
    cart, screen: 'sale', binding: 'employee-one', staffEnabled: true, register: {
      station: {id: 'front'},
      squareTerminal: {available: true},
      stripeTerminal: {available: true}
    }
  };
  const field = CARD_TERMINALS[provider].field;
  const waiting = {...cart, revision: 10, [field]: {id: randomUUID(), status: 'pending'}};
  const paid = {
    cart: {...cart, revision: 11, status: 'paid', saleId: randomUUID()},
    receipt: {cartId: cart.id, payment: {status: 'paid', provider}}
  };
  const connect = () => createRegisterCardPayments({
    api: async (path, body, method) => {
      calls.push({path, body, method});
      return respond({path, body, method});
    },
    getSale: () => sale,
    isManager: () => sale.owner === true,
    canStart: () => true,
    onSending() {},
    onPaid(receipt, binding) {
      receipts.push({receipt, binding});
      sale.cart = null;
    },
    onCart(fresh) {
      updates.push(fresh);
      sale.cart = fresh;
    }
  });
  return {connect, calls, sale, waiting, paid, receipts, updates, field};
}

test('automatic checks pause off screen, respect a staff switch and stop at the time limit', async t => {
  t.mock.timers.enable({apis: ['setTimeout', 'Date'], now: 1000});
  const {connect, calls, sale, waiting} = register(t, 'stripe', () => ({cart: waiting}));
  sale.cart = waiting;
  const cards = connect();
  cards.schedule();
  sale.hidden = true;
  t.mock.timers.tick(2500);
  assert.equal(calls.length, 0);
  sale.hidden = false;
  cards.schedule();
  sale.binding = 'employee-two';
  t.mock.timers.tick(2500);
  assert.equal(calls.length, 0);
  cards.schedule();
  t.mock.timers.tick(2500);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.attemptId, waiting.stripePayment.id);
  cards.pause();
  t.mock.timers.tick(120000);
  cards.schedule();
  t.mock.timers.tick(2500);
  assert.equal(calls.length, 1);
  await cards.capture().check();
  assert.equal(calls.length, 2, 'Staff can still check the original request manually.');
});

for (const screen of ['sale', 'drafts']) {
  test('owner unlock can resume ' + screen + ' without staff PINs, but cannot reuse an old payment view', async t => {
    const {connect, calls, sale, waiting, paid, receipts} = register(t, 'square', () => paid);
    sale.screen = screen;
    sale.binding = 'staff-off';
    sale.staffEnabled = false;
    waiting.squarePayment.status = 'review';
    sale.cart = screen === 'sale' ? waiting : null;
    const cards = connect();
    const previous = screen === 'sale' ? cards.capture() : null;
    const canResume = cards.captureOwnerReview();
    assert.equal(canResume(), true);
    sale.binding = 'employee-two';
    assert.equal(canResume(), false);
    sale.binding = 'owner';
    assert.equal(canResume(), false);
    sale.owner = true;
    sale.staffEnabled = true;
    assert.equal(canResume(), false);
    sale.staffEnabled = false;
    sale.register.station.id = 'back';
    assert.equal(canResume(), false);
    sale.register.station.id = 'front';
    assert.equal(canResume(), true);
    if (previous) {
      await previous.recover();
      assert.equal(calls.length, 0);
      await cards.capture().recover();
      assert.deepEqual(receipts, [{receipt: paid.receipt, binding: 'owner'}]);
    } else {
      assert.deepEqual(await cards.recoverHeld(waiting), {receipt: paid.receipt});
    }
    assert.deepEqual(calls, [{
      path: '/api/square-terminal/recover',
      body: {cartId: waiting.id, attemptId: waiting.squarePayment.id},
      method: undefined
    }]);
  });
}

for (const provider of Object.keys(CARD_TERMINALS)) {
  test(provider + ' keeps a pending start when a former cashier’s recovery read is rejected', async t => {
    const query = Promise.withResolvers();
    const failedRead = Promise.withResolvers();
    const {connect, calls, sale, updates} = register(t, provider, ({method}) => {
      if (method !== 'GET') throw Error('Start reply lost');
      query.resolve();
      return failedRead.promise;
    });
    const cards = connect();
    const start = cards.capture().start(provider);
    await query.promise;
    sale.binding = 'employee-two';
    const failure = provider === 'square' ? {status: 404} : {code: 'REGISTER_CART_OTHER_STATION'};
    failedRead.reject(Object.assign(Error('Former session ended'), failure));
    await start;
    assert.equal(calls.length, 2);
    assert.equal(cards.locked(sale.cart), true);
    assert.equal(connect().pendingCartId, sale.cart.id);
    assert.deepEqual(updates, []);
  });

  test(provider + ' retries a lost start after reload with the original request and amount', async t => {
    let offline = true;
    const {connect, calls, sale, waiting, field} = register(t, provider, ({body}) => {
      if (offline) throw Error('Reply lost');
      return {cart: {...waiting, [field]: {...waiting[field], requestId: body.requestId}}};
    });
    const first = connect();
    await assert.rejects(first.capture().start(provider), /Reply lost/);
    assert.equal(first.locked(sale.cart), true);
    assert.equal(calls[1].method, 'GET');
    const retry = connect();
    assert.equal(retry.pendingCartId, sale.cart.id);
    const other = provider === 'stripe' ? 'square' : 'stripe';
    await assert.rejects(retry.capture().start(other), /earlier card request/);
    offline = false;
    await retry.capture().check();
    assert.equal(calls.length, 3);
    assert.deepEqual(calls[2], calls[0]);
    assert.equal(calls[0].path, '/api/register/carts/' + sale.cart.id + '/' + provider + '/start');
    assert.equal(calls[0].body.expectedTotalCents, 1359);
    assert.equal(calls[0].body.expectedRevision, 9);
    assert.ok(calls[0].body.requestId);
    assert.equal(connect().pendingCartId, undefined);
    assert.equal(retry.locked(sale.cart), true);
  });

  test(provider + ' combines simultaneous checks and suppresses cancellation after payment', async t => {
    const pending = Promise.withResolvers();
    const {connect, calls, sale, waiting, paid, receipts} = register(t, provider, () => pending.promise);
    sale.cart = waiting;
    const view = connect().capture();
    const actions = [view.check(), view.check(), view.cancel()];
    pending.resolve(paid);
    await Promise.all(actions);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].path, '/api/register/carts/' + waiting.id + '/' + provider + '/status');
    assert.deepEqual(receipts, [{receipt: paid.receipt, binding: 'employee-one'}]);
  });

  test(provider + ' ignores stale payment and receipt replies after a staff, station or cart change', async t => {
    const pending = Promise.withResolvers();
    const {connect, calls, sale, waiting, paid, receipts, updates} = register(t, provider, ({method}) =>
      method === 'GET' ? pending.promise : {cart: paid.cart});
    sale.cart = waiting;
    const cards = connect();
    const view = cards.capture();
    const check = view.check();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls.at(-1).path, '/api/register/sales/' + paid.cart.saleId + '/receipt');
    sale.binding = 'employee-two';
    pending.resolve(paid.receipt);
    await check;
    await view.cancel();
    const second = cards.capture();
    sale.register.station.id = 'back';
    await second.check();
    const third = cards.capture();
    sale.cart = {...waiting, id: randomUUID()};
    await third.cancel();
    assert.equal(calls.length, 2);
    assert.deepEqual(receipts, []);
    assert.deepEqual(updates, []);
    assert.equal(cards.locked(sale.cart), true);
  });
}
