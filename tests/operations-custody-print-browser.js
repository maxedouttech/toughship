// PDF rendering only. Browser print is intercepted; no device or carrier is contacted.
async page=>{
  const checks=[],assert=(ok,label)=>{if(!ok)throw Error(label);checks.push(label);};
  await page.goto('http://127.0.0.1:4195');await page.setViewportSize({width:1440,height:1080});
  await page.getByRole('button',{name:'Find shipment',exact:true}).click();await page.locator('#ops-query').fill('OPS-SCAN-TWO');await page.getByRole('button',{name:'Find records',exact:true}).click();await page.locator('#operations-dialog .ops-record').getByRole('button',{name:'Open →',exact:true}).click();await page.getByRole('button',{name:'Print store custody receipt',exact:true}).waitFor();
  await page.evaluate(()=>{window.print=()=>{};});await page.locator('#ops-custodyPaper').selectOption('letter');await page.getByRole('button',{name:'Print store custody receipt',exact:true}).click();
  assert(await page.locator('#operations-dialog').evaluate(el=>el.open),'Custody receipt is rendered while the modal remains open');assert((await page.locator('#ops-custody-receipt').textContent()).includes('OPS-SCAN-TWO'),'Custody receipt print source contains every known tracking number');
  await page.pdf({path:'output/playwright/operations-custody-letter.pdf',printBackground:true,preferCSSPageSize:true});await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
  assert(await page.locator('#ops-custody-receipt').count()===0,'Print cleanup removes the custody receipt document after printing');
  await page.locator('#ops-custodyPaper').selectOption('4x6');await page.getByRole('button',{name:'Print store custody receipt',exact:true}).click();await page.pdf({path:'output/playwright/operations-custody-4x6.pdf',printBackground:true,preferCSSPageSize:true});await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
  assert(await page.evaluate(()=>!document.documentElement.dataset.opsCustodyPaper&&!document.body.classList.contains('ops-print-custody')),'Receipt paper and print CSS state are cleared after both paper sizes');
  await page.getByRole('button',{name:'Close counter work',exact:true}).click();return {passed:checks.length,checks};
}
