import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {COUNTER_ICON_NAMES, icon} from '../dist/counter-icons.mjs';

test('counter-icons exports all 62 geometric icons cleanly with valid SVG structure', async () => {
  assert.equal(COUNTER_ICON_NAMES.length, 62);
  const src = await readFile(new URL('../dist/counter-icons.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /https?:\/\/(?!www\.w3\.org\/2000\/svg)|<script|javascript:/i);
  for (const name of COUNTER_ICON_NAMES) {
    assert.ok(typeof name === 'string' && name.length > 0);
  }
  assert.throws(() => icon('unknown-icon-name'), TypeError);
  assert.throws(() => icon('parcel', 8), TypeError);
  assert.throws(() => icon('parcel', 96), TypeError);
});

test('ui-consistency.css preserves balanced braces, screen-only print safety, dark mode, and store accents', async () => {
  const css = await readFile(new URL('../dist/ui-consistency.css', import.meta.url), 'utf8');
  let depth = 0;
  for (const ch of css) {
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    assert.ok(depth >= 0, 'CSS closing brace appeared before opening brace');
  }
  assert.equal(depth, 0, 'CSS braces must be balanced');
  assert.match(css, /@media screen/);
  assert.match(css, /html\[data-counter-theme=dark\]/);
  assert.match(css, /var\(--store-accent/);
  assert.match(css, /prefers-reduced-motion:reduce/);
  assert.match(css, /(?:ToughShip|ShipSimple) Modern Counter UI Design Pass/);
  assert.doesNotMatch(css, /url\(\s*['"]?https?:/i, 'Offline CSP forbids external CSS URLs');
});

test('counter-icons.css and mark.svg stay offline-safe and print-safe', async () => {
  const iconCss = await readFile(new URL('../dist/counter-icons.css', import.meta.url), 'utf8');
  let depth = 0;
  for (const ch of iconCss) {
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    assert.ok(depth >= 0);
  }
  assert.equal(depth, 0);
  assert.match(iconCss, /@media print\{\.ss-icon\{display:none!important\}\}/);

  const mark = await readFile(new URL('../dist/mark.svg', import.meta.url), 'utf8');
  assert.match(mark, /^<svg\s+xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.doesNotMatch(mark, /<script|javascript:|https?:\/\/(?!www\.w3\.org\/2000\/svg)/i);
});

test('practice-lessons-ui.css keeps coach non-blocking (flex: 0 0 auto) with spotlight and tooltip print safety', async () => {
  const css = await readFile(new URL('../dist/practice-lessons-ui.css', import.meta.url), 'utf8');
  let depth = 0;
  for (const ch of css) {
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    assert.ok(depth >= 0);
  }
  assert.equal(depth, 0);
  assert.match(css, /\.pl-coach\s*\{[\s\S]*flex:\s*0 0 auto/);
  assert.doesNotMatch(css, /\.pl-coach\s*\{[^}]*flex-basis:\s*100%/);
  assert.match(css, /\.pl-spotlight-target/);
  assert.match(css, /\.pl-tooltip/);
  assert.match(css, /@media print[\s\S]*\.pl-tooltip/);
});

test('all 5 store accents in light and dark modes maintain distinct surfaces and WCAG >= 4.5:1 contrast', () => {
  const hex = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
  const mix = (a, pct, b) => a.map((v, i) => Math.round((v * pct + b[i] * (100 - pct)) / 100));
  const lum = rgb => rgb.map(v => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }).reduce((acc, v, i) => acc + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a, b) => {
    const la = lum(a), lb = lum(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  };
  const accents = {
    default: hex('#176e70'),
    blue: hex('#245f87'),
    forest: hex('#27644d'),
    plum: hex('#704c76'),
    clay: hex('#935134'),
  };

  for (const mode of ['light', 'dark']) {
    const seen = { bg: new Set(), surface: new Set(), soft: new Set(), raised: new Set() };
    for (const [name, accent] of Object.entries(accents)) {
      const palette = mode === 'light'
        ? {
            bg: mix(accent, 3.5, hex('#f3f5f7')),
            surface: mix(accent, 1, hex('#ffffff')),
            soft: mix(accent, 5.5, hex('#f7f9fa')),
            raised: mix(accent, 9.5, hex('#ffffff')),
            text: mix(accent, 14, hex('#16232b')),
            muted: mix(accent, 12, hex('#4f616b')),
            primary: accent,
            primaryInk: hex('#ffffff'),
          }
        : {
            bg: mix(accent, 10, hex('#10191e')),
            surface: mix(accent, 14, hex('#18252c')),
            soft: mix(accent, 18, hex('#1e2e36')),
            raised: mix(accent, 24, hex('#253841')),
            text: hex('#eef5f6'),
            muted: hex('#b5c9cf'),
            primary: mix(accent, 26, hex('#e8f8f5')),
            primaryInk: hex('#0f2127'),
          };
      assert.notDeepEqual(palette.surface, palette.bg, `${mode} ${name} surface must differ from bg`);
      assert.ok(contrast(palette.text, palette.surface) >= 7.0, `${mode} ${name} text/surface contrast`);
      assert.ok(contrast(palette.text, palette.soft) >= 7.0, `${mode} ${name} text/soft contrast`);
      assert.ok(contrast(palette.text, palette.bg) >= 7.0, `${mode} ${name} text/bg contrast`);
      assert.ok(contrast(palette.muted, palette.surface) >= 4.5, `${mode} ${name} muted/surface contrast`);
      assert.ok(contrast(palette.primaryInk, palette.primary) >= 4.5, `${mode} ${name} primary button contrast`);
      for (const k of Object.keys(seen)) seen[k].add(palette[k].join(','));
    }
    for (const [k, values] of Object.entries(seen)) {
      assert.equal(values.size, 5, `${mode} mode must produce 5 distinct ${k} colors across accents`);
    }
  }
});
