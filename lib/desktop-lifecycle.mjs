import {timingSafeEqual} from 'node:crypto';
import {PUBLIC_RELEASE_VERSION} from './app-version.mjs';

function tokenMatches(actual, expected) {
  if (typeof actual !== 'string' || typeof expected !== 'string' || !expected.length || actual.length !== expected.length) {
    return false;
  }
  const a = Buffer.from(actual, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createDesktopLifecycle({
  trayToken = process.env.SHIPSIMPLE_TRAY_TOKEN || '',
  getKeepAliveHost = () => false,
  getOtaSummary = () => ({state: 'idle', latestTag: '', busy: false}),
  onShutdown = null,
  now = Date.now,
} = {}) {
  const clients = new Set();
  let hadClient = false;
  let lastEmptyAt = null;
  let shuttingDown = false;
  let keepaliveTimer = null;

  function ensureKeepaliveTimer() {
    if (keepaliveTimer) return;
    keepaliveTimer = setInterval(() => {
      for (const res of clients) {
        try {
          if (!res.writableEnded && !res.destroyed) res.write(': keepalive\n\n');
        } catch {
          clients.delete(res);
        }
      }
      if (clients.size === 0 && keepaliveTimer) {
        clearInterval(keepaliveTimer);
        keepaliveTimer = null;
      }
    }, 25000);
    keepaliveTimer.unref?.();
  }

  function removeClient(res) {
    if (!clients.delete(res)) return;
    if (clients.size === 0) {
      lastEmptyAt = now();
      if (keepaliveTimer) {
        clearInterval(keepaliveTimer);
        keepaliveTimer = null;
      }
    }
  }

  function status() {
    const keepAliveHost = Boolean(getKeepAliveHost?.());
    const ota = getOtaSummary?.() || {state: 'idle', latestTag: '', busy: false};
    const activeClients = clients.size;
    const idleMs = activeClients === 0 && lastEmptyAt !== null ? Math.max(0, now() - lastEmptyAt) : 0;
    return {
      activeClients,
      hadClient,
      idleMs,
      keepAliveHost,
      otaState: String(ota.state || 'idle'),
      otaLatestTag: String(ota.latestTag || ''),
      otaBusy: Boolean(ota.busy),
      autoExitEligible: !keepAliveHost && !ota.busy && !shuttingDown,
      publicReleaseVersion: PUBLIC_RELEASE_VERSION,
      shuttingDown,
    };
  }

  function isAuthorizedTray(req) {
    return tokenMatches(String(req.headers['x-toughship-tray-token'] || ''), trayToken);
  }

  function close() {
    if (keepaliveTimer) {
      clearInterval(keepaliveTimer);
      keepaliveTimer = null;
    }
    for (const res of [...clients]) {
      clients.delete(res);
      try {
        if (!res.writableEnded && !res.destroyed) res.end();
      } catch {}
    }
  }

  function handle(req, res, url) {
    if (!url.pathname.startsWith('/api/lifecycle/')) return false;

    if (url.pathname === '/api/lifecycle/client' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      req.socket?.setTimeout?.(0);
      res.socket?.setTimeout?.(0);
      clients.add(res);
      hadClient = true;
      lastEmptyAt = null;
      ensureKeepaliveTimer();
      try {
        res.write('event: ready\ndata: {"ok":true}\n\n');
      } catch {
        removeClient(res);
        return true;
      }
      const onDone = () => removeClient(res);
      req.once('close', onDone);
      res.once('close', onDone);
      res.once('error', onDone);
      return true;
    }

    if (url.pathname === '/api/lifecycle/closing' && req.method === 'POST') {
      if (clients.size === 0 && hadClient && lastEmptyAt === null) {
        lastEmptyAt = now();
      }
      res.writeHead(204, {'Cache-Control': 'no-store'});
      res.end();
      return true;
    }

    if (url.pathname === '/api/lifecycle/status' && req.method === 'GET') {
      if (!isAuthorizedTray(req)) {
        res.writeHead(403, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
        res.end(JSON.stringify({error: 'Tray token required.', code: 'tray_forbidden'}));
        return true;
      }
      res.writeHead(200, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
      res.end(JSON.stringify(status()));
      return true;
    }

    if (url.pathname === '/api/lifecycle/shutdown' && req.method === 'POST') {
      if (!isAuthorizedTray(req)) {
        res.writeHead(403, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
        res.end(JSON.stringify({error: 'Tray token required.', code: 'tray_forbidden'}));
        return true;
      }
      shuttingDown = true;
      res.writeHead(200, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
      res.end(JSON.stringify({shuttingDown: true}));
      close();
      if (typeof onShutdown === 'function') {
        const timer = setTimeout(() => {
          Promise.resolve(onShutdown()).catch(() => {});
        }, 40);
        timer.unref?.();
      }
      return true;
    }

    res.writeHead(404, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
    res.end(JSON.stringify({error: 'Lifecycle endpoint not found.', code: 'not_found'}));
    return true;
  }

  return {
    handle,
    status,
    close,
    get activeClients() { return clients.size; },
    get hadClient() { return hadClient; },
  };
}
