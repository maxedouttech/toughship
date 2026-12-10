// Offline synthetic DHL page and runtime ports; no carrier requests or actual counter data.
async page=>{
  const checks=[],assert=(value,label)=>{if(!value)throw Error(label);checks.push(label);};
  await page.goto('http://127.0.0.1:4191/testing/dhl-import-fixture.html');await page.waitForFunction(()=>typeof window.readDhlPackageDetails==='function');
  const source=await page.evaluate(()=>window.readDhlPackageDetails.toString()),markup=await page.locator('#form-fixture').innerHTML();
  await page.route('https://mydhl.express.dhl/**',route=>route.request().resourceType()==='document'?route.fulfill({contentType:'text/html',body:'<!doctype html><html><body><div id="fixture">'+markup+'</div></body></html>'}):route.abort());
  await page.goto('https://mydhl.express.dhl/us/en/home.html#/shipment-type');await page.addScriptTag({content:'window.reader='+source});
  await page.evaluate(()=>{window.__autoPosts=[];window.__ports=[];window.chrome={runtime:{connect:()=>{const messages=[],disconnects=[],port={postMessage(value){window.__autoPosts.push(value);},onMessage:{addListener(fn){messages.push(fn);}},onDisconnect:{addListener(fn){disconnects.push(fn);}},disconnect(){if(this.disconnected)return;this.disconnected=true;disconnects.forEach(fn=>fn());},messages,disconnected:false};window.__ports.push(port);return port;}}};});
  const start=()=>page.evaluate(()=>window.reader({mode:'watch',leaseId:'lease-fixture',draftId:'draft-fixture',expiresAt:Date.now()+600000}));
  assert((await start()).watching,'Explicit auto start injects a single self-contained observer');
  await page.waitForFunction(()=>window.__autoPosts.some(value=>Array.isArray(value.packages)));
  assert(await page.evaluate(()=>window.__autoPosts[0].state==='incomplete'&&window.__autoPosts.filter(value=>value.packages).length===1),'Auto start invalidates old quotes then emits one stable complete measurement set');
  await page.evaluate(()=>{const row=document.querySelector('[ewf-packaging-row]');for(let index=0;index<20;index++)row.className='angular-validation-'+index;});
  await page.waitForTimeout(2200);assert(await page.evaluate(()=>window.__autoPosts.length===2),'Repeated class-only validation churn neither invalidates quotes nor floods captures');
  await page.evaluate(()=>{const weight=document.querySelector('input[name="weight"]');weight.value='4';weight.dispatchEvent(new Event('input',{bubbles:true}));weight.value='4.5';weight.dispatchEvent(new Event('input',{bubbles:true}));weight.value='4.75';weight.dispatchEvent(new Event('change',{bubbles:true}));});
  assert(await page.evaluate(()=>window.__autoPosts.at(-1).state==='incomplete'),'Editing actual measurements promptly invalidates old quotes');
  await page.waitForFunction(()=>window.__autoPosts.at(-1).packages?.[0]?.weightLb===4.75);
  assert(await page.evaluate(()=>window.__autoPosts.filter(value=>value.packages).length===2),'Rapid input changes collapse into one final stable measurement capture');
  await page.evaluate(()=>{document.querySelector('input[name="weight"]').value='6.25';});
  await page.waitForFunction(()=>window.__autoPosts.at(-1).packages?.[0]?.weightLb===6.25);
  assert(true,'Polling detects programmatic DHL input changes without native input events');
  await page.evaluate(()=>{const quantity=document.querySelector('input[name="quantity"]');quantity.value='3';quantity.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.waitForFunction(()=>window.__autoPosts.at(-1).packages?.length===3);
  assert(await page.evaluate(()=>window.__autoPosts.at(-1).packages.every(box=>box.weightLb===6.25)),'Auto quantity expansion preserves each box’s full packed weight');
  await page.evaluate(()=>{document.querySelector('[ewf-packaging-row-edit-dimensions] .select-units').textContent='cm';});await page.waitForFunction(()=>window.__autoPosts.at(-1).state==='incomplete');
  const invalidCount=await page.evaluate(()=>window.__autoPosts.length);await page.waitForTimeout(2200);assert(await page.evaluate(count=>window.__autoPosts.length===count,invalidCount),'Metric or incomplete rows send one paused signal instead of stale boxes or repeated invalidations');
  await page.evaluate(()=>{document.querySelector('[ewf-packaging-row-edit-dimensions] .select-units').textContent='in.';});await page.waitForFunction(()=>window.__autoPosts.at(-1).packages?.length===3);
  assert(await page.evaluate(()=>window.__autoPosts.every((value,index,list)=>value.type!=='capture'||index===0||value.sequence>list[index-1].sequence)),'Every changed measurement or paused event carries an increasing sequence');
  await page.evaluate(()=>window.__ports.at(-1).messages.forEach(fn=>fn({type:'stop'})));const stoppedCount=await page.evaluate(()=>window.__autoPosts.length);await page.evaluate(()=>{document.querySelector('input[name="weight"]').value='9';});await page.waitForTimeout(2200);assert(await page.evaluate(count=>window.__ports.at(-1).disconnected&&window.__autoPosts.length===count,stoppedCount),'Turning auto off disconnects observers and stops later automatic captures');
  await start();await page.waitForFunction(()=>window.__autoPosts.at(-1).packages?.[0]?.weightLb===9);await page.evaluate(()=>history.replaceState({},'','/us/en/checkout.html'));await page.waitForFunction(()=>window.__ports.at(-1).disconnected);assert(await page.evaluate(()=>window.__autoPosts.at(-1).type==='stop'),'A different route or checkout page stops the session rather than reading it');
  await page.unroute('https://mydhl.express.dhl/**');
  await page.addInitScript(()=>{window.__autoEnabled=false;window.__popupActions=[];window.chrome={runtime:{sendMessage:async message=>{window.__popupActions.push(message.action);if(message.action==='package-status')return {ok:true,packageStatus:{carrier:'dhl',canImport:true}};if(message.action==='auto-start'||message.action==='auto-stop')window.__autoEnabled=message.action==='auto-start';if(message.action.startsWith('auto-'))return {ok:true,autoStatus:{enabled:window.__autoEnabled},message:window.__autoEnabled?'Automatic filling is on for this tab and current customer.':'Automatic filling is off.'};return {ok:false,message:'No prepared shipment.'};}}};});
  await page.goto('http://127.0.0.1:4191/popup.html');await page.locator('#legacy-summary').click();await page.waitForFunction(()=>!document.getElementById('auto-fill').disabled);await page.locator('#auto-fill').check();
  assert(await page.locator('#auto-fill').isChecked()&&await page.locator('#read-package').isDisabled(),'Popup exposes explicit auto consent and avoids competing manual copies while it is on');
  assert((await page.locator('#auto-fill-status').innerText()).includes('current customer'),'Popup explains the tab and customer scope');
  await page.locator('#auto-fill').uncheck();assert(!await page.locator('#read-package').isDisabled()&&(await page.locator('#auto-fill-status').innerText()).includes('off'),'Turning auto off restores manual copy');
  await page.screenshot({path:'output/playwright/dhl-auto-popup.png',fullPage:true});
  return {passed:checks.length,checks};
}
