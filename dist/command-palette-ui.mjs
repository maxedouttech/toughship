import {icon} from './counter-icons.mjs';

const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
};

let instance;
export const openCommandPalette = () => instance?.open();

export function initCommandPalette({
  getContext = () => ({}),
  openShipmentHub,
  openClaims,
  openBoxFitter,
  openQuoteSheet,
  openCustomsInvoice,
  openAnalytics,
  openPickupAlerts,
  openFreightCrating,
  openZReport,
  openRegister,
  openBackups,
  announce
} = {}) {
  if (instance) return instance;

  if (!document.getElementById('command-palette-style')) {
    const link = el('link');
    link.id = 'command-palette-style';
    link.rel = 'stylesheet';
    link.href = new URL('./command-palette-ui.css', import.meta.url).href;
    document.head.append(link);
  }

  const clickId = id => () => {
    const node = document.getElementById(id);
    if (node && !node.disabled) {
      node.click();
      return true;
    }
    return false;
  };

  const commands = [
    { id: 'ship', group: 'Shipping', label: 'New shipment', keywords: 'ship package label create quote', shortcut: 'Alt+1', iconName: 'shipping', run: () => { clickId('station-new-shipment')(); document.getElementById('counter-sender-name')?.focus({ preventScroll: true }); } },
    { id: 'hub', group: 'Shipping', label: 'Open Shipment Hub', keywords: 'nexus all shipments board status tracking ready', shortcut: 'Alt+2', iconName: 'compare', run: () => openShipmentHub?.() },
    { id: 'manifest', group: 'Shipping', label: 'Print End-of-Day Carrier Manifest', keywords: 'eod handover scan closeout driver manifest', shortcut: '', iconName: 'print', run: async () => { if (await openShipmentHub?.()) setTimeout(() => document.getElementById('nx-print-manifest')?.click(), 220); } },
    { id: 'box-fitter', group: 'Shipping', label: 'Smart Box Fitter & DIM weight optimizer', keywords: 'box size fit dimensions dim surcharge packing', shortcut: 'Alt+B', iconName: 'packing', run: () => openBoxFitter?.() },
    { id: 'quote-sheet', group: 'Shipping', label: 'Print / copy customer quote sheet', keywords: 'estimate compare prices print customer quote', shortcut: '', iconName: 'document', run: () => openQuoteSheet?.() },
    { id: 'dropoff', group: 'Shipping', label: 'Batch carrier drop-off intake', keywords: 'dropoff ups fedex usps dhl prepaid receipt', shortcut: 'Alt+4', iconName: 'parcels', run: clickId('station-dropoffs') },
    { id: 'return', group: 'Shipping', label: 'Receive prepaid return / QR code', keywords: 'amazon return qr label', shortcut: '', iconName: 'returns', run: clickId('station-returns') },
    { id: 'pickup', group: 'Shipping', label: 'Carrier pickup checklist', keywords: 'driver handover scan pickup', shortcut: '', iconName: 'truck', run: clickId('station-pickups') },
    { id: 'claims', group: 'Shipping', label: 'Carrier Claims Manager (damage / loss)', keywords: 'claim damaged lost insurance reimbursement deadline', shortcut: 'Alt+5', iconName: 'shield', run: () => openClaims?.() },
    { id: 'customs-invoice', group: 'Shipping', label: 'Commercial Invoice & HS Tariff Helper', keywords: 'international customs hs tariff schedule b duty invoice export', shortcut: '', iconName: 'document', run: () => openCustomsInvoice?.() },
    { id: 'freight-crating', group: 'Shipping', label: 'Freight / LTL & Custom Crating Calculator', keywords: 'freight ltl pallet crate nmfc class density oversize lumber', shortcut: '', iconName: 'truck', run: () => openFreightCrating?.() },
    { id: 'address-confirm', group: 'Shipping', label: 'Send delivery address to customer display', keywords: 'verify signature monitor confirm address', shortcut: '', iconName: 'check', run: clickId('send-address-confirm') },
    { id: 'history', group: 'Shipping', label: 'Saved shipments & label reprints', keywords: 'history reprint void tracking', shortcut: '', iconName: 'history', run: clickId('station-history') },
    { id: 'register', group: 'Register & Customers', label: 'Open Register POS', keywords: 'pos checkout pay cash card cart', shortcut: 'Alt+3', iconName: 'register', run: () => openRegister?.() || clickId('station-register')() },
    { id: 'z-report', group: 'Register & Customers', label: 'End-of-Shift Z-Report & Cash Drawer Counter', keywords: 'z report closeout cash drawer bills coins over short safe deposit', shortcut: 'Alt+7', iconName: 'register', run: () => openZReport?.() },
    { id: 'customers', group: 'Register & Customers', label: 'Customer accounts & A/R billing', keywords: 'customers invoice aging account house', shortcut: '', iconName: 'customers', run: clickId('station-customers') },
    { id: 'mailboxes', group: 'Register & Customers', label: 'Mailboxes & incoming packages', keywords: 'cmra mailbox hold pickup mail', shortcut: '', iconName: 'mailbox', run: clickId('station-mail-services') },
    { id: 'pickup-alerts', group: 'Register & Customers', label: 'Customer Pickup & Hold Alert Center', keywords: 'sms email notify alert arrival hold overdue mailbox', shortcut: '', iconName: 'mailbox', run: () => openPickupAlerts?.() },
    { id: 'display', group: 'Register & Customers', label: 'Open Customer Display monitor window', keywords: 'second screen pole display monitor', shortcut: '', iconName: 'desktop', run: () => { window.open('./customer-display.html', 'shipsimple-customer-display'); } },
    { id: 'analytics', group: 'Management', label: 'Store Analytics Dashboard (Revenue & Peak Hours)', keywords: 'analytics dashboard chart trend carrier share heatmap peak hours', shortcut: 'Alt+6', iconName: 'chart', run: () => openAnalytics?.() },
    { id: 'reports', group: 'Management', label: 'Reports Hub & Drop-off Commissions', keywords: 'sales cogs margin commissions access point hal', shortcut: '', iconName: 'chart', run: clickId('station-reports') },
    { id: 'backups', group: 'Management', label: 'Back up store records (USB / cloud)', keywords: 'backup restore usb onedrive encrypted', shortcut: '', iconName: 'backup', run: () => openBackups?.() },
    { id: 'utilities', group: 'Management', label: 'Notary logbook & counter calculators', keywords: 'notary shred fax copy packing calculator', shortcut: '', iconName: 'tools', run: clickId('station-utilities') },
    { id: 'settings', group: 'Management', label: 'Store setup & settings', keywords: 'owner settings markup tax printer stripe square', shortcut: '', iconName: 'settings', run: clickId('settings-button') },
    { id: 'help', group: 'Management', label: 'Quick guide & shortcuts', keywords: 'help practice guide tutorial', shortcut: '', iconName: 'help', run: clickId('help-button') }
  ];

  // Add compact "Ctrl+K" button to topbar
  const masthead = document.querySelector('.cs-masthead') || document.querySelector('.topbar');
  if (masthead && !document.getElementById('cmd-palette-open')) {
    const trigger = el('button', undefined, 'cmd-trigger');
    trigger.type = 'button';
    trigger.id = 'cmd-palette-open';
    trigger.title = 'Open Quick Command Palette (Ctrl+K or F2)';
    trigger.append(icon('search', 16), el('span', 'Quick jump'), el('kbd', 'Ctrl+K'));
    trigger.addEventListener('click', () => open());
    const nav = masthead.querySelector('nav, .cs-utility-actions');
    if (nav) nav.before(trigger);
    else masthead.append(trigger);
  }

  const dialog = el('dialog', undefined, 'cmd-dialog');
  dialog.id = 'command-palette-dialog';
  dialog.setAttribute('aria-label', 'Quick Command Palette');

  const inputRow = el('div', undefined, 'cmd-input-row');
  inputRow.append(icon('search', 20));
  const input = el('input');
  input.id = 'cmd-palette-input';
  input.type = 'search';
  input.autocomplete = 'off';
  input.placeholder = 'Jump to any counter tool, report, or action…';
  input.setAttribute('aria-label', 'Search counter commands');
  const escHint = el('kbd', 'Esc', 'cmd-esc');
  inputRow.append(input, escHint);

  const list = el('div', undefined, 'cmd-list');
  list.id = 'cmd-palette-list';
  list.setAttribute('role', 'listbox');

  const footer = el('footer', undefined, 'cmd-footer');
  footer.append(
    el('span', '↑↓ Move · Enter Open'),
    el('span', 'Shortcuts: Alt+1 Ship · Alt+2 Hub · Alt+3 Register · Alt+4 Drop-off · Alt+5 Claims · Alt+B Box Fitter')
  );

  dialog.append(inputRow, list, footer);
  document.body.append(dialog);

  let filtered = [...commands];
  let activeIndex = 0;

  const isLocked = () => document.body.dataset.staffEntryRequired === 'true' || getContext()?.state?.staff?.signInRequired === true;

  function scoreCommand(cmd, q) {
    if (!q) return 1;
    const hay = `${cmd.label} ${cmd.group} ${cmd.keywords}`.toLowerCase();
    const parts = q.split(/\s+/).filter(Boolean);
    if (!parts.every(p => hay.includes(p))) return 0;
    if (cmd.label.toLowerCase().startsWith(q)) return 4;
    if (cmd.label.toLowerCase().includes(q)) return 3;
    return 2;
  }

  function render() {
    const q = input.value.trim().toLowerCase();
    filtered = commands
      .map(c => ({ c, score: scoreCommand(c, q) }))
      .filter(x => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .map(x => x.c);

    if (activeIndex >= filtered.length) activeIndex = 0;
    list.replaceChildren();

    if (!filtered.length) {
      list.append(el('p', 'No matching counter actions. Try "hub", "claim", "box", "register", or "backup".', 'cmd-empty'));
      return;
    }

    let lastGroup = '';
    filtered.forEach((cmd, idx) => {
      if (!q && cmd.group !== lastGroup) {
        lastGroup = cmd.group;
        list.append(el('div', cmd.group, 'cmd-group-label'));
      }
      const item = el('button', undefined, 'cmd-item' + (idx === activeIndex ? ' is-active' : ''));
      item.type = 'button';
      item.role = 'option';
      item.setAttribute('aria-selected', String(idx === activeIndex));
      item.dataset.cmdId = cmd.id;
      const left = el('span', undefined, 'cmd-item-left');
      left.append(icon(cmd.iconName || 'tools', 18), el('span', cmd.label));
      item.append(left);
      if (cmd.shortcut) item.append(el('kbd', cmd.shortcut));
      item.addEventListener('mouseenter', () => {
        activeIndex = idx;
        for (const n of list.querySelectorAll('.cmd-item')) {
          n.classList.toggle('is-active', n === item);
          n.setAttribute('aria-selected', String(n === item));
        }
      });
      item.addEventListener('click', () => execute(cmd));
      list.append(item);
    });
  }

  function execute(cmd) {
    if (!cmd) return;
    dialog.close();
    try {
      cmd.run?.();
      announce?.(`Opened ${cmd.label}.`);
    } catch {}
  }

  function open() {
    if (isLocked()) return false;
    input.value = '';
    activeIndex = 0;
    render();
    if (!dialog.open) dialog.showModal();
    input.focus();
    return true;
  }

  input.addEventListener('input', () => { activeIndex = 0; render(); });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filtered.length) { activeIndex = (activeIndex + 1) % filtered.length; render(); }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filtered.length) { activeIndex = (activeIndex - 1 + filtered.length) % filtered.length; render(); }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      execute(filtered[activeIndex]);
    }
  });

  dialog.addEventListener('click', e => {
    if (e.target === dialog) dialog.close();
  });

  document.addEventListener('keydown', e => {
    if (isLocked()) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (dialog.open) dialog.close();
      else open();
      return;
    }
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || document.activeElement?.isContentEditable;
    if (!typing && e.key === 'F2' && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      open();
      return;
    }
    if (e.altKey && !e.ctrlKey && !e.metaKey) {
      const k = e.key.toLowerCase();
      const shortcutMap = { '1': 'ship', '2': 'hub', '3': 'register', '4': 'dropoff', '5': 'claims', '6': 'analytics', '7': 'z-report', 'b': 'box-fitter' };
      const targetId = shortcutMap[k];
      if (targetId) {
        e.preventDefault();
        const cmd = commands.find(c => c.id === targetId);
        execute(cmd);
      }
    }
  });

  instance = { open, close: () => dialog.close(), dialog, commands };
  return instance;
}
