// ToughShip 3.5 Guided End-of-Day Store Closing Checklist UI
import {icon} from './counter-icons.mjs';
import {privateViewCurrent, privateViewIdentity} from './private-view-scope.mjs';
import {closingScope, evaluateClosingChecklist} from './closing-checklist-core.mjs';

const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
};

// Manual checks belong to one register and store day. Old date-only keys
// cannot identify which register, mode or time zone the clerk worked in.
function readCheckedIds({key, day}) {
  try {
    const saved = key && JSON.parse(localStorage.getItem(key));
    return saved?.day === day && Array.isArray(saved.ids) ? saved.ids : [];
  } catch {
    return [];
  }
}

function saveCheckedIds({key, day}, ids) {
  if (!key) return false;
  try {
    localStorage.setItem(key, JSON.stringify({day, ids}));
    return true;
  } catch { return false; }
}

// Keep only the totals needed by the checklist. The package board summary covers
// all pages, so requesting one record is enough even for a busy store.
export async function loadClosingSnapshot(api) {
  async function read(path) {
    try {
      return await api(path, undefined, 'GET');
    } catch {
      return null;
    }
  }
  const [register, drafts, backup, board] = await Promise.all([
    read('/api/register/state'),
    read('/api/register/carts'),
    read('/api/backups/status'),
    read('/api/operations/packages?view=pickups&limit=1'),
  ]);
  const carts = drafts?.carts;
  const validCarts = Array.isArray(carts) && carts.every(cart =>
    (cart?.status === 'open' || cart?.status === 'draft') && Array.isArray(cart.lines)
  );
  const timestamp = backup?.latest?.createdAt ?? backup?.lastBackupAt ?? backup?.lastSuccessAt;
  return {
    openCartsCount: validCarts ? carts.filter(cart => cart.lines.length > 0).length : null,
    tillOpen: typeof register?.till?.open === 'boolean' ? register.till.open : null,
    packageSummary: board?.summary ?? null,
    incompleteShipmentHistory: board?.incompleteShipmentHistory === true,
    backupConfigured: backup?.configured ?? Boolean(backup?.folder || backup?.latest),
    lastBackupAt: typeof timestamp === 'string' ? Date.parse(timestamp) : timestamp,
  };
}

