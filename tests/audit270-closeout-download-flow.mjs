async page=>{
 const f=page.context().__audit270CloseoutDownloadFixture,checks=[],errors=[],blocked=[],downloads=[],result={actualFullApp:true,controlledCarrier:true,controlledTransport:true,memoryOnly:true,realStoreTouched:false,passed:0,failed:0,checks,errors,blocked};page.context().__audit270CloseoutDownloadResult=result;const ok=(v,label)=>{if(!v)throw Error(label);checks.push(label);result.passed=checks.length;};page.setDefaultTimeout(12000);
 await page.context().route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===f.origin||u.protocol==='blob:'||u.protocol==='data:')return route.continue();blocked.push(u.origin);return route.abort();});page.on('pageerror',e=>errors.push(e.message));page.on('download',d=>downloads.push(d));
 const fixture=(path,payload)=>page.evaluate(async({path,payload})=>await fetch('/api/audit270-closeout-download/'+path,{method:payload===undefined?'GET':'POST'}).then(r=>r.json()),{path,payload});
 const openPaperwork=async()=>{
  await page.evaluate(async()=>(await import('./checkout.mjs')).openHistory());
  await page.locator('#history-carrier-paperwork').click();
  await page.locator('#carrier-closeout-dialog[aria-busy=false]').waitFor();
 };
 const open=async()=>{await openPaperwork();await page.getByRole('link',{name:'Download original carrier PDF',exact:true}).waitFor();};
 try{
  await page.setViewportSize({width:1366,height:900});await page.goto(f.origin+'/');await page.locator('#staff-entry-person').selectOption(f.person.id);await page.locator('#staff-entry-pin').fill(f.person.pin);await page.locator('#staff-entry-submit').click();await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});await open();
  const link=page.getByRole('link',{name:'Download original carrier PDF',exact:true}),before=await fixture('status');ok(before.posts===1,'The strict app opens one previously prepared original two-box carrier form.');
  await fixture('fail-next',{});await link.click();await page.waitForFunction(()=>document.getElementById('carrier-closeout-message').textContent.includes('Download again'));
  ok(await page.locator('#carrier-closeout-dialog').isVisible()&&downloads.length===0,'An actual local PDF503 keeps the carrier paperwork screen open and creates no error file.');
  ok(!await link.getAttribute('aria-busy'),'The failed carrier download restores the same visible retry action.');
  const success=page.waitForEvent('download');await link.click();ok((await success).suggestedFilename()==='carrier-paperwork-'+f.formId+'.pdf','Retry downloads the same original PDF with its exact saved form filename.');
  ok((await page.locator('#carrier-closeout-message').innerText()).includes('Download started'),'The carrier screen explains that the PDF download started.');
  await fixture('hold-next',{});const request=page.waitForRequest(r=>r.url().endsWith('/document'));await link.click();await request;await page.waitForFunction(async()=>await fetch('/api/audit270-closeout-download/status').then(r=>r.json()).then(r=>r.held));const count=downloads.length;await page.locator('#carrier-closeout-dialog .dialog-heading button').click();await fixture('release',{});await page.waitForTimeout(350);
  ok(downloads.length===count&&!await page.locator('#carrier-closeout-dialog').isVisible(),'Closing carrier paperwork during a held valid PDF never downloads a stale file.');
  await open();ok(await link.isVisible(),'The saved original PDF remains available after reopening the screen.');
  const after=await fixture('status');ok(after.posts===1&&after.pickupPosts===0,'PDF retry and cancellation never create another carrier form or pickup inquiry.');
  ok(JSON.stringify(after.original)===JSON.stringify(after.preserved),'Document retrieval preserves paid sales, store settings, original shipping labels and carrier paperwork records.');
  ok(!errors.length&&!blocked.length,'Download recovery has no uncaught browser error or outside network request.');await page.screenshot({path:'output/playwright/audit270-closeout-download.png'});
  const dialog=page.locator('#carrier-closeout-dialog'),close=dialog.locator('.dialog-heading button');
  const idle=()=>page.locator('#carrier-closeout-dialog[aria-busy=false]').waitFor();
  await close.click();
  const jobs=await fixture('start-review',{});
  await openPaperwork();
  const group=dialog.locator('.cc-group').filter({hasText:'UPS'}),a=dialog.locator('#cc-job-'+jobs.a),b=dialog.locator('#cc-job-'+jobs.b);
  const confirm=group.locator('input[id^=cc-confirm-]'),prepare=group.getByRole('button',{name:'Prepare original carrier form'});
  await a.check();await confirm.check();await b.check();
  ok(!await confirm.isChecked(),'Adding another package requires checking the physical labels again.');
  await confirm.check();await b.uncheck();
  ok(!await confirm.isChecked(),'Removing a package also clears the review confirmation.');
  await prepare.click();await idle();
  ok((await fixture('review-status')).posts===0,'Changed packages cannot submit with the previous review.');
  await dialog.getByRole('button',{name:'Check pickup fees',exact:false}).click();
  const times=dialog.locator('input[type=datetime-local]'),pickupReview=dialog.locator('#cc-pickup-confirm');
  for(const edit of [
   ()=>times.first().fill('2099-01-03T08:00'),
   ()=>times.last().fill('2099-01-03T10:00'),
   ()=>dialog.getByLabel('Driver instructions',{exact:false}).fill('Synthetic dock'),
   ()=>dialog.locator('#cc-account-address').check()
  ]){
   await pickupReview.check();await edit();
   ok(!await pickupReview.isChecked(),'Editing pickup details requires reviewing the inquiry again.');
  }
  await dialog.getByRole('button',{name:'Back to paperwork'}).click();
  const attempts=[],reviewStatus=()=>fixture('review-status');
  await page.route('**/api/carrier-closeout/forms',async route=>{
   const payload=route.request().postDataJSON();attempts.push(payload);
   // The first and third requests reach the real app, then lose the reply.
   // The second is interrupted before arrival and needs an explicit retry.
   if(attempts.length!==2)await route.fetch();
   await route.abort('failed');
  });
  await a.check();await confirm.check();await prepare.click();await idle();
  const first=await reviewStatus();
  ok(first.posts===1&&first.forms[0]?.status==='unknown'&&first.forms[0].id===attempts[0].requestId,
    'A lost browser reply leaves one uncertain original form under the same request number.');
  ok(await prepare.isDisabled()&&await dialog.locator('.cc-record .cc-pending').isVisible(),
    'Another batch waits until the interrupted original is resolved.');
  await close.click();await openPaperwork();
  ok(await prepare.isDisabled(),'Closing and reopening cannot bypass the original result.');
  const recover=dialog.getByRole('button',{name:'Recover original result',exact:true});
  await recover.scrollIntoViewIfNeeded();
  ok(await dialog.evaluate(node=>node.querySelector('.dialog-heading').getBoundingClientRect().top-node.getBoundingClientRect().top<=3),
    'The paperwork heading stays flush when staff scroll to an interrupted form.');
  await page.screenshot({path:'output/playwright/carrier-closeout-review.png'});
  await recover.click();await idle();
  const resolved=await reviewStatus();
  ok(resolved.posts===1&&resolved.forms[0].status==='ready'&&await prepare.isEnabled()&&!await a.count(),
    'Recover opens the original response once and releases the next batch without permitting the first package again.');
  await b.check();await confirm.check();await prepare.click();await idle();
  ok(attempts.length===2&&(await reviewStatus()).posts===1&&await b.isChecked()&&!await confirm.isChecked(),
    'An interruption before arrival keeps the same package and requires explicit review before retrying.');
  await confirm.check();await prepare.click();await idle();
  const second=await reviewStatus();
  ok(attempts[1].requestId===attempts[2].requestId&&attempts[0].requestId!==attempts[1].requestId&&
    second.posts===2&&second.forms.length===2&&second.forms[1].jobIds[0]===jobs.b&&second.forms[1].status==='ready'&&
    !await dialog.locator('.cc-pending').count(),
    'A ready saved second form also reconciles a missing browser reply with one provider request per batch.');
  ok(second.pickups===0&&JSON.stringify(second.original)===JSON.stringify(second.preserved),
    'Review and recovery leave paid sales and original shipment records intact and book no pickup.');
  ok(!errors.length&&!blocked.length,'Interrupted paperwork recovery stays local and produces no browser errors.');
 }catch(error){result.failed=1;result.error=error.stack;await page.screenshot({path:'output/playwright/audit270-closeout-download-failure.png'}).catch(()=>{});}return result;
}
