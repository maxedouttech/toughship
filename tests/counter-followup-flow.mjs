// Run with lazy-workspace-a04-run.mjs --followup on the disposable multi-register fixture.
async page => {
  const fixture = page.context().__lazyA04Fixture;
  const context = await page.context().browser().newContext({viewport: {width: 1366, height: 768}});
  const tab = await context.newPage();
  const checks = [], errors = [], blocked = [];
  const manifest = Promise.withResolvers();
  const element = selector => tab.locator(selector);
  const button = name => tab.getByRole('button', {name, exact: true});
  const shot = name => tab.screenshot({path: 'output/playwright/counter-followup-' + name + '.png'});
  const check = (ok, message) => {
    if (!ok) throw Error(message);
    checks.push(message);
  };
  async function jump(query, command) {
    await tab.keyboard.press('Control+k');
    await element('#cmd-palette-input').fill(query);
    await element('#cmd-palette-list [data-cmd-id="' + command + '"]').click();
  }
  async function scan(code) {
    await element('#ss3-scan-trigger').click();
    const input = element('#ss3-scan-input');
    await input.fill(code);
    await input.press('Enter');
  }
  async function close(selector) {
    await tab.keyboard.press('Escape');
    await element(selector).waitFor({state: 'hidden'});
  }
  async function inView(selector, pane) {
    return element(selector).first().evaluate((node, parent) => {
      const box = node.getBoundingClientRect(), bounds = node.closest(parent).getBoundingClientRect();
      return box.top >= Math.max(0, bounds.top) && box.bottom <= Math.min(innerHeight, bounds.bottom) + 1 &&
        node.contains(document.elementFromPoint(box.left + 10, box.top + 10));
    }, pane);
  }
  let step = 'Sign in';
  try {
    tab.setDefaultTimeout(8000);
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

    step = 'Receipt, mailbox and product scans';
    const receipt = 'SS-20261211-000001';
    await scan(receipt);
    const receiptSearch = element('#register-sale-search');
    await receiptSearch.waitFor();
    check(await receiptSearch.inputValue() === receipt, 'Receipt scans search Saved sales with the full receipt number');
    await close('#register-dialog');
    await scan('#101');
    const mailbox = element('#ms-mailbox-search');
    await mailbox.waitFor();
    check(await mailbox.inputValue() === '101', 'A missing mailbox keeps the number in the editable mailbox search');
    await close('#ms-dialog');
    await scan('QA217-TAPE');
    const search = element('#register-search');
    await element('#register-dialog[open]:not([aria-busy="true"]) .register-item-count').filter({hasText: /^0 items$/}).waitFor();
    check(await search.inputValue() === 'QA217-TAPE', 'A retail scan preserves SKU punctuation and adds no item');
    await close('#register-dialog');

    step = 'Tracking handoff and manifest';
    const hub = '#shipment-hub-dialog', query = element('#nx-search');
    const tracking = '1Z999AA10123456784';
    await scan('940400000500');
    await element('#register-dialog[open]:not([aria-busy="true"]) .register-item-count').filter({hasText:/^0 items$/}).waitFor();
    check(await search.inputValue() === '940400000500' && await element('.register-product-results').innerText().then(text => /^1 /.test(text)),
      'A known UPC filters the catalog to a single match with an empty cart');
    await close('#register-dialog');
    const unsupported = '1234567890123456789012345678901234';
    await scan(unsupported);
    await query.waitFor();
    check(await query.inputValue() === unsupported && !await element('#nx-receive-scan').count(),
      'Unknown envelopes stay intact for lookup and cannot start a drop-off');
    await element('#nx-close').click();
    await scan(']C11002826010780003801700794999188861');
    await query.waitFor();
    check(await query.inputValue() === '794999188861' && await element('#nx-receive-scan').isVisible(),
      'A supported FedEx envelope opens Shipments with the decoded tracking number');
    await query.fill('EARLIER-LOOKUP');
    check(!await element('#nx-receive-scan').count(), 'Editing the search removes the old receive action');
    await element('#nx-close').click();
    const hubQuery = tab.waitForRequest(req => new URL(req.url()).pathname === '/api/operations/shipment-hub');
    await scan(tracking);
    const params = new URL((await hubQuery).url()).searchParams;
    await element('#nx-receive-scan').waitFor();
    check(params.get('query') === tracking && params.get('stageGroup') === 'all' &&
      !params.get('carrier') && !params.get('kind') && await query.inputValue() === tracking,
      'Tracking replaces previous filters and includes completed shipments');
    await element('.nx-tab[aria-selected=true]').filter({hasText:'All stages'}).waitFor();
    await shot('hub');
    await element('#nx-receive-scan').click();
    await element('#rd-scan').waitFor();
    check(await element('#rd-scan').inputValue() === tracking && await element('#rd-carrier').inputValue() === 'ups',
      'Receive drop-off prefills carrier and tracking for review without submitting');
    await tab.keyboard.press('Escape');
    await element('#rd-discard').click();
    await element('#returns-dialog').waitFor({state:'hidden'});

    step = 'Late manifest after closing and reopening';
    const waiting = Promise.withResolvers();
    await tab.route('**/api/operations/shipment-hub/manifest**', async route => {
      const response = await route.fetch();
      waiting.resolve(response.status());
      await manifest.promise;
      await route.fulfill({response});
    }, {times:1});
    await scan(tracking);
    await element('.nx-tab[aria-selected=true]').waitFor();
    await element('#nx-print-manifest').click();
    check(await waiting.promise === 200, 'The delayed manifest used a successful store response');
    await element('#nx-close').click();
    await element(hub).waitFor({state: 'hidden'});
    await scan(tracking);
    await element('.nx-tab[aria-selected=true]').waitFor();
    const reply = tab.waitForResponse(res => res.url().includes('/shipment-hub/manifest'));
    manifest.resolve();
    await (await reply).finished();
    await tab.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    check(!await element('#nx-manifest-dialog').isVisible() && await element(hub).isVisible(),
      'An old manifest cannot appear over a reopened Hub with the same tracking filter');
    await element('#nx-close').click();
    await jump('manifest', 'manifest');
    await element('#nx-manifest-dialog').waitFor();
    check(await element(hub).isVisible(), 'The manifest command still opens a current manifest');
    await close('#nx-manifest-dialog');
    await element('#nx-close').click();

    step = 'Short display and Large Text';
    await jump('large text', 'large-text-switch');
    await element('html[data-counter-large=true]').waitFor();
    await tab.setViewportSize({width:1093, height:614});
    await tab.keyboard.press('Alt+3');
    await element('#register-search:focus').waitFor();
    await shot('register');
    check(await inView('#register-search', '.register-add-column'), 'Large Text shows the full focused product search');
    await close('#register-dialog');

    // Add one customer and two services to read responses only. Never persist them.
    const customer = {name:'Synthetic Customer', active:true, id:'876b0452-764a-4e16-a399-c4ce9e391551', phone:'5550101'};
    const previews = [], histories = [];
    await tab.route('**/api/customer-accounts**', async route => {
      const req = route.request(), url = new URL(req.url()), path = url.pathname;
      if (path.endsWith('/' + customer.id + '/history')) {
        histories.push(url.search);
        if (histories.length === 2) return route.fulfill({status:400, json:{error:'Try a different period.'}});
        return route.fulfill({json:{customer, range:{from:'2026-12-01',to:'2026-12-11',timeZone:'America/Los_Angeles'},
          coverage:{description:'Synthetic account history'}, rows:[], page:{offset:0,total:0}}});
      }
      if (path.endsWith('/services/preview')) {
        previews.push(req.postDataJSON());
        return route.fulfill({json:{preview:{name:'Scanning',quantity:1,unitPriceCents:50,subtotalCents:50,taxCents:0,totalCents:50}}});
      }
      if (!['/api/customer-accounts/options','/api/customer-accounts'].includes(path) || req.method() !== 'GET') return route.continue();
      const response = await route.fetch(), json = await response.json();
      if (path.endsWith('/options')) {
        json.taxConfigured = true;
        json.services = [{id:'print',name:'Printing',enabled:true,copies:true},{id:'scan',name:'Scanning',enabled:true,copies:false}];
      } else json.customers = [customer];
      return route.fulfill({response,json});
    });
    step = 'Customer search and correctable ranges';
    await jump('customers','customers');
    const find = element('#ca-customer-search');
    await find.fill('Synthetic');
    await find.press('Enter');
    await element('#ca-content .ca-results-heading:focus').waitFor();
    await shot('customer-find');
    check(await inView('#ca-content .ca-record', '#ca-dialog'), 'Find reveals the first customer match at Large Text');
    await button('History').click();
    const from = element('#account-history-from'), to = element('#account-history-to');
    await from.fill('2026-12-10');
    await to.fill('2026-12-01');
    await button('Show history').click();
    check(histories.length === 1 && await to.inputValue() === '2026-12-01' && await to.evaluate(n => n === document.activeElement),
      'A reversed range stays editable without a request');
    await to.fill('2026-12-11');
    await button('Show history').click();
    await element('#account-history-status').filter({hasText:'Try a different period.'}).waitFor();
    const retained = [await from.inputValue(), await to.inputValue()];
    await to.fill('2026-12-12');
    check(retained.join() === '2026-12-10,2026-12-11' && await to.inputValue() === '2026-12-12',
      'Server errors keep the editable period ' + retained.join(' through '));
    await button('Show latest history').click();
    await element('#account-history-dialog .ca-empty').waitFor();
    check(histories.length === 3 && !histories[2].includes('from='), 'Latest history clears the rejected dates');
    await element('#account-history-close').click();

    step = 'Service preview and customer draft';
    await element('#ca-services-tab').click();
    const service = element('#ca-service-type'), copies = element('#ca-service-copies');
    await service.selectOption('print');
    await copies.fill('');
    await service.selectOption('scan');
    await element('#ca-service-preview').click();
    await element('#ca-service-pay').waitFor();
    check(await copies.isHidden() && await copies.isDisabled() && previews.length === 1 && previews[0].copies === 1,
      'An empty print copy count cannot block a scanning price or leak into the preview');
    await shot('service');
    await element('#ca-customers-tab').click();
    if (await element('#ca-leave').isVisible()) await button('Discard changes').click();
    await tab.getByRole('button',{name:/Add a customer/}).click();
    const name = element('#ca-content input:visible').first();
    await name.fill('Unfinished Synthetic Customer');
    await element('#ca-notifications').click();
    await button('Keep editing').click();
    check(await name.inputValue() === 'Unfinished Synthetic Customer', 'Keep editing restores the unfinished customer after choosing messages');
    await element('#ca-notifications').click();
    await button('Discard changes').click();
    await element('#notifications-dialog').waitFor();
    check(await element('#ca-dialog').isHidden(), 'Confirmed discard reaches Customer messages');
    step = 'Back after a delayed discard';
    await element('#nt-templates-tab').click();
    const greeting = element('#nt-template-intro');
    await greeting.fill('Draft greeting');
    await tab.keyboard.press('Alt+ArrowLeft');
    await element('#nt-keep').click();
    check(await greeting.inputValue() === 'Draft greeting', 'Keep editing cancels Back and retains template wording');
    await element('#notifications-dialog .dh-back-btn').click();
    await element('#nt-discard').waitFor();
    // Deliberately read the prompt longer than the old close-listener timeout.
    await tab.waitForTimeout(800);
    await element('#nt-discard').click();
    await element('#ca-customer-search').waitFor();
    check(await element('#notifications-dialog').isHidden(), 'Delayed discard returns to Customers without saving or sending');
    check(!errors.length && !blocked.length, 'No browser errors or external requests');
    page.context().__lazyA04Result = {checks, passed: checks.length, failed: 0, errors, blocked};
  } catch (error) {
    await shot('error').catch(() => {});
    page.context().__lazyA04Result = {checks, passed: checks.length, failed: 1, errors, blocked, step, error:error.stack};
    throw error;
  } finally {
    manifest.resolve();
    await context.close();
  }
}
