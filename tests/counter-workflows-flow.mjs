// Run through lazy-workspace-a04-run.mjs --counter-workflows on the disposable multi-register fixture.
async page => {
  const fixture = page.context().__lazyA04Fixture;
  const context = await page.context().browser().newContext({viewport: {width: 1366, height: 768}});
  const tab = await context.newPage();
  const checks = [], blocked = [], errors = [];
  const saveGate = Promise.withResolvers();
  let step = 'Sign in';
  function check(ok, message) {
    if (!ok) throw Error(message);
    checks.push(message);
  }
  const element = selector => tab.locator(selector);
  const focus = () => tab.evaluate(() => document.activeElement.id);
  const palette = element('#cmd-palette-input');
  const sender = element('#counter-sender-name');
  const coach = element('#ss3-next-step-bar');
  const ship = element('#ss3-workspace-dock [data-ss3-workspace="ship"]');
  const register = element('#register-dialog');
  const openCarts = element('#kpi-open-carts .shift-kpi-value');
  const waitCount = value => openCarts.filter({hasText: new RegExp('^' + value + '$')}).waitFor();
  async function jump(query, command) {
    await tab.keyboard.press('Control+k');
    await palette.fill(query);
    await element('#cmd-palette-list [data-cmd-id="' + command + '"]').click();
  }
  async function assertSenderVisible() {
    await tab.waitForFunction(() => {
      const node = document.querySelector('#counter-sender-name'), rect = node.getBoundingClientRect();
      return document.activeElement === node && rect.top > 0 && rect.bottom < innerHeight &&
        document.elementFromPoint(rect.x + 10, rect.y + 10) === node;
    });
    check(await element('.qs3-grid').isHidden() && await coach.isVisible() && await coach.evaluate(node =>
      node.getBoundingClientRect().top >= document.querySelector('#ss3-workspace-dock').getBoundingClientRect().bottom),
      'Ship reveals the guide below the dock and focuses the address');
  }
  async function checkCashLabels(label) {
    await element('.register-quick-bill').first().waitFor();
    await element('#register-drawer-status button').first().waitFor();
    const metrics = await element('#register-drawer-status button, .register-quick-bill').evaluateAll(nodes => nodes.map(node => {
      const range = document.createRange();
      range.selectNodeContents(node);
      const lines = new Set([...range.getClientRects()].filter(rect => rect.width > 0).map(rect => rect.top));
      const box = node.getBoundingClientRect();
      return {text: node.textContent, fits: node.scrollWidth <= node.clientWidth + 1 && box.right <= innerWidth &&
        (!node.dataset.cashBill || lines.size === 1)};
    }));
    check(metrics.length >= 6 && metrics.every(row => row.fits), label + ' shows every amount and drawer action ' + JSON.stringify(metrics));
  }
  try {
    tab.setDefaultTimeout(10000);
    tab.on('pageerror', error => errors.push(error.message));
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (fixture.nodes.some(node => node.origin === url.origin) || ['blob:', 'data:'].includes(url.protocol)) return route.continue();
      blocked.push(url.origin);
      return route.abort();
    });
    await tab.goto(fixture.nodes[0].origin + '/');
    await element('#staff-entry-person').selectOption(fixture.people[0].id);
    await element('#staff-entry-pin').fill(fixture.people[0].pin);
    await element('#staff-entry-pin').press('Enter');
    await element('#staff-entry-dialog').waitFor({state: 'hidden'});
    await tab.evaluate(async pin => {
      const {api, refreshConnectedState} = await import('/connected.mjs');
      await api('/api/unlock', {pin}, 'POST');
      await refreshConnectedState({invalidateQuotes: false});
    }, fixture.ownerPin);

    step = 'Easy Mode at normal and large sizes';
    await element('[data-qs-action="ship"]').click();
    await assertSenderVisible();
    await element('[aria-controls="qs3-jobs"]').click();
    check(await element('.qs3-card:visible').count() === 4, 'All four job choices can be restored');
    await jump('large text', 'large-text-switch');
    await tab.locator('html[data-counter-large=true]').waitFor();
    await ship.click();
    await assertSenderVisible();
    await tab.screenshot({path: 'output/playwright/counter-workflows-address.png'});

    step = 'Quick Jump keyboard and pointer';
    await tab.keyboard.press('Control+k');
    await palette.press('ArrowDown');
    const selected = element('#cmd-palette-list [aria-selected=true]');
    const selectedId = await selected.getAttribute('id');
    check(await palette.getAttribute('aria-activedescendant') === selectedId &&
      await focus() === 'cmd-palette-input', 'Arrow keys update the active option and leave focus in search');
    await palette.press('Tab');
    check(await element('.cmd-esc').evaluate(node => document.activeElement === node) &&
      await selected.getAttribute('id') === selectedId, 'Tab goes to Close without putting focus on a different result');
    await tab.keyboard.press('Shift+Tab');
    await element('.cmd-item').first().hover();
    check(await palette.getAttribute('aria-activedescendant') === await selected.getAttribute('id') &&
      await selected.getAttribute('id') !== selectedId, 'Pointer and keyboard selection agree');
    await palette.fill('zzzzzzzzzz');
    check(!await palette.getAttribute('aria-activedescendant'), 'Empty search has no stale selection');
    await palette.fill('!!!');
    await palette.press('Enter');
    check(await palette.isVisible() && !await selected.count(), 'Punctuation cannot run New shipment');
    await palette.fill('Alt+3');
    check(await selected.getAttribute('data-cmd-id') === 'register', 'The displayed shortcut finds its own action');
    await palette.evaluate(n=>n.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,isComposing:true})));
    check(await palette.isVisible(), 'Confirming text composition leaves Quick Jump open');
    await palette.fill('printers');
    await tab.setViewportSize({width:320,height:560});
    await tab.mouse.move(2, 2);
    const popup = element('#command-palette-dialog');
    check(await popup.evaluate(n=>{
      const rect=n.getBoundingClientRect(), list=n.querySelector('.cmd-list');
      return rect.bottom<=innerHeight && rect.left>=0 && list.scrollWidth<=list.clientWidth+1;
    }), 'Quick Jump results fit a narrow display');
    await tab.screenshot({path:'output/playwright/lookup-shortcuts-small.png',animations:'disabled'});
    await tab.setViewportSize({width:1366,height:768});
    await tab.screenshot({path:'output/playwright/lookup-shortcuts.png',animations:'disabled'});
    await tab.evaluate(()=>{
      window.equipmentFallbacks=0;
      document.getElementById('station-devices').addEventListener('click',()=>window.equipmentFallbacks++);
    });
    await element('[data-cmd-id="devices"]').click();
    await element('#device-check-dialog').waitFor();
    check(await tab.evaluate(()=>window.equipmentFallbacks===0), 'Opening the equipment screen does not also click the fallback launcher');
    await tab.keyboard.press('Escape');
    await element('#device-check-dialog').waitFor({state:'hidden'});
    await sender.focus();
    await tab.keyboard.press('Control+k');
    await palette.fill('hold current customer');
    check(await selected.getAttribute('aria-disabled') === 'true', 'An empty shipment cannot be held');
    await palette.press('Escape');
    check(await focus() === 'counter-sender-name', 'Escape returns to the invoking field');

    step = 'Address, boxes and visible price actions';
    await element('#destination').fill('95354');
    await coach.locator('button').click();
    check((await coach.innerText()).includes('Step 1 of 3') && await focus() === 'counter-sender-name',
      'A postal code alone keeps the guide on Addresses');
    await element('#station-step-2').click();
    await coach.locator('button').click();
    check(await focus() === 'weightLb', 'Boxes targets the visible weight field');
    for (const field of ['weightLb', 'length', 'width', 'height']) await element('#' + field).fill('4');
    await element('#add-package-box').click();
    await coach.locator('button').click();
    check(await tab.evaluate(() => document.activeElement.dataset.boxField === 'weightLb'), 'The second box has its own weight prompt');
    await element('#station-step-3').click();
    await coach.locator('button').click();
    check((await coach.innerText()).includes('Step 3 of 3') && await tab.evaluate(() =>
      !!document.activeElement.closest('#station-prices') && document.activeElement.getClientRects().length > 0),
      'Prices points to a visible station control');
    await element('#station-step-1').click();

    step = 'Hold and resume the same shipment';
    const savePath = url => url.pathname === '/api/work-drafts/save';
    await tab.route(savePath, async route => {
      await saveGate.promise;
      await route.continue();
    }, {times: 1});
    const saving = tab.waitForRequest(request => savePath(new URL(request.url())));
    await sender.fill('Synthetic Customer');
    await saving;
    await jump('hold current customer', 'hold-customer');
    check(await sender.inputValue() === 'Synthetic Customer', 'Hold waits for the in-flight save before clearing anything');
    saveGate.resolve();
    const resume = element('.shipment-draft-row button').first();
    await resume.waitFor();
    check(await sender.inputValue() === '', 'Quick Jump holds the real customer before clearing the form');
    await resume.click();
    await tab.waitForFunction(() => document.querySelector('#counter-sender-name').value === 'Synthetic Customer');
    check(await element('#destination').inputValue() === '95354', 'Resume restores this customer’s address');
    await element('#shipment-draft-hold-next:enabled').click();
    await resume.waitFor();
    check(await sender.inputValue() === '', 'The on-screen Hold action still works');

    step = 'Open carts and paid sales destinations';
    await waitCount('0');
    await tab.keyboard.press('Alt+3');
    const search = element('#register-search');
    await search.waitFor();
    await search.fill('940400000500');
    await search.press('Enter');
    await checkCashLabels('Large Text');
    await element('[data-cash-bill="100"]').scrollIntoViewIfNeeded();
    await tab.screenshot({path: 'output/playwright/counter-workflows-cash.png'});
    await tab.keyboard.press('Escape');
    await register.waitFor({state: 'hidden'});
    await waitCount('1');
    await element('#kpi-open-carts').click();
    await element('.register-draft-row').first().waitFor();
    check(await element('.register-draft-row').count() === 1, 'The open cart count matches the nonempty sale list');
    await tab.keyboard.press('Escape');
    await register.waitFor({state: 'hidden'});
    await element('#kpi-paid-sales').click();
    await element('#register-sale-search').waitFor();
    check(await register.getAttribute('data-register-view') === 'history', 'Paid sales opens Saved sales');
    await tab.keyboard.press('Escape');
    await register.waitFor({state: 'hidden'});
    await jump('dark mode', 'theme-switch');
    await element('html[data-counter-theme=dark]').waitFor();
    await tab.keyboard.press('Alt+3');
    await search.waitFor();
    await checkCashLabels('Dark Large Text');
    await element('[data-cash-bill="100"]').scrollIntoViewIfNeeded();
    await tab.screenshot({path: 'output/playwright/counter-workflows-dark.png'});
    await tab.setViewportSize({width: 960, height: 720});
    await checkCashLabels('Narrow counter');
    check(!errors.length && !blocked.length, 'No browser errors or external requests');
    page.context().__lazyA04Result = {checks, passed: checks.length, failed: 0, errors, blocked};
  } catch (error) {
    await tab.screenshot({path: 'output/playwright/counter-workflows-error.png'}).catch(() => {});
    page.context().__lazyA04Result = {checks, passed: checks.length, failed: 1, errors, blocked, step, error: error.stack};
    throw error;
  } finally {
    saveGate.resolve();
    await context.close();
  }
}
