// ShipSimple 3.0 Full-Frame Counter Shell & Workspace Switcher
import {icon} from './counter-icons.mjs';

const FULLFRAME_KEY = 'shipsimple-300-fullframe';
const DOCKABLE_DIALOG_IDS = [
  'register-dialog',
  'shipment-hub-dialog',
  'returns-dialog',
  'operations-dialog',
  'ms-dialog',
  'store-analytics-dialog',
  'reports-hub-dialog',
  'claims-dialog',
  'kiosk-queue-dialog',
  'printer-routing-dialog',
  'carrier-audit-dialog',
  'cmra-renewal-dialog',
  'shredding-scale-dialog',
];

const WORKSPACES = [
  {id: 'ship', label: 'Ship', iconName: 'parcel', key: 'Alt+1', dialogIds: []},
  {id: 'register', label: 'Register', iconName: 'register', key: 'Alt+2', dialogIds: ['register-dialog']},
  {id: 'hub', label: 'Shipment Hub', iconName: 'parcels', key: 'Alt+3', dialogIds: ['shipment-hub-dialog']},
  {id: 'dropoffs', label: 'Drop-Offs', iconName: 'return', key: 'Alt+4', dialogIds: ['returns-dialog', 'operations-dialog']},
  {id: 'mailboxes', label: 'Mailboxes', iconName: 'mailbox', key: 'Alt+5', dialogIds: ['ms-dialog']},
  {id: 'analytics', label: 'Analytics', iconName: 'chart', key: 'Alt+6', dialogIds: ['store-analytics-dialog', 'reports-hub-dialog']},
];

function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
}

export function workspaceIdForOpenDialogs(openDialogIds = []) {
  const openSet = new Set(openDialogIds);
  for (const ws of WORKSPACES) {
    if (ws.dialogIds.some(id => openSet.has(id))) return ws.id;
  }
  return 'ship';
}

