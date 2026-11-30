import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {COUNTER_ICON_NAMES} from '../dist/counter-icons.mjs';
import {renderPackingBenchSlipHtml} from '../dist/packing-slip-core.mjs';
import {renderConsolidatedDropoffReceiptHtml} from '../dist/batch-dropoff-core.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Every icon() and iconName reference across all dist/*.mjs modules uses a valid exported counter icon', () => {
  const valid = new Set(COUNTER_ICON_NAMES);
  const distDir = path.join(root, 'dist');
  const invalid = [];

  for (const file of readdirSync(distDir)) {
    if (!file.endsWith('.mjs')) continue;
    const text = readFileSync(path.join(distDir, file), 'utf8');
    for (const match of text.matchAll(/(?:icon\(|iconName\s*:\s*)['"]([a-z0-9_-]+)['"]/g)) {
      const name = match[1];
      if (!valid.has(name)) {
        invalid.push(`${file}: "${name}"`);
      }
    }
  }

  assert.deepEqual(invalid, [], `Invalid icon names found: ${invalid.join(', ')}`);
});

test('Unified print-documents.css is linked from index.html, balanced, offline-safe, and covers all core printouts', () => {
  const html = readFileSync(path.join(root, 'dist', 'index.html'), 'utf8');
  assert.ok(html.includes('./print-documents.css'), 'index.html must link print-documents.css');

  const css = readFileSync(path.join(root, 'dist', 'print-documents.css'), 'utf8');
  let depth = 0;
  for (const ch of css) {
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    assert.ok(depth >= 0, 'Unbalanced closing brace in print-documents.css');
  }
  assert.equal(depth, 0, 'Unbalanced braces in print-documents.css');
  assert.match(css, /@media print/);
  assert.match(css, /table-header-group/);
  assert.match(css, /@page shipsimpleDocument/);
  assert.match(css, /@page shipsimpleThermal80/);
  assert.doesNotMatch(css, /url\(\s*['"]?https?:/i, 'Print CSS must remain offline CSP safe');
});

test('Upgraded Packing Bench Work Slip and Batch Drop-Off Receipt include professional headers, checklist, and sign-off fields', () => {
  const slip = renderPackingBenchSlipHtml({
    businessName: 'Maple & Main Shipping',
    recipient: { name: 'Alex Morgan', city: 'Seattle', state: 'WA', postalCode: '98101' },
    packages: [{ length: 16, width: 12, height: 12, weightLb: 4 }],
    packingLines: [{ quantity: 2, name: 'Bubble wrap roll' }]
  });
  assert.ok(slip.includes('class="banner"'));
  assert.ok(slip.includes('Packed by:'));
  assert.ok(slip.includes('Final Wt:'));

  const dropoff = renderConsolidatedDropoffReceiptHtml({
    businessName: 'Maple & Main Shipping',
    businessAddress: '100 Example Way, Modesto, CA 95354',
    records: [{ carrier: 'ups', trackingNumbers: ['1Z999AA10123456784'] }]
  });
  assert.ok(dropoff.includes('Prepaid Drop-Off Custody Receipt'));
  assert.ok(dropoff.includes('1Z999AA10123456784'));
  assert.ok(dropoff.includes('class="badge"'));
});
