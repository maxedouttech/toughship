// ToughShip Universal Multi-Vendor Printer Routing & Cash Drawer UI
// Supports Zebra, Star Micronics, Epson, Rollo, DYMO, Brother, MUNBYN, and any Windows printer.
import {icon} from './counter-icons.mjs';
import {classifyPrinter} from './printer-hardware-core.mjs';
import {privateViewAllowed, privateViewIdentity} from './private-view-scope.mjs';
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
    'Labels & stickers (4×6)',
    'label',
    'Choose a label printer for shipping labels and stickers. The test uses no postage.'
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
    'Receipts (80 mm / 58 mm)',
    'receipt',
    'Choose a receipt printer and roll width. The test sends no drawer signal.'
  );
  const receiptSub = el('div', undefined, 'pr-subgrid');
  const receiptModeField = makeSelectField('pr-receipt-protocol', 'Receipt Command Mode', [
    ['auto', 'Auto-detect'],
    ['escpos', 'ESC/POS'],
    ['star-line', 'Star Line'],
    ['star-graphic', 'Star Graphic'],
    ['windows-gdi', 'Windows driver'],
  ]);
  const receiptWidthField = makeSelectField('pr-receipt-width', 'Receipt Paper Roll Width', [
    ['auto', 'Auto-detect'],
    ['80mm', '80 mm roll'],
    ['58mm', '58 mm roll'],
  ]);
  receiptSub.append(receiptModeField.label, receiptWidthField.label);
  slot80mm.card.append(receiptSub);

  const slotLetter = makeSlot(
    'pr-slot-letter',
    'Documents (Letter)',
    'document',
    'Print full-page manifests, invoices, quotes, Form 1583 drafts and end-of-day reports.'
  );
  grid.append(slot4x6.card, slot80mm.card, slotLetter.card);

  const drawerBox = el('section', undefined, 'pr-drawer-box');
  const drawerLeft = el('div', undefined, 'pr-drawer-controls');
  const autoKickLabel = el('label', undefined, 'checkbox-label');
  const autoKickInput = el('input');
  autoKickInput.type = 'checkbox';
  autoKickInput.id = 'pr-auto-kick';
  autoKickLabel.append(autoKickInput, el('span', 'Open the drawer automatically after cash sales'));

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
  const receiptActions = el('div', undefined, 'pr-card-actions');
  receiptActions.append(test80Btn);
  slot80mm.card.append(receiptActions);
  drawerButtons.append(kickBtn);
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
  let shownView, savedRouting, pendingAction;
  let loading = false;
  const state = () => getContext?.()?.state;
  const station = () => state()?.station;
  // Unlocking Owner settings should leave this clerk's choices in place.
  const viewKey = () => {
    const {staff = {}, station = {}} = state() || {};
    return JSON.stringify([station.id, station.shared, station.main, station.deviceId,
      staff.signInRequired, staff.current?.id, staff.current?.signInKey, staff.current?.signedInAt]);
  };
  const current = sequence => dialog.open && sequence === loadSequence && shownView === viewKey();
  const paired = () => station()?.shared === true && station()?.main === false;

  function showPairedPrinting() {
    detectedPrinters = [];
    savedRouting = null;
    loading = false;
    dialog.removeAttribute('aria-busy');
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
      return `${p.name} (${dpiText})`;
    }
    return p.name;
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
      const width = receiptWidthField.select.value === 'auto' ? ' · ' + info.receiptPaperWidth : '';
      slot80mm.badge.textContent = `Detected: ${info.vendorName}${modelStr} · ${info.receiptProtocolLabel}${width}`;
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
      const savedOpt = el('option', selectedValue + ' (Not detected)');
      savedOpt.value = selectedValue;
      select.append(savedOpt);
    }
    select.value = selectedValue || '';
  }

  const fields = {
    label4x6: slot4x6.select, labelProtocol: labelModeField.select,
    receipt80mm: slot80mm.select, receiptProtocol: receiptModeField.select,
    receiptPaperWidth: receiptWidthField.select, letterLaser: slotLetter.select,
    drawerProtocol: drawerProtoField.select, cashDrawerPin: pinField.select,
    autoKickDrawerOnCash: autoKickInput,
  };
  const dirtyLabel = el('span', 'Unsaved choices', 'pr-dirty');
  footer.insertBefore(dirtyLabel, saveBtn);
  const available = slot => detectedPrinters.some(p => p.name === slot.select.value);

  function readChoices() {
    const choices = Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.value]));
    choices.autoKickDrawerOnCash = autoKickInput.checked;
    choices.cashDrawerPin = Number(pinField.select.value);
    return choices;
  }

  function edits() {
    if (!savedRouting) return {};
    return Object.fromEntries(Object.entries(readChoices()).filter(([key, value]) => value !== savedRouting[key]));
  }

  function showChoices(routing = {}) {
    populateSelect(slot4x6.select, detectedPrinters, routing.label4x6, 'label');
    populateSelect(slot80mm.select, detectedPrinters, routing.receipt80mm, 'receipt');
    populateSelect(slotLetter.select, detectedPrinters, routing.letterLaser, 'letter');
    labelModeField.select.value = routing.labelProtocol || 'auto';
    receiptModeField.select.value = routing.receiptProtocol || 'auto';
    receiptWidthField.select.value = routing.receiptPaperWidth || 'auto';
    drawerProtoField.select.value = routing.drawerProtocol || 'auto';
    autoKickInput.checked = routing.autoKickDrawerOnCash === true;
    pinField.select.value = routing.cashDrawerPin === 1 ? '1' : '0';
    updateBadges();
  }

  function syncControls() {
    const busy = loading || !!pendingAction;
    const disabled = busy || !savedRouting;
    dialog.setAttribute('aria-busy', String(busy));
    refreshBtn.disabled = busy;
    for (const field of Object.values(fields)) field.disabled = disabled;
    dirtyLabel.hidden = !Object.keys(edits()).length;
    saveBtn.disabled = disabled;
    // Empty printer names fall back to the saved queue on the server.
    // Dispatch only to a detected device selected on screen.
    testLabelBtn.disabled = disabled || !available(slot4x6);
    test80Btn.disabled = kickBtn.disabled = disabled || !available(slot80mm);
  }

  for (const field of Object.values(fields)) field.addEventListener('change', () => {
    updateBadges();
    syncControls();
    setStatus(dirtyLabel.hidden ? 'Showing saved choices.' : 'Test the selected printers or save your changes.');
  });

  async function load({refresh = false} = {}) {
    const sequence = ++loadSequence;
    const changes = refresh && shownView === viewKey() ? edits() : {};
    shownView = viewKey();
    if (paired()) {
      showPairedPrinting();
      return;
    }
    if (!body.contains(grid)) body.replaceChildren(statusEl, grid, drawerBox, footer);
    if (!refresh) {
      savedRouting = null;
      detectedPrinters = [];
      showChoices();
    }
    loading = true;
    syncControls();
    try {
      // A recently closed dialog may still be saving. Wait before reading
      // old assignments or allowing a second physical command.
      if (pendingAction) {
        setStatus('Waiting for the previous printer action to finish…');
        await pendingAction.catch(() => {});
        if (!current(sequence)) return;
      }
      setStatus('Loading installed Windows printers…');
      const data = await api('/api/printer-routing', undefined, 'GET');
      if (!current(sequence)) return;
      detectedPrinters = Array.isArray(data?.printers) ? data.printers.filter(p => p?.name) : [];
      showChoices(data.routing);
      savedRouting = readChoices();
      if (Object.keys(changes).length) showChoices({...savedRouting, ...changes});
      const count = detectedPrinters.length;
      if (data.inventoryAvailable === false) {
        setStatus('Windows could not list printers. Check the connection and refresh the list.', true);
      } else {
        setStatus(count
          ? `${count} Windows printer${count === 1 ? '' : 's'} detected. Select a printer to test it. Owner access is required to test or save.`
          : 'No Windows printers detected. You can still use the browser print window.');
      }
    } catch (error) {
      if (!current(sequence)) return;
      if (error.code === 'USE_LOCAL_PRINT_WINDOW') {
        showPairedPrinting();
        return;
      }
      detectedPrinters = [];
      updateBadges();
      setStatus(error.message || 'Could not load printer routing. Refresh the list to try again.', true);
    } finally {
      if (current(sequence) && body.contains(grid)) {
        loading = false;
        syncControls();
      }
    }
  }

  refreshBtn.addEventListener('click', () => void load({refresh: true}));

  async function perform(button, path, payload, progress, success, announcement) {
    const sequence = loadSequence;
    if (!current(sequence) || button.disabled || pendingAction || !body.contains(grid)) return;
    const owner = button !== kickBtn;
    if (!privateViewAllowed(state(), {owner})) {
      setStatus(owner ? 'Unlock Owner settings, then select this action again.' : 'Sign in before opening the drawer.', true);
      if (owner) openManager?.({isCurrent: () => current(sequence)});
      return;
    }
    const scope = privateViewIdentity(state());
    const authorized = () => scope === privateViewIdentity(state()) && privateViewAllowed(state(), {owner});
    setStatus(progress);
    try {
      pendingAction = api('/api/printer-routing' + path, payload);
      syncControls();
      const result = await pendingAction;
      if (!current(sequence) || !authorized()) return;
      setStatus(success(result));
      if (announcement) announce?.(announcement);
    } catch (error) {
      if (current(sequence) && authorized()) setStatus(error.message || 'Could not finish the printer action.', true);
    } finally {
      pendingAction = null;
      if (current(sequence)) {
        if (!authorized()) setStatus('Access changed. Check the printer or drawer before trying again.', true);
        syncControls();
      }
    }
  }

  saveBtn.addEventListener('click', () => void perform(saveBtn, '', readChoices(),
    'Saving printer choices…', result => {
      showChoices(result.routing);
      savedRouting = readChoices();
      return 'Printer choices saved.';
    }, 'Printer choices saved.'));

  testLabelBtn.addEventListener('click', () => void perform(testLabelBtn, '/test-label', {
    printerName: slot4x6.select.value,
    labelProtocol: labelModeField.select.value,
  }, 'Printing 4×6 test label (no postage)…',
  res => `Test label queued on ${res.printerName} via ${res.labelProtocol} at ${res.dpi} DPI (Job #${res.windowsJobId}).`,
  'Test label queued.'));

  test80Btn.addEventListener('click', () => void perform(test80Btn, '/test-receipt', {
    printerName: slot80mm.select.value,
    receiptProtocol: receiptModeField.select.value,
    receiptPaperWidth: receiptWidthField.select.value,
    kickDrawer: false,
  }, 'Printing test receipt…',
  res => `Test receipt (${res.paperWidth} · ${res.protocol}) queued on ${res.printerName} (Job #${res.windowsJobId}).`));

  kickBtn.addEventListener('click', () => void perform(kickBtn, '/kick-drawer', {
    printerName: slot80mm.select.value,
    receiptProtocol: receiptModeField.select.value,
    drawerProtocol: drawerProtoField.select.value,
    cashDrawerPin: Number(pinField.select.value),
  }, 'Sending cash drawer signal…',
  res => `Drawer signal sent to ${res.printerName} (Pin ${res.pin === 1 ? '5' : '2'}, Job #${res.windowsJobId}). Check that it opened.`,
  'Cash drawer signal sent.'));

  document.addEventListener('shipsimple:state', () => {
    if (dialog.open && viewKey() !== shownView) void load();
  });

  return {
    open() {
      if (dialog.open) return;
      dialog.showModal();
      void load();
    },
  };
}
