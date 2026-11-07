import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateSync} from 'node:zlib';
import {easyPostTestPngToZpl, validateEasyPostTestLabelPng} from '../lib/easypost-test-label.mjs';
import {pngCrc32} from '../lib/usps-mail-label.mjs';
import {validateZpl} from '../lib/printer.mjs';

function chunk(type, payload = Buffer.alloc(0)) {
  const data = Buffer.alloc(payload.length + 12);
  data.writeUInt32BE(payload.length);
  data.write(type, 4, 'ascii');
  payload.copy(data, 8);
  data.writeUInt32BE(pngCrc32(data.subarray(4, data.length - 4)), data.length - 4);
  return data;
}

function png({width = 800, height = 1200, blank = false, animated = false, pixelData = true, landscape = false, inkAtEnd = false} = {}) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  const scanlines = pixelData ? Buffer.alloc((width + 1) * height, 255) : Buffer.alloc(0);
  if (pixelData) for (let y = 0; y < height; y++) {
    const start = y * (width + 1);
    scanlines[start] = 0;
    if (!blank && ((landscape ? y > height * 0.7 : y < height * 0.3) || inkAtEnd && y > height * 0.9)) scanlines.fill(70, start + 1, start + width + 1);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header),
    ...(animated ? [chunk('acTL', Buffer.alloc(8))] : []),
    chunk('IDAT', deflateSync(scanlines)), chunk('IEND'),
  ]);
}

test('EasyPost test samples produce one watermarked 4 × 6 label at either Zebra resolution', () => {
  for (const dpi of [203, 300]) {
    const sample = png({width: 1200, height: 1800});
    assert.doesNotThrow(() => validateEasyPostTestLabelPng(sample));
    const text = validateZpl(easyPostTestPngToZpl(sample, {dpi})).toString('ascii');
    assert.match(text, new RegExp('^\\^XA\\n\\^PW' + 4 * dpi + '\\n\\^LL' + 6 * dpi));
    assert.match(text, /TEST ONLY - NOT POSTAGE/);
    assert.match(text, /EASYPOST SAMPLE - DO NOT SHIP/);
    assert.equal([...text.matchAll(/\^PQ1/g)].length, 1);
    const bands = [...text.matchAll(/\^FO(\d+),(\d+)\^GFA,(\d+),(\d+),(\d+),([0-9A-F]+)\^FS/g)];
    assert.ok(bands.length >= (dpi === 300 ? 2 : 1));
    let nextY = Math.round(0.60 * dpi);
    for (const [,x,y,total,bytes,rowBytes,hex] of bands) {
      assert.equal(Number(y), nextY);
      assert.equal(Number(bytes), Number(total));
      assert.ok(Number(bytes) <= 99999 && Number(x) + Number(rowBytes) * 8 <= 4 * dpi);
      assert.equal(hex.length, Number(bytes) * 2);
      nextY += Number(bytes) / Number(rowBytes);
    }
    assert.ok(nextY <= 6 * dpi);
    assert.match(bands[0][6], /FF/);
  }
});

test('landscape test label rotates so the provider image is inside the portrait label', () => {
  const source = png({width: 1200, height: 800, landscape: true});
  const zpl = validateZpl(easyPostTestPngToZpl(source, {dpi: 203})).toString('ascii');
  const [,rowBytes,hex] = /\^GFA,\d+,\d+,(\d+),([0-9A-F]+)/.exec(zpl);
  const firstRow = Buffer.from(hex.slice(0, Number(rowBytes) * 2), 'hex');
  assert.equal(firstRow[0], 255);
  assert.equal(firstRow.at(-1), 0);
});

test('an explicit 4 × 7 UPS test image fits 4 × 6 stock with its seventh inch intact', () => {
  const source = png({width: 1200, height: 2100, inkAtEnd: true});
  const labelSize = '4x7';
  assert.throws(() => validateEasyPostTestLabelPng(source), {code: 'EASYPOST_TEST_LABEL_IMAGE_INVALID'});
  assert.throws(() => validateEasyPostTestLabelPng(png(), {labelSize}), {code: 'EASYPOST_TEST_LABEL_IMAGE_INVALID'});
  assert.doesNotThrow(() => validateEasyPostTestLabelPng(source, {labelSize}));
  for (const dpi of [203, 300]) {
    const zpl = validateZpl(easyPostTestPngToZpl(source, {dpi, labelSize})).toString('ascii');
    assert.match(zpl, new RegExp('^\\^XA\\n\\^PW' + 4 * dpi + '\\n\\^LL' + 6 * dpi));
    assert.match(zpl, /TEST ONLY - NOT POSTAGE/);
    const bands = [...zpl.matchAll(/\^FO(\d+),(\d+)\^GFA,(\d+),(\d+),(\d+),([0-9A-F]+)\^FS/g)];
    const [,x,y,,bytes,rowBytes,hex] = bands.at(-1);
    assert.ok(Number(x) + Number(rowBytes) * 8 <= 4 * dpi);
    assert.ok(Number(y) + Number(bytes) / Number(rowBytes) <= 6 * dpi);
    assert.match(hex.slice(-Number(rowBytes) * 2), /^FF/);
  }
});

test('unsupported test label inputs cannot turn into printer commands', () => {
  const bad = {code: 'EASYPOST_TEST_LABEL_IMAGE_INVALID'};
  const damaged = png();
  damaged[damaged.length - 1] ^= 1;
  for (const source of [Buffer.from('^XA^PQ9^XZ'), png({width: 850, height: 1100}), png({width: 12000, height: 18000, pixelData: false}), png({blank: true}), png({animated: true}), damaged]) {
    assert.throws(() => validateEasyPostTestLabelPng(source), bad);
    assert.throws(() => easyPostTestPngToZpl(source, {dpi: 203}), bad);
  }
  assert.throws(() => easyPostTestPngToZpl(png(), {dpi: 600}), {code: 'INVALID_DPI'});
});
