import test from 'node:test';
import assert from 'node:assert/strict';
import {createKioskQueueApi} from '../lib/kiosk-queue.mjs';

const customer = {
  senderName: 'Test sender', recipientName: 'Test recipient',
  street1: '400 Pine Street', city: 'Seattle', state: 'WA', postalCode: '98101',
};

function fixture() {
  let time = 1000;
  const queue = createKioskQueueApi({now: () => time});
  const entry = queue.submit(customer);
  const session = {id: 'counter-a', counterActor: {staffId: 'alex', authGeneration: 1}};
  async function request(method, suffix, payload = {}, operator = session) {
    let result;
    const response = {
      writeHead(status, headers) {
        assert.equal(status, 200);
        assert.equal(headers['Cache-Control'], 'no-store');
      },
      end(body) { result = JSON.parse(body); },
    };
    const url = new URL('/api/kiosk/queue' + suffix, 'http://localhost');
    assert.equal(await queue.handle({method, headers: {}}, response, url, operator, payload), true);
    return result;
  }
  return {
    queue, entry,
    advance(ms) { time += ms; },
    reserve: () => request('POST', '/' + entry.id + '/reserve'),
    claim: (token, operator) => request('POST', '/' + entry.id + '/claim', {token}, operator),
    dismiss: () => request('DELETE', '/' + entry.id),
    list: () => request('GET', ''),
  };
}

test('only the reserving clerk can finish a walk-in transfer and queue views never disclose its token', async () => {
  const {queue, entry, reserve, claim, dismiss, list} = fixture();
  const invalid = {code: 'KIOSK_RESERVATION_INVALID', status: 409};
  const busy = {code: 'KIOSK_ENTRY_RESERVED', status: 409};
  await assert.rejects(claim(), invalid);
  const ticket = await reserve();
  assert.deepEqual(ticket.entry, entry);
  assert.equal(typeof ticket.token, 'string');
  assert.ok(ticket.token.length >= 32);
  const waiting = await list();
  assert.equal(waiting.count, 1);
  assert.deepEqual(waiting.entries, [{...entry, reserved: true}]);
  assert.deepEqual(queue.list(), waiting.entries);
  assert.ok(!JSON.stringify(waiting).includes(ticket.token));
  await assert.rejects(reserve(), busy);
  await assert.rejects(dismiss(), busy);
  assert.throws(() => queue.claim(entry.id), busy);
  await assert.rejects(claim(), invalid);
  await assert.rejects(claim('wrong'), invalid);
  await assert.rejects(claim(ticket.token, {id: 'counter-a', counterActor: {staffId: 'jo'}}), invalid);
  await assert.rejects(claim(ticket.token, {id: 'counter-b', counterActor: {staffId: 'alex', authGeneration: 1}}), invalid);
  const received = await claim(ticket.token);
  assert.deepEqual(received.entry, {...entry, claimedAt: 1000});
  assert.deepEqual(queue.list(), []);
  await assert.rejects(claim(ticket.token), {code: 'KIOSK_ENTRY_NOT_FOUND'});
});

test('an interrupted walk-in transfer retains its place and capacity and can be retried after 30 seconds', async () => {
  const {queue, entry, reserve, claim, advance, list} = fixture();
  const rest = Array.from({length: 49}, () => queue.submit(customer));
  const interrupted = await reserve();
  assert.throws(() => queue.submit(customer), {code: 'KIOSK_QUEUE_FULL'});
  advance(29_999);
  assert.equal((await list()).entries[0].reserved, true);
  advance(1);
  assert.deepEqual(queue.list(), [entry, ...rest]);
  await assert.rejects(claim(interrupted.token), {code: 'KIOSK_RESERVATION_INVALID'});
  const retry = await reserve();
  assert.notEqual(retry.token, interrupted.token);
  await assert.rejects(claim(interrupted.token), {code: 'KIOSK_RESERVATION_INVALID'});
  await claim(retry.token);
  assert.deepEqual(queue.list(), rest);
});
