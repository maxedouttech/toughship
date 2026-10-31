async page=>{
 const f=page.context().__audit270CloseoutDownloadFixture,checks=[],errors=[],blocked=[],downloads=[],result={actualFullApp:true,controlledCarrier:true,controlledTransport:true,memoryOnly:true,realStoreTouched:false,passed:0,failed:0,checks,errors,blocked};page.context().__audit270CloseoutDownloadResult=result;const ok=(v,label)=>{if(!v)throw Error(label);checks.push(label);result.passed=checks.length;};page.setDefaultTimeout(12000);
 await page.context().route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===f.origin||u.protocol==='blob:'||u.protocol==='data:')return route.continue();blocked.push(u.origin);return route.abort();});page.on('pageerror',e=>errors.push(e.message));page.on('download',d=>downloads.push(d));
 const fixture=(path,payload)=>page.evaluate(async({path,payload})=>await fetch('/api/audit270-closeout-download/'+path,{method:payload===undefined?'GET':'POST'}).then(r=>r.json()),{path,payload});
 const open=async()=>{if(!await page.locator('#station-history').isVisible())await page.locator('#fast-more-tools>summary').click();await page.locator('#station-history').click();await page.locator('#history-carrier-paperwork').click();await page.getByRole('link',{name:'Download original carrier PDF',exact:true}).waitFor();};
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
 }catch(error){result.failed=1;result.error=error.stack;await page.screenshot({path:'output/playwright/audit270-closeout-download-failure.png'}).catch(()=>{});}return result;
}
