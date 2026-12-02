// ShipSimple 3.1 Carrier Invoice Audit & Profit-Leak Catcher UI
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

const FLAG_LABELS = {
  DIM_REBILL: 'DIM Re-Bill',
  RESIDENTIAL: 'Residential',
  ADDITIONAL_HANDLING: 'AHS / Oversize',
  ADDRESS_CORRECTION: 'Address Fee',
  DELIVERY_AREA: 'DAS / Remote',
  UNMATCHED_SHIPMENT: 'Unmatched',
  MARGIN_LOSS: 'Margin Loss',
};

const SAMPLE_CSV = `Tracking Number,Net Charge Amount,Original Weight,Billed Weight,Charge Description
1Z999AA10123456784,28.75,4,9,Dimensional Weight Adjustment + Residential Surcharge
794644790138,44.20,12,18,Additional Handling Surcharge - Packaging
9400111899562847192014,9.85,2,2,USPS Ground Advantage Base`;

export function initCarrierAuditUI({api, getContext, openManager, announce} = {}) {
  if (document.getElementById('carrier-audit-dialog')) return null;

  const css = el('link');
  css.rel = 'stylesheet';
  css.href = new URL('./carrier-audit-ui.css', import.meta.url).href;
  document.head.append(css);

  const dialog = el('dialog');
  dialog.id = 'carrier-audit-dialog';
  dialog.setAttribute('aria-labelledby', 'caud-title');

  const head = el('div', undefined, 'caud-head no-print');
  const title = el('h2');
  title.id = 'caud-title';
  title.append(icon('shield', 22), el('span', 'Check Carrier Bills (Spot Extra Fees)'));
  const closeBtn = el('button', 'Close', 'secondary-button');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', () => dialog.close());
  head.append(title, closeBtn);

  const body = el('div', undefined, 'caud-body');

  const uploadBox = el('section', undefined, 'caud-upload no-print');
  const fileRow = el('div', undefined, 'caud-upload-row');
  const fileLabel = el('label', undefined, 'caud-file-btn');
  const fileInput = el('input');
  fileInput.type = 'file';
  fileInput.accept = '.csv,text/csv';
  fileLabel.append(icon('upload', 17), el('span', 'Choose Carrier CSV File'), fileInput);
  const sampleBtn = el('button', 'Load Sample UPS/FedEx CSV', 'secondary-button');
  sampleBtn.type = 'button';
  const runBtn = el('button', undefined, 'primary-button');
  runBtn.type = 'button';
  runBtn.append(icon('search', 17), el('span', 'Run Profit-Leak Audit'));
  const printBtn = el('button', undefined, 'secondary-button');
  printBtn.type = 'button';
  printBtn.disabled = true;
  printBtn.append(icon('printer', 17), el('span', 'Print Audit Report'));
  const csvBtn = el('button', undefined, 'secondary-button');
  csvBtn.type = 'button';
  csvBtn.disabled = true;
  csvBtn.append(icon('download', 17), el('span', 'Export CSV'));

  fileRow.append(fileLabel, sampleBtn, runBtn, printBtn, csvBtn);
  const csvArea = el('textarea');
  csvArea.placeholder = 'Upload a weekly UPS/FedEx billing CSV file above, or paste CSV rows here…';
  const statusEl = el('p', 'Requires Owner PIN. Matches carrier billed charges against your saved ShipSimple shipments to catch DIM weight re-bills and surcharges.');
  uploadBox.append(fileRow, csvArea, statusEl);

  const reportSheet = el('section', undefined, 'caud-sheet');
  body.append(uploadBox, reportSheet);
  dialog.append(head, body);
  document.body.append(dialog);

  let lastResult = null;

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    csvArea.value = await file.text();
    statusEl.textContent = `Loaded ${file.name} (${file.size.toLocaleString()} bytes). Click Run Profit-Leak Audit.`;
  });

  sampleBtn.addEventListener('click', () => {
    csvArea.value = SAMPLE_CSV;
    statusEl.textContent = 'Loaded sample UPS/FedEx/USPS invoice CSV. Click Run Profit-Leak Audit.';
  });

  function renderReport(report) {
    reportSheet.replaceChildren();
    const s = report.summary;
    const printHeader = el('div');
    printHeader.append(
      el('h3', `${report.businessName || 'ShipSimple'} — Carrier Invoice Audit Report`),
      el('p', `Generated ${new Date(report.generatedAt).toLocaleString()} · ${s.uniqueShipments} unique shipments audited (${s.matchedCount} matched, ${s.unmatchedCount} unmatched)`),
    );

    const kpis = el('div', undefined, 'caud-kpis');
    const makeKpi = (label, value, cls = '') => {
      const k = el('div', undefined, 'caud-kpi' + (cls ? ' ' + cls : ''));
      k.append(el('span', label), el('strong', value));
      return k;
    };
    kpis.append(
      makeKpi('Carrier Billed', money(s.totalActualBilledCents)),
      makeKpi('Quoted Cost', money(s.totalQuotedCents)),
      makeKpi('Carrier Overbill / Shock', money(s.totalOverbillCents), s.totalOverbillCents > 0 ? 'is-danger' : 'is-ok'),
      makeKpi('Realized Margin', money(s.realizedProfitCents), s.realizedProfitCents < 0 ? 'is-danger' : 'is-ok'),
      makeKpi('DIM Re-Bills', String(s.flagCounts?.DIM_REBILL || 0), (s.flagCounts?.DIM_REBILL || 0) > 0 ? 'is-danger' : ''),
      makeKpi('Loss Shipments', String(s.lossCount || 0), (s.lossCount || 0) > 0 ? 'is-danger' : 'is-ok'),
    );

    const table = el('table', undefined, 'caud-table');
    const thead = el('thead');
    const hr = el('tr');
    for (const col of ['Tracking', 'Carrier', 'Quoted', 'Billed', 'Variance', 'Cust Paid', 'Margin', 'Flags / Notes']) {
      hr.append(el('th', col));
    }
    thead.append(hr);

    const tbody = el('tbody');
    for (const item of report.items || []) {
      const tr = el('tr');
      tr.append(
        el('td', item.tracking),
        el('td', String(item.carrier || '').toUpperCase()),
        el('td', item.matched ? money(item.quotedCostCents) : '—', 'caud-num'),
        el('td', money(item.actualBilledCents), 'caud-num'),
        el('td', (item.varianceCents > 0 ? '+' : '') + money(item.varianceCents), 'caud-num'),
        el('td', item.matched ? money(item.customerChargedCents) : '—', 'caud-num'),
        el('td', money(item.realizedProfitCents), 'caud-num'),
      );
      const flagsTd = el('td');
      for (const f of item.flags || []) {
        flagsTd.append(el('span', FLAG_LABELS[f] || f, 'caud-flag' + (f === 'MARGIN_LOSS' ? ' is-loss' : '')));
      }
      if (item.notes) flagsTd.append(el('div', item.notes));
      tr.append(flagsTd);
      tbody.append(tr);
    }
    table.append(thead, tbody);
    reportSheet.append(printHeader, kpis, table);
  }

  function promptOwnerUnlockAndRun() {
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
        if (csvArea.value.trim()) runBtn.click();
        else statusEl.textContent = 'Owner access unlocked — upload or load a sample CSV and click Run Profit-Leak Audit.';
      });
    };
    document.addEventListener('shipsimple:manager', onManagerChanged);
    managerDialog?.addEventListener('close', cleanup);
    openManager();
  }

  runBtn.addEventListener('click', async () => {
    if (!getContext?.()?.state?.manager?.unlocked) {
      statusEl.textContent = 'Unlock Owner settings first to run a carrier invoice audit.';
      promptOwnerUnlockAndRun();
      return;
    }
    if (!csvArea.value.trim()) {
      statusEl.textContent = 'Upload or paste a carrier billing CSV first.';
      return;
    }
    runBtn.disabled = true;
    statusEl.textContent = 'Matching carrier charges against saved shipments…';
    try {
      const res = await api('/api/reports/carrier-audit', {csvText: csvArea.value});
      lastResult = res;
      renderReport(res.report);
      printBtn.disabled = false;
      csvBtn.disabled = false;
      const sum = res.report.summary;
      statusEl.textContent = sum.matchedCount > 0
        ? `Audit complete: ${sum.uniqueShipments} shipments checked (${sum.matchedCount} matched) · ${money(sum.totalActualBilledCents)} billed · ${money(sum.totalOverbillCents)} matched overbill.`
        : `Audit complete: ${sum.uniqueShipments} billed shipments (${money(sum.totalActualBilledCents)} total). None matched saved local shipments yet — review unmatched items below.`;
      announce?.('Carrier invoice audit complete.');
    } catch (error) {
      statusEl.textContent = error.message || 'Could not audit this CSV.';
    } finally {
      runBtn.disabled = false;
    }
  });

  printBtn.addEventListener('click', () => {
    document.body.dataset.printingCarrierAudit = 'true';
    const cleanup = () => {
      delete document.body.dataset.printingCarrierAudit;
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 2000);
  });

  csvBtn.addEventListener('click', () => {
    if (!lastResult?.csv) return;
    const blob = new Blob([lastResult.csv], {type: 'text/csv;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = lastResult.filename || 'shipsimple-carrier-audit.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  return {
    open() {
      if (!dialog.open) dialog.showModal();
    },
  };
}
