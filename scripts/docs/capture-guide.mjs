// Run from the checkout with runtime/node.exe scripts/test-safety/launch.mjs scripts/docs/capture-guide.mjs.
// The screenshots are written to output/playwright/guide-current. Review before copying into docs/images.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {inspectQaToolchain} from '../qa/toolchain.mjs';
import {requireTestStorageScope} from '../../lib/test-storage-scope.mjs';
import {createShippingBrowserFixture, QA_PIN} from '../../tests/shipping-browser-server.mjs';
import {createRegisterStore} from '../../lib/register-store.mjs';
import {createStaffStore} from '../../lib/staff-store.mjs';
import {createStaffService} from '../../lib/staff.mjs';
import {createStore} from '../../lib/store.mjs';
import {createSecurity} from '../../lib/security.mjs';
import {createApi} from '../../lib/api.mjs';
import {createAppServer} from '../../server.mjs';

const scope = requireTestStorageScope();
const out = path.resolve('output/playwright/guide-current');
await mkdir(out, {recursive: true});
const toolchain = await inspectQaToolchain();
process.env.PLAYWRIGHT_BROWSERS_PATH = fileURLToPath(
  new URL('../../tools/qa/.cache/browsers', import.meta.url)
);
const {chromium} = await import('../../tools/qa/node_modules/playwright/index.mjs');
const fixture = await createShippingBrowserFixture({log() {}});
const businessName = 'Maple & Main Shipping';
const store = await createStore({directory: path.join(scope.root, 'training-counter')});
await store.update((data) => {
  Object.assign(data, fixture.store.read());
  data.settings.businessName = businessName;
  data.settings.origin = {
    ...data.settings.origin,
    contact: {
      name: 'Jamie Morgan',
      company: businessName,
      phone: '2095550101',
      email: 'counter@example.test',
    },
  };
  data.carriers = {};
});
const register = await createRegisterStore({memory: true, business: () => store.read().settings});
await register.configure({
  requestId: randomUUID(),
  expectedRevision: 0,
  taxRules: {
    products: {percent: '8.00'},
    packing: {percent: '8.00'},
    postage: {exempt: true},
    services: {exempt: true},
  },
});
const staffStore = await createStaffStore({memory: true});
const staff = createStaffService(staffStore, {identityRequired: true});
const person = await staff.savePerson(
  {managerUnlocked: true},
  {requestId: randomUUID(), name: 'Jamie Morgan', role: 'supervisor', active: true, pin: '246810'}
);
await staff.configure(
  {managerUnlocked: true},
  {requestId: randomUUID(), expectedRevision: 0, enabled: true, autoLockMinutes: 30}
);
const fetchImpl = async () => {
  throw Error('Documentation runs offline');
};
const security = createSecurity({store});
const api = createApi({
  requireStaffIdentity: true,
  store,
  security,
  registerStore: register,
  staffStore,
  shipmentStore: fixture.shipmentStore,
  printer: fixture.printer,
  adapters: fixture.adapters,
  shippingAdapters: fixture.shippingAdapters,
  fetchImpl,
});
const server = await createAppServer({store, security, fetchImpl, apiHandler: api});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
let browser;
try {
  browser = await chromium.launch({executablePath: toolchain.executable, headless: true});
  const context = await browser.newContext({
    viewport: {width: 1440, height: 900},
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    colorScheme: 'light',
  });
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.origin === origin || ['data:', 'blob:'].includes(url.protocol)
      ? route.continue()
      : route.abort();
  });
  const p = await context.newPage();
  p.setDefaultTimeout(8000);
  const shot = async (page, file, surface = page) => {
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    await surface.screenshot({path: path.join(out, file + '.png'), animations: 'disabled', caret: 'hide'});
    console.log(file);
  };
  const command = async (id) => {
    await p.keyboard.press('Control+k');
    await p.locator('#cmd-palette-list [data-cmd-id="' + id + '"]').click();
    await p.locator('#command-palette-dialog').waitFor({state: 'hidden'});
  };
  const home = async () => {
    await p.goto(origin);
    await p.locator('#ss3-workspace-dock').waitFor();
    await p.locator('#staff-entry-dialog').waitFor({state: 'hidden'});
    await p.locator('#ss3-more-tools-trigger').waitFor();
  };
  await p.goto(origin);
  await p.locator('#staff-entry-person').selectOption(person.id);
  await p.locator('#staff-entry-pin').fill('246810');
  await p.locator('#staff-entry-submit').click();
  await p.locator('#staff-entry-dialog').waitFor({state: 'hidden'});
  await p.evaluate(async (pin) => {
    const {api, refreshConnectedState} = await import('/connected.mjs');
    await api('/api/unlock', {pin}, 'POST');
    const guide = await api('/api/setup-guide/status', undefined, 'GET');
    if (!guide.completed)
      await api(
        '/api/setup-guide/progress',
        {
          requestId: crypto.randomUUID(),
          expectedRevision: guide.revision,
          currentStep: 'finish',
          shippingChoice: 'websites',
          completed: true,
          deferred: false,
        },
        'POST'
      );
    const options = [
      ['Packing tape', 349],
      ['Small shipping box', 399],
      ['Padded mailer', 249],
      ['Bubble wrap roll', 599],
      ['Permanent marker', 229],
      ['Gift mailer', 329],
    ];
    const items = options.map(([name, unitPriceCents], i) => ({
      id: crypto.randomUUID(),
      name,
      unitPriceCents,
      barcode: 'DEMO-' + i,
      category: 'products',
      active: true,
      trackStock: true,
      stockQuantity: 25,
    }));
    await api('/api/register/catalog', {requestId: crypto.randomUUID(), expectedRevision: 0, items}, 'POST');
    const staff = 'Jamie Morgan';
    const boxes = [];
    for (const [number, size] of [
      ['101', 'Small'],
      ['102', 'Small'],
      ['103', 'Small'],
      ['104', 'Small'],
      ['201', 'Medium'],
      ['202', 'Medium'],
    ]) {
      const result = await api('/api/mail-services/mailboxes', {staff, number, size, active: true}, 'POST');
      boxes.push(result.mailbox);
    }
    const {ratePlan} = await api(
      '/api/mail-services/rate-plans',
      {
        staff,
        name: 'Small mailbox monthly',
        size: 'Small',
        periodUnit: 'months',
        periodCount: 1,
        amountCents: 1800,
        enabled: true,
      },
      'POST'
    );
    await api(
      '/api/mail-services/rate-plans',
      {
        staff,
        name: 'Medium mailbox monthly',
        size: 'Medium',
        periodUnit: 'months',
        periodCount: 1,
        amountCents: 2400,
        enabled: true,
      },
      'POST'
    );
    const customer = {
      name: 'Avery Quinn',
      phone: '2095550119',
      email: 'avery@example.test',
      address: '36 Example Lane, Modesto CA 95354',
    };
    await api(
      '/api/mail-services/leases',
      {
        requestId: crypto.randomUUID(),
        staff,
        mailboxId: boxes[0].id,
        ratePlanId: ratePlan.id,
        startDate: new Date().toISOString().slice(0, 10),
        customer,
        occupants: [],
        authorizedPickup: [],
        authorizationConfirmed: true,
      },
      'POST'
    );
    await api(
      '/api/operations/returns',
      {
        requestKey: crypto.randomUUID(),
        retailer: 'amazon',
        carrier: 'ups',
        trackingNumbers: ['1Z999AA10123456931', '1Z999AA10123456932'],
        packageCount: 2,
        customerName: 'Riley Chen',
        returnLabelConfirmed: true,
      },
      'POST'
    );
    await refreshConnectedState({invalidateQuotes: false});
  }, QA_PIN);
  const arrival = await browser.newContext({viewport: {width: 1440, height: 900}, reducedMotion: 'reduce'});
  await arrival.route('**/*', (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort()
  );
  const welcome = await arrival.newPage();
  await welcome.goto(origin);
  await welcome.locator('#staff-entry-person').selectOption(person.id);
  await shot(welcome, '01-sign-in');
  await arrival.close();
  await home();
  // Keyboard users can reveal the skip link even when Windows disables animations.
  const skip = p.locator('a.skip');
  assert.equal(await skip.evaluate((link) => getComputedStyle(link).pointerEvents), 'none');
  await skip.focus();
  await p.keyboard.press('Tab');
  await p.keyboard.press('Shift+Tab');
  assert.ok(
    await skip.evaluate((link) => {
      const r = link.getBoundingClientRect();
      return (
        link === document.activeElement &&
        document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === link
      );
    })
  );
  await p.keyboard.press('Tab');
  await p.locator('#station-step-title').click();
  await shot(p, '02-ship-counter');

  // Use its customer form, actual queue and transfer button in sequence.
  // Open Local Tablet Screen shares the register browser's session. A separate phone uses the isolated Wi-Fi kiosk listener.
  const tablet = await browser.newContext({
    storageState: await context.storageState(),
    viewport: {width: 920, height: 820},
    colorScheme: 'light',
    recordVideo: {dir: out, size: {width: 920, height: 820}},
  });
  await tablet.route('**/*', (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort()
  );
  const kiosk = await tablet.newPage();
  const video = kiosk.video();
  await kiosk.goto(origin + '/kiosk.html');
  const sample = {
    senderName: 'Jordan Taylor',
    senderPhone: '2095550148',
    senderEmail: 'jordan@example.test',
    recipientName: 'Alex Morgan',
    recipientCompany: 'Northline Studio',
    street1: '400 Example Lane',
    street2: 'Suite 201',
    city: 'Seattle',
    state: 'WA',
    postalCode: '98101',
    contents: 'Two hardcover books',
    declaredValue: '45.00',
  };
  await kiosk.locator('#k-sender-name').waitFor();
  for (const [name, value] of Object.entries(sample)) {
    const field = kiosk.locator('#kiosk-form [name="' + name + '"]');
    await field.click();
    await field.pressSequentially(value, {delay: 24});
  }
  await kiosk.locator('#k-pref').selectOption('ground');
  await kiosk.evaluate(() => window.scrollTo(0, 0));
  await shot(kiosk, '15-kiosk-tablet');
  await kiosk.locator('#k-submit').scrollIntoViewIfNeeded();
  await shot(kiosk, '23-kiosk-service');
  await kiosk.locator('#k-submit').click();
  await kiosk.locator('#kiosk-success-card').waitFor();
  await kiosk.evaluate(() => window.scrollTo(0, 0));
  const ticket = await kiosk.locator('#kiosk-ticket-code').innerText();
  assert.match(ticket, /^K-\d{4}$/);
  await shot(kiosk, '24-kiosk-ticket');
  await kiosk.waitForTimeout(1500); // Leave the confirmed ticket on screen for the video.
  await tablet.close();
  await video.saveAs(path.join(out, 'kiosk-check-in.webm'));
  await video.delete();
  await p.locator('#ss3-kiosk-trigger').click();
  const line = p.locator('#kiosk-queue-dialog');
  await line.getByText(ticket, {exact: false}).first().waitFor();
  await shot(p, '14-walk-in-kiosk');
  await line.getByRole('button', {name: /Load into Ship Form/i}).click();
  await line.waitFor({state: 'hidden'});
  await p.waitForFunction(() => document.querySelector('#counter-recipient-name')?.value === 'Alex Morgan');
  assert.equal(await p.locator('#destinationStreet').inputValue(), sample.street1);
  assert.equal(await p.locator('#contents').inputValue(), sample.contents);
  await p
    .locator('#counter-recipient-name')
    .evaluate((el) => el.scrollIntoView({block: 'center', behavior: 'instant'}));
  await shot(p, '25-kiosk-loaded');

  await home();
  await p.locator('#ss3-more-tools-trigger').click();
  await p.locator('#ss3-more-menu').waitFor();
  await shot(p, '03-tools-and-setup');
  await p.keyboard.press('Escape');
  await p.keyboard.press('Control+k');
  await p.locator('#command-palette-dialog input').fill('kiosk');
  await shot(p, '04-quick-jump-kiosk');
  await p.keyboard.press('Escape');
  const dock = async (id, dialog) => {
    await home();
    await p.locator('#ss3-workspace-dock [data-ss3-workspace="' + id + '"]').click();
    await p.locator('#' + dialog + '[open]').waitFor();
  };
  await dock('register', 'register-dialog');
  const display = await context.newPage();
  await display.goto(origin + '/customer-display.html');
  const tape = p.getByRole('button', {name: /Packing tape/}).first();
  await tape.click();
  await p
    .getByRole('button', {name: /Padded mailer/})
    .first()
    .click();
  await display.getByText('Padded mailer', {exact: true}).waitFor();
  await display.locator('#display-sale:not([hidden])').waitFor();
  await shot(display, '16-customer-display');
  await display.close();
  await shot(p, '07-register-pos');
  await home();
  await command('notary-shredding');
  await p
    .getByRole('heading', {name: /Quick Counter Services|Notary/i})
    .first()
    .waitFor();
  await shot(p, '08-notary-quick-services');
  await dock('hub', 'shipment-hub-dialog');
  await p.locator('#shipment-hub-dialog tbody tr').filter({hasText: 'Riley Chen'}).first().click();
  await p.getByRole('heading', {name: 'Riley Chen'}).waitFor();
  await shot(p, '09-shipment-hub');
  await dock('dropoffs', 'returns-dialog');
  await shot(p, '10-dropoffs-returns');
  await dock('mailboxes', 'ms-dialog');
  await p.getByRole('heading', {name: 'Mailbox wall', exact: true}).waitFor();
  await p.locator('#ms-dialog').getByText('101', {exact: true}).first().waitFor();
  await shot(p, '11-mailboxes');
  await home();
  await command('customer-messages');
  await p.locator('dialog[open]').first().waitFor();
  await shot(p, '12-back-nav-customer-messages');
  await home();
  await command('closing-checklist');
  await p.locator('dialog[open]').first().waitFor();
  await shot(p, '13-closing-checklist');
  const settings = async (topic, task) => {
    await home();
    await command('settings');
    const back = p.locator('#settings-back');
    for (let n = 0; n < 3 && (await back.isVisible()); n++) await back.click();
    await p.locator('#settings-card-store').waitFor();
    if (topic) await p.locator('#settings-card-' + topic).click();
    if (task) await p.locator('#settings-task-' + task).click();
  };
  await settings();
  await shot(p, '17-store-settings-hub');
  await settings('shipping', 'automatic-shipping');
  await shot(p, '18-easypost-api-setup');
  await settings('items', 'stripe-terminal');
  await shot(p, '19-stripe-terminal-setup');
  await settings('items', 'square-terminal');
  await shot(p, '20-square-terminal-setup');
  await home();
  await command('printer-routing');
  await shot(p, '21-printer-routing');
  await home();
  await command('backups');
  const backupFolder = p.locator('#backup-config-folder');
  await backupFolder.fill('D:\\Store Backups');
  await backupFolder.blur();
  await shot(p, '22-backups-setup', p.locator('#backup-config'));
  await home();
  await p.locator('#station-step-3').click();
  await p.locator('#amount-ups').fill('12.00');
  await shot(p, '05-prices-and-payment');
  await p
    .getByRole('button', {name: /Add \/ Remove Services/i})
    .first()
    .click();
  await shot(p, '06-easypost-services');
} finally {
  await browser?.close();
  await api.close();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}
