import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import path from 'node:path';

import {
  classifyPrinter,
  isUsableLabelPrinter,
  resolveReceiptProtocol,
  resolveReceiptPaperWidth,
  resolveDrawerProtocol,
  resolveLabelProtocol,
} from '../dist/printer-hardware-core.mjs';
import {printerChoice} from '../dist/printer-choice-core.mjs';
import {
  listPrinters,
  printZpl,
  printLabel,
  printImageToWindowsPrinter,
  createTestLabel,
  PrintError,
} from '../lib/printer.mjs';
import {
  renderZplToBitmap,
  encodeMonochromePng,
  decodeImageToMonochromeBitmap,
  encodeStarRaster,
  encodeEscPosRaster,
  encodeTsplBitmap,
  encodeCode128Symbols,
} from '../lib/label-raster.mjs';
import {
  buildCashDrawerKickBytes,
  buildEscPosReceipt,
  buildStarLineReceipt,
  buildStarGraphicReceipt,
  buildReceiptPayload,
} from '../lib/receipt-protocols.mjs';
import {
  normalizePrinterRouting,
  createPrinterRoutingApi,
} from '../lib/printer-routing.mjs';
import {decodeLabelPng} from '../lib/ups-label-raster.mjs';
import {
  createHandlingLabelZpl,
  createRetailLabelZpl,
  createRetailPriceTagZpl,
} from '../lib/counter-utilities.mjs';
import {printerSnapshot, printerFingerprint} from '../lib/station-print-core.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createStationPrintStore} from '../lib/station-print-store.mjs';
import {createStationPrinter} from '../lib/station-print.mjs';
import {createSecurity} from '../lib/security.mjs';
import {easyPostCredentials, getEasyPostRates, createEasyPostShipment} from '../lib/easypost.mjs';
import {prepareShipment} from '../lib/shipping.mjs';

const STAR_TSP100 = {name: 'Star TSP100 Cutter (TSP143)', driverName: 'Star TSP100 futurePRNT', portName: 'USB002', status: '3'};
const STAR_TSP143IV = {name: 'Star TSP143IV', driverName: 'StarPRNT TSP143IV', portName: 'USB003', status: '3'};
const STAR_MCPRINT2 = {name: 'Star mC-Print2', driverName: 'Star mC-Print2', portName: 'USB004', status: '3'};
const STAR_MPOP = {name: 'Star mPOP', driverName: 'Star mPOP', portName: 'USB005', status: '3'};
const STAR_MCLABEL3 = {name: 'Star mC-Label3', driverName: 'Star mC-Label3', portName: 'USB006', status: '3', horizontalResolution: 203, verticalResolution: 203};
const STAR_TSP800 = {name: 'Star TSP800II', driverName: 'Star TSP800II (TSP847II)', portName: 'USB007', status: '3', horizontalResolution: 203, verticalResolution: 203};
const EPSON_TMT88 = {name: 'EPSON TM-T88VI Receipt', driverName: 'EPSON TM-T88VI Receipt', portName: 'ESDPRT001', status: '3'};
const EPSON_TMM10 = {name: 'EPSON TM-m10', driverName: 'EPSON TM-m10 Receipt', portName: 'ESDPRT002', status: '3'};
const EPSON_TML90 = {name: 'EPSON TM-L90', driverName: 'EPSON TM-L90 Label', portName: 'ESDPRT003', status: '3', horizontalResolution: 203, verticalResolution: 203};
const EPSON_TML100 = {name: 'EPSON TM-L100', driverName: 'EPSON TM-L100', portName: 'ESDPRT004', status: '3', horizontalResolution: 203, verticalResolution: 203};
const EPSON_CW4000 = {name: 'EPSON CW-C4000', driverName: 'EPSON CW-C4000 Series', portName: 'USB008', status: '3', horizontalResolution: 600, verticalResolution: 600};
const EPSON_CW6000_ZPL = {name: 'EPSON CW-C6000A ZPL', driverName: 'EPSON ColorWorks CW-C6000A ESC/Label ZPL 300dpi', portName: 'USB009', status: '3'};
const ZEBRA_ZD621 = {name: 'Back Zebra ZD621', driverName: 'ZDesigner ZD621-300dpi ZPL', portName: 'USB010', status: '3'};
const ZEBRA_ZP450 = {name: 'UPS ZP 450', driverName: 'ZDesigner ZP 450-200dpi', portName: 'USB011', status: '3', horizontalResolution: 203, verticalResolution: 203};
const ROLLO = {name: 'Rollo Printer', driverName: 'Rollo X1038', portName: 'USB012', status: '3', horizontalResolution: 203, verticalResolution: 203};
const DYMO_5XL = {name: 'DYMO LabelWriter 5XL', driverName: 'DYMO LabelWriter 5XL', portName: 'USB013', status: '3', horizontalResolution: 300, verticalResolution: 300};
const BROTHER_QL = {name: 'Brother QL-1110NWB', driverName: 'Brother QL-1110NWB', portName: 'WSD-123', status: '3', horizontalResolution: 300, verticalResolution: 300};
const MUNBYN = {name: 'MUNBYN ITPP941', driverName: 'MUNBYN Thermal Printer', portName: 'USB014', status: '3'};
const OFFICE_LASER = {name: 'HP LaserJet Pro M404dn', driverName: 'HP Universal Printing PCL 6', portName: 'IP_192.168.1.50', status: '3', horizontalResolution: 600, verticalResolution: 600};
const PDF_VIRTUAL = {name: 'Microsoft Print to PDF', driverName: 'Microsoft Print To PDF', portName: 'PORTPROMPT:', status: '3'};

