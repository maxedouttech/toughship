// ShipSimple 3.2 USPS CMRA Form 1583 Radar & Monthly Mailbox Renewal Batch UI
import {icon} from './counter-icons.mjs';

function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
}

function money(cents) {
  const n = Number(cents) || 0;
  return (n < 0 ? '-$' : '$') + (Math.abs(n) / 100).toFixed(2);
}

function downloadCsv(filename, text) {
  const blob = new Blob([text], {type: 'text/csv;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function initCmraRenewalUI({api, getContext, openManager, announce} = {}) {
  if (document.getElementById('cmra-renewal-dialog')) return null;

  const css = el('link');
  css.rel = 'stylesheet';
  css.href = new URL('./cmra-renewal-ui.css', import.meta.url).href;
  document.head.append(css);

  const dialog = el('dialog');
  dialog.id = 'cmra-renewal-dialog';
  dialog.setAttribute('aria-labelledby', 'cr-title');

  const head = el('div', undefined, 'cr-head no-print');
  const title = el('h2');
  title.id = 'cr-title';
  title.append(icon('mailbox', 22), el('span', 'Mailbox IDs & Monthly Renewals'));
  const closeBtn = el('button', 'Close', 'secondary-button');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', () => dialog.close());
  head.append(title, closeBtn);

  const body = el('div', undefined, 'cr-body');

  const tabs = el('div', undefined, 'cr-tabs no-print');
  const tabCmra = el('button', 'USPS CMRA 1583 ID Radar', 'cr-tab');
  tabCmra.type = 'button';
  const tabRenewals = el('button', 'Monthly Renewals & Late Fees', 'cr-tab');
  tabRenewals.type = 'button';
  tabs.append(tabCmra, tabRenewals);

  const controls = el('div', undefined, 'cr-controls no-print');
  const daysLabel = el('label', 'Lookahead (days)');
  const daysInput = el('input');
  daysInput.type = 'number';
  daysInput.min = '7';
  daysInput.max = '180';
  daysInput.value = '60';
  daysLabel.append(daysInput);

  const graceLabel = el('label', 'Grace period (days)');
  const graceInput = el('input');
  graceInput.type = 'number';
  graceInput.min = '0';
  graceInput.max = '60';
  graceInput.value = '5';
  graceLabel.append(graceInput);

  const feeLabel = el('label', 'Late fee ($)');
  const feeInput = el('input');
  feeInput.type = 'number';
  feeInput.min = '0';
  feeInput.step = '0.50';
  feeInput.value = '15.00';
  feeLabel.append(feeInput);

  const refreshBtn = el('button', undefined, 'primary-button');
  refreshBtn.type = 'button';
  refreshBtn.append(icon('refresh', 17), el('span', 'Run Radar & Batch'));

  const exportBcgBtn = el('button', undefined, 'secondary-button');
  exportBcgBtn.type = 'button';
  exportBcgBtn.append(icon('download', 17), el('span', 'USPS BCG CSV'));

  const exportRenewBtn = el('button', undefined, 'secondary-button');
  exportRenewBtn.type = 'button';
  exportRenewBtn.append(icon('download', 17), el('span', 'Renewals CSV'));

  const printBtn = el('button', undefined, 'secondary-button');
  printBtn.type = 'button';
  printBtn.append(icon('printer', 17), el('span', 'Print Report'));

  controls.append(daysLabel, graceLabel, feeLabel, refreshBtn, exportBcgBtn, exportRenewBtn, printBtn);

  const statusLine = el('p', 'Requires Owner PIN. Audits Form 1583 IDs and prepares monthly mailbox renewal notices.');
  const sheet = el('section', undefined, 'cr-sheet');
  body.append(tabs, controls, statusLine, sheet);
  dialog.append(head, body);
  document.body.append(dialog);

  let activeTab = 'cmra';
  let lastData = null;

  function setTab(next) {
    activeTab = next;
    tabCmra.setAttribute('aria-selected', String(next === 'cmra'));
    tabRenewals.setAttribute('aria-selected', String(next === 'renewals'));
    if (lastData) render();
  }

  function idPill(idInfo) {
    const st = idInfo?.dateStatus || 'missing';
    if (st === 'expired') return el('span', `EXPIRED (${idInfo.expiryDate})`, 'cr-pill is-red');
    if (st === 'due_soon') return el('span', `Due ${idInfo.expiryDate} (${idInfo.daysRemaining}d)`, 'cr-pill is-amber');
    if (st === 'missing' || idInfo?.unchecked) return el('span', 'Missing / Unchecked', 'cr-pill is-amber');
    if (st === 'no_expiry') return el('span', 'No Expiry', 'cr-pill is-green');
    return el('span', `OK (${idInfo.expiryDate})`, 'cr-pill is-green');
  }

  function render() {
    sheet.replaceChildren();
    if (!lastData) return;

    if (activeTab === 'cmra') {
      const s = lastData.cmra.summary;
      const rows = lastData.cmra.report.rows || [];
      const kpis = el('div', undefined, 'cr-kpis');
      const kpi = (lbl, val, cls = '') => {
        const d = el('div', undefined, 'cr-kpi' + (cls ? ' ' + cls : ''));
        d.append(el('span', lbl), el('strong', val));
        return d;
      };
      kpis.append(
        kpi('Active Mailboxes', String(s.totalLeases)),
        kpi('1583 Compliant', String(s.readyLeases), 'is-ok'),
        kpi('Expired IDs', String(s.expiredIdLeases), s.expiredIdLeases > 0 ? 'is-danger' : 'is-ok'),
        kpi('Needs 1583 Review', String(s.needsReviewLeases), s.needsReviewLeases > 0 ? 'is-danger' : 'is-ok'),
      );
      const table = el('table', undefined, 'cr-table');
      const thead = el('thead');
      const hr = el('tr');
      for (const h of ['PMB #', 'Renter', 'Status', 'Primary Photo ID', 'Address ID', '1583 Checklist']) hr.append(el('th', h));
      thead.append(hr);
      const tbody = el('tbody');
      for (const r of rows) {
        const tr = el('tr');
        const niceStatus = r.leaseStatus === 'pending_payment' ? 'Pending Payment' : r.leaseStatus === 'active' ? 'Active' : r.leaseStatus === 'closed' ? 'Closed' : (r.leaseStatus || '');
        tr.append(
          el('td', '#' + r.mailboxNumber),
          el('td', r.customer?.name || ''),
          el('td', niceStatus),
        );
        const td1 = el('td'); td1.append(idPill(r.primary));
        const td2 = el('td'); td2.append(idPill(r.address));
        const td3 = el('td'); td3.append(el('span', r.reviewed ? 'Verified' : 'Incomplete', 'cr-pill ' + (r.reviewed ? 'is-green' : 'is-amber')));
        tr.append(td1, td2, td3);
        tbody.append(tr);
      }
      table.append(thead, tbody);
      sheet.append(
        el('h3', `${lastData.businessName} — USPS CMRA Form 1583 Compliance Radar`),
        kpis,
        table,
      );
      return;
    }

    const batch = lastData.renewals.batch;
    const s = batch.summary;
    const kpis = el('div', undefined, 'cr-kpis');
    const kpi = (lbl, val, cls = '') => {
      const d = el('div', undefined, 'cr-kpi' + (cls ? ' ' + cls : ''));
      d.append(el('span', lbl), el('strong', val));
      return d;
    };
    kpis.append(
      kpi('Due / Overdue Boxes', String(s.actionableCount), s.actionableCount > 0 ? 'is-danger' : 'is-ok'),
      kpi('Overdue Boxes', String(s.overdueCount), s.overdueCount > 0 ? 'is-danger' : 'is-ok'),
      kpi('Renewal Base Total', money(s.totalBaseCents)),
      kpi('Late Fees Total', money(s.totalLateFeesCents)),
      kpi('Total Collectible', money(s.totalDueCents), 'is-ok'),
    );

    const table = el('table', undefined, 'cr-table');
    const thead = el('thead');
    const hr = el('tr');
    for (const [h, cls] of [['PMB #', ''], ['Customer', ''], ['End Date', ''], ['State', ''], ['Renewal', 'cr-num'], ['Late Fee', 'cr-num'], ['Total Due', 'cr-num'], ['Action', 'no-print']]) {
      hr.append(el('th', h, cls));
    }
    thead.append(hr);
    const tbody = el('tbody');
    for (const r of batch.rows || []) {
      const tr = el('tr');
      const stateCls = r.bucket === 'overdue' ? 'is-red' : (r.bucket === 'due_soon' || r.bucket === 'pending_payment') ? 'is-amber' : 'is-green';
      const stateText = r.bucket === 'overdue' ? `${r.overdueDays}d Overdue` : r.bucket === 'pending_payment' ? 'Pending Payment' : r.bucket === 'due_soon' ? `Due in ${r.daysUntilDue}d` : 'Current';
      tr.append(
        el('td', '#' + r.mailboxNumber),
        el('td', r.customerName),
        el('td', r.endDate || '—'),
      );
      const stTd = el('td'); stTd.append(el('span', stateText, 'cr-pill ' + stateCls));
      tr.append(
        stTd,
        el('td', money(r.baseRenewalCents), 'cr-num'),
        el('td', money(r.lateFeeCents), 'cr-num'),
        el('td', money(r.totalDueCents), 'cr-num'),
      );
      const actTd = el('td', undefined, 'no-print');
      if (r.bucket !== 'current') {
        const copyBtn = el('button', 'Copy Notice', 'secondary-button');
        copyBtn.type = 'button';
        copyBtn.addEventListener('click', () => {
          navigator.clipboard?.writeText(r.noticeText).then(() => {
            copyBtn.textContent = 'Copied!';
            setTimeout(() => { copyBtn.textContent = 'Copy Notice'; }, 1500);
          }, () => {});
        });
        actTd.append(copyBtn);
      } else {
        actTd.textContent = '—';
      }
      tr.append(actTd);
      tbody.append(tr);
    }
    table.append(thead, tbody);
    sheet.append(
      el('h3', `${lastData.businessName} — Monthly Mailbox Renewal & Late-Fee Batch (${batch.today})`),
      kpis,
      table,
    );
  }

  function promptOwnerUnlock() {
    if (!openManager) return;
    const managerDialog = document.getElementById('manager-dialog');
    const cleanup = () => {
      document.removeEventListener('shipsimple:manager', onManagerChanged);
      managerDialog?.removeEventListener('close', cleanup);
    };
    const onManagerChanged = () => {
      if (!getContext?.()?.state?.manager?.unlocked) return;
      cleanup();
      if (managerDialog?.open) managerDialog.close();
      queueMicrotask(() => {
        if (!dialog.open) dialog.showModal();
        void load();
      });
    };
    document.addEventListener('shipsimple:manager', onManagerChanged);
    managerDialog?.addEventListener('close', cleanup);
    openManager();
  }

  async function load() {
    if (!getContext?.()?.state?.manager?.unlocked) {
      statusLine.textContent = 'Unlock with Owner PIN to view Form 1583 IDs and monthly mailbox renewals.';
      sheet.replaceChildren();
      const unlockBtn = el('button', 'Unlock with Owner PIN', 'primary-button');
      unlockBtn.type = 'button';
      unlockBtn.addEventListener('click', promptOwnerUnlock);
      sheet.append(unlockBtn);
      return;
    }
    statusLine.textContent = 'Auditing Form 1583 IDs and calculating renewal batch…';
    try {
      const qs = new URLSearchParams({
        daysAhead: String(Number(daysInput.value) || 60),
        graceDays: String(Number(graceInput.value) || 5),
        lateFeeCents: String(Math.round((Number(feeInput.value) || 0) * 100)),
      });
      lastData = await api('/api/reports/cmra-renewal-hub?' + qs.toString(), undefined, 'GET');
      statusLine.textContent = `Audited ${lastData.cmra.summary.totalLeases} mailbox leases · ${lastData.renewals.batch.summary.actionableCount} due/overdue renewals.`;
      render();
    } catch (error) {
      statusLine.textContent = error.message || 'Could not load CMRA & renewal report.';
    }
  }

  tabCmra.addEventListener('click', () => setTab('cmra'));
  tabRenewals.addEventListener('click', () => setTab('renewals'));
  refreshBtn.addEventListener('click', () => void load());
  exportBcgBtn.addEventListener('click', () => {
    if (!lastData?.cmra?.bcgCsv) return;
    downloadCsv(`shipsimple-usps-bcg-cmra-${lastData.renewals.batch.today}.csv`, lastData.cmra.bcgCsv);
    announce?.('Downloaded USPS BCG Quarterly CMRA CSV.');
  });
  exportRenewBtn.addEventListener('click', () => {
    if (!lastData?.renewals?.csv) return;
    downloadCsv(`shipsimple-mailbox-renewals-${lastData.renewals.batch.today}.csv`, lastData.renewals.csv);
    announce?.('Downloaded Mailbox Renewal Batch CSV.');
  });
  printBtn.addEventListener('click', () => {
    document.body.dataset.printingCmra = 'true';
    const cleanup = () => {
      delete document.body.dataset.printingCmra;
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 2000);
  });

  setTab('cmra');

  return {
    open({tab = 'cmra'} = {}) {
      setTab(tab);
      if (!dialog.open) dialog.showModal();
      void load();
    },
  };
}
