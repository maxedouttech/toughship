import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import http from 'node:http';
import {once} from 'node:events';
import {mkdtemp, readFile, readdir, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {PUBLIC_RELEASE_VERSION} from '../lib/app-version.mjs';
import {
  compareSemver,
  createGitHubOtaUpdater,
  isNewerPublicRelease,
  isTrustedGitHubUrl,
  parseSemver,
  parseSha256Sidecar,
} from '../lib/github-ota.mjs';
import {createAppServer} from '../server.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {hashPin} from '../lib/security.mjs';

function makeResponse(status, body, headers = {}) {
  const map = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body), 'utf8');
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: {get: name => map.get(String(name).toLowerCase()) ?? null},
    async json() { return JSON.parse(buf.toString('utf8')); },
    async text() { return buf.toString('utf8'); },
    async arrayBuffer() { return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength); },
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(buf));
        controller.close();
      },
    }),
  };
}

test('semver parsing, comparison, URL allowlist, and SHA-256 sidecar validation', () => {
  assert.equal(parseSemver('v1.0.0').normalized, '1.0.0');
  assert.equal(parseSemver('not-a-version'), null);
  assert.equal(compareSemver('v1.0.1', '1.0.0'), 1);
  assert.equal(compareSemver('v1.0.0', 'v1.0.0'), 0);
  assert.equal(compareSemver('v1.0.1-rc.1', 'v1.0.1'), -1);
  assert.equal(isNewerPublicRelease('v1.0.1', '1.0.0'), true);
  assert.equal(isNewerPublicRelease('v1.0.0', '1.0.0'), false);
  assert.equal(isNewerPublicRelease('v0.9.9', '1.0.0'), false);

  assert.equal(isTrustedGitHubUrl('https://api.github.com/repos/maxedouttech/toughship/releases/latest'), true);
  assert.equal(isTrustedGitHubUrl('https://github.com/maxedouttech/toughship/releases/download/v1.0.1/ToughShip-Setup-v1.0.1.exe'), true);
  assert.equal(isTrustedGitHubUrl('https://objects.githubusercontent.com/github-production-release-asset-123/file.exe'), true);
  assert.equal(isTrustedGitHubUrl('http://github.com/maxedouttech/toughship/releases/latest'), false);
  assert.equal(isTrustedGitHubUrl('https://github.com/otheruser/evil/releases/latest'), false);
  assert.equal(isTrustedGitHubUrl('https://github.com.evil.example/maxedouttech/toughship/file.exe'), false);

  const hash = 'a'.repeat(64);
  assert.equal(parseSha256Sidecar(`${hash}  ToughShip-Setup-v1.0.1.exe\n`, 'ToughShip-Setup-v1.0.1.exe'), hash);
  assert.equal(parseSha256Sidecar(`${hash}  OtherFile.exe\n`, 'ToughShip-Setup-v1.0.1.exe'), null);
  assert.equal(parseSha256Sidecar(`invalid line`, 'ToughShip-Setup-v1.0.1.exe'), null);
});

test('GitHub OTA updater downloads across trusted redirect, verifies SHA-256, and launches silent installer', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'toughship-ota-ok-'));
  t.after(() => rm(dir, {recursive: true, force: true}));

  const payload = Buffer.from('MZ-FAKE-TOUGHSHIP-INSTALLER-PAYLOAD-101');
  const sha = createHash('sha256').update(payload).digest('hex');

  const releaseJson = {
    tag_name: 'v1.0.1',
    name: 'ToughShip v1.0.1',
    published_at: '2026-12-03T12:00:00Z',
    html_url: 'https://github.com/maxedouttech/toughship/releases/tag/v1.0.1',
    body: '- Faster startup\n- Star & Epson polish',
    assets: [
      {
        name: 'ToughShip-Setup-v1.0.1.exe',
        size: payload.length,
        digest: `sha256:${sha}`,
        browser_download_url: 'https://github.com/maxedouttech/toughship/releases/download/v1.0.1/ToughShip-Setup-v1.0.1.exe',
      },
      {
        name: 'ToughShip-Setup-v1.0.1.exe.sha256',
        size: 95,
        browser_download_url: 'https://github.com/maxedouttech/toughship/releases/download/v1.0.1/ToughShip-Setup-v1.0.1.exe.sha256',
      },
    ],
  };

  const fetchImpl = async url => {
    if (url === 'https://api.github.com/repos/maxedouttech/toughship/releases/latest') {
      return makeResponse(200, releaseJson);
    }
    if (url.endsWith('.sha256')) {
      return makeResponse(200, `${sha}  ToughShip-Setup-v1.0.1.exe\n`);
    }
    if (url.startsWith('https://github.com/')) {
      return makeResponse(302, '', {location: 'https://objects.githubusercontent.com/asset/ToughShip-Setup-v1.0.1.exe'});
    }
    if (url.startsWith('https://objects.githubusercontent.com/')) {
      return makeResponse(200, payload, {'content-length': String(payload.length)});
    }
    throw new Error('Unexpected URL: ' + url);
  };

  let launched = null;
  let beforeInstallCalled = false;
  const updater = createGitHubOtaUpdater({
    publicVersion: '1.0.0',
    downloadDir: dir,
    fetchImpl,
    enabled: true,
    installLauncher: (installerPath, meta) => { launched = {installerPath, meta}; },
    onBeforeInstall: () => { beforeInstallCalled = true; },
  });

  const checked = await updater.check({force: true});
  assert.equal(checked.state, 'available');
  assert.equal(checked.updateAvailable, true);
  assert.equal(checked.latest.tag, 'v1.0.1');
  assert.equal(checked.latest.checksumAvailable, true);

  const installed = await updater.startInstall({autoLaunch: true});
  assert.equal(installed.state, 'installing');
  assert.equal(installed.progress.percent, 100);
  assert.ok(launched);
  assert.equal(path.basename(launched.installerPath), 'ToughShip-Setup-v1.0.1.exe');
  assert.equal(launched.meta.sha256, sha);
  assert.deepEqual(await readFile(launched.installerPath), payload);
  await new Promise(resolve => setTimeout(resolve, 1300));
  assert.equal(beforeInstallCalled, true);
});

