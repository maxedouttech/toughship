// ToughShip Universal Multi-Vendor Printer Routing & Cash Drawer UI
// Supports Zebra, Star Micronics, Epson, Rollo, DYMO, Brother, MUNBYN, and any Windows printer.
import {icon} from './counter-icons.mjs';
import {classifyPrinter} from './printer-hardware-core.mjs';
import {RECEIPT_PAPER_OPTIONS,savedReceiptPaper,saveReceiptPaper} from './receipt-paper.mjs';

function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
}

function makeSelectField(id, labelText, options) {
  const label = el('label', labelText);
  const select = el('select');
  select.id = id;
  for (const [val, txt] of options) {
    const opt = el('option', txt);
    opt.value = val;
    select.append(opt);
  }
  label.append(select);
  return {label, select};
}

export function initPrinterRoutingUI({api, getContext, openManager, announce} = {}) {
  if (document.getElementById('printer-routing-dialog')) return null;

  const css = el('link');
  css.rel = 'stylesheet';
  css.href = new URL('./printer-routing-ui.css', import.meta.url).href;
  document.head.append(css);

  const dialog = el('dialog');
  dialog.id = 'printer-routing-dialog';
  dialog.setAttribute('aria-labelledby', 'pr-title');

  const head = el('div', undefined, 'pr-head');
  const title = el('h2');
  title.id = 'pr-title';
  title.append(icon('printer', 22), el('span', 'Printers & Cash Drawer'));
  const closeBtn = el('button', 'Close', 'secondary-button');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', () => dialog.close());
  head.append(title, closeBtn);

  const body = el('div', undefined, 'pr-body');
  const statusEl = el('p', '', 'pr-status');
  statusEl.setAttribute('role', 'status');

  const grid = el('div', undefined, 'pr-grid');

  function makeSlot(id, heading, iconName, desc) {
    const card = el('section', undefined, 'pr-card');
    const h = el('h3');
    h.append(icon(iconName, 18), el('span', heading));
    const p = el('p', desc);
    const label = el('label', 'Assigned Windows Printer');
    const select = el('select');
    select.id = id;
    label.append(select);
    const badge = el('div', '', 'pr-badge');
    badge.hidden = true;
    card.append(h, p, label, badge);
    return {card, select, badge};
  }

  const slot4x6 = makeSlot(
    'pr-slot-4x6',
    'Label Printer (4×6 / Stickers)',
    'label',
    'Zebra, Star (mC-Label / TSP700 / TSP800), Epson (ColorWorks / TM-L90 / TM-L100), Rollo, DYMO, Brother, or any thermal/label queue.'
  );
  const labelModeField = makeSelectField('pr-label-protocol', 'Label Print Mode', [
    ['auto', 'Auto-detect (Recommended)'],
    ['zpl', 'ZPL Direct (Zebra & ZPL emulation)'],
    ['windows-gdi', 'Windows Driver (Star, Epson, Rollo, DYMO, Brother, Any)'],
    ['star-raster', 'Star Raster (TSP800II / TSP700II / mC-Label RAW)'],
    ['escpos-raster', 'ESC/POS Raster (Epson TM-L90 / TM-L100 RAW)'],
    ['tspl', 'TSPL Direct (Rollo / TSC / MUNBYN RAW)'],
  ]);
  const labelActions = el('div', undefined, 'pr-card-actions');
  const testLabelBtn = el('button', undefined, 'secondary-button');
  testLabelBtn.type = 'button';
  testLabelBtn.id = 'pr-test-label';
  testLabelBtn.append(icon('label', 17), el('span', 'Print Test 4×6 Label'));
  labelActions.append(testLabelBtn);
  slot4x6.card.append(labelModeField.label, labelActions);

  const slot80mm = makeSlot(
    'pr-slot-80mm',
    'Receipt Printer (80mm / 58mm Roll)',
    'receipt',
    'Epson (TM-T88 / TM-T20 / TM-m30 / TM-U220 / TM-L90), Star (TSP100 / TSP143 / TSP650 / mC-Print / mPOP), ESC/POS, or any Windows printer.'
  );
  const receiptSub = el('div', undefined, 'pr-subgrid');
  const receiptModeField = makeSelectField('pr-receipt-protocol', 'Receipt Command Mode', [
    ['auto', 'Auto-detect (Recommended)'],
    ['escpos', 'ESC/POS (Epson & standard thermal)'],
    ['star-line', 'Star Line / StarPRNT (TSP650 / 700 / 800 / 143IV / mC-Print / mPOP)'],
    ['star-graphic', 'Star Graphic (TSP100 / TSP143 futurePRNT)'],
    ['windows-gdi', 'Windows Driver (Universal — any printer)'],
  ]);
  const receiptWidthField = makeSelectField('pr-receipt-width', 'Receipt Paper Roll Width', [
    ['auto', 'Auto-detect width'],
    ['80mm', '80 mm wide roll (standard)'],
    ['58mm', '58 mm narrow roll (compact / mPOP / mC-Print2)'],
  ]);
  receiptSub.append(receiptModeField.label, receiptWidthField.label);
  slot80mm.card.append(receiptSub);

  const slotLetter = makeSlot(
    'pr-slot-letter',
    'Regular Paper Printer (Letter)',
    'document',
    'Prints full-page carrier manifests, commercial invoices, customer quotes, Form 1583 drafts, and end-of-day Z-Reports.'
  );
  grid.append(slot4x6.card, slot80mm.card, slotLetter.card);

  const drawerBox = el('section', undefined, 'pr-drawer-box');
  const drawerLeft = el('div', undefined, 'pr-drawer-controls');
  const autoKickLabel = el('label', undefined, 'checkbox-label');
  const autoKickInput = el('input');
  autoKickInput.type = 'checkbox';
  autoKickInput.id = 'pr-auto-kick';
  autoKickLabel.append(autoKickInput, el('span', 'Automatically open the cash drawer after every Cash sale'));

  const drawerRow = el('div', undefined, 'pr-drawer-row');
  const pinField = makeSelectField('pr-drawer-pin', 'Cash drawer cable plug', [
    ['0', 'Standard plug — Pin 2 (Epson / Star / most drawers)'],
    ['1', 'Alternate plug — Pin 5 (second drawer)'],
  ]);
  const drawerProtoField = makeSelectField('pr-drawer-protocol', 'Cash drawer kick signal', [
    ['auto', 'Auto-detect from receipt printer'],
    ['escpos', 'ESC/POS pulse (Epson & standard)'],
    ['star', 'Star Micronics pulse (BEL / SUB)'],
  ]);
  drawerRow.append(pinField.label, drawerProtoField.label);
  drawerLeft.append(autoKickLabel, drawerRow);

  const drawerButtons = el('div', undefined, 'pr-actions');
  const kickBtn = el('button', undefined, 'secondary-button');
  kickBtn.type = 'button';
  kickBtn.id = 'pr-kick-drawer';
  kickBtn.append(icon('cash', 18), el('span', 'Open Cash Drawer Now'));
  const test80Btn = el('button', undefined, 'secondary-button');
  test80Btn.type = 'button';
  test80Btn.id = 'pr-test-receipt';
  test80Btn.append(icon('receipt', 18), el('span', 'Print Test Receipt'));
  drawerButtons.append(kickBtn, test80Btn);
  drawerBox.append(drawerLeft, drawerButtons);

  const footer = el('div', undefined, 'pr-actions');
  const refreshBtn = el('button', undefined, 'secondary-button');
  refreshBtn.type = 'button';
  refreshBtn.append(icon('refresh', 17), el('span', 'Refresh Printer List'));
  const saveBtn = el('button', undefined, 'primary-button');
  saveBtn.type = 'button';
  saveBtn.append(icon('save', 17), el('span', 'Save Printer Choices'));
  footer.append(refreshBtn, saveBtn);

  body.append(statusEl, grid, drawerBox, footer);
  dialog.append(head, body);
  document.body.append(dialog);

  let detectedPrinters = [];
  let loadSequence = 0;
  let shownStation;

  const station = () => getContext?.()?.state?.station;
  const stationKey = () => JSON.stringify([station()?.id, station()?.shared, station()?.main]);
  const paired = () => station()?.shared === true && station()?.main === false;

  function showPairedPrinting() {
    detectedPrinters = [];
    const panel = el('section', undefined, 'pr-card');
    panel.id = 'pr-local-printing';
    const heading = el('h3');
    heading.append(icon('receipt', 18), el('span', 'Print receipts on this register'));
    const paper = makeSelectField('pr-local-receipt-paper', 'Receipt paper size', RECEIPT_PAPER_OPTIONS);
    const stationId = station()?.id;
    paper.select.value = savedReceiptPaper(stationId);
    paper.select.addEventListener('change', () => {
      if (panel.isConnected && station()?.id === stationId) saveReceiptPaper(stationId, paper.select.value);
    });
    panel.append(heading, el('p', 'On a saved sale, choose Print receipt. In the print window, select the printer beside this register.'), paper.label);
    panel.append(el('p', 'For cash sales, follow your store’s drawer procedure at this counter. Automatic drawer opening is available on the main register.'));
    const equipment = document.getElementById('station-devices');
    if (equipment) {
      const open = el('button', 'Check this register’s printers & equipment', 'secondary-button');
      open.type = 'button';
      open.addEventListener('click', () => {
        dialog.close();
        equipment.click();
      });
      panel.append(el('p', 'For a shipping label, choose or test this PC’s 4 × 6 label printer in Printers & equipment.'), open);
    }
    body.replaceChildren(panel);
  }

  function setStatus(msg, isError = false) {
    statusEl.textContent = msg;
    statusEl.classList.toggle('is-err', isError);
  }

  function optionTag(p, slotKind) {
    const info = classifyPrinter(p);
    if (info.isVirtual) return `${p.name} (Virtual)`;
    if (slotKind === 'label') {
      const dpiText = info.dpi ? `${info.dpi} DPI` : `${info.effectiveDpi} DPI`;
      return `${p.name} (${info.vendorName} · ${info.protocolLabel} · ${dpiText})`;
    }
    if (slotKind === 'receipt') {
      return `${p.name} (${info.vendorName} · ${info.receiptProtocolLabel} · ${info.receiptPaperWidth})`;
    }
    return `${p.name}${info.vendor !== 'generic' ? ` (${info.vendorName})` : ''}`;
  }

  function updateBadges() {
    const labelP = detectedPrinters.find(p => p.name === slot4x6.select.value);
    if (labelP) {
      const info = classifyPrinter(labelP);
      const modelStr = info.model ? ` ${info.model}` : '';
      slot4x6.badge.textContent = `Detected: ${info.vendorName}${modelStr} · ${info.protocolLabel}`;
      slot4x6.badge.hidden = false;
    } else {
      slot4x6.badge.hidden = true;
    }

    const receiptP = detectedPrinters.find(p => p.name === slot80mm.select.value);
    if (receiptP) {
      const info = classifyPrinter(receiptP);
      const modelStr = info.model ? ` ${info.model}` : '';
      slot80mm.badge.textContent = `Detected: ${info.vendorName}${modelStr} · ${info.receiptProtocolLabel} · ${info.receiptPaperWidth}`;
      slot80mm.badge.hidden = false;
    } else {
      slot80mm.badge.hidden = true;
    }

    const letterP = detectedPrinters.find(p => p.name === slotLetter.select.value);
    if (letterP) {
      const info = classifyPrinter(letterP);
      slotLetter.badge.textContent = `Detected: ${info.vendorName}${info.model ? ' ' + info.model : ''}`;
      slotLetter.badge.hidden = false;
    } else {
      slotLetter.badge.hidden = true;
    }
  }

  function populateSelect(select, printers, selectedValue, slotKind) {
    select.replaceChildren();
    const noneOpt = el('option', 'Browser print dialog (not assigned)');
    noneOpt.value = '';
    select.append(noneOpt);
    const seen = new Set(['']);
    for (const p of printers) {
      if (!p?.name || seen.has(p.name)) continue;
      seen.add(p.name);
      const opt = el('option', optionTag(p, slotKind));
      opt.value = p.name;
      select.append(opt);
    }
    if (selectedValue && !seen.has(selectedValue)) {
      const savedOpt = el('option', selectedValue + ' (Saved)');
      savedOpt.value = selectedValue;
      select.append(savedOpt);
    }
    select.value = selectedValue || '';
  }

  slot4x6.select.addEventListener('change', updateBadges);
  slot80mm.select.addEventListener('change', updateBadges);
  slotLetter.select.addEventListener('change', updateBadges);

  async function load() {
    const sequence = ++loadSequence;
    shownStation = stationKey();
    if (paired()) {
      showPairedPrinting();
      return;
    }
    if (!body.contains(grid)) body.replaceChildren(statusEl, grid, drawerBox, footer);
    const current = () => dialog.open && sequence === loadSequence && shownStation === stationKey();
    setStatus('Loading installed Windows printers…');
    try {
      const data = await api('/api/printer-routing', undefined, 'GET');
      if (!current()) return;
      const printers = Array.isArray(data?.printers) ? data.printers : [];
      detectedPrinters = printers;
      const routing = data?.routing || {};
      populateSelect(slot4x6.select, printers, routing.label4x6, 'label');
      populateSelect(slot80mm.select, printers, routing.receipt80mm, 'receipt');
      populateSelect(slotLetter.select, printers, routing.letterLaser, 'letter');
      labelModeField.select.value = routing.labelProtocol || 'auto';
      receiptModeField.select.value = routing.receiptProtocol || 'auto';
      receiptWidthField.select.value = routing.receiptPaperWidth || 'auto';
      drawerProtoField.select.value = routing.drawerProtocol || 'auto';
      autoKickInput.checked = routing.autoKickDrawerOnCash === true;
      pinField.select.value = routing.cashDrawerPin === 1 ? '1' : '0';
      updateBadges();
      setStatus(printers.length
        ? `${printers.length} Windows printer${printers.length === 1 ? '' : 's'} detected (Zebra, Star, Epson & universal drivers supported). Owner PIN is required to save.`
        : 'No local Windows printers detected yet. You can still configure browser print fallback.');
    } catch (error) {
      if (!current()) return;
      if (error.code === 'USE_LOCAL_PRINT_WINDOW') {
        showPairedPrinting();
        return;
      }
      setStatus(error.message || 'Could not load printer routing.', true);
    }
  }

  refreshBtn.addEventListener('click', () => void load());

  saveBtn.addEventListener('click', async () => {
    const unlocked = getContext?.()?.state?.manager?.unlocked === true;
    if (!unlocked) {
      setStatus('Unlock Owner settings first to save printer routing.', true);
      openManager?.();
      return;
    }
    setStatus('Saving printer & hardware routing…');
    try {
      await api('/api/printer-routing', {
        label4x6: slot4x6.select.value,
        labelProtocol: labelModeField.select.value,
        receipt80mm: slot80mm.select.value,
        receiptProtocol: receiptModeField.select.value,
        receiptPaperWidth: receiptWidthField.select.value,
        drawerProtocol: drawerProtoField.select.value,
        letterLaser: slotLetter.select.value,
        autoKickDrawerOnCash: autoKickInput.checked,
        cashDrawerPin: Number(pinField.select.value) === 1 ? 1 : 0,
      });
      setStatus('Saved! ToughShip will auto-route labels, receipts, and cash drawer pulses to your hardware.');
      announce?.('Printer & hardware routing saved.');
    } catch (error) {
      setStatus(error.message || 'Could not save printer routing.', true);
    }
  });

  testLabelBtn.addEventListener('click', async () => {
    const unlocked = getContext?.()?.state?.manager?.unlocked === true;
    if (!unlocked) {
      setStatus('Unlock Owner settings first to print a test label.', true);
      openManager?.();
      return;
    }
    setStatus('Printing 4×6 test label (no postage)…');
    try {
      const res = await api('/api/printer-routing/test-label', {
        printerName: slot4x6.select.value,
        labelProtocol: labelModeField.select.value,
      });
      setStatus(`Test label queued on ${res.printerName} via ${res.labelProtocol} at ${res.dpi} DPI (Job #${res.windowsJobId}).`);
      announce?.('Test label queued.');
    } catch (error) {
      setStatus(error.message || 'Could not print test label.', true);
    }
  });

  kickBtn.addEventListener('click', async () => {
    setStatus('Sending cash drawer kick signal…');
    try {
      const res = await api('/api/printer-routing/kick-drawer', {
        printerName: slot80mm.select.value,
        receiptProtocol: receiptModeField.select.value,
        drawerProtocol: drawerProtoField.select.value,
        cashDrawerPin: Number(pinField.select.value) === 1 ? 1 : 0,
      });
      setStatus(`Cash drawer kick (${res.drawerProtocol}, Pin ${res.pin === 1 ? '5' : '2'}) sent to ${res.printerName} (Job #${res.windowsJobId}).`);
      announce?.('Cash drawer opened.');
    } catch (error) {
      setStatus(error.message || 'Could not kick cash drawer.', true);
    }
  });

  test80Btn.addEventListener('click', async () => {
    setStatus('Printing thermal test receipt…');
    try {
      const res = await api('/api/printer-routing/test-receipt', {
        printerName: slot80mm.select.value,
        receiptProtocol: receiptModeField.select.value,
        receiptPaperWidth: receiptWidthField.select.value,
        drawerProtocol: drawerProtoField.select.value,
        cashDrawerPin: Number(pinField.select.value) === 1 ? 1 : 0,
        kickDrawer: autoKickInput.checked,
      });
      setStatus(`Test receipt (${res.paperWidth} · ${res.protocol}) queued on ${res.printerName} (Job #${res.windowsJobId}).`);
    } catch (error) {
      setStatus(error.message || 'Could not print test receipt.', true);
    }
  });

  document.addEventListener('shipsimple:state', () => {
    if (dialog.open && stationKey() !== shownStation) void load();
  });

  return {
    open() {
      if (!dialog.open) dialog.showModal();
      void load();
    },
  };
}