function makeRunner(printers, result = {success: true, started: true, jobId: 88, errorCode: 0}) {
  const calls = [];
  const fn = async call => {
    calls.push(call);
    return JSON.stringify(call.operation === 'list' ? printers : result);
  };
  fn.calls = calls;
  return fn;
}

test('hardware classifier accurately detects Star, Epson, Zebra, Rollo, DYMO, Brother, MUNBYN, generic and virtual queues', () => {
  const tsp100 = classifyPrinter(STAR_TSP100);
  assert.equal(tsp100.vendor, 'star');
  assert.equal(tsp100.receiptProtocol, 'star-graphic');
  assert.equal(tsp100.drawerProtocol, 'star');
  assert.equal(tsp100.receiptPaperWidth, '80mm');
  assert.equal(tsp100.labelUsable, true);

  const tsp143iv = classifyPrinter(STAR_TSP143IV);
  assert.equal(tsp143iv.vendor, 'star');
  assert.equal(tsp143iv.receiptProtocol, 'star-line');
  assert.equal(tsp143iv.drawerProtocol, 'star');

  const mcPrint2 = classifyPrinter(STAR_MCPRINT2);
  assert.equal(mcPrint2.vendor, 'star');
  assert.equal(mcPrint2.receiptProtocol, 'star-line');
  assert.equal(mcPrint2.receiptPaperWidth, '58mm');

  const mpop = classifyPrinter(STAR_MPOP);
  assert.equal(mpop.vendor, 'star');
  assert.equal(mpop.receiptProtocol, 'star-line');
  assert.equal(mpop.receiptPaperWidth, '58mm');
  assert.equal(mpop.drawerProtocol, 'star');

  const mcLabel3 = classifyPrinter(STAR_MCLABEL3);
  assert.equal(mcLabel3.vendor, 'star');
  assert.equal(mcLabel3.category, 'hybrid');
  assert.equal(mcLabel3.labelProtocol, 'windows-gdi');
  assert.equal(mcLabel3.receiptProtocol, 'star-line');
  assert.equal(mcLabel3.labelUsable, true);

  const tsp800 = classifyPrinter(STAR_TSP800);
  assert.equal(tsp800.vendor, 'star');
  assert.equal(tsp800.category, 'hybrid');
  assert.equal(tsp800.labelUsable, true);

  const tmT88 = classifyPrinter(EPSON_TMT88);
  assert.equal(tmT88.vendor, 'epson');
  assert.equal(tmT88.receiptProtocol, 'escpos');
  assert.equal(tmT88.drawerProtocol, 'escpos');
  assert.equal(tmT88.receiptPaperWidth, '80mm');

  const tmM10 = classifyPrinter(EPSON_TMM10);
  assert.equal(tmM10.vendor, 'epson');
  assert.equal(tmM10.receiptProtocol, 'escpos');
  assert.equal(tmM10.receiptPaperWidth, '58mm');

  const tmL90 = classifyPrinter(EPSON_TML90);
  assert.equal(tmL90.vendor, 'epson');
  assert.equal(tmL90.category, 'hybrid');
  assert.equal(tmL90.labelProtocol, 'windows-gdi');
  assert.equal(tmL90.receiptProtocol, 'escpos');
  assert.equal(tmL90.labelUsable, true);

  const cw4000 = classifyPrinter(EPSON_CW4000);
  assert.equal(cw4000.vendor, 'epson');
  assert.equal(cw4000.category, 'label');
  assert.equal(cw4000.labelProtocol, 'windows-gdi');
  assert.equal(cw4000.effectiveDpi, 300);
  assert.equal(cw4000.labelUsable, true);

  const cw6000Zpl = classifyPrinter(EPSON_CW6000_ZPL);
  assert.equal(cw6000Zpl.vendor, 'epson');
  assert.equal(cw6000Zpl.labelProtocol, 'zpl');
  assert.equal(cw6000Zpl.dpi, 300);
  assert.equal(cw6000Zpl.supportsZpl, true);

  const zd621 = classifyPrinter(ZEBRA_ZD621);
  assert.equal(zd621.isZebra, true);
  assert.equal(zd621.model, 'ZD621');
  assert.equal(zd621.labelProtocol, 'zpl');
  assert.equal(zd621.dpi, 300);
  assert.equal(zd621.labelUsable, true);

  const zp450 = classifyPrinter(ZEBRA_ZP450);
  assert.equal(zp450.isZebra, true);
  assert.equal(zp450.model, 'ZP450');
  assert.equal(zp450.labelUsable, true);

  for (const hw of [ROLLO, DYMO_5XL, BROTHER_QL, MUNBYN, OFFICE_LASER]) {
    const choice = printerChoice(hw);
    assert.equal(choice.usable, true, `${hw.name} should be usable`);
    assert.ok(choice.label.includes(hw.name));
  }

  for (const bad of [
    PDF_VIRTUAL,
    {name: 'Generic Text', driverName: 'Generic / Text Only', portName: 'USB001'},
    {name: 'Old EPL Zebra', driverName: 'ZDesigner ZD421 EPL', portName: 'USB001'},
    {name: 'No DPI ZPL Zebra', driverName: 'ZDesigner ZD621 ZPL', portName: 'USB001'},
  ]) {
    const choice = printerChoice(bad);
    assert.equal(choice.usable, false, `${bad.name} must be rejected`);
    assert.ok(choice.reason.length > 0);
  }
});

