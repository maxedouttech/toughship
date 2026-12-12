async page => {
  const checks = [], errors = [];
  const check = (ok, label) => { if (!ok) throw Error(label); checks.push(label); };
  const byId = id => page.locator('#' + id);
  const dialog = byId('pricing-dialog');
  const button = name => dialog.getByRole('button', {name, exact:true});
  const add = button('Add a carrier price rule'), save = button('Save price rules');
  const rows = dialog.locator('.pricing-rule');
  const row = n => rows.nth(n);
  const field = (n, name) => row(n).getByLabel(name, {exact:true});
  const example = n => row(n).locator('.pricing-example').innerText();
  const focused = node => node.evaluate(el => document.activeElement === el);
  const origin = new URL(page.url()).origin;
  await page.context().route('**/*', r => new URL(r.request().url()).origin === origin ? r.continue() :
    (errors.push('External request'), r.abort()));
  page.setDefaultTimeout(9000);
  page.on('pageerror', e => errors.push(e.message));
  let writes = 0, release;
  try {
    await page.setViewportSize({width:1366,height:960});
    await byId('staff-entry-person').selectOption({label:'Sample Alex'});
    await byId('staff-entry-pin').fill('246810');
    await byId('staff-entry-submit').click();
    await byId('staff-entry-dialog').waitFor({state:'hidden'});
    await page.evaluate(async () => {
      const c = await import('/connected.mjs');
      await c.api('/api/unlock', {pin:'824691'});
      await c.refreshConnectedState({invalidateQuotes:false});
      await c.openManager();
    });
    await page.route('**/api/shipping-pricing', r => r.abort('failed'), {times:1});
    await page.locator('.pricing-shortcut button').evaluate(el => el.click());
    const retry = button('Retry price rules');
    await retry.waitFor();
    check(await focused(retry) && !await rows.count(), 'Failed rule read has a focused retry and no stale form');
    await retry.click();
    await add.click();
    check(await focused(field(0,'Carrier')) && await field(0,'Markup (%)').inputValue() === '0',
      'New rule uses zero markup and focuses the carrier');
    await field(0,'Service').fill('UPS Ground');
    await field(0,'Markup (%)').fill('30');
    await field(0,'Handling fee ($)').fill('2.00');
    check((await example(0)).includes('$15.00'), 'An enabled rule replaces the store fee and markup once');
    await page.screenshot({path:'output/playwright/pricing-review.png'});
    await field(0,'Use this rule').uncheck();
    check((await example(0)).includes('$11.85') && (await example(0)).includes('store prices'),
      'Disabled rule shows the actual saved fallback');
    await add.click();
    await field(1,'Markup (%)').fill('25');
    check((await example(0)).includes('$12.50') && (await example(0)).includes('rule 2'),
      'Disabled service rule reflects a carrier-wide draft');
    await field(0,'Use this rule').check();
    await field(1,'Service').fill('ground');
    await save.click();
    check(await focused(field(1,'Service')) && await field(1,'Service').getAttribute('aria-invalid') === 'true' &&
      !(await example(0)).includes('$15.00'), 'An enabled alias conflict focuses the right row and suppresses misleading prices');
    await field(1,'Service').fill('');
    await field(1,'Minimum shipping price ($)').fill('-2');
    await save.click();
    check(await focused(field(1,'Minimum shipping price ($)')), 'Invalid money focuses the matching input');
    await button('Remove this rule (2)').click();
    check(await rows.count() === 1 && await focused(field(0,'Carrier')), 'Removing a row leaves keyboard focus on its neighbor');
    await field(0,'Service').focus();
    await page.keyboard.press('Escape');
    check(await focused(button('Keep editing')) && !await rows.first().isVisible(), 'Escape protects the draft');
    await button('Keep editing').click();
    check(await focused(field(0,'Service')) && await field(0,'Service').inputValue() === 'UPS Ground',
      'Keep editing restores the last field and draft');
    await dialog.getByRole('button', {name:/^Back to Store Setup/i}).click();
    await button('Keep editing').click();
    check(await focused(field(0,'Service')) && (await example(0)).includes('$15.00'),
      'The shared Back button also asks before leaving a changed rule');
    const gate = new Promise(resolve => { release = resolve; });
    await page.route('**/api/shipping-pricing', async r => {
      if (r.request().method() === 'GET') return r.continue();
      writes++;
      const response = await r.fetch();
      if (!response.ok()) return r.fulfill({response});
      await gate;
      await r.abort('failed');
    });
    await save.click();
    await page.locator('#pricing-dialog[aria-busy=true]').waitFor();
    await page.keyboard.press('Escape');
    check(await dialog.isVisible() && await row(0).evaluate(el => !!el.closest('[inert]')) && await button('Close').isDisabled(),
      'A pending save prevents edits and accidental closure');
    await page.route('**/api/session', r => r.abort('failed'), {times:1});
    release();
    const refresh = button('Refresh saved prices');
    await refresh.waitFor();
    check(writes === 1 && await focused(refresh) && !await save.count(), 'Lost save reply and failed refresh offer a read-only recovery');
    await refresh.click();
    await add.waitFor();
    check(writes === 1 && await rows.count() === 1 && (await example(0)).includes('$15.00') &&
      await page.evaluate(async () => (await import('/connected.mjs')).getContext().state.shippingPricing.revision === 1),
      'Saved price is recovered in the register without a second write');
    await field(0,'Service').fill('Unsaved service');
    for (const width of [375,320]) {
      await page.setViewportSize({width,height:750});
      if (width === 320) await page.evaluate(() => document.documentElement.dataset.counterTheme = 'dark');
      check(await dialog.evaluate(d => [d,d.querySelector('form'),d.querySelector('.pricing-fields')].every(n =>
        n.scrollWidth <= n.clientWidth + 1)), 'No horizontal overflow at ' + width + ' pixels');
    }
    await button('Close').click();
    await button('Discard changes').click();
    await dialog.waitFor({state:'hidden'});
    await page.locator('.pricing-shortcut button').evaluate(el => el.click());
    check(await field(0,'Service').inputValue() === 'UPS Ground' && writes === 1, 'Discard leaves saved values unchanged');
    await field(0,'Service').fill('Private draft');
    await page.evaluate(async () => {
      const c = await import('/connected.mjs');
      await c.api('/api/lock', {});
      await c.refreshConnectedState({invalidateQuotes:false});
    });
    await dialog.waitFor({state:'hidden'});
    check(!await dialog.locator('form').count() && writes === 1, 'Owner lock removes the current form and unsaved draft');
    check(!errors.length, 'No page errors or outside requests ' + errors.join(' '));
    return checks;
  } catch (error) {
    release?.();
    await page.screenshot({path:'output/playwright/pricing-review-failure.png'});
    throw error;
  }
}
