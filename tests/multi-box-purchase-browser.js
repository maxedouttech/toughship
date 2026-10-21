// Isolated local API fixture on 4189; carrier network and Windows printing are disabled.
async page=>{
  const checks=[],assert=(ok,message)=>{if(!ok)throw Error(message);checks.push(message);},errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:4189');await page.setViewportSize({width:1440,height:1080});
  const fill=(id,value)=>page.locator('#'+id).fill(value);
  for(const [id,value] of Object.entries({destination:'10001',destinationCity:'New York',destinationState:'NY',destinationStreet:'20 Example Street',weightLb:'2',length:'12',width:'9',height:'6'}))await fill(id,value);
  await page.locator('#add-package-box').click();
  for(const [id,value] of Object.entries({weightLb:'7',weightOz:'8',length:'20',width:'13',height:'11'}))await fill('box-2-'+id,value);
  await fill('silver-ticket','MULTI-REAL-API-001');
  await page.getByRole('button',{name:'Find shipping prices →',exact:true}).click();await page.locator('#rate-options article').first().waitFor();
  await page.locator('#rate-options article').filter({hasText:'ISOLATEDQA UPS Ground'}).getByRole('button').click();
  assert(await page.locator('#auto-total').innerText()==='$21.32','Real local API prices two unequal boxes and marks up the combined 1777 cents once');
  await page.locator('#review-label').click();const review=await page.locator('#checkout-summary').innerText();
  assert(review.includes('20 × 13 × 11')&&review.includes('12 × 9 × 6'),'Both different box sizes reach the actual preparation review');
  await fill('recipient-name','Isolated Multi Recipient');await fill('recipient-phone','+12125550100');await page.locator('#ordinary-parcel').check();await page.locator('#prepare-shipment').click();await page.locator('#checkout-payment').waitFor({state:'visible'});
  assert((await page.locator('#paid-label').innerText()).includes('all 2 boxes'),'One payment attestation explicitly covers both boxes');
  assert(await page.locator('#buy-label').isDisabled(),'Group purchase waits for payment confirmation');
  await page.locator('#paid-in-silver').check();await page.locator('#buy-label').click();await page.locator('#shipment-result h3').filter({hasText:'Check all 2 physical labels'}).waitFor();
  const result=await page.locator('#shipment-result').innerText(),summary=await page.locator('#checkout-summary').innerText();
  assert(result.includes('Box 1: queued')&&result.includes('Box 2: queued'),'The engine saves queue acceptance for both original labels');
  assert(summary.includes('ISOLATEDQA-UPS')&&summary.includes('-BOX2'),'Each box retains its own returned tracking number');
  assert(summary.includes('$21.32')&&summary.includes('all 2 boxes'),'Saved result retains one combined customer charge');
  await page.locator('#checkout-close').click();await page.locator('#shipment-history').click();await page.locator('.history-job').waitFor();assert(await page.locator('.history-job').count()===1,'A two-label purchase creates exactly one shipment history record');
  assert((await page.locator('#shipment-history-list').innerText()).includes('MULTI-REAL-API-001'),'One Silver ticket reaches the persisted shipment');
  await page.locator('#history-close').click();await page.reload();await page.locator('#shipment-history').click();await page.locator('.history-job button').click();await page.locator('#checkout-dialog').waitFor({state:'visible'});
  assert((await page.locator('#checkout-summary').innerText()).includes('-BOX2'),'Both saved boxes reopen after a browser reload');await page.locator('#checkout-close').click();
  await page.locator('#local-reports-button').click();await page.locator('#reports-pin').fill('824691');await page.locator('#reports-unlock button').click();await page.locator('.report-table tbody tr').waitFor();
  assert(await page.locator('.report-table tbody tr').count()===1,'Real API report records the group as one financial row');
  const report=await page.locator('#report-results').innerText();assert(report.includes('2 boxes')&&report.includes('-BOX2'),'Real API report retains the box count and second tracking number');
  const totals=await page.locator('#report-summary').innerText();assert(totals.includes('$21.32')&&totals.includes('$17.77')&&totals.includes('$3.55'),'Report totals count the customer charge and carrier charge once');
  await page.screenshot({path:'output/playwright/multi-box-api-report.png',fullPage:true});await page.locator('#reports-close').click();assert(errors.length===0,'No JavaScript errors in full browser to local API group flow');
  return {passed:checks.length,checks};
}
