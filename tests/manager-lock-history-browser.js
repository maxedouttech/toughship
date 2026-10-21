// Run after connected-browser.js on the isolated 4187 fixture. No purchases or prints.
async page=>{
  const checks=[],assert=(ok,message)=>{if(!ok)throw Error(message);checks.push(message);};let rejectLock=true;
  await page.route('**/api/lock',route=>{if(rejectLock){rejectLock=false;return route.fulfill({status:503,json:{error:'ISOLATED temporary lock failure',code:'fixture_unavailable'}});}return route.continue();});
  await page.goto('http://127.0.0.1:4187');await page.locator('#settings-button').click();await page.locator('#unlock-pin').fill('824691');await page.locator('#unlock-form button').click();await page.locator('#manager-settings').waitFor({state:'visible'});
  await page.locator('[data-carrier=ups]').locator('..').locator('summary').click();await page.locator('[data-carrier=ups] [name=clientSecret]').fill('QA-UNSAVED-SECRET');
  await page.locator('#manager-close').click();await page.locator('#manager-error').filter({hasText:'could not be locked'}).waitFor();
  assert(await page.locator('#manager-dialog').isVisible(),'Failed manager lock keeps the settings dialog open');
  assert((await page.request.get('http://127.0.0.1:4187/api/session').then(r=>r.json())).manager.unlocked===true,'Failure test confirms server access remains unlocked while warning is shown');
  assert(await page.locator('[data-carrier=ups] [name=clientSecret]').inputValue()==='','Attempting to close clears unsaved credential fields even if locking fails');
  await page.locator('#manager-lock').click();await page.locator('#manager-dialog').waitFor({state:'hidden'});
  assert((await page.request.get('http://127.0.0.1:4187/api/session').then(r=>r.json())).manager.unlocked===false,'Retry locks the server before closing manager settings');
  await page.locator('#settings-button').click();await page.locator('#unlock-pin').fill('824691');await page.locator('#unlock-form button').click();await page.locator('#manager-settings').waitFor({state:'visible'});rejectLock=true;await page.locator('#manager-dialog').press('Escape');await page.locator('#manager-error').filter({hasText:'could not be locked'}).waitFor();assert(await page.locator('#manager-dialog').isVisible(),'Escape uses the same fail-closed manager lock path');await page.locator('#manager-lock').click();await page.locator('#manager-dialog').waitFor({state:'hidden'});
  const jobs=['A','B'].map(letter=>({id:'fixture-'+letter,createdAt:Date.now(),carrier:'ups',source:'website',serviceName:'Fixture '+letter,status:'external_completed',customerTotalCents:1200,carrierEstimateCents:1000,carrierChargeCents:null,staffReportedCarrierCostCents:1000,ticketNumber:'TICKET-'+letter,trackingNumber:'TRACK-'+letter,documents:[],warnings:[],message:'ISOLATED saved-job fixture'}));
  const held=[];let heldTicket=null;
  await page.route('**/api/shipments',route=>route.fulfill({json:{shipments:jobs,shipping:{}}}));
  await page.route('**/api/shipments/fixture-*',route=>new Promise(resolve=>held.push({route,resolve,id:route.request().url().split('/').pop()})));
  await page.route('**/api/shipments/fixture-B/ticket',route=>new Promise(resolve=>{heldTicket={route,resolve};}));
  const waitHeld=async count=>{for(let i=0;i<100&&held.length<count;i++)await new Promise(resolve=>setTimeout(resolve,10));if(held.length<count)throw Error('Expected held history request '+count);};
  const release=async(index,change={})=>{const h=held[index],job=jobs.find(job=>job.id===h.id);await h.route.fulfill({json:{...job,...change}});h.resolve();};
  const tick=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await page.locator('#shipment-history').click();await page.locator('#history-dialog').waitFor({state:'visible'});const openA=page.locator('.history-job').filter({hasText:'Fixture A'}).getByRole('button'),openB=page.locator('.history-job').filter({hasText:'Fixture B'}).getByRole('button');
  await openA.click();await waitHeld(1);await openB.click();await waitHeld(2);await release(1);await page.locator('#checkout-summary').filter({hasText:'TRACK-B'}).waitFor();await release(0);await tick();
  assert((await page.locator('#checkout-summary').innerText()).includes('TRACK-B'),'Older history response cannot replace the most recently chosen shipment');
  await page.locator('#shipment-result').getByRole('button',{name:'Refresh saved status',exact:true}).click();await waitHeld(3);await page.locator('#checkout-close').click();await page.locator('#checkout-dialog').waitFor({state:'hidden'});await release(2);await tick();
  assert(await page.locator('#checkout-dialog').isHidden(),'Closing shipment status prevents a delayed refresh from reopening it');
  await page.locator('#shipment-history').click();await page.locator('#history-dialog').waitFor({state:'visible'});await openB.click();await waitHeld(4);await release(3);await page.locator('#checkout-summary').filter({hasText:'TRACK-B'}).waitFor();
  await page.locator('#shipment-result').getByRole('button',{name:'Refresh saved status',exact:true}).click();await waitHeld(5);await page.locator('.ticket-attach-form').locator('..').locator('summary').click();await page.locator('.ticket-attach-form input').fill('SILVER-NEW');await page.locator('.ticket-attach-form button').click();for(let i=0;i<100&&!heldTicket;i++)await new Promise(resolve=>setTimeout(resolve,10));if(!heldTicket)throw Error('Expected held ticket update');await release(4,{trackingNumber:'STALE-REFRESH'});await tick();
  assert((await page.locator('#checkout-summary').innerText()).includes('TRACK-B')&&await page.locator('.ticket-attach-form button').isDisabled(),'A delayed GET cannot change the displayed job during a saved-shipment action');
  await heldTicket.route.fulfill({json:{...jobs[1],ticketNumber:'SILVER-NEW'}});heldTicket.resolve();await page.locator('#shipment-result').filter({hasText:'SILVER-NEW'}).waitFor();assert((await page.locator('#checkout-summary').innerText()).includes('TRACK-B'),'The completed action keeps its intended shipment and updated ticket');await page.locator('#checkout-close').click();
  await page.locator('#shipment-history').click();await page.locator('#history-dialog').waitFor({state:'visible'});await openA.click();await waitHeld(6);await page.locator('#history-close').click();await release(5);await tick();assert(await page.locator('#checkout-dialog').isHidden()&&await page.locator('#history-dialog').isHidden(),'Closing history discards its pending shipment-open response');
  await page.unrouteAll({behavior:'wait'});return {passed:checks.length,checks,actualPurchases:0,actualPrints:0};
}
