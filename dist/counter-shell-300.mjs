// ToughShip 3.3 Unified Counter Shell — Plain-English Everyday Tabs + Calm "More Tools" Menu
import {icon} from './counter-icons.mjs';
import {counterShortcuts} from './command-palette-ui.mjs';
import {cancelPendingWorkspace} from './lazy-workspace.mjs';
import {staffNavigationAllows} from './staff-policy-core.mjs';
import {reflectStaffPolicy} from './staff-policy-ui.mjs';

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
  'closing-checklist-dialog',
];

// Primary 5 everyday clerk jobs (plain English, zero jargon)
const WORKSPACES = [
  {id: 'ship', label: 'Ship', iconName: 'parcel', key: counterShortcuts.ship, dialogIds: []},
  {id: 'register', label: 'Register', iconName: 'register', key: counterShortcuts.register, dialogIds: ['register-dialog']},
  {id: 'dropoffs', label: 'Drop-Offs', iconName: 'return', key: counterShortcuts.dropoff, dialogIds: ['returns-dialog', 'operations-dialog']},
  {id: 'hub', label: 'All Shipments', iconName: 'parcels', key: counterShortcuts.hub, dialogIds: ['shipment-hub-dialog']},
  {id: 'mailboxes', label: 'Mailboxes', iconName: 'mailbox', dialogIds: ['ms-dialog']},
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
  if (openSet.has('store-analytics-dialog') || openSet.has('reports-hub-dialog')) return 'analytics';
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
  openInventory,
  openClosingChecklist,
  openHelpGuide,
  onShip,
  announce,
} = {}) {
  if (document.getElementById('ss3-workspace-dock')) return null;

  const css = el('link');
  css.rel = 'stylesheet';
  css.href = new URL('./counter-shell-300.css', import.meta.url).href;
  document.head.append(css);

  document.body.classList.add('ss3-unified-nav');

  let fullFrame = true;
  try {
    const saved = localStorage.getItem(FULLFRAME_KEY);
    if (saved === 'false') fullFrame = false;
  } catch { /* ignore */ }

  const dock = el('nav', undefined, 'ss3-workspace-dock');
  dock.id = 'ss3-workspace-dock';
  dock.setAttribute('aria-label', 'Everyday counter jobs');

  const tabGroup = el('div', undefined, 'ss3-dock-tabs');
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
    const staff = getContext?.()?.state?.staff;
    if (id !== 'analytics' && !staffNavigationAllows(staff, 'counter')) return;
    cancelPendingWorkspace();
    closeMoreMenu();
    if (id === 'ship') {
      closeOtherWorkspaces([]);
      if (onShip) onShip();
      else document.getElementById('package')?.scrollIntoView({block: 'start'});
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
      if (typeof openMailboxes === 'function') openMailboxes({tab: 'mailboxes'});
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
    btn.append(icon(ws.iconName, 18), el('span', ws.label));
    if (ws.id === 'register' || ws.id === 'hub') {
      const badge = el('span', '', 'ss3-badge');
      badge.hidden = true;
      badges.set(ws.id, badge);
      btn.append(badge);
    }
    if (ws.key) {
      btn.append(el('kbd', ws.key));
      btn.setAttribute('aria-keyshortcuts', ws.key);
    }
    btn.addEventListener('click', () => switchWorkspace(ws.id));
    tabButtons.set(ws.id, btn);
    tabGroup.append(btn);
  }

  const toolsGroup = el('div', undefined, 'ss3-dock-tools');

  // 1. Everyday Scan Barcode button
  const scanBtn = el('button', undefined, 'ss3-tool-btn');
  scanBtn.type = 'button';
  scanBtn.id = 'ss3-scan-trigger';
  scanBtn.title = 'Scan or type any tracking number, product barcode, mailbox number, or receipt';
  const scanDot = el('span', undefined, 'ss3-dot');
  scanDot.setAttribute('aria-hidden', 'true');
  scanBtn.append(scanDot, icon('barcode', 18), el('span', 'Scan Barcode'), el('kbd', '/'));
  scanBtn.addEventListener('click', () => openScanBar?.());

  // 2. Walk-In Customer Line (shows badge when walk-ins are waiting)
  const kioskBtn = el('button', undefined, 'ss3-tool-btn');
  kioskBtn.type = 'button';
  kioskBtn.id = 'ss3-kiosk-trigger';
  kioskBtn.title = 'Customers who typed their address on the counter tablet or phone QR code';
  const kioskBadge = el('span', '0', 'ss3-badge is-ok');
  kioskBadge.id = 'ss3-kiosk-badge';
  kioskBadge.hidden = true;
  kioskBtn.append(icon('customers', 18), el('span', 'Walk-In Line'), kioskBadge);
  kioskBtn.addEventListener('click', () => openKioskQueue?.());

  // 3. Plain-English "How Do I...?" Help button for new clerks
  const helpBtn = el('button', undefined, 'ss3-tool-btn');
  helpBtn.type = 'button';
  helpBtn.id = 'ss3-how-do-i-trigger';
  helpBtn.title = 'Step-by-step plain-English guide for common counter tasks';
  helpBtn.append(icon('help', 18), el('span', 'How Do I…?'));
  helpBtn.addEventListener('click', () => openHelpGuide?.());

  // 4. Calm "More Tools" dropdown menu (keeps owner & specialty tools organized, not crowding the bar)
  const moreWrap = el('div', undefined, 'ss3-more-wrap');
  const moreBtn = el('button', undefined, 'ss3-tool-btn');
  moreBtn.type = 'button';
  moreBtn.id = 'ss3-more-tools-trigger';
  moreBtn.setAttribute('aria-haspopup', 'menu');
  moreBtn.setAttribute('aria-expanded', 'false');
  moreBtn.append(icon('tools', 18), el('span', 'More ▾'));

  const moreMenu = el('div');
  moreMenu.id = 'ss3-more-menu';
  moreMenu.setAttribute('role', 'menu');
  moreMenu.setAttribute('aria-labelledby', moreBtn.id);
  moreBtn.setAttribute('aria-controls', moreMenu.id);
  moreMenu.hidden = true;

  function closeMoreMenu(returnFocus = false) {
    moreMenu.hidden = true;
    moreBtn.setAttribute('aria-expanded', 'false');
    if (returnFocus) moreBtn.focus({preventScroll: true});
  }

  function menuItems() {
    return [...moreMenu.querySelectorAll('[role="menuitem"]:enabled')].filter(item => item.getClientRects().length);
  }

  function openMoreMenu(index = 0) {
    moreMenu.hidden = false;
    moreBtn.setAttribute('aria-expanded', 'true');
    moreMenu.scrollTop = 0;
    menuItems().at(index)?.focus();
  }

  function addMenuItem(iconName, label, description, onClick) {
    const item = el('button', undefined, 'ss3-more-item');
    item.type = 'button';
    item.setAttribute('role', 'menuitem');
    const txt = el('div');
    txt.append(el('strong', label), el('small', description));
    item.append(icon(iconName, 20), txt);
    item.addEventListener('click', () => {
      closeMoreMenu(true);
      onClick?.();
    });
    moreMenu.append(item);
    return item;
  }

  moreMenu.append(el('p', 'Daily Counter', 'ss3-more-heading'));
  const quickServices = addMenuItem('stamp', 'Notary, Shredding & Quick Services', 'Notary signatures, passport photos, fax, copies & shredding.', () => openShreddingScale?.());
  addMenuItem('clock', 'Close the Store (End-of-Day)', '5-step closing checklist: pickups, open carts, drawer & backup.', () => openClosingChecklist?.());
  addMenuItem('printer', 'Printers & Cash Drawer', 'Set label, receipt & paper printers or pop the cash drawer.', () => openPrinterRouting?.());

  moreMenu.append(el('p', 'Owner & Back Office', 'ss3-more-heading'));
  addMenuItem('store', 'Retail Items, Photos & Stock', 'Add product photos, icons, category colors, prices & barcodes.', () => openInventory?.());
  const salesReports = addMenuItem('chart', 'Sales reports', 'Look up sales, refunds and stock history.', () => document.getElementById('station-reports')?.click());
  addMenuItem('chart', 'Store analytics', 'Review busy hours and carrier mix.', () => switchWorkspace('analytics'));
  addMenuItem('calendar', 'Mailbox IDs & Renewals', 'Expiring Form 1583 IDs and monthly mailbox renewal bills.', () => openCmraRenewal?.());
  addMenuItem('shield', 'Check Carrier Bills', 'Upload weekly UPS/FedEx CSVs to catch surprise surcharges.', () => openCarrierAudit?.());

  const moreFooter = el('div', undefined, 'ss3-more-footer');
  const layoutBtn = el('button', 'Window: Full Screen', 'ss3-more-pill');
  layoutBtn.type = 'button';
  layoutBtn.setAttribute('role', 'menuitem');
  layoutBtn.addEventListener('click', () => {
    fullFrame = !fullFrame;
    try { localStorage.setItem(FULLFRAME_KEY, String(fullFrame)); } catch { /* ignore */ }
    applyFullFrame();
    announce?.(fullFrame ? 'Full-screen workspaces enabled.' : 'Smaller popup windows enabled.');
  });
  const allToolsBtn = el('button', 'All Tools & Setup ▸', 'ss3-more-pill');
  allToolsBtn.type = 'button';
  allToolsBtn.setAttribute('role', 'menuitem');
  allToolsBtn.addEventListener('click', () => {
    closeMoreMenu();
    const toolsDetails = document.getElementById('fast-more-tools');
    if (toolsDetails) {
      toolsDetails.open = true;
      toolsDetails.scrollIntoView({block: 'center'});
      document.getElementById('cs-tools-filter')?.focus();
    }
  });
  moreFooter.append(layoutBtn, allToolsBtn);
  moreMenu.append(moreFooter);

  function applyFullFrame() {
    document.body.classList.toggle('ss3-fullframe-mode', fullFrame);
    layoutBtn.textContent = fullFrame ? 'Window: Full Screen' : 'Window: Popups';
  }

  moreBtn.addEventListener('click', event => {
    event.stopPropagation();
    if (moreMenu.hidden) openMoreMenu();
    else closeMoreMenu();
  });

  moreWrap.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const key = event.key;
    if (key === 'Escape' && !moreMenu.hidden) {
      event.preventDefault();
      event.stopPropagation();
      closeMoreMenu(true);
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) {
      event.preventDefault();
      const last = key === 'End' || key === 'ArrowUp';
      if (moreMenu.hidden) return openMoreMenu(last ? -1 : 0);
      const items = menuItems();
      const index = items.indexOf(document.activeElement);
      const next = (index + (last ? -1 : 1) + items.length) % items.length;
      items[key === 'Home' ? 0 : key === 'End' ? items.length - 1 : next]?.focus();
    }
  });

  moreWrap.addEventListener('focusout', event => {
    if (event.relatedTarget && !moreWrap.contains(event.relatedTarget)) closeMoreMenu();
  });

  document.addEventListener('click', event => {
    if (!moreMenu.hidden && !moreWrap.contains(event.target)) closeMoreMenu();
  });

  moreWrap.append(moreBtn, moreMenu);
  toolsGroup.append(scanBtn, kioskBtn, helpBtn, moreWrap);
  dock.append(tabGroup, toolsGroup);

  const topbar = document.getElementById('counter-shell-topbar') || document.querySelector('header.topbar');
  if (topbar) topbar.before(dock);
  else document.body.prepend(dock);
  // Dock height changes with employee permissions, text size and available width.
  new ResizeObserver(() => {
    document.body.style.setProperty('--ss3-dock-offset', dock.offsetHeight + 'px');
  }).observe(dock);
  reflectStaffPolicy(getContext?.()?.state);
  applyFullFrame();

  function syncActiveTab(forcedId) {
    const openIds = DOCKABLE_DIALOG_IDS.filter(id => document.getElementById(id)?.open);
    const active = forcedId || workspaceIdForOpenDialogs(openIds);
    for (const [id, btn] of tabButtons) {
      if (id === active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    }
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
        b.append(icon(ws.iconName, 16), el('span', ws.label));
        b.addEventListener('click', () => switchWorkspace(ws.id));
        tabs.append(b);
      }
      const closeBtn = el('button', undefined);
      closeBtn.type = 'button';
      closeBtn.append(icon('back', 16), el('span', 'Back to Ship'));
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
    const staff = state?.staff;
    kioskBtn.dataset.staffHidden = String(!staffNavigationAllows(staff, 'counter'));
    quickServices.dataset.staffHidden = String(!staffNavigationAllows(staff, 'counter'));
    salesReports.dataset.staffHidden = String(!staffNavigationAllows(staff, 'reports'));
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

  function toggleFullFrame() {
    fullFrame = !fullFrame;
    try { localStorage.setItem(FULLFRAME_KEY, String(fullFrame)); } catch { /* ignore */ }
    applyFullFrame();
    announce?.(fullFrame ? 'Full-screen workspaces enabled.' : 'Smaller popup windows enabled.');
    return fullFrame;
  }

  return {
    switchWorkspace,
    isFullFrame: () => fullFrame,
    toggleFullFrame,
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