test('Seiko MP-B queues use the Windows driver automatically and keep explicit language and paper choices', () => {
  for (const [driverName, model, category, width] of [
    ['SII MP-B20', 'MP-B20', 'receipt', '58mm'],
    ['Seiko MP-B21L', 'MP-B21L', 'hybrid', '58mm'],
    ['MP-B30', 'MP-B30', 'receipt', '80mm'],
    ['Seiko Instruments mp-b30l', 'MP-B30L', 'hybrid', '80mm'],
  ]) {
    const queue = {name: 'Mobile counter', driverName, portName: 'USB004'};
    const info = classifyPrinter(queue);
    assert.equal(info.vendorName, 'Seiko Instruments');
    assert.equal(info.model, model);
    assert.equal(info.category, category);
    assert.equal(info.isStar, false);
    assert.equal(resolveReceiptPaperWidth('auto', queue), width);
    assert.equal(resolveReceiptProtocol('auto', queue), 'windows-gdi');
    assert.equal(resolveLabelProtocol('auto', queue), 'windows-gdi');
    assert.equal(resolveDrawerProtocol('auto', queue), 'escpos');
  }
  const labeler = {name: 'SII MP-B30L', driverName: 'SII mobile driver'};
  assert.equal(resolveReceiptPaperWidth('58mm', labeler), '58mm');
  assert.equal(resolveReceiptProtocol('escpos', labeler), 'escpos');
  assert.equal(resolveLabelProtocol('zpl', labeler), 'zpl');
});

test('Star Line, Star Graphic (TSP100 futurePRNT), Epson ESC/POS, and Windows GDI receipt builders generate spec-accurate payloads', () => {
  const sample = {
    businessName: 'ToughShip Pack & Mail',
    businessAddress: '100 Main St, Seattle, WA 98101',
    receiptNumber: 'R-9001',
    lines: [
      {quantity: 1, name: 'UPS Ground Label', totalCents: 1850},
      {quantity: 2, name: 'Bubble Mailer', totalCents: 398},
    ],
    subtotalCents: 2248,
    taxCents: 36,
    totalCents: 2284,
    tender: 'CASH',
    changeCents: 716,
    kickDrawer: true,
    cashDrawerPin: 0,
  };

  // 1. Epson ESC/POS (80mm and 58mm)
  const esc80 = buildEscPosReceipt({...sample, paperWidth: '80mm'});
  assert.ok(esc80.subarray(0, 2).equals(Buffer.from([0x1b, 0x40])));
  assert.ok(esc80.includes(Buffer.from([0x1d, 0x56, 0x42, 0x00]))); // GS V partial cut
  assert.ok(esc80.subarray(-5).equals(Buffer.from([0x1b, 0x70, 0x00, 0x19, 0xfa]))); // Pin 2 kick
  const esc58 = buildEscPosReceipt({...sample, paperWidth: '58mm', cashDrawerPin: 1});
  assert.ok(esc58.toString('ascii').includes('-'.repeat(32)));
  assert.ok(esc58.subarray(-5).equals(Buffer.from([0x1b, 0x70, 0x01, 0x19, 0xfa]))); // Pin 5 kick

  // 2. Star Line / StarPRNT (80mm and 58mm)
  const starLine = buildStarLineReceipt({...sample, paperWidth: '80mm'});
  assert.ok(starLine.subarray(0, 2).equals(Buffer.from([0x1b, 0x40]))); // ESC @
  assert.ok(starLine.includes(Buffer.from([0x1b, 0x1d, 0x61, 0x01]))); // ESC GS a 1 (center)
  assert.ok(starLine.includes(Buffer.from([0x1b, 0x45]))); // ESC E (bold on)
  assert.ok(starLine.includes(Buffer.from([0x1b, 0x46]))); // ESC F (bold off)
  assert.ok(starLine.includes(Buffer.from([0x1b, 0x64, 0x03]))); // ESC d 3 (feed & partial cut)
  assert.equal(starLine[starLine.length - 1], 0x07); // BEL drawer 1
  const starLinePin5 = buildStarLineReceipt({...sample, paperWidth: '58mm', cashDrawerPin: 1});
  assert.equal(starLinePin5[starLinePin5.length - 1], 0x1a); // SUB drawer 2

  // 3. Star Graphic / TSP100 futurePRNT Raster Mode
  const starGraphic = buildStarGraphicReceipt({...sample, paperWidth: '80mm'});
  assert.ok(starGraphic.includes(Buffer.from([0x1b, 0x2a, 0x72, 0x52]))); // ESC * r R
  assert.ok(starGraphic.includes(Buffer.from([0x1b, 0x2a, 0x72, 0x41]))); // ESC * r A
  assert.ok(starGraphic.includes(Buffer.from([0x1b, 0x2a, 0x72, 0x45, 0x31, 0x33, 0x00]))); // EOT partial cut
  assert.ok(starGraphic.includes(Buffer.from([0x1b, 0x2a, 0x72, 0x44, 0x31, 0x00]))); // Drawer 1 drive
  assert.ok(starGraphic.includes(Buffer.from([0x1b, 0x0c, 0x04]))); // ESC FF EOT
  assert.ok(starGraphic.includes(Buffer.from([0x1b, 0x2a, 0x72, 0x42]))); // ESC * r B

  // 4. Universal Windows Driver (GDI) Receipt PNG
  const gdiReceipt = buildReceiptPayload({...sample, protocol: 'windows-gdi', paperWidth: '58mm'});
  assert.equal(gdiReceipt.transport, 'gdi-image');
  assert.equal(gdiReceipt.widthInches, 2.28);
  assert.ok(gdiReceipt.pngBuffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])));
  const decoded = decodeLabelPng(gdiReceipt.pngBuffer, {
    checkSize(w, h) { assert.equal(w, 384); assert.ok(h > 200); },
  });
  assert.equal(decoded.width, 384);

  // 5. Cash drawer standalone bytes for Star vs ESC/POS
  assert.deepEqual([...buildCashDrawerKickBytes({pin: 0, protocol: 'star'})], [0x07]);
  assert.deepEqual([...buildCashDrawerKickBytes({pin: 1, protocol: 'star'})], [0x1a]);
  assert.deepEqual([...buildCashDrawerKickBytes({pin: 0, protocol: 'escpos'})], [0x1b, 0x70, 0x00, 0x19, 0xfa]);
});

