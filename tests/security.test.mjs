import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {createCipheriv, createDecipheriv, randomBytes} from 'node:crypto';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {Readable} from 'node:stream';
import {createStore, createMemoryStore} from '../lib/store.mjs';
import {createSecurity, hashPin, verifyPin, readJson} from '../lib/security.mjs';

function testCipher() {
  const key = randomBytes(32);
  return {
    id: 'explicit-test-aes-gcm',
    async encrypt(text) {
      const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv);
      const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
    },
    async decrypt(text) {
      const value = Buffer.from(text, 'base64'), cipher = createDecipheriv('aes-256-gcm', key, value.subarray(0, 12));
      cipher.setAuthTag(value.subarray(12, 28));
      return Buffer.concat([cipher.update(value.subarray(28)), cipher.final()]).toString('utf8');
    },
  };
}

function session(security, cookie) {
  const headers = {};
  const value = security.getSession({headers: {cookie}}, {setHeader(name, content) {headers[name] = content;}});
  return {value, headers};
}

test('persistent settings roundtrip with encrypted credentials and serial writes', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'shipsimple-storage-test-'));
  try {
    const cipher = testCipher();
    const store = await createStore({directory, cipher, restrictPermissions: false});
    await Promise.all([
      store.update(data => {data.carriers.fedex = {clientSecret: 'secret-must-never-be-plain'};}),
      store.update(data => {data.settings.businessName = 'Counter shop';}),
    ]);
    const raw = await readFile(path.join(directory, 'settings.protected.json'), 'utf8');
    assert.ok(!raw.includes('secret-must-never-be-plain'));
    assert.ok(!raw.includes('Counter shop'));
    const reopened = await createStore({directory, cipher, restrictPermissions: false});
    assert.equal(reopened.read().carriers.fedex.clientSecret, 'secret-must-never-be-plain');
    assert.equal(reopened.read().settings.businessName, 'Counter shop');
    const copy = reopened.read(); copy.carriers.fedex.clientSecret = 'changed';
    assert.equal(reopened.read().carriers.fedex.clientSecret, 'secret-must-never-be-plain');
    await assert.rejects(store.update(() => {throw new Error('Do not commit');}));
    await store.update(data => {data.settings.businessName = 'Still works';});
    assert.equal(store.read().settings.businessName, 'Still works');
  } finally {await rm(directory, {recursive: true, force: true});}
});

test('corrupt protected settings fail closed without overwriting data', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'shipsimple-corrupt-test-'));
  try {
    const filename = path.join(directory, 'settings.protected.json');
    await writeFile(filename, 'original invalid encrypted settings');
    await assert.rejects(createStore({directory, cipher: testCipher(), restrictPermissions: false}), /have not been replaced/);
    assert.equal(await readFile(filename, 'utf8'), 'original invalid encrypted settings');
  } finally {await rm(directory, {recursive: true, force: true});}
});

test('Windows DPAPI protects settings and reopens with the current Windows user', {skip: process.platform !== 'win32'}, async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'shipsimple-dpapi-étude-test-'));
  try {
    const store = await createStore({directory});
    await store.update(data => {data.carriers.ups = {clientSecret: 'DPAPI-private-test-value'};});
    const raw = await readFile(path.join(directory, 'settings.protected.json'), 'utf8');
    assert.ok(!raw.includes('DPAPI-private-test-value'));
    assert.equal((await createStore({directory})).read().carriers.ups.clientSecret, 'DPAPI-private-test-value');
  } finally {await rm(directory, {recursive: true, force: true});}
});

test('PINs are salted, verified and reject weak setup values', async () => {
  const hash1 = await hashPin('123456'), hash2 = await hashPin('123456');
  assert.notEqual(hash1, hash2);
  assert.ok(!hash1.includes('123456'));
  assert.equal(await verifyPin('123456', hash1), true);
  assert.equal(await verifyPin('123457', hash1), false);
  assert.equal(await verifyPin('123456', 'broken'), false);
  await assert.rejects(hashPin('12345'), error => error.code === 'invalid_pin');
  await assert.rejects(hashPin('abcde!'), error => error.code === 'invalid_pin');
});

