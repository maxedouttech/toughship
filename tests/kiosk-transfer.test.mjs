import test from 'node:test';
import assert from 'node:assert/strict';
import {createKioskQueueApi} from '../lib/kiosk-queue.mjs';
import {kioskShipmentFields, kioskTransferProblem, transferKioskTicket} from '../dist/kiosk-queue-ui.mjs';

const details = {
  senderName: 'Walk-in customer', senderPhone: '2095550123',
  recipientName: 'Test recipient', recipientCompany: 'Example Studio',
  street1: '400 Pine St', street2: 'Unit 201', city: 'Seattle',
  state: 'wa', postalCode: '98101', contents: 'Books',
  declaredValue: '75', servicePref: 'signature',
};

function walkInTransfer() {
  let time = 1000;
  const queue = createKioskQueueApi({now: () => time});
  const {id} = queue.submit(details);
  const events = [];
  async function api(path, payload) {
    const res = {writeHead() {}, end(json) { this.json = JSON.parse(json); }};
    events.push(path.split('/').pop());
    await queue.handle({method: 'POST'}, res, new URL(path, 'http://localhost'), {}, payload);
    return res.json;
  }
  const options = {
    id, api, current: () => true, now: () => time, check: () => '',
    apply: entry => { assert.equal(entry.id, id); events.push('fill'); }
  };
  return {queue, options, events, advance: ms => { time += ms; }};
}

test('interrupted walk-in loads leave the ticket available after the hold', async () => {
  for (const reason of ['switch', 'lost reply', 'slow reply', 'new shipment', 'form error']) {
    const {options, queue, events, advance} = walkInTransfer();
    const api = options.api;
    options.api = async (...args) => {
      const reply = await api(...args);
      if (reason === 'lost reply') throw new Error('Disconnected');
      if (reason === 'slow reply') advance(26000);
      return reply;
    };
    options.current = () => reason !== 'switch';
    if (reason === 'new shipment') options.check = () => 'A shipment is already open.';
    if (reason === 'form error') options.apply = () => { throw new Error('Form unavailable'); };
    if (reason === 'switch') assert.equal(await transferKioskTicket(options), undefined);
    else await assert.rejects(transferKioskTicket(options), /Disconnected|too long|already open|unavailable/);
    assert.deepEqual(events, ['reserve'], reason);
    advance(31000);
    assert.equal(queue.list()[0].id, options.id, reason);
    const next = await transferKioskTicket({
      ...options, api, current: () => true, check: () => '', apply: () => events.push('fill')
    });
    assert.equal(next.confirmed, true);
    assert.deepEqual(events, ['reserve', 'reserve', 'fill', 'claim']);
    assert.equal(queue.list().length, 0);
  }
});

test('a dropped acknowledgment never fills the same walk-in twice', async () => {
  const {options, events, queue} = walkInTransfer();
  const api = options.api;
  options.api = async (path, payload) => {
    const reply = await api(path, payload);
    if (path.endsWith('/claim')) throw new Error('Connection closed');
    return reply;
  };
  const result = await transferKioskTicket(options);
  assert.equal(result.confirmed, false);
  assert.equal(queue.list().length, 0);
  assert.deepEqual(events, ['reserve', 'fill', 'claim']);
});

test('a walk-in ticket fills the same address and service fields used by the counter', () => {
  const entry = createKioskQueueApi().submit(details);
  assert.deepEqual(kioskShipmentFields(entry), {
    'counter-sender-name': details.senderName,
    'counter-sender-phone': details.senderPhone,
    country: 'US', destination: '98101',
    'counter-recipient-name': details.recipientName,
    'counter-recipient-company': details.recipientCompany,
    destinationStreet: details.street1, destinationStreet2: details.street2,
    destinationCity: 'Seattle', destinationState: 'WA',
    contents: 'Books', declaredValue: '75.00', signature: 'signature',
  });
});

test('protect the current draft and check field compatibility before consuming a ticket', () => {
  const queue = createKioskQueueApi();
  const entry = queue.submit(details);
  const form = Object.fromEntries(Object.keys(kioskShipmentFields(entry)).map(id => [id, {value: ''}]));
  form.country = {value: 'US', options: [{value: 'US'}]};
  form.signature.value = 'none';
  const field = id => form[id];
  assert.equal(kioskTransferProblem(entry, field), '');
  for (const key of ['counter-recipient-name', 'counter-sender-street', 'destinationStreet',
    'counter-recipient-email', 'weightLb', 'length', 'declaredValue']) {
    form[key] = {value: '1'};
    assert.match(kioskTransferProblem(entry, field), /already open/);
    form[key].value = '';
  }
  assert.match(kioskTransferProblem({...entry, recipient: {...entry.recipient, country: 'CA'}}, field), /review/);
  form.destinationStreet.maxLength = 4;
  assert.match(kioskTransferProblem(entry, field), /review/);
  delete form.destinationStreet;
  assert.match(kioskTransferProblem(entry, field), /review/);
  assert.deepEqual(queue.list(), [entry]);
});

test('a full walk-in line keeps all existing tickets, including on invalid submission', () => {
  const queue = createKioskQueueApi();
  const entries = Array.from({length: 50}, () => queue.submit(details));
  assert.throws(() => queue.submit({}), {code: 'SENDER_REQUIRED'});
  assert.throws(() => queue.submit(details), {code: 'KIOSK_QUEUE_FULL'});
  assert.deepEqual(queue.list(), entries);
  queue.claim(entries[0].id);
  const next = queue.submit(details);
  assert.equal(queue.list().at(-1).id, next.id);
});
