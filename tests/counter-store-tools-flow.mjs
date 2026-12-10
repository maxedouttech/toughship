// Run with the isolated lazy-workspace-a04-run.mjs --store-tools fixture.
async page => {
  const fixture = page.context().__lazyA04Fixture;
  const context = await page.context().browser().newContext({viewport: {width: 1366, height: 768}});
  const tab = await context.newPage();
  const checks = [], blocked = [], errors = [], assets = [], writes = [];
  const tools = [
    ['printer-routing', 'Printers & Cash Drawer'],
    ['carrier-audit', 'Check Carrier Bills'],
    ['cmra-renewal', 'Mailbox IDs', 'cmra-renewals'],
    ['closing-checklist', 'Close the Store']
  ];
  const gate = Promise.withResolvers();
  let step = 'Sign in';
  function check(condition, message) {
    if (!condition) throw Error(message);
    checks.push(message);
  }
  async function quickJump([id, text, command = id]) {
    await tab.keyboard.press('Control+k');
    await tab.locator('#cmd-palette-input').fill(text);
    await tab.locator('#cmd-palette-list [data-cmd-id="' + command + '"]').click();
  }
  async function scan(code) {
    await tab.locator('#ss3-scan-trigger').click();
    await tab.locator('#ss3-scan-input').fill(code);
    await tab.locator('#ss3-scan-input').press('Enter');
  }
  const box = () => tab.evaluate(() =>
    ['length', 'width', 'height', 'weightLb', 'weightOz'].map(id => document.getElementById(id).value)
  );
  try {
    await context.route('**/*', route => {
      const request = route.request(), url = new URL(request.url());
      if (!fixture.nodes.some(node => node.origin === url.origin) && !['blob:', 'data:'].includes(url.protocol)) {
        blocked.push(url.origin);
        return route.abort();
      }
      if (url.pathname.startsWith('/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(request.method())) writes.push(url.pathname);
      if (/\.(css|mjs)$/.test(url.pathname)) assets.push(url.pathname);
      return route.continue();
    });
    tab.setDefaultTimeout(12000);
    tab.on('pageerror', error => errors.push(error.message));
    await tab.goto(fixture.nodes[0].origin + '/');
    await tab.locator('#staff-entry-person').selectOption(fixture.people[0].id);
    await tab.locator('#staff-entry-pin').fill(fixture.people[0].pin);
    await tab.locator('#staff-entry-pin').press('Enter');
    await tab.locator('#staff-entry-dialog').waitFor({state: 'hidden'});
    await tab.evaluate(async pin => {
      const {api, refreshConnectedState} = await import('/connected.mjs');
      await api('/api/unlock', {pin}, 'POST');
      await refreshConnectedState({invalidateQuotes: false});
    }, fixture.ownerPin);
    for (const [id] of [...tools, ['shipment-reports']]) {
      check(!assets.some(asset => asset.startsWith('/' + id + '-ui.')), id + ' waits for an explicit request');
    }

    step = 'Return to Ship during a delayed import';
    const suffix = '/carrier-audit-ui.mjs';
    await tab.route('**' + suffix, async route => {
      await gate.promise;
      await route.continue();
    }, {times: 1});
    const requested = tab.waitForRequest(request => request.url().endsWith(suffix));
    await quickJump(tools[1]);
    await requested;
    await tab.locator('#ss3-workspace-dock [data-ss3-workspace="ship"]').click();
    const finished = tab.waitForEvent('requestfinished', request => request.url().endsWith(suffix));
    gate.resolve();
    await finished;
    await tab.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    check(!await tab.locator('#carrier-audit-dialog').isVisible(), 'A slow import cannot take the employee away from Ship');

    for (const tool of [...tools].reverse()) {
      const [id] = tool;
      step = 'Open and reopen ' + id;
      const dialog = tab.locator('#' + id + '-dialog');
      for (let visit = 0; visit < 2; visit++) {
        await quickJump(tool);
        await dialog.waitFor();
        check(await dialog.count() === 1, id + ' opens a single window on visit ' + (visit + 1));
        await tab.keyboard.press('Escape');
        await dialog.waitFor({state: 'hidden'});
      }
      const stylesheet = '/' + id + '-ui.css';
      check(assets.filter(asset => asset === stylesheet).length === 1, id + ' reuses its local stylesheet');
    }
    const styles = await tab.evaluate(() => [...document.styleSheets].map(sheet => sheet.href && new URL(sheet.href).pathname));
    const order = tools.map(([id]) => styles.indexOf('/' + id + '-ui.css'));
    check(order.every((index, i) => index >= 0 && (i === 0 || index > order[i - 1])), 'Opening tools backwards keeps the original stylesheet order');

    const sessionPaths = ['/api/unlock', '/api/owner/activity', '/api/staff/sign-in', '/api/staff/sign-out'];
    const businessWrites = () => writes.filter(path => !sessionPaths.includes(path));
    check(!businessWrites().length, 'Opening and reopening store tools made no business writes');

    step = 'Scan a saved box on the shipping screen';
    const sample = {id: 'qa-carton', name: 'Test carton', unit: 'IN', length: 12, width: 9, height: 4};
    await tab.route('**/api/counter/presets/barcode?*', route => {
      const code = new URL(route.request().url()).searchParams.get('value');
      const preset = code === 'CARTON' ? sample : code === 'INVALID' ? {...sample, width: -1} : null;
      return route.fulfill({status: 200, json: {preset}});
    });
    const before = await box();
    // A valid carton changes the shipment. Wait for its private autosave before
    // auditing unrelated scans, regardless of how quickly this PC opens Register.
    const claim = '/api/work-drafts/claim', save = '/api/work-drafts/save';
    const posted = path => tab.waitForResponse(reply =>
      new URL(reply.url()).pathname === path && reply.request().method() === 'POST');
    const [claimReply, saveReply] = await Promise.all([
      posted(claim), posted(save),
      tab.locator('#ss3-scan-toast').filter({hasText: 'Box 1 size applied'}).waitFor(),
      scan('CARTON')
    ]);
    const claimed = claimReply.request().postDataJSON();
    const saved = saveReply.request().postDataJSON();
    const {receipt} = await saveReply.json();
    check(claimReply.ok() && saveReply.ok() && claimed.kind === 'shipment' && !claimed.draftId &&
      saved.kind === 'shipment' && saved.draftId === claimed.requestId && saved.expectedRevision === 1 &&
      receipt?.draftId === saved.draftId && receipt.revision === 2 && receipt.ownerStaffId === fixture.people[0].id,
      'The scanned carton creates one new private shipment draft under the signed-in employee');
    const after = await box();
    check(after.slice(0, 3).join(',') === '12,9,4' && before.slice(3).join(',') === after.slice(3).join(','),
      'A real global scan uses the saved box dimensions and keeps the existing weight');
    await scan('INVALID');
    await tab.locator('#ss3-scan-toast').filter({hasText: 'Check Box 1'}).waitFor();
    check((await box()).join(',') === after.join(',') && !await tab.locator('#register-dialog').isVisible(),
      'An invalid box keeps the last measurements and does not fall through to retail');
    check(businessWrites().join(',') === [claim, save].join(','),
      'Only the valid carton was autosaved. No other draft or sale was changed');

    step = 'Open an empty Register from an unmatched barcode';
    // A fresh register creates its normal empty cart after the window first appears.
    // Wait for both the response and the completed sale view before auditing writes.
    const carts = '/api/register/carts';
    const [response] = await Promise.all([
      tab.waitForResponse(reply => new URL(reply.url()).pathname === carts && reply.request().method() === 'POST'),
      scan('RETAILITEM')
    ]);
    const payload = response.request().postDataJSON();
    const result = await response.json();
    const cart = result.cart || result;
    await tab.locator('#register-dialog[open]:not([aria-busy="true"]) .register-item-count').filter({hasText: /^0 items$/}).waitFor();
    check((await tab.locator('#ss3-scan-toast').textContent()).includes('Opening Register for RETAILITEM'),
      'An unmatched code opens Register without claiming it was added');
    check(response.ok() && Object.keys(payload).length === 1 && Boolean(payload.requestId) &&
      cart.status === 'open' && cart.lines.length === 0 && cart.totalCents === 0,
      'Register created an empty, zero-dollar cart using only a request ID');
    const draft = await tab.evaluate(async id => {
      const {api} = await import('/connected.mjs');
      return (await api('/api/work-drafts/' + encodeURIComponent(id), undefined, 'GET')).draft;
    }, saved.draftId);
    const savedBox = draft?.data?.packages?.[0];
    check(draft?.status === 'active' && draft.revision === receipt.revision && draft.data.packages.length === 1 &&
      ['length', 'width', 'height', 'weightLb', 'weightOz'].every((key, index) => savedBox[key] === after[index]),
      'Opening Register preserves the saved shipment with its exact scanned dimensions and weight');
    const otherWrites = businessWrites();
    check(otherWrites.join(',') === [claim, save, carts].join(','),
      'Register created only the empty cart after the shipment autosave: ' + otherWrites.join(', '));
    check(!errors.length && !blocked.length, 'No page errors or external requests');
    page.context().__lazyA04Result = {checks, passed: checks.length, failed: 0, errors, blocked};
  } catch (error) {
    page.context().__lazyA04Result = {checks, passed: checks.length, failed: 1, errors, blocked, step, error: error.stack};
    throw error;
  } finally {
    gate.resolve();
    await context.close();
  }
}
