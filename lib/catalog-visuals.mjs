// ShipSimple 3.4 Retail Item Photos & Category Icons — Sidecar Persistence & API
// Stored outside the immutable financial register journal (ancillary '-Visuals' sibling)
// so photos never bloat financial events or disturb strict backup directory allowlists.

import {mkdir, readFile, rename, unlink, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {
  isValidVisualColor,
  isValidVisualIcon,
  validateVisualPhotoDataUrl,
} from '../dist/catalog-visuals-core.mjs';
import {assertCatalogOwnerNow} from './retail-inventory.mjs';

const UUID_RE = /^[a-f0-9-]{36}$/i;
const MAX_ITEMS = 600;
const MAX_CATEGORIES = 200;
const WINDOWS_RETRY_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
const WINDOWS_BACKOFF_MS = [15, 40, 80, 160];

export class CatalogVisualsError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = 'CatalogVisualsError';
    this.code = code;
    this.status = status;
  }
}

function emptyState() {
  return {version: 1, items: {}, categories: {}, updatedAt: null};
}

function sanitizeStored(raw) {
  const out = emptyState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  if (raw.items && typeof raw.items === 'object' && !Array.isArray(raw.items)) {
    let count = 0;
    for (const [id, entry] of Object.entries(raw.items)) {
      if (count >= MAX_ITEMS || !UUID_RE.test(id) || !entry || typeof entry !== 'object') continue;
      const clean = {};
      if (isValidVisualIcon(entry.icon)) clean.icon = entry.icon;
      if (isValidVisualColor(entry.color)) clean.color = entry.color;
      if (typeof entry.photoDataUrl === 'string' && entry.photoDataUrl) {
        const check = validateVisualPhotoDataUrl(entry.photoDataUrl);
        if (check.ok && check.dataUrl) clean.photoDataUrl = check.dataUrl;
      }
      if (Object.keys(clean).length) {
        clean.updatedAt = Number.isFinite(entry.updatedAt) ? entry.updatedAt : null;
        out.items[id.toLowerCase()] = clean;
        count++;
      }
    }
  }
  if (raw.categories && typeof raw.categories === 'object' && !Array.isArray(raw.categories)) {
    let count = 0;
    for (const [id, entry] of Object.entries(raw.categories)) {
      if (count >= MAX_CATEGORIES || !UUID_RE.test(id) || !entry || typeof entry !== 'object') continue;
      const clean = {};
      if (isValidVisualIcon(entry.icon)) clean.icon = entry.icon;
      if (isValidVisualColor(entry.color)) clean.color = entry.color;
      if (Object.keys(clean).length) {
        clean.updatedAt = Number.isFinite(entry.updatedAt) ? entry.updatedAt : null;
        out.categories[id.toLowerCase()] = clean;
        count++;
      }
    }
  }
  out.updatedAt = Number.isFinite(raw.updatedAt) ? raw.updatedAt : null;
  return out;
}

