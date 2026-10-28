import http from 'node:http';
import {readFile, realpath} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {createStore} from './lib/store.mjs';
import {createSecurity, SecurityError} from './lib/security.mjs';

const defaultRoot = fileURLToPath(new URL('./dist/', import.meta.url));
const APP_VERSION='2.6.0';
const types = {'.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.pfb':'application/octet-stream', '.ttf':'font/ttf'};
const policy = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'";

function sendJson(res, status, value) {res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8'}); res.end(JSON.stringify(value));}

export async function createAppServer({store, security, apiHandler, publicDir = defaultRoot, fetchImpl = globalThis.fetch} = {}) {
  if(!store){
    const {applyPendingRestore}=await import('./lib/backups.mjs');
    if(process.env.LOCALAPPDATA)await applyPendingRestore({directory:path.join(process.env.LOCALAPPDATA,'ShipSimple')});
    store=await createStore();
  }
  security ??= createSecurity({store});
  if (!apiHandler) {
    const {createApi} = await import('./lib/api.mjs');
    apiHandler = createApi({store, security, fetchImpl});
  }
  const root = await realpath(publicDir);
  const server = http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', policy);
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    try {
      const address = req.socket.localAddress;
      if (!['127.0.0.1', '::ffff:127.0.0.1'].includes(address) || req.headers.host !== `127.0.0.1:${req.socket.localPort}`) throw new SecurityError(403, 'ShipSimple is available only on this computer.', 'host_rejected');
      if (!req.url?.startsWith('/') || req.url.startsWith('//')) throw new SecurityError(400, 'Invalid request.', 'invalid_request');
      const url = new URL(req.url, `http://${req.headers.host}`);
      if (url.pathname === '/api/health' && req.method === 'GET') return sendJson(res, 200, {app: 'shipsimple', protocol: 2, version:APP_VERSION, status: 'ok'});
      if (url.pathname.startsWith('/api/')) {
        const session = security.getSession(req, res);
        if (await apiHandler(req, res, url, {store, security, session})) return;
        return sendJson(res, 404, {error: 'This action was not found.', code: 'not_found'});
      }
      if (!['GET', 'HEAD'].includes(req.method)) throw new SecurityError(405, 'This action is not available.', 'method_not_allowed');
      let requested;
      try {requested = decodeURIComponent(url.pathname);} catch {throw new SecurityError(400, 'Invalid request.', 'invalid_request');}
      if (requested.includes('\\') || requested.includes('\0') || requested.split('/').includes('..')) throw new SecurityError(404, 'Not found.', 'not_found');
      const target = path.resolve(root, requested === '/' ? 'index.html' : requested.slice(1));
      if (!target.startsWith(root + path.sep) || !types[path.extname(target).toLowerCase()]) throw new SecurityError(404, 'Not found.', 'not_found');
      let actual, data;
      try {actual = await realpath(target); if (!actual.startsWith(root + path.sep)) throw new Error(); data = await readFile(actual);}
      catch {throw new SecurityError(404, 'Not found.', 'not_found');}
      res.writeHead(200, {'Content-Type': types[path.extname(actual).toLowerCase()]});
      res.end(req.method === 'HEAD' ? undefined : data);
    } catch (error) {
      if (res.headersSent) return res.end();
      const safe = error instanceof SecurityError || (Number.isInteger(error.status) && error.status >= 400 && error.status < 500);
      sendJson(res, safe ? error.status : 500, {error: safe ? error.message : 'ShipSimple could not complete this request. Please try again.', code: safe ? error.code || 'request_rejected' : 'internal_error'});
    }
  });
  server.requestTimeout = 30000;
  server.headersTimeout = 15000;
  server.keepAliveTimeout = 5000;
  server.maxHeadersCount = 50;
  server.on('close',()=>{try{const closing=apiHandler.close?.();closing?.catch?.(()=>{});}catch{}});
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const server = await createAppServer();
    server.on('error', error => {
      const message = error.code === 'EADDRINUSE' ? 'ShipSimple port 4173 is already in use. Close the other service and try again.' : 'ShipSimple could not start. Please use the desktop launcher.';
      if (process.send) process.send({type: 'shipsimple-start-error', message});
      else console.error(message);
      process.exitCode = 1;
    });
    server.listen(4173, '127.0.0.1', () => console.log('ShipSimple is ready at http://127.0.0.1:4173'));
  } catch (error) {
    if (process.send) process.send({type: 'shipsimple-start-error', message: error.message});
    else console.error(error.message);
    process.exitCode = 1;
  }
}