test('ZPL subset rasterizer, Code 128 encoder, PNG encoder, Star Raster, ESC/POS Raster, and TSPL2 preserve crisp pixels', () => {
  // Code 128 symbols check (numeric Code C + subset B)
  const symsC = encodeCode128Symbols('>;123456');
  assert.equal(symsC[0], 105); // Start C
  assert.equal(symsC.at(-1), 106); // Stop
  const symsB = encodeCode128Symbols('>:ABC-123');
  assert.equal(symsB[0], 104); // Start B
  assert.equal(symsB.at(-1), 106); // Stop

  // Render Test Label, Handling Label, Retail Barcode Sticker, and Retail Price Tag
  const testZpl = Buffer.from(createTestLabel({dpi: 203}), 'base64');
  const testBmp = renderZplToBitmap(testZpl, {dpi: 203});
  assert.equal(testBmp.width, 812);
  assert.equal(testBmp.height, 1218);
  assert.ok(testBmp.bitmap.some(b => b !== 0));

  const handling = createHandlingLabelZpl({presetId: 'fragile', barcode: 'BOX-1001'}, {dpi: 203});
  const handlingBmp = renderZplToBitmap(Buffer.from(handling.zplBase64, 'base64'), {dpi: 203});
  assert.equal(handlingBmp.width, 812);
  assert.ok(handlingBmp.bitmap.some(b => b !== 0));

  const retail = createRetailLabelZpl({presetId: 'custom', title: 'TAG', note: 'Tape Roll', barcode: '012345678905'}, {dpi: 203, labelSizeId: '2x1', productName: 'Packing Tape', quantity: 5});
  const retailBmp = renderZplToBitmap(Buffer.from(retail.zplBase64, 'base64'), {dpi: 203});
  assert.equal(retailBmp.width, 406);
  assert.equal(retailBmp.height, 203);
  assert.equal(retailBmp.copies, 5);

  const priceTag = createRetailPriceTagZpl({presetId: 'custom', title: 'PRICE', note: 'Box', barcode: '12345678'}, {dpi: 300, labelSizeId: '2.25x1.25', productName: 'Small Box', unitPriceCents: 499, showBarcode: true, quantity: 3});
  const priceBmp = renderZplToBitmap(Buffer.from(priceTag.zplBase64, 'base64'), {dpi: 300});
  assert.equal(priceBmp.width, 675);
  assert.equal(priceBmp.height, 375);
  assert.equal(priceBmp.copies, 3);

  // Round-trip 1-bit PNG encoding & decoding
  const png = encodeMonochromePng(testBmp);
  const redecoded = decodeImageToMonochromeBitmap(png, {targetDpi: 203});
  assert.equal(redecoded.width, 812);
  assert.equal(redecoded.height, 1218);
  assert.ok(redecoded.bitmap.equals(testBmp.bitmap));

  // Verify Star Raster for labels uses EOT '1' (no adhesive cut!)
  const starLbl = encodeStarRaster(testBmp, {mode: 'label', cut: false});
  assert.ok(starLbl.includes(Buffer.from([0x1b, 0x2a, 0x72, 0x45, 0x31, 0x00])));
  assert.ok(!starLbl.includes(Buffer.from([0x1b, 0x2a, 0x72, 0x45, 0x31, 0x33, 0x00])));

  // Verify ESC/POS Raster for Epson TM-L90/TM-L100 uses GS v 0 + FF (no adhesive cut!)
  const escLbl = encodeEscPosRaster(testBmp, {mode: 'label', cut: false});
  assert.ok(escLbl.includes(Buffer.from([0x1d, 0x76, 0x30, 0x00])));
  assert.equal(escLbl[escLbl.length - 1], 0x0c); // FF die-cut feed
  assert.ok(!escLbl.includes(Buffer.from([0x1d, 0x56]))); // never GS V cut on adhesive label

  // Verify TSPL2 output
  const tspl = encodeTsplBitmap(retailBmp);
  const tsplAscii = tspl.toString('latin1');
  assert.ok(tsplAscii.startsWith('SIZE 2 , 1\r\nGAP 0.12 , 0\r\n'));
  assert.ok(tsplAscii.includes('BITMAP 0,0,51,203,0,'));
  assert.ok(tsplAscii.endsWith('\r\nPRINT 5,1\r\n'));

  // Reject carrier-only complex ZPL 2D symbologies so barcodes are never silently omitted
  assert.throws(() => renderZplToBitmap('^XA^FO10,10^BD2^FDMAXICODE^FS^XZ'), err => err.code === 'ZPL_CONVERSION_UNSUPPORTED');
});

