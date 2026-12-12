import assert from 'node:assert/strict';
import test from 'node:test';
import { createRegisterTenders } from '../dist/register-tenders-ui.mjs';
import { createRegisterCardPayments } from '../dist/register-card-payments.mjs';
import { createSaleLines } from '../dist/register-sale-lines-ui.mjs';
import { filterSaleProducts } from '../dist/register-sale-products-ui.mjs';

// Exercise the real form callbacks without connecting a card terminal or a store.
function controls(t) {
  const previous = globalThis.document;
  const nodes = [];
  function createElement() {
    const node = new EventTarget();
    Object.assign(node, {
      children: [],
      dataset: {},
      classList: { add() {} },
      setAttribute(name, value) { this[name] = value; },
      append(...children) { this.children.push(...children); },
      prepend(...children) { this.children.unshift(...children); },
      querySelector(selector) { return this.children.find(child => '.' + child.className === selector); },
      focus() { document.activeElement = this; },
      click() { this.dispatchEvent(new Event('click')); },
    });
    nodes.push(node);
    return node;
  }
  globalThis.document = { createElement, createElementNS: createElement };
  t.after(() => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  });
  return {
    root: createElement(),
    nodes,
    find: id => nodes.find(node => node.id === id),
    button: label => nodes.find(node => node.textContent === label),
  };
}

function checkout(t, { allowCheck = true, needsDrawerCount = false } = {}) {
  const ui = controls(t);
  const sale = { total: 1050, scansSaved: true, payments: [], warnings: [] };
  const append = createRegisterTenders({
    getTotal: () => sale.total,
    deliberateForm: (form, button, callback) => button.addEventListener('click', callback),
    scanPaymentGuard: () => sale.scansSaved,
    notice: warning => sale.warnings.push(warning),
    clearNotice: () => {},
    onPay: payment => sale.payments.push(payment),
  });
  append(ui.root, { allowCheck, needsDrawerCount });
  return { ...ui, sale };
}

test('previewing a cash/card balance never fills or submits a real check and cash payment', t => {
  const { nodes, find, button, sale } = checkout(t);
  const ids = nodes.map(node => node.id).filter(Boolean);
  assert.equal(new Set(ids).size, ids.length);
  const preview = find('register-card-calculator-cash');
  preview.value = '3.25';
  preview.dispatchEvent(new Event('input'));
  assert.ok(nodes.some(node => node.textContent?.includes('$7.25 would remain. No cash has been recorded. Pay by card uses the full $10.50.')));
  const cash = find('register-split-cash');
  assert.equal(cash.value, '');
  find('register-split-check').value = '7.25';
  find('register-split-reference').value = ' 123 ';
  button('Finish split payment').click();
  assert.equal(document.activeElement, cash);
  assert.equal(sale.payments.length, 0);
  cash.value = '4.00';
  button('Finish split payment').click();
  assert.deepEqual(sale.payments, [{ tenders: [
    { method: 'check', amountCents: 725, reference: '123' },
    { method: 'cash', amountCents: 400 },
  ] }]);
});

test('calculating a card balance never records cash or changes the payment amount', async t => {
  const { nodes, find, sale } = checkout(t);
  sale.total = 600;
  const preview = find('register-card-calculator-cash');
  preview.value = '2.00';
  preview.dispatchEvent(new Event('input'));
  assert.ok(nodes.some(node => node.textContent ===
    'Estimate only. With $2.00 in cash, $4.00 would remain. No cash has been recorded. Pay by card uses the full $6.00.'));
  assert.equal(find('register-cash-received').value, '');
  assert.equal(find('register-split-cash').value, '');
  assert.equal(sale.total, 600);
  assert.deepEqual(sale.payments, []);
  const cart = { id: crypto.randomUUID(), status: 'open', revision: 1, totalCents: sale.total };
  const requests = [];
  const register = { station: { id: 'front' }, stripeTerminal: { available: false } };
  const controller = createRegisterCardPayments({
    getSale: () => ({ cart, register, binding: 'clerk', screen: 'sale' }),
    canStart: () => true,
    onSending() {},
    onCart() {},
    api: async (path, body) => {
      requests.push({ path, body });
      return { cart: { ...cart, stripePayment: { id: crypto.randomUUID(), requestId: body.requestId, status: 'pending' } } };
    },
  });
  await controller.capture().start('stripe');
  assert.equal(requests.length, 0);
  register.stripeTerminal.available = true;
  await controller.capture().start('stripe');
  assert.equal(requests.length, 1);
  assert.equal(requests[0].path, '/api/register/carts/' + cart.id + '/stripe/start');
  assert.equal(requests[0].body.expectedTotalCents, 600);
});

