// Use a clean Chromium profile with only the unpacked helper and the checkout's
// fixture server (browser-helper/testing/server.mjs, loopback port 4191).
async page => {
  const response = await page.request.get('http://127.0.0.1:4191/manifest.json', {maxRedirects: 0});
  if (!response.ok()) throw Error('Start the local helper fixture server for this checkout.');
  const expected = await response.json();
  if (expected.manifest_version !== 3 || expected.background?.service_worker !== 'background.mjs') {
    throw Error('Expected a Manifest V3 helper with a background service worker.');
  }

  const isHelperWorker = worker => {
    const url = new URL(worker.url());
    return url.protocol === 'chrome-extension:' && url.pathname === '/' + expected.background.service_worker;
  };
  const context = page.context();
  const worker = context.serviceWorkers().find(isHelperWorker)
    || await context.waitForEvent('serviceworker', {predicate: isHelperWorker, timeout: 15000});
  const manifest = await worker.evaluate(() => {
    const value = chrome.runtime.getManifest();
    return {
      name: value.name, version: value.version, manifestVersion: value.manifest_version,
      permissions: value.permissions, hosts: value.host_permissions,
      optionalHosts: value.optional_host_permissions, contentScripts: value.content_scripts
    };
  });
  if (manifest.name !== expected.name || manifest.version !== expected.version || manifest.manifestVersion !== 3) {
    throw Error(`Loaded ${manifest.name} ${manifest.version}, expected ${expected.name} ${expected.version} from this checkout.`);
  }
  if (JSON.stringify(manifest.permissions) !== '["activeTab","scripting"]' || JSON.stringify(manifest.hosts) !== '["http://127.0.0.1:4173/*"]') {
    throw Error('Unexpected extension access.');
  }
  if (JSON.stringify(manifest.optionalHosts) !== '["https://mydhl.express.dhl/*","https://www.fedex.com/*","https://www.ups.com/*","https://wwwapps.ups.com/*","https://cns.usps.com/*","https://cnsb.usps.com/*"]') {
    throw Error('Unexpected optional carrier access.');
  }
  if (manifest.contentScripts.length !== 1 || JSON.stringify(manifest.contentScripts[0].matches) !== '["http://127.0.0.1:4173/*"]' || JSON.stringify(manifest.contentScripts[0].js) !== '["counter-bridge.js"]') {
    throw Error('Counter bridge has unexpected website access.');
  }
  const granted = await worker.evaluate(async () => {
    const origins = chrome.runtime.getManifest().optional_host_permissions;
    return Promise.all(origins.map(origin => chrome.permissions.contains({origins: [origin]})));
  });
  if (granted.some(Boolean)) throw Error('The clean test profile unexpectedly granted carrier website access.');
  const checks = [
    'Unpacked MV3 worker matches this checkout’s helper name and version',
    'Temporary activeTab and exact loopback permissions remain unchanged',
    'Carrier access is restricted to six optional official origins',
    'The content bridge runs only on exact loopback',
    'Clean isolated extension profile has no optional carrier access'
  ];
  return {passed: checks.length, checks, manifest};
}
