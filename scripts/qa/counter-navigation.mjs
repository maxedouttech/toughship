// The Playwright CLI evaluates each flow as a standalone function. Keep this
// factory self-contained so the existing browser probe can make it available
// on the test context, without modifying the page under test. A flow passes
// the target page explicitly, including when it belongs to another register.
export function createCounterNavigation() {
  const dock = {
    register: 'register-dialog',
    dropoffs: 'returns-dialog',
    hub: 'shipment-hub-dialog',
    mailboxes: 'ms-dialog'
  };
  const menu = {
    inventory: {name: /Retail Items, Photos/, dialog: 'retail-inventory-dialog'},
    reports: {name: /Sales reports/, dialog: 'reports-hub-dialog'}
  };
  const commands = {
    history: 'history-dialog',
    customers: 'ca-dialog',
    stocktake: 'stocktake-dialog',
    settings: 'manager-dialog',
    'staff-clock': 'staff-dialog',
    'find-anything': 'find-anything-dialog',
    devices: 'device-check-dialog',
    'postage-prices': 'postage-prices-dialog',
    'setup-guide': 'setup-guide-dialog',
    'packages-board': 'package-board-dialog',
    pickup: 'package-board-dialog',
    utilities: 'cu-dialog'
  };

  function dockButton(page, task) {
    if (!Object.hasOwn(dock, task)) throw new Error('Unknown counter tab: ' + task);
    return page.locator('#ss3-workspace-dock [data-ss3-workspace="' + task + '"]');
  }

  async function open(page, task, {waitForReady = true} = {}) {
    let dialog;
    if (Object.hasOwn(dock, task)) {
      dialog = dock[task];
      await dockButton(page, task).click();
    } else if (Object.hasOwn(menu, task)) {
      const {name, dialog: id} = menu[task];
      dialog = id;
      const more = page.locator('#ss3-more-menu');
      if (!await more.isVisible()) await page.locator('#ss3-more-tools-trigger').click();
      await more.getByRole('menuitem', {name}).click();
    } else if (Object.hasOwn(commands, task)) {
      dialog = commands[task];
      await page.keyboard.press('Control+k');
      await page.locator('#cmd-palette-list [data-cmd-id="' + task + '"]').click();
      await page.locator('#command-palette-dialog').waitFor({state: 'hidden'});
    } else {
      throw new Error('Unknown counter workspace: ' + task);
    }
    /* Controlled tests can deliberately hold the first request in flight. */
    if (waitForReady) {
      await page.locator('#' + dialog + '[open]:not([aria-busy="true"])').waitFor({state: 'visible'});
    }
  }
  return Object.freeze({dockButton, open});
}

// The storage-safe CLI requires a single-line argument. Run once per
// browser session, never in the application's window.
export const counterBrowserProbe = `async page => {
  page.context().counterNavigation = (${createCounterNavigation})();
  return {version: page.context().browser().version()};
}`.replace(/[\r\n]+\s*/g, ' ');
