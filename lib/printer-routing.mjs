// ToughShip Universal Multi-Vendor 3-Printer Auto-Routing, Receipt & Cash Drawer Engine
// Supports Zebra, Star Micronics (TSP100 futurePRNT Graphic, TSP650/700/800/143IV/mC-Print/mC-Label/mPOP Star Line),
// Epson (TM-T88/T20/m30/U220/L90/L100 ESC/POS & ColorWorks), Rollo, DYMO, Brother, MUNBYN, and any Windows printer.
import {
  listPrinters,
  sendRawPrinterBytes,
  printImageToWindowsPrinter,
  printLabel,
  createTestLabel,
  PrintError,
} from './printer.mjs';
import {
  LABEL_PROTOCOLS,
  RECEIPT_PROTOCOLS,
  RECEIPT_PAPER_WIDTHS,
  DRAWER_PROTOCOLS,
  classifyPrinter,
  resolveReceiptProtocol,
  resolveReceiptPaperWidth,
  resolveDrawerProtocol,
  resolveLabelProtocol,
} from '../dist/printer-hardware-core.mjs';
import {
  buildCashDrawerKickBytes,
  buildEscPosReceipt,
  buildStarLineReceipt,
  buildStarGraphicReceipt,
  buildReceiptPayload,
} from './receipt-protocols.mjs';

export {
  buildCashDrawerKickBytes,
  buildEscPosReceipt,
  buildStarLineReceipt,
  buildStarGraphicReceipt,
  buildReceiptPayload,
};

