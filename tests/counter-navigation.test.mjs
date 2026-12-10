import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {counterBrowserProbe, createCounterNavigation} from '../scripts/qa/counter-navigation.mjs';

function testPage() {
  const events = [];
  const page = {
    keyboard: {press: async key => events.push(['key', key])},
    locator(selector) {
      return {
        isVisible: async () => false,
        click: async () => { events.push(['click', selector]); },
        waitFor: async ({state}) => { events.push(['wait', selector, state]); },
        getByRole: (role, {name}) => ({
          click: async () => { events.push(['clickRole', selector, role, name.source]); }
        })
      };
    }
  };
  return {page, events};
}

test('the CLI probe is one safe argument and its helpers use the chosen register', async () => {
  assert.doesNotMatch(counterBrowserProbe, /[\x00-\x1f\x7f]/);
  const owner = testPage(), other = testPage();
  const context = {browser: () => ({version: () => 'fixture-version'})};
  const probe = runInNewContext('(' + counterBrowserProbe + ')');
  assert.equal((await probe({...owner.page, context: () => context})).version, 'fixture-version');
  await context.counterNavigation.open(other.page, 'register');
  assert.deepEqual(owner.events, []);
  assert.deepEqual(other.events, [
    ['click', '#ss3-workspace-dock [data-ss3-workspace="register"]'],
    ['wait', '#register-dialog[open]:not([aria-busy="true"])', 'visible']
  ]);
});

test('menu and palette workflows use visible controls and explicitly select the target', async () => {
  const nav = createCounterNavigation(), {page, events} = testPage();
  await nav.open(page, 'reports');
  assert.deepEqual(events.splice(0), [
    ['click', '#ss3-more-tools-trigger'], ['clickRole','#ss3-more-menu','menuitem','Sales reports'],
    ['wait', '#reports-hub-dialog[open]:not([aria-busy="true"])', 'visible']
  ]);
  await nav.open(page, 'stocktake', {waitForReady: false});
  assert.deepEqual(events.splice(0), [
    ['key','Control+k'], ['click','#cmd-palette-list [data-cmd-id="stocktake"]'],
    ['wait','#command-palette-dialog','hidden']
  ]);
  await assert.rejects(nav.open(page, 'unlisted'), /Unknown counter workspace/);
  assert.deepEqual(events, []);
});
