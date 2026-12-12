// Universal "<- Back to [Last Screen]" navigation bar for all ToughShip counter dialogs.
import {icon} from './counter-icons.mjs';
import {createNavigationHistory, HOME_SCREEN} from './dialog-history-core.mjs';

const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
};

export const DIALOG_LABELS = Object.freeze({
  'home': 'Ship Counter',
  'register-dialog': 'Register',
  'shipment-hub-dialog': 'All Shipments',
  'returns-dialog': 'Drop-Offs & Returns',
  'operations-dialog': 'Package Board',
  'package-board-dialog': 'Package Board',
  'ms-dialog': 'Mailboxes & Incoming Packages',
  'me-dialog': 'Mailbox Extras',
  'mail-services-extras-dialog': 'Mailbox Extras',
  'ca-dialog': 'Customers, invoices & services',
  'account-history-dialog': 'Customer History',
  'notifications-dialog': 'Customer messages',
  'cu-dialog': 'Labels & tools',
  'retail-inventory-dialog': 'Retail Items & Stock',
  'retail-tag-batches-dialog': 'Retail Price Tags',
  'stocktake-dialog': 'Count Stock',
  'ip-dialog': 'Stock & Orders',
  'ld-dialog': 'Make a Store Label',
  'il-dialog': 'Print an Existing Label',
  'imported-labels-dialog': 'Print an Existing Label',
  'pb-dialog': 'Postage Still Needed',
  'postage-balance-dialog': 'Postage Still Needed',
  'postage-prices-dialog': 'Postage & Retail Prices',
  'history-dialog': 'Saved Shipments',
  'manager-dialog': 'Store Setup & Settings',
  'reports-hub-dialog': 'Reports',
  'reports-dialog': 'Shipment Reports',
  'store-analytics-dialog': 'Store Analytics',
  'shipping-overview-dialog': 'Shipping Sales & Costs',
  'store-day-closeout-dialog': 'Store Day Closeout',
  'accounting-export-dialog': 'Bookkeeper Export',
  'closing-checklist-dialog': 'Close the Store',
  'shredding-scale-dialog': 'Notary, Shredding & Quick Services',
  'z-report-dialog': 'Z-Report & Cash Drawer',
  'kiosk-queue-dialog': 'Walk-In Kiosk Line',
  'claims-dialog': 'Carrier Claims',
  'printer-routing-dialog': 'Printers & Cash Drawer',
  'device-check-dialog': 'Printers & Equipment',
  'carrier-audit-dialog': 'Check Carrier Bills',
  'carrier-billing-dialog': 'Carrier Billing',
  'carrier-closeout-dialog': 'Carrier Paperwork',
  'carrier-programs-dialog': 'Carrier Programs',
  'cmra-renewal-dialog': 'Mailbox IDs & Renewals',
  'mf-dialog': 'Mailbox Form 1583',
  'mi-dialog': 'Mailbox ID Review Dates',
  'ci-dialog': 'Import / Export Customers',
  'customer-import-dialog': 'Import / Export Customers',
  'easypost-services-dialog': 'EasyPost Shipping Services',
  'pickup-alerts-dialog': 'Pickup & Hold Alerts',
  'box-fitter-dialog': 'Smart Box Fitter',
  'quote-sheet-dialog': 'Customer Quote Sheet',
  'customs-invoice-dialog': 'Commercial Invoice',
  'freight-crating-dialog': 'Freight & Crating',
  'backup-dialog': 'Backups & Restore',
  'staff-dialog': 'Staff & Time Clock',
  'store-network-dialog': 'Store Network',
  'continuity-dialog': 'Store Continuity',
  'owner-health-dialog': 'Store Health & Support',
  'readiness-dialog': 'Store Readiness',
  'setup-guide-dialog': 'Setup Guide',
  'history-care-dialog': 'Saved History & Space',
  'daily-workspaces-dialog': 'Counter Workspace',
  'store-trial-dialog': 'Store Trial Check',
  'ss3-how-do-i-dialog': 'How Do I…? Guide',
  'help-dialog': 'Quick Guide',
  'pricing-dialog': 'Shipping Price Rules',
  'packing-manager-dialog': 'Packing Prices',
  'browser-helper-dialog': 'Browser Helper',
  'app-updates-dialog': 'App Updates',
  'tracking-inbox-dialog': 'Tracking Updates',
  'contents-reviews-dialog': 'Contents Reviews',
  'psl-dialog': 'Package Shelf Labels',
});

let instance;

