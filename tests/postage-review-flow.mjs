async page => {
  const checks=[], errors=[];
  function check(ok,label) { if(!ok) throw Error(label); checks.push(label); }
  const byId=id=>page.locator('#'+id);
  const field=id=>byId('pb-'+id);
  const dialog=byId('postage-balance-dialog');
  const result=field('result');
  const amount=async()=>await result.locator('.pb-remaining').innerText();
  const waiting=async()=>await result.getAttribute('data-state')==='waiting'&&!await result.locator('.pb-remaining').count();
  const open=async()=>{
    await page.evaluate(()=>document.getElementById('station-utilities').click());
    await page.locator('#cu-dialog[open][aria-busy=false]').waitFor();
    await byId('cu-postage-balance').click();
    await dialog.waitFor();
  };
  const origin=new URL(page.url()).origin;
  await page.context().route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():(errors.push('External request'),r.abort()));
  page.setDefaultTimeout(7500);
  page.on('pageerror',e=>errors.push(e.message));
  try {
    await page.setViewportSize({width:1366,height:940});
    await byId('staff-entry-person').selectOption({label:'Sample Alex'});
    await byId('staff-entry-pin').fill('246810');
    await byId('staff-entry-submit').click();
    await byId('staff-entry-dialog').waitFor({state:'hidden'});
    await open();
    check(await field('required').evaluate(n=>document.activeElement===n),'Start with the retail amount');
    await field('required').fill('3.50');
    await field('value-1').fill('0.45');
    await field('count-1').fill('3');
    check(await waiting()&&(await dialog.locator('.pb-line-total').innerText()).includes('$1.35'),'Can review a line before confirming the retail price');
    await field('confirmed').check();
    check(await amount()==='$2.15','Exact remaining amount');
    await field('required').fill('3.60');
    check(!await field('confirmed').isChecked()&&await waiting(),'A new required amount retires the old check');
    await field('confirmed').check();
    await field('count-1').fill('100000');
    check(await field('count-1').inputValue()==='100000'&&await waiting(),'A six-digit count is rejected intact');
    await field('count-1').fill('3');
    await field('add').click();
    check(await field('kind-2').evaluate(n=>document.activeElement===n),'Focus starts on the type of the new stamp');
    await field('kind-2').selectOption('forever');
    await field('value-2').fill('0.70');
    check(await waiting(),'Unpriced stamps require a current check');
    await field('value-confirm-2').check();
    check(await amount()==='$1.55','Mixed stamp types combine exactly');
    await field('value-2').fill('0.75');
    check(await waiting()&&!await field('value-confirm-2').isChecked(),'Changing a unit value requires a fresh check');
    await field('value-confirm-2').check();
    await field('count-2').fill('3');
    check(await amount()==='$0.00'&&await result.getAttribute('data-state')==='exact','Count-only edits keep the reviewed unit price');
    await field('count-2').fill('4');
    check((await result.innerText()).includes('Extra attached value of $0.75'),'Overage is separate from postage due');
    await field('source').selectOption('postal-clerk');
    check(!await field('value-confirm-2').isChecked()&&!await field('confirmed').isChecked()&&await waiting(),'Shared sources invalidate both confirmations');
    await field('value-source-2').selectOption('dated-official-chart');
    await field('value-confirm-2').check();
    await field('source').selectOption('usps-retail-website');
    check(await field('value-confirm-2').isChecked(),'Independently checked sources stay reviewed');
    await field('confirmed').check();
    await field('value-date-2').fill('2020-02-01');
    check(await waiting()&&!await field('value-confirm-2').isChecked(),'Changed date clears the previous review');
    await field('value-date-2').fill(await field('reviewed-date').inputValue());
    await field('value-confirm-2').check();
    await dialog.getByRole('button',{name:'Remove stamp type 2'}).click();
    check(await field('kind-1').evaluate(n=>document.activeElement===n)&&await amount()==='$2.25','Removing a row updates totals and returns focus to a surviving stamp');
    await dialog.evaluate(d=>d.scrollTop=0);
    await page.screenshot({path:'output/playwright/postage-review.png'});
    await dialog.getByRole('button',{name:'Remove stamp type 1'}).click();
    check(await amount()==='$3.60'&&await field('add').evaluate(n=>document.activeElement===n),'No attached stamps leaves the full retail amount due');
    await field('add').click();
    await field('kind-3').selectOption('nvi');
    await field('value-3').fill('0.25');
    await field('value-confirm-3').check();
    await page.evaluate(()=>{document.documentElement.dataset.counterTheme='dark';document.documentElement.dataset.counterLarge='true';});
    for(const width of [900,620,320]){
      await page.setViewportSize({width,height:800});
      check(await dialog.evaluate(d=>[d,...d.querySelectorAll('#pb-body,.pb-panel,.pb-stamp-row,.pb-result')].every(n=>n.scrollWidth<=n.clientWidth+2)),width+'px dark large text fits');
    }
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    await page.setViewportSize({width:1366,height:940});
    await open();
    check(await waiting()&&!(await field('required').inputValue())&&!await field('confirmed').isChecked(),'Reopening clears the previous piece');
    await field('close').click();
    const sample={
      referenceOnly:true, effectiveDate:'2026-01-01', checkedAt:0, stale:true,
      rows:[{group:'letters', label:'Sample postcard', priceCents:71, storePriceCents:84,
        service:'Letter', notes:'Controlled sample only', kind:'postage'}]
    };
    let reads=0,writes=0;
    await page.route('**/api/postage-prices',r=>{
      reads++;
      if(reads===2) return r.abort('failed');
      return r.fulfill({json:sample});
    });
    await page.route('**/api/postage-prices/refresh',r=>{
      writes++;
      return r.fulfill({json:{...sample,refreshing:writes===1}});
    });
    await page.evaluate(()=>document.getElementById('station-postage-prices').click());
    const update=byId('postage-prices-update'),status=byId('postage-prices-status');
    await page.locator('.pp-content tbody tr').waitFor();
    check((await status.innerText()).includes('Not checked')&&!(await status.innerText()).includes('1970'),'Missing check date never looks like a real check');
    await byId('postage-prices-search').fill('postcard');
    await update.click();
    check(await update.isDisabled(),'Manual refresh stays disabled until the pending check finishes');
    await page.waitForFunction(()=>document.querySelector('#postage-prices-status').textContent.includes('saved prices are still shown'));
    check(reads===2&&writes===1&&await update.isEnabled()&&(await status.innerText()).includes('effective')&&
      (await page.locator('.pp-content tbody tr').innerText()).includes('$0.71'),'One read can finish a pending update and retain dated prices on failed follow-up');
    await update.click();
    await page.waitForFunction(()=>!document.querySelector('#postage-prices-update').disabled);
    check(writes===2&&(await status.innerText()).includes('verify the current USPS price')&&
      !(await status.innerText()).includes('up to date')&&await byId('postage-prices-search').inputValue()==='postcard',
      'An old returned guide cannot appear freshly verified and the search survives');
    await byId('postage-prices-close').click();
    check(!errors.length,'No uncaught errors or outside requests '+errors.join(' '));
    return checks;
  } catch(error) {
    await page.screenshot({path:'output/playwright/postage-review-failure.png'});
    throw error;
  }
}
