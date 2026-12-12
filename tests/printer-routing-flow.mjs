// Pinned QA runner. Every printer call is intercepted before reaching the fixture.
async page => {
  const {origin, person, ownerPin} = page.context().__printerFixture;
  const checks = [], errors = [], blocked = [], writes = [];
  const ok = (condition, label) => {
    if (!condition) throw Error(label);
    checks.push(label);
  };
  const label = 'Zebra ZD421', receipt = 'Epson TM-T88VI', second = 'Star TSP100', letter = 'Office Laser';
  let printers = [label, receipt, second, letter];
  let routing = {receipt80mm: receipt, label4x6: label, cashDrawerPin: 1, autoKickDrawerOnCash: true};
  let held, failLoad = false;
  const hold = () => held = {started: Promise.withResolvers(), release: Promise.withResolvers()};
  const dialog = page.locator('#printer-routing-dialog');
  const status = dialog.locator('.pr-status');
  const button = name => dialog.getByRole('button', {name, exact: true});
  const test = button('Print Test Receipt'), drawer = button('Open Cash Drawer Now');
  const save = button('Save Printer Choices'), refresh = button('Refresh Printer List');
  const queue = page.locator('#pr-slot-80mm'), pin = page.locator('#pr-drawer-pin');
  const auto = page.locator('#pr-auto-kick'), width = page.locator('#pr-receipt-width');
  const idle = () => page.locator('#printer-routing-dialog[aria-busy="false"]').waitFor();
  const open = async () => {
    await page.keyboard.press('Control+k');
    await page.locator('#cmd-palette-input').fill('Printers & Cash Drawer');
    await page.locator('#cmd-palette-list [data-cmd-id="printer-routing"]').click();
    await dialog.waitFor();
  };
  page.setDefaultTimeout(10000);
  page.on('pageerror', error => errors.push(error.message));
  await page.context().route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== origin && !['data:', 'blob:'].includes(url.protocol)) {
      blocked.push(url.origin);
      return route.abort();
    }
    if (!url.pathname.startsWith('/api/printer-routing')) return route.continue();
    const path = url.pathname.slice('/api/printer-routing'.length);
    const get = request.method() === 'GET';
    const body = get ? null : request.postDataJSON();
    if (!get) writes.push({path, body});
    if (held) {
      const gate = held;
      held = null;
      gate.started.resolve();
      await gate.release.promise;
    }
    if (get) {
      if (failLoad) return route.fulfill({status: 503, json: {message: 'Synthetic load failure'}});
      return route.fulfill({json: {routing, printers: printers.map(name => ({name}))}});
    }
    if (!path) {
      routing = body;
      return route.fulfill({json: {routing}});
    }
    return route.fulfill({json: {printerName: body.printerName, windowsJobId: 731, pin: body.cashDrawerPin,
      protocol: 'escpos', paperWidth: '80mm', labelProtocol: 'zpl', dpi: 203}});
  });
  try {
    await page.setViewportSize({width: 1366, height: 768});
    await page.goto(origin + '/');
    await page.locator('#staff-entry-person').selectOption(person.id);
    await page.locator('#staff-entry-pin').fill(person.pin);
    await page.locator('#staff-entry-pin').press('Enter');
    await page.locator('#staff-entry-dialog').waitFor({state: 'hidden'});
    await page.evaluate(async pin => {
      const {api, refreshConnectedState} = await import('/connected.mjs');
      await api('/api/unlock', {pin});
      await refreshConnectedState({invalidateQuotes: false});
    }, ownerPin);

    const loading = hold();
    await open();
    await loading.started.promise;
    ok(await queue.isDisabled() && await test.isDisabled() && await drawer.isDisabled() && await save.isDisabled(),
      'Controls stay unavailable until the first routing read finishes');
    loading.release.resolve();
    await idle();
    ok(await auto.isChecked() && await queue.inputValue() === receipt && await test.isEnabled(), 'Loaded the test receipt queue and cash-sale preference');
    const printing = hold();
    await test.click();
    await printing.started.promise;
    ok(writes.length === 1 && writes[0].path === '/test-receipt' && writes[0].body.kickDrawer === false &&
      writes[0].body.printerName === receipt, 'Test receipt never opens a drawer when automatic cash sale opening is checked');
    ok(await test.isDisabled() && await drawer.isDisabled() && await refresh.isDisabled() &&
      await save.isDisabled() && await queue.isDisabled(), 'An in-flight job cannot be repeated or retargeted');
    await button('Close').click();
    await open();
    ok(await drawer.isDisabled() && await test.isDisabled(), 'Reopening the dialog cannot start a second job');
    printing.release.resolve();
    await idle();
    ok(!(await status.innerText()).includes('731') && writes.length === 1, 'Old success cannot overwrite the reopened dialog');

    await queue.selectOption('');
    ok(await test.isDisabled() && await drawer.isDisabled(), 'Browser fallback cannot dispatch to the old saved printer');
    await queue.selectOption(second);
    await pin.selectOption('0');
    await width.selectOption('58mm');
    await auto.uncheck();
    routing.letterLaser = letter;
    printers = [label, receipt, letter];
    await refresh.click();
    await idle();
    ok(await queue.inputValue() === second && await width.inputValue() === '58mm' &&
      await pin.inputValue() === '0' && !await auto.isChecked() && await dialog.locator('.pr-dirty').isVisible(),
      'Refreshing keeps edited printer, roll, auto-open and drawer choices');
    ok(await page.locator('#pr-slot-letter').inputValue() === letter && await test.isDisabled() && await drawer.isDisabled(),
      'Refresh picks up untouched changes while a missing printer cannot be tested');
    printers.push(second);
    await refresh.click();
    await idle();
    for (const theme of ['light', 'dark']) {
      await page.evaluate(theme => document.documentElement.dataset.counterTheme = theme, theme);
      ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'No horizontal overflow in ' + theme + ' mode');
      await page.screenshot({path: 'output/playwright/printer-routing-' + theme + '.png', animations: 'disabled'});
    }
    await drawer.click();
    await idle();
    ok(writes.length === 2 && writes[1].path === '/kick-drawer' && writes[1].body.printerName === second &&
      writes[1].body.cashDrawerPin === 0 && (await status.innerText()).includes('Pin 2'), 'Explicit drawer action uses the selected printer and standard plug');
    await save.click();
    await idle();
    ok(writes.length === 3 && !writes[2].path && routing.receipt80mm === second && routing.letterLaser === letter &&
      !routing.autoKickDrawerOnCash && await dialog.locator('.pr-dirty').isHidden(), 'Saving writes the merged routing once and clears the edit marker');

    const delayed = hold();
    await page.locator('#pr-test-label').click();
    await delayed.started.promise;
    await page.evaluate(async () => {
      const {api, refreshConnectedState} = await import('/connected.mjs');
      await api('/api/lock', {});
      await refreshConnectedState({invalidateQuotes: false});
    });
    delayed.release.resolve();
    await idle();
    ok(!(await status.innerText()).includes('731') && writes.length === 4, 'A late label reply cannot claim success after owner lock');
    await button('Close').click();
    failLoad = true;
    await open();
    await idle();
    ok(await test.isDisabled() && await drawer.isDisabled() && await save.isDisabled() && await refresh.isEnabled(),
      'A failed initial read leaves only a safe retry and close');
    failLoad = false;
    await refresh.click();
    await idle();
    ok(await queue.inputValue() === second && await drawer.isEnabled(), 'Retry loads the saved queue');
    await test.click();
    await page.locator('#manager-dialog').waitFor();
    ok(writes.length === 4, 'Receipt test requests owner access before dispatch');
    ok(!blocked.length && !errors.length, 'No outside requests or browser errors');
    return {passed: checks.length, checks, errors, blocked};
  } catch (error) {
    await page.screenshot({path: 'output/playwright/printer-routing-failure.png'});
    return {passed: checks.length, checks, errors, blocked, error: error.message};
  }
}
