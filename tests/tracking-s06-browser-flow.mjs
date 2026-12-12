async page=>{
 const f=page.context().__canonicalHealth240,checks=[],controlledChecks=[],errors=[],blocked=[],contexts=[],pages=[page],id=f.scenario.shipmentId;
 const ok=(value,label)=>{if(!value)throw Error(label);checks.push(label);},controlled=(value,label)=>{ok(value,label);controlledChecks.push(label);},result={actualFullApp:true,actualTls:true,memoryOnly:false,realStoreTouched:false,checks,controlledChecks,passed:0,failed:0};page.context().__canonicalHealth240Result=result;
 const watch=async p=>{p.setDefaultTimeout(25000);p.on('pageerror',e=>errors.push(e.message));await p.context().route('**/*',r=>f.nodes.some(n=>new URL(r.request().url()).origin===n.origin)?r.continue():(blocked.push(r.request().url()),r.abort()));};
 const sign=async(p,person)=>{await p.locator('#staff-entry-dialog').waitFor();await p.locator('#staff-entry-person').selectOption(person.id);await p.locator('#staff-entry-pin').fill(person.pin);await p.locator('#staff-entry-submit').click();await p.locator('#staff-entry-dialog').waitFor({state:'hidden'});};
 const helpers=p=>p.evaluate(async()=>{const c=await import('./connected.mjs');window.__s06Api=(path,body)=>c.api(path,body,body===undefined?'GET':'POST');window.__s06Refresh=()=>c.refreshConnectedState({invalidateQuotes:false});});
 const api=(p,path,body)=>p.evaluate(async({path,body})=>__s06Api(path,body),{path,body}),refresh=p=>p.evaluate(()=>__s06Refresh()),stats=()=>fetch(f.controlOrigin+'/status').then(r=>r.json()),control=path=>fetch(f.controlOrigin+'/scenario/'+path).then(r=>r.json());
 const panel=p=>p.locator('.saved-tracking'),check=p=>panel(p).getByRole('button',{name:'Check carrier now',exact:true});
 const open=async p=>{await p.evaluate(async id=>(await import('./checkout.mjs')).openSavedShipment(id),id);await panel(p).waitFor();await panel(p).evaluate(n=>n.open=true);await check(p).waitFor();};
 const waitChecks=async count=>{for(let i=0;i<150;i++){if((await stats()).scenario.job.checks===count)return;await new Promise(r=>setTimeout(r,20));}throw Error('Saved observation count did not reach '+count);};
 const clickCheck=async(p,count)=>{await check(p).click();await waitChecks(count);await check(p).waitFor({state:'visible'});await p.waitForFunction(()=>{const n=[...document.querySelectorAll('.saved-tracking button')].find(n=>n.textContent==='Check carrier now');return n&&!n.disabled;});};
 try{
  for(let i=0;i<3;i++){if(i){const c=await page.context().browser().newContext({viewport:{width:1366,height:1000}});contexts.push(c);pages.push(await c.newPage());}const p=pages[i];await watch(p);await p.goto(f.nodes[i].origin+'/');await sign(p,f.people[0]);await helpers(p);}
  ok(f.scenario.canonicalCashPaid&&f.scenario.originalBoxes===2,'A genuine canonical cash sale owns the original two-box label group');
  await open(page);ok((await stats()).scenario.calls===0,'Opening the saved shipment reads local reports with zero carrier GETs');ok((await api(page,'/api/session')).manager.unlocked===false,'Authorized counter staff can check tracking without owner approval');await check(page).focus();await page.keyboard.press('Enter');await waitChecks(1);await page.waitForFunction(()=>[...document.querySelectorAll('.saved-tracking button')].some(n=>n.textContent==='Check carrier now'&&!n.disabled));
  ok((await stats()).scenario.calls===3,'One explicit keyboard check reads exactly the original order and both saved trackers');ok((await panel(page).innerText()).includes('Carrier reports a tracking problem')&&(await panel(page).innerText()).includes('On the way'),'Each original box has a plain carrier status');ok((await panel(page).innerText()).includes('2 of 3 supplied scans shown'),'Limited scan history clearly states both retained and supplied counts');
  for(const p of pages.slice(1))await open(p);ok((await stats()).scenario.calls===3,'Other actual TLS registers open the same shared report without a fresh carrier lookup');ok((await panel(pages[2]).innerText()).includes('Carrier reports a tracking problem'),'The third register sees the first register’s accepted carrier report');
  const note=panel(page).getByLabel('Add a short note'),saveNote=panel(page).getByRole('button',{name:'Save note',exact:true});
  await panel(page).getByText('Follow-up notes',{exact:true}).click();
  await note.fill('SYNTHETIC pending note');
  await panel(page).getByRole('button',{name:'Mark reviewed',exact:true}).click();await panel(page).getByText('Reviewed by staff. Carrier facts remain unchanged.',{exact:true}).waitFor();ok((await api(page,'/api/shipments/'+id+'/tracking')).currentIssueCount===1,'Mark reviewed preserves the carrier exception and original custody/payment status');
  ok(await note.isVisible()&&await note.inputValue()==='SYNTHETIC pending note','Mark reviewed keeps the follow-up editor and unsaved text visible');
  let reviewRequests=0;
  const countReviews=req=>{if(req.url().endsWith('/tracking/review'))reviewRequests++;};
  page.on('request',countReviews);
  for(const value of ['','SYNTHETIC <internal>','é'.repeat(151)]){
   await note.fill(value);await saveNote.click();
   await panel(page).locator('.tracking-note-error').waitFor();
   ok(await note.getAttribute('aria-invalid')==='true'&&await note.inputValue()===value&&await note.evaluate(n=>n===document.activeElement),'Invalid note stays editable and focused ('+(value?'length '+value.length:'empty')+')');
  }
  ok(reviewRequests===0&&(await stats()).scenario.job.actions===1,'Blank, marked-up and oversized notes never create pending reviews');
  await note.fill('SYNTHETIC customer advised to check original carrier account');
  await note.press('Enter');
  await panel(page).locator('details[data-note-issue][open] p').filter({hasText:'customer advised'}).waitFor();
  page.off('request',countReviews);
  ok(reviewRequests===1&&(await stats()).scenario.calls===3&&(await stats()).scenario.job.actions===2,'A follow-up note is saved once without contacting the provider');
  ok(await note.isVisible()&&await note.inputValue()===''&&await note.evaluate(n=>n===document.activeElement),'A saved note stays visible and the cleared editor keeps keyboard focus');
  await note.evaluate(n=>n.closest('.tracking-review-card').scrollIntoView({block:'center'}));
  await page.screenshot({path:'output/playwright/tracking-s06-note.png'});
  await page.locator('#checkout-close').click();await page.evaluate(async()=>(await import('./checkout.mjs')).openHistory());await page.locator('#history-tracking-issues').click();await page.locator('#tracking-inbox-dialog').getByText('No saved issue matches this view.',{exact:false}).waitFor();ok((await page.locator('.tracking-inbox-dialog .tracking-muted').last().innerText()).includes('Only saved checks are covered'),'Inbox coverage stays explicit rather than certifying unscanned shipments');await page.locator('#tracking-inbox-view').selectOption('carrier_issues');await page.locator('.tracking-inbox-card').waitFor();ok((await stats()).scenario.calls===3,'Changing the saved issue filter makes no carrier lookup');
  const inbox=page.locator('#tracking-inbox-dialog'),filter=inbox.locator('#tracking-inbox-view'),row=inbox.locator('.tracking-inbox-card');
  const saved=await api(page,'/api/shipments/'+id+'/tracking'),numbers=await row.locator('.tracking-number').allTextContents();
  ok(numbers.length===2&&saved.boxes.every((box,i)=>numbers[i]===box.trackingNumber),'Both original tracking numbers appear in box order in the inbox');
  ok((await row.innerText()).includes('Carrier reports a tracking problem')&&(await row.innerText()).includes('On the way'),'The inbox shows each saved box status without opening a shipment');
  const selected=await api(page,'/api/shipments/tracking-issues?view=carrier_issues&limit=20');
  const receipt=selected.shipments[0].receiptNumber;
  ok(receipt&&(await row.innerText()).includes(receipt),'The inbox distinguishes repeat recipients by the saved receipt number');
  const choose=row.getByRole('button',{name:'Open shipment',exact:true});
  const shipmentPath='**/api/shipments/'+id;
  for(const path of ['**/api/session',shipmentPath]){
   let release,finish,held=false,staleReads=0;
   const wait=new Promise(r=>release=r),done=new Promise(r=>finish=r);
   const holdRead=async r=>{const response=await r.fetch();held=true;await wait;await r.fulfill({response});finish();};
   const countReads=req=>{if(req.url().endsWith('/api/shipments/'+id))staleReads++;};
   page.on('request',countReads);
   await page.route(path,holdRead,{times:1});

   await choose.click();
   for(let i=0;i<150&&!held;i++)await new Promise(r=>setTimeout(r,20));
   try{
    controlled(held&&await choose.isDisabled(),'A pending '+(path===shipmentPath?'shipment read':'employee check')+' blocks duplicate shipment opens');
    await filter.selectOption('to_review');
    await inbox.getByText('No saved issue matches this view.',{exact:false}).waitFor();
   }finally{release();}
   await done;await page.unroute(path,holdRead);await page.waitForTimeout(100);
   page.off('request',countReads);
   controlled(await inbox.isVisible()&&await filter.inputValue()==='to_review'&&!await page.locator('#checkout-dialog').isVisible()&&staleReads===(path===shipmentPath?1:0),
    'A late '+(path===shipmentPath?'shipment read':'employee check')+' cannot replace a newer filter or start a second shipment read');
   await filter.selectOption('carrier_issues');await row.waitFor();
  }
  await page.route(shipmentPath,r=>r.fulfill({status:503,json:{error:'Synthetic shipment read unavailable.'}}),{times:1});
  await choose.click();
  await row.locator('.tracking-inbox-open-error').waitFor();
  controlled(await inbox.isVisible()&&await filter.inputValue()==='carrier_issues'&&await choose.isEnabled()&&await choose.evaluate(n=>n===document.activeElement),
   'A failed shipment read keeps the current filter and returns focus to the retry button');
  await choose.press('Enter');
  await panel(page).waitFor();await check(page).waitFor();
  ok(!await inbox.isVisible()&&await panel(page).evaluate(n=>n.open),'Retry closes the inbox and lands directly on the selected shipment’s Carrier updates section');
  await control('clear');await clickCheck(page,2);await control('error');await clickCheck(page,3);const recurring=await api(page,'/api/shipments/'+id+'/tracking');ok(recurring.unreviewedCount>=1&&recurring.currentIssueCount===1,'A newly recurring carrier exception never inherits the earlier staff review');
  const oldCount=(await stats()).scenario.job.checks;await control('hold');await check(page).click();for(let i=0;i<100&&!(await stats()).scenario.waiting;i++)await new Promise(r=>setTimeout(r,20));await api(page,'/api/staff/lock',{});await refresh(page);await sign(page,f.people[1]);await control('release');await refresh(page);controlled(!(await panel(page).count())||!(await panel(page).isVisible())||!(await panel(page).innerText()).includes('SYNTHETIC PRIVATE'),'A provider reply held across employee replacement cannot expose the old private tracking view');controlled((await stats()).scenario.job.checks===oldCount,'Leaving during the provider read prevents a new observation rather than adopting the replacement employee');
  await page.evaluate(async id=>(await import('./checkout.mjs')).openSavedShipment(id),id);await panel(page).evaluate(n=>n.open=true);await panel(page).getByRole('button',{name:'Check saved result',exact:true}).click();await panel(page).getByRole('button',{name:'Use latest saved report',exact:true}).waitFor();controlled((await stats()).scenario.job.checks===oldCount,'The replacement employee checks the original missing receipt without replaying the departed employee request');await panel(page).getByRole('button',{name:'Use latest saved report',exact:true}).click();await check(page).waitFor();
  const beforeLoss=await stats();let lost=false;const pattern='**/api/shipments/'+id+'/tracking/refresh',lostRoute=async route=>{if(lost)return route.continue();lost=true;await route.fetch();await route.abort('failed');};await page.route(pattern,lostRoute);await check(page).click();await panel(page).getByRole('button',{name:'Check saved result',exact:true}).waitFor();await page.unroute(pattern,lostRoute);const afterLoss=await stats();controlled(afterLoss.scenario.job.checks===beforeLoss.scenario.job.checks+1,'A deliberately lost accepted response keeps one durable report with its original request');await panel(page).getByRole('button',{name:'Check saved result',exact:true}).click();await check(page).waitFor();const recovered=await stats();controlled(recovered.scenario.job.checks===afterLoss.scenario.job.checks&&recovered.scenario.calls===afterLoss.scenario.calls,'Original receipt recovery adds no duplicate observation or provider GET');ok(recovered.scenario.job.actors.at(-1)===f.people[1].id,'The recovered report retains the actual employee who deliberately checked it');
  await control('missing');await clickCheck(page,oldCount+2);ok((await panel(page).innerText()).includes('Could not check this box')&&(await panel(page).innerText()).includes('Earlier saved report:'),'A lookup outage remains separate from an earlier matched carrier report');
  await control('address-detail');await clickCheck(page,oldCount+3);ok((await panel(page).innerText()).includes('Carrier says the address needs correction'),'An in-transit carrier exception clearly explains the address correction that staff need to review');
  for(const mode of ['replacement employee','same employee fresh PIN','newer shipment view']){
   const p=pages[1];if(await p.locator('#checkout-dialog').evaluate(n=>n.open))await p.locator('#checkout-close').click();await p.evaluate(async()=>(await import('./checkout.mjs')).openHistory());await p.locator('#history-tracking-issues').click();await p.locator('#tracking-inbox-view').selectOption('all_saved_checks');await p.locator('.tracking-inbox-card').waitFor();
   let release,finish,held=false;const wait=new Promise(r=>release=r),done=new Promise(r=>finish=r),path='**/api/shipments/'+id,route=async r=>{if(held)return r.continue();const response=await r.fetch();held=true;await wait;await r.fulfill({response});finish();};await p.route(path,route);await p.locator('.tracking-inbox-card').getByRole('button',{name:'Open shipment',exact:true}).click();for(let i=0;i<150&&!held;i++)await new Promise(r=>setTimeout(r,10));controlled(held,'Selected-alert '+mode+' control holds the actual accepted original shipment read');
   if(mode==='newer shipment view')await p.evaluate(async id=>(await import('./checkout.mjs')).openSavedShipment(id),id);else await api(p,'/api/staff/sign-in',{staffId:f.people[1].id,pin:f.people[1].pin});const beforeScroll=await p.locator('#checkout-dialog').evaluate(n=>n.scrollTop);release();await done;await p.unroute(path,route);await p.waitForTimeout(100);
   await p.locator('#tracking-inbox-dialog').waitFor({state:'hidden'});
   if(mode==='newer shipment view')controlled(!await panel(p).evaluate(n=>n.open)&&await p.locator('#checkout-dialog').evaluate(n=>n.scrollTop)===beforeScroll,'A held old selected-alert read cannot expand or scroll a newer shipment view');else controlled(!await p.locator('#checkout-dialog').evaluate(n=>n.open),'A held selected-alert reply cannot reopen or scroll after '+mode+' even before global state refresh');await refresh(p);
  }
  await page.setViewportSize({width:550,height:760});await check(page).scrollIntoViewIfNeeded();const geometry=await check(page).evaluate(n=>{const r=n.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {hit:hit===n||n.contains(hit),left:r.left,right:r.right,width:innerWidth,height:r.height};});ok(geometry.hit&&geometry.left>=0&&geometry.right<=geometry.width&&geometry.height>=40,'The narrow tracking action is readable, large and not covered by the sticky heading');const heading=await page.locator('#checkout-dialog').evaluate(n=>{const d=n.getBoundingClientRect(),h=n.querySelector('.dialog-heading').getBoundingClientRect();return {top:h.top-d.top,left:h.left-d.left,right:d.right-h.right};});ok(heading.top<=2&&heading.left<=2&&heading.right<=2,'The saved tracking heading stays flush so scrolled content cannot clip above its title');await page.screenshot({path:'output/playwright/tracking-s06-narrow.png'});await page.locator('#checkout-close').click();await page.evaluate(async()=>(await import('./checkout.mjs')).openHistory());await page.locator('#history-tracking-issues').click();await page.locator('#tracking-inbox-view').waitFor();await page.waitForFunction(()=>!document.querySelector('#tracking-inbox-view').disabled);ok((await page.locator('.tracking-inbox-card').innerText()).includes('1 carrier issue ·'),'The inbox uses clear singular wording for one carrier issue');const filterGeometry=await page.locator('#tracking-inbox-view').evaluate(n=>{const r=n.getBoundingClientRect(),h=document.querySelector('#tracking-inbox-title').getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {hit:hit===n,left:r.left,right:r.right,width:innerWidth,below:r.top>=h.bottom};});ok(filterGeometry.hit&&filterGeometry.below&&filterGeometry.left>=0&&filterGeometry.right<=filterGeometry.width,'The narrow inbox heading never covers its first filter control');await page.screenshot({path:'output/playwright/tracking-s06-inbox-narrow.png'});await page.setViewportSize({width:1366,height:1000});await page.screenshot({path:'output/playwright/tracking-s06-desktop.png'});
  const final=await stats();ok(final.scenario.originalPreserved&&final.scenario.externalEffectsPreserved&&final.scenario.moneyPreserved,'Checks preserve original labels, shipment status, customer payment and every external-effect count');ok(final.printerBindingsPreserved&&final.printerSpoolsPreserved&&final.unrelatedPreserved&&final.registerPreserved&&final.staffShiftsPreserved,'Every register retains its drawer, Zebra, unfinished cart, stock and employee shifts');ok(errors.length===0&&blocked.length===0,'The full app has no module errors or outside browser requests');result.passed=checks.length;result.controlledPassed=controlledChecks.length;return result;
 }catch(error){result.passed=checks.length;result.controlledPassed=controlledChecks.length;result.failed=1;result.error=error.stack;await page.screenshot({path:'output/playwright/tracking-s06-failure.png'}).catch(()=>{});throw error;}finally{await control('release').catch(()=>{});for(const c of contexts)await c.close();}
}
