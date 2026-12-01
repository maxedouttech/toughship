// ShipSimple 3.0 3-Printer Auto-Routing & Cash Drawer Kick UI
import {icon} from './counter-icons.mjs';

function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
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
  title.append(icon('printer', 22), el('span', '3-Printer Auto-Routing & Cash Drawer'));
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
    card.append(h, p, label);
    return {card, select};
  }

  const slot4x6 = makeSlot('pr-slot-4x6', '4×6 Thermal Labels', 'label', 'Zebra / Rollo shipping labels, shelf stickers, and retail barcode tags.');
  const slot80mm = makeSlot('pr-slot-80mm', '80mm Thermal Receipts', 'receipt', 'Epson / Star sales receipts, thermal Z-Reports, and RJ-11 cash drawer kick.');
  const slotLetter = makeSlot('pr-slot-letter', 'Letter Laser / Inkjet', 'document', 'End-of-day manifests, commercial invoices, quotes, freight work orders, and A/R statements.');
  grid.append(slot4x6.card, slot80mm.card, slotLetter.card);

  const drawerBox = el('section', undefined, 'pr-drawer-box');
  const drawerLeft = el('div');
  const autoKickLabel = el('label', undefined, 'checkbox-label');
  const autoKickInput = el('input');
  autoKickInput.type = 'checkbox';
  autoKickInput.id = 'pr-auto-kick';
  autoKickLabel.append(autoKickInput, el('span', 'Automatically kick cash drawer on completed Cash sales'));
  const pinLabel = el('label', 'RJ-11 Drawer Pin');
  const pinSelect = el('select');
  pinSelect.id = 'pr-drawer-pin';
  for (const [val, txt] of [['0', 'Pin 2 (Epson / Star standard)'], ['1', 'Pin 5 (Secondary drawer)']]) {
    const opt = el('option', txt);
    opt.value = val;
    pinSelect.append(opt);
  }
  pinLabel.append(pinSelect);
  drawerLeft.append(autoKickLabel, pinLabel);

  const drawerButtons = el('div', undefined, 'pr-actions');
  const kickBtn = el('button', undefined, 'secondary-button');
  kickBtn.type = 'button';
  kickBtn.append(icon('cash', 18), el('span', 'Kick Cash Drawer Now'));
  const test80Btn = el('button', undefined, 'secondary-button');
  test80Btn.type = 'button';
  test80Btn.append(icon('receipt', 18), el('span', 'Print 80mm Test Receipt'));
  drawerButtons.append(kickBtn, test80Btn);
  drawerBox.append(drawerLeft, drawerButtons);

  const footer = el('div', undefined, 'pr-actions');
  const refreshBtn = el('button', undefined, 'secondary-button');
  refreshBtn.type = 'button';
  refreshBtn.append(icon('refresh', 17), el('span', 'Refresh Windows Printers'));
  const saveBtn = el('button', undefined, 'primary-button');
  saveBtn.type = 'button';
  saveBtn.append(icon('save', 17), el('span', 'Save 3-Printer Routing'));
  footer.append(refreshBtn, saveBtn);

  body.append(statusEl, grid, drawerBox, footer);
  dialog.append(head, body);
  document.body.append(dialog);

  function setStatus(msg, isError = false) {
    statusEl.textContent = msg;
    statusEl.classList.toggle('is-err', isError);
  }

  function populateSelect(select, printers, selectedValue) {
    select.replaceChildren();
    const noneOpt = el('option', 'Browser print dialog (not assigned)');
    noneOpt.value = '';
    select.append(noneOpt);
    const seen = new Set(['']);
    for (const p of printers) {
      if (!p?.name || seen.has(p.name)) continue;
      seen.add(p.name);
      const opt = el('option', p.name + (p.isZebra ? ' (Zebra ZPL)' : ''));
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

  async function load() {
    setStatus('Loading installed Windows printers…');
    try {
      const data = await api('/api/printer-routing', undefined, 'GET');
      const printers = Array.isArray(data?.printers) ? data.printers : [];
      const routing = data?.routing || {};
      populateSelect(slot4x6.select, printers, routing.label4x6);
      populateSelect(slot80mm.select, printers, routing.receipt80mm);
      populateSelect(slotLetter.select, printers, routing.letterLaser);
      autoKickInput.checked = routing.autoKickDrawerOnCash === true;
      pinSelect.value = routing.cashDrawerPin === 1 ? '1' : '0';
      setStatus(printers.length
        ? `${printers.length} Windows printer${printers.length === 1 ? '' : 's'} detected. Owner PIN is required to save changes.`
        : 'No local Windows printers detected yet. You can still configure browser print fallback.');
    } catch (error) {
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
    setStatus('Saving 3-printer routing…');
    try {
      await api('/api/printer-routing', {
        label4x6: slot4x6.select.value,
        receipt80mm: slot80mm.select.value,
        letterLaser: slotLetter.select.value,
        autoKickDrawerOnCash: autoKickInput.checked,
        cashDrawerPin: Number(pinSelect.value) === 1 ? 1 : 0,
      });
      setStatus('Saved! ShipSimple will route labels, receipts, and documents automatically.');
      announce?.('3-printer routing saved.');
    } catch (error) {
      setStatus(error.message || 'Could not save printer routing.', true);
    }
  });

  kickBtn.addEventListener('click', async () => {
    setStatus('Sending ESC/POS cash drawer kick pulse…');
    try {
      const res = await api('/api/printer-routing/kick-drawer', {
        printerName: slot80mm.select.value,
        cashDrawerPin: Number(pinSelect.value) === 1 ? 1 : 0,
      });
      setStatus(`Cash drawer kick sent to ${res.printerName} (Job #${res.windowsJobId}).`);
      announce?.('Cash drawer opened.');
    } catch (error) {
      setStatus(error.message || 'Could not kick cash drawer.', true);
    }
  });

  test80Btn.addEventListener('click', async () => {
    setStatus('Printing 80mm thermal test receipt…');
    try {
      const res = await api('/api/printer-routing/test-receipt', {
        printerName: slot80mm.select.value,
        kickDrawer: autoKickInput.checked,
      });
      setStatus(`80mm test receipt queued on ${res.printerName} (Job #${res.windowsJobId}).`);
    } catch (error) {
      setStatus(error.message || 'Could not print test receipt.', true);
    }
  });

  return {
    open() {
      if (!dialog.open) dialog.showModal();
      void load();
    },
  };
}