export function initCounterShell300({
  getContext,
  openRegister,
  openShipmentHub,
  openDropoffs,
  openMailboxes,
  openAnalytics,
  openScanBar,
  openKioskQueue,
  openPrinterRouting,
  openCarrierAudit,
  openCmraRenewal,
  openShreddingScale,
  announce,
} = {}) {
  if (document.getElementById('ss3-workspace-dock')) return null;

  const css = el('link');
  css.rel = 'stylesheet';
  css.href = new URL('./counter-shell-300.css', import.meta.url).href;
  document.head.append(css);

  let fullFrame = true;
  try {
    const saved = localStorage.getItem(FULLFRAME_KEY);
    if (saved === 'false') fullFrame = false;
  } catch { /* ignore storage errors */ }

  const applyFullFrame = () => {
    document.body.classList.toggle('ss3-fullframe-mode', fullFrame);
    fullFrameBtn.setAttribute('aria-pressed', String(fullFrame));
    fullFrameBtn.title = fullFrame
      ? 'Full-frame workspace mode is ON. Click for classic overlay modals.'
      : 'Classic modal mode is ON. Click for 3.0 full-frame workspaces.';
  };

  const dock = el('nav', undefined, 'ss3-workspace-dock');
  dock.id = 'ss3-workspace-dock';
  dock.setAttribute('aria-label', 'ShipSimple 3.0 Workspaces');

  const tabGroup = el('div', undefined, 'ss3-dock-tabs');
  const brandPill = el('span', '3.0', 'ss3-brand-pill');
  brandPill.title = 'ShipSimple 3.0 Unified Counter Shell';
  tabGroup.append(brandPill);

  const tabButtons = new Map();
  const badges = new Map();

  function closeOtherWorkspaces(keepIds = []) {
    const keep = new Set(keepIds);
    for (const id of DOCKABLE_DIALOG_IDS) {
      if (keep.has(id)) continue;
      const d = document.getElementById(id);
      if (d?.open) {
        try { d.close(); } catch { /* ignore */ }
      }
    }
  }

  function switchWorkspace(id) {
    if (id === 'ship') {
      closeOtherWorkspaces([]);
      document.getElementById('package')?.scrollIntoView({block: 'start'});
      syncActiveTab('ship');
      return;
    }
    if (id === 'register') {
      closeOtherWorkspaces(['register-dialog']);
      if (typeof openRegister === 'function') openRegister();
      else document.getElementById('station-register')?.click();
      return;
    }
    if (id === 'hub') {
      closeOtherWorkspaces(['shipment-hub-dialog']);
      if (typeof openShipmentHub === 'function') openShipmentHub();
      else document.getElementById('station-shipment-hub')?.click();
      return;
    }
    if (id === 'dropoffs') {
      closeOtherWorkspaces(['returns-dialog', 'operations-dialog']);
      if (typeof openDropoffs === 'function') openDropoffs();
      else (document.getElementById('station-returns') || document.getElementById('station-dropoffs'))?.click();
      return;
    }
    if (id === 'mailboxes') {
      closeOtherWorkspaces(['ms-dialog']);
      if (typeof openMailboxes === 'function') openMailboxes();
      else document.getElementById('station-mailboxes')?.click();
      return;
    }
    if (id === 'analytics') {
      closeOtherWorkspaces(['store-analytics-dialog', 'reports-hub-dialog']);
      if (typeof openAnalytics === 'function') openAnalytics();
      else document.dispatchEvent(new CustomEvent('shipsimple:analytics-open'));
    }
  }

  for (const ws of WORKSPACES) {
    const btn = el('button', undefined, 'ss3-tab-btn');
    btn.type = 'button';
    btn.dataset.ss3Workspace = ws.id;
    btn.append(icon(ws.iconName, 17), el('span', ws.label));
    if (ws.id === 'register' || ws.id === 'hub') {
      const badge = el('span', '', 'ss3-badge');
      badge.hidden = true;
      badges.set(ws.id, badge);
      btn.append(badge);
    }
    btn.append(el('kbd', ws.key.replace('Alt+', 'A+')));
    btn.addEventListener('click', () => switchWorkspace(ws.id));
    tabButtons.set(ws.id, btn);
    tabGroup.append(btn);
  }

  const toolsGroup = el('div', undefined, 'ss3-dock-tools');

  const scanBtn = el('button', undefined, 'ss3-tool-btn');
  scanBtn.type = 'button';
  scanBtn.id = 'ss3-scan-trigger';
  scanBtn.title = 'Scan or type any tracking #, SKU, mailbox #, or receipt # (shortcut: /)';
  const scanDot = el('span', undefined, 'ss3-dot');
  scanDot.setAttribute('aria-hidden', 'true');
  scanBtn.append(scanDot, icon('barcode', 17), el('span', 'Scan'), el('kbd', '/'));
  scanBtn.addEventListener('click', () => openScanBar?.());

  const kioskBtn = el('button', undefined, 'ss3-tool-btn');
  kioskBtn.type = 'button';
  kioskBtn.id = 'ss3-kiosk-trigger';
  kioskBtn.title = 'Customer Walk-In Kiosk Queue & Counter QR Code';
  const kioskBadge = el('span', '0', 'ss3-badge is-ok');
  kioskBadge.id = 'ss3-kiosk-badge';
  kioskBadge.hidden = true;
  kioskBtn.append(icon('customers', 17), el('span', 'Kiosk'), kioskBadge);
  kioskBtn.addEventListener('click', () => openKioskQueue?.());

  const printerBtn = el('button', undefined, 'ss3-tool-btn');
  printerBtn.type = 'button';
  printerBtn.id = 'ss3-printer-routing-trigger';
  printerBtn.title = '3-Printer Auto-Routing (4x6 / 80mm / Letter) & Cash Drawer Kick';
  printerBtn.append(icon('printer', 17), el('span', 'Printers'));
  printerBtn.addEventListener('click', () => openPrinterRouting?.());

  const auditBtn = el('button', undefined, 'ss3-tool-btn');
  auditBtn.type = 'button';
  auditBtn.id = 'ss3-carrier-audit-trigger';
  auditBtn.title = 'Carrier Invoice Audit & DIM / Surcharge Profit-Leak Catcher';
  auditBtn.append(icon('shield', 17), el('span', 'Audit'));
  auditBtn.addEventListener('click', () => openCarrierAudit?.());

  const cmraBtn = el('button', undefined, 'ss3-tool-btn');
  cmraBtn.type = 'button';
  cmraBtn.id = 'ss3-cmra-trigger';
  cmraBtn.title = 'USPS CMRA Form 1583 Radar & Monthly Mailbox Renewal Batch';
  cmraBtn.append(icon('calendar', 17), el('span', 'CMRA'));
  cmraBtn.addEventListener('click', () => openCmraRenewal?.());

  const shredBtn = el('button', undefined, 'ss3-tool-btn');
  shredBtn.type = 'button';
  shredBtn.id = 'ss3-shredding-trigger';
  shredBtn.title = 'USB Scale Shredding-by-the-Pound & Quick Counter Services';
  shredBtn.append(icon('scale', 17), el('span', 'Shred / Svc'));
  shredBtn.addEventListener('click', () => openShreddingScale?.());

  const fullFrameBtn = el('button', undefined, 'ss3-tool-btn');
  fullFrameBtn.type = 'button';
  fullFrameBtn.id = 'ss3-fullframe-toggle';
  fullFrameBtn.append(icon('eye', 16), el('span', 'Full-Frame'));
  fullFrameBtn.addEventListener('click', () => {
    fullFrame = !fullFrame;
    try { localStorage.setItem(FULLFRAME_KEY, String(fullFrame)); } catch { /* ignore */ }
    applyFullFrame();
    announce?.(fullFrame ? 'Full-frame 3.0 workspaces enabled.' : 'Classic overlay dialog mode enabled.');
  });

  toolsGroup.append(scanBtn, kioskBtn, printerBtn, auditBtn, cmraBtn, shredBtn, fullFrameBtn);
  dock.append(tabGroup, toolsGroup);

  const topbar = document.getElementById('counter-shell-topbar') || document.querySelector('header.topbar');
  if (topbar) topbar.before(dock);
  else document.body.prepend(dock);
  applyFullFrame();

  function syncActiveTab(forcedId) {
    const openIds = DOCKABLE_DIALOG_IDS.filter(id => document.getElementById(id)?.open);
    const active = forcedId || workspaceIdForOpenDialogs(openIds);
    for (const [id, btn] of tabButtons) {
      if (id === active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    }
    // Sync embedded switcher strips inside open dialogs
    for (const id of openIds) {
      const dialog = document.getElementById(id);
      if (!dialog) continue;
      ensureDialogSwitcher(dialog, active);
    }
  }

  function ensureDialogSwitcher(dialog, activeId) {
    let strip = dialog.querySelector(':scope > .ss3-dialog-switcher');
    if (!strip) {
      strip = el('div', undefined, 'ss3-dialog-switcher');
      const tabs = el('div', undefined, 'ss3-ds-tabs');
      for (const ws of WORKSPACES) {
        const b = el('button', undefined);
        b.type = 'button';
        b.dataset.ss3Switch = ws.id;
        b.append(icon(ws.iconName, 15), el('span', ws.label));
        b.addEventListener('click', () => switchWorkspace(ws.id));
        tabs.append(b);
      }
      const closeBtn = el('button', undefined);
      closeBtn.type = 'button';
      closeBtn.append(icon('close', 15), el('span', 'Back to Ship'));
      closeBtn.addEventListener('click', () => switchWorkspace('ship'));
      strip.append(tabs, closeBtn);
      dialog.prepend(strip);
    }
    for (const b of strip.querySelectorAll('[data-ss3-switch]')) {
      if (b.dataset.ss3Switch === activeId) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    }
  }

  function updateBadges() {
    const state = getContext?.()?.state;
    const regBadge = badges.get('register');
    if (regBadge) {
      const cartCount = document.getElementById('cs-cart-count')?.textContent?.trim();
      const countNum = Number(cartCount) || 0;
      regBadge.textContent = String(countNum);
      regBadge.hidden = countNum <= 0;
      regBadge.classList.add('is-ok');
    }
    const hubBadge = badges.get('hub');
    if (hubBadge) {
      const actionCount = Number(state?.shippingOverview?.actionNeededCount || 0);
      hubBadge.textContent = String(actionCount);
      hubBadge.hidden = actionCount <= 0;
    }
  }

  const observer = new MutationObserver(() => {
    syncActiveTab();
    updateBadges();
  });
  observer.observe(document.body, {subtree: true, attributes: true, attributeFilter: ['open']});

  document.addEventListener('shipsimple:state', () => {
    syncActiveTab();
    updateBadges();
  });

  document.addEventListener('shipsimple:kiosk-queue-count', event => {
    const count = Number(event?.detail?.count || 0);
    kioskBadge.textContent = String(count);
    kioskBadge.hidden = count <= 0;
  });

  syncActiveTab('ship');
  updateBadges();

  return {
    switchWorkspace,
    setKioskCount(count) {
      const n = Number(count) || 0;
      kioskBadge.textContent = String(n);
      kioskBadge.hidden = n <= 0;
    },
    setHubActionCount(count) {
      const hubBadge = badges.get('hub');
      if (!hubBadge) return;
      const n = Number(count) || 0;
      hubBadge.textContent = String(n);
      hubBadge.hidden = n <= 0;
    },
  };
}