test('GitHub OTA updater rejects tampered binary checksum and untrusted redirect hosts', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'toughship-ota-bad-'));
  t.after(() => rm(dir, {recursive: true, force: true}));

  const goodSha = '1'.repeat(64);
  const tamperedPayload = Buffer.from('TAMPERED-BYTES');
  const releaseJson = {
    tag_name: 'v1.0.2',
    name: 'ToughShip v1.0.2',
    html_url: 'https://github.com/maxedouttech/toughship/releases/tag/v1.0.2',
    assets: [
      {
        name: 'ToughShip-Setup-v1.0.2.exe',
        size: tamperedPayload.length,
        browser_download_url: 'https://github.com/maxedouttech/toughship/releases/download/v1.0.2/ToughShip-Setup-v1.0.2.exe',
      },
      {
        name: 'ToughShip-Setup-v1.0.2.exe.sha256',
        size: 95,
        browser_download_url: 'https://github.com/maxedouttech/toughship/releases/download/v1.0.2/ToughShip-Setup-v1.0.2.exe.sha256',
      },
    ],
  };

  let launched = false;
  const tamperedUpdater = createGitHubOtaUpdater({
    publicVersion: '1.0.0',
    downloadDir: dir,
    enabled: true,
    installLauncher: () => { launched = true; },
    fetchImpl: async url => {
      if (url.includes('/releases/latest')) return makeResponse(200, releaseJson);
      if (url.endsWith('.sha256')) return makeResponse(200, `${goodSha}  ToughShip-Setup-v1.0.2.exe\n`);
      return makeResponse(200, tamperedPayload);
    },
  });

  await assert.rejects(() => tamperedUpdater.startInstall(), {code: 'OTA_CHECKSUM_MISMATCH'});
  assert.equal(launched, false);
  assert.deepEqual(await readdir(dir), []);

  const evilRedirectUpdater = createGitHubOtaUpdater({
    publicVersion: '1.0.0',
    downloadDir: dir,
    enabled: true,
    installLauncher: () => { launched = true; },
    fetchImpl: async url => {
      if (url.includes('/releases/latest')) return makeResponse(200, releaseJson);
      if (url.endsWith('.sha256')) return makeResponse(200, `${goodSha}  ToughShip-Setup-v1.0.2.exe\n`);
      return makeResponse(302, '', {location: 'https://evil.example/malware.exe'});
    },
  });
  await assert.rejects(() => evilRedirectUpdater.startInstall(), {code: 'OTA_UNTRUSTED_URL'});
  assert.equal(launched, false);

  let calledFetch = false;
  const disabledUpdater = createGitHubOtaUpdater({
    publicVersion: '1.0.0',
    enabled: false,
    fetchImpl: async () => { calledFetch = true; return makeResponse(200, {}); },
  });
  await disabledUpdater.check({force: true});
  assert.equal(calledFetch, false);
});