test('every tender checks waiting scans and uses the latest cart total', t => {
  const { find, button, sale } = checkout(t);
  sale.scansSaved = false;
  find('register-cash-received').value = '11.00';
  find('register-check-number').value = '123';
  find('register-split-check').value = '5.00';
  find('register-split-reference').value = '123';
  find('register-split-cash').value = '6.00';
  for (const label of ['Finish cash sale', 'Record check payment', 'Finish split payment']) {
    button(label).click();
  }
  assert.equal(sale.payments.length, 0);
  sale.scansSaved = true;
  sale.total = 1225;
  button('Finish cash sale').click();
  assert.equal(document.activeElement, find('register-cash-received'));
  assert.equal(sale.payments.length, 0);
  button('Exact cash').click();
  assert.equal(find('register-cash-received').value, '12.25');
  button('Finish cash sale').click();
  assert.deepEqual(sale.payments, [{ tenderType: 'cash', tenderedCents: 1225 }]);
});

test('a drawer awaiting its opening count blocks the cash split but allows a check', t => {
  const { find, button, sale } = checkout(t, { needsDrawerCount: true });
  assert.equal(find('register-split-check'), undefined);
  assert.equal(find('register-split-cash'), undefined);
  button('Record check payment').click();
  assert.equal(document.activeElement, find('register-check-number'));
  assert.equal(sale.payments.length, 0);
  find('register-check-number').value = '987';
  button('Record check payment').click();
  assert.deepEqual(sale.payments, [{ tenders: [{ method: 'check', amountCents: 1050, reference: '987' }] }]);
});

test('linked shipment charges, service charges and retail items use different editing actions', t => {
  const { root, nodes, button } = controls(t);
  const changes = [];
  const list = createSaleLines({
    isOpen: () => true,
    setQuantity: (id, amount) => changes.push([id, amount]),
    removeShipping: id => changes.push(['shipment', id]),
    isDiscountableLine: line => line.kind === 'retail',
    openDiscount: id => changes.push(['discount', id]),
  });
  const lines = ['retail', 'shipping', 'packing', 'source'].map(kind => ({
    id: kind, kind, name: kind, quantity: 1, subtotalCents: 225, unitPriceCents: 225,
    shipping: kind === 'shipping' ? { shipmentId: 's-1' } : undefined,
  }));
  list.append(root, { id: 'c-1', lines });
  assert.equal(nodes.filter(node => node.className === 'register-qty-input').length, 1);
  button('+').click();
  nodes.find(node => node.dataset.discountLine === 'retail').click();
  button('Remove shipping from this sale').click();
  button('Remove this service charge').click();
  assert.deepEqual(changes, [['retail', 2], ['discount', 'retail'], ['shipment', 's-1'], ['source', 0]]);
});

test('search by name, primary or alternate barcode respects category, input order and favorites', () => {
  const items = [
    { id: 'a', name: 'Paper Tape', barcode: 'X01', retailCategoryId: 'office' },
    { id: 'b', name: 'Clear Tape' },
    { id: 'c', name: 'Box', retailCategoryId: 'shipping' },
  ];
  const codes = [
    { itemId: 'c', code: 'TAPE-BUNDLE' },
    { itemId: 'c', code: 'TAPE-NEW' },
    { itemId: 'retired', code: 'TAPE' },
  ];
  assert.deepEqual(filterSaleProducts(items, { text: 'tape', codes }), items);
  assert.deepEqual(filterSaleProducts(items, { category: 'shipping', text: 'tape', codes }), [items[2]]);
  assert.deepEqual(filterSaleProducts(items, { category: 'uncategorized', text: 'tape', codes }), [items[1]]);
  assert.deepEqual(filterSaleProducts(items, { text: 'x01' }), [items[0]]);
  assert.deepEqual(filterSaleProducts([items[2], items[0]], { text: '', codes }), [items[2], items[0]]);
});
