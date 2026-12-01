import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {computeNextCounterStep, EVERYDAY_SCENARIOS} from '../dist/easy-mode-core.mjs';
import {COUNTER_ICON_NAMES} from '../dist/counter-icons.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('3.3 Live Next-Step Counter Coach guides a brand-new clerk sequentially through Steps 1 to 4', () => {
  const s1 = computeNextCounterStep({});
  assert.equal(s1.step, 1);
  assert.equal(s1.focusId, 'counter-sender-name');

  const s1b = computeNextCounterStep({senderName: 'Jordan'});
  assert.equal(s1b.step, 1);
  assert.equal(s1b.focusId, 'destination');

  const s2a = computeNextCounterStep({senderName: 'Jordan', destinationPostal: '98101'});
  assert.equal(s2a.step, 2);
  assert.equal(s2a.focusId, 'weightLb');

  const s2b = computeNextCounterStep({senderName: 'Jordan', destinationPostal: '98101', weightLb: 4});
  assert.equal(s2b.step, 2);
  assert.equal(s2b.focusId, 'length');

  const s3 = computeNextCounterStep({senderName: 'Jordan', destinationPostal: '98101', weightLb: 4, length: 12, width: 10, height: 8});
  assert.equal(s3.step, 3);
  assert.equal(s3.action, 'prices');

  const s4 = computeNextCounterStep({senderName: 'Jordan', destinationPostal: '98101', weightLb: 4, length: 12, width: 10, height: 8, hasSelectedQuote: true});
  assert.equal(s4.step, 3);
  assert.equal(s4.totalSteps, 3);
  assert.equal(s4.action, 'register');
});

test('3.3 Plain-English How-Do-I scenarios use valid icons and 3.3 Easy Mode CSS stays balanced & print-safe', () => {
  const validIcons = new Set(COUNTER_ICON_NAMES);
  assert.ok(EVERYDAY_SCENARIOS.length >= 6);
  for (const sc of EVERYDAY_SCENARIOS) {
    assert.ok(sc.title && sc.summary && sc.actionLabel && sc.actionKey);
    assert.ok(validIcons.has(sc.iconName), `Invalid iconName in EVERYDAY_SCENARIOS: ${sc.iconName}`);
  }

  for (const rel of ['dist/easy-mode-ui.css', 'dist/counter-shell-300.css']) {
    const css = readFileSync(path.join(root, rel), 'utf8');
    let depth = 0;
    for (const ch of css) {
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
      assert.ok(depth >= 0, `Unbalanced closing brace in ${rel}`);
    }
    assert.equal(depth, 0, `Unbalanced braces in ${rel}`);
    assert.ok(css.includes('@media print'), `${rel} must hide screen chrome during print`);
    assert.doesNotMatch(css, /url\(\s*['"]?https?:/i, `${rel} must remain offline CSP safe`);
  }
});
