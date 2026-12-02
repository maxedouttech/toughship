import {OtaError} from './github-ota.mjs';

function sendJson(res, status, value) {
  res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
  res.end(JSON.stringify(value));
  return true;
}

export function createGitHubOtaApi({updater, security, store, getSecurity, getStore} = {}) {
  const sec = () => (typeof getSecurity === 'function' ? getSecurity() : security);
  const st = () => (typeof getStore === 'function' ? getStore() : store);
  return {
    async handle(req, res, url, session) {
      if (!url.pathname.startsWith('/api/ota/')) return false;

      try {
        if (url.pathname === '/api/ota/status' && req.method === 'GET') {
          if (url.searchParams.get('auto') === '1') {
            updater?.checkBackground?.();
          }
          const managerRequired = Boolean(st()?.read?.()?.managerPinHash);
          return sendJson(res, 200, {
            ...(updater ? updater.status() : {enabled: false, state: 'idle', updateAvailable: false, canOneClickInstall: false}),
            managerRequired,
            managerUnlocked: Boolean(session?.managerUnlocked),
          });
        }

        if (url.pathname === '/api/ota/check' && req.method === 'POST') {
          sec().assertMutation(req, session);
          sec().rateLimit(session, 'ota-check', {limit: 20, windowMs: 15 * 60000});
          if (!updater) {
            return sendJson(res, 503, {error: 'Software update checker is unavailable.', code: 'OTA_UNAVAILABLE'});
          }
          const result = await updater.check({force: true});
          return sendJson(res, 200, {
            ...result,
            managerRequired: Boolean(st()?.read?.()?.managerPinHash),
            managerUnlocked: Boolean(session?.managerUnlocked),
          });
        }

        if (url.pathname === '/api/ota/install' && req.method === 'POST') {
          sec().assertMutation(req, session);
          sec().rateLimit(session, 'ota-install', {limit: 6, windowMs: 15 * 60000});
          if (st()?.read?.()?.managerPinHash) {
            sec().requireManager(session);
          }
          if (!updater) {
            return sendJson(res, 503, {error: 'Software update installer is unavailable.', code: 'OTA_UNAVAILABLE'});
          }
          const result = await updater.startInstall({autoLaunch: true});
          return sendJson(res, 200, {
            ...result,
            managerRequired: Boolean(st()?.read?.()?.managerPinHash),
            managerUnlocked: Boolean(session?.managerUnlocked),
          });
        }

        return sendJson(res, 404, {error: 'Software update endpoint not found.', code: 'not_found'});
      } catch (error) {
        if (error instanceof OtaError) {
          return sendJson(res, error.status || 409, {error: error.message, code: error.code});
        }
        throw error;
      }
    },
  };
}
