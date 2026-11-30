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
  assert.match(css, /:root[\s\S]*background:\s*#ffffff\s*!important/);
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

test('Printable document sheet styles are NOT trapped inside @media screen and hide dialog ::backdrop when printing', () => {
  const checks = [
    { file: 'dist/shipment-hub-ui.css', marker: '.nx-ms-head', dialog: '#nx-manifest-dialog' },
    { file: 'dist/counter-tools-251.css', marker: '.qs-head', dialog: '#quote-sheet-dialog' },
    { file: 'dist/customs-invoice-ui.css', marker: '.ci-inv-head', dialog: '#customs-invoice-dialog' },
    { file: 'dist/freight-crating-ui.css', marker: '.fc-doc-head', dialog: '#freight-crating-dialog' },
    { file: 'dist/z-report-ui.css', marker: '.zr-doc-head', dialog: '#z-report-dialog' }
  ];

  for (const { file, marker, dialog } of checks) {
    const css = readFileSync(path.join(root, file), 'utf8');
    // Extract everything inside @media screen { ... } using brace depth tracking
    const screenIdx = css.indexOf('@media screen');
    assert.ok(screenIdx >= 0, `${file} should have a @media screen block`);
    const openBrace = css.indexOf('{', screenIdx);
    let depth = 0;
    let closeBrace = -1;
    for (let i = openBrace; i < css.length; i++) {
      if (css[i] === '{') depth++;
      else if (css[i] === '}') {
        depth--;
        if (depth === 0) { closeBrace = i; break; }
      }
    }
    assert.ok(closeBrace > openBrace, `${file} should have balanced @media screen block`);
    const screenBlock = css.slice(openBrace + 1, closeBrace);
    const outsideScreen = css.slice(closeBrace + 1);
    assert.equal(screenBlock.includes(marker), false, `${file}: ${marker} must NOT be trapped inside @media screen`);
    assert.equal(outsideScreen.includes(marker), true, `${file}: ${marker} must be styled outside @media screen so it applies to print`);
    assert.ok(css.includes(`${dialog}::backdrop`), `${file}: ${dialog} must hide ::backdrop in @media print`);
  }
});
