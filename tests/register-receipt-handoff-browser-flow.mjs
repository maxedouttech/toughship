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
    await tab.locator('.register-till-form [data-deliberate-action]').click();
    await tab.locator('#register-till-opening').waitFor({state:'hidden'});
    const till = await read(tab, '/api/register/till');
    check(till.current.status === 'open' && till.current.expectedCashCents === Math.round(Number(amount) * 100),
      'The cash drawer opened with the amount entered on this register.');
  };
  const copies = tab => tab.evaluate(() => window.testCopies);
  const printReceipt = async (tab, sale, paper) => {
    const before = (await copies(tab)).length;
    await tab.locator('#register-receipt-paper').selectOption(paper);
    await tab.locator('#register-print-receipt').click();
    const prints = await copies(tab);
    const last = prints.at(-1);
    const money = cents => new Intl.NumberFormat('en-US', {style:'currency', currency:'USD'}).format(cents / 100);
    const rows = sale.lines.map(line => [line.name, String(line.quantity), money(line.subtotalCents)]);
    check(prints.length === before + 1 && last.paper === paper &&
      last.heading.includes(sale.receiptNumber) && last.heading.includes(sale.actor.name),
      'The copy identifies the saved sale and its original cashier on the selected paper.');
    check(JSON.stringify(last.rows) === JSON.stringify(rows), 'Printed item rows, quantities and prices match the saved sale.');
    check(last.total === money(sale.totalCents), 'Printed grand total matches the saved sale to the cent.');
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
          const receipt = document.getElementById('register-content');
          window.testCopies.push({
            paper: document.documentElement.dataset.receiptFormat,
            heading: receipt.querySelector('.register-receipt-header').innerText,
            rows: [...receipt.querySelectorAll('.register-receipt-lines tbody tr')].map(row =>
              [...row.cells].map(cell => cell.innerText.trim())),
            total: receipt.querySelector('.register-grand dd').innerText.trim()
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
    await page.keyboard.press('Control+k');
    const palette = page.locator('#command-palette-dialog');
    await palette.waitFor();
    const available = await palette.locator('[data-cmd-id]').evaluateAll(items =>
      items.map(item => ({id:item.dataset.cmdId, icon:item.querySelector('svg[data-icon]')?.dataset.icon})));
    const ids = new Set(available.map(item => item.id));
    const requiredCommands = [
      'kiosk-queue','kiosk-lan-switch','kiosk-tablet-screen','kiosk-qr-sign',
      'window-mode-switch','easy-mode-switch','theme-switch','large-text-switch',
      'number-pad-switch','notary-shredding','closing-checklist','easypost-services',
      'inventory','printer-routing','devices','scan-barcode','find-anything','hold-customer',
      'cmra-renewals','carrier-audit','staff-clock','bookkeeper','how-do-i','all-tools'
    ];
    check(requiredCommands.every(id => ids.has(id)) && available.every(item => item.icon),
      'Quick Jump shows the counter tools and an icon for every command.');
    await page.keyboard.press('Escape');
    await palette.waitFor({state:'hidden'});
    const dock = page.locator('#ss3-workspace-dock');
    check(await dock.locator('[data-ss3-workspace="register"] kbd').innerText() === 'Alt+3' &&
      await dock.locator('[data-ss3-workspace="hub"] kbd').innerText() === 'Alt+2' &&
      await dock.locator('[data-ss3-workspace="mailboxes"] kbd').count() === 0,
      'The dock shows the assigned Register and All Shipments keys and leaves Mailboxes unmarked.');
    await page.keyboard.press('Alt+3');
    await page.locator('#register-dialog[open]').waitFor();
    await page.locator('#register-search').waitFor();
    check(await page.locator('#register-search').isVisible(), 'Alt+3 opens the register ready for a scan.');
    await page.keyboard.type('tape');
    check(await page.locator('#register-search').inputValue() === 'tape',
      'Typing immediately after Alt+3 searches the catalog.');
    await page.locator('#register-dialog .close-button').first().click();
    await dock.locator('[data-ss3-workspace="register"]').click();
    await page.locator('#register-search').waitFor();
    check(await page.locator('#register-search').evaluate(node => document.activeElement === node && node.value === 'tape'),
      'The dock restores search text and keyboard focus.');
    await startTill(page, '50.00');
    await startTill(packingPage, '20.00');
    await register(page, {newSale: true});
    const search = page.locator('#register-search');
    const interruptList = async (name, path, barcode) => {
      const match = url => url.pathname === path && (name !== 'Saved sales' || url.searchParams.get('compact') === '1');
      const service = page.locator('#register-service-name');
      await service.evaluate(node => { node.closest('details').open = true; });
      await service.fill('Synthetic unfinished entry');
      await page.route(match, route => route.fulfill({
        status: 503, json: {error: 'Synthetic list interrupted'},
      }), {times: 1});
      await page.locator('#register-dialog').getByRole('button', {name, exact: true}).click();
      await page.locator('#register-message').filter({hasText: 'Synthetic list interrupted'}).waitFor();
      check(await service.inputValue() === 'Synthetic unfinished entry' &&
        await search.evaluate(node => document.activeElement === node), name + ' failure keeps the sale usable and refocuses search.');
      await page.keyboard.type(barcode);
      await page.keyboard.press('Enter');
    };
    await interruptList('Saved sales', '/api/register/sales', 'QA217-TAPE');
    await page.locator('.register-grand dd').getByText('$10.00', {exact: true}).waitFor();
    const cash = page.locator('#register-cash-received');
    await cash.fill('15.00');
    await cash.evaluate(node => node.setSelectionRange(1, 2));
    await page.locator('#register-dialog').getByRole('button', {name: 'Saved sales', exact: true}).click();
    await page.getByRole('button', {name: 'Back to sale', exact: true}).click();
    await cash.waitFor();
    const restored = await cash.evaluate(node => [document.activeElement.id, node.value, node.selectionStart, node.selectionEnd]);
    check(JSON.stringify(restored) === JSON.stringify(['register-cash-received', '15.00', 1, 2]),
      'Back to sale retains the original cash entry and selection. Observed ' + JSON.stringify(restored));
    await page.locator('#register-discount-open').click();
    const discount = page.locator('#register-discount-value');
    await discount.fill('12');
    await discount.evaluate(node => node.setSelectionRange(1, 1));
    await page.locator('#register-dialog').getByRole('button', {name: 'Saved sales', exact: true}).click();
    await page.getByRole('button', {name: 'Back to sale', exact: true}).click();
    await discount.waitFor();
    check(await discount.evaluate(node => document.activeElement === node && node.value === '12' &&
      node.selectionStart === 1 && node.selectionEnd === 1), 'A discount draft also gets its caret back.');
    await page.locator('#register-discount-editor .register-discount-heading').getByRole('button', {name: 'Cancel', exact: true}).click();
    await interruptList('Unfinished sales', '/api/register/handoffs', 'QA217-PACK');
    await page.locator('.register-grand dd').getByText('$12.00', {exact: true}).waitFor();
    const state = await status();
    const savedCart = Object.values(state.register.carts).find(cart => cart.stationId === front.id &&
      cart.lines.some(line => line.name === 'SYNTHETIC tracked tape'));
    check(!!savedCart, 'The scanned items belong to an unpaid cart on the front register.');
    const original = await read(page, '/api/register/carts/' + savedCart.id);
    const itemAmounts = cart => cart.lines.map(({name, quantity, subtotalCents}) => [name, quantity, subtotalCents]);
    check(original?.totalCents === 1200 && JSON.stringify(itemAmounts(original)) === JSON.stringify([
      ['SYNTHETIC tracked tape', 1, 1000], ['SYNTHETIC packing help', 1, 200]
    ]), 'Front counter saved both scanned items, their quantities and prices.');
    await register(packingPage, {drafts: true});
    await packingPage.locator('[data-resume-cart="' + original.id + '"]').click();
    await packingPage.locator('.register-grand dd').getByText('$12.00', {exact: true}).waitFor();
    await packingPage.locator('#register-switch-employee').click();
    await signIn(packingPage, 'Sample Casey', '369852');
    if (!await packingPage.locator('#register-dialog').isVisible()) await packingPage.keyboard.press('Alt+3');
    await packingPage.locator('.register-grand dd').getByText('$12.00', {exact: true}).waitFor();
    const switched = await read(packingPage, '/api/register/carts/' + original.id);
    check(switched.stationId === packing.id && switched.transfers.length === 1 &&
      switched.totalCents === original.totalCents && JSON.stringify(switched.lines) === JSON.stringify(original.lines),
      'A register move and employee switch preserved the same unpaid cart and all of its lines.');
    await packingPage.locator('#register-cash-received').fill('15.00');
    await packingPage.locator('#register-pay-cash').click();
    await packingPage.locator('#register-print-receipt').waitFor();
    // Reopen an existing, different cart on the first register before checking saved sales.
    await register(page, {cartId: fixture.faultCart.id});
    const before = await snapshot();
    const sales = Object.values(before.register.sales);
    const sale = sales[0];
    const employee = state.staff.find(person => person.name === 'Sample Casey');
    check(sales.length === 1 && sale.cartId === original.id && sale.actor.staffId === employee.id &&
      sale.stationId === packing.id && sale.payment.status === 'paid' && sale.totalCents === 1200 &&
      sale.changeCents === 300 && JSON.stringify(itemAmounts(sale)) === JSON.stringify(itemAmounts(original)),
      'Exactly one sale records the finishing employee, receiving station, total and change.');
    check(before.register.catalog.items.find(row => row.id === fixture.itemId).stockQuantity === 1 &&
      before.tillBalances.join(',') === '5000,3200', 'Stock fell once and cash went only into the packing drawer.');
    check(before.mutations.filter(row => row.path.endsWith('/pay')).length === 1, 'Exactly one payment request was issued.');
    await printReceipt(packingPage, sale, '80mm');
    check(!await packingPage.locator('#register-print-80mm').isVisible(), 'The paired register offers its local print dialog without a shortcut to the hub printer.');
    await register(page, {history: true});
    check((await page.locator('.register-sale-row').filter({hasText: sale.receiptNumber}).innerText()).includes('Cash'),
      'Direct history opens the saved receipt list with tender, without creating a cart.');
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
    check(after.tillBalances.join(',') === '5000,3200', 'Both independent drawer balances remained exact.');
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
    const historyTab = await page.context().newPage();
    await historyTab.goto(front.origin);
    let deliverList;
    const listReady = new Promise(resolve => { deliverList = resolve; });
    await historyTab.route(url => url.pathname === '/api/register/sales' && url.searchParams.get('compact') === '1',
      async route => {
        const response = await route.fetch();
        deliverList(() => route.fulfill({response}));
      });
    const loadingHistory = register(historyTab, {history: true});
    const releaseList = await Promise.race([
      listReady,
      page.waitForTimeout(10000).then(() => { throw Error('Did not receive the compact history read.'); })
    ]);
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
    await historyTab.evaluate(async () => (await import('/connected.mjs')).refreshConnectedState({invalidateQuotes: false}));
    await releaseList();
    await loadingHistory;
    check(!await historyTab.locator('.register-sales-list').count(), 'A delayed history reply is discarded after a staff change.');
    await historyTab.close();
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
