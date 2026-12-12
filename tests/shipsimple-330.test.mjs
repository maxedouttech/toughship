import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {computeNextCounterStep, EVERYDAY_SCENARIOS} from '../dist/easy-mode-core.mjs';
import {COUNTER_ICON_NAMES} from '../dist/counter-icons.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Easy Mode follows the visible step, every box and the actual payment selection', () => {
  const guide = computeNextCounterStep;
  const missingAddress = { id: 'counter-recipient-phone', message: 'Enter the recipient’s phone number.' };
  const addresses = guide({step: 1, missingAddress, destinationPostal: '98101', hasSelectedQuote: true});
  assert.equal(addresses.step, 1);
  assert.equal(addresses.focusId, missingAddress.id);
  assert.equal(addresses.instruction, missingAddress.message);
  assert.equal(guide({step: 1}).action, 'boxes');
  const box = {weightLb: 0, weightOz: 4, length: 2, width: 5, height: 9};
  const second = extra => guide({step: 2, boxes: [box, extra]});
  assert.equal(second({}).focusId, 'packages.1.weightLb');
  for (const key of ['length', 'width', 'height']) {
    assert.equal(second({...box, [key]: ''}).focusId, 'packages.1.' + key);
  }
  assert.equal(second(box).action, 'prices');
  assert.equal(guide({step: 2, boxes: [box], automatic: true}).ctaLabel, 'Find prices');
  assert.equal(guide({step: 3}).action, 'compare');
  const payment = guide({step: 3, hasSelectedQuote: true});
  assert.equal(payment.step, 3);
  assert.equal(payment.totalSteps, 3);
  assert.equal(payment.action, 'payment');
  assert.match(EVERYDAY_SCENARIOS.find(item => item.id === 'retail').summary, /does not record cash/);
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
