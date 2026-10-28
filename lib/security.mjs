import {randomBytes, scrypt as scryptCallback, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';

const scrypt = promisify(scryptCallback);
const MANAGER_MINUTES = 5;
const SESSION_MS = 8 * 60 * 60 * 1000;

export class SecurityError extends Error {
  constructor(status, message, code = 'request_rejected') {super(message); this.name = 'SecurityError'; this.status = status; this.code = code;}
}

export function validatePin(pin) {
  if (typeof pin !== 'string' || pin.length > 128 || !(/^[0-9]{6,}$/.test(pin) || pin.trim().length >= 10)) {
    throw new SecurityError(400, 'Use at least 6 digits, or a passphrase with at least 10 characters.', 'invalid_pin');
  }
}

export async function hashPin(pin) {
  validatePin(pin);
  const salt = randomBytes(16).toString('hex');
  const key = await scrypt(pin, salt, 32);
  return `scrypt-v1$${salt}$${key.toString('hex')}`;
}

export async function verifyPin(pin, hash) {
  if (typeof pin !== 'string' || pin.length > 128 || typeof hash !== 'string') return false;
  const parts = hash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt-v1' || !/^[a-f0-9]{32}$/.test(parts[1]) || !/^[a-f0-9]{64}$/.test(parts[2])) return false;
  const key = await scrypt(pin, parts[1], 32);
  return timingSafeEqual(key, Buffer.from(parts[2], 'hex'));
}

export async function readJson(req, maxBytes = 64 * 1024) {
  if ((req.headers['content-type'] || '').split(';')[0].trim().toLowerCase() !== 'application/json') throw new SecurityError(415, 'This request must use JSON.', 'invalid_content_type');
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > maxBytes) throw new SecurityError(413, 'This request is too large.', 'request_too_large');
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) throw new SecurityError(413, 'This request is too large.', 'request_too_large');
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value;
  } catch {throw new SecurityError(400, 'Please send a valid JSON object.', 'invalid_json');}
}

export function createSecurity({store, now = () => Date.now(),cookieName='shipsimple_session'} = {}) {
  if (!store) throw new Error('Security requires a settings store.');
  if(!/^[a-z][a-z0-9_]{0,63}$/.test(cookieName))throw new Error('The local session cookie name is invalid.');
  const sessions = new Map();
  let lastSweep = 0;
  function getSession(req, res) {
    if (now() - lastSweep > 60000) {
      for (const [id, value] of sessions) if (value.expiresAt <= now()) sessions.delete(id);
      lastSweep = now();
    }
    const cookie = (req.headers.cookie || '').split(';').map(p => p.trim()).find(p => p.startsWith(cookieName+'='));
    const id = cookie?.slice(cookieName.length+1);
    let session = id && sessions.get(id);
    if (!session || session.expiresAt <= now()) {
      if (sessions.size >= 1000) throw new SecurityError(429, 'Too many active sessions. Restart ShipSimple and try again.', 'session_limit');
      session = {id: randomBytes(32).toString('hex'), csrfToken: randomBytes(32).toString('hex'), expiresAt: now() + SESSION_MS, managerUntil: 0, limits: new Map()};
      Object.defineProperty(session, 'managerUnlocked', {enumerable: true, get() {return this.managerUntil > now();}});
      sessions.set(session.id, session);
      res.setHeader('Set-Cookie', `${cookieName}=${session.id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}`);
    }
    return session;
  }
  function assertMutation(req, session) {
    const host = req.headers.host;
    if (!/^127\.0\.0\.1:\d+$/.test(host || '') || req.headers.origin !== `http://${host}`) throw new SecurityError(403, 'Open ShipSimple from its desktop shortcut and try again.', 'origin_rejected');
    const token = req.headers['x-csrf-token'];
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token) || !timingSafeEqual(Buffer.from(token), Buffer.from(session.csrfToken))) throw new SecurityError(403, 'Your page session has changed. Refresh ShipSimple and try again.', 'csrf_rejected');
  }
  function requireManager(session) {
    if (!session?.managerUnlocked) throw new SecurityError(401, 'Unlock manager settings to continue.', 'manager_locked');
  }
  async function setupManager(pin) {
    const hashed = await hashPin(pin);
    await store.update(data => {
      if (data.managerPinHash) throw new SecurityError(409, 'Manager access is already set up.', 'already_configured');
      data.managerPinHash = hashed;
      data.managerAuth = {failedAttempts: 0, lockedUntil: 0};
    });
  }
  let unlockQueue = Promise.resolve();
  function unlock(session, pin) {
    const operation = unlockQueue.then(async () => {
      const data = store.read();
      if (!data.managerPinHash) throw new SecurityError(409, 'Set up manager access first.', 'setup_required');
      const auth = data.managerAuth || {failedAttempts: 0, lockedUntil: 0};
      if (auth.lockedUntil > now()) throw new SecurityError(429, 'Too many incorrect attempts. Wait 15 minutes before trying again.', 'manager_locked_out');
      const valid = await verifyPin(pin, data.managerPinHash);
      if (!valid) {
        await store.update(value => {
          const previous = value.managerAuth?.lockedUntil > 0 && value.managerAuth.lockedUntil <= now() ? 0 : value.managerAuth?.failedAttempts || 0;
          const failedAttempts = previous + 1;
          value.managerAuth = {failedAttempts, lockedUntil: failedAttempts >= 5 ? now() + 15 * 60 * 1000 : 0};
        });
        const locked = store.read().managerAuth.lockedUntil > now();
        throw new SecurityError(locked ? 429 : 401, locked ? 'Too many incorrect attempts. Wait 15 minutes before trying again.' : 'That manager PIN or passphrase is incorrect.', locked ? 'manager_locked_out' : 'incorrect_pin');
      }
      await store.update(value => {value.managerAuth = {failedAttempts: 0, lockedUntil: 0};});
      session.managerUntil = now() + MANAGER_MINUTES * 60 * 1000;
      return true;
    });
    unlockQueue = operation.catch(() => {});
    return operation;
  }
  function lock(session) {session.managerUntil = 0;}
  function rateLimit(session, key, {limit = 60, windowMs = 15 * 60 * 1000} = {}) {
    let value = session.limits.get(key);
    if (!value || value.resetAt <= now()) {value = {count: 0, resetAt: now() + windowMs}; session.limits.set(key, value);}
    if (++value.count > limit) throw new SecurityError(429, 'Too many requests. Please wait a few minutes and try again.', 'rate_limited');
  }
  return {getSession, assertMutation, requireManager, setupManager, unlock, lock, rateLimit, readJson};
}
