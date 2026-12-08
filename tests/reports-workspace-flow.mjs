async page => {
  const fixture = page.context().__lazyA04Fixture;
  const browser = page.context().browser();
  const contexts = [], releases = [], checks = [], errors = [], blocked = [], writes = [];
  const assetsByPage = new Map();
  const dialog = '#reports-hub-dialog';
  let step = 'Start';
  function check(condition, description) {
    if (!condition) throw Error(description);
    checks.push(description);
  }
  async function signIn(tab, person) {
    await tab.locator('#staff-entry-person').selectOption(person.id);
    await tab.locator('#staff-entry-pin').fill(person.pin);
    await tab.locator('#staff-entry-pin').press('Enter');
    await tab.locator('#staff-entry-dialog').waitFor({state: 'hidden'});
  }
  async function openRegister() {
    const context = await browser.newContext({viewport: {width: 1440, height: 1000}});
    contexts.push(context);
    await context.route('**/*', route => {
      const request = route.request(), url = new URL(request.url());
      if (!fixture.nodes.some(node => node.origin === url.origin) && !['blob:', 'data:'].includes(url.protocol)) {
        blocked.push(url.origin);
        return route.abort();
      }
      if (url.pathname.startsWith('/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(request.method())) writes.push(url.pathname);
      return route.continue();
    });
    const tab = await context.newPage();
    const assets = [];
    assetsByPage.set(tab, assets);
    tab.on('request', request => {
      const path = new URL(request.url()).pathname;
      if (/^\/reports-hub-ui\.(mjs|css)$/.test(path)) assets.push(path);
    });
    tab.setDefaultTimeout(12000);
    tab.on('pageerror', error => errors.push(error.message));
    await tab.goto(fixture.nodes[0].origin + '/');
    await tab.locator('#staff-entry-pin').waitFor();
    return tab;
  }
  async function authorize(tab) {
    await signIn(tab, fixture.people[0]);
    await tab.evaluate(async ownerPin => {
      const {api, refreshConnectedState} = await import('/connected.mjs');
      await api('/api/unlock', {pin: ownerPin}, 'POST');
      await refreshConnectedState({invalidateQuotes: false});
    }, fixture.ownerPin);
  }
  const clickEntry = (tab, id) => tab.locator('#' + id).evaluate(button => button.click());
  async function quickJump(tab, query, command) {
    await tab.keyboard.press('Control+k');
    await tab.locator('#cmd-palette-input').fill(query);
    await tab.locator('#cmd-palette-list [data-cmd-id="' + command + '"]').click();
  }
  const intent = (tab, type, itemId) => tab.evaluate(({type, itemId}) => {
    document.dispatchEvent(new CustomEvent('shipsimple:' + type, {detail: {itemId}}));
  }, {type, itemId});
  async function ready(tab) {
    try {
      await tab.waitForFunction(() => {
        const report = document.querySelector('#reports-hub-dialog[open]');
        return report?.getAttribute('aria-busy') === 'false';
      }, undefined, {timeout: 90000});
    } catch (error) {
      const state = await tab.evaluate(() => ({
        dialog: [...document.querySelectorAll('dialog[open]')].map(node => node.id),
        busy: document.querySelector('#reports-hub-dialog')?.getAttribute('aria-busy'),
        message: document.querySelector('#rh-message')?.textContent,
        title: document.querySelector('#rh-title')?.textContent
      }));
      throw Error(error.message + ' ' + JSON.stringify(state));
    }
  }
  async function closeReport(tab) {
    await tab.locator('#rh-close').click();
    await tab.locator(dialog).waitFor({state: 'hidden'});
  }
  async function finishAsset(tab, gate, suffix) {
    const finished = tab.waitForEvent('requestfinished', request => new URL(request.url()).pathname.endsWith(suffix));
    gate.resolve();
    await finished;
    await tab.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }
  try {
    step = 'Cold start and ordinary report entries';
    const tab = await openRegister();
    check(!assetsByPage.get(tab).length && await tab.locator(dialog).count() === 0, 'Signing in starts without loading report assets or creating a reports window');
    await authorize(tab);
    check(!assetsByPage.get(tab).length && await tab.locator(dialog).count() === 0, 'Opening the counter and unlocking owner settings still leaves reports unloaded');
    step = 'Quick Jump to Reports';
    await quickJump(tab, 'Reports', 'reports');
    await ready(tab);
    check(await tab.locator('#rh-body .rh-main-title').isVisible(), 'Quick Jump opens the Reports Hub command with its reports menu');
    await closeReport(tab);
    step = 'Open the report for an inventory item';
    await quickJump(tab, 'Inventory', 'inventory');
    await tab.locator('#ri-search').fill(fixture.benchmark.name);
    await tab.getByRole('button', {name: 'View item report for ' + fixture.benchmark.name, exact: true}).click();
    await ready(tab);
    check(await tab.locator('#rh-kind').inputValue() === 'item' && (await tab.locator('#rh-item-search').inputValue()).includes(fixture.benchmark.name), 'View item report in Inventory opens the selected item’s report');
    await closeReport(tab);
    step = 'Open Stock history from Inventory';
    await quickJump(tab, 'Inventory', 'inventory');
    await tab.locator('#ri-manage-tools > summary').click();
    await tab.locator('#ri-stock-history').click();
    await ready(tab);
    check(await tab.locator('#rh-kind').inputValue() === 'movements' && await tab.locator('#rh-results').isVisible(), 'Stock history opens with the movements report selected');
    await closeReport(tab);
    step = 'Find Reports in Store Settings';
    await quickJump(tab, 'Owner settings', 'settings');
    await tab.locator('#settings-search').fill('Reports & item sales');
    await tab.locator('#settings-search-results [data-settings-task="report-hub"]').click();
    await ready(tab);
    check(await tab.locator('#rh-body .rh-main-title').isVisible(), 'The Reports & item sales search result in Store Settings opens the reports menu');
    const assets = assetsByPage.get(tab);
    if (assets.length !== 2) throw Error('Unexpected report asset requests: ' + JSON.stringify(assets));
    check(await tab.locator(dialog).count() === 1 && assets.length === 2 && new Set(assets).size === 2, 'All four entries reuse one reports window, one stylesheet and one script');
    const styles = await tab.evaluate(() => [...document.styleSheets].map(sheet => sheet.href ? new URL(sheet.href).pathname : ''));
    const reportsIndex = styles.indexOf('/reports-hub-ui.css');
    check(reportsIndex >= 0 && reportsIndex < styles.indexOf('/counter-workspaces.css'), 'Report styles load before the counter workspace theme, preserving menu card sizing');
    await closeReport(tab);
    await tab.context().close();

    const changes = [
      {label: 'Ship dock', asset: 'mjs', act: tab => tab.locator('#ss3-workspace-dock [data-ss3-workspace="ship"]').click()},
      {label: 'Ship keyboard shortcut', asset: 'css', act: tab => tab.keyboard.press('Alt+1')},
      {label: 'Lock register', asset: 'css', act: async tab => {
        await tab.locator('#staff-lock').click();
        await tab.locator('#staff-entry-pin').waitFor();
      }},
      {label: 'Switch employees', asset: 'mjs', act: async tab => {
        await tab.locator('#staff-switch').click();
        await tab.locator('#staff-entry-pin').waitFor();
        await signIn(tab, fixture.people[1]);
      }},
    ];
    for (const {label, asset, act} of changes) {
      step = label + ' while reports load';
      const tab = await openRegister();
      await authorize(tab);
      const gate = Promise.withResolvers();
      releases.push(gate.resolve);
      const suffix = 'reports-hub-ui.' + asset;
      await tab.route('**/' + suffix, async route => {
        const response = await route.fetch();
        await gate.promise;
        await route.fulfill({response});
      });
      const reads = [];
      tab.on('request', request => {
        if (new URL(request.url()).pathname.startsWith('/api/register/retail-reports')) reads.push(request.url());
      });
      const requested = tab.waitForRequest(request => new URL(request.url()).pathname.endsWith(suffix));
      await intent(tab, 'stock-report-open');
      await requested;
      await act(tab);
      await finishAsset(tab, gate, suffix);
      check(!await tab.locator(dialog).isVisible() && reads.length === 0, label + ' cancels the outstanding request before any report opens or private report is read');
      if (label === 'Lock register') check(await tab.locator('#staff-entry-dialog').isVisible(), 'The PIN screen stays in front when a delayed stylesheet finishes');
      if (label === 'Ship dock') {
        await clickEntry(tab, 'station-reports');
        await ready(tab);
        check(await tab.locator('#rh-body .rh-main-title').isVisible(), 'The same employee can open reports again after choosing Ship');
      }
      await tab.context().close();
    }

    step = 'Failed import and intentional retry';
    const retryTab = await openRegister();
    await authorize(retryTab);
    await retryTab.route('**/reports-hub-ui.mjs', route => route.abort('failed'), {times: 1});
    await clickEntry(retryTab, 'station-reports');
    await retryTab.getByText(/could not open.*again to retry/i).first().waitFor({state: 'attached'});
    check(!await retryTab.locator(dialog).isVisible(), 'A failed module shows a retry instruction and leaves the original screen in place');
    await clickEntry(retryTab, 'station-reports');
    await ready(retryTab);
    check(await retryTab.locator('#rh-body .rh-main-title').isVisible() && await retryTab.locator(dialog).count() === 1, 'Retrying the same button recovers and opens a single reports window');
    const sessionRequests = new Set(['/api/unlock', '/api/owner/activity', '/api/staff/sign-in', '/api/staff/sign-out']);
    const businessWrites = writes.filter(path => !sessionRequests.has(path));
    check(businessWrites.length === 0, 'Report open, close, cancellation and retry made no business writes' + (businessWrites.length ? ' (' + [...new Set(businessWrites)].join(', ') + ')' : ''));
    check(!errors.length && !blocked.length, 'All report actions finish without page errors or outside connections');
    page.context().__lazyA04Result = {checks, passed: checks.length, failed: 0, errors, blocked};
  } catch (error) {
    page.context().__lazyA04Result = {checks, passed: checks.length, failed: 1, errors, blocked, step, error: error.stack};
    throw error;
  } finally {
    for (const release of releases) release();
    for (const context of contexts) await context.close();
  }
}