test('printLabel / printZpl routes smoothly to Star, Epson, Zebra ZD621, Rollo, DYMO, Brother and raw raster protocols', async () => {
  const zpl203 = createTestLabel({dpi: 203});
  const zpl300 = createTestLabel({dpi: 300});

  // 1. Zebra ZD621 300dpi -> native RAW ZPL
  const runZebra = makeRunner([ZEBRA_ZD621]);
  const resZebra = await printZpl({printerName: ZEBRA_ZD621.name, dataBase64: zpl300}, {runner: runZebra, expectedDpi: 300});
  assert.equal(resZebra.status, 'queued');
  assert.equal(runZebra.calls[1].operation, 'print');
  assert.equal(JSON.parse(runZebra.calls[1].input).dataBase64, zpl300);

  // 2. Epson ColorWorks CW-C4000 -> Win32 GDI with exact 4x6 PNG
  const runEpsonCw = makeRunner([EPSON_CW4000]);
  const resEpsonCw = await printLabel({printerName: EPSON_CW4000.name, dataBase64: zpl300}, {runner: runEpsonCw, expectedDpi: 300});
  assert.equal(resEpsonCw.status, 'queued');
  assert.equal(runEpsonCw.calls[1].operation, 'print-gdi');
  const cwPayload = JSON.parse(runEpsonCw.calls[1].input);
  assert.equal(cwPayload.widthInches, 4);
  assert.equal(cwPayload.heightInches, 6);
  assert.ok(Buffer.from(cwPayload.imageBase64, 'base64').subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])));

  // 3. Star mC-Label3 -> Windows Driver GDI by default, OR Star Raster when requested
  const runStarGdi = makeRunner([STAR_MCLABEL3]);
  assert.equal((await printLabel({printerName: STAR_MCLABEL3.name, dataBase64: zpl203}, {runner: runStarGdi})).status, 'queued');
  assert.equal(runStarGdi.calls[1].operation, 'print-gdi');

  const runStarRaw = makeRunner([STAR_MCLABEL3]);
  assert.equal((await printLabel({printerName: STAR_MCLABEL3.name, dataBase64: zpl203}, {runner: runStarRaw, labelProtocol: 'star-raster'})).status, 'queued');
  assert.equal(runStarRaw.calls[1].operation, 'print');
  assert.ok(Buffer.from(JSON.parse(runStarRaw.calls[1].input).dataBase64, 'base64').includes(Buffer.from([0x1b, 0x2a, 0x72, 0x41])));

  // 4. Epson TM-L90 / TM-L100 -> ESC/POS Raster (GS v 0 + FF) when selected
  const runTml = makeRunner([EPSON_TML90]);
  assert.equal((await printLabel({printerName: EPSON_TML90.name, dataBase64: zpl203}, {runner: runTml, labelProtocol: 'escpos-raster'})).status, 'queued');
  assert.equal(runTml.calls[1].operation, 'print');
  const tmlRaw = Buffer.from(JSON.parse(runTml.calls[1].input).dataBase64, 'base64');
  assert.ok(tmlRaw.includes(Buffer.from([0x1d, 0x76, 0x30, 0x00])));
  assert.equal(tmlRaw.at(-1), 0x0c);

  // 5. Rollo / DYMO 5XL / Brother QL-1110NWB -> direct carrier PNG passes unchanged to GDI
  const carrierPngBase64 = encodeMonochromePng(renderZplToBitmap(Buffer.from(zpl203, 'base64'), {dpi: 203})).toString('base64');
  for (const hw of [ROLLO, DYMO_5XL, BROTHER_QL, STAR_TSP800]) {
    const runHw = makeRunner([hw]);
    const res = await printLabel({printerName: hw.name, labelFormat: 'PNG', imageBase64: carrierPngBase64}, {runner: runHw});
    assert.equal(res.status, 'queued');
    assert.equal(runHw.calls[1].operation, 'print-gdi');
    assert.equal(JSON.parse(runHw.calls[1].input).imageBase64, carrierPngBase64);
  }
});

