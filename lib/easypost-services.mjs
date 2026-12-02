// ShipSimple 3.6 EasyPost Shipping Services Config — Sidecar Persistence & API
// Stored cleanly alongside '-Visuals' outside immutable financial register journals.

import {mkdir, readFile, rename, unlink, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {normalizeEasyPostServicesConfig} from '../dist/easypost-services-core.mjs';

const WINDOWS_RETRY_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
const WINDOWS_BACKOFF_MS = [15, 40, 80, 160];

async function atomicWriteJson(filePath, data) {
  await mkdir(path.dirname(filePath), {recursive: true});
  const tmp = path.join(path.dirname(filePath), `.easypost-services-${randomUUID()}.tmp`);
  await writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
  try {
    for (let attempt = 0; ; attempt++) {
      try {
        await rename(tmp, filePath);
        return;
      } catch (err) {
        if (process.platform !== 'win32' || !WINDOWS_RETRY_CODES.has(err?.code) || attempt >= WINDOWS_BACKOFF_MS.length) {
          throw err;
        }
        await new Promise(resolve => setTimeout(resolve, WINDOWS_BACKOFF_MS[attempt]));
      }
    }
  } catch (err) {
    try { await unlink(tmp); } catch {}
    throw err;
  }
}

export function createEasyPostServicesStore({directory = null, now = Date.now} = {}) {
  const filePath = directory ? path.join(directory, 'easypost-services.json') : null;
  let state = normalizeEasyPostServicesConfig({});
  let loaded = !filePath;
  let writeQueue = Promise.resolve();

  async function ensureLoaded() {
    if (loaded) return state;
    loaded = true;
    try {
      const raw = await readFile(filePath, 'utf8');
      state = normalizeEasyPostServicesConfig(JSON.parse(raw));
    } catch (err) {
      if (err?.code !== 'ENOENT') state = normalizeEasyPostServicesConfig({});
    }
    return state;
  }

  function enqueue(work) {
    const run = writeQueue.then(work, work);
    writeQueue = run.catch(() => {});
    return run;
  }

  return {
    async read() {
      await ensureLoaded();
      return structuredClone(state);
    },
    async save(input = {}) {
      return enqueue(async () => {
        await ensureLoaded();
        const next = normalizeEasyPostServicesConfig({...input, updatedAt: now()});
        state = next;
        if (filePath) await atomicWriteJson(filePath, state);
        return structuredClone(state);
      });
    },
  };
}

const sendJson = (res, status, data) => {
  res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
  res.end(JSON.stringify(data));
  return true;
};

export function createEasyPostServicesApi({directory = null, security, now = Date.now} = {}) {
  const store = createEasyPostServicesStore({directory, now});
  return {
    store,
    async handle(req, res, url, session, payload) {
      if (url.pathname !== '/api/easypost-services') return false;
      if (req.method === 'GET') {
        const config = await store.read();
        return sendJson(res, 200, config);
      }
      if (req.method === 'POST') {
        security.requireManager(session);
        security.rateLimit(session, 'easypost-services', {limit: 60, windowMs: 60000});
        const config = await store.save(payload || {});
        return sendJson(res, 200, config);
      }
      return false;
    },
  };
}
