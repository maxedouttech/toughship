async page=>{
 const context=page.context(),f=context.__carrierBill222Fixture,checks=[],errors=[],blocked=[],ok=(value,label)=>{if(!value)throw Error(label);checks.push(label);};context.__carrierBill222Result={checks,passed:0,errors,blocked};if(!f?.memoryOnly||[4173,4174].includes(f.port))throw Error('Synthetic memory fixture required');page.setDefaultTimeout(8000);page.on('pageerror',error=>errors.push(error.message));await context.route('**/*',route=>new URL(route.request().url()).origin===f.origin?route.continue():(blocked.push(route.request().url()),route.abort()));
 try{
  await page.setViewportSize({width:1366,height:900});await page.locator('#qa-open').click();await page.locator('#carrier-billing-dialog').waitFor();ok((await page.locator('#cb-body').innerText()).includes('Unlock owner tools'),'Carrier invoices stay hidden until employee and owner sign-in');await page.locator('#cb-close').click();await page.locator('#qa-staff-pin').fill(f.staffPin);await page.locator('#qa-sign-in').click();await page.getByText('Employee signed in',{exact:true}).waitFor();await page.locator('#qa-open').click();await page.locator('#cb-owner-pin').waitFor();ok(await page.locator('#cb-owner-unlock').isVisible(),'A signed-in supervisor can unlock carrier bills here without searching Store setup');await page.locator('#cb-owner-pin').fill(f.pin);await page.locator('#cb-owner-unlock').click();await page.getByRole('button',{name:'Add a carrier invoice',exact:true}).waitFor();ok((await page.locator('#cb-body').innerText()).includes('does not pay the carrier'),'The tool states that importing an invoice moves no money');const downloadEvent=page.waitForEvent('download');await page.getByRole('button',{name:'Download blank invoice template',exact:true}).click();const downloaded=await downloadEvent;ok(downloaded.suggestedFilename()==='ShipSimple-carrier-invoice-template.csv','The owner can download a clearly named CSV template');await page.getByRole('button',{name:'Add a carrier invoice',exact:true}).click();await page.locator('#cb-number').fill('SYNTHETIC-UI-001');await page.locator('#cb-date').fill('2099-01-02');const csv='tracking_number,description,charge_type,amount_usd\r\n'+f.tracking[0]+',Box carriage,charge,18.50\r\n'+f.tracking[0]+',Carrier credit,credit,-2.00\r\nNOTFOUND123,Account tax,tax,1.52\r\n';await page.locator('#cb-file').setInputFiles({name:'synthetic-carrier-invoice.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});await page.locator('#cb-review').click();await page.locator('#cb-confirmed').waitFor();ok(await page.locator('#cb-save').isDisabled(),'Saving waits for package choices and explicit invoice review');ok((await page.locator('#cb-body').innerText()).includes('-$2.00'),'Carrier credits use exact negative dollar formatting');ok((await page.locator('#cb-body').innerText()).includes('No matching saved package'),'Unmatched invoice lines have a clear explanation');ok(await page.locator('#cb-match-line-1').isVisible()&&await page.locator('#cb-match-line-2').isVisible(),'Duplicate tracking matches require an explicit package choice');
  const stats=await page.evaluate(()=>fetch('/qa/status').then(r=>r.json()));ok(stats.bills===0&&stats.registerPreserved&&stats.shipmentsPreserved,'Preview changes no invoices, original shipments or unfinished sales');ok(await page.locator('#cb-confirmed').isDisabled(),'Confirming the invoice waits for all ambiguous package choices');
  await page.getByRole('button',{name:'Back to invoice details'}).click();
  await page.locator('#cb-file').setInputFiles({name:'replacement.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});
  await page.getByRole('button',{name:'Remove selected file'}).click();
  ok(await page.locator('#cb-review').isDisabled() && !(await page.locator('#cb-file-name').innerText()).includes('.csv'),
    'Removing a replacement cannot revive the earlier reviewed file');
  await page.locator('#cb-file').setInputFiles({name:'reviewed.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});
  await page.locator('#cb-review').click();
  const packageChoice=async(line,count)=>{
    const selector=page.locator('#cb-match-line-'+line);
    const option=selector.locator('option').filter({hasText:'Box 1 of '+count});
    await selector.selectOption(await option.getAttribute('value'));
  };
  await packageChoice(1,2);
  await packageChoice(2,2);await page.locator('#cb-confirmed').check();ok(await page.locator('#cb-save').isDisabled(),'Unmatched lines need their own review confirmation');await page.locator('#cb-unmatched-reviewed').check();ok(await page.locator('#cb-save').isEnabled(),'Saving becomes available once every required choice is reviewed');await packageChoice(2,1);
  ok(!await page.locator('#cb-confirmed').isChecked()&&await page.locator('#cb-save').isDisabled(),
    'Changing the matched package clears approval before saving');
  await packageChoice(2,2);
  await page.locator('#cb-confirmed').check();
  ok((await page.locator('#cb-review-coverage').innerText()).includes('1 of 2 boxes shown'),'Box coverage immediately follows reviewed package choices before saving');
  for(const width of [1366,620,320])for(const theme of ['light','dark']){await page.setViewportSize({width,height:900});await page.evaluate(theme=>{document.documentElement.dataset.counterTheme=theme;document.documentElement.dataset.counterLarge='true';},theme);ok(await page.locator('#carrier-billing-dialog').evaluate(node=>node.scrollWidth<=node.clientWidth+1),'Invoice review fits '+width+'px '+theme+' large text');ok(await page.locator('#cb-close').evaluate(node=>{const box=node.getBoundingClientRect();return box.top>=0&&box.bottom<=innerHeight;}),'Close stays visible at '+width+'px '+theme);}
  await page.setViewportSize({width:1366,height:900});await page.evaluate(()=>{document.documentElement.dataset.counterTheme='light';document.documentElement.dataset.counterLarge='false';});ok(await page.locator('.cb-review-footer').evaluate(node=>getComputedStyle(node).position==='static'),'Invoice totals never cover the package matching fields');await page.locator('#cb-save').scrollIntoViewIfNeeded();await page.screenshot({path:'output/playwright/carrier-billing222-review-desktop.png'});await page.locator('#cb-save').click();await page.getByText('Carrier invoice saved. Original shipments and receipts were kept.',{exact:true}).waitFor();ok((await page.locator('#cb-body').innerText()).includes('1 of 2 boxes shown'),'Saved detail clearly marks partial multi-box coverage');ok((await page.locator('#cb-body').innerText()).includes('Synthetic invoice clerk'),'The actual signed-in employee is recorded on the saved invoice');let current=await page.evaluate(()=>fetch('/qa/status').then(r=>r.json()));ok(current.bills===1&&current.voids===0&&current.registerPreserved&&current.shipmentsPreserved,'Saving creates one invoice and preserves canonical shipments and the unfinished sale');const exportDownload=page.waitForEvent('download');await page.getByRole('button',{name:'Download invoice spreadsheet',exact:true}).click();ok((await exportDownload).suggestedFilename().startsWith('ShipSimple-carrier-invoice-'),'Saved invoices have a downloadable reviewed spreadsheet');await page.getByText('Entered the wrong invoice? Cancel this local import',{exact:true}).click();await page.locator('#cb-void-reason').fill('SYNTHETIC incorrect invoice was entered');await page.locator('#cb-void-confirmed').check();await page.locator('#cb-void-reason').fill('SYNTHETIC corrected cancellation reason');
  ok(!await page.locator('#cb-void-confirmed').isChecked(),'Changing the cancellation reason requires renewed confirmation');
  await page.locator('#cb-void-confirmed').check();
  await page.locator('#cb-void').click();await page.getByText('Local import cancelled. Its history is kept. No refund was issued.',{exact:true}).waitFor();current=await page.evaluate(()=>fetch('/qa/status').then(r=>r.json()));ok(current.bills===1&&current.voids===1&&current.registerPreserved,'Cancelling an import preserves its original history and issues no sale or refund');await page.getByRole('button',{name:'Back to saved invoices',exact:true}).click();await page.getByRole('button',{name:'Add a carrier invoice',exact:true}).click();await page.locator('#cb-number').fill('SYNTHETIC-UNSAVED');await page.locator('#cb-close').click();ok(await page.locator('#cb-leave').isVisible(),'Leaving an unfinished invoice asks before discarding it');await page.getByRole('button',{name:'Keep reviewing',exact:true}).click();ok(await page.locator('#cb-number').inputValue()==='SYNTHETIC-UNSAVED','Keep reviewing retains entered invoice details');await page.locator('#cb-close').click();await page.getByRole('button',{name:'Leave without saving',exact:true}).click();await page.locator('#carrier-billing-dialog').waitFor({state:'hidden'});ok((await page.evaluate(()=>fetch('/qa/status').then(r=>r.json()))).bills===1,'Discarding an unfinished form creates no extra invoice');await page.locator('#qa-audit').click();
  const audit=page.locator('#carrier-audit-dialog'),rows=audit.locator('textarea');
  const runAudit=audit.getByRole('button',{name:'Run Profit-Leak Audit'});
  const output=audit.getByRole('button',{name:'Export CSV'});
  const printReport=audit.getByRole('button',{name:'Print Audit Report'});
  const sample=audit.getByRole('button',{name:/Load Sample/});
  const report=audit.locator('.caud-sheet');
  await sample.click();
  await runAudit.click();
  await report.locator('table').waitFor();
  ok(await printReport.isEnabled()&&await output.isEnabled(),'Current carrier data enables report actions');
  await rows.fill('invalid invoice');
  ok(await printReport.isDisabled()&&await output.isDisabled()&&!(await report.innerText()),
    'Editing the CSV clears old report content and blocks printing and export');
  await runAudit.click();
  await page.waitForFunction(()=>!document.querySelector('#carrier-audit-dialog .primary-button').disabled);
  ok(await output.isDisabled()&&!(await report.innerText()),'Failed replacement audits cannot show the previous output');

  const release=Promise.withResolvers();
  await page.route('**/api/reports/carrier-audit',async route=>{
    const response=await route.fetch();
    await release.promise;
    await route.fulfill({response});
  },{times:1});
  await sample.click();
  const sent=page.waitForRequest('**/api/reports/carrier-audit');
  const completed=page.waitForEvent('requestfinished',req=>req.url().endsWith('/api/reports/carrier-audit'));
  await runAudit.click();
  await sent;
  await rows.fill('different invoice');
  release.resolve();
  await completed;
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  ok(await output.isDisabled()&&!(await report.innerText())&&await rows.inputValue()==='different invoice',
    'A late successful audit cannot attach to changed invoice rows');

  await page.evaluate(()=>{
    const original=File.prototype.text;
    File.prototype.text=function(){
      File.prototype.text=original;
      return new Promise(resolve=>window.releaseCarrierFile=()=>resolve('stale file contents'));
    };
  });
  await audit.locator('input[type=file]').setInputFiles({name:'slow.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});
  await sample.click();
  await page.evaluate(()=>window.releaseCarrierFile());
  ok((await rows.inputValue()).includes('Tracking Number')&&await runAudit.isEnabled(),
    'A delayed file read cannot replace newer sample rows');
  await runAudit.click();
  await report.locator('table').waitFor();
  await page.screenshot({path:'output/playwright/carrier-audit-review.png'});
  await page.evaluate(()=>document.getElementById('qa-lock').click());
  await page.waitForFunction(()=>document.querySelector('#carrier-audit-dialog textarea').value==='');
  ok(await printReport.isDisabled()&&await output.isDisabled()&&!(await report.innerText()),
    'Locking owner tools removes invoice rows, saved report and output access');
  ok(errors.length===0&&blocked.length===0,'Invoice workflow has no browser errors or requests outside the isolated fixture');context.__carrierBill222Result={passed:checks.length,checks,errors,blocked,failed:0,memoryOnly:true};return context.__carrierBill222Result;
 }catch(error){await page.screenshot({path:'output/playwright/carrier-billing222-failure.png'});context.__carrierBill222Result={passed:checks.length,failed:1,checks,errors,blocked,error:error.stack};throw error;}
}