test('manager access is one-time setup, expires, locks and rate-limits failed PIN attempts across sessions', async () => {
  let now = 1000000;
  const store = createMemoryStore(), security = createSecurity({store, now: () => now});
  const first = session(security);
  assert.match(first.headers['Set-Cookie'], /HttpOnly; SameSite=Strict/);
  await security.setupManager('123456');
  await assert.rejects(security.setupManager('654321'), error => error.code === 'already_configured');
  await security.unlock(first.value, '123456');
  assert.equal(first.value.managerUnlocked, true);
  now += 30 * 60 * 1000 + 1;
  assert.equal(first.value.managerUnlocked, false);
  assert.throws(() => security.requireManager(first.value), error => error.status === 401);
  for (let n = 0; n < 5; n++) {
    await assert.rejects(security.unlock(session(security).value, '999999'), error => error.status === (n === 4 ? 429 : 401));
  }
  await assert.rejects(security.unlock(first.value, '123456'), error => error.code === 'manager_locked_out');
  now += 15 * 60 * 1000 + 1;
  await security.unlock(first.value, '123456');
  assert.equal(first.value.managerUnlocked, true);
  security.lock(first.value);
  assert.equal(first.value.managerUnlocked, false);
});

test('mutation requests require the exact local Origin and session CSRF token', () => {
  const security = createSecurity({store: createMemoryStore()});
  const {value} = session(security);
  const req = {headers: {host: '127.0.0.1:4173', origin: 'http://127.0.0.1:4173', 'x-csrf-token': value.csrfToken}};
  assert.doesNotThrow(() => security.assertMutation(req, value));
  for (const origin of [undefined, 'https://attacker.example', 'http://localhost:4173']) {
    assert.throws(() => security.assertMutation({headers: {...req.headers, origin}}, value), error => error.code === 'origin_rejected');
  }
  assert.throws(() => security.assertMutation({headers: {...req.headers, 'x-csrf-token': '0'.repeat(64)}}, value), error => error.code === 'csrf_rejected');
  security.rateLimit(value, 'quotes', {limit: 1});
  assert.throws(() => security.rateLimit(value, 'quotes', {limit: 1}), error => error.code === 'rate_limited');
});

test('JSON parsing rejects oversized, non-JSON and invalid payloads', async () => {
  const request = (body, headers = {}) => Object.assign(Readable.from([Buffer.from(body)]), {headers: {'content-type': 'application/json', ...headers}});
  assert.deepEqual(await readJson(request('{"valid":true}')), {valid: true});
  await assert.rejects(readJson(request('[]')), error => error.code === 'invalid_json');
  await assert.rejects(readJson(request('{broken')), error => error.code === 'invalid_json');
  await assert.rejects(readJson(request('{}', {'content-type': 'text/plain'})), error => error.status === 415);
  await assert.rejects(readJson(request('x'.repeat(65537))), error => error.status === 413);
  await assert.rejects(readJson(request('{}', {'content-length': '70000'})), error => error.status === 413);
});

test('clean owner PIN unlock skips redundant settings disk writes while still clearing failed attempts', async () => {
  const base = createMemoryStore();
  let updateCalls = 0;
  const store = {
    ...base,
    update(...args) {
      updateCalls++;
      return base.update(...args);
    },
  };
  const security = createSecurity({store});
  await security.setupManager('123456');
  assert.equal(updateCalls, 1);

  const s1 = session(security).value;
  await security.unlock(s1, '123456');
  assert.equal(s1.managerUnlocked, true);
  assert.equal(updateCalls, 1, 'Clean unlock with zero failed attempts should not rewrite settings.protected.json');

  await assert.rejects(security.unlock(s1, '999999'), error => error.code === 'incorrect_pin');
  assert.equal(updateCalls, 2, 'Failed PIN attempt must persist failedAttempts');
  assert.equal(store.read().managerAuth.failedAttempts, 1);

  await security.unlock(s1, '123456');
  assert.equal(updateCalls, 3, 'Successful unlock after failed attempts must reset failedAttempts on disk');
  assert.equal(store.read().managerAuth.failedAttempts, 0);
});
