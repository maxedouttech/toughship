// Isolated extension-popup UI checks. chrome.runtime is a fixture; no carrier or local API requests.
async page=>{
  const checks=[],assert=(value,message)=>{if(!value)throw Error(message);checks.push(message);},errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    window.__helperMessages=[];window.__helperFixture='multi';
    window.chrome={runtime:{sendMessage:async message=>{
      window.__helperMessages.push(message);
      if(message.action!=='status'){if(message.action==='fill')window.__helperBoundTarget=message.scope==='box'?{scope:'box',packageSequenceNumber:message.packageSequenceNumber}:{scope:'shipment'};return {ok:true,message:message.action==='fill'?'Fixture details filled. Check all fields before getting a quote.':'Fixture USD prices sent to ShipSimple for review.'};}
      if(window.__helperFixture==='missing')return {ok:false,message:'Prepare the current shipment in ShipSimple again.'};
      if(window.__helperFixture==='disconnected')throw Error('Fixture connection unavailable');
      const packageCount=window.__helperFixture==='single'?1:window.__helperFixture==='invalid'?21:3;
      return {ok:true,status:{carrier:'usps',packageCount,activeTarget:window.__helperBoundTarget||null,expiresAt:Date.now()+600000,targets:[{scope:'shipment'},...(packageCount===3?[1,2,3].map(packageSequenceNumber=>({scope:'box',packageSequenceNumber})):[])]}};
    }}};
  });
  await page.goto('http://127.0.0.1:4194/popup.html');await page.setViewportSize({width:380,height:900});
  await page.locator('#fill').waitFor({state:'visible'});await page.waitForFunction(()=>!document.getElementById('fill').disabled);
  assert((await page.locator('#prepared').innerText())==='USPS · 3 boxes prepared','Popup identifies the prepared carrier and every box');
  assert(await page.locator('#target option').count()===4&&await page.locator('#target').inputValue()==='0','Multi-box target defaults to all boxes and offers every individual box');
  assert((await page.locator('#target-help').innerText()).includes('separate package entry for every box'),'Whole-shipment option explains that every box needs a carrier entry');
  assert((await page.locator('#fill').innerText())==='Fill all 3 boxes','Whole-shipment fill button states its scope');
  assert(await page.locator('#read').isDisabled(),'Read waits for a successful fill in the same selection');
  await page.locator('#fill').click();
  assert(await page.evaluate(()=>JSON.stringify(window.__helperMessages.at(-1))===JSON.stringify({action:'fill',scope:'shipment'})),'Whole-shipment fill sends an explicit shipment scope');
  assert(!await page.locator('#read').isDisabled(),'Successful fill enables reading the matching shipment quote');
  await page.locator('#read').click();
  assert(await page.evaluate(()=>window.__helperMessages.at(-1).action==='read'&&window.__helperMessages.at(-1).scope==='shipment'),'Whole-shipment read sends an explicit shipment scope');
  await page.locator('#target').selectOption('2');
  assert((await page.locator('#fill').innerText())==='Fill Box 2 details'&&(await page.locator('#read').innerText())==='Read Box 2 USD prices','Per-box buttons visibly identify the chosen box');
  assert(await page.locator('#read').isDisabled(),'Changing the selected box disables Read until that box is filled');
  assert((await page.locator('#target-help').innerText()).includes('same carrier service')&&(await page.locator('#status').innerText()).includes('Fill this selection before reading'),'Per-box instructions require matching services and refilling before reading');
  await page.locator('#fill').click();await page.locator('#read').click();
  assert(await page.evaluate(()=>window.__helperMessages.slice(-2).every(message=>message.scope==='box'&&message.packageSequenceNumber===2)),'Individual fill and read messages carry the exact box sequence');
  assert((await page.locator('#status').innerText()).includes('sent to ShipSimple for review'),'Read confirmation sends staff back to review the prices');
  await page.locator('#refresh').click();
  assert(await page.locator('#target').inputValue()==='2'&&!await page.locator('#read').isDisabled(),'Reopening the helper restores the last filled box after using carrier Get Quote');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Popup has no horizontal overflow at extension width');
  await page.screenshot({path:'output/playwright/helper-popup-multi.png',fullPage:true});
  await page.evaluate(()=>window.__helperFixture='missing');await page.locator('#refresh').click();
  assert(await page.locator('#fill').isDisabled()&&await page.locator('#read').isDisabled()&&await page.locator('#target-field').isHidden(),'Missing preparation disables actions and hides stale group choices');
  assert((await page.locator('#status').innerText()).includes('Prepare the current shipment'),'Preparation errors tell staff how to continue');
  await page.evaluate(()=>window.__helperFixture='single');await page.locator('#refresh').click();
  assert(await page.locator('#target-field').isHidden()&&(await page.locator('#fill').innerText())==='Fill package details','Single-box workflow keeps its simple original controls');
  assert(!await page.locator('#fill').isDisabled()&&(await page.locator('#prepared').innerText())==='USPS · 1 box prepared','Refresh recovers from missing preparation without reopening the popup');
  await page.evaluate(()=>window.__helperFixture='disconnected');await page.locator('#refresh').click();
  assert(await page.locator('#fill').isDisabled()&&(await page.locator('#status').innerText()).includes('127.0.0.1:4173'),'Connection errors explain where to keep the local counter open');
  await page.evaluate(()=>window.__helperFixture='invalid');await page.locator('#refresh').click();
  assert(await page.locator('#fill').isDisabled(),'Invalid package counts never enable popup actions');
  assert(errors.length===0,'Popup workflow produces no browser exceptions');
  return {passed:checks.length,checks};
}
