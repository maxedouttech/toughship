// ShipSimple 3.0 3-Printer Auto-Routing & ESC/POS Cash Drawer Kick Engine
import {listPrinters, sendRawPrinterBytes, PrintError} from './printer.mjs';

export const DEFAULT_PRINTER_ROUTING = Object.freeze({
  label4x6: '',
  receipt80mm: '',
  letterLaser: '',
  autoKickDrawerOnCash: false,
  cashDrawerPin: 0, // 0 = Pin 2 (Epson/Star standard), 1 = Pin 5
  updatedAt: null,
});

function cleanPrinterName(value) {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string') throw new PrintError('INVALID_PRINTER', 'Printer name must be text.');
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (cleaned.length > 200) throw new PrintError('INVALID_PRINTER', 'Printer name is too long.');
  return cleaned;
}

export function normalizePrinterRouting(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new PrintError('INVALID_PRINTER_ROUTING', 'Send a valid printer routing profile.');
  }
  const pin = input.cashDrawerPin === 1 || input.cashDrawerPin === '1' ? 1 : 0;
  return {
    label4x6: cleanPrinterName(input.label4x6),
    receipt80mm: cleanPrinterName(input.receipt80mm),
    letterLaser: cleanPrinterName(input.letterLaser),
    autoKickDrawerOnCash: input.autoKickDrawerOnCash === true,
    cashDrawerPin: pin,
    updatedAt: typeof input.updatedAt === 'number' && Number.isFinite(input.updatedAt) ? input.updatedAt : null,
  };
}

/**
 * Standard ESC/POS cash drawer kick pulse:
 * ESC p m t1 t2 -> 0x1B 0x70 [pin: 0x00|0x01] [on: 0x19 (50ms)] [off: 0xFA (500ms)]
 */
export function buildCashDrawerKickBytes({pin = 0} = {}) {
  const m = pin === 1 ? 0x01 : 0x00;
  return Buffer.from([0x1b, 0x70, m, 0x19, 0xfa]);
}

