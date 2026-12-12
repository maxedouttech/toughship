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
import {bindRegisterReadAccess} from './register.mjs';
import {openFinancialReader} from './financial-reader.mjs';
import {readSaleReceipt} from './financial-queries.mjs';
import {PRIMARY_STATION_ID, stationFromSession} from './station-context.mjs';
import {refundedTotalCents} from '../dist/refund-summary-core.mjs';

const saleUuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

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

// A selected standard cable (0) overrides a saved alternate cable (1).
function drawerPin(value, fallback = 0) {
  if (value === 0 || value === '0') return 0;
  if (value === 1 || value === '1') return 1;
  return fallback;
}

export function normalizePrinterRouting(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new PrintError('INVALID_PRINTER_ROUTING', 'Send a valid printer routing profile.');
  }
  return {
    label4x6: cleanPrinterName(input.label4x6),
    labelProtocol: cleanChoice(input.labelProtocol, LABEL_PROTOCOLS, 'auto'),
    receipt80mm: cleanPrinterName(input.receipt80mm),
    receiptProtocol: cleanChoice(input.receiptProtocol, RECEIPT_PROTOCOLS, 'auto'),
    receiptPaperWidth: cleanChoice(input.receiptPaperWidth, RECEIPT_PAPER_WIDTHS, 'auto'),
    drawerProtocol: cleanChoice(input.drawerProtocol, DRAWER_PROTOCOLS, 'auto'),
    letterLaser: cleanPrinterName(input.letterLaser),
    autoKickDrawerOnCash: input.autoKickDrawerOnCash === true,
    cashDrawerPin: drawerPin(input.cashDrawerPin),
    updatedAt: typeof input.updatedAt === 'number' && Number.isFinite(input.updatedAt) ? input.updatedAt : null,
  };
}

const sendJson = (res, status, data) => {
  res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
  res.end(JSON.stringify(data));
  return true;
};

// Print the identity and prices frozen at checkout, even if the store, staff or catalog have since changed.
function thermalReceiptData(sale) {
  const {business = {}, lines, tenders} = sale, address = business.address || {};
  return {
    businessName: business.name || 'ToughShip Store',
    businessAddress: [...(address.streetLines || []), address.city, address.state, address.postalCode].filter(Boolean).join(', '),
    receiptNumber: sale.receiptNumber || sale.id.slice(0, 8),
    timestamp: Number.isFinite(sale.createdAt) ? new Date(sale.createdAt).toLocaleString('en-US', {timeZone: address.timeZone || 'America/Los_Angeles'}) : '',
    saleDetails: [sale.stationName, sale.actor?.name && 'Handled by: ' + sale.actor.name].filter(Boolean),
    lines: lines.map(line => ({quantity: line.quantity, name: line.name || line.description, totalCents: line.subtotalCents ?? line.totalCents})),
    subtotalCents: sale.subtotalCents, taxCents: sale.taxCents, totalCents: sale.totalCents,
    tender: tenders.map(tender => tender.method.toUpperCase()).join(' + '),
    refundedCents: refundedTotalCents(sale), changeCents: sale.changeCents,
    footer: business.receiptFooter ?? 'Thank you for shipping with us!',
  };
}

