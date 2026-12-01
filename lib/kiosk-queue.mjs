// ShipSimple 3.0 Local Counter Kiosk Walk-In Pre-Ship Queue
import {randomUUID, randomInt} from 'node:crypto';
import os from 'node:os';
import {createIsolatedLanKioskServer} from './kiosk-lan-server.mjs';

const MAX_QUEUE = 50;
const TTL_MS = 4 * 60 * 60 * 1000;

export class KioskQueueError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = 'KioskQueueError';
    this.code = code;
    this.status = status;
  }
}

function cleanText(val, max = 120) {
  if (val === undefined || val === null) return '';
  return String(val).replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function cleanState(val) {
  return cleanText(val, 20).toUpperCase();
}

function cleanCountry(val) {
  const c = cleanText(val || 'US', 2).toUpperCase();
  return /^[A-Z]{2}$/.test(c) ? c : 'US';
}

function cleanMoneyString(val) {
  const raw = cleanText(val, 16).replace(/[$,\s]/g, '');
  if (!raw) return '';
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0 || num > 100000) {
    throw new KioskQueueError('INVALID_DECLARED_VALUE', 'Enter a valid declared value between $0 and $100,000.');
  }
  return num.toFixed(2);
}

export function validateKioskSubmission(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new KioskQueueError('INVALID_KIOSK_PAYLOAD', 'Enter the sender and recipient details to check in.');
  }
  const senderName = cleanText(payload.senderName, 100);
  const senderPhone = cleanText(payload.senderPhone, 40);
  const senderEmail = cleanText(payload.senderEmail, 120);
  const recipientName = cleanText(payload.recipientName, 100);
  const recipientCompany = cleanText(payload.recipientCompany, 100);
  const street1 = cleanText(payload.street1, 120);
  const street2 = cleanText(payload.street2, 80);
  const city = cleanText(payload.city, 80);
  const state = cleanState(payload.state);
  const postalCode = cleanText(payload.postalCode, 20).toUpperCase();
  const country = cleanCountry(payload.country);
  const contents = cleanText(payload.contents, 200);
  const declaredValue = cleanMoneyString(payload.declaredValue);
  const servicePref = ['cheapest', 'ground', 'fastest', 'signature'].includes(payload.servicePref) ? payload.servicePref : 'ground';
  const signature = ['none', 'signature', 'adult'].includes(payload.signature) ? payload.signature : (servicePref === 'signature' ? 'signature' : 'none');

  if (!senderName) throw new KioskQueueError('SENDER_REQUIRED', 'Please enter your name (sender).');
  if (!recipientName) throw new KioskQueueError('RECIPIENT_REQUIRED', 'Please enter the recipient’s name.');
  if (!street1 || !city || !postalCode) {
    throw new KioskQueueError('ADDRESS_REQUIRED', 'Please enter the recipient street address, city, and ZIP/postal code.');
  }
  if (country === 'US' && !/^[A-Z]{2}$/.test(state)) {
    throw new KioskQueueError('STATE_REQUIRED', 'Please enter a 2-letter US state code (for example, CA).');
  }

  return {
    sender: {name: senderName, phone: senderPhone, email: senderEmail},
    recipient: {
      name: recipientName,
      company: recipientCompany,
      street1,
      street2,
      city,
      state,
      postalCode,
      country,
    },
    package: {
      contents,
      declaredValue,
      signature,
      servicePref,
    },
  };
}

function localLanHosts() {
  const hosts = [];
  try {
    const nets = os.networkInterfaces();
    for (const list of Object.values(nets)) {
      for (const info of list || []) {
        if (info && info.family === 'IPv4' && !info.internal && info.address) {
          hosts.push(info.address);
        }
      }
    }
  } catch { /* ignore */ }
  return hosts;
}

const sendJson = (res, status, data) => {
  res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
  res.end(JSON.stringify(data));
  return true;
};

