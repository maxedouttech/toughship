// Multi-Vendor Thermal Receipt & Cash Drawer Protocol Engine
// Supports Epson/Standard ESC/POS, Star Line/StarPRNT, Star Graphic (TSP100 futurePRNT),
// and Universal Windows Driver (GDI) across 80mm and 58mm paper widths.
import {createBitmapCanvas, encodeMonochromePng, encodeStarRaster} from './label-raster.mjs';

function cleanAscii(text, maxLen = 48) {
  return String(text ?? '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function padTwoCol(left, right, width = 42) {
  const l = cleanAscii(left, width - 2);
  const r = cleanAscii(right, width - 2);
  const space = Math.max(1, width - l.length - r.length);
  return l.slice(0, Math.max(0, width - r.length - 1)) + ' '.repeat(space) + r;
}

function fmtMoney(cents) {
  const n = Number.isSafeInteger(cents) ? cents : 0;
  return (n < 0 ? '-$' : '$') + (Math.abs(n) / 100).toFixed(2);
}

function columnsForWidth(paperWidth) {
  return paperWidth === '58mm' ? 32 : 42;
}

/**
 * Generates raw RJ-11/RJ-12 cash drawer kick bytes for ESC/POS (Epson & standard) or Star Micronics.
 * - ESC/POS: ESC p m t1 t2 -> 0x1B 0x70 [0x00|0x01] 0x19 0xFA
 * - Star Micronics (Star Line / StarPRNT / TSP100 RAW): 0x07 (BEL, Drawer 1 / Pin 2) or 0x1A (SUB, Drawer 2 / Pin 5)
 */
export function buildCashDrawerKickBytes({pin = 0, protocol = 'escpos'} = {}) {
  const isPin5 = pin === 1 || pin === '1';
  if (protocol === 'star' || protocol === 'star-line' || protocol === 'star-graphic') {
    return Buffer.from([isPin5 ? 0x1a : 0x07]);
  }
  const m = isPin5 ? 0x01 : 0x00;
  return Buffer.from([0x1b, 0x70, m, 0x19, 0xfa]);
}

/**
 * Pure ESC/POS thermal receipt generator (Epson TM-T88, TM-T20, TM-m30, TM-U220, TM-L90, TM-L100,
 * Bixolon, Citizen, Posiflex, SNBC, MUNBYN, Star BSC10, and standard ESC/POS printers).
 */
export function buildEscPosReceipt({
  businessName = 'ToughShip Counter',
  businessAddress = '',
  receiptNumber = '',
  saleDetails = [],
  refundedCents = 0,
  timestamp = new Date().toLocaleString('en-US'),
  lines = [],
  subtotalCents = 0,
  taxCents = 0,
  totalCents = 0,
  tender = '',
  changeCents = 0,
  footer = 'Thank you for shipping with us!',
  kickDrawer = false,
  cashDrawerPin = 0,
  paperWidth = '80mm',
} = {}) {
  const cols = columnsForWidth(paperWidth);
  const chunks = [];
  const push = buf => chunks.push(typeof buf === 'string' ? Buffer.from(buf, 'ascii') : buf);

  // Initialize printer
  push(Buffer.from([0x1b, 0x40]));
  // Center + Bold + Double-height store header
  push(Buffer.from([0x1b, 0x61, 0x01, 0x1b, 0x45, 0x01, 0x1d, 0x21, 0x01]));
  push(cleanAscii(businessName, cols) + '\n');
  push(Buffer.from([0x1d, 0x21, 0x00, 0x1b, 0x45, 0x00]));
  if (businessAddress) push(cleanAscii(businessAddress, cols) + '\n');
  push(cleanAscii(timestamp, cols) + '\n');
  if (receiptNumber) push('Receipt: ' + cleanAscii(receiptNumber, Math.max(10, cols - 9)) + '\n');
  for (const detail of saleDetails) push(cleanAscii(detail, cols) + '\n');

  // Left align body
  push(Buffer.from([0x1b, 0x61, 0x00]));
  push('-'.repeat(cols) + '\n');
  for (const line of Array.isArray(lines) ? lines : []) {
    const qty = Number(line?.quantity || 1);
    const label = (qty !== 1 ? `${qty}x ` : '') + String(line?.name || line?.description || 'Item');
    const amount = fmtMoney(Number.isSafeInteger(line?.totalCents) ? line.totalCents : 0);
    push(padTwoCol(label, amount, cols) + '\n');
  }
  push('-'.repeat(cols) + '\n');
  push(padTwoCol('Subtotal', fmtMoney(subtotalCents), cols) + '\n');
  if (taxCents) push(padTwoCol('Tax', fmtMoney(taxCents), cols) + '\n');
  push(Buffer.from([0x1b, 0x45, 0x01]));
  push(padTwoCol('TOTAL', fmtMoney(totalCents), cols) + '\n');
  push(Buffer.from([0x1b, 0x45, 0x00]));
  if (tender) push(padTwoCol('Payment', cleanAscii(tender, Math.max(12, cols - 10)), cols) + '\n');
  if (changeCents > 0) push(padTwoCol('Change Due', fmtMoney(changeCents), cols) + '\n');
  if (refundedCents > 0) push(padTwoCol('Refunded since sale', fmtMoney(refundedCents), cols) + '\n');

  // Footer + feed + partial cut (GS V 66 0)
  push('\n');
  push(Buffer.from([0x1b, 0x61, 0x01]));
  push(cleanAscii(footer, cols) + '\n\n\n\n');
  push(Buffer.from([0x1d, 0x56, 0x42, 0x00]));

  if (kickDrawer) {
    push(buildCashDrawerKickBytes({pin: cashDrawerPin, protocol: 'escpos'}));
  }
  return Buffer.concat(chunks);
}

/**
 * Pure Star Line Mode / StarPRNT thermal receipt generator
 * (Star TSP650II, TSP700II, TSP800II, TSP143IV, mC-Print2, mC-Print3, mC-Label2/3, mPOP, SP700).
 */
export function buildStarLineReceipt({
  businessName = 'ToughShip Counter',
  businessAddress = '',
  receiptNumber = '',
  saleDetails = [],
  refundedCents = 0,
  timestamp = new Date().toLocaleString('en-US'),
  lines = [],
  subtotalCents = 0,
  taxCents = 0,
  totalCents = 0,
  tender = '',
  changeCents = 0,
  footer = 'Thank you for shipping with us!',
  kickDrawer = false,
  cashDrawerPin = 0,
  paperWidth = '80mm',
} = {}) {
  const cols = columnsForWidth(paperWidth);
  const chunks = [];
  const push = buf => chunks.push(typeof buf === 'string' ? Buffer.from(buf, 'ascii') : buf);

  // Initialize Star printer
  push(Buffer.from([0x1b, 0x40])); // ESC @
  // Center alignment (ESC GS a 1) + Emphasized On (ESC E) + Double Height (ESC i 1 0)
  push(Buffer.from([0x1b, 0x1d, 0x61, 0x01, 0x1b, 0x45, 0x1b, 0x69, 0x01, 0x00]));
  push(cleanAscii(businessName, cols) + '\n');
  // Normal size (ESC i 0 0) + Emphasized Off (ESC F)
  push(Buffer.from([0x1b, 0x69, 0x00, 0x00, 0x1b, 0x46]));
  if (businessAddress) push(cleanAscii(businessAddress, cols) + '\n');
  push(cleanAscii(timestamp, cols) + '\n');
  if (receiptNumber) push('Receipt: ' + cleanAscii(receiptNumber, Math.max(10, cols - 9)) + '\n');
  for (const detail of saleDetails) push(cleanAscii(detail, cols) + '\n');

  // Left align body (ESC GS a 0)
  push(Buffer.from([0x1b, 0x1d, 0x61, 0x00]));
  push('-'.repeat(cols) + '\n');
  for (const line of Array.isArray(lines) ? lines : []) {
    const qty = Number(line?.quantity || 1);
    const label = (qty !== 1 ? `${qty}x ` : '') + String(line?.name || line?.description || 'Item');
    const amount = fmtMoney(Number.isSafeInteger(line?.totalCents) ? line.totalCents : 0);
    push(padTwoCol(label, amount, cols) + '\n');
  }
  push('-'.repeat(cols) + '\n');
  push(padTwoCol('Subtotal', fmtMoney(subtotalCents), cols) + '\n');
  if (taxCents) push(padTwoCol('Tax', fmtMoney(taxCents), cols) + '\n');
  push(Buffer.from([0x1b, 0x45])); // Bold on
  push(padTwoCol('TOTAL', fmtMoney(totalCents), cols) + '\n');
  push(Buffer.from([0x1b, 0x46])); // Bold off
  if (tender) push(padTwoCol('Payment', cleanAscii(tender, Math.max(12, cols - 10)), cols) + '\n');
  if (changeCents > 0) push(padTwoCol('Change Due', fmtMoney(changeCents), cols) + '\n');
  if (refundedCents > 0) push(padTwoCol('Refunded since sale', fmtMoney(refundedCents), cols) + '\n');

  // Centered footer + feed + Star Line feed-and-partial-cut (ESC d 3)
  push('\n');
  push(Buffer.from([0x1b, 0x1d, 0x61, 0x01]));
  push(cleanAscii(footer, cols) + '\n\n\n');
  push(Buffer.from([0x1b, 0x64, 0x03])); // ESC d 3 (feed to cutter & partial cut)

  if (kickDrawer) {
    push(buildCashDrawerKickBytes({pin: cashDrawerPin, protocol: 'star'}));
  }
  return Buffer.concat(chunks);
}

/**
 * Renders a crisp 203 DPI monochrome receipt bitmap (576px for 80mm / 384px for 58mm).
 * Used for Star TSP100 futurePRNT (Star Graphic / Raster mode) and Universal Windows GDI receipts.
 */
export function renderReceiptBitmap({
  businessName = 'ToughShip Counter',
  businessAddress = '',
  receiptNumber = '',
  saleDetails = [],
  refundedCents = 0,
  timestamp = new Date().toLocaleString('en-US'),
  lines = [],
  subtotalCents = 0,
  taxCents = 0,
  totalCents = 0,
  tender = '',
  changeCents = 0,
  footer = 'Thank you for shipping with us!',
  paperWidth = '80mm',
} = {}) {
  const is58 = paperWidth === '58mm';
  const width = is58 ? 384 : 576; // 203 DPI thermal head width
  const margin = is58 ? 10 : 16;
  const contentW = width - margin * 2;
  const cols = is58 ? 28 : 42;
  const scaleX = 2;
  const scaleY = 3;
  const rowStep = 30;
  const headerScaleX = is58 ? 2 : 3;
  const headerScaleY = is58 ? 4 : 5;

  const rows = [];
  rows.push({kind: 'header', text: cleanAscii(businessName, is58 ? 22 : 28)});
  if (businessAddress) rows.push({kind: 'center', text: cleanAscii(businessAddress, cols)});
  rows.push({kind: 'center', text: cleanAscii(timestamp, cols)});
  if (receiptNumber) rows.push({kind: 'center', text: 'Receipt: ' + cleanAscii(receiptNumber, Math.max(10, cols - 9))});
  for (const detail of saleDetails) rows.push({kind: 'center', text: cleanAscii(detail, cols)});
  rows.push({kind: 'rule'});
  for (const line of Array.isArray(lines) ? lines : []) {
    const qty = Number(line?.quantity || 1);
    const label = (qty !== 1 ? `${qty}x ` : '') + String(line?.name || line?.description || 'Item');
    const amount = fmtMoney(Number.isSafeInteger(line?.totalCents) ? line.totalCents : 0);
    rows.push({kind: 'pair', left: label, right: amount});
  }
  rows.push({kind: 'rule'});
  rows.push({kind: 'pair', left: 'Subtotal', right: fmtMoney(subtotalCents)});
  if (taxCents) rows.push({kind: 'pair', left: 'Tax', right: fmtMoney(taxCents)});
  rows.push({kind: 'total', left: 'TOTAL', right: fmtMoney(totalCents)});
  if (tender) rows.push({kind: 'pair', left: 'Payment', right: cleanAscii(tender, Math.max(12, cols - 10))});
  if (changeCents > 0) rows.push({kind: 'pair', left: 'Change Due', right: fmtMoney(changeCents)});
  if (refundedCents > 0) rows.push({kind: 'pair', left: 'Refunded since sale', right: fmtMoney(refundedCents)});
  rows.push({kind: 'gap'});
  rows.push({kind: 'center', text: cleanAscii(footer, cols)});

  let totalHeight = 24;
  for (const row of rows) {
    if (row.kind === 'header') totalHeight += headerScaleY * 7 + 14;
    else if (row.kind === 'rule') totalHeight += 16;
    else if (row.kind === 'gap') totalHeight += 16;
    else if (row.kind === 'total') totalHeight += rowStep + 8;
    else totalHeight += rowStep;
  }
  totalHeight += 64; // bottom paper feed clearance

  const canvas = createBitmapCanvas(width, totalHeight);
  let y = 18;
  for (const row of rows) {
    if (row.kind === 'header') {
      canvas.drawText(row.text, margin, y, {scaleX: headerScaleX, scaleY: headerScaleY, bold: true, maxWidth: contentW, align: 'center'});
      y += headerScaleY * 7 + 14;
    } else if (row.kind === 'center') {
      canvas.drawText(row.text, margin, y, {scaleX, scaleY, maxWidth: contentW, align: 'center'});
      y += rowStep;
    } else if (row.kind === 'rule') {
      canvas.fillRect(margin, y + 6, contentW, 2, true);
      y += 16;
    } else if (row.kind === 'gap') {
      y += 16;
    } else if (row.kind === 'total') {
      const line = padTwoCol(row.left, row.right, cols);
      canvas.drawText(line, margin, y, {scaleX, scaleY: scaleY + 1, bold: true});
      y += rowStep + 8;
    } else if (row.kind === 'pair') {
      const line = padTwoCol(row.left, row.right, cols);
      canvas.drawText(line, margin, y, {scaleX, scaleY});
      y += rowStep;
    }
  }

  const dpi = 203;
  return {
    width: canvas.width,
    height: canvas.height,
    rowBytes: canvas.rowBytes,
    bitmap: canvas.bitmap,
    dpi,
    widthInches: is58 ? 2.28 : 3.15,
    heightInches: Number((canvas.height / dpi).toFixed(2)),
    copies: 1,
  };
}

/**
 * Pure Star Graphic Mode (Star Raster) receipt generator for Star TSP100 / TSP143 / TSP143III futurePRNT.
 */
export function buildStarGraphicReceipt(options = {}) {
  const bitmap = renderReceiptBitmap(options);
  return encodeStarRaster(bitmap, {
    mode: 'receipt',
    cut: true,
    kickDrawer: options.kickDrawer === true,
    cashDrawerPin: options.cashDrawerPin === 1 ? 1 : 0,
  });
}

/**
 * Unified receipt builder supporting ESC/POS, Star Line/StarPRNT, Star Graphic (TSP100), and Windows GDI.
 */
export function buildReceiptPayload(options = {}) {
  const protocol = options.protocol || 'escpos';
  const paperWidth = options.paperWidth === '58mm' ? '58mm' : '80mm';
  const normalized = {...options, paperWidth};

  if (protocol === 'star-line') {
    return {
      transport: 'raw',
      protocol: 'star-line',
      paperWidth,
      dataBuffer: buildStarLineReceipt(normalized),
    };
  }
  if (protocol === 'star-graphic') {
    return {
      transport: 'raw',
      protocol: 'star-graphic',
      paperWidth,
      dataBuffer: buildStarGraphicReceipt(normalized),
    };
  }
  if (protocol === 'windows-gdi') {
    const bitmap = renderReceiptBitmap(normalized);
    const pngBuffer = encodeMonochromePng(bitmap);
    return {
      transport: 'gdi-image',
      protocol: 'windows-gdi',
      paperWidth,
      pngBuffer,
      widthInches: bitmap.widthInches,
      heightInches: bitmap.heightInches,
      dpi: bitmap.dpi,
    };
  }
  return {
    transport: 'raw',
    protocol: 'escpos',
    paperWidth,
    dataBuffer: buildEscPosReceipt(normalized),
  };
}