test('desktop lifecycle tracks SSE windows, authenticates tray token, and guards OTA install behind manager PIN', async t => {
  const trayToken = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
  let shutdownCalled = false;
  let currentNow = 10000;
  const store = createMemoryStore();
  const pinHash = await hashPin('123456');
  await store.update(data => { data.managerPinHash = pinHash; });

  const payload = Buffer.from('INSTALLER-BYTES');
  const sha = createHash('sha256').update(payload).digest('hex');

  const server = await createAppServer({
    store,
    apiHandler: async (req, res, url, {security, session}) => {
      if (url.pathname === '/api/session' && req.method === 'GET') {
        res.writeHead(200, {'Content-Type': 'application/json'});
        res.end(JSON.stringify({csrfToken: session.csrfToken}));
        return true;
      }
      if (url.pathname === '/api/unlock' && req.method === 'POST') {
        security.assertMutation(req, session);
        const body = await security.readJson(req);
        await security.unlock(session, body.pin);
        res.writeHead(200, {'Content-Type': 'application/json'});
        res.end(JSON.stringify({unlocked: true}));
        return true;
      }
      return false;
    },
    lifecycleOptions: {
      trayToken,
      now: () => currentNow,
      onShutdown: () => { shutdownCalled = true; },
    },
    otaOptions: {
      enabled: true,
      publicVersion: '1.0.0',
      installLauncher: () => {},
      fetchImpl: async url => {
        if (url.includes('/releases/latest')) {
          return makeResponse(200, {
            tag_name: 'v1.0.1',
            name: 'ToughShip v1.0.1',
            html_url: 'https://github.com/maxedouttech/toughship/releases/tag/v1.0.1',
            assets: [
              {name: 'ToughShip-Setup-v1.0.1.exe', size: payload.length, browser_download_url: 'https://github.com/maxedouttech/toughship/releases/download/v1.0.1/ToughShip-Setup-v1.0.1.exe'},
              {name: 'ToughShip-Setup-v1.0.1.exe.sha256', size: 95, browser_download_url: 'https://github.com/maxedouttech/toughship/releases/download/v1.0.1/ToughShip-Setup-v1.0.1.exe.sha256'},
            ],
          });
        }
        if (url.endsWith('.sha256')) return makeResponse(200, `${sha}  ToughShip-Setup-v1.0.1.exe\n`);
        return makeResponse(200, payload);
      },
    },
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;

  // Tray status/shutdown reject missing or wrong token
  assert.equal((await fetch(`${base}/api/lifecycle/status`)).status, 403);
  assert.equal((await fetch(`${base}/api/lifecycle/shutdown`, {method: 'POST'})).status, 403);

  // Open SSE client stream
  const sseReq = http.get({host: '127.0.0.1', port, path: '/api/lifecycle/client'});
  const [sseRes] = await once(sseReq, 'response');
  assert.equal(sseRes.statusCode, 200);

  const openStatus = await (await fetch(`${base}/api/lifecycle/status`, {headers: {'X-ToughShip-Tray-Token': trayToken}})).json();
  assert.equal(openStatus.activeClients, 1);
  assert.equal(openStatus.hadClient, true);
  assert.equal(openStatus.idleMs, 0);
  assert.equal(openStatus.autoExitEligible, true);

  // Close window -> activeClients drops to 0 and idleMs advances
  sseReq.destroy();
  await new Promise(resolve => setTimeout(resolve, 60));
  currentNow += 6000;
  const closedStatus = await (await fetch(`${base}/api/lifecycle/status`, {headers: {'X-ToughShip-Tray-Token': trayToken}})).json();
  assert.equal(closedStatus.activeClients, 0);
  assert.equal(closedStatus.hadClient, true);
  assert.equal(closedStatus.idleMs, 6000);
  assert.equal(closedStatus.autoExitEligible, true);

  // OTA API: check works for any session, install requires unlocked manager when PIN is set
  const sessRes = await fetch(`${base}/api/session`);
  const cookie = sessRes.headers.get('set-cookie').split(';')[0];
  const {csrfToken} = await sessRes.json();
  const headers = {'content-type': 'application/json', cookie, origin: base, 'x-csrf-token': csrfToken};

  const checkRes = await fetch(`${base}/api/ota/check`, {method: 'POST', headers, body: '{}'});
  assert.equal(checkRes.status, 200);
  const checkJson = await checkRes.json();
  assert.equal(checkJson.updateAvailable, true);
  assert.equal(checkJson.managerRequired, true);
  assert.equal(checkJson.managerUnlocked, false);

  const lockedInstall = await fetch(`${base}/api/ota/install`, {method: 'POST', headers, body: '{}'});
  assert.equal(lockedInstall.status, 401);

  // Tray shutdown endpoint triggers graceful shutdown callback
  const shutRes = await fetch(`${base}/api/lifecycle/shutdown`, {method: 'POST', headers: {'X-ToughShip-Tray-Token': trayToken}});
  assert.equal(shutRes.status, 200);
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(shutdownCalled, true);
});

test('public release version stays aligned between lib/app-version.mjs and ShipSimpleTray.cs', async () => {
  const traySource = await readFile(new URL('../windows/native-tray/ShipSimpleTray.cs', import.meta.url), 'utf8');
  const match = /PublicReleaseVersion\s*=\s*"([^"]+)"/.exec(traySource);
  assert.ok(match, 'PublicReleaseVersion constant must exist in ShipSimpleTray.cs');
  assert.equal(match[1], PUBLIC_RELEASE_VERSION);
});