test('printer-routing API auto-detects Star Graphic, Star Line, Epson ESC/POS, Windows GDI receipts, cash drawers, and test labels', async () => {
  const store = createMemoryStore();
  const security = createSecurity({store});
  const printers = [STAR_TSP100, STAR_MCPRINT2, EPSON_TMT88, STAR_MCLABEL3, EPSON_CW4000, OFFICE_LASER];
  const rawCalls = [];
  const gdiCalls = [];
  const labelCalls = [];

  const api = createPrinterRoutingApi({
    store,
    security: {
      requireManager() {},
      rateLimit() {},
    },
    listPrintersImpl: async () => printers,
    sendRawImpl: async req => { rawCalls.push(req); return {status: 'queued', windowsJobId: 100 + rawCalls.length, printerName: req.printerName}; },
    printImageImpl: async req => { gdiCalls.push(req); return {status: 'queued', windowsJobId: 200 + gdiCalls.length, printerName: req.printerName}; },
    printLabelImpl: async (req, opts) => { labelCalls.push({req, opts}); return {status: 'queued', windowsJobId: 300 + labelCalls.length}; },
  });

  async function callApi(method, pathname, body) {
    let statusCode, payload;
    const res = {
      writeHead(code) { statusCode = code; },
      end(str) { payload = JSON.parse(str); },
    };
    await api.handle({method}, res, new URL('http://127.0.0.1' + pathname), {}, body);
    return {statusCode, payload};
  }

  // Save routing with Star TSP100 + Star mC-Label3
  const saved = await callApi('POST', '/api/printer-routing', {
    label4x6: STAR_MCLABEL3.name,
    labelProtocol: 'auto',
    receipt80mm: STAR_TSP100.name,
    receiptProtocol: 'auto',
    receiptPaperWidth: 'auto',
    drawerProtocol: 'auto',
    autoKickDrawerOnCash: true,
    cashDrawerPin: 0,
  });
  assert.equal(saved.statusCode, 200);
  assert.equal(saved.payload.routing.receipt80mm, STAR_TSP100.name);

  // Kick drawer on Star TSP100 -> sends 0x07 (BEL), NOT ESC p!
  const kickStar = await callApi('POST', '/api/printer-routing/kick-drawer', {});
  assert.equal(kickStar.statusCode, 200);
  assert.equal(kickStar.payload.drawerProtocol, 'star');
  assert.deepEqual([...Buffer.from(rawCalls.at(-1).dataBase64, 'base64')], [0x07]);

  // Test receipt on Star TSP100 -> Star Graphic Mode raster stream!
  const rcptStarGraphic = await callApi('POST', '/api/printer-routing/test-receipt', {kickDrawer: true});
  assert.equal(rcptStarGraphic.statusCode, 200);
  assert.equal(rcptStarGraphic.payload.protocol, 'star-graphic');
  assert.equal(rcptStarGraphic.payload.paperWidth, '80mm');
  assert.ok(Buffer.from(rawCalls.at(-1).dataBase64, 'base64').includes(Buffer.from([0x1b, 0x2a, 0x72, 0x41])));

  // Test receipt on Star mC-Print2 -> auto-detects Star Line + 58mm!
  const rcptMcPrint2 = await callApi('POST', '/api/printer-routing/test-receipt', {printerName: STAR_MCPRINT2.name});
  assert.equal(rcptMcPrint2.statusCode, 200);
  assert.equal(rcptMcPrint2.payload.protocol, 'star-line');
  assert.equal(rcptMcPrint2.payload.paperWidth, '58mm');

  // Kick drawer on Epson TM-T88VI -> auto-detects ESC/POS pulse!
  const kickEpson = await callApi('POST', '/api/printer-routing/kick-drawer', {printerName: EPSON_TMT88.name, cashDrawerPin: 1});
  assert.equal(kickEpson.statusCode, 200);
  assert.equal(kickEpson.payload.drawerProtocol, 'escpos');
  assert.deepEqual([...Buffer.from(rawCalls.at(-1).dataBase64, 'base64')], [0x1b, 0x70, 0x01, 0x19, 0xfa]);

  // Test receipt on standard office laser -> auto-detects Windows GDI!
  const rcptGdi = await callApi('POST', '/api/printer-routing/test-receipt', {printerName: OFFICE_LASER.name});
  assert.equal(rcptGdi.statusCode, 200);
  assert.equal(rcptGdi.payload.protocol, 'windows-gdi');
  assert.equal(gdiCalls.length, 1);

  // Test 4x6 label on Star mC-Label3 and Epson ColorWorks CW-C4000
  const testLblStar = await callApi('POST', '/api/printer-routing/test-label', {printerName: STAR_MCLABEL3.name});
  assert.equal(testLblStar.statusCode, 200);
  assert.equal(testLblStar.payload.labelProtocol, 'windows-gdi');
  assert.equal(labelCalls.at(-1).req.printerName, STAR_MCLABEL3.name);

  const testLblEpson = await callApi('POST', '/api/printer-routing/test-label', {printerName: EPSON_CW4000.name});
  assert.equal(testLblEpson.statusCode, 200);
  assert.equal(testLblEpson.payload.dpi, 300);
});