export function initDialogHistory({ openers = {}, announce } = {}) {
  if (instance) return instance;

  if (!document.getElementById('dialog-history-style')) {
    const css = el('link');
    css.id = 'dialog-history-style';
    css.rel = 'stylesheet';
    css.href = new URL('./dialog-history-ui.css', import.meta.url).href;
    document.head.append(css);
  }

  const history = createNavigationHistory();
  const knownOpen = new Set();
  let expectedBackTargetId = null;
  let expectedBackTimer = null;

  function labelForDialog(dialog) {
    if (!dialog) return HOME_SCREEN.label;
    if (DIALOG_LABELS[dialog.id]) return DIALOG_LABELS[dialog.id];
    const h = dialog.querySelector('h2, h1');
    const txt = h?.textContent?.replace(/\s+/g, ' ').trim();
    return txt || dialog.id || 'Previous screen';
  }

  function findOpenTrackedDialogs() {
    return [...document.querySelectorAll('dialog[open]')].filter(d => !history.isIgnored(d.id));
  }

  function findCloseButton(dialog) {
    return (
      dialog.querySelector(':scope > header .close-button, :scope > .dialog-heading .close-button') ||
      dialog.querySelector(':scope > header button[id$="-close"], :scope > div button[id$="-close"]') ||
      dialog.querySelector('button[id$="-close"]') ||
      [...dialog.querySelectorAll(':scope > header button, :scope > div > button')].find(
        b => !b.classList.contains('dh-back-btn') && /^(close|done|×)$/i.test((b.textContent || '').trim())
      )
    );
  }

  function canReopen(target) {
    if (!target) return false;
    if (target.id === 'home') return true;
    return typeof openers[target.id] === 'function' || !!document.getElementById(target.id);
  }

  function destinationLabel(target) {
    return target.id === 'home' && document.body.dataset.staffJobOnly === 'true' ? 'My tasks' : target.label;
  }

  function openTarget(target) {
    if (!target || target.id === 'home') {
      const homeId = document.body.dataset.staffJobOnly === 'true' ? 'staff-permission-home' : 'package';
      document.getElementById(homeId)?.scrollIntoView({ block: 'start' });
      return;
    }
    const opener = openers[target.id];
    if (typeof opener === 'function') {
      try {
        const res = opener();
        if (res && typeof res.catch === 'function') res.catch(() => {});
        return;
      } catch { /* fall through */ }
    }
    const existing = document.getElementById(target.id);
    if (existing && typeof existing.showModal === 'function' && !existing.open) {
      try { existing.showModal(); } catch { /* ignore */ }
    }
  }

  function goBackFrom(dialog) {
    if (!dialog || !dialog.open) return;
    if (dialog.getAttribute('aria-busy') === 'true') {
      announce?.('Wait for the current action to finish before going back.');
      return;
    }

    const prev = history.previous();
    if (!prev || !canReopen(prev)) {
      const closeBtn = findCloseButton(dialog);
      if (closeBtn && !closeBtn.disabled) closeBtn.click();
      else dialog.close();
      return;
    }

    let finished = false;
    const completeBack = () => {
      if (finished) return;
      finished = true;
      const target = history.popForBack();
      if (!target) return;
      clearTimeout(expectedBackTimer);
      expectedBackTargetId = target.id === 'home' ? null : target.id;
      if (expectedBackTargetId) {
        expectedBackTimer = setTimeout(() => { expectedBackTargetId = null; }, 5000);
      }
      queueMicrotask(() => {
        openTarget(target);
        announce?.(`Returned to ${destinationLabel(target)}.`);
      });
    };

    // Editors may need a decision before closing. Let them carry the back
    // action in their existing draft guard, and consume it only on discard.
    const confirm = () => {
      if (!dialog.open || history.current().id !== dialog.id || history.previous()?.id !== prev.id) return;
      dialog.close();
      completeBack();
    };
    if (!dialog.dispatchEvent(new CustomEvent('shipsimple:request-back', {
      cancelable: true, detail: {confirm},
    }))) return;

    const closeBtn = findCloseButton(dialog);
    if (closeBtn && !closeBtn.disabled) {
      closeBtn.click();
    } else {
      dialog.close();
    }

    if (!dialog.open) {
      completeBack();
    } else {
      const onClose = () => {
        clearTimeout(guardTimer);
        completeBack();
      };
      dialog.addEventListener('close', onClose, { once: true });
      const guardTimer = setTimeout(() => {
        dialog.removeEventListener('close', onClose);
      }, 600);
    }
  }

  function renderBackBar(dialog) {
    if (!dialog || !dialog.open || history.isIgnored(dialog.id)) return;
    const prev = history.previous();
    const switcher = dialog.querySelector(':scope > .ss3-dialog-switcher');
    let bar = dialog.querySelector(':scope > .dh-back-bar');

    // If dialog already has the full-frame switcher (which has "Back to Ship") AND previous is just Ship Counter,
    // no extra bar is needed; if previous is another real screen (e.g. Register -> Notary, Close Store -> Z-Report),
    // show the Back Bar right under the switcher!
    if (!prev || !canReopen(prev) || (switcher && prev.id === 'home')) {
      bar?.remove();
      return;
    }

    const trail = history.trail(3);
    const trailText = trail.length > 1 ? trail.map(destinationLabel).join(' › ') : '';
    const label = destinationLabel(prev);

    if (bar && bar.dataset.targetId === prev.id && bar.dataset.targetLabel === label && bar.dataset.trail === trailText) {
      if (switcher && bar.previousElementSibling !== switcher) switcher.after(bar);
      else if (!switcher && dialog.firstElementChild !== bar) dialog.prepend(bar);
      return;
    }

    if (!bar) {
      bar = el('div', undefined, 'dh-back-bar');
      bar.setAttribute('role', 'navigation');
      bar.setAttribute('aria-label', 'Go back to previous screen');
    }
    if (switcher) switcher.after(bar);
    else dialog.prepend(bar);

    bar.dataset.targetId = prev.id;
    bar.dataset.targetLabel = label;
    bar.dataset.trail = trailText;

    bar.replaceChildren();
    const backBtn = el('button', undefined, 'dh-back-btn');
    backBtn.type = 'button';
    backBtn.title = `Go back to ${label} (Alt+Left Arrow)`;
    backBtn.append(icon('back', 17), el('span', `Back to ${label}`));
    backBtn.addEventListener('click', () => goBackFrom(dialog));
    bar.append(backBtn);

    if (trailText) {
      const crumb = el('span', trailText, 'dh-trail');
      crumb.setAttribute('aria-hidden', 'true');
      bar.append(crumb);
    }
  }

  function syncDialogs() {
    const openNow = new Set(findOpenTrackedDialogs());
    const previouslyOpen = new Set(knownOpen);

    // 1. Handle newly closed dialogs first (only count already-open dialogs as remaining parents,
    //    never a newly opened replacement dialog like ca-dialog -> notifications-dialog!)
    for (const dialog of [...knownOpen]) {
      if (!openNow.has(dialog)) {
        knownOpen.delete(dialog);
        const remaining = [...openNow].filter(d => previouslyOpen.has(d));
        const topRemaining = remaining[remaining.length - 1] || null;
        history.recordClose(dialog.id, {
          remainingOpenId: topRemaining?.id || null,
          remainingOpenLabel: topRemaining ? labelForDialog(topRemaining) : '',
        });
        if (topRemaining) renderBackBar(topRemaining);
      }
    }

    // 2. Handle newly opened dialogs
    for (const dialog of openNow) {
      if (!knownOpen.has(dialog)) {
        knownOpen.add(dialog);
        const fromBack = !!expectedBackTargetId && dialog.id === expectedBackTargetId;
        if (fromBack) {
          expectedBackTargetId = null;
          clearTimeout(expectedBackTimer);
        }
        history.recordOpen(dialog.id, labelForDialog(dialog), { fromBack });
        renderBackBar(dialog);
        // Re-check once after microtask in case counter-shell-300 prepends .ss3-dialog-switcher
        queueMicrotask(() => {
          if (dialog.open) renderBackBar(dialog);
        });
      }
    }
  }

  const observer = new MutationObserver(() => {
    syncDialogs();
  });
  observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });

  // When user actively clicks inside <main> with no open dialogs, they intentionally returned to Ship Counter
  document.addEventListener('pointerdown', event => {
    const main = document.querySelector('main');
    if (main && main.contains(event.target) && findOpenTrackedDialogs().length === 0) {
      history.returnToHome();
    }
  }, true);

  // Alt+Left Arrow goes back to the previous screen from any open dialog
  document.addEventListener('keydown', event => {
    if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.key !== 'ArrowLeft') return;
    const openDialogs = findOpenTrackedDialogs();
    const top = openDialogs[openDialogs.length - 1];
    if (!top) return;
    event.preventDefault();
    goBackFrom(top);
  });

  // Clear trail on employee sign-out / switch so the next employee starts clean
  document.addEventListener('shipsimple:before-employee-change', () => history.clear());
  document.addEventListener('shipsimple:staff-entry', event => {
    if (event.detail?.required === true) history.clear();
  });

  instance = { history, goBackFrom, syncDialogs };
  return instance;
}