export function createPrinterRoutingApi({
  store,
  security,
  getRegisterStore,
  getLocalStationId = () => PRIMARY_STATION_ID,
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

  async function dispatchReceipt({printerName, receiptData, requestedProtocol, requestedWidth, requestedDrawerProtocol, documentName, checkAccess}) {
    const installed = await findInstalledPrinter(printerName);
    checkAccess?.();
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
        checkAccess?.();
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
    async handle(req, res, url, session, payload, requestAccess) {
      if (!url.pathname.startsWith('/api/printer-routing')) return false;
      requestAccess?.();
      // Paired PCs forward API calls to the hub, whose native printer queues belong to its own drawer and printers.
      const localStation = () => stationFromSession(session).stationId === getLocalStationId();
      if (!localStation()) {
        if (url.pathname === '/api/printer-routing/print-sale' && payload?.autoOnly === true) {
          return sendJson(res, 200, {skipped: true, reason: 'use_local_print_window'});
        }
        throw new PrintError('USE_LOCAL_PRINT_WINDOW', 'Choose Print receipt on this register and select its printer in the print window. Direct printer and drawer controls are on the main register.', {status: 409});
      }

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
        const access = bindRegisterReadAccess(session);
        const routing = getRouting();
        const printerName = cleanPrinterName(payload?.printerName) || routing.receipt80mm;
        if (!printerName) {
          throw new PrintError('RECEIPT_PRINTER_REQUIRED', 'Assign a receipt printer (Epson, Star, or ESC/POS) in Printers & Cash Drawer before opening the cash drawer.', {status: 409});
        }
        const pin = drawerPin(payload?.cashDrawerPin, routing.cashDrawerPin);
        const installed = await findInstalledPrinter(printerName);
        requestAccess?.();
        access.check();
        if (!localStation()) throw new PrintError('PRINT_STATION_CHANGED', 'This register changed. Check the drawer at this counter.', {status: 409});
        const receiptProto = resolveReceiptProtocol(payload?.receiptProtocol || routing.receiptProtocol, installed);
        const drawerProtocol = resolveDrawerProtocol(payload?.drawerProtocol || routing.drawerProtocol, installed, receiptProto);
        const dataBase64 = buildCashDrawerKickBytes({pin, protocol: drawerProtocol}).toString('base64');
        const result = await sendRawImpl({printerName, dataBase64, documentName: 'ToughShip Cash Drawer Kick'});
        return sendJson(res, 200, {ok: true, ...result, pin, drawerProtocol});
      }

      if (req.method === 'POST' && url.pathname === '/api/printer-routing/print-sale') {
        security.rateLimit(session, 'print-sale-80mm', {limit: 30, windowMs: 60000});
        const access = bindRegisterReadAccess(session);
        const checkAccess = () => {
          requestAccess?.();
          access.check();
          if (!localStation()) throw new PrintError('PRINT_STATION_CHANGED', 'This register changed. Reopen the receipt before printing.', {status: 409});
        };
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
        const register = await getRegisterStore();
        const reader = await openFinancialReader(register, {session: access.session, authorizeNow: checkAccess});
        const originalId = saleUuid.test(saleId) ? saleId : (await reader.find('sales', row => row.receiptNumber === saleId))?.id;
        if (!originalId) throw new PrintError('SALE_NOT_FOUND', 'That saved sale receipt could not be found.', {status: 404});
        const sale = await readSaleReceipt(register, originalId, {reader, session: access.session, authorizeNow: checkAccess});
        if (sale.status !== 'paid' || sale.payment?.status !== 'paid') {
          throw new PrintError('PAID_RECEIPT_REQUIRED', 'Choose a completed sale in Saved receipts.', {status: 409});
        }
        const isCash = sale.tenders.some(tender => tender.method === 'cash');
        const kickDrawer = autoOnly && isCash && routing.autoKickDrawerOnCash && (sale.stationId ?? PRIMARY_STATION_ID) === access.station.stationId;
        const receipt = thermalReceiptData(sale);
        const result = await dispatchReceipt({
          checkAccess,
          printerName,
          requestedProtocol: payload?.receiptProtocol || routing.receiptProtocol,
          requestedWidth: payload?.receiptPaperWidth || routing.receiptPaperWidth,
          requestedDrawerProtocol: payload?.drawerProtocol || routing.drawerProtocol,
          documentName: `ToughShip Receipt ${receipt.receiptNumber}`,
          receiptData: {...receipt, kickDrawer, cashDrawerPin: routing.cashDrawerPin},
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
            cashDrawerPin: drawerPin(payload?.cashDrawerPin, routing.cashDrawerPin),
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