async function atomicWriteJson(filePath, data) {
  await mkdir(path.dirname(filePath), {recursive: true});
  const tmp = path.join(path.dirname(filePath), `.catalog-visuals-${randomUUID()}.tmp`);
  const json = JSON.stringify(data, null, 2);
  await writeFile(tmp, json, 'utf8');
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

export function createCatalogVisualsStore({directory = null, now = Date.now} = {}) {
  const filePath = directory ? path.join(directory, 'catalog-visuals.json') : null;
  let state = emptyState();
  let loaded = !filePath;
  let writeQueue = Promise.resolve();

  async function ensureLoaded() {
    if (loaded) return state;
    loaded = true;
    try {
      const raw = await readFile(filePath, 'utf8');
      state = sanitizeStored(JSON.parse(raw));
    } catch (err) {
      if (err?.code !== 'ENOENT') {
        state = emptyState();
      }
    }
    return state;
  }

  function snapshot() {
    return {
      version: 1,
      items: structuredClone(state.items),
      categories: structuredClone(state.categories),
      updatedAt: state.updatedAt,
    };
  }

  function enqueue(work) {
    const run = writeQueue.then(work, work);
    writeQueue = run.catch(() => {});
    return run;
  }

  return {
    async read() {
      await ensureLoaded();
      return snapshot();
    },

    async saveItemVisual(input = {}) {
      if (!input || typeof input !== 'object' || Array.isArray(input)) {
        throw new CatalogVisualsError('VISUAL_INVALID', 'Send a valid item appearance update.');
      }
      const rawId = typeof input.itemId === 'string' ? input.itemId.trim() : '';
      if (!UUID_RE.test(rawId)) {
        throw new CatalogVisualsError('VISUAL_INVALID_ITEM', 'Choose a valid retail item.');
      }
      const itemId = rawId.toLowerCase();

      return enqueue(async () => {
        await ensureLoaded();
        if (input.clear === true) {
          delete state.items[itemId];
          state.updatedAt = now();
          if (filePath) await atomicWriteJson(filePath, state);
          return {visuals: snapshot(), item: null};
        }

        const existing = state.items[itemId] || {};
        const next = {};

        // Icon
        if (Object.hasOwn(input, 'icon')) {
          if (input.icon === null || input.icon === '') {
            // cleared
          } else if (isValidVisualIcon(input.icon)) {
            next.icon = input.icon;
          } else {
            throw new CatalogVisualsError('VISUAL_INVALID_ICON', 'Choose one of the built-in retail icons.');
          }
        } else if (existing.icon) {
          next.icon = existing.icon;
        }

        // Color
        if (Object.hasOwn(input, 'color')) {
          if (input.color === null || input.color === '') {
            // cleared
          } else if (isValidVisualColor(input.color)) {
            next.color = input.color;
          } else {
            throw new CatalogVisualsError('VISUAL_INVALID_COLOR', 'Choose one of the available badge colors.');
          }
        } else if (existing.color) {
          next.color = existing.color;
        }

        // Photo
        if (Object.hasOwn(input, 'photoDataUrl')) {
          const checked = validateVisualPhotoDataUrl(input.photoDataUrl);
          if (!checked.ok) {
            throw new CatalogVisualsError('VISUAL_INVALID_PHOTO', checked.error);
          }
          if (checked.dataUrl) next.photoDataUrl = checked.dataUrl;
        } else if (existing.photoDataUrl) {
          next.photoDataUrl = existing.photoDataUrl;
        }

        if (!Object.keys(next).length) {
          delete state.items[itemId];
        } else {
          if (!state.items[itemId] && Object.keys(state.items).length >= MAX_ITEMS) {
            throw new CatalogVisualsError('VISUAL_LIMIT', 'Maximum saved item visuals reached (600).', 409);
          }
          next.updatedAt = now();
          state.items[itemId] = next;
        }

        state.updatedAt = now();
        if (filePath) await atomicWriteJson(filePath, state);
        return {visuals: snapshot(), item: state.items[itemId] ? structuredClone(state.items[itemId]) : null};
      });
    },

    async saveCategoryVisual(input = {}) {
      if (!input || typeof input !== 'object' || Array.isArray(input)) {
        throw new CatalogVisualsError('VISUAL_INVALID', 'Send a valid category appearance update.');
      }
      const rawId = typeof input.categoryId === 'string' ? input.categoryId.trim() : '';
      if (!UUID_RE.test(rawId)) {
        throw new CatalogVisualsError('VISUAL_INVALID_CATEGORY', 'Choose a valid store category.');
      }
      const categoryId = rawId.toLowerCase();

      return enqueue(async () => {
        await ensureLoaded();
        if (input.clear === true) {
          delete state.categories[categoryId];
          state.updatedAt = now();
          if (filePath) await atomicWriteJson(filePath, state);
          return {visuals: snapshot(), category: null};
        }

        const existing = state.categories[categoryId] || {};
        const next = {};

        if (Object.hasOwn(input, 'icon')) {
          if (input.icon === null || input.icon === '') {
            // cleared
          } else if (isValidVisualIcon(input.icon)) {
            next.icon = input.icon;
          } else {
            throw new CatalogVisualsError('VISUAL_INVALID_ICON', 'Choose one of the built-in retail icons.');
          }
        } else if (existing.icon) {
          next.icon = existing.icon;
        }

        if (Object.hasOwn(input, 'color')) {
          if (input.color === null || input.color === '') {
            // cleared
          } else if (isValidVisualColor(input.color)) {
            next.color = input.color;
          } else {
            throw new CatalogVisualsError('VISUAL_INVALID_COLOR', 'Choose one of the available badge colors.');
          }
        } else if (existing.color) {
          next.color = existing.color;
        }

        if (!Object.keys(next).length) {
          delete state.categories[categoryId];
        } else {
          if (!state.categories[categoryId] && Object.keys(state.categories).length >= MAX_CATEGORIES) {
            throw new CatalogVisualsError('VISUAL_LIMIT', 'Maximum saved category visuals reached (200).', 409);
          }
          next.updatedAt = now();
          state.categories[categoryId] = next;
        }

        state.updatedAt = now();
        if (filePath) await atomicWriteJson(filePath, state);
        return {visuals: snapshot(), category: state.categories[categoryId] ? structuredClone(state.categories[categoryId]) : null};
      });
    },
  };
}

const sendJson = (res, status, data) => {
  res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
  res.end(JSON.stringify(data));
  return true;
};

export function createCatalogVisualsApi({directory = null, security, now = Date.now} = {}) {
  const store = createCatalogVisualsStore({directory, now});

  return {
    store,
    async handle(req, res, url, session, payload) {
      if (!url.pathname.startsWith('/api/catalog-visuals')) return false;

      if (req.method === 'GET' && url.pathname === '/api/catalog-visuals') {
        const visuals = await store.read();
        return sendJson(res, 200, visuals);
      }

      if (req.method === 'POST' && url.pathname === '/api/catalog-visuals/item') {
        assertCatalogOwnerNow(security, session);
        security.rateLimit(session, 'catalog-visuals', {limit: 120, windowMs: 60000});
        const result = await store.saveItemVisual(payload);
        return sendJson(res, 200, result);
      }

      if (req.method === 'POST' && url.pathname === '/api/catalog-visuals/category') {
        assertCatalogOwnerNow(security, session);
        security.rateLimit(session, 'catalog-visuals', {limit: 120, windowMs: 60000});
        const result = await store.saveCategoryVisual(payload);
        return sendJson(res, 200, result);
      }

      return false;
    },
  };
}
