async page => {
  const checks = [], errors = [], lookups = [], writes = [];
  const check = (ok, text) => { if (!ok) throw Error(text); checks.push(text); };
  const byId = id => page.locator('#' + id);
  const panel = byId('delivery-address-check');
  const use = byId('use-verified-address'), keep = byId('keep-entered-address');
  const status = panel.locator('p').first();
  const type = () => byId('addressType').inputValue();
  const changeType = value => page.evaluate(value => {
    const field = document.getElementById('addressType');
    field.value = value;
    field.dispatchEvent(new Event('change', {bubbles:true}));
  }, value);
  const fill = async (street, unit = 'Unit 5') => {
    await page.evaluate(({street,unit}) => {
      const fields = {destinationStreet:street, destinationStreet2:unit, destinationCity:'Modesto',
        destinationState:'CA',destination:'95354',country:'US'};
      for (const [id, value] of Object.entries(fields)) document.getElementById(id).value = value;
      const input = document.getElementById('destinationStreet');
      input.dispatchEvent(new Event('input', {bubbles:true}));
      input.dispatchEvent(new Event('blur'));
    }, {street,unit});
  };
  const refresh = () => page.evaluate(async () => (await import('/connected.mjs')).refreshConnectedState({invalidateQuotes:false}));
  const review = () => page.evaluate(async () => (await import('/shipping-assistance-ui.mjs')).deliveryAddressNeedsReview());
  const settings = {providerConnected:true, environment:'production', revision:1,
    verifyDeliveryAddress:true,tracking:false,automaticTracking:false};
  const origin = new URL(page.url()).origin;
  await page.context().route('**/*', r => new URL(r.request().url()).origin === origin ? r.continue() :
    (errors.push('External request'),r.abort()));
  page.setDefaultTimeout(8500);
  page.on('pageerror', e => errors.push(e.message));
  let mode, release, held, failRefresh = false;
  const gate = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { held = resolve; });
  // Only the local memory register is reachable. Stub the optional provider before enabling its UI.
  await page.route(/\/api\/(session|unlock)$/, async r => {
    if (failRefresh) { failRefresh = false; return r.abort('failed'); }
    const response = await r.fetch(), data = await response.json();
    data.shippingAssistance = settings;
    await r.fulfill({response,json:data});
  });
  await page.route('**/api/addresses/verify', async r => {
    const {address} = r.request().postDataJSON();
    lookups.push(address);
    const behavior = mode;
    if (behavior === 'interrupt') return r.abort('failed');
    if (behavior === 'hold') { held(); await gate; }
    const original = {...address};
    if (behavior === 'mismatch') original.street1 = 'Wrong address';
    const suggested = {...address,street1:address.street1.replace('Street','St'),street2:'',residential:true};
    await r.fulfill({json:{status:'verified',original,suggested,changed:true,environment:'production'}});
  });
  await page.route('**/api/shipping-assistance', async r => {
    if (r.request().method() !== 'POST') return r.fulfill({json:settings});
    const {expectedRevision,...values} = r.request().postDataJSON();
    writes.push(expectedRevision);
    Object.assign(settings,values,{revision:expectedRevision + 1});
    if (writes.length === 1) return r.abort('failed');
    failRefresh = true;
    await r.fulfill({json:settings});
  });
  try {
    await page.setViewportSize({width:1366,height:950});
    await byId('staff-entry-person').selectOption({label:'Sample Alex'});
    await byId('staff-entry-pin').fill('246810');
    await byId('staff-entry-submit').click();
    await byId('staff-entry-dialog').waitFor({state:'hidden'});
    await refresh();
    await changeType('commercial');
    mode = 'interrupt';
    await fill('123 Example Street');
    const retry = byId('retry-delivery-check');
    await retry.waitFor();
    check(!await review() && lookups.length === 1 && !await use.count(), 'Interrupted check can be retried without a stale suggestion');
    mode = 'ok';
    await retry.click();
    await use.waitFor();
    check(await review() && lookups.length === 2 && (await panel.innerText()).includes('apartment or suite line blank'),
      'A missing suite gets a specific warning before it can be removed');
    check((await panel.innerText()).includes('Business') && (await panel.innerText()).includes('Residential'),
      'A delivery type change shows both old and new types');
    await panel.evaluate(n => n.scrollIntoView({block:'center'}));
    await page.screenshot({path:'output/playwright/assistance-address-review.png'});
    check(await panel.evaluate(n => {
      const [entered,suggested] = n.querySelectorAll('.address-check-line');
      return entered.getBoundingClientRect().right <= suggested.getBoundingClientRect().left;
    }), 'Desktop shows the entered and suggested addresses side by side');
    await page.setViewportSize({width:375,height:770});
    check(await panel.evaluate(n => n.scrollWidth<=n.clientWidth+1 &&
      n.querySelector('#keep-entered-address').getBoundingClientRect().bottom <=
      n.querySelector('#use-verified-address').getBoundingClientRect().top), 'Narrow layouts stack both full actions without horizontal scrolling');
    await page.setViewportSize({width:1366,height:950});
    await use.evaluate(n => window.__retiredSuggestion = n);
    await changeType('residential');
    check(!(await panel.innerText()).includes('Business') && lookups.length === 2,
      'Changing delivery type recomputes the suggestion without resending the address');
    await keep.click();
    await page.evaluate(() => window.__retiredSuggestion.click());
    check(!await review() && await byId('destinationStreet2').inputValue() === 'Unit 5' &&
      await byId('destinationStreet').inputValue() === '123 Example Street', 'A retired action cannot replace a customer-confirmed address');
    await changeType('poBox');
    await use.waitFor();
    await use.click();
    check(await type() === 'poBox' && await byId('destinationStreet').inputValue() === '123 Example St' && !await review(),
      'Applying a street correction keeps the explicitly chosen PO Box type');
    mode = 'mismatch';
    await fill('456 Example Street');
    await retry.waitFor();
    check(!await use.count() && !await review() && (await status.innerText()).includes('did not match'),
      'A mismatched reply cannot be applied to the current customer');
    mode = 'hold';
    await fill('789 Example Street');
    await started;
    const finished = page.waitForResponse(r => r.url().endsWith('/api/addresses/verify'));
    await page.evaluate(async () => {
      const c = await import('/connected.mjs');
      await c.api('/api/unlock',{pin:'824691'});
      await c.refreshConnectedState({invalidateQuotes:false});
    });
    release();
    await finished;
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    check(await panel.isHidden() && !await review() && !(await panel.textContent()).includes('789 Example'),
      'A late reply cannot resurface private address details after access changes');
    check(lookups.every(a => Object.keys(a).sort().join(',') === 'city,countryCode,postalCode,state,street1,street2'),
      'Provider payloads stay limited to the six address fields');
    await page.evaluate(async () => (await import('/connected.mjs')).openManager());
    await byId('settings-search').fill('Address checks');
    await byId('settings-task-delivery-checks').click();
    const tracking = byId('enable-tracking-check'), auto = byId('enable-automatic-tracking');
    const form = tracking.locator('xpath=ancestor::form');
    const submit = form.getByRole('button',{name:'Save address & tracking options'});
    await tracking.check();
    await auto.check();
    await refresh();
    check(await tracking.isChecked() && await auto.isChecked(), 'Passive session refresh preserves unsaved options');
    await byId('manager-close').click();
    await byId('manager-keep-draft').click();
    check(await auto.isChecked() && await auto.evaluate(n => document.activeElement === n),
      'Closing with an unsaved option returns focus to the last change');
    await submit.click();
    await form.getByText('Confirmed the saved address and tracking options.').waitFor();
    check(writes.length === 1 && writes[0] === 1 && await auto.isChecked(), 'Lost save reply is confirmed by reading with no repeat write');
    await tracking.uncheck();
    check(!await auto.isChecked() && await auto.isDisabled(), 'Turning off staff tracking clears automatic tracking');
    await submit.click();
    const reload = form.getByRole('button',{name:'Refresh saved options'});
    await reload.waitFor();
    check(await submit.isDisabled() && writes[1] === 2, 'Failed refresh after save keeps the new revision out of the submit path');
    await reload.click();
    await form.getByText('Showing the saved options.').waitFor();
    check(writes.length === 2 && await submit.isEnabled() && !await tracking.isChecked(), 'Recovery reads the saved options without another write');
    check(!errors.length, 'No page errors or external requests ' + errors.join(' '));
    return checks;
  } catch (error) {
    release();
    await page.screenshot({path:'output/playwright/assistance-review-failure.png'});
    throw error;
  }
}
