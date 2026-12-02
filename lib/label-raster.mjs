// Zero-dependency Monochrome Bitmap, PNG Encoder, ZPL Subset Renderer,
// Star Raster, ESC/POS Raster (GS v 0), and TSPL2 Label Engine.
import {deflateSync} from 'node:zlib';
import {pngCrc32} from './usps-mail-label.mjs';
import {decodeLabelPng, decodeUpsGif} from './ups-label-raster.mjs';

export class LabelRasterError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'LabelRasterError';
    this.code = code;
  }
}

// Crisp 5x7 bitmap font covering printable ASCII 0x20..0x7E (including lowercase).
const FONT_5X7 = Object.freeze({
  ' ': [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00],
  '!': [0x04, 0x04, 0x04, 0x04, 0x04, 0x00, 0x04],
  '"': [0x0A, 0x0A, 0x00, 0x00, 0x00, 0x00, 0x00],
  '#': [0x0A, 0x1F, 0x0A, 0x0A, 0x1F, 0x0A, 0x00],
  '$': [0x04, 0x0F, 0x14, 0x0E, 0x05, 0x1E, 0x04],
  '%': [0x18, 0x19, 0x02, 0x04, 0x08, 0x13, 0x03],
  '&': [0x0C, 0x12, 0x14, 0x08, 0x15, 0x12, 0x0D],
  "'": [0x04, 0x04, 0x08, 0x00, 0x00, 0x00, 0x00],
  '(': [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02],
  ')': [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08],
  '*': [0x00, 0x0A, 0x04, 0x1F, 0x04, 0x0A, 0x00],
  '+': [0x00, 0x04, 0x04, 0x1F, 0x04, 0x04, 0x00],
  ',': [0x00, 0x00, 0x00, 0x00, 0x04, 0x04, 0x08],
  '-': [0x00, 0x00, 0x00, 0x1F, 0x00, 0x00, 0x00],
  '.': [0x00, 0x00, 0x00, 0x00, 0x00, 0x0C, 0x0C],
  '/': [0x01, 0x02, 0x02, 0x04, 0x08, 0x08, 0x10],
  '0': [0x0E, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0E],
  '1': [0x04, 0x0C, 0x04, 0x04, 0x04, 0x04, 0x0E],
  '2': [0x0E, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1F],
  '3': [0x1E, 0x01, 0x01, 0x0E, 0x01, 0x01, 0x1E],
  '4': [0x02, 0x06, 0x0A, 0x12, 0x1F, 0x02, 0x02],
  '5': [0x1F, 0x10, 0x10, 0x1E, 0x01, 0x01, 0x1E],
  '6': [0x0E, 0x10, 0x10, 0x1E, 0x11, 0x11, 0x0E],
  '7': [0x1F, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  '8': [0x0E, 0x11, 0x11, 0x0E, 0x11, 0x11, 0x0E],
  '9': [0x0E, 0x11, 0x11, 0x0F, 0x01, 0x01, 0x0E],
  ':': [0x00, 0x0C, 0x0C, 0x00, 0x0C, 0x0C, 0x00],
  ';': [0x00, 0x04, 0x04, 0x00, 0x04, 0x04, 0x08],
  '<': [0x02, 0x04, 0x08, 0x10, 0x08, 0x04, 0x02],
  '=': [0x00, 0x00, 0x1F, 0x00, 0x1F, 0x00, 0x00],
  '>': [0x08, 0x04, 0x02, 0x01, 0x02, 0x04, 0x08],
  '?': [0x0E, 0x11, 0x01, 0x02, 0x04, 0x00, 0x04],
  '@': [0x0E, 0x11, 0x17, 0x15, 0x17, 0x10, 0x0E],
  'A': [0x0E, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11],
  'B': [0x1E, 0x11, 0x11, 0x1E, 0x11, 0x11, 0x1E],
  'C': [0x0E, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0E],
  'D': [0x1E, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1E],
  'E': [0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x1F],
  'F': [0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x10],
  'G': [0x0E, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0F],
  'H': [0x11, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11],
  'I': [0x0E, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0E],
  'J': [0x07, 0x02, 0x02, 0x02, 0x12, 0x12, 0x0C],
  'K': [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
  'L': [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1F],
  'M': [0x11, 0x1B, 0x15, 0x15, 0x11, 0x11, 0x11],
  'N': [0x11, 0x19, 0x19, 0x15, 0x13, 0x13, 0x11],
  'O': [0x0E, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E],
  'P': [0x1E, 0x11, 0x11, 0x1E, 0x10, 0x10, 0x10],
  'Q': [0x0E, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0D],
  'R': [0x1E, 0x11, 0x11, 0x1E, 0x14, 0x12, 0x11],
  'S': [0x0F, 0x10, 0x10, 0x0E, 0x01, 0x01, 0x1E],
  'T': [0x1F, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  'U': [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E],
  'V': [0x11, 0x11, 0x11, 0x11, 0x11, 0x0A, 0x04],
  'W': [0x11, 0x11, 0x11, 0x15, 0x15, 0x15, 0x0A],
  'X': [0x11, 0x11, 0x0A, 0x04, 0x0A, 0x11, 0x11],
  'Y': [0x11, 0x11, 0x0A, 0x04, 0x04, 0x04, 0x04],
  'Z': [0x1F, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1F],
  '[': [0x0E, 0x08, 0x08, 0x08, 0x08, 0x08, 0x0E],
  '\\': [0x10, 0x08, 0x08, 0x04, 0x02, 0x02, 0x01],
  ']': [0x0E, 0x02, 0x02, 0x02, 0x02, 0x02, 0x0E],
  '^': [0x04, 0x0A, 0x11, 0x00, 0x00, 0x00, 0x00],
  '_': [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x1F],
  '`': [0x08, 0x04, 0x00, 0x00, 0x00, 0x00, 0x00],
  'a': [0x00, 0x00, 0x0E, 0x01, 0x0F, 0x11, 0x0F],
  'b': [0x10, 0x10, 0x1E, 0x11, 0x11, 0x11, 0x1E],
  'c': [0x00, 0x00, 0x0E, 0x10, 0x10, 0x11, 0x0E],
  'd': [0x01, 0x01, 0x0F, 0x11, 0x11, 0x11, 0x0F],
  'e': [0x00, 0x00, 0x0E, 0x11, 0x1F, 0x10, 0x0E],
  'f': [0x06, 0x08, 0x1E, 0x08, 0x08, 0x08, 0x08],
  'g': [0x00, 0x0F, 0x11, 0x11, 0x0F, 0x01, 0x0E],
  'h': [0x10, 0x10, 0x1E, 0x11, 0x11, 0x11, 0x11],
  'i': [0x04, 0x00, 0x0C, 0x04, 0x04, 0x04, 0x0E],
  'j': [0x02, 0x00, 0x06, 0x02, 0x02, 0x12, 0x0C],
  'k': [0x10, 0x10, 0x12, 0x14, 0x18, 0x14, 0x12],
  'l': [0x0C, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0E],
  'm': [0x00, 0x00, 0x1A, 0x15, 0x15, 0x11, 0x11],
  'n': [0x00, 0x00, 0x1E, 0x11, 0x11, 0x11, 0x11],
  'o': [0x00, 0x00, 0x0E, 0x11, 0x11, 0x11, 0x0E],
  'p': [0x00, 0x1E, 0x11, 0x11, 0x1E, 0x10, 0x10],
  'q': [0x00, 0x0F, 0x11, 0x11, 0x0F, 0x01, 0x01],
  'r': [0x00, 0x00, 0x16, 0x19, 0x10, 0x10, 0x10],
  's': [0x00, 0x00, 0x0F, 0x10, 0x0E, 0x01, 0x1E],
  't': [0x08, 0x08, 0x1E, 0x08, 0x08, 0x09, 0x06],
  'u': [0x00, 0x00, 0x11, 0x11, 0x11, 0x13, 0x0D],
  'v': [0x00, 0x00, 0x11, 0x11, 0x11, 0x0A, 0x04],
  'w': [0x00, 0x00, 0x11, 0x11, 0x15, 0x15, 0x0A],
  'x': [0x00, 0x00, 0x11, 0x0A, 0x04, 0x0A, 0x11],
  'y': [0x00, 0x11, 0x11, 0x11, 0x0F, 0x01, 0x0E],
  'z': [0x00, 0x00, 0x1F, 0x02, 0x04, 0x08, 0x1F],
  '{': [0x02, 0x04, 0x04, 0x08, 0x04, 0x04, 0x02],
  '|': [0x04, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  '}': [0x08, 0x04, 0x04, 0x02, 0x04, 0x04, 0x08],
  '~': [0x00, 0x00, 0x08, 0x15, 0x02, 0x00, 0x00],
});

// ISO/IEC 15417 Code 128 module widths (bar/space alternating, 11 modules per symbol, 13 for Stop=106).
const CODE128_PATTERNS = Object.freeze([
  '212222','222122','222221','121223','121322','131222','122213','122312','132212','221213',
  '221312','231212','112232','122132','122231','113222','123122','123221','223211','221132',
  '221231','213212','223112','312131','311222','321122','321221','312212','322112','322211',
  '212123','212321','232121','111323','131123','131321','112313','132113','132311','211313',
  '231113','231311','112133','112331','132131','113123','113321','133121','313121','211331',
  '231131','213113','213311','213131','311123','311321','331121','312113','312311','332111',
  '314111','221411','431111','111224','111422','121124','121421','141122','141221','112214',
  '112412','122114','122411','142112','142211','241211','221114','413111','241112','134111',
  '111242','121142','121241','114212','124112','124211','411212','421112','421211','212141',
  '214121','412121','111143','111341','131141','114113','114311','411113','411311','113141',
  '114131','311141','411131','211412','211214','211232','2331112',
]);

export function createBitmapCanvas(width, height) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 8 || height < 8 || width > 4096 || height > 8192) {
    throw new LabelRasterError('INVALID_BITMAP_SIZE', 'Label canvas dimensions are out of safe bounds.');
  }
  const rowBytes = Math.ceil(width / 8);
  const bitmap = Buffer.alloc(rowBytes * height);

  function setPixel(x, y, on = true) {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const idx = y * rowBytes + (x >> 3);
    const mask = 1 << (7 - (x & 7));
    if (on) bitmap[idx] |= mask;
    else bitmap[idx] &= ~mask;
  }

  function fillRect(x, y, w, h, on = true) {
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(width, Math.round(x + w));
    const y1 = Math.min(height, Math.round(y + h));
    for (let yy = y0; yy < y1; yy++) {
      for (let xx = x0; xx < x1; xx++) {
        setPixel(xx, yy, on);
      }
    }
  }

  function drawBox(x, y, w, h, thickness = 1, on = true) {
    const t = Math.max(1, Math.round(thickness));
    if (w <= t * 2 || h <= t * 2) {
      fillRect(x, y, w, h, on);
      return;
    }
    fillRect(x, y, w, t, on);
    fillRect(x, y + h - t, w, t, on);
    fillRect(x, y, t, h, on);
    fillRect(x + w - t, y, t, h, on);
  }

  function drawText(text, x, y, {scaleX = 2, scaleY = 3, bold = false, maxWidth = null, align = 'left'} = {}) {
    const str = String(text ?? '');
    const sx = Math.max(1, Math.round(scaleX));
    const sy = Math.max(1, Math.round(scaleY));
    const stroke = bold ? Math.max(1, Math.floor(sx / 2)) : 0;
    const cellW = 6 * sx + stroke;
    const totalW = Math.max(0, str.length * cellW - sx);
    let drawX = Math.round(x);
    if (maxWidth !== null && maxWidth > 0) {
      if (align === 'center' || align === 'C') drawX = Math.round(x + (maxWidth - totalW) / 2);
      else if (align === 'right' || align === 'R') drawX = Math.round(x + maxWidth - totalW);
    }
    const baseY = Math.round(y);
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      const glyph = FONT_5X7[ch] || FONT_5X7[ch.toUpperCase()] || FONT_5X7[' '];
      const gx = drawX + i * cellW;
      for (let row = 0; row < 7; row++) {
        const bits = glyph[row];
        if (!bits) continue;
        for (let col = 0; col < 5; col++) {
          if (bits & (1 << (4 - col))) {
            fillRect(gx + col * sx, baseY + row * sy, sx + stroke, sy, true);
          }
        }
      }
    }
    return {width: totalW, height: 7 * sy};
  }

  return {width, height, rowBytes, bitmap, setPixel, fillRect, drawBox, drawText};
}

/**
 * Encodes a string into ISO/IEC 15417 Code 128 symbol values (supporting ZPL `>:`, `>;`, `>6` switches).
 */
export function encodeCode128Symbols(rawValue, {autoMode = false} = {}) {
  const value = String(rawValue ?? '');
  if (!value.length) throw new LabelRasterError('EMPTY_BARCODE', 'Code 128 barcode data is empty.');
  const codes = [];
  let subset = 'B';
  let i = 0;

  if (value.startsWith('>;')) {
    subset = 'C';
    codes.push(105); // Start C
    i = 2;
  } else if (value.startsWith('>:')) {
    subset = 'B';
    codes.push(104); // Start B
    i = 2;
  } else if (value.startsWith('>9')) {
    subset = 'A';
    codes.push(103); // Start A
    i = 2;
  } else if (autoMode && /^\d{4,}$/.test(value)) {
    subset = 'C';
    codes.push(105);
  } else {
    subset = 'B';
    codes.push(104);
  }

  while (i < value.length) {
    if (value[i] === '>' && i + 1 < value.length) {
      const next = value[i + 1];
      if (next === '6') { // Switch to Code B
        codes.push(100);
        subset = 'B';
        i += 2;
        continue;
      }
      if (next === '5') { // Switch to Code C
        codes.push(99);
        subset = 'C';
        i += 2;
        continue;
      }
      if (next === '7') { // Switch to Code A
        codes.push(101);
        subset = 'A';
        i += 2;
        continue;
      }
      if (next === '0') { // Literal '>'
        codes.push(62 - 32);
        i += 2;
        continue;
      }
    }

    if (subset === 'C') {
      if (i + 1 < value.length && /\d\d/.test(value.slice(i, i + 2))) {
        codes.push(Number(value.slice(i, i + 2)));
        i += 2;
      } else {
        codes.push(100); // Switch to B for odd trailing character
        subset = 'B';
      }
    } else {
      const code = value.charCodeAt(i);
      if (code < 32 || code > 126) {
        throw new LabelRasterError('INVALID_BARCODE_CHAR', 'Unsupported character in Code 128 barcode.');
      }
      codes.push(code - 32);
      i++;
    }
  }

  let checksum = codes[0];
  for (let idx = 1; idx < codes.length; idx++) {
    checksum += codes[idx] * idx;
  }
  codes.push(checksum % 103);
  codes.push(106); // Stop
  return codes;
}

export function drawCode128OnCanvas(canvas, rawValue, x, y, {moduleWidth = 2, height = 80, autoMode = false} = {}) {
  const symbols = encodeCode128Symbols(rawValue, {autoMode});
  const mod = Math.max(1, Math.round(moduleWidth));
  let cursor = Math.round(x);
  const top = Math.round(y);
  const h = Math.max(8, Math.round(height));
  for (const sym of symbols) {
    const pattern = CODE128_PATTERNS[sym];
    for (let p = 0; p < pattern.length; p++) {
      const w = Number(pattern[p]) * mod;
      if (p % 2 === 0) canvas.fillRect(cursor, top, w, h, true);
      cursor += w;
    }
  }
  return cursor - Math.round(x);
}

/**
 * Decodes ZPL `^GFA` graphic field data (supports both raw hex and Zebra ASCII repeat compression).
 */
function decodeZplGfaData(rawData, totalBytes, rowBytes) {
  const cleaned = rawData.replace(/[\r\n\t ]+/g, '');
  const out = Buffer.alloc(totalBytes);
  const nibblesPerRow = rowBytes * 2;
  let nibblePos = 0;
  let i = 0;
  let repeat = 0;

  function writeNibble(hexChar) {
    const val = parseInt(hexChar, 16);
    if (Number.isNaN(val)) return;
    const byteIdx = nibblePos >> 1;
    if (byteIdx >= totalBytes) return;
    if ((nibblePos & 1) === 0) out[byteIdx] |= (val << 4);
    else out[byteIdx] |= val;
    nibblePos++;
  }

  while (i < cleaned.length && (nibblePos >> 1) < totalBytes) {
    const ch = cleaned[i++];
    const code = ch.charCodeAt(0);
    if (ch === ':') {
      // Repeat previous full row
      const curRowStart = Math.floor(nibblePos / nibblesPerRow) * nibblesPerRow;
      if (curRowStart >= nibblesPerRow) {
        const srcRowByte = (curRowStart - nibblesPerRow) >> 1;
        const dstRowByte = curRowStart >> 1;
        if (dstRowByte + rowBytes <= totalBytes) {
          out.copy(out, dstRowByte, srcRowByte, srcRowByte + rowBytes);
        }
      }
      nibblePos = curRowStart + nibblesPerRow;
      repeat = 0;
      continue;
    }
    if (ch === ',') {
      // Fill remainder of current row with 0s
      const rem = nibblesPerRow - (nibblePos % nibblesPerRow);
      nibblePos += rem === nibblesPerRow ? nibblesPerRow : rem;
      repeat = 0;
      continue;
    }
    if (ch === '!') {
      // Fill remainder of current row with 1s (0xF)
      const rem = nibblesPerRow - (nibblePos % nibblesPerRow);
      const count = rem === nibblesPerRow ? nibblesPerRow : rem;
      for (let k = 0; k < count; k++) writeNibble('F');
      repeat = 0;
      continue;
    }
    // Zebra ASCII repeat counts: G..Z => 1..20, g..z => 20..400 in steps of 20
    if (code >= 71 && code <= 90) { // 'G'..'Z'
      repeat += (code - 70);
      continue;
    }
    if (code >= 103 && code <= 122) { // 'g'..'z'
      repeat += (code - 102) * 20;
      continue;
    }
    if ((code >= 48 && code <= 57) || (code >= 65 && code <= 70) || (code >= 97 && code <= 102)) {
      const count = Math.max(1, repeat);
      for (let k = 0; k < count && (nibblePos >> 1) < totalBytes; k++) {
        writeNibble(ch);
      }
      repeat = 0;
    }
  }
  return out;
}

function decodeHexEscapes(str, indicator) {
  if (!indicator) return str;
  const escaped = indicator.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return str.replace(new RegExp(`${escaped}([0-9A-Fa-f]{2})`, 'g'), (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

/**
 * Renders ToughShip ZPL payloads (`^GFA` bitmaps, `^GB` boxes, `^A0N`/`^FD`/`^FB` text, `^BCN` Code 128)
 * to a lossless 1-bit monochrome bitmap for Star, Epson, Rollo, DYMO, Brother and universal Windows printers.
 */
export function renderZplToBitmap(zplInput, {dpi = 203} = {}) {
  const zpl = Buffer.isBuffer(zplInput) ? zplInput.toString('latin1') : String(zplInput ?? '');
  if (!zpl.includes('^XA') || !zpl.includes('^XZ')) {
    throw new LabelRasterError('INVALID_ZPL', 'Incomplete ZPL label payload.');
  }

  // Reject carrier-only complex 2D symbologies or stored external graphics that cannot be losslessly converted.
  if (/\^(?:BD|B7|BQ|BX|XG)|~DG/i.test(zpl)) {
    throw new LabelRasterError(
      'ZPL_CONVERSION_UNSUPPORTED',
      'This carrier ZPL label uses Zebra-only 2D barcode commands. Use a ZPL printer or request PNG carrier labels in Printer Setup.'
    );
  }

  const startIdx = zpl.indexOf('^XA');
  const endIdx = zpl.lastIndexOf('^XZ');
  const body = zpl.slice(startIdx + 3, endIdx);

  const pwMatch = /\^PW(\d+)/i.exec(body);
  const llMatch = /\^LL(\d+)/i.exec(body);
  const lhMatch = /\^LH(\d+)\s*,\s*(\d+)/i.exec(body);
  const pqMatch = /\^PQ(\d+)/i.exec(body);

  const width = pwMatch ? Number(pwMatch[1]) : dpi * 4;
  const height = llMatch ? Number(llMatch[1]) : dpi * 6;
  const homeX = lhMatch ? Number(lhMatch[1]) : 0;
  const homeY = lhMatch ? Number(lhMatch[2]) : 0;
  const copies = pqMatch ? Math.max(1, Math.min(100, Number(pqMatch[1]))) : 1;

  const canvas = createBitmapCanvas(width, height);
  let byModule = dpi === 300 ? 3 : 2;
  let byHeight = Math.round(dpi * 0.5);

  // Split by ^FS (field separator) to process each field cleanly in order.
  const segments = body.split(/\^FS/i);
  for (const seg of segments) {
    if (!seg.trim()) continue;
    const byMatch = /\^BY(\d+)(?:,[\d.]*)?(?:,(\d+))?/i.exec(seg);
    if (byMatch) {
      byModule = Math.max(1, Number(byMatch[1]));
      if (byMatch[2]) byHeight = Number(byMatch[2]);
    }

    const foMatch = /\^FO(-?\d+)\s*,\s*(-?\d+)/i.exec(seg);
    const fx = (foMatch ? Number(foMatch[1]) : 0) + homeX;
    const fy = (foMatch ? Number(foMatch[2]) : 0) + homeY;

    // 1. Graphic Field (^GFA)
    const gfMatch = /\^GFA\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,([\s\S]*)$/i.exec(seg);
    if (gfMatch) {
      const totalBytes = Number(gfMatch[2]);
      const rowBytes = Number(gfMatch[3]);
      if (rowBytes <= 0 || totalBytes <= 0 || totalBytes > 4 * 1024 * 1024) {
        throw new LabelRasterError('INVALID_GFA', 'Invalid ZPL graphic field dimensions.');
      }
      const gfa = decodeZplGfaData(gfMatch[4], totalBytes, rowBytes);
      const rowsCount = Math.floor(totalBytes / rowBytes);
      const pixelWidth = rowBytes * 8;
      for (let r = 0; r < rowsCount; r++) {
        const dstY = fy + r;
        if (dstY < 0 || dstY >= height) continue;
        for (let c = 0; c < pixelWidth; c++) {
          if (gfa[r * rowBytes + (c >> 3)] & (1 << (7 - (c & 7)))) {
            canvas.setPixel(fx + c, dstY, true);
          }
        }
      }
      continue;
    }

    // 2. Graphic Box (^GB)
    const gbMatch = /\^GB(\d+)\s*,\s*(\d+)\s*(?:,\s*(\d+))?/i.exec(seg);
    if (gbMatch) {
      canvas.drawBox(fx, fy, Number(gbMatch[1]), Number(gbMatch[2]), gbMatch[3] ? Number(gbMatch[3]) : 1, true);
      continue;
    }

    // 3. Field Data (^FD) -> Barcode (^BC) or Text (^A0)
    const fdIdx = seg.search(/\^FD/i);
    if (fdIdx >= 0) {
      const beforeFd = seg.slice(0, fdIdx);
      let fieldData = seg.slice(fdIdx + 3);
      const fhMatch = /\^FH(.)?/i.exec(beforeFd);
      if (fhMatch) {
        fieldData = decodeHexEscapes(fieldData, fhMatch[1] || '_');
      }

      const bcMatch = /\^BC([NRIB]?)(?:,(\d*))?(?:,([YN]?))?(?:,([YN]?))?(?:,([YN]?))?(?:,([ANDU]?))?/i.exec(beforeFd);
      if (bcMatch) {
        const barH = bcMatch[2] ? Number(bcMatch[2]) : byHeight;
        const printInterp = (bcMatch[3] || 'Y').toUpperCase() === 'Y';
        const mode = (bcMatch[6] || 'N').toUpperCase();
        const barW = drawCode128OnCanvas(canvas, fieldData, fx, fy, {
          moduleWidth: byModule,
          height: barH,
          autoMode: mode === 'A',
        });
        if (printInterp) {
          const cleanHuman = fieldData.replace(/>[:;5679]/g, '').replace(/>0/g, '>');
          const scale = dpi >= 300 ? 3 : 2;
          canvas.drawText(cleanHuman, fx, fy + barH + Math.round(dpi * 0.04), {
            scaleX: scale,
            scaleY: scale + 1,
            maxWidth: barW,
            align: 'center',
          });
        }
        continue;
      }

      const fontMatch = /\^A0[NRIB]?,(\d+)(?:,(\d+))?/i.exec(beforeFd);
      const fontH = fontMatch ? Number(fontMatch[1]) : Math.round(dpi * 0.14);
      const fontW = fontMatch && fontMatch[2] ? Number(fontMatch[2]) : Math.round(fontH * 0.6);
      const fbMatch = /\^FB(\d+)(?:,(\d+))?(?:,(-?\d+))?(?:,([LCRJ]))?/i.exec(beforeFd);
      const scaleY = Math.max(1, Math.round(fontH / 7.5));
      const scaleX = Math.max(1, Math.round(fontW / 5.5));
      const align = fbMatch?.[4] || 'L';
      const maxWidth = fbMatch ? Number(fbMatch[1]) : null;
      canvas.drawText(fieldData, fx, fy, {
        scaleX,
        scaleY,
        bold: fontH >= Math.round(dpi * 0.22),
        maxWidth,
        align,
      });
    }
  }

  return {
    width,
    height,
    rowBytes: canvas.rowBytes,
    bitmap: canvas.bitmap,
    dpi,
    widthInches: Number((width / dpi).toFixed(3)),
    heightInches: Number((height / dpi).toFixed(3)),
    copies,
  };
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(pngCrc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/**
 * Encodes a 1-bit monochrome bitmap (1=black ink, 0=white paper) into a standard 1-bit grayscale PNG
 * with exact physical DPI metadata (`pHYs` chunk).
 */
export function encodeMonochromePng({width, height, rowBytes, bitmap, dpi = 203}) {
  if (!Buffer.isBuffer(bitmap) || bitmap.length !== rowBytes * height) {
    throw new LabelRasterError('INVALID_BITMAP', 'Bitmap buffer size does not match width and height.');
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 1; // 1-bit depth
  ihdr[9] = 0; // grayscale (0 = black, 1 = white)
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const ppm = Math.round(dpi / 0.0254);
  const phys = Buffer.alloc(9);
  phys.writeUInt32BE(ppm, 0);
  phys.writeUInt32BE(ppm, 4);
  phys[8] = 1; // meters

  // PNG grayscale: 1 = white, 0 = black -> invert our 1=ink bitmap bytes.
  const scanlines = Buffer.alloc((rowBytes + 1) * height);
  const padBits = (rowBytes * 8) - width;
  const padMask = padBits > 0 ? ((1 << padBits) - 1) : 0;
  for (let y = 0; y < height; y++) {
    const outRow = y * (rowBytes + 1);
    scanlines[outRow] = 0; // filter None
    const srcRow = y * rowBytes;
    for (let x = 0; x < rowBytes; x++) {
      scanlines[outRow + 1 + x] = (~bitmap[srcRow + x]) & 0xFF;
    }
    if (padMask) {
      scanlines[outRow + rowBytes] |= padMask; // keep unused padding white
    }
  }

  const idat = deflateSync(scanlines, {level: 6});
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('pHYs', phys),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Decodes a carrier PNG or GIF image buffer into a 1-bit monochrome bitmap (1=black ink, 0=white)
 * for direct Star Raster, ESC/POS Raster, or TSPL thermal label printing.
 */
export function decodeImageToMonochromeBitmap(imageBuffer, {targetDpi = 203, maxWidthPixels = 0} = {}) {
  if (!Buffer.isBuffer(imageBuffer) || imageBuffer.length < 16) {
    throw new LabelRasterError('INVALID_IMAGE', 'Label image buffer is invalid.');
  }
  const isPng = imageBuffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const isGif = ['GIF87a', 'GIF89a'].includes(imageBuffer.toString('ascii', 0, 6));
  if (!isPng && !isGif) {
    throw new LabelRasterError('UNSUPPORTED_IMAGE_FORMAT', 'Only PNG and GIF carrier label images are supported.');
  }

  let decoded;
  if (isGif) {
    decoded = decodeUpsGif(imageBuffer);
  } else {
    decoded = decodeLabelPng(imageBuffer, {
      checkSize(w, h) {
        if (w < 64 || h < 64 || w > 4096 || h > 6144) {
          throw new LabelRasterError('INVALID_IMAGE_SIZE', 'Label image dimensions are out of safe bounds.');
        }
      },
      ink(r, g, b, a = 255) {
        const lum = ((r * 299 + g * 587 + b * 114) / 1000) * (a / 255) + (255 - a);
        return lum < 180 ? 1 : 0;
      },
    });
  }

  // Rotate landscape 6x4 carrier images (e.g., USPS 6x4) to portrait 4x6 cleanly if wider than tall.
  const rotate = decoded.width > decoded.height && (decoded.width / decoded.height) > 1.25;
  const srcW = rotate ? decoded.height : decoded.width;
  const srcH = rotate ? decoded.width : decoded.height;
  const pixelAt = (x, y) => rotate
    ? decoded.pixels[(decoded.height - 1 - x) * decoded.width + y]
    : decoded.pixels[y * decoded.width + x];

  const scale = maxWidthPixels > 0 && srcW > maxWidthPixels ? (maxWidthPixels / srcW) : 1;
  const width = Math.max(8, Math.round(srcW * scale));
  const height = Math.max(8, Math.round(srcH * scale));
  const rowBytes = Math.ceil(width / 8);
  const bitmap = Buffer.alloc(rowBytes * height);

  for (let y = 0; y < height; y++) {
    const sy = Math.min(srcH - 1, Math.floor(y / scale));
    for (let x = 0; x < width; x++) {
      const sx = Math.min(srcW - 1, Math.floor(x / scale));
      if (pixelAt(sx, sy)) {
        bitmap[y * rowBytes + (x >> 3)] |= 1 << (7 - (x & 7));
      }
    }
  }

  return {
    width,
    height,
    rowBytes,
    bitmap,
    dpi: targetDpi,
    widthInches: Number((width / targetDpi).toFixed(3)),
    heightInches: Number((height / targetDpi).toFixed(3)),
    copies: 1,
  };
}

/**
 * Encodes a 1-bit monochrome bitmap into Star Graphic Mode (Star Raster) commands.
 * Compatible with Star TSP100/TSP143 futurePRNT, TSP700II, TSP800II, mC-Label2/3, mC-Print2/3.
 */
export function encodeStarRaster(
  {height, rowBytes, bitmap, copies = 1},
  {mode = 'label', cut = mode === 'receipt', kickDrawer = false, cashDrawerPin = 0} = {}
) {
  const chunks = [];
  const push = b => chunks.push(b);
  const n1 = rowBytes & 0xFF;
  const n2 = (rowBytes >> 8) & 0xFF;

  // Initialize & enter Star Raster Mode
  push(Buffer.from([0x1b, 0x2a, 0x72, 0x52])); // ESC * r R (initialize raster)
  push(Buffer.from([0x1b, 0x2a, 0x72, 0x41])); // ESC * r A (enter raster)
  push(Buffer.from([0x1b, 0x2a, 0x72, 0x50, 0x30, 0x00])); // ESC * r P '0' NUL (continuous variable length)

  // Set EOT action: '13' = partial cut with feed (receipts), '1' = feed to tear bar / next label (no adhesive cut!)
  if (cut) {
    push(Buffer.from([0x1b, 0x2a, 0x72, 0x45, 0x31, 0x33, 0x00])); // ESC * r E 13 NUL
  } else {
    push(Buffer.from([0x1b, 0x2a, 0x72, 0x45, 0x31, 0x00])); // ESC * r E 1 NUL
  }

  if (kickDrawer) {
    // ESC * r D <'1'|'2'> NUL (Star Raster external drawer drive)
    const drawerAscii = cashDrawerPin === 1 ? 0x32 : 0x31;
    push(Buffer.from([0x1b, 0x2a, 0x72, 0x44, drawerAscii, 0x00]));
  }

  const repeatCount = Math.max(1, Math.min(100, copies));
  for (let copy = 0; copy < repeatCount; copy++) {
    for (let y = 0; y < height; y++) {
      const row = bitmap.subarray(y * rowBytes, (y + 1) * rowBytes);
      push(Buffer.from([0x62, n1, n2])); // 'b' n1 n2 <data>
      push(row);
    }
    // ESC FF EOT -> flush page, feed/cut/drawer
    push(Buffer.from([0x1b, 0x0c, 0x04]));
  }

  // Exit Star Raster Mode
  push(Buffer.from([0x1b, 0x2a, 0x72, 0x42])); // ESC * r B
  return Buffer.concat(chunks);
}

/**
 * Encodes a 1-bit monochrome bitmap into ESC/POS raster bit image commands (`GS v 0`).
 * Compatible with Epson TM-L90, TM-L100, TM-T88, TM-T20, TM-m30, and standard ESC/POS printers.
 * Uses `FF` (0x0C) for die-cut/black-mark label feed (never cuts adhesive) and `GS V 66 0` for receipts.
 */
export function encodeEscPosRaster(
  {height, rowBytes, bitmap, copies = 1},
  {mode = 'label', cut = mode === 'receipt', kickDrawer = false, cashDrawerPin = 0} = {}
) {
  const chunks = [];
  const push = b => chunks.push(b);
  const xL = rowBytes & 0xFF;
  const xH = (rowBytes >> 8) & 0xFF;
  const bandHeight = 256; // Chunk into safe 256-dot vertical bands to avoid printer buffer overflow.

  push(Buffer.from([0x1b, 0x40])); // ESC @ initialize

  const repeatCount = Math.max(1, Math.min(100, copies));
  for (let copy = 0; copy < repeatCount; copy++) {
    for (let y = 0; y < height; y += bandHeight) {
      const rowsInBand = Math.min(bandHeight, height - y);
      const yL = rowsInBand & 0xFF;
      const yH = (rowsInBand >> 8) & 0xFF;
      push(Buffer.from([0x1d, 0x76, 0x30, 0x00, xL, xH, yL, yH])); // GS v 0 m=0
      push(bitmap.subarray(y * rowBytes, (y + rowsInBand) * rowBytes));
    }
    if (mode === 'label') {
      push(Buffer.from([0x0c])); // FF: advance to next die-cut / black-mark label (no adhesive cut!)
    } else if (cut) {
      push(Buffer.from([0x0a, 0x0a, 0x0a, 0x1d, 0x56, 0x42, 0x00])); // Feed + partial cut
    }
  }

  if (kickDrawer) {
    const m = cashDrawerPin === 1 ? 0x01 : 0x00;
    push(Buffer.from([0x1b, 0x70, m, 0x19, 0xfa]));
  }
  return Buffer.concat(chunks);
}

/**
 * Encodes a 1-bit monochrome bitmap into TSPL2 commands (`SIZE`, `GAP`, `BITMAP`, `PRINT`).
 * Compatible with Rollo, TSC, MUNBYN, JADENS, Polono, Arkscan raw TSPL queues.
 */
export function encodeTsplBitmap({height, rowBytes, bitmap, widthInches = 4, heightInches = 6, copies = 1}) {
  const repeatCount = Math.max(1, Math.min(100, copies));
  // TSPL BITMAP uses 0 = black dot, 1 = white space -> invert our 1=ink bitmap.
  const inverted = Buffer.alloc(bitmap.length);
  for (let i = 0; i < bitmap.length; i++) inverted[i] = (~bitmap[i]) & 0xFF;

  const header = Buffer.from(
    `SIZE ${widthInches} , ${heightInches}\r\n` +
    `GAP 0.12 , 0\r\n` +
    `DIRECTION 1\r\n` +
    `CLS\r\n` +
    `BITMAP 0,0,${rowBytes},${height},0,`,
    'ascii'
  );
  const footer = Buffer.from(`\r\nPRINT ${repeatCount},1\r\n`, 'ascii');
  return Buffer.concat([header, inverted, footer]);
}
