// Isolated popup permissions fixtures only. No browser permission is granted.
async page=>{
  const checks=[],errors=[],assert=(value,message)=>{if(!value)throw Error(message);checks.push(message);};page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    window.__permissionCalls=[];window.__popupMessages=[];window.__grantedOrigins=[];window.__permissionAnswer=false;
    window.chrome={permissions:{contains:async options=>{window.__permissionCalls.push({type:'contains',options});return options.origins.every(origin=>window.__grantedOrigins.includes(origin));},request:async options=>{window.__permissionCalls.push({type:'request',options,active:navigator.userActivation.isActive});if(window.__permissionAnswer)window.__grantedOrigins.push(...options.origins);return window.__permissionAnswer;}},runtime:{sendMessage:async message=>{window.__popupMessages.push(message);return {ok:false,message:'Open a carrier quote tab for the manual helper.'};}}};
  });
  await page.goto('http://127.0.0.1:4191/popup.html');await page.setViewportSize({width:380,height:600});
  await page.locator('#manual-fallback').waitFor();
  assert(await page.locator('#enter-once-enable').isHidden()&&await page.locator('#fill').isVisible(),'The current-tab workflow comes first and background access stays collapsed');
  assert(await page.evaluate(()=>window.__permissionCalls.length===0),'Opening the popup never needs persistent carrier permissions for manual use');
  assert((await page.locator('#manual-fallback').innerText()).includes('FASCnet'),'Unsupported portals offer an immediate manual price fallback');
  await page.locator('#legacy-summary').click();
  assert(await page.locator('#enter-once-enable').isVisible(),'Previous profiles can still manage carrier access');
  assert((await page.locator('#enter-once-setup').textContent()).includes('existing browser sign-in'),'Setup describes using the existing sign-in');
  assert((await page.locator('#enter-once-setup').textContent()).includes('does not turn on quotes or buy labels'),'Granting website access makes no promise about prices');
  assert(await page.locator('#enter-once-carrier').inputValue()==='ups','Setup offers one carrier by default');
  await page.locator('#enter-once-carrier').selectOption('all');
  await page.locator('#enter-once-enable').click();await page.waitForFunction(()=>!document.getElementById('enter-once-enable').disabled);
  assert(await page.evaluate(()=>window.__permissionCalls.filter(call=>call.type==='request').length===1),'Only an explicit setup-button click requests optional website access');
  assert(await page.evaluate(()=>window.__permissionCalls.find(call=>call.type==='request').active===true),'Website access request runs directly during the user click');
  assert(await page.locator('#enter-once-enable').isVisible()&&(await page.locator('#enter-once-status').textContent()).includes('still fill a shipment'),'Cancel leaves manual quotes available');
  const origins=await page.evaluate(()=>window.__permissionCalls.find(call=>call.type==='request').options.origins);
  assert(JSON.stringify(origins)===JSON.stringify(['https://mydhl.express.dhl/*','https://www.fedex.com/*','https://www.ups.com/*','https://wwwapps.ups.com/*','https://cns.usps.com/*','https://cnsb.usps.com/*']),'Setup requests only the six exact official carrier origins');
  await page.locator('#enter-once-carrier').selectOption('dhl');await page.waitForFunction(()=>document.getElementById('enter-once-status').textContent.includes('off for DHL only'));
  assert(await page.evaluate(()=>window.__permissionCalls.filter(call=>call.type==='request').length===1),'Choosing DHL changes only the requested scope and does not ask for access by itself');
  await page.evaluate(()=>window.__permissionAnswer=true);await page.locator('#enter-once-enable').click();await page.waitForFunction(()=>document.getElementById('enter-once-enable').hidden);
  assert(await page.evaluate(()=>JSON.stringify(window.__permissionCalls.filter(call=>call.type==='request').at(-1).options.origins)===JSON.stringify(['https://mydhl.express.dhl/*'])),'DHL-only setup requests only the exact MyDHL website');
  assert((await page.locator('#enter-once-status').innerText()).includes('Website access granted for DHL only'),'Successful DHL access is named clearly in the setup status');
  await page.locator('#enter-once-carrier').selectOption('all');await page.waitForFunction(()=>!document.getElementById('enter-once-enable').hidden);
  assert((await page.locator('#enter-once-status').innerText()).includes('off for All four carriers'),'DHL-only permission never reports that the other carrier websites are enabled');
  await page.evaluate(()=>window.__permissionAnswer=false);
  for(const [carrier,expected]of [['fedex',['https://www.fedex.com/*']],['ups',['https://www.ups.com/*','https://wwwapps.ups.com/*']],['usps',['https://cns.usps.com/*','https://cnsb.usps.com/*']]]){
    await page.locator('#enter-once-carrier').selectOption(carrier);await page.waitForFunction(()=>!document.getElementById('enter-once-enable').hidden);await page.locator('#enter-once-enable').click();await page.waitForFunction(()=>!document.getElementById('enter-once-enable').disabled);
    assert(JSON.stringify(await page.evaluate(()=>window.__permissionCalls.filter(call=>call.type==='request').at(-1).options.origins))===JSON.stringify(expected),'The '+carrier+' selection requests only that carrier’s exact official websites');
  }
  await page.locator('#enter-once-carrier').selectOption('dhl');await page.waitForFunction(()=>document.getElementById('enter-once-enable').hidden);
  assert((await page.locator('#enter-once-status').textContent()).includes('counter controls which features are available'),'Successful access does not imply the counter offers background quotes');
  assert(await page.evaluate(()=>!window.__popupMessages.some(message=>message.action==='quote-all-start')),'Permission setup does not start filling or request a quote by itself');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Enter-once setup fits the extension width without horizontal scrolling');
  await page.screenshot({path:'output/playwright/quote-entry-helper-setup.png',fullPage:true});
  assert(errors.length===0,'Popup setup raises no browser exceptions');
  return {passed:checks.length,checks};
}
