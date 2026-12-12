async page => {
  const checks = [], errors = [], requests = [];
  const check = (ok, label) => { if (!ok) throw Error(label); checks.push(label); };
  const byId = id => page.locator('#' + id);
  const dialog = byId('psl-dialog');
  const review = byId('psl-reviewed'), print = byId('psl-print');
  const again = dialog.getByRole('button', {name:'Check saved print result', exact:true});
  const ready = () => page.locator('#psl-dialog[aria-busy=false] #psl-reviewed:enabled').waitFor();
  const count = () => page.evaluate(async () => (await (await fetch('/api/qa-shelf/status')).json()).fakePrints);
  const focused = node => node.evaluate(el => document.activeElement === el);
  const origin = new URL(page.url()).origin;
  await page.context().route('**/*', r => new URL(r.request().url()).origin === origin ? r.continue() :
    (errors.push('External request'), r.abort()));
  page.setDefaultTimeout(9000);
  page.on('pageerror', e => errors.push(e.message));
  let release;
  try {
    await page.setViewportSize({width:1366, height:950});
    await byId('staff-entry-person').selectOption({label:'Sample Alex'});
    await byId('staff-entry-pin').fill('246810');
    await byId('staff-entry-submit').click();
    await byId('staff-entry-dialog').waitFor({state:'hidden'});
    await page.evaluate(() => document.getElementById('station-mail-services').click());
    await byId('ms-dialog').waitFor();
    await page.locator('#ms-content .ms-record').filter({hasText:'SYNTHETIC CUSTOMER'})
      .getByRole('button', {name:'Open package', exact:true}).click();
    await page.route('**/api/package-shelf-labels?*', r => r.abort('failed'), {times:1});
    await page.getByRole('button', {name:'Make shelf label', exact:true}).click();
    const retry = dialog.getByRole('button', {name:'Retry preview'});
    await retry.waitFor();
    check(await focused(retry) && !await print.count() && await count() === 0, 'Failed preview offers a focused, read-only retry');
    await retry.click();
    await ready();
    check(await dialog.locator('img').evaluate(img => img.complete && img.naturalWidth === 812 && img.naturalHeight === 1218),
      'Full 4 by 6 label is loaded before confirmation');
    check((await dialog.innerText()).includes('NOT POSTAGE') && (await dialog.innerText()).includes('Shelf: B2') &&
      await print.isDisabled(), 'Saved location and label purpose are visible before a separate confirmation');
    await page.screenshot({path:'output/playwright/shelf-label-review.png'});
    await page.route('**/api/package-shelf-labels/jobs/*', r => r.abort('failed'), {times:1});
    await page.route('**/api/package-shelf-labels/jobs/*/print', async r => {
      requests.push(r.request().postDataJSON());
      if (requests.length === 2) return r.abort('failed');
      const response = await r.fetch();
      if (requests.length === 1) return r.abort('failed');
      await r.fulfill({response});
    });
    await review.check();
    await print.click();
    await page.locator('#psl-dialog[aria-busy=false] .psl-status[role=alert]').waitFor();
    check(await count() === 1 && requests.length === 1, 'A lost reply and failed read send just one fake job');
    check(!await print.count() && !await review.count() && await focused(again), 'Recovery removes stale controls and focuses the saved result check');
    await page.screenshot({path:'output/playwright/shelf-label-retry.png'});
    await again.click();
    await ready();
    check(await count() === 1 && requests.length === 1 && !await review.isChecked() && await print.isDisabled() &&
      (await print.innerText()).includes('one more copy'), 'Reading a recorded print never resubmits it and requires a new queue check');
    await review.check();
    await print.click();
    await ready();
    check(requests.length === 2 && requests[1].printerChecked && requests[1].requestId !== requests[0].requestId &&
      await count() === 1, 'An intentional extra copy has a fresh ID even if the send never arrives');
    check(await print.isDisabled() && !await review.isChecked() && await dialog.locator('.psl-status[role=alert]').count() === 1,
      'A lost send requires checking the result and confirming again');
    await review.check();
    await print.click();
    await ready();
    check(requests.length === 3 && requests[2].requestId === requests[1].requestId && await count() === 2,
      'Retrying an unrecorded copy keeps its original ID');
    for (const width of [375,320]) {
      await page.setViewportSize({width, height:750});
      if (width === 320) await page.evaluate(() => document.documentElement.dataset.counterTheme = 'dark');
      check(await dialog.evaluate(d => [d,d.querySelector('.psl-body'),d.querySelector('.psl-result')].every(n =>
        n.scrollWidth <= n.clientWidth + 1)), 'No horizontal overflow at ' + width + ' pixels');
    }
    let held;
    const gate = new Promise(resolve => { release = resolve; });
    const responseReady = new Promise(resolve => { held = resolve; });
    await page.route('**/api/package-shelf-labels/jobs/*', async r => {
      const response = await r.fetch();
      held(response.status());
      await gate;
      await r.fulfill({response});
    }, {times:1});
    await again.click();
    check(await responseReady === 200 && await dialog.getAttribute('aria-busy') === 'true' &&
      await print.evaluate(node => !!node.closest('[inert]')) && !await again.count(),
      'A pending status check makes the old actions inert and removes them from keyboard navigation');
    await page.evaluate(async () => {
      const c = await import('/connected.mjs');
      await c.api('/api/unlock', {pin:'824691'});
      await c.refreshConnectedState({invalidateQuotes:false});
    });
    await dialog.waitFor({state:'hidden'});
    const finished = page.waitForResponse(r => r.url().includes('/api/package-shelf-labels/jobs/'));
    release();
    await finished;
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    check(!await dialog.locator('img').count() && !(await dialog.textContent()).includes('SYNTHETIC CUSTOMER'),
      'A late success after an access change cannot restore the private image or package details');
    check(!errors.length, 'No page errors or outside requests ' + errors.join(' '));
    return checks;
  } catch (error) {
    release?.();
    await page.screenshot({path:'output/playwright/shelf-review-failure.png'});
    throw error;
  }
}
