async page=>{
 const f=page.context().__capacityFixture,checks=[],errors=[],blocked=[];
 const ok=(value,label)=>{if(!value)throw Error(label);checks.push(label);};const openClock=async()=>{await page.locator('#staff-capacity-notice').getByRole('button',{name:'What to do next',exact:true}).click();};
 if(!f?.isolated||!f.memoryOnly||[4173,4174,4175].includes(f.port))throw Error('Disposable capacity fixture required');
 await page.context().route('**/*',route=>{if(new URL(route.request().url()).origin===f.origin)return route.continue();blocked.push(route.request().url());return route.abort();});page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.setViewportSize({width:1366,height:768});await page.goto(f.origin+'/');await page.locator('#staff-entry-pin').waitFor();
  if(await page.locator('#staff-entry-person').isVisible())await page.locator('#staff-entry-person').selectOption(f.personId);
  await page.locator('#staff-entry-pin').fill('246810');await page.locator('#staff-entry-submit').click();await page.locator('#staff-capacity-notice').waitFor({state:'visible'});await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});
  ok((await page.locator('#staff-current-name').innerText()).includes('SYNTHETIC Capacity Staff'),'The correct employee can sign in at the exact history limit');
  ok((await page.locator('#staff-capacity-notice').innerText()).includes('Counter paused'),'An explicit recovery notice replaces a silent locked counter');
  await openClock();await page.locator('#staff-dialog').getByRole('heading',{name:'Owner review needed',exact:true}).waitFor();
  ok((await page.locator('#staff-dialog').innerText()).includes('This sign-in could not be added'),'The UI does not claim the maintenance sign-in was audited');
  ok(await page.locator('#staff-clock-in').count()===0,'Unavailable clock changes are not offered as dead-end buttons');
  await page.locator('#staff-dialog').getByRole('button',{name:'Open Store setup',exact:true}).click();await page.locator('#manager-dialog').waitFor({state:'visible'});
  ok(await page.locator('#manager-dialog').isVisible(),'The maintenance escape opens the actual owner setup screen');
  // Unlock through the same local security endpoint; no browser storage or invented owner state.
  await page.evaluate(async()=>{const session=await fetch('/api/session').then(r=>r.json()),r=await fetch('/api/unlock',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrfToken},body:JSON.stringify({pin:'824691'})});if(!r.ok)throw Error(await r.text());});
  await page.reload();await page.locator('#staff-capacity-notice').waitFor({state:'visible'});await openClock();
  const staff=page.locator('#staff-dialog');await staff.getByRole('button',{name:'Time records & export',exact:true}).waitFor();await staff.getByRole('button',{name:'Time records & export',exact:true}).click();await staff.getByRole('button',{name:'Export these time records',exact:true}).waitFor();
  const download=page.waitForEvent('download');await staff.getByRole('button',{name:'Export these time records',exact:true}).click();const exported=await download;ok(exported.suggestedFilename().startsWith('ShipSimple-time-'),'The owner can export time records from the paused counter');
  ok(await staff.getByRole('button',{name:'Add a missed shift',exact:true}).count()===0,'Full-history reports do not offer an impossible time correction');
  await page.screenshot({path:'output/playwright/capacity234-maintenance-report.png'});await page.setViewportSize({width:550,height:760});
  ok(await staff.locator('#staff-close').evaluate(node=>{const r=node.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;}),'The recovery window has a visible exit on a narrow screen');
  const status=await fetch(f.origin+'/api/capacity234/status').then(r=>r.json());ok(status.unchanged&&status.auditEntries===25000,'The walkthrough keeps all original staff records unchanged');ok(status.externalRequests===0&&status.counters.purchases===0&&status.counters.prints===0&&blocked.length===0,'Recovery touches no carrier, printer or external account');ok(errors.length===0,'Maintenance navigation has no uncaught browser errors');
  return page.context().__capacityResult={passed:checks.length,checks,errors,blocked,actualFullApp:true,memoryOnly:true,realStoreTouched:false};
 }catch(error){page.context().__capacityResult={passed:checks.length,checks,errors,blocked,failed:1,error:error.message};await page.screenshot({path:'output/playwright/capacity234-failure.png'}).catch(()=>{});throw error;}
}
