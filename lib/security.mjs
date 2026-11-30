import {bindOwnerAuthorization} from './owner-authorization.mjs';
import {initialOwnerSecurity,ownerCredentialEpoch} from './owner-security-format.mjs';
import {PRIMARY_STATION_ID,PRIMARY_STATION_NAME,normalizeStationId,stationName,assertStationCurrent} from './station-context.mjs';
import {randomBytes, scrypt as scryptCallback, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';

const scrypt = promisify(scryptCallback);
export const MANAGER_IDLE_MINUTES = 30;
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
  const epochNow=()=>typeof store.ownerCredentialEpoch==='function'?store.ownerCredentialEpoch():ownerCredentialEpoch(store.read());
  const sessions = new Map();
  const stationBindings=new WeakMap();
  const globalLimits = new Map();
  let lastSweep = 0;
  function getSession(req, res, station={}) {
    const identity={stationId:normalizeStationId(station.stationId??PRIMARY_STATION_ID),stationName:stationName(station.stationName??PRIMARY_STATION_NAME),sharedStore:station.sharedStore===true,...(station.deviceId?{deviceId:station.deviceId,deviceGeneration:station.deviceGeneration||1}:{}),...(typeof station.assertCurrent==='function'?{assertCurrent:station.assertCurrent}:{})};assertStationCurrent(identity);const bindingKey=[identity.deviceId||'local',identity.deviceGeneration||0,identity.stationId].join(':');
    if (now() - lastSweep > 60000) {
      for (const [id, value] of sessions) if (value.expiresAt <= now()) sessions.delete(id);
      for (const [key, value] of globalLimits) if (value.resetAt <= now()) globalLimits.delete(key);
      lastSweep = now();
    }
    const cookie = (req.headers.cookie || '').split(';').map(p => p.trim()).find(p => p.startsWith(cookieName+'='));
    const id = cookie?.slice(cookieName.length+1);
    let session = id && sessions.get(id);
    if (!session || session.expiresAt <= now() || stationBindings.get(session)?.key!==bindingKey) {
      if (sessions.size >= 1000) {
        for (const [oldId, value] of sessions) if (value.expiresAt <= now()) sessions.delete(oldId);
        if (sessions.size >= 1000) {
          for (const [oldId, value] of sessions) {
            if (!value.managerUnlocked) {sessions.delete(oldId); if (sessions.size < 1000) break;}
          }
        }
        if (sessions.size >= 1000) throw new SecurityError(429, 'Too many active sessions. Restart ShipSimple and try again.', 'session_limit');
      }
      session = {id: randomBytes(32).toString('hex'), csrfToken: randomBytes(32).toString('hex'), expiresAt: now() + SESSION_MS, managerUntil: 0, limits: new Map()};
      const bound={key:bindingKey,identity};stationBindings.set(session,bound);Object.defineProperties(session,{stationId:{enumerable:true,get:()=>bound.identity.stationId},stationName:{enumerable:true,get:()=>bound.identity.stationName},sharedStore:{enumerable:true,get:()=>bound.identity.sharedStore},stationAuthorizationCheckNow:{enumerable:true,get:()=>()=>assertStationCurrent(bound.identity)}});
      Object.defineProperty(session, 'managerUnlocked', {enumerable: true, get() {return this.managerUntil > now()&&this.managerCredentialEpoch===epochNow();}});
      sessions.set(session.id, session);
      res.setHeader('Set-Cookie', `${cookieName}=${session.id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}`);
    }
    stationBindings.get(session).identity=identity;
    return session;
  }
  function assertMutation(req, session) {
    const host = req.headers.host;
    assertSessionStation(session);
    if (!/^127\.0\.0\.1:\d+$/.test(host || '') || req.headers.origin !== `http://${host}`) throw new SecurityError(403, 'Open ShipSimple from its desktop shortcut and try again.', 'origin_rejected');
    const token = req.headers['x-csrf-token'];
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token) || !timingSafeEqual(Buffer.from(token), Buffer.from(session.csrfToken))) throw new SecurityError(403, 'Your page session has changed. Refresh ShipSimple and try again.', 'csrf_rejected');
  }
  function assertSessionStation(session){const callback=session?.stationAuthorizationCheckNow;if(typeof callback==='function'){const result=callback();if(result&&typeof result.then==='function'){Promise.resolve(result).catch(()=>{});throw new SecurityError(401,'Reconnect this register before continuing.','station_unavailable');}if(result!==true)throw new SecurityError(401,'This register is no longer connected. Ask the owner to reconnect it.','station_revoked');}return true;}
  function requireManager(session) {
    assertSessionStation(session);
    const actual=sessions.get(session?.id)||session;if (!actual?.managerUnlocked||actual.managerCredentialEpoch!==epochNow()) throw new SecurityError(401, 'Unlock manager settings to continue.', 'manager_locked');
    const epoch=actual.managerCredentialEpoch,lease=actual.managerLeaseId;bindOwnerAuthorization(actual,()=>{assertSessionStation(session);assertSessionStation(actual);if(!actual.managerUnlocked||actual.managerCredentialEpoch!==epoch||epochNow()!==epoch||actual.managerLeaseId!==lease)throw new SecurityError(401,'Owner approval changed. Unlock settings and review this action again.','owner_approval_changed');},{directory:store.directory});
  }
  async function setupManager(pin, {initializeStore,authorizeNow}={}) {
    const hashed = await hashPin(pin);
    await store.update(data => {
      if (data.managerPinHash) throw new SecurityError(409, 'Manager access is already set up.', 'already_configured');
      // First-run store details can commit alongside the initial credential.
      initializeStore?.(data);
      data.managerPinHash = hashed;data.ownerSecurity=initialOwnerSecurity(now());
      data.managerAuth = {failedAttempts: 0, lockedUntil: 0};
    },{authorizeNow});
  }
  let unlockQueue = Promise.resolve();
  function credentialOperation(work){const operation=unlockQueue.then(work);unlockQueue=operation.catch(()=>{});return operation;}
  function unlock(session, pin) {
    return credentialOperation(async () => {
      const data = store.read();
      if (!data.managerPinHash) throw new SecurityError(409, 'Set up manager access first.', 'setup_required');
      const auth = data.managerAuth || {failedAttempts: 0, lockedUntil: 0};
      if (auth.lockedUntil > now()) throw new SecurityError(429, 'Too many incorrect attempts. Wait 15 minutes before trying again.', 'manager_locked_out');
      const valid = await verifyPin(pin, data.managerPinHash);
      if (!valid) {
        await store.update(value => {
          if(value.managerPinHash!==data.managerPinHash||ownerCredentialEpoch(value)!==ownerCredentialEpoch(data))throw new SecurityError(409,'Owner access changed. Enter the current PIN again.','owner_credential_changed');
          const previous = value.managerAuth?.lockedUntil > 0 && value.managerAuth.lockedUntil <= now() ? 0 : value.managerAuth?.failedAttempts || 0;
          const failedAttempts = previous + 1;
          value.managerAuth = {failedAttempts, lockedUntil: failedAttempts >= 5 ? now() + 15 * 60 * 1000 : 0};
        });
        const locked = store.read().managerAuth.lockedUntil > now();
        throw new SecurityError(locked ? 429 : 401, locked ? 'Too many incorrect attempts. Wait 15 minutes before trying again.' : 'That manager PIN or passphrase is incorrect.', locked ? 'manager_locked_out' : 'incorrect_pin');
      }
      const needsPersist = (data.managerAuth?.failedAttempts || 0) > 0 || (data.managerAuth?.lockedUntil || 0) > 0 || !data.ownerSecurity;
      let verifiedEpoch = ownerCredentialEpoch(data);
      if (needsPersist) {
        await store.update(value => {if(value.managerPinHash!==data.managerPinHash||ownerCredentialEpoch(value)!==ownerCredentialEpoch(data))throw new SecurityError(409,'Owner access changed. Enter the current PIN again.','owner_credential_changed');value.managerAuth = {failedAttempts: 0, lockedUntil: 0};value.ownerSecurity??=initialOwnerSecurity(now());verifiedEpoch=ownerCredentialEpoch(value);});
      }
      if(store.read().managerPinHash!==data.managerPinHash||epochNow()!==verifiedEpoch)throw new SecurityError(409,'Owner access changed. Enter the current PIN again.','owner_credential_changed');
      session.managerCredentialEpoch=verifiedEpoch;
      session.managerLeaseId = randomBytes(24).toString('hex');
      session.managerUntil = Math.min(session.expiresAt,now() + MANAGER_IDLE_MINUTES * 60 * 1000);
      return true;
    });
  }
  function touchManager(session,leaseId) {
    requireManager(session);
    if(typeof leaseId!=='string'||leaseId!==session.managerLeaseId)throw new SecurityError(409,'Owner access changed. Continue with the current settings window.','manager_activity_stale');
    session.managerUntil=Math.min(session.expiresAt,now()+MANAGER_IDLE_MINUTES*60*1000);
    return {unlocked:true,expiresAt:session.managerUntil,leaseId:session.managerLeaseId,idleMinutes:MANAGER_IDLE_MINUTES};
  }
  function lock(session) {session.managerUntil = 0;session.managerLeaseId=undefined;}
  function rateLimit(session, key, {limit = 60, windowMs = 15 * 60 * 1000, sharedLimit} = {}) {
    let value = session.limits.get(key);
    if (!value || value.resetAt <= now()) {value = {count: 0, resetAt: now() + windowMs}; session.limits.set(key, value);}
    if (++value.count > limit) throw new SecurityError(429, 'Too many requests. Please wait a few minutes and try again.', 'rate_limited');
    const bucketKey = `${session.stationId || PRIMARY_STATION_ID}:${key}`;
    const cap = Number.isSafeInteger(sharedLimit) && sharedLimit >= limit ? sharedLimit : Math.max(limit * 4, limit + 10);
    let shared = globalLimits.get(bucketKey);
    if (!shared || shared.resetAt <= now()) {shared = {count: 0, resetAt: now() + windowMs}; globalLimits.set(bucketKey, shared);}
    if (++shared.count > cap) throw new SecurityError(429, 'Too many requests. Please wait a few minutes and try again.', 'rate_limited');
  }
  return {getSession, assertMutation, requireManager, setupManager, unlock, touchManager, lock, rateLimit, readJson,credentialOperation};
}
