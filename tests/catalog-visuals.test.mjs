import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {COUNTER_ICON_NAMES} from '../dist/counter-icons.mjs';
import {
  RETAIL_VISUAL_ICONS,
  RETAIL_VISUAL_COLORS,
  validateVisualPhotoDataUrl,
  smartDefaultVisualForName,
  resolveItemVisual,
  resolveCategoryVisual,
} from '../dist/catalog-visuals-core.mjs';
import {createCatalogVisualsStore} from '../lib/catalog-visuals.mjs';
import {getCachedCatalogVisuals, setCachedCatalogVisuals, loadCatalogVisuals} from '../dist/catalog-visuals-ui.mjs';

test('a shared catalog read cannot overwrite a newer refresh or a completed save', async () => {
  const pending = [];
  const read = () => new Promise(resolve => pending.push(resolve));
  const first = loadCatalogVisuals(read);
  const shared = loadCatalogVisuals(read);
  const latest = loadCatalogVisuals(read, {force: true});
  assert.equal(pending.length, 2);
  pending[1]({items:{box:{icon:'label'}}});
  const fresh = await latest;
  pending[0]({items:{}});
  assert.equal(await first, fresh);
  assert.equal(await shared, fresh);
  const stale = loadCatalogVisuals(read);
  const saved = setCachedCatalogVisuals({items:{box:{icon:'parcel'}}});
  pending[2]({items:{}});
  assert.equal(await stale, saved);
  assert.equal(getCachedCatalogVisuals(), saved);
});

test('a synchronous failure leaves the latest visuals usable and permits retry', async () => {
  const saved = setCachedCatalogVisuals({categories:{box:{color:'teal'}}});
  assert.equal(await loadCatalogVisuals(() => { throw Error('offline'); }), saved);
  assert.deepEqual((await loadCatalogVisuals(async () => ({categories:{}}))).categories, {});
});

// Minimal valid 1x1 PNG (67 bytes)
const VALID_PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const VALID_PNG_DATA_URL = `data:image/png;base64,${VALID_PNG_BASE64}`;

// Minimal valid JPEG magic bytes (SOI + APP0 + EOI, 16 bytes)
const VALID_JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0xff, 0xd9]);
const VALID_JPEG_DATA_URL = `data:image/jpeg;base64,${VALID_JPEG_BYTES.toString('base64')}`;

test('3.4 Every retail visual icon exists in COUNTER_ICON_NAMES and smart defaults distinguish everyday store items', () => {
  const validSet = new Set(COUNTER_ICON_NAMES);
  assert.ok(RETAIL_VISUAL_ICONS.length >= 16);
  for (const entry of RETAIL_VISUAL_ICONS) {
    assert.ok(validSet.has(entry.id), `Icon "${entry.id}" must exist in COUNTER_ICON_NAMES`);
  }
  assert.ok(RETAIL_VISUAL_COLORS.length >= 8);

  assert.deepEqual(smartDefaultVisualForName('Medium Box 12x10x8', 'products'), {icon: 'parcel', color: 'amber'});
  assert.deepEqual(smartDefaultVisualForName('Heavy Duty Packing Tape', 'products'), {icon: 'tape', color: 'orange'});
  assert.deepEqual(smartDefaultVisualForName('Bubble Wrap Roll 24"', 'packing'), {icon: 'cushioning', color: 'blue'});
  assert.deepEqual(smartDefaultVisualForName('Padded Bubble Mailer #2', 'products'), {icon: 'cushioning', color: 'blue'});
  assert.deepEqual(smartDefaultVisualForName('Poly Mailer 10x13', 'products'), {icon: 'pouch', color: 'blue'});
  assert.deepEqual(smartDefaultVisualForName('Kraft Envelope 9x12', 'products'), {icon: 'envelope', color: 'blue'});
  assert.deepEqual(smartDefaultVisualForName('Poster Mailing Tube', 'products'), {icon: 'tube', color: 'amber'});
  assert.deepEqual(smartDefaultVisualForName('Notary Stamp Fee', 'services'), {icon: 'stamp', color: 'violet'});
  assert.deepEqual(smartDefaultVisualForName('Document Shredding', 'services'), {icon: 'scale', color: 'emerald'});
  assert.deepEqual(smartDefaultVisualForName('Birthday Greeting Card', 'products'), {icon: 'card', color: 'rose'});
});

test('3.4 Photo data URL validator accepts real PNG/JPEG and blocks SVG, spoofed MIME, external URLs, and oversize payloads', () => {
  assert.equal(validateVisualPhotoDataUrl(null).ok, true);
  assert.equal(validateVisualPhotoDataUrl('').ok, true);

  const pngOk = validateVisualPhotoDataUrl(VALID_PNG_DATA_URL);
  assert.equal(pngOk.ok, true);
  assert.equal(pngOk.mime, 'image/png');

  const jpgOk = validateVisualPhotoDataUrl(VALID_JPEG_DATA_URL);
  assert.equal(jpgOk.ok, true);
  assert.equal(jpgOk.mime, 'image/jpeg');

  // Block SVG (XSS vector)
  const svgUrl = 'data:image/svg+xml;base64,' + Buffer.from('<svg onload="alert(1)"></svg>').toString('base64');
  assert.equal(validateVisualPhotoDataUrl(svgUrl).ok, false);

  // Block spoofed MIME (PNG bytes labeled as JPEG)
  assert.equal(validateVisualPhotoDataUrl(`data:image/jpeg;base64,${VALID_PNG_BASE64}`).ok, false);

  // Block external URL
  assert.equal(validateVisualPhotoDataUrl('https://evil.example/pic.jpg').ok, false);

  // Block oversized payload (>140 KB)
  const huge = Buffer.alloc(150 * 1024, 0xaa);
  huge[0] = 0xff; huge[1] = 0xd8; huge[2] = 0xff;
  assert.equal(validateVisualPhotoDataUrl(`data:image/jpeg;base64,${huge.toString('base64')}`).ok, false);
});

