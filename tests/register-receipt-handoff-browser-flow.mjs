async page => {
  const fixture = page.context().__register217Fixture;
  if (!fixture?.memoryOnly) throw Error('A disposable store is required.');
  const [front, packing] = fixture.nodes;
  const allowed = new Set([front.origin, packing.origin]);
  const failures = [];
  const checks = [];
  const check = (passed, message) => {
    if (!passed) throw Error(message);
    checks.push(message);
  };
  const browser = page.context().browser();
  const secondContext = await browser.newContext();
  const packingPage = await secondContext.newPage();
  const read = (tab, path) => tab.evaluate(async path => {
    const response = await fetch(path);
    if (!response.ok) throw Error(path + ' returned ' + response.status);
    return response.json();
  }, path);
  const status = () => read(page, '/api/qa-register217/status');
  const register = (tab, options) => tab.evaluate(async options => {
    await (await import('/register-ui.mjs')).openRegister(options);
  }, options);
  const signIn = async (tab, name, pin) => {
    await tab.locator('#staff-entry-person').selectOption({label: name});
    await tab.locator('#staff-entry-pin').fill(pin);
    await tab.locator('#staff-entry-submit').click();
    await tab.locator('#staff-entry-dialog').waitFor({state: 'hidden'});
  };
  const startTill = async (tab, amount) => {
    await register(tab, {till: true});
    await tab.locator('#register-till-opening').fill(amount);
    await tab.locator('.register-till-form').getByRole('button', {name: 'Start cash drawer shift', exact: true}).click();
    await tab.getByText('Cash drawer shift open', {exact: true}).waitFor();
  };
  const copies = tab => tab.evaluate(() => window.testCopies);
  const printReceipt = async (tab, sale, paper) => {
    const before = (await copies(tab)).length;
    await tab.locator('#register-receipt-paper').selectOption(paper);
    await tab.locator('#register-print-receipt').click();
    const prints = await copies(tab);
    const last = prints.at(-1);
    check(prints.length === before + 1 && last.paper === paper &&
      last.text.includes(sale.receiptNumber) && last.text.includes('Sample Casey') &&
      last.text.includes('SYNTHETIC tracked tape') && last.text.includes('$10.00'),
      'Copy ' + prints.length + ' at ' + new URL(tab.url()).port + ' has the saved receipt, item, cashier, total and selected paper.');
  };
  const snapshot = async () => {
    const {register, mutations} = await status();
    const tills = await Promise.all([page, packingPage].map(tab => read(tab, '/api/register/till')));
    return {register, mutations, tillBalances: tills.map(till => till.current.expectedCashCents)};
  };
  try {
    for (const [tab, station] of [[page, front], [packingPage, packing]]) {
      const context = tab.context();
      await context.route('**/*', route => {
        if (allowed.has(new URL(route.request().url()).origin)) return route.continue();
        failures.push('Unexpected request ' + route.request().url());
        return route.abort();
      });
      await context.addInitScript(() => {
        window.testCopies = [];
        window.print = () => {
          window.testCopies.push({
            paper: document.documentElement.dataset.receiptFormat,
            text: document.getElementById('register-content').innerText
          });
          window.dispatchEvent(new Event('afterprint'));
        };
      });
      tab.on('pageerror', error => failures.push(error.message));
      tab.setDefaultTimeout(10000);
      await tab.setViewportSize({width: 1440, height: 960});
      await tab.goto(station.origin);
    }
    await signIn(page, 'Sample Alex', '246810');
    await signIn(packingPage, 'Sample Blair', '135790');
    await startTill(page, '50.00');
    await startTill(packingPage, '20.00');
    await register(page, {newSale: true});
    const search = page.locator('#register-search');
    await search.fill('QA217-TAPE');
    await search.press('Enter');
    await page.locator('.register-grand dd').getByText('$10.00', {exact: true}).waitFor();
    const state = await status();
    const original = Object.values(state.register.carts).find(cart => cart.stationId === front.id &&
      cart.lines.some(line => line.name === 'SYNTHETIC tracked tape'));
    check(!!original, 'Front counter saved the scanned item.');
    await register(packingPage, {drafts: true});
    await packingPage.locator('[data-cart-id="' + original.id + '"]').getByRole('button', {name: 'Move here'}).click();
    await packingPage.locator('.register-grand dd').getByText('$10.00', {exact: true}).waitFor();
    await packingPage.locator('#register-switch-employee').click();
    await signIn(packingPage, 'Sample Casey', '369852');
    if (!await packingPage.locator('#register-dialog').isVisible()) await packingPage.locator('#station-register').click();
    await packingPage.locator('.register-grand dd').getByText('$10.00', {exact: true}).waitFor();
    const switched = await read(packingPage, '/api/register/carts/' + original.id);
    check(switched.stationId === packing.id && switched.transfers.length === 1 &&
      switched.totalCents === 1000 && switched.lines.length === 1,
      'A register move and employee switch preserved the same unpaid cart and item.');
    await packingPage.locator('#register-cash-received').fill('12.00');
    await packingPage.locator('#register-pay-cash').click();
    await packingPage.locator('.register-receipt-header .register-status-pill').getByText('PAID', {exact: true}).waitFor();
    // Reopen an existing, different cart on the first register before checking saved sales.
    await register(page, {cartId: fixture.faultCart.id});
    const before = await snapshot();
    const sales = Object.values(before.register.sales);
    const sale = sales[0];
    const employee = state.staff.find(person => person.name === 'Sample Casey');
    check(sales.length === 1 && sale.cartId === original.id && sale.actor.staffId === employee.id &&
      sale.stationId === packing.id && sale.totalCents === 1000 && sale.changeCents === 200,
      'Exactly one sale records the finishing employee, receiving station, total and change.');
    check(before.register.catalog.items.find(row => row.id === fixture.itemId).stockQuantity === 1 &&
      before.tillBalances.join(',') === '5000,3000', 'Stock fell once and cash went only into the packing drawer.');
    check(before.mutations.filter(row => row.path.endsWith('/pay')).length === 1, 'Exactly one payment request was issued.');
    await printReceipt(packingPage, sale, '80mm');
    check(!await packingPage.locator('#register-print-80mm').isVisible(), 'The paired register offers its local print dialog without a shortcut to the hub printer.');
    await page.locator('#register-dialog').getByRole('button', {name: 'Saved sales', exact: true}).click();
    await page.locator('#register-sale-search').fill(sale.receiptNumber);
    await page.locator('#register-sale-search').press('Enter');
    await page.locator('.register-sale-row').filter({hasText: sale.receiptNumber}).getByRole('button', {name: 'Open receipt'}).click();
    await printReceipt(page, sale, '58mm');
    await printReceipt(packingPage, sale, '80mm');
    await printReceipt(page, sale, '58mm');
    const stalePrint = await page.locator('#register-print-receipt').elementHandle();
    await page.locator('#register-back-to-sale').click();
    await page.locator('.register-grand dd').getByText('$4.00', {exact: true}).waitFor();
    const after = await snapshot();
    check(JSON.stringify(before.register) === JSON.stringify(after.register), 'Repeated copies changed no saved sale, payment, refund, stock, till or draft.');
    check(JSON.stringify(before.mutations) === JSON.stringify(after.mutations), 'Opening, reprinting and returning generated zero write requests.');
    check(after.tillBalances.join(',') === '5000,3000', 'Both independent drawer balances remained exact.');
    // Hold the old session's saved-receipt response while the same PC changes employees in another tab.
    const receiptPath = '**/api/register/sales/' + sale.id + '/receipt';
    let respond;
    const pending = new Promise(resolve => { respond = resolve; });
    await page.route(receiptPath, async route => {
      const response = await route.fetch();
      respond(() => route.fulfill({response}));
    });
    const opening = register(page, {saleId: sale.id});
    const deliver = await Promise.race([
      pending,
      page.waitForTimeout(10000).then(() => { throw Error('Did not receive the historical receipt read.'); })
    ]);
    check(!await page.locator('#register-print-receipt').isVisible(), 'Receipt actions wait for the saved sale.');
    const employeeTab = await page.context().newPage();
    await employeeTab.goto(front.origin);
    await register(employeeTab, {cartId: fixture.faultCart.id});
    await employeeTab.locator('#register-switch-employee').click();
    await signIn(employeeTab, 'Sample Blair', '135790');
    const activeName = await page.evaluate(async () => {
      const state = await (await import('/connected.mjs')).refreshConnectedState({invalidateQuotes: false});
      return state.staff?.current?.name;
    });
    check(activeName === 'Sample Blair', 'The original tab observes the new employee before the delayed response arrives.');
    await deliver();
    await opening;
    await page.unroute(receiptPath);
    // Simulate a queued event invoking the previous view's listener.
    await stalePrint.evaluate(button => button.dispatchEvent(new Event('click')));
    check((await copies(page)).length === 2 && !await page.locator('#register-print-receipt').isVisible(),
      'A late response and a queued click from the previous employee could neither show nor print the prior view.');
    await employeeTab.close();
    await register(page, {saleId: sale.id});
    await printReceipt(page, sale, '58mm');
    check(JSON.stringify(after.register) === JSON.stringify((await snapshot()).register),
      'The next employee can print the same receipt while preserving the original cashier and every ledger entry.');
    check(!failures.length, 'No browser errors or requests outside the local store. ' + failures.join('; '));
    return {passed: checks.length, failed: 0, checks};
  } catch (error) {
    throw Error('After ' + checks.length + ' checks: ' + error.message + '; open dialogs: ' +
      (await page.locator('dialog[open]').allTextContents()).join(' ').slice(0, 320) + ' / ' +
      (await packingPage.locator('dialog[open]').allTextContents()).join(' ').slice(0, 320));
  } finally {
    await secondContext.close();
  }
}