test('station-print supports Star and Epson label printers with full fingerprint & test-confirmation invariants', async t => {
  // Legacy Zebra ZD421 snapshot retains exact 6-key format
  const legacyZd421 = {name: 'Zebra ZD421', driverName: 'ZDesigner ZD421-203dpi ZPL', portName: 'USB001', dpi: 203, isZebra: true, model: 'ZD421'};
  assert.deepEqual(Object.keys(printerSnapshot(legacyZd421)).sort(), ['dpi', 'driverName', 'isZebra', 'model', 'name', 'portName']);

  // Star mC-Label3 and Epson ColorWorks snapshots are idempotent
  for (const hw of [STAR_MCLABEL3, EPSON_CW4000, EPSON_TML90, ROLLO]) {
    const snap = printerSnapshot(hw);
    assert.deepEqual(printerSnapshot(snap), snap);
  }

  const store = createMemoryStore();
  const queueStore = await createStationPrintStore({memory: true});
  const printed = [];
  const stationPrinter = createStationPrinter({
    store,
    queueStore,
    nativePrinter: {
      listPrinters: async () => [EPSON_CW4000],
      printZpl: async (req, opts) => {
        opts.assertCurrent();
        printed.push({req, opts});
        return {status: 'queued', windowsJobId: 501};
      },
    },
  });
  await stationPrinter.ready;
  t.after(() => stationPrinter.stop());

  await stationPrinter.saveShippingConfig({
    printerName: EPSON_CW4000.name,
    dpi: 300,
    widthInches: 4,
    heightInches: 6,
    labelProtocol: 'windows-gdi',
    enabledCarriers: ['ups', 'fedex', 'usps'],
  });
  assert.equal(store.read().shipping.printerFingerprint, printerFingerprint(EPSON_CW4000));

  const testId = randomUUID();
  const testRes = await stationPrinter.printZpl(
    {printerName: EPSON_CW4000.name, dataBase64: createTestLabel({dpi: 300}), documentName: 'Epson ColorWorks Test'},
    {expectedDpi: 300, operation: {sourceKind: 'test', sourceId: testId, attemptId: testId, sequenceNumber: 1, requestId: testId}, assertCurrent: () => true}
  );
  assert.equal(testRes.status, 'queued');
  await stationPrinter.recordTest({test: {id: testId, windowsJobId: 501}, printer: testRes.destination.printer});
  await stationPrinter.confirmTest({testId});
  assert.ok(stationPrinter.shippingConfig().verifiedAt);

  // Now print a carrier-native PNG label through station-print!
  const pngBase64 = encodeMonochromePng(renderZplToBitmap(Buffer.from(createTestLabel({dpi: 300}), 'base64'), {dpi: 300})).toString('base64');
  const shipOpId = randomUUID();
  const shipRes = await stationPrinter.printZpl(
    {printerName: EPSON_CW4000.name, labelFormat: 'PNG', imageBase64: pngBase64, dataBase64: pngBase64, documentName: 'Carrier PNG Label'},
    {expectedDpi: 300, operation: {sourceKind: 'shipment', sourceId: shipOpId, attemptId: shipOpId, sequenceNumber: 1, requestId: shipOpId}, assertCurrent: () => true}
  );
  assert.equal(shipRes.status, 'queued');
  assert.equal(printed.at(-1).req.labelFormat, 'PNG');
});