test('3.4 Visual resolution priority: item photo > item icon/color > category icon/color > smart auto default', () => {
  const catId = randomUUID();
  const itemId = randomUUID();
  const item = {id: itemId, name: 'Mystery Widget', category: 'products', retailCategoryId: catId};

  // 1. Auto fallback
  const autoRes = resolveItemVisual(item, {items: {}, categories: {}});
  assert.equal(autoRes.kind, 'icon');
  assert.equal(autoRes.source, 'auto');
  assert.equal(autoRes.icon, 'store');

  // 2. Category visual inherited
  const catRes = resolveItemVisual(item, {
    items: {},
    categories: {[catId]: {icon: 'card', color: 'rose'}},
  });
  assert.equal(catRes.kind, 'icon');
  assert.equal(catRes.source, 'category');
  assert.equal(catRes.icon, 'card');
  assert.equal(catRes.color, 'rose');

  // 3. Item icon/color overrides category
  const itemRes = resolveItemVisual(item, {
    items: {[itemId]: {icon: 'tube', color: 'orange'}},
    categories: {[catId]: {icon: 'card', color: 'rose'}},
  });
  assert.equal(itemRes.kind, 'icon');
  assert.equal(itemRes.source, 'item');
  assert.equal(itemRes.icon, 'tube');
  assert.equal(itemRes.color, 'orange');

  // 4. Item photo takes highest priority
  const photoRes = resolveItemVisual(item, {
    items: {[itemId]: {icon: 'tube', color: 'orange', photoDataUrl: VALID_PNG_DATA_URL}},
    categories: {[catId]: {icon: 'card', color: 'rose'}},
  });
  assert.equal(photoRes.kind, 'photo');
  assert.equal(photoRes.source, 'item-photo');
  assert.equal(photoRes.photoDataUrl, VALID_PNG_DATA_URL);

  // Category resolver checks saved first, then name default
  const resolvedCat = resolveCategoryVisual({id: catId, name: 'Shipping Boxes'}, {categories: {}});
  assert.equal(resolvedCat.icon, 'parcel');
  assert.equal(resolvedCat.color, 'amber');
});

test('3.4 Sidecar catalog-visuals store persists photos & category icons atomically and survives reopen', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'shipsimple-visuals-test-'));
  try {
    const itemId = randomUUID();
    const catId = randomUUID();
    const store1 = createCatalogVisualsStore({directory: tmpDir});

    // Save category icon + color
    const catSaved = await store1.saveCategoryVisual({categoryId: catId, icon: 'parcel', color: 'amber'});
    assert.equal(catSaved.category.icon, 'parcel');
    assert.equal(catSaved.category.color, 'amber');

    // Save item photo + icon + color
    const itemSaved = await store1.saveItemVisual({
      itemId,
      icon: 'tape',
      color: 'orange',
      photoDataUrl: VALID_PNG_DATA_URL,
    });
    assert.equal(itemSaved.item.photoDataUrl, VALID_PNG_DATA_URL);
    assert.equal(itemSaved.item.icon, 'tape');

    // Reject bad icon or spoofed photo cleanly
    await assert.rejects(
      () => store1.saveItemVisual({itemId, icon: 'not-a-real-icon'}),
      /built-in retail icons/i,
    );
    await assert.rejects(
      () => store1.saveItemVisual({itemId, photoDataUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='}),
      /JPG, PNG, or WebP/i,
    );

    // Reopen fresh store from disk and verify persistence
    const store2 = createCatalogVisualsStore({directory: tmpDir});
    const loaded = await store2.read();
    assert.equal(loaded.categories[catId.toLowerCase()].icon, 'parcel');
    assert.equal(loaded.items[itemId.toLowerCase()].photoDataUrl, VALID_PNG_DATA_URL);

    // Clear item visual cleanly
    const cleared = await store2.saveItemVisual({itemId, clear: true});
    assert.equal(cleared.item, null);
    assert.equal(cleared.visuals.items[itemId.toLowerCase()], undefined);
  } finally {
    await fs.rm(tmpDir, {recursive: true, force: true});
  }
});

test('3.4 catalog-visuals-ui.css stays balanced, offline-safe, and print-safe', async () => {
  const css = await fs.readFile(path.resolve('dist/catalog-visuals-ui.css'), 'utf8');
  const opens = (css.match(/\{/g) || []).length;
  const closes = (css.match(/\}/g) || []).length;
  assert.equal(opens, closes, 'CSS braces must be balanced');
  assert.ok(css.includes('@media screen'), 'Screen styles must be inside @media screen');
  assert.ok(css.includes('@media print'), 'Print block must hide picker UI');
  assert.ok(!/https?:\/\//i.test(css), 'CSS must be 100% offline with zero external URLs');
});
