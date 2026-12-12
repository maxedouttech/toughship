// Run with tests/lazy-workspace-a04-run.mjs --closing on the disposable multi-register fixture.
async page => {
  const fixture = page.context().__lazyA04Fixture;
  const context = await page.context().browser().newContext({viewport: {width: 1366, height: 768}, timezoneId: 'Asia/Tokyo'});
  const tab = await context.newPage();
  const checks = [], blocked = [], errors = [];
  let step = 'Open the register';
  const loc = selector => tab.locator(selector);
  const panel = loc('#closing-checklist-dialog');
  const row = id => panel.locator('[data-step-id="' + id + '"]');
  const box = id => row(id).getByRole('checkbox');
  const shot = name => tab.screenshot({path: 'output/playwright/closing-desk-' + name + '.png', animations:'disabled'});
  function check(condition, message) {
    if (!condition) throw Error(message);
    checks.push(message);
  }
  async function openChecklist() {
    await tab.keyboard.press('Control+k');
    await loc('#cmd-palette-input').fill('Close the Store');
    await loc('#cmd-palette-list [data-cmd-id="closing-checklist"]').click();
    await row('daily_backup').waitFor();
  }
  try {
    tab.setDefaultTimeout(9000);
    tab.on('pageerror', error => errors.push(error.message));
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (fixture.nodes.some(node => node.origin === url.origin) || ['blob:', 'data:'].includes(url.protocol)) return route.continue();
      blocked.push(url.origin);
      return route.abort();
    });
    await tab.goto(fixture.nodes[0].origin + '/');
    await loc('#staff-entry-person').selectOption(fixture.people[0].id);
    await loc('#staff-entry-pin').fill(fixture.people[0].pin);
    await loc('#staff-entry-pin').press('Enter');
    await loc('#staff-entry-dialog').waitFor({state: 'hidden'});
    await tab.evaluate(async pin => {
      const {api, refreshConnectedState} = await import('/connected.mjs');
      await api('/api/unlock', {pin}, 'POST');
      await refreshConnectedState({invalidateQuotes: false});
    }, fixture.ownerPin);
    await openChecklist();
    step = 'Store date and keyboard checks';
    const scope = await tab.evaluate(async () => {
      const state = (await import('/connected.mjs')).getContext().state;
      const station = state.station || state.register.station;
      const day = new Intl.DateTimeFormat('sv-SE',{timeZone: state.settings.origin.timeZone}).format(new Date());
      return {day, name:station.name};
    });
    const subtitle = await panel.locator('.cc-sub').innerText();
    check(subtitle.includes(scope.day) && subtitle.includes(scope.name), 'Store date and register identify the current checklist');
    check((await panel.locator('.cc-print-signoff').textContent()).includes(scope.day), 'The printed sign-off uses the same store date');
    check(await panel.locator('input:checked').count() === 0, 'No manual confirmations are preselected');
    await shot('after');
    await box('z_report').focus();
    await tab.keyboard.press('Space');
    check(await box('z_report').isChecked() && await box('z_report').evaluate(n => document.activeElement === n),
      'Space toggles the report confirmation and retains keyboard focus');
    await box('daily_backup').check();
    check((await row('daily_backup').innerText()).includes('Checked manually') &&
      (await row('daily_backup').innerText()).includes('could not verify'), 'A manual backup check is distinct from a verified backup');
    check((await panel.locator('.cc-progress-card').innerText()).includes('2 confirmed manually'), 'The summary distinguishes manual checks');
    await tab.evaluate(() => {
      window.print = () => {
        window.printedClosingSheet = document.body.classList.contains('ss-printing-closing-sheet') &&
          document.querySelector('.cc-print-signoff').textContent;
      };
    });
    await loc('#cc-print-btn').click();
    check(await tab.evaluate(day => window.printedClosingSheet?.includes(day) &&
      !document.body.classList.contains('ss-printing-closing-sheet'), scope.day), 'The simulated print uses the current sheet and clears print mode');
    await shot('after-done');

    step = 'Persistence, narrow layout and storage errors';
    await tab.keyboard.press('Escape');
    await panel.waitFor({state:'hidden'});
    await openChecklist();
    check(await box('daily_backup').isChecked() && await box('z_report').isChecked(), 'Reopening restores manual checks on this register');
    const other = await context.newPage();
    try {
      await other.goto(fixture.nodes[0].origin + '/customer-display.html');
      await box('daily_backup').focus();
      await other.evaluate(()=>{
        const key = Object.keys(localStorage).find(key=>key.startsWith('shipsimple-closing-checks-v2:'));
        const stored = JSON.parse(localStorage.getItem(key));
        stored.ids = stored.ids.filter(id=>id!=='z_report');
        localStorage.setItem(key, JSON.stringify(stored));
      });
      await row('z_report').locator('input:not(:checked)').waitFor();
      check(await box('daily_backup').evaluate(n=>n === document.activeElement && n.checked), 'Another tab updates the same register without stealing focus');
      await box('z_report').check();
    } finally { await other.close(); }
    await tab.setViewportSize({width:375,height:720});
    await panel.evaluate(n=>n.scrollTop=0);
    await shot('after-small');
    for (const width of [375,320]) {
      await tab.setViewportSize({width,height:720});
      check(await panel.evaluate(n=>n.clientWidth>=n.scrollWidth-1), 'No horizontal overflow at ' + width + ' pixels');
    }
    await tab.setViewportSize({width:1093,height:614});
    await tab.evaluate(()=>{
      document.documentElement.dataset.counterTheme='dark';
      document.documentElement.dataset.counterLarge='true';
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) {
        if (key.startsWith('shipsimple-closing-checks-')) throw new DOMException('Storage unavailable');
        return write.call(this, key, value);
      };
      window.restoreClosingStorage = () => { Storage.prototype.setItem = write; };
    });
    await shot('dark');
    await box('z_report').uncheck();
    const warning = panel.locator('.cc-warning');
    check(await warning.isVisible() && !await box('z_report').isChecked(), 'Storage failure is visible and keeps the current choice in this view');
    await panel.getByRole('button', {name:'Refresh Status'}).click();
    await box('z_report').waitFor();
    check(!await box('z_report').isChecked() && await warning.isVisible(), 'Refresh preserves the unsaved choice');
    await tab.evaluate(()=>window.restoreClosingStorage());
    await box('z_report').check();
    check(!await warning.isVisible(), 'A later successful save restores persistence');

    step = 'Reconcile a drawer check with a newly opened shift';
    async function refreshDrawer(till) {
      await tab.route('**/api/register/state', route => route.fulfill({json:{till}}), {times:1});
      await panel.getByRole('button',{name:'Refresh Status'}).click();
      await row('cash_drawer').waitFor();
    }
    await refreshDrawer(null);
    await box('cash_drawer').check();
    await refreshDrawer({open:true});
    check((await row('cash_drawer').innerText()).includes('Drawer still open'), 'A live open shift overrides a manual drawer check');
    await refreshDrawer(null);
    check(!await box('cash_drawer').isChecked() && await box('z_report').isChecked(), 'A later outage cannot revive a contradicted drawer check');

    step = 'Private details and pending requests';
    await tab.evaluate(async ()=>{
      const state = (await import('/connected.mjs')).getContext().state;
      state.practice = {id:'other-session'};
      document.dispatchEvent(new CustomEvent('shipsimple:state'));
    });
    await panel.waitFor({state:'hidden'});
    check(await panel.locator('.cc-step').count() === 0 && !await panel.locator('.cc-print-signoff').textContent(),
      'Changing the private session removes the previous checklist and print details');
    await openChecklist();
    check(!await box('z_report').isChecked() && !await box('daily_backup').isChecked(), 'A practice session does not inherit store confirmations');
    const start = Promise.withResolvers(), release = Promise.withResolvers();
    await tab.route('**/api/register/carts',async route=>{
      const response = await route.fetch();
      start.resolve();
      await release.promise;
      await route.fulfill({response});
    }, {times:1});
    try {
      await panel.getByRole('button',{name:'Refresh Status'}).click();
      await Promise.race([start.promise,tab.waitForTimeout(5000).then(()=>{throw Error('Register refresh did not start');})]);
      check(await loc('#cc-print-btn').isDisabled(), 'No stale checklist can print during refresh');
      await tab.keyboard.press('Escape');
      await panel.waitFor({state:'hidden'});
      const reply = tab.waitForResponse(res => new URL(res.url()).pathname === '/api/register/carts');
      release.resolve();
      await (await reply).finished();
      await tab.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      check(!await panel.isVisible() && !await panel.locator('.cc-step').count(), 'A late cart response never repopulates a closed checklist');
    } finally { release.resolve(); }
    check(!errors.length && !blocked.length, 'No browser errors or external requests');
    page.context().__lazyA04Result = {checks, passed: checks.length, failed: 0, errors, blocked};
  } catch (error) {
    await shot('error').catch(() => {});
    page.context().__lazyA04Result = {checks, passed: checks.length, failed: 1, errors, blocked, step, error: error.stack};
    throw error;
  } finally {
    await context.close();
  }
}
