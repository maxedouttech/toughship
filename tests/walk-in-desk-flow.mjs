// Run with tests/lazy-workspace-a04-run.mjs --walk-ins on the disposable multi-register fixture.
async page => {
  const fixture = page.context().__lazyA04Fixture;
  const context = await page.context().browser().newContext({viewport: {width: 1366, height: 768}, locale: 'en-US'});
  const tab = await context.newPage();
  const checks = [], blocked = [], errors = [];
  let step = 'Open the register';
  const loc = selector => tab.locator(selector);
  const panel = loc('#kiosk-queue-dialog');
  const btn = name => panel.getByRole('button', {name, exact:true});
  const focused = node => node.evaluate(button=>button === document.activeElement);
  const shot = name => tab.screenshot({path: 'output/playwright/walk-in-desk-' + name + '.png', animations:'disabled'});
  const sample = (id, ticket, name) => ({
    id, ticket, sender: {name}, recipient: {name:'River Gray', street1:'12 Example Way', city:'Test City', state:'WA', postalCode:'98101', country:'US'},
    package: {contents:'Books'}
  });
  const first = sample('one', 'A25', 'Jamie Chen'), second = sample('two', 'C07', 'Taylor Patel');
  let entries = [first], readHold, deleteHold, reserveHold, rejectDelete = true, showSign = false;
  const hold = () => ({started:Promise.withResolvers(), resume:Promise.withResolvers()});
  const started = gate => Promise.race([gate.started.promise, tab.waitForTimeout(6500).then(()=>{throw Error('Expected request did not start');})]);
  const pack = quantity => tab.evaluate(async count => (await import('/packing-state.mjs')).setPackingQuantity('box-small', count), quantity);
  const writes = [];
  async function poll() {
    const reply = tab.waitForResponse(response => new URL(response.url()).pathname === '/api/kiosk/queue');
    await btn('Refresh').evaluate(button => button.click());
    await (await reply).finished();
    await tab.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  }
  function check(condition, message) {
    if (!condition) throw Error(message);
    checks.push(message);
  }
  async function openQueue() {
    await tab.keyboard.press('Control+k');
    await loc('#cmd-palette-input').fill('Walk-In Kiosk Line');
    await loc('#cmd-palette-list [data-cmd-id="kiosk-queue"]').click();
    await btn('Clear ticket A25').waitFor();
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
    await tab.route('**/api/packing/catalog', route => route.fulfill({json:{revision:1,
      items:[{id:'box-small', name:'Small box', unitPriceCents:350, enabled:true}]}}));
    await tab.route('**/api/kiosk/queue**', async route => {
      const req = route.request();
      const path = new URL(req.url()).pathname;
      if (req.method() === 'GET') {
        const json = {entries: entries.map(e=>({...e})), lan:{enabled:false}};
        if (showSign) Object.assign(json, {lan:{enabled:true,port:1234},lanUrls:['http://192.0.2.12:1234/kiosk']});
        if (readHold) {
          readHold.started.resolve();
          await readHold.resume.promise;
        }
        return route.fulfill({json});
      }
      writes.push(req.method() + ' ' + path);
      if (req.method() === 'POST' && path === '/api/kiosk/queue/two/reserve') {
        if (reserveHold) {
          reserveHold.started.resolve();
          await reserveHold.resume.promise;
        }
        return route.fulfill({json:{entry:second, token:'synthetic-hold'}});
      }
      if (req.method() === 'POST' && path === '/api/kiosk/queue/two/claim') {
        entries = [];
        readHold = hold();
        return route.fulfill({json:{ok:true}});
      }
      if (req.method() !== 'DELETE' || path !== '/api/kiosk/queue/one') return route.fulfill({status:409, json:{error:'Unexpected change'}});
      if (rejectDelete) return route.fulfill({status:409, json:{error:'Try again'}});
      deleteHold.started.resolve();
      await deleteHold.resume.promise;
      entries = [second];
      return route.fulfill({json:{ok:true}});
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
    await openQueue();

    step = 'Polling and confirming one specific ticket';
    const clear = btn('Clear ticket A25'), keep = btn('Keep in line — ticket A25'), remove = btn('Remove ticket A25');
    await clear.focus();
    entries = [first, second];
    await poll();
    await btn('Clear ticket C07').waitFor();
    check(await focused(clear), 'A new arrival leaves keyboard focus on the original customer');
    readHold = hold();
    const pending = poll();
    try {
      await started(readHold);
      await tab.keyboard.press('Space');
      await keep.waitFor();
      check(await focused(keep) && !writes.length, 'Clear works during a slow read and defaults to keeping the customer in line');
    } finally { readHold.resume.resolve(); }
    await pending;
    readHold = null;
    check(await focused(keep) && !writes.length, 'Polling keeps a pending choice on the same ticket');
    await shot('confirm');
    await tab.keyboard.press('Escape');
    check(await focused(clear) && !writes.length, 'Escape cancels removal and keeps the line open');
    await clear.click();
    await keep.click();
    check(await focused(clear) && !writes.length, 'Keep in line restores the original action');
    await clear.click();
    entries = [{...first, reserved:true}, second];
    await poll();
    await panel.getByText('Loading at a register…').waitFor();
    check(!await remove.count() && await focused(btn('Refresh')) && !writes.length, 'A reservation elsewhere withdraws confirmation and returns focus to Refresh');

    step = 'Narrow layout and dark theme';
    entries = [first, second];
    await poll();
    await clear.click();
    await tab.setViewportSize({width:375,height:740});
    await tab.evaluate(()=>{document.documentElement.dataset.counterTheme='dark';});
    await panel.evaluate(n=>n.scrollTop=0);
    await shot('dark');
    for (const width of [375,320]) {
      await tab.setViewportSize({width,height:720});
      check(await panel.evaluate(n=>n.scrollWidth<=n.clientWidth+1), 'Walk-in controls fit at ' + width + ' pixels');
    }
    await tab.setViewportSize({width:1366,height:768});

    step = 'Clear failure and single submission';
    await remove.click();
    await panel.getByRole('alert').waitFor();
    check(await remove.isVisible() && writes.length === 1, 'A refused clear keeps the ticket visible with feedback in the dialog');
    rejectDelete = false;
    deleteHold = hold();
    const refreshed = tab.waitForResponse(res => res.request().method() === 'GET' && new URL(res.url()).pathname === '/api/kiosk/queue');
    try {
      await remove.click();
      await started(deleteHold);
      await tab.keyboard.press('Enter');
      await btn('Refresh').evaluate(button=>button.click());
      check(await btn('Refresh').isDisabled() && await btn('Clear ticket C07').isDisabled(), 'Another operation cannot race a pending removal');
    } finally { deleteHold.resume.resolve(); }
    await (await refreshed).finished();
    await remove.waitFor({state:'detached'});
    check(writes.join('|') === 'DELETE /api/kiosk/queue/one|DELETE /api/kiosk/queue/one' && !await clear.count() &&
      await btn('Clear ticket C07').isVisible(), 'Each explicit attempt only touched the intended ticket');
    step = 'Keep existing packing charges off the next customer’s shipment';
    const load = btn('Load into Ship Form — ticket C07');
    await pack(1);
    await load.click();
    await panel.getByText(/A shipment is already open/).waitFor();
    check(writes.length === 2, 'A packing-only draft blocks reservation before any write');
    await pack(0);
    reserveHold = hold();
    try {
      await load.click();
      await started(reserveHold);
      await pack(1);
    } finally { reserveHold.resume.resolve(); }
    await panel.getByText(/A shipment is already open/).waitFor();
    check(writes.length === 3 && !await loc('#counter-sender-name').inputValue(), 'New packing during reservation blocks both fill and claim');
    await pack(0);
    reserveHold = null;
    await load.click();
    await panel.waitFor({state:'hidden'});
    await started(readHold);
    await tab.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    readHold.resume.resolve();
    await loc('#ss3-kiosk-badge[hidden]').waitFor({state:'attached'});
    check((await loc('#counter-sender-name').inputValue()) === second.sender.name &&
      writes.filter(s=>s.endsWith('/claim')).length === 1 && (await loc('#ss3-kiosk-badge').textContent()) === '0',
      'A clean transfer fills once and updates the count even after closing the line');

    step = 'Clear the customer list on lock';
    readHold = null;
    showSign = true;
    entries = [first, second];
    await openQueue();
    const print = btn('Print Counter QR Sign');
    await print.focus();
    await poll();
    check(await focused(print) && !await print.isDisabled(), 'Unchanged sign data keeps keyboard focus through refresh');
    await btn('Clear ticket C07').click();
    await tab.evaluate(()=>{
      document.body.dataset.staffEntryRequired='true';
      document.dispatchEvent(new CustomEvent('shipsimple:staff-entry'));
    });
    await panel.waitFor({state:'hidden'});
    check(!await panel.locator('.kq-row').count() && !(await panel.textContent()).includes('Taylor Patel'), 'Staff lock removes waiting customers and pending confirmations');
    check(!errors.length && !blocked.length, 'No browser errors or external requests');
    page.context().__lazyA04Result = {checks, passed: checks.length, failed: 0, errors, blocked};
  } catch (error) {
    await shot('error').catch(() => {});
    page.context().__lazyA04Result = {checks, passed: checks.length, failed: 1, errors, blocked, step, error: error.stack};
    throw error;
  } finally {
    readHold?.resume.resolve();
    deleteHold?.resume.resolve();
    reserveHold?.resume.resolve();
    await context.close();
  }
}