export const DEFAULT_PRINTER_ROUTING = Object.freeze({
  label4x6: '',
  labelProtocol: 'auto',
  receipt80mm: '',
  receiptProtocol: 'auto',
  receiptPaperWidth: 'auto',
  drawerProtocol: 'auto',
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

function cleanChoice(value, allowed, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  const s = String(value).trim().toLowerCase();
  return allowed.includes(s) ? s : fallback;
}

export function normalizePrinterRouting(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new PrintError('INVALID_PRINTER_ROUTING', 'Send a valid printer routing profile.');
  }
  const pin = input.cashDrawerPin === 1 || input.cashDrawerPin === '1' ? 1 : 0;
  return {
    label4x6: cleanPrinterName(input.label4x6),
    labelProtocol: cleanChoice(input.labelProtocol, LABEL_PROTOCOLS, 'auto'),
    receipt80mm: cleanPrinterName(input.receipt80mm),
    receiptProtocol: cleanChoice(input.receiptProtocol, RECEIPT_PROTOCOLS, 'auto'),
    receiptPaperWidth: cleanChoice(input.receiptPaperWidth, RECEIPT_PAPER_WIDTHS, 'auto'),
    drawerProtocol: cleanChoice(input.drawerProtocol, DRAWER_PROTOCOLS, 'auto'),
    letterLaser: cleanPrinterName(input.letterLaser),
    autoKickDrawerOnCash: input.autoKickDrawerOnCash === true,
    cashDrawerPin: pin,
    updatedAt: typeof input.updatedAt === 'number' && Number.isFinite(input.updatedAt) ? input.updatedAt : null,
  };
}

const sendJson = (res, status, data) => {
  res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
  res.end(JSON.stringify(data));
  return true;
};

export function createPrinterRoutingApi({
  store,
  security,
  getRegisterStore,
  now = Date.now,
  listPrintersImpl = listPrinters,
  sendRawImpl = sendRawPrinterBytes,
  printImageImpl = printImageToWindowsPrinter,
  printLabelImpl = printLabel,
} = {}) {
  const getRouting = () => {
    const saved = store.read()?.printerRouting;
    if (!saved) return {...DEFAULT_PRINTER_ROUTING};
    try { return normalizePrinterRouting(saved); } catch { return {...DEFAULT_PRINTER_ROUTING}; }
  };

  async function findInstalledPrinter(printerName) {
    try {
      const printers = await listPrintersImpl();
      return printers.find(p => p?.name === printerName) || {name: printerName};
    } catch {
      return {name: printerName};
    }
  }

  async function dispatchReceipt({printerName, receiptData, requestedProtocol, requestedWidth, requestedDrawerProtocol, documentName}) {
    const installed = await findInstalledPrinter(printerName);
    const protocol = resolveReceiptProtocol(requestedProtocol, installed);
    const paperWidth = resolveReceiptPaperWidth(requestedWidth, installed);
    const drawerProtocol = resolveDrawerProtocol(requestedDrawerProtocol, installed, protocol);

    const built = buildReceiptPayload({
      ...receiptData,
      protocol,
      paperWidth,
    });

    let result;
    if (built.transport === 'gdi-image') {
      result = await printImageImpl({
        printerName,
        imageBase64: built.pngBuffer.toString('base64'),
        documentName,
        widthInches: built.widthInches,
        heightInches: built.heightInches,
        copies: 1,
      });
      // For GDI receipt printers that also have an RJ-11 cash drawer connected, send vendor drawer pulse.
      if (receiptData.kickDrawer) {
        const kickBytes = buildCashDrawerKickBytes({pin: receiptData.cashDrawerPin, protocol: drawerProtocol});
        try {
          await sendRawImpl({printerName, dataBase64: kickBytes.toString('base64'), documentName: 'ToughShip Cash Drawer Kick'});
        } catch {
          // Non-fatal on GDI-only drivers where drawer kick is managed by the driver itself.
        }
      }
    } else {
      result = await sendRawImpl({
        printerName,
        dataBase64: built.dataBuffer.toString('base64'),
        documentName,
      });
    }
    return {...result, protocol, paperWidth, drawerProtocol};
  }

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
          supportedProtocols: {
            label: LABEL_PROTOCOLS,
            receipt: RECEIPT_PROTOCOLS,
            receiptPaperWidth: RECEIPT_PAPER_WIDTHS,
            drawer: DRAWER_PROTOCOLS,
          },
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
          throw new PrintError('RECEIPT_PRINTER_REQUIRED', 'Assign a receipt printer (Epson, Star, or ESC/POS) in Printers & Cash Drawer before opening the cash drawer.', {status: 409});
        }
        const pin = payload?.cashDrawerPin === 1 || payload?.cashDrawerPin === '1' ? 1 : routing.cashDrawerPin;
        const installed = await findInstalledPrinter(printerName);
        const receiptProto = resolveReceiptProtocol(payload?.receiptProtocol || routing.receiptProtocol, installed);
        const drawerProtocol = resolveDrawerProtocol(payload?.drawerProtocol || routing.drawerProtocol, installed, receiptProto);
        const dataBase64 = buildCashDrawerKickBytes({pin, protocol: drawerProtocol}).toString('base64');
        const result = await sendRawImpl({printerName, dataBase64, documentName: 'ToughShip Cash Drawer Kick'});
        return sendJson(res, 200, {ok: true, ...result, pin, drawerProtocol});
      }

      if (req.method === 'POST' && url.pathname === '/api/printer-routing/print-sale') {
        security.rateLimit(session, 'print-sale-80mm', {limit: 30, windowMs: 60000});
        const routing = getRouting();
        const autoOnly = payload?.autoOnly === true;
        const printerName = cleanPrinterName(payload?.printerName) || routing.receipt80mm;
        if (!printerName) {
          if (autoOnly) return sendJson(res, 200, {skipped: true, reason: 'no_receipt_printer'});
          throw new PrintError('RECEIPT_PRINTER_REQUIRED', 'Assign a receipt printer in Printers & Cash Drawer first.', {status: 409});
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
        const kickDrawer = payload?.kickDrawer === true || (isCash && routing.autoKickDrawerOnCash);
        const result = await dispatchReceipt({
          printerName,
          requestedProtocol: payload?.receiptProtocol || routing.receiptProtocol,
          requestedWidth: payload?.receiptPaperWidth || routing.receiptPaperWidth,
          requestedDrawerProtocol: payload?.drawerProtocol || routing.drawerProtocol,
          documentName: `ToughShip Receipt ${sale.receiptNumber || sale.id.slice(0, 8)}`,
          receiptData: {
            businessName: settings.businessName || 'ToughShip Store',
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
            kickDrawer,
            cashDrawerPin: routing.cashDrawerPin,
          },
        });
        return sendJson(res, 200, {ok: true, ...result, kickedDrawer: kickDrawer});
      }

      if (req.method === 'POST' && url.pathname === '/api/printer-routing/test-receipt') {
        security.requireManager(session);
        security.rateLimit(session, 'test-receipt', {limit: 10, windowMs: 60000});
        const routing = getRouting();
        const printerName = cleanPrinterName(payload?.printerName) || routing.receipt80mm;
        if (!printerName) {
          throw new PrintError('RECEIPT_PRINTER_REQUIRED', 'Select a receipt printer first.', {status: 409});
        }
        const settings = store.read()?.settings || {};
        const result = await dispatchReceipt({
          printerName,
          requestedProtocol: payload?.receiptProtocol || routing.receiptProtocol,
          requestedWidth: payload?.receiptPaperWidth || routing.receiptPaperWidth,
          requestedDrawerProtocol: payload?.drawerProtocol || routing.drawerProtocol,
          documentName: 'ToughShip Test Receipt',
          receiptData: {
            businessName: settings.businessName || 'ToughShip Store',
            businessAddress: [settings.origin?.city, settings.origin?.state, settings.origin?.postalCode].filter(Boolean).join(', '),
            receiptNumber: 'TEST-RECEIPT',
            lines: [
              {quantity: 1, name: 'Thermal Receipt Alignment Test', totalCents: 0},
              {quantity: 1, name: 'Auto-Cut & Margin Check', totalCents: 0},
            ],
            subtotalCents: 0,
            taxCents: 0,
            totalCents: 0,
            tender: 'TEST ONLY - NOT A SALE',
            footer: 'ToughShip Universal Printer Ready',
            kickDrawer: payload?.kickDrawer === true,
            cashDrawerPin: payload?.cashDrawerPin === 1 || payload?.cashDrawerPin === '1' ? 1 : routing.cashDrawerPin,
          },
        });
        return sendJson(res, 200, {ok: true, ...result});
      }

      if (req.method === 'POST' && url.pathname === '/api/printer-routing/test-label') {
        security.requireManager(session);
        security.rateLimit(session, 'test-label-routing', {limit: 10, windowMs: 60000});
        const routing = getRouting();
        const printerName = cleanPrinterName(payload?.printerName) || routing.label4x6;
        if (!printerName) {
          throw new PrintError('LABEL_PRINTER_REQUIRED', 'Select a 4×6 label printer first.', {status: 409});
        }
        const installed = await findInstalledPrinter(printerName);
        const classified = classifyPrinter(installed);
        const labelProtocol = resolveLabelProtocol(payload?.labelProtocol || routing.labelProtocol, installed);
        const dpi = classified.dpi === 300 || classified.effectiveDpi === 300 ? 300 : 203;
        const dataBase64 = createTestLabel({dpi});
        const result = await printLabelImpl(
          {printerName, dataBase64, documentName: 'ToughShip 4x6 Label Test - NOT POSTAGE'},
          {labelProtocol, expectedDpi: labelProtocol === 'zpl' ? dpi : undefined}
        );
        return sendJson(res, 200, {ok: true, ...result, printerName, labelProtocol, dpi});
      }

      return false;
    },
  };
}