export function initClosingChecklistUI({
  api,
  getContext,
  openCarrierPickup,
  openCarrierCloseout,
  openRegisterDrafts,
  openRegisterTill,
  openZReport,
  openBackups,
} = {}) {
  if (document.getElementById('closing-checklist-dialog')) return null;

  const dialog = el('dialog', undefined, 'cc-dialog');
  dialog.id = 'closing-checklist-dialog';
  dialog.setAttribute('aria-labelledby', 'cc-title');

  const head = el('header', undefined, 'cc-head');
  const titleWrap = el('div');
  const title = el('h2', 'Close the Store — End-of-Day Checklist');
  title.id = 'cc-title';
  title.prepend(icon('clock', 24));
  const subtitle = el('p', '', 'cc-sub');
  titleWrap.append(title, subtitle);

  const headActions = el('div', undefined, 'cc-head-actions');
  const refreshBtn = el('button', undefined, 'secondary-button');
  refreshBtn.type = 'button';
  refreshBtn.append(icon('refresh', 17), el('span', 'Refresh Status'));

  const printBtn = el('button', undefined, 'secondary-button');
  printBtn.type = 'button';
  printBtn.id = 'cc-print-btn';
  printBtn.append(icon('printer', 17), el('span', 'Print Sign-Off Sheet'));

  const closeBtn = el('button', 'Close', 'secondary-button');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', () => dialog.close());
  headActions.append(refreshBtn, printBtn, closeBtn);
  head.append(titleWrap, headActions);

  const body = el('div', undefined, 'cc-body');
  const progressCard = el('section', undefined, 'cc-progress-card');
  const progressText = el('strong', 'Checking live store status…');
  progressText.setAttribute('role', 'status');
  const progressTrack = el('div', undefined, 'cc-progress-track');
  const progressFill = el('div', undefined, 'cc-progress-fill');
  progressTrack.append(progressFill);
  progressCard.append(progressText, progressTrack);

  const saveWarning = el('p', '', 'cc-warning');
  saveWarning.setAttribute('role', 'alert');
  saveWarning.hidden = true;
  const list = el('div', undefined, 'cc-list');
  const printFooter = el('section', undefined, 'cc-print-signoff');
  body.append(progressCard, saveWarning, list, printFooter);
  dialog.append(head, body);
  document.body.append(dialog);

  let latestSnapshot;
  let refreshVersion = 0;
  let identity, scope, checkedIds = [], timer;
  const state = () => getContext()?.state;

  function clearView() {
    clearTimeout(timer);
    refreshVersion++;
    latestSnapshot = scope = identity = null;
    checkedIds = [];
    list.replaceChildren();
    printFooter.replaceChildren();
    subtitle.textContent = progressText.textContent = '';
    saveWarning.hidden = true;
    progressFill.style.width = '0%';
    progressCard.classList.remove('is-complete');
    printBtn.disabled = true;
  }

  function current() {
    if (!dialog.open) return false;
    if (document.body.dataset.hubOffline === 'true' || document.body.dataset.staffEntryRequired === 'true' ||
        !privateViewCurrent(state(), identity)) {
      clearView();
      dialog.close();
      return false;
    }
    const next = closingScope(state());
    if (next.day !== scope.day || next.timeZone !== scope.timeZone || next.key !== scope.key) {
      void refreshLive();
      return false;
    }
    return true;
  }

  function watchDay() {
    clearTimeout(timer);
    timer = setTimeout(() => { if (current()) watchDay(); }, 60000);
  }

  function runAction(actionId) {
    if (!current()) return;
    dialog.close();
    if (actionId === 'open-pickups') openCarrierPickup('pickups');
    else if (actionId === 'open-labels') openCarrierPickup('unconfirmed');
    else if (actionId === 'open-closeout') openCarrierCloseout?.();
    else if (actionId === 'open-drafts') openRegisterDrafts?.();
    else if (actionId === 'open-till') openRegisterTill?.();
    else if (actionId === 'open-zreport') openZReport?.();
    else if (actionId === 'open-backups') openBackups?.();
  }

  function recordCheck(id, checked) {
    if (saveWarning.hidden) checkedIds = readCheckedIds(scope);
    checkedIds = checkedIds.filter(value => value !== id);
    if (checked) checkedIds.push(id);
    saveWarning.hidden = saveCheckedIds(scope, checkedIds);
    saveWarning.textContent = saveWarning.hidden ? '' : 'Manual checks are only available while this checklist is open.';
  }

  function render() {
    const active = document.activeElement;
    const activeStep = list.contains(active) && active.closest('.cc-step');
    const activeIndex = activeStep && [...activeStep.querySelectorAll('button,input')].indexOf(active);
    const evaluation = evaluateClosingChecklist({
      ...latestSnapshot,
      nowMs: Date.now(),
      timeZone: scope.timeZone,
      checkedManualIds: checkedIds,
    });

    progressText.textContent = evaluation.summaryText;
    const pct = Math.round((evaluation.readyCount / evaluation.totalCount) * 100);
    progressFill.style.width = `${pct}%`;
    progressCard.classList.toggle('is-complete', evaluation.allReady);

    list.replaceChildren();
    for (const step of evaluation.steps) {
      const card = el('article', undefined, `cc-step is-${step.status}`);
      card.dataset.stepId = step.id;

      const left = el('div', undefined, 'cc-step-left');
      const num = el('span', String(step.stepNumber), 'cc-step-num');
      const icoWrap = el('span', undefined, 'cc-step-ico');
      icoWrap.append(icon(step.iconName, 22));
      const copy = el('div', undefined, 'cc-step-copy');
      const heading = el('div', undefined, 'cc-step-heading');
      heading.append(el('h3', step.title), el('span', step.badge, `cc-badge is-${step.status}`));
      copy.append(heading, el('p', step.detail));
      left.append(num, icoWrap, copy);

      const right = el('div', undefined, 'cc-step-actions');
      const goBtn = el('button', step.actionLabel, step.status === 'attention' ? 'primary-button' : 'secondary-button');
      goBtn.type = 'button';
      goBtn.addEventListener('click', () => runAction(step.actionId));
      right.append(goBtn);
      if (step.id === 'carrier_handoff') {
        const paperwork = el('button', 'Open Carrier Paperwork', 'secondary-button');
        paperwork.type = 'button';
        paperwork.addEventListener('click', () => runAction('open-closeout'));
        right.append(paperwork);
      }

      if (step.allowManualCheck) {
        const isChecked = checkedIds.includes(step.id);
        const checkLabel = el('label', undefined, 'cc-check-toggle');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = isChecked;
        cb.setAttribute('aria-label', (isChecked ? 'Confirmed' : 'Confirm manually') + ' — ' + step.title);
        cb.addEventListener('change', () => {
          if (!current() || !cb.isConnected) return;
          recordCheck(step.id, cb.checked);
          render();
        });
        checkLabel.append(cb, el('span', isChecked ? 'Confirmed' : 'Confirm manually'));
        right.append(checkLabel);
      }

      card.append(left, right);
      list.append(card);
    }
    if (activeStep) {
      const card = list.querySelector('[data-step-id="' + activeStep.dataset.stepId + '"]');
      card?.querySelectorAll('button,input')[activeIndex]?.focus({preventScroll: true});
    }

    const ctx = getContext?.()?.state || {};
    const storeName = ctx.settings?.businessName || 'ToughShip Store';
    const staffName = ctx.staff?.current?.name || 'Counter Clerk';
    printFooter.replaceChildren();
    printFooter.append(
      el('h3', `${storeName} — End-of-Day Closing Sign-Off`),
      el('p', `${scope.day} · ${scope.stationName} · Prepared by: ${staffName} · Ready: ${evaluation.readyCount}/${evaluation.totalCount}`),
      el('div', 'Closing Clerk Signature: ____________________________   Manager Verification: ____________________________   Time: __________', 'cc-sig-line'),
    );
  }

  async function refreshLive() {
    if (!dialog.open) return;
    const version = ++refreshVersion;
    identity = privateViewIdentity(state());
    const nextScope = closingScope(state());
    if (!scope || scope.key !== nextScope.key || scope.day !== nextScope.day || saveWarning.hidden) {
      checkedIds = readCheckedIds(nextScope);
      saveWarning.hidden = true;
    }
    scope = nextScope;
    if (!current()) return;
    watchDay();
    subtitle.textContent = `${scope.stationName} · ${scope.day} · ${scope.timeZone}`;
    latestSnapshot = null;
    printBtn.disabled = true;
    refreshBtn.disabled = true;
    list.replaceChildren();
    printFooter.replaceChildren();
    progressFill.style.width = '0%';
    progressCard.classList.remove('is-complete');
    progressText.textContent = 'Checking packages, sales, cash drawer and backup…';

    const next = await loadClosingSnapshot(api);
    if (version !== refreshVersion || !current()) return;
    refreshBtn.disabled = false;
    latestSnapshot = next;
    // An observed open shift invalidates a prior offline confirmation for this day.
    if (next.tillOpen === true && checkedIds.includes('cash_drawer')) recordCheck('cash_drawer', false);
    render();
    printBtn.disabled = false;
  }

  dialog.addEventListener('close', () => { if (!dialog.open) clearView(); });
  window.addEventListener('storage', event => {
    if (!scope?.key || (event.key !== null && event.key !== scope.key) || !saveWarning.hidden || !current()) return;
    checkedIds = readCheckedIds(scope);
    if (latestSnapshot) render();
  });
  for (const event of ['shipsimple:manager', 'shipsimple:state', 'shipsimple:staff', 'shipsimple:staff-entry']) {
    document.addEventListener(event, () => { if (dialog.open) current(); });
  }
  refreshBtn.addEventListener('click', () => { if (current()) void refreshLive(); });
  printBtn.addEventListener('click', () => {
    if (!current() || !latestSnapshot || printBtn.disabled) return;
    document.body.classList.add('ss-printing-closing-sheet');
    try { window.print(); } finally { document.body.classList.remove('ss-printing-closing-sheet'); }
  });

  async function open() {
    if (!dialog.open) dialog.showModal();
    await refreshLive();
  }

  return {open, close: () => dialog.close(), dialog};
}
