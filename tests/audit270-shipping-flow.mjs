async page=>{
 const f=page.context().__audit270ShippingFixture,checks=[],errors=[],blocked=[];
 const result={actualFullApp:true,requireStaffIdentity:true,memoryOnly:true,realStoreTouched:false,controlledHardware:false,passed:0,failed:0,checks,errors,blocked};
 const ok=(value,label)=>{if(!value)throw Error(label);checks.push(label);result.passed=checks.length;};page.context().__audit270ShippingResult=result;
 if(!f?.memoryOnly||!f.requireStaffIdentity)throw Error('Strict isolated fixture required');
 await page.context().route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===f.origin||u.protocol==='data:')return route.continue();blocked.push(u.origin);return route.abort();});page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(10000);
 const call=(path,payload)=>page.evaluate(async({path,payload})=>{try{return {status:200,body:await(await import('/connected.mjs')).api(path,payload,payload===undefined?'GET':'POST')};}catch(e){return {status:e.status,code:e.code,error:e.message};}},{path,payload});
 const idle=()=>page.waitForFunction(()=>![...document.querySelectorAll('dialog[open]')].some(n=>n.getAttribute('aria-busy')==='true'));
 const sign=async index=>{await page.locator('#staff-entry-dialog').waitFor();await page.locator('#staff-entry-person').selectOption(f.people[index].id);await page.locator('#staff-entry-pin').fill(f.people[index].pin);await page.locator('#staff-entry-submit').click();await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});await idle();};
 const stats=async()=>(await call('/api/audit270-shipping/status')).body;
 try{
  await page.setViewportSize({width:1366,height:950});await page.goto(f.origin+'/');await sign(0);
  const intake=await call('/api/operations/intakes',{type:'dropoff',customerName:'Audit two-box return',carrier:'ups',packageCount:2,trackingNumbers:['AUDIT270-BOX-1','AUDIT270-BOX-2'],staff:'Spoofed'});
  ok(intake.status===200&&intake.body.record.events[0].staff===f.people[0].name,'A two-box return records the authenticated employee rather than a supplied name.');
  await page.locator('#station-pickups').click();await page.locator('#pkg-carrier').selectOption('ups');await page.locator('[data-select-intake]').waitFor();await page.locator('[data-select-intake]').check();await page.locator('#pkg-review-pickup').click();await page.locator('#pkg-actual-count').fill('2');await page.locator('#pkg-pickup-note').fill('Audit driver note is kept');await page.locator('#pkg-pickup-confirmed').check();
  ok((await stats()).responses.filter(r=>r.path==='/api/operations/pickups/commit').length===0,'Reviewing a carrier pickup does not record a handover.');
  await page.locator('#pkg-pickup-note').focus();await call('/api/staff/sign-out',{});await page.evaluate(async()=>await(await import('/connected.mjs')).refreshConnectedState({invalidateQuotes:false}));await page.locator('#staff-entry-dialog').waitFor();
  ok(!await page.locator('#package-board-dialog').isVisible()&&!await page.locator('#pkg-pickup-note').count(),'Locking hides the unfinished carrier pickup details.');
  await sign(1);await page.locator('#pkg-actual-count').waitFor();
  ok(await page.locator('#pkg-actual-count').inputValue()==='2','Switching employees restores the unfinished physical box count.');
  ok(await page.locator('#pkg-pickup-note').inputValue()==='Audit driver note is kept','Switching employees preserves the pickup note.');
  ok(!await page.locator('#pkg-pickup-confirmed').isChecked(),'The new employee must recheck physical handover instead of inheriting a confirmation.');
  await page.locator('#pkg-actual-count').fill('1');await page.locator('#pkg-pickup-confirmed').check();await page.locator('#pkg-save-pickup').click();await idle();
  ok((await page.locator('#pkg-message').innerText()).includes('physical box'),'A wrong pickup count gives a useful error without losing the review.');
  ok(await page.locator('#pkg-pickup-note').inputValue()==='Audit driver note is kept','Correcting a rejected count keeps the pickup note.');
  await page.locator('#pkg-actual-count').fill('2');await call('/api/audit270-shipping/interrupt',{});await page.locator('#pkg-save-pickup').click();await idle();
  ok(await page.locator('#pkg-save-pickup').innerText()==='Check saved pickup','A lost successful handover reply offers Check saved pickup rather than another Record action.');
  ok(await page.locator('#pkg-actual-count').isDisabled()&&await page.locator('#pkg-pickup-note').isDisabled(),'An uncertain handover freezes its original count and note until the saved result is checked.');
  await page.locator('#pkg-save-pickup').focus();await call('/api/staff/sign-out',{});await page.evaluate(async()=>await(await import('/connected.mjs')).refreshConnectedState({invalidateQuotes:false}));await sign(0);await page.locator('#pkg-save-pickup').waitFor();
  ok(await page.locator('#pkg-save-pickup').innerText()==='Check saved pickup'&&await page.locator('#pkg-actual-count').isDisabled(),'A second employee resumes the same uncertain pickup instead of making another request.');
  const afterSave=await stats(),commits=afterSave.requests.filter(r=>r.path==='/api/operations/pickups/commit').length;
  await page.route('**/api/operations/pickups/*',route=>route.fulfill({status:403,contentType:'application/json',body:JSON.stringify({error:'Synthetic inaccessible saved pickup',code:'QA_LOOKUP_UNAVAILABLE'})}),{times:1});
  await page.locator('#pkg-save-pickup').click();await idle();
  ok(await page.locator('#pkg-save-pickup').innerText()==='Check saved pickup'&&await page.locator('#pkg-actual-count').isDisabled(),'A failed saved-result lookup preserves the original uncertain request and frozen count.');
  ok((await stats()).requests.filter(r=>r.path==='/api/operations/pickups/commit').length===commits,'An inaccessible saved result cannot trigger a replacement handover.');
  await page.locator('#pkg-save-pickup').click();await page.locator('#pkg-receipt').waitFor();await idle();
  ok((await stats()).requests.filter(r=>r.path==='/api/operations/pickups/commit').length===commits,'Checking a saved pickup recovers the receipt without submitting another handover.');
  ok((await page.locator('#pkg-receipt').innerText()).includes(f.people[1].name),'The completed pickup receipt identifies the employee who confirmed it.');
  ok((await page.locator('#pkg-receipt').innerText()).includes('Audit driver note is kept'),'The recovered pickup receipt retains the original note.');
  await page.getByRole('button',{name:'Back to carrier pickups',exact:true}).click();await idle();ok(await page.locator('[data-select-intake]').count()===0,'The handed-over two-box group no longer appears as waiting for carrier pickup.');
  await page.locator('#pkg-close').click();await page.locator('#station-packages').click();await page.locator('.pkg-package').filter({hasText:'Synthetic Pickup'}).waitFor();await idle();ok(await page.locator('.pkg-package').count()===1,'The unrelated customer-held parcel remains in store after the outbound return is handed over.');
  const final=await stats();ok(JSON.stringify(final.original)===JSON.stringify(final.preserved),'Pickup review and recovery preserve unrelated sales, saved cart, drawer, mail, shipment labels and time records.');
  ok(final.external===0&&final.counters.purchases===0&&final.counters.prints===0&&final.counters.testPrints===0,'Recovery performs no carrier purchase, physical print, email or external request.');
  ok(!errors.length&&!blocked.length,'The full shipping recovery workflow has no uncaught browser error or outside request.');
  await page.screenshot({path:'output/playwright/audit270-shipping-recovery.png'});
 }catch(error){result.failed=1;result.error=error.stack;await page.screenshot({path:'output/playwright/audit270-shipping-failure.png'}).catch(()=>{});}
 return result;
}
