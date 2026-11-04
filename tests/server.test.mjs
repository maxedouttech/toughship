import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {mkdtemp, writeFile, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {RUNNING_RELEASE} from '../lib/release-compatibility.mjs';
import {createAppServer} from '../server.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {probeServer} from '../windows/launcher.mjs';
const APP_VERSION=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8')).version;

async function start(t) {
  const directory = await mkdtemp(path.join(tmpdir(), 'shipsimple-server-test-'));
  await writeFile(path.join(directory, 'index.html'), '<!doctype html><title>ShipSimple test</title>');
  await writeFile(path.join(directory, 'app.mjs'), 'export const ready = true;');
  const apiHandler = async (req, res, url, {security, session}) => {
    if (url.pathname === '/api/session' && req.method === 'GET') {
      res.writeHead(200, {'Content-Type': 'application/json'}); res.end(JSON.stringify({csrfToken: session.csrfToken, managerUnlocked: session.managerUnlocked})); return true;
    }
    if (url.pathname === '/api/mutation' && req.method === 'POST') {
      security.assertMutation(req, session);
      const body = await security.readJson(req);
      res.writeHead(200, {'Content-Type': 'application/json'}); res.end(JSON.stringify({value: body.value})); return true;
    }
    if (url.pathname === '/api/failure') throw new Error('PRIVATE-CREDENTIAL-MUST-NOT-LEAK');
    return false;
  };
  const server = await createAppServer({store: createMemoryStore(), apiHandler, publicDir: directory});
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => {await new Promise(resolve => {server.closeAllConnections(); server.close(resolve);}); await rm(directory, {recursive: true, force: true});});
  return {port: server.address().port, base: `http://127.0.0.1:${server.address().port}`};
}

function rawRequest(port, requestPath, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.get({host: '127.0.0.1', port, path: requestPath, headers}, res => {
      let body = ''; res.setEncoding('utf8'); res.on('data', chunk => {body += chunk;}); res.on('end', () => resolve({status: res.statusCode, body}));
    }); req.on('error', reject);
  });
}

test('server serves local files with security headers and a session-free health check', async t => {
  const {base, port} = await start(t);
  const health = await fetch(`${base}/api/health`);
  assert.deepEqual(await health.json(), {app: 'shipsimple', protocol: 2, version:APP_VERSION, status: 'ok',release:RUNNING_RELEASE});
  assert.equal(health.headers.get('set-cookie'), null);
  const page = await fetch(base);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(page.headers.get('cache-control'), 'no-store');
  assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
  const head = await fetch(`${base}/app.mjs`, {method: 'HEAD'});
  assert.equal(head.status, 200); assert.equal(await head.text(), '');
  assert.equal(await probeServer({port}), 'ready');
});

test('server blocks untrusted hostnames, path traversal and files outside public assets', async t => {
  const {base, port} = await start(t);
  assert.equal((await rawRequest(port, '/', {host: `attacker.example:${port}`})).status, 403);
  for (const requestPath of ['/%2e%2e%5cpackage.json', '/%252e%252e/package.json', '/package.json', '/server.mjs', '/%00index.html', '/%E0%A4%A']) {
    const response = await rawRequest(port, requestPath);
    assert.ok([400, 404].includes(response.status), `${requestPath}: ${response.status}`);
    assert.ok(!response.body.includes('ShipSimple test'));
  }
  assert.equal((await fetch(base, {method: 'POST'})).status, 405);
});

test('API session cookies and CSRF protect local mutations; unexpected errors are redacted', async t => {
  const {base} = await start(t);
  const response = await fetch(`${base}/api/session`);
  const cookie = response.headers.get('set-cookie').split(';')[0];
  const {csrfToken} = await response.json();
  const headers = {'content-type': 'application/json', cookie, origin: base, 'x-csrf-token': csrfToken};
  const valid = await fetch(`${base}/api/mutation`, {method: 'POST', headers, body: JSON.stringify({value: 42})});
  assert.equal(valid.status, 200); assert.deepEqual(await valid.json(), {value: 42});
  const crossOrigin = await fetch(`${base}/api/mutation`, {method: 'POST', headers: {...headers, origin: 'https://evil.example'}, body: '{}'});
  assert.equal(crossOrigin.status, 403);
  const missingOrigin = {...headers}; delete missingOrigin.origin;
  assert.equal((await fetch(`${base}/api/mutation`, {method: 'POST', headers: missingOrigin, body: '{}'})).status, 403);
  const large = await fetch(`${base}/api/mutation`, {method: 'POST', headers, body: JSON.stringify({data: 'x'.repeat(70000)})});
  assert.equal(large.status, 413);
  const failure = await fetch(`${base}/api/failure`);
  assert.equal(failure.status, 500); assert.ok(!(await failure.text()).includes('PRIVATE-CREDENTIAL'));
});

test('launcher refuses an unrelated service using the requested port', async t => {
  const server = http.createServer((_req, res) => res.end('unrelated service'));
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  assert.equal(await probeServer({port: server.address().port}), 'occupied');
});

test('launcher identifies a previous ShipSimple version instead of silently opening old code',async t=>{
  const server=http.createServer((_req,res)=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify({app:'shipsimple',protocol:2,status:'ok'}));});
  server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(resolve=>server.close(resolve)));
  assert.equal(await probeServer({port:server.address().port}),'outdated');
});
