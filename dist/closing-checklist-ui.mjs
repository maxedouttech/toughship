// ShipSimple 3.5 Guided End-of-Day Store Closing Checklist UI
import {icon} from './counter-icons.mjs';
import {evaluateClosingChecklist} from './closing-checklist-core.mjs';

const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
};

const STORAGE_PREFIX = 'shipsimple-closing-checks-';
function todayKey() {
  const d = new Date();
  return `${STORAGE_PREFIX}${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function readCheckedIds() {
  try {
    const raw = JSON.parse(localStorage.getItem(todayKey()) || '[]');
    return Array.isArray(raw) ? raw.filter(v => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function saveCheckedIds(ids) {
  try {
    localStorage.setItem(todayKey(), JSON.stringify([...new Set(ids)]));
  } catch { /* ignore */ }
}

export function initClosingChecklistUI({
  api,
  getContext,
  openCarrierCloseout,
  openRegisterDrafts,
  openRegisterTill,
  openZReport,
  openBackups,
  announce,
} = {}) {
  if (document.getElementById('closing-checklist-dialog')) return null;

  if (!document.getElementById('closing-checklist-style')) {
    const css = el('link');
    css.id = 'closing-checklist-style';
    css.rel = 'stylesheet';
    css.href = new URL('./closing-checklist-ui.css', import.meta.url).href;
    document.head.append(css);
  }

  const dialog = el('dialog', undefined, 'cc-dialog');
  dialog.id = 'closing-checklist-dialog';
  dialog.setAttribute('aria-labelledby', 'cc-title');

  const head = el('header', undefined, 'cc-head');
  const titleWrap = el('div');
  const title = el('h2', 'Close the Store — End-of-Day Checklist');
  title.id = 'cc-title';
  title.prepend(icon('clock', 24));
  const subtitle = el('p', 'Work down these 5 quick checks at closing time so nothing is missed.', 'cc-sub');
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
  const progressTrack = el('div', undefined, 'cc-progress-track');
  const progressFill = el('div', undefined, 'cc-progress-fill');
  progressTrack.append(progressFill);
  progressCard.append(progressText, progressTrack);

  const list = el('div', undefined, 'cc-list');
  const printFooter = el('section', undefined, 'cc-print-signoff');
  body.append(progressCard, list, printFooter);
  dialog.append(head, body);
  document.body.append(dialog);

  let latestSnapshot = {
    openCartsCount: 0,
    tillOpen: null,
    shipmentsWaitingCount: 0,
    dropoffsWaitingCount: 0,
    lastBackupAt: null,
    backupConfigured: false,
  };

  function runAction(actionId) {
    dialog.close();
    if (actionId === 'open-closeout') openCarrierCloseout?.();
    else if (actionId === 'open-drafts') openRegisterDrafts?.();
    else if (actionId === 'open-till') openRegisterTill?.();
    else if (actionId === 'open-zreport') openZReport?.();
    else if (actionId === 'open-backups') openBackups?.();
  }

  function render() {
    const checkedIds = readCheckedIds();
    const evaluation = evaluateClosingChecklist({
      ...latestSnapshot,
      nowMs: Date.now(),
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

      if (step.allowManualCheck) {
        const isChecked = checkedIds.includes(step.id);
        const checkLabel = el('label', undefined, 'cc-check-toggle');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = isChecked;
        cb.addEventListener('change', () => {
          const next = readCheckedIds().filter(id => id !== step.id);
          if (cb.checked) next.push(step.id);
          saveCheckedIds(next);
          render();
        });
        checkLabel.append(cb, el('span', isChecked ? 'Done tonight' : 'Mark done'));
        right.append(checkLabel);
      }

      card.append(left, right);
      list.append(card);
    }

    const ctx = getContext?.()?.state || {};
    const storeName = ctx.settings?.businessName || 'ShipSimple Store';
    const staffName = ctx.staff?.current?.name || 'Counter Clerk';
    printFooter.replaceChildren();
    printFooter.append(
      el('h3', `${storeName} — End-of-Day Closing Sign-Off`),
      el('p', `Date: ${new Date().toLocaleDateString()} · Prepared by: ${staffName} · Ready: ${evaluation.readyCount}/${evaluation.totalCount}`),
      el('div', 'Closing Clerk Signature: ____________________________   Manager Verification: ____________________________   Time: __________', 'cc-sig-line'),
    );
  }

  async function refreshLive() {
    progressText.textContent = 'Checking live cash drawer, open carts, pickups, and backups…';
    const next = {
      openCartsCount: 0,
      tillOpen: null,
      shipmentsWaitingCount: 0,
      dropoffsWaitingCount: 0,
      lastBackupAt: null,
      backupConfigured: false,
    };

    const [regRes, draftsRes, backupRes, opsRes, shipRes] = await Promise.allSettled([
      api('/api/register/state', undefined, 'GET'),
      api('/api/register/carts', undefined, 'GET'),
      api('/api/backups/status', undefined, 'GET'),
      api('/api/operations/intakes', undefined, 'GET'),
      api('/api/shipments', undefined, 'GET'),
    ]);

    if (regRes.status === 'fulfilled' && regRes.value) {
      if (typeof regRes.value.till?.open === 'boolean') next.tillOpen = regRes.value.till.open;
    }
    if (draftsRes.status === 'fulfilled' && draftsRes.value) {
      const carts = Array.isArray(draftsRes.value.carts) ? draftsRes.value.carts : Array.isArray(draftsRes.value) ? draftsRes.value : [];
      next.openCartsCount = carts.filter(c => c && (c.status === 'open' || c.status === 'draft') && (c.lines?.length > 0)).length;
    }
    if (backupRes.status === 'fulfilled' && backupRes.value) {
      next.backupConfigured = Boolean(backupRes.value.configured || backupRes.value.folder || backupRes.value.latest);
      const ts = backupRes.value.latest?.createdAt ?? backupRes.value.lastBackupAt ?? backupRes.value.lastSuccessAt ?? null;
      if (Number.isFinite(ts)) next.lastBackupAt = ts;
      else if (typeof ts === 'string' && Date.parse(ts)) next.lastBackupAt = Date.parse(ts);
    }
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayStartMs = todayStart.getTime();

    if (opsRes.status === 'fulfilled' && opsRes.value) {
      const intakes = Array.isArray(opsRes.value.intakes) ? opsRes.value.intakes : Array.isArray(opsRes.value) ? opsRes.value : [];
      next.dropoffsWaitingCount = intakes.filter(r => {
        const st = String(r?.status || '').toLowerCase();
        return st === 'received' || st === 'held' || st === 'waiting_pickup';
      }).length;
    }
    if (shipRes.status === 'fulfilled' && shipRes.value) {
      const ships = Array.isArray(shipRes.value.shipments) ? shipRes.value.shipments : Array.isArray(shipRes.value) ? shipRes.value : [];
      next.shipmentsWaitingCount = ships.filter(s => {
        const created = Number(s?.createdAt || Date.parse(s?.createdAt || '') || 0);
        const st = String(s?.status || '').toLowerCase();
        return created >= todayStartMs && (st === 'purchased' || st === 'label_purchased' || st === 'completed');
      }).length;
    }

    latestSnapshot = next;
    render();
    announce?.('End-of-day closing checklist refreshed.');
  }

  refreshBtn.addEventListener('click', () => void refreshLive());
  printBtn.addEventListener('click', () => {
    document.body.classList.add('ss-printing-closing-sheet');
    const cleanup = () => {
      document.body.classList.remove('ss-printing-closing-sheet');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 1500);
  });

  async function open() {
    if (!dialog.open) dialog.showModal();
    render();
    await refreshLive();
  }

  return {open, close: () => dialog.close(), dialog};
}
