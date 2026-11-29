import {createHash} from 'node:crypto';

const MAX_CACHE_ENTRIES = 64;
const SAFETY_MARGIN_MS = 60_000;
const MAX_TTL_MS = 55 * 60_000;

/** Bounded in-memory OAuth2 client_credentials token cache keyed by credential digest. */
export function createOAuthTokenCache({now = Date.now} = {}) {
  const tokens = new Map();
  const keyOf = parts => createHash('sha256').update(JSON.stringify(parts)).digest('hex');

  function get(parts) {
    const key = keyOf(parts);
    const entry = tokens.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= now()) {
      tokens.delete(key);
      return null;
    }
    return entry.token;
  }

  function set(parts, token, expiresInSeconds) {
    if (typeof token !== 'string' || !token) return;
    const seconds = Number(expiresInSeconds);
    if (!Number.isFinite(seconds) || seconds <= 90) return;
    const ttlMs = Math.min(MAX_TTL_MS, Math.max(0, Math.floor(seconds * 1000) - SAFETY_MARGIN_MS));
    if (ttlMs <= 0) return;
    const key = keyOf(parts);
    tokens.delete(key);
    tokens.set(key, {token, expiresAt: now() + ttlMs});
    while (tokens.size > MAX_CACHE_ENTRIES) {
      tokens.delete(tokens.keys().next().value);
    }
  }

  function clear() {
    tokens.clear();
  }

  return {get, set, clear, size: () => tokens.size};
}

const defaultCache = createOAuthTokenCache();

/** Uses the shared token cache for live fetch calls (or an explicit cache in tests). */
export async function resolveCachedOAuthToken(parts, fetchToken, options = {}) {
  const customFetch = options.fetchImpl && options.fetchImpl !== globalThis.fetch;
  const cache = options.tokenCache ?? (customFetch ? null : defaultCache);
  if (cache) {
    const cached = cache.get(parts);
    if (cached) return cached;
  }
  const auth = await fetchToken();
  const token = auth?.access_token;
  if (cache && typeof token === 'string' && token && !/[\r\n]/.test(token)) {
    cache.set(parts, token, auth?.expires_in);
  }
  return token;
}