test('EasyPost requests carrier-native PNG labels automatically for Star, Epson, Rollo, and Windows Driver label printers', async () => {
  const data = {
    easypost: {
      apiKey: 'EZAK123456789012345678901234',
      environment: 'production',
      resaleConfirmed: true,
      carrierAccounts: {fedex: 'ca_1234567890', ups: 'ca_0987654321'},
      optionalCarriers: {usps: false, dhl: false},
    },
    shipping: {
      printerName: EPSON_CW4000.name,
      dpi: 300,
      labelProtocol: 'windows-gdi',
    },
  };
  const creds = easyPostCredentials(data, 'fedex');
  assert.equal(creds.labelFormat, 'PNG');

  const contactObj = {name: 'Alex Morgan', company: '', phone: '3105550100', email: ''};
  const prepared = prepareShipment(
    {
      quote: {carrier: 'fedex', serviceCode: 'FEDEX_GROUND'},
      carrierOptions: {provider: 'easypost'},
      shipment: {
        origin: {countryCode: 'US', postalCode: '98101', city: 'Seattle', state: 'WA', streetLines: ['100 Main St'], contact: {name: 'Store Desk', company: '', phone: '2065550100', email: ''}},
        destination: {countryCode: 'US', postalCode: '90210', city: 'Beverly Hills', state: 'CA', streetLines: ['200 Rodeo Dr'], contact: contactObj},
        weight: {pounds: 2},
        dimensions: {length: 10, width: 8, height: 6, unit: 'IN'},
        packaging: 'CUSTOM',
        pickupMethod: 'dropoff',
        signature: 'none',
        shipDate: '2026-12-02',
        contents: {kind: 'goods', description: 'Books', valueCents: 2500},
        contentsScreening: {version: 1, answer: 'ordinary', categories: [], confirmed: true},
      },
    },
    {contentsAllowed: true, recipientContact: contactObj},
    {dpi: 300, labelProtocol: 'windows-gdi'},
    randomUUID()
  );
  assert.equal(prepared.label.format, 'PNG');
  assert.equal(prepared.label.dpi, 300);

  // Verify EasyPost rate + purchase flow requests and downloads carrier-native PNG
  const samplePng = encodeMonochromePng(renderZplToBitmap(Buffer.from(createTestLabel({dpi: 203}), 'base64'), {dpi: 203}));
  let sentLabelFormat = null;
  let storedShipment = null;
  const fetchImpl = async (url, init = {}) => {
    if (url === 'https://api.easypost.com/v2/shipments' && init.method === 'POST') {
      const body = JSON.parse(init.body);
      sentLabelFormat = body.shipment.options.label_format;
      storedShipment = {
        id: 'shp_1234567890abcdef',
        mode: 'production',
        reference: body.shipment.reference,
        to_address: body.shipment.to_address,
        from_address: body.shipment.from_address,
        return_address: body.shipment.return_address,
        parcel: body.shipment.parcel,
        options: body.shipment.options,
        rates: [{id: 'rate_1234567890abcdef', mode: 'production', carrier: 'FedEx', carrier_account_id: 'ca_1234567890', service: 'FEDEX_GROUND', rate: '12.50', currency: 'USD', delivery_days: 3}],
      };
      return new Response(JSON.stringify(storedShipment), {status: 200, headers: {'Content-Type': 'application/json'}});
    }
    if (url === 'https://api.easypost.com/v2/shipments/shp_1234567890abcdef' && (!init.method || init.method === 'GET')) {
      return new Response(JSON.stringify(storedShipment), {status: 200, headers: {'Content-Type': 'application/json'}});
    }
    if (url === 'https://api.easypost.com/v2/shipments/shp_1234567890abcdef/buy' && init.method === 'POST') {
      return new Response(JSON.stringify({
        ...storedShipment,
        tracking_code: '794644790138',
        selected_rate: storedShipment.rates[0],
        postage_label: {
          id: 'pl_1234567890abcdef',
          label_size: '4x6',
          label_resolution: 300,
          label_png_url: 'https://easypost-files.s3.us-west-2.amazonaws.com/files/postage_label/test-epson-label.png',
        },
        forms: [],
      }), {status: 200, headers: {'Content-Type': 'application/json'}});
    }
    if (url.endsWith('/test-epson-label.png')) {
      return new Response(samplePng, {status: 200, headers: {'Content-Type': 'image/png'}});
    }
    throw new Error('Unexpected fetch URL: ' + url);
  };

  const rateResult = await getEasyPostRates(prepared, creds, {fetchImpl});
  assert.equal(sentLabelFormat, 'PNG');
  assert.equal(rateResult.rates.length, 1);
  prepared.carrierOptions = rateResult.rates[0].carrierOptions;
  const bought = await createEasyPostShipment(prepared, creds, {fetchImpl});
  assert.equal(bought.labels.length, 1);
  assert.equal(bought.labels[0].format, 'PNG');
  assert.equal(bought.labels[0].dataBase64, samplePng.toString('base64'));
});

test('Windows Win32 GDI image printer interop compiles cleanly without opening a queue', {skip: process.platform !== 'win32'}, async () => {
  const zpl203 = createTestLabel({dpi: 203});
  const runEpson = makeRunner([EPSON_CW4000]);
  await printLabel({printerName: EPSON_CW4000.name, dataBase64: zpl203}, {runner: runEpson});
  const gdiCall = runEpson.calls.find(c => c.operation === 'print-gdi');
  const source = gdiCall.script.match(/Add-Type -ReferencedAssemblies System\.Drawing -TypeDefinition @'\r?\n([\s\S]*?)\r?\n'@/)[1];
  const systemDirectory = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0');
  const result = await new Promise((resolve, reject) => {
    const script = "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Drawing; [Console]::InputEncoding=[Text.Encoding]::UTF8; $source=[Console]::In.ReadToEnd(); Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition $source; [Console]::Out.Write([Runtime.InteropServices.Marshal]::SizeOf([type][ShipSimpleGdiPrinter+DOCINFOW]))";
    const child = spawn(path.join(systemDirectory, 'powershell.exe'), ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script], {windowsHide: true, env: {...process.env, PSModulePath: path.join(systemDirectory, 'Modules')}, stdio: ['pipe', 'pipe', 'pipe']});
    let output = '';
    child.stdout.on('data', v => { output += v; });
    child.stderr.resume();
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve(output.trim()) : reject(new Error('Windows GDI print interop did not compile.')));
    child.stdin.end(source);
  });
  assert.equal(Number(result), process.arch === 'ia32' ? 20 : 40);
});
