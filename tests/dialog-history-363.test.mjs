import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createNavigationHistory, HOME_SCREEN} from '../dist/dialog-history-core.mjs';
import {counterDialogOpeners} from '../dist/counter-navigation.mjs';

test('3.6.3 Dialog history tracks Customers -> Customer Messages and navigates back cleanly without loops', () => {
  const nav = createNavigationHistory();

  // 1. Open Customers, invoices & services from Ship Counter
  assert.equal(nav.recordOpen('ca-dialog', 'Customers, invoices & services'), true);
  assert.deepEqual(nav.previous(), HOME_SCREEN);

  // 2. Click Customer messages (which closes ca-dialog, then opens notifications-dialog)
  nav.recordClose('ca-dialog');
  assert.equal(nav.recordOpen('notifications-dialog', 'Customer messages'), true);
  assert.deepEqual(nav.previous(), { id: 'ca-dialog', label: 'Customers, invoices & services' });
  assert.deepEqual(nav.trail(3), [
    HOME_SCREEN,
    { id: 'ca-dialog', label: 'Customers, invoices & services' },
  ]);

  // 3. Click "Back to Customers, invoices & services"
  const backTarget = nav.popForBack();
  assert.deepEqual(backTarget, { id: 'ca-dialog', label: 'Customers, invoices & services' });
  // Closing notifications-dialog after popForBack must NOT re-push it
  nav.recordClose('notifications-dialog');
  // Re-opening ca-dialog from Back restores current = ca-dialog with previous = Ship Counter
  nav.recordOpen('ca-dialog', 'Customers, invoices & services', { fromBack: true });
  assert.deepEqual(nav.previous(), HOME_SCREEN);
  assert.equal(nav.depth(), 1);
});

test('3.6.3 Multi-step chain (Store Setup -> Labels & tools -> Make a store label) unwinds step-by-step and ignores transient dialogs', () => {
  const nav = createNavigationHistory();

  nav.recordOpen('manager-dialog', 'Store Setup & Settings');
  // Opening Quick Jump or Staff PIN dialog must not pollute history
  assert.equal(nav.recordOpen('command-palette-dialog', 'Quick Jump'), false);
  assert.equal(nav.recordOpen('staff-entry-dialog', 'Sign in'), false);

  nav.recordClose('manager-dialog');
  nav.recordOpen('cu-dialog', 'Labels & tools');
  assert.deepEqual(nav.previous(), { id: 'manager-dialog', label: 'Store Setup & Settings' });

  nav.recordClose('cu-dialog');
  nav.recordOpen('ld-dialog', 'Make a Store Label');
  assert.deepEqual(nav.previous(), { id: 'cu-dialog', label: 'Labels & tools' });

  // Back #1 -> Labels & tools
  assert.deepEqual(nav.popForBack(), { id: 'cu-dialog', label: 'Labels & tools' });
  nav.recordClose('ld-dialog');
  nav.recordOpen('cu-dialog', 'Labels & tools', { fromBack: true });
  assert.deepEqual(nav.previous(), { id: 'manager-dialog', label: 'Store Setup & Settings' });

  // Back #2 -> Store Setup & Settings
  assert.deepEqual(nav.popForBack(), { id: 'manager-dialog', label: 'Store Setup & Settings' });
  nav.recordClose('cu-dialog');
  nav.recordOpen('manager-dialog', 'Store Setup & Settings', { fromBack: true });
  assert.deepEqual(nav.previous(), HOME_SCREEN);

  // Employee switch clears trail completely
  nav.clear();
  assert.equal(nav.previous(), null);
  assert.equal(nav.depth(), 0);
});

test('3.6.3 dialog-history-ui.css stays balanced, offline-safe, and print-safe', async () => {
  const css = await readFile(new URL('../dist/dialog-history-ui.css', import.meta.url), 'utf8');
  const opens = (css.match(/\{/g) || []).length;
  const closes = (css.match(/\}/g) || []).length;
  assert.equal(opens, closes, 'Unbalanced braces in dialog-history-ui.css');
  assert.ok(css.includes('@media screen'), 'dialog-history-ui.css should wrap screen styles in @media screen');
  assert.ok(css.includes('@media print'), 'dialog-history-ui.css should hide back bar when printing');
  assert.ok(!/https?:\/\//i.test(css), 'dialog-history-ui.css must stay offline-safe');

});

test('Back reopens each counter task through its matching action, including legacy dialog IDs', () => {
  const destinations = {
    openCustomers: ['ca-dialog'],
    openCustomerMessages: ['notifications-dialog'],
    openUtilities: ['cu-dialog'],
    openOwnerSettings: ['manager-dialog'],
    openRegister: ['register-dialog'],
    openMailboxes: ['ms-dialog'],
    openClosingChecklist: ['closing-checklist-dialog'],
    openShreddingScale: ['shredding-scale-dialog'],
    openMailExtras: ['me-dialog','mail-services-extras-dialog'],
    openPostageBalance: ['pb-dialog','postage-balance-dialog'],
    openImportedLabels: ['il-dialog','imported-labels-dialog'],
    openCustomerImport: ['ci-dialog','customer-import-dialog'],
    openReports: ['reports-hub-dialog'],
    openShipmentReports: ['reports-dialog']
  };
  const actions = Object.fromEntries(Object.keys(destinations).map(name => [name, () => name]));
  const openers = counterDialogOpeners(actions);
  for (const [name, ids] of Object.entries(destinations)) {
    for (const id of ids) assert.equal(openers[id](), name, id);
  }
});
