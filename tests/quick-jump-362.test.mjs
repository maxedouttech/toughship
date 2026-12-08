import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {scoreCommand} from '../dist/command-palette-ui.mjs';

test('cashiers can find the register by its search terms after its display wording changes', () => {
  const register = {id:'register', keywords:'cash cart sale', label:'Open Register POS'};
  const reports = {id:'reports', keywords:'history sales reports', label:'Reports'};
  for (const label of [register.label, 'Ring up a customer']) {
    for (const query of ['cash', 'cart']) {
      assert.ok(scoreCommand({...register, label}, query) > scoreCommand(reports, query), query);
    }
  }
});

test('scoreCommand matches hyphenated, spaced, and compound queries including kiosk mode', () => {
  const kioskLan = {
    id: 'kiosk-lan-switch',
    group: 'Kiosk, Screens & Mode Switches',
    label: 'Toggle Phone Wi-Fi Kiosk Mode Switch',
    subtitle: 'Turn isolated store Wi-Fi QR check-in ON or OFF for customer phones',
    keywords: 'kiosk kiosk mode switch toggle phone wifi wi fi lan qr enable disable turn on turn off',
  };
  const windowSwitch = {
    id: 'window-mode-switch',
    group: 'Kiosk, Screens & Mode Switches',
    label: 'Switch Window Mode (Full Screen / Popups)',
    subtitle: 'Switch between full-screen kiosk workspace layout and floating popup dialogs',
    keywords: 'kiosk mode full screen fullscreen fullframe window popup layout mode switch toggle',
  };
  const notary = {
    id: 'notary-shredding',
    group: 'Everyday Counter',
    label: 'Notary, Shredding & Quick Services',
    subtitle: '1-tap notary signatures, passport photos, fax, copies, scans & shredding',
    keywords: 'notary shred shredding passport photo fax scan copy quick services scale stamp fee',
  };

  assert.ok(scoreCommand(kioskLan, 'kiosk') >= 4);
  assert.ok(scoreCommand(kioskLan, 'kiosk mode') >= 4);
  assert.ok(scoreCommand(kioskLan, 'kiosk-mode') >= 4);
  assert.ok(scoreCommand(kioskLan, 'wifi qr') >= 2);
  assert.ok(scoreCommand(kioskLan, 'wi-fi') >= 2);
  assert.ok(scoreCommand(windowSwitch, 'kiosk') >= 2);
  assert.ok(scoreCommand(windowSwitch, 'fullscreen') >= 2);
  assert.ok(scoreCommand(windowSwitch, 'full screen') >= 4);
  assert.ok(scoreCommand(notary, 'notary') === 5);
  assert.ok(scoreCommand(notary, 'passport photo') >= 2);
  assert.equal(scoreCommand(notary, 'kiosk'), 0);
});

test('counter.mjs wires all Quick Jump callbacks cleanly', async () => {
  const counterSrc = await readFile(new URL('../dist/counter.mjs', import.meta.url), 'utf8');
  for (const prop of [
    'openKioskQueue',
    'openKioskTablet',
    'toggleKioskLan',
    'printKioskQrSign',
    'isKioskLanEnabled',
    'openShreddingScale',
    'openClosingChecklist',
    'openEasyPostServices',
    'toggleFullFrame',
    'isFullFrame',
    'toggleEasyMode',
    'isEasyMode',
  ]) {
    assert.ok(counterSrc.includes(`${prop}:`), `counter.mjs missing initCommandPalette prop: ${prop}`);
  }
});
