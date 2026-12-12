async page=>{
  const checks=[], errors=[], entries=[], services=[];
  const check=(value,label)=>{if(!value) throw Error(label); checks.push(label);};
  const field=id=>page.locator('#'+id);
  const dialog=field('cu-dialog');
  const idle=()=>page.waitForFunction(()=>document.querySelector('#cu-dialog')?.getAttribute('aria-busy')==='false');
  const open=async()=>{
    await page.evaluate(()=>document.querySelector('#station-utilities').click());
    await dialog.waitFor();
    await idle();
    await field('cu-calc-tab').click();
    await field('cu-notary-acts').waitFor();
  };
  const origin=new URL(page.url()).origin;
  await page.context().route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():(errors.push('External request'),r.abort()));
  page.setDefaultTimeout(6500);
  page.on('pageerror',e=>errors.push(e.message));
  let release,held;
  const gate=new Promise(resolve=>{release=resolve;});
  const started=new Promise(resolve=>{held=resolve;});
  await page.route('**/api/notary-log?*',async r=>{
    const query=new URL(r.request().url()).searchParams.get('query');
    if(query==='Old'){held();await gate;}
    const rows=query?[{entryNumber:1,performedAt:1,signerName:query,documentTitle:'Sample',actType:'jurat',idMethod:'personal_knowledge',feeCents:1200,notaryName:'Sample Alex'}]:[];
    await r.fulfill({json:{entries:rows,summary:{totalEntries:rows.length,totalActs:rows.length,totalFeeCents:0,chainValid:true}}});
  });
  await page.route('**/api/notary-log/entries',r=>{
    entries.push(r.request().postDataJSON());
    if(entries.length===1)return r.abort('failed');
    return r.fulfill({json:{entry:{entryNumber:7,signerName:'Sample Casey'}}});
  });
  await page.route('**/api/register/carts/*/service',async r=>{
    services.push({path:r.request().url(),body:r.request().postDataJSON()});
    const response=await r.fetch();
    if(!response.ok()) return r.fulfill({response});
    if(services.length===1) return r.abort('failed');
    return r.fulfill({response});
  });
  try {
    await page.setViewportSize({width:1366,height:910});
    await field('staff-entry-person').selectOption({label:'Sample Alex'});
    await field('staff-entry-pin').fill('246810');
    await field('staff-entry-submit').click();
    await field('staff-entry-dialog').waitFor({state:'hidden'});
    await page.evaluate(async()=>{
      const c=await import('/connected.mjs');
      await c.api('/api/unlock',{pin:'824691'});
      await c.refreshConnectedState({invalidateQuotes:false});
      document.dispatchEvent(new CustomEvent('shipsimple:open-shredding-scale'));
    });
    const qty=field('ss-svc-qty'), quick=field('ss-add-service-btn');
    for(const value of ['','1.5','501']) {
      await qty.fill(value);
      check(await quick.isDisabled(),'Invalid quantity '+value+' cannot add a default charge');
    }
    await qty.fill('3');
    await field('ss-svc-rate').fill('4.255');
    check(await quick.isDisabled(),'Fractional cents do not round silently');
    await field('ss-svc-rate').fill('4.25');
    check(await quick.isEnabled()&&(await quick.innerText()).includes('12.75'),'Quick services use the entered price');
    await page.keyboard.press('Escape');
    await open();
    const add=dialog.getByRole('button',{name:'Add Notary to Register'});
    const other=dialog.getByRole('button',{name:'Add to Register',exact:true});
    check(await other.count()===2&&await other.first().isDisabled()&&await other.last().isDisabled(),'No sample weight or packing dimensions can be sold');
    await field('cu-shred-lb').fill('7.5');
    check(await other.first().isEnabled(),'Valid shredding weight enables a charge');
    await field('cu-shred-min').fill('oops');
    check(await other.first().isDisabled(),'Invalid minimum is not free');
    for(const value of ['2.5','101','']) {
      await field('cu-notary-acts').fill(value);
      check(await add.isDisabled(),'Invalid journal quantity '+value+' cannot be charged');
    }
    await field('cu-notary-acts').fill('2');
    await field('cu-notary-extra').fill('xyz');
    check(await add.isDisabled(),'Invalid fee is not free');
    await field('cu-notary-extra').fill('0');
    await field('cu-shred-min').fill('5.00');
    await page.screenshot({path:'output/playwright/services-review.png'});
    const search=field('cu-nl-search'), list=field('cu-nl-list');
    await search.fill('Old');
    await Promise.race([started,page.waitForTimeout(4000).then(()=>{throw Error('Old search missing');})]);
    await search.fill('Current');
    await list.getByText('Current').waitFor();
    const completed=page.waitForResponse(r=>r.url().includes('query=Old'));
    release();
    await (await completed).finished();
    check((await list.innerText()).includes('Current')&&!(await list.innerText()).includes('Old'),'Late searches cannot replace the latest signer');
    await field('cu-nl-doc').fill('Sample document');
    await field('cu-nl-signer').fill('Sample Casey');
    await field('cu-nl-id-type').fill('Sample card');
    await field('cu-nl-id-last4').fill('1234');
    await field('cu-nl-id-method').selectOption('personal_knowledge');
    check(await field('cu-nl-id-type').isHidden()&&await field('cu-nl-id-last4').inputValue()==='','Changing ID method clears unrelated details');
    await field('cu-nl-save').click();
    await idle();
    check(await field('cu-error').isVisible()&&await field('cu-nl-signer').inputValue()==='Sample Casey','Lost save reply keeps the form');
    await field('cu-nl-save').click();
    await idle();
    check(entries.length===2&&entries[0].requestId===entries[1].requestId&&entries[1].feeCents===3000&&!entries[1].idType,'Unchanged save retries reuse the exact journal request');
    check(!await field('cu-nl-signer').inputValue()&&await field('cu-nl-id-type').isEnabled(),'Confirmed save resets the signer and ID controls');
    await add.click();
    await idle();
    check(await field('cu-error').isVisible()&&await dialog.isVisible()&&services.length===1,'Register failure is visible and leaves the calculator open');
    await add.click();
    await idle();
    check(services.length===2&&JSON.stringify(services[0])===JSON.stringify(services[1]),'Retry uses one cart, revision and request ID');
    await field('register-dialog').waitFor();
    const saved=await page.evaluate(async path=>{
      const response=await fetch(path.replace(/\/service$/,''));
      return response.json();
    },services[0].path);
    check(saved.lines.length===1&&saved.lines[0].unitPriceCents===3000&&saved.lines[0].quantity===1,'One service charge after the first write succeeds but its reply is lost');
    await page.locator('#register-dialog[open]:not([aria-busy="true"]) .register-item-count').waitFor();
    await page.keyboard.press('Escape');
    await field('register-dialog').waitFor({state:'hidden'});
    await open();
    await field('cu-nl-signer').fill('Private draft');
    await page.evaluate(async()=>{const c=await import('/connected.mjs');await c.api('/api/lock',{});await c.refreshConnectedState({invalidateQuotes:false});});
    await dialog.waitFor({state:'hidden'});
    check(!await field('cu-nl-signer').count()&&!(await dialog.textContent()).includes('Sample Casey'),'Lock clears private data and notices');
    check(!errors.length,'No uncaught errors or outside requests '+errors.join(' '));
    return checks;
  } catch(error) {
    await page.screenshot({path:'output/playwright/services-review-failure.png'});
    throw error;
  } finally {release();}
}