function escPosAscii(text, maxLen = 42) {
  return String(text ?? '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function padTwoCol(left, right, width = 42) {
  const l = escPosAscii(left, width - 2);
  const r = escPosAscii(right, width - 2);
  const space = Math.max(1, width - l.length - r.length);
  return l.slice(0, Math.max(0, width - r.length - 1)) + ' '.repeat(space) + r;
}

function fmtMoney(cents) {
  const n = Number.isSafeInteger(cents) ? cents : 0;
  return (n < 0 ? '-$' : '$') + (Math.abs(n) / 100).toFixed(2);
}

/**
 * Pure ESC/POS 80mm thermal receipt generator (42-column Font A, full cut, optional drawer kick).
 */
export function buildEscPosReceipt({
  businessName = 'ShipSimple Counter',
  businessAddress = '',
  receiptNumber = '',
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
} = {}) {
  const chunks = [];
  const push = buf => chunks.push(typeof buf === 'string' ? Buffer.from(buf, 'ascii') : buf);

  // Initialize printer
  push(Buffer.from([0x1b, 0x40]));
  // Center + Bold + Double-height store header
  push(Buffer.from([0x1b, 0x61, 0x01, 0x1b, 0x45, 0x01, 0x1d, 0x21, 0x01]));
  push(escPosAscii(businessName, 42) + '\n');
  push(Buffer.from([0x1d, 0x21, 0x00, 0x1b, 0x45, 0x00]));
  if (businessAddress) push(escPosAscii(businessAddress, 42) + '\n');
  push(escPosAscii(timestamp, 42) + '\n');
  if (receiptNumber) push('Receipt: ' + escPosAscii(receiptNumber, 32) + '\n');

  // Left align body
  push(Buffer.from([0x1b, 0x61, 0x00]));
  push('-'.repeat(42) + '\n');
  for (const line of Array.isArray(lines) ? lines : []) {
    const qty = Number(line?.quantity || 1);
    const label = (qty !== 1 ? `${qty}x ` : '') + String(line?.name || line?.description || 'Item');
    const amount = fmtMoney(Number.isSafeInteger(line?.totalCents) ? line.totalCents : 0);
    push(padTwoCol(label, amount, 42) + '\n');
  }
  push('-'.repeat(42) + '\n');
  push(padTwoCol('Subtotal', fmtMoney(subtotalCents), 42) + '\n');
  if (taxCents) push(padTwoCol('Tax', fmtMoney(taxCents), 42) + '\n');
  push(Buffer.from([0x1b, 0x45, 0x01]));
  push(padTwoCol('TOTAL', fmtMoney(totalCents), 42) + '\n');
  push(Buffer.from([0x1b, 0x45, 0x00]));
  if (tender) push(padTwoCol('Payment', escPosAscii(tender, 22), 42) + '\n');
  if (changeCents > 0) push(padTwoCol('Change Due', fmtMoney(changeCents), 42) + '\n');

  // Footer
  push('\n');
  push(Buffer.from([0x1b, 0x61, 0x01]));
  push(escPosAscii(footer, 42) + '\n\n\n\n');
  // Partial paper cut (GS V 66 0)
  push(Buffer.from([0x1d, 0x56, 0x42, 0x00]));

  if (kickDrawer) {
    push(buildCashDrawerKickBytes({pin: cashDrawerPin}));
  }
  return Buffer.concat(chunks);
}

const sendJson = (res, status, data) => {
  res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
  res.end(JSON.stringify(data));
  return true;
};

export function createPrinterRoutingApi({store, security, getRegisterStore, now = Date.now, listPrintersImpl = listPrinters, sendRawImpl = sendRawPrinterBytes} = {}) {
  const getRouting = () => {
    const saved = store.read()?.printerRouting;
    if (!saved) return {...DEFAULT_PRINTER_ROUTING};
    try { return normalizePrinterRouting(saved); } catch { return {...DEFAULT_PRINTER_ROUTING}; }
  };

  return {
    getRouting,
    async handle(req, res, url, session, payload) {
      if (!url.pathname.startsWith('/api/printer-routing')) return false;

      if (req.method === 'GET' && url.pathname === '/api/printer-routing') {
        let printers = [];
        let inventoryAvailable = true;
        try {
          printers = await listPrintersImpl();
        } catch {
          inventoryAvailable = false;
        }
        return sendJson(res, 200, {
          routing: getRouting(),
          printers,
          inventoryAvailable,
          platform: process.platform,
        });
      }

      if (req.method === 'POST' && url.pathname === '/api/printer-routing') {
        security.requireManager(session);
        const next = normalizePrinterRouting({...payload, updatedAt: now()});
        await store.update(data => {
          data.printerRouting = next;
        }, {authorizeNow: () => security.requireManager(session)});
        return sendJson(res, 200, {routing: next});
      }

      if (req.method === 'POST' && url.pathname === '/api/printer-routing/kick-drawer') {
        security.rateLimit(session, 'cash-drawer-kick', {limit: 20, windowMs: 60000});
        const routing = getRouting();
        const printerName = cleanPrinterName(payload?.printerName) || routing.receipt80mm;
        if (!printerName) {
          throw new PrintError('RECEIPT_PRINTER_REQUIRED', 'Assign an 80mm thermal receipt printer in Printers & Drawer before opening the cash drawer.', {status: 409});
        }
        const pin = payload?.cashDrawerPin === 1 ? 1 : routing.cashDrawerPin;
        const dataBase64 = buildCashDrawerKickBytes({pin}).toString('base64');
        const result = await sendRawImpl({printerName, dataBase64, documentName: 'ShipSimple Cash Drawer Kick'});
        return sendJson(res, 200, {ok: true, ...result, pin});
      }

      if (req.method === 'POST' && url.pathname === '/api/printer-routing/print-sale') {
        security.rateLimit(session, 'print-sale-80mm', {limit: 30, windowMs: 60000});
        const routing = getRouting();
        const autoOnly = payload?.autoOnly === true;
        const printerName = cleanPrinterName(payload?.printerName) || routing.receipt80mm;
        if (!printerName) {
          if (autoOnly) return sendJson(res, 200, {skipped: true, reason: 'no_receipt_printer'});
          throw new PrintError('RECEIPT_PRINTER_REQUIRED', 'Assign an 80mm thermal receipt printer in Printers & Drawer first.', {status: 409});
        }
        if (autoOnly && !routing.autoKickDrawerOnCash) {
          return sendJson(res, 200, {skipped: true, reason: 'auto_disabled'});
        }
        const saleId = typeof payload?.saleId === 'string' ? payload.saleId.trim() : '';
        if (!saleId || saleId.length > 80) {
          throw new PrintError('INVALID_SALE_ID', 'Choose a saved sale receipt before printing.');
        }
        const regEngine = await getRegisterStore?.();
        const regData = regEngine?.read?.() || {};
        const sale = regData.sales?.[saleId] || Object.values(regData.sales || {}).find(s => s?.id === saleId || s?.receiptNumber === saleId);
        if (!sale) {
          throw new PrintError('SALE_NOT_FOUND', 'That saved sale receipt could not be found.', {status: 404});
        }
        const settings = store.read()?.settings || {};
        const isCash = Array.isArray(sale.tenders)
          ? sale.tenders.some(t => t?.method === 'cash')
          : sale.paymentMethod === 'cash';
        const tenderLabel = Array.isArray(sale.tenders) && sale.tenders.length
          ? sale.tenders.map(t => String(t.method || '').toUpperCase()).filter(Boolean).join(' + ')
          : String(sale.paymentMethod || 'PAID').toUpperCase();
        const buf = buildEscPosReceipt({
          businessName: settings.businessName || 'ShipSimple Store',
          businessAddress: [settings.origin?.streetLines?.[0], settings.origin?.city, settings.origin?.state, settings.origin?.postalCode].filter(Boolean).join(', '),
          receiptNumber: sale.receiptNumber || sale.id.slice(0, 8),
          timestamp: Number.isFinite(sale.createdAt) ? new Date(sale.createdAt).toLocaleString('en-US') : new Date(now()).toLocaleString('en-US'),
          lines: (sale.lines || []).map(line => ({
            quantity: line.quantity || 1,
            name: line.name || line.description || 'Item',
            totalCents: Number.isSafeInteger(line.subtotalCents) ? line.subtotalCents : (Number.isSafeInteger(line.totalCents) ? line.totalCents : 0),
          })),
          subtotalCents: Number.isSafeInteger(sale.subtotalCents) ? sale.subtotalCents : 0,
          taxCents: Number.isSafeInteger(sale.taxCents) ? sale.taxCents : 0,
          totalCents: Number.isSafeInteger(sale.totalCents) ? sale.totalCents : 0,
          tender: tenderLabel,
          changeCents: Number.isSafeInteger(sale.changeCents) ? sale.changeCents : 0,
          footer: settings.receiptFooter || 'Thank you for shipping with us!',
          kickDrawer: payload?.kickDrawer === true || (isCash && routing.autoKickDrawerOnCash),
          cashDrawerPin: routing.cashDrawerPin,
        });
        const result = await sendRawImpl({printerName, dataBase64: buf.toString('base64'), documentName: `ShipSimple Receipt ${sale.receiptNumber || sale.id.slice(0, 8)}`});
        return sendJson(res, 200, {ok: true, ...result, kickedDrawer: payload?.kickDrawer === true || (isCash && routing.autoKickDrawerOnCash)});
      }

      if (req.method === 'POST' && url.pathname === '/api/printer-routing/test-receipt') {
        security.requireManager(session);
        security.rateLimit(session, 'test-receipt', {limit: 10, windowMs: 60000});
        const routing = getRouting();
        const printerName = cleanPrinterName(payload?.printerName) || routing.receipt80mm;
        if (!printerName) {
          throw new PrintError('RECEIPT_PRINTER_REQUIRED', 'Select an 80mm thermal receipt printer first.', {status: 409});
        }
        const settings = store.read()?.settings || {};
        const buf = buildEscPosReceipt({
          businessName: settings.businessName || 'ShipSimple Store',
          businessAddress: [settings.origin?.city, settings.origin?.state, settings.origin?.postalCode].filter(Boolean).join(', '),
          receiptNumber: 'TEST-80MM',
          lines: [
            {quantity: 1, name: '80mm Thermal Alignment Test', totalCents: 0},
            {quantity: 1, name: 'ESC/POS Auto-Cut Check', totalCents: 0},
          ],
          subtotalCents: 0,
          taxCents: 0,
          totalCents: 0,
          tender: 'TEST ONLY - NOT A SALE',
          footer: 'ShipSimple 3.0 Printer Routing Ready',
          kickDrawer: payload?.kickDrawer === true,
          cashDrawerPin: routing.cashDrawerPin,
        });
        const result = await sendRawImpl({printerName, dataBase64: buf.toString('base64'), documentName: 'ShipSimple 80mm Test Receipt'});
        return sendJson(res, 200, {ok: true, ...result});
      }

      return false;
    },
  };
}
