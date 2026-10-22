// Isolated Chromium profile, unpacked local extension only; no carrier requests.
async page=>{
  const workers=page.context().serviceWorkers();let worker=workers.find(worker=>worker.url().startsWith('chrome-extension://')&&worker.url().endsWith('/background.mjs'));
  if(!worker)worker=await page.context().waitForEvent('serviceworker',{timeout:15000});
  const manifest=await worker.evaluate(()=>{const value=chrome.runtime.getManifest();return {name:value.name,version:value.version,permissions:value.permissions,hosts:value.host_permissions,optionalHosts:value.optional_host_permissions,contentScripts:value.content_scripts};});
  if(manifest.name!=='ShipSimple Carrier Helper'||manifest.version!=='0.9.1')throw Error('The updated extension worker did not load.');
  if(JSON.stringify(manifest.permissions)!=='["activeTab","scripting"]'||JSON.stringify(manifest.hosts)!=='["http://127.0.0.1:4173/*"]')throw Error('Unexpected extension access.');
  if(JSON.stringify(manifest.optionalHosts)!=='["https://mydhl.express.dhl/*","https://www.fedex.com/*","https://www.ups.com/*","https://wwwapps.ups.com/*","https://cns.usps.com/*","https://cnsb.usps.com/*"]')throw Error('Unexpected optional carrier access.');
  if(manifest.contentScripts.length!==1||JSON.stringify(manifest.contentScripts[0].matches)!=='["http://127.0.0.1:4173/*"]'||JSON.stringify(manifest.contentScripts[0].js)!=='["counter-bridge.js"]')throw Error('Counter bridge has unexpected website access.');
  const granted=await worker.evaluate(()=>chrome.permissions.contains({origins:chrome.runtime.getManifest().optional_host_permissions}));if(granted)throw Error('The clean test profile unexpectedly granted carrier website access.');
  return {passed:5,checks:['Updated unpacked MV3 background worker loads','Temporary activeTab and exact loopback permissions remain unchanged','Carrier access is restricted to six optional official origins','The content bridge runs only on exact loopback','Clean isolated extension profile has not granted optional carrier access'],manifest};
}
