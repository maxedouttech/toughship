// Isolated Chromium profile, unpacked local extension only; no carrier requests.
async page=>{
  const workers=page.context().serviceWorkers();let worker=workers.find(worker=>worker.url().startsWith('chrome-extension://')&&worker.url().endsWith('/background.mjs'));
  if(!worker)worker=await page.context().waitForEvent('serviceworker',{timeout:15000});
  const manifest=await worker.evaluate(()=>{const value=chrome.runtime.getManifest();return {name:value.name,version:value.version,permissions:value.permissions,hosts:value.host_permissions};});
  if(manifest.name!=='ShipSimple Carrier Helper'||manifest.version!=='0.7.0')throw Error('The updated extension worker did not load.');
  if(JSON.stringify(manifest.permissions)!=='["activeTab","scripting"]'||JSON.stringify(manifest.hosts)!=='["http://127.0.0.1:4173/*"]')throw Error('Unexpected extension access.');
  return {passed:2,checks:['Updated unpacked MV3 background worker loads','Temporary activeTab and exact loopback permissions remain unchanged'],manifest};
}