export function createKioskQueueApi({store, security, now = Date.now} = {}) {
  const entries = [];
  let lanServer = null;

  function prune() {
    const cutoff = now() - TTL_MS;
    for (let i = entries.length - 1; i >= 0; i--) {
      if (entries[i].createdAt < cutoff) entries.splice(i, 1);
    }
  }

  function nextTicket() {
    for (let i = 0; i < 20; i++) {
      const code = 'K-' + String(randomInt(1000, 9999));
      if (!entries.some(e => e.ticket === code)) return code;
    }
    return 'K-' + String(now()).slice(-4);
  }

  const queueObj = {
    list() {
      prune();
      return entries.map(e => structuredClone(e));
    },
    submit(payload) {
      prune();
      if (entries.length >= MAX_QUEUE) {
        entries.shift();
      }
      const data = validateKioskSubmission(payload);
      const entry = {
        id: randomUUID(),
        ticket: nextTicket(),
        createdAt: now(),
        claimedAt: null,
        ...data,
      };
      entries.push(entry);
      return structuredClone(entry);
    },
    claim(id) {
      prune();
      const idx = entries.findIndex(e => e.id === id);
      if (idx < 0) throw new KioskQueueError('KIOSK_ENTRY_NOT_FOUND', 'That walk-in ticket is no longer in the queue.', 404);
      const [removed] = entries.splice(idx, 1);
      removed.claimedAt = now();
      return structuredClone(removed);
    },
    dismiss(id) {
      prune();
      const idx = entries.findIndex(e => e.id === id);
      if (idx < 0) throw new KioskQueueError('KIOSK_ENTRY_NOT_FOUND', 'That walk-in ticket was already cleared.', 404);
      entries.splice(idx, 1);
      return {dismissed: true, id};
    },
    async close() {
      if (lanServer) await lanServer.stop();
    },
    lanStatus() {
      return lanServer ? lanServer.status() : {enabled: false, port: null, host: null};
    },
    async handle(req, res, url, session, payload) {
      if (!url.pathname.startsWith('/api/kiosk')) return false;

      if (req.method === 'GET' && url.pathname === '/api/kiosk/info') {
        const settings = store?.read?.()?.settings || {};
        return sendJson(res, 200, {
          businessName: settings.businessName || 'ShipSimple Counter',
          city: settings.origin?.city || '',
          state: settings.origin?.state || '',
          serviceOptions: [
            {id: 'cheapest', label: 'Lowest Cost'},
            {id: 'ground', label: 'Standard Ground'},
            {id: 'fastest', label: 'Fastest / Express'},
            {id: 'signature', label: 'Signature Required'},
          ],
        });
      }

      if (req.method === 'POST' && url.pathname === '/api/kiosk/submit') {
        security?.rateLimit?.(session, 'kiosk-submit', {limit: 20, windowMs: 60000});
        const entry = this.submit(payload);
        return sendJson(res, 201, {
          id: entry.id,
          ticket: entry.ticket,
          createdAt: entry.createdAt,
          message: `Check-in complete! Show ticket ${entry.ticket} to the counter clerk.`,
        });
      }

      if (req.method === 'POST' && url.pathname === '/api/kiosk/lan') {
        security?.requireManager?.(session);
        const host = req.headers.host || '127.0.0.1:4173';
        const appPort = Number(host.includes(':') ? host.split(':')[1] : 4173) || 4173;
        const desiredPort = Number.isSafeInteger(Number(payload?.port)) && Number(payload?.port) >= 1024 && Number(payload?.port) <= 65535
          ? Number(payload.port)
          : (appPort < 65535 ? appPort + 1 : 4174);
        if (!lanServer) {
          lanServer = createIsolatedLanKioskServer({
            kioskQueue: queueObj,
            getStoreInfo: () => {
              const s = store?.read?.()?.settings || {};
              return {businessName: s.businessName || 'ShipSimple Counter', city: s.origin?.city || '', state: s.origin?.state || ''};
            },
            now,
          });
        }
        const status = payload?.enabled === true
          ? await lanServer.start({port: desiredPort})
          : await lanServer.stop();
        const lanUrls = status.enabled ? localLanHosts().map(ip => `http://${ip}:${status.port}/`) : [];
        return sendJson(res, 200, {lan: status, lanUrls});
      }

      if (req.method === 'GET' && url.pathname === '/api/kiosk/queue') {
        prune();
        const host = req.headers.host || '127.0.0.1:4173';
        const localUrl = `http://${host}/kiosk.html`;
        const lan = this.lanStatus();
        const lanUrls = lan.enabled ? localLanHosts().map(ip => `http://${ip}:${lan.port}/`) : [];
        return sendJson(res, 200, {
          count: entries.length,
          entries: entries.map(e => structuredClone(e)),
          localUrl,
          lan,
          lanUrls,
        });
      }

      const claimMatch = url.pathname.match(/^\/api\/kiosk\/queue\/([a-f0-9-]{36})\/claim$/i);
      if (req.method === 'POST' && claimMatch) {
        const entry = this.claim(claimMatch[1]);
        return sendJson(res, 200, {entry});
      }

      const deleteMatch = url.pathname.match(/^\/api\/kiosk\/queue\/([a-f0-9-]{36})$/i);
      if (req.method === 'DELETE' && deleteMatch) {
        const result = this.dismiss(deleteMatch[1]);
        return sendJson(res, 200, result);
      }

      return false;
    },
  };
  return queueObj;
}
