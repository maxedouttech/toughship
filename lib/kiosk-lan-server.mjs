// ShipSimple 3.1 Isolated Opt-In LAN Kiosk HTTP Listener
// Strictly isolated surface: serves ONLY the customer check-in kiosk static page
// and POST /api/kiosk/submit with per-IP rate limiting. Zero access to store records or admin routes.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const DIST_DIR = fileURLToPath(new URL('../dist/', import.meta.url));
const ALLOWED_STATIC = Object.freeze({
  '/': {file: 'kiosk.html', type: 'text/html; charset=utf-8'},
  '/kiosk.html': {file: 'kiosk.html', type: 'text/html; charset=utf-8'},
  '/kiosk.css': {file: 'kiosk.css', type: 'text/css; charset=utf-8'},
  '/kiosk.mjs': {file: 'kiosk.mjs', type: 'text/javascript; charset=utf-8'},
  '/mark.svg': {file: 'mark.svg', type: 'image/svg+xml'},
});
const KIOSK_CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'";
const MAX_BODY_BYTES = 16 * 1024;

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        req.destroy();
        reject(Object.assign(new Error('Submission is too large.'), {status: 413}));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(Object.assign(new Error('Invalid submission format.'), {status: 400}));
          return;
        }
        resolve(parsed);
      } catch {
        reject(Object.assign(new Error('Invalid JSON payload.'), {status: 400}));
      }
    });
    req.on('error', () => reject(Object.assign(new Error('Connection interrupted.'), {status: 400})));
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
  });
  res.end(JSON.stringify(data));
}

export function createIsolatedLanKioskServer({kioskQueue, getStoreInfo, now = Date.now} = {}) {
  let server = null;
  let activePort = null;
  let activeHost = '0.0.0.0';
  const ipHits = new Map();

  function checkIpLimit(ip) {
    const t = now();
    const bucket = ipHits.get(ip);
    if (!bucket || bucket.resetAt <= t) {
      ipHits.set(ip, {count: 1, resetAt: t + 60000});
      if (ipHits.size > 500) {
        for (const [k, v] of ipHits) if (v.resetAt <= t) ipHits.delete(k);
      }
      return true;
    }
    if (++bucket.count > 12) return false;
    return true;
  }

  async function handleRequest(req, res) {
    const url = new URL(req.url || '/', 'http://localhost');
    const pathname = url.pathname;

    if (req.method === 'GET' && Object.hasOwn(ALLOWED_STATIC, pathname)) {
      const asset = ALLOWED_STATIC[pathname];
      try {
        const bytes = await readFile(path.join(DIST_DIR, asset.file));
        res.writeHead(200, {
          'Content-Type': asset.type,
          'Cache-Control': 'no-store',
          'Content-Security-Policy': KIOSK_CSP,
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'DENY',
          'Referrer-Policy': 'no-referrer',
        });
        res.end(bytes);
      } catch {
        sendJson(res, 404, {error: 'Kiosk asset unavailable.'});
      }
      return;
    }

    if (req.method === 'GET' && pathname === '/api/kiosk/info') {
      const info = typeof getStoreInfo === 'function' ? getStoreInfo() : {};
      sendJson(res, 200, {
        businessName: info.businessName || 'ShipSimple Counter',
        city: info.city || '',
        state: info.state || '',
        lanIsolated: true,
        serviceOptions: [
          {id: 'cheapest', label: 'Lowest Cost'},
          {id: 'ground', label: 'Standard Ground'},
          {id: 'fastest', label: 'Fastest / Express'},
          {id: 'signature', label: 'Signature Required'},
        ],
      });
      return;
    }

    // Isolated session stub so kiosk.mjs works cleanly without exposing any main-app session
    if (req.method === 'GET' && pathname === '/api/session') {
      sendJson(res, 200, {kioskOnly: true});
      return;
    }

    if (req.method === 'POST' && pathname === '/api/kiosk/submit') {
      const ip = String(req.socket?.remoteAddress || 'unknown');
      if (!checkIpLimit(ip)) {
        sendJson(res, 429, {error: 'Too many check-ins from this device. Please wait a minute or ask the clerk.'});
        return;
      }
      try {
        const payload = await readJsonBody(req);
        const entry = kioskQueue.submit(payload);
        sendJson(res, 201, {
          id: entry.id,
          ticket: entry.ticket,
          createdAt: entry.createdAt,
          message: `Check-in complete! Show ticket ${entry.ticket} to the counter clerk.`,
        });
      } catch (error) {
        sendJson(res, error?.status || 400, {error: error?.message || 'Could not submit check-in.'});
      }
      return;
    }

    // Strictly deny every other route (no store records, settings, register, or admin endpoints)
    sendJson(res, 404, {error: 'Not available on customer kiosk.'});
  }

  return {
    status() {
      return {
        enabled: !!server,
        port: activePort,
        host: server ? activeHost : null,
      };
    },
    async start({port = 4174, host = '0.0.0.0'} = {}) {
      if (server) return this.status();
      if (!Number.isSafeInteger(port) || port < 0 || port > 65535) {
        throw Object.assign(new Error('Choose a valid LAN kiosk port.'), {name: 'KioskQueueError', status: 400});
      }
      const next = http.createServer((req, res) => {
        handleRequest(req, res).catch(() => {
          if (!res.headersSent) sendJson(res, 500, {error: 'Kiosk request failed.'});
        });
      });
      await new Promise((resolve, reject) => {
        next.once('error', err => reject(Object.assign(new Error(`Could not start LAN kiosk on port ${port}: ${err.code || err.message}`), {name: 'KioskQueueError', status: 409})));
        next.listen(port, host, () => resolve());
      });
      server = next;
      const addr = server.address();
      activePort = typeof addr === 'object' && addr ? addr.port : port;
      activeHost = host;
      return this.status();
    },
    async stop() {
      if (!server) return this.status();
      const closing = server;
      server = null;
      activePort = null;
      await new Promise(resolve => {
        try { closing.closeAllConnections?.(); } catch { /* ignore */ }
        closing.close(() => resolve());
      });
      return this.status();
    },
  };
}
