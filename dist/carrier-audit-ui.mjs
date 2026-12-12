// ToughShip 3.1 Carrier Invoice Audit & Profit-Leak Catcher UI
import {saveCsv} from './local-file-download.mjs';
import {icon} from './counter-icons.mjs';
import {privateViewAllowed, privateViewIdentity} from './private-view-scope.mjs';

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
  csvArea.setAttribute('aria-label', 'Carrier billing CSV rows');
  csvArea.placeholder = 'Upload a weekly UPS/FedEx billing CSV file above, or paste CSV rows here…';
  const statusEl = el('p', 'Requires Owner PIN. Matches carrier billed charges against your saved ToughShip shipments to catch DIM weight re-bills and surcharges.');
  statusEl.setAttribute('role', 'status');
  const initialStatus = statusEl.textContent;
  uploadBox.append(fileRow, csvArea, statusEl);

  const reportSheet = el('section', undefined, 'caud-sheet');
  body.append(uploadBox, reportSheet);
  dialog.append(head, body);
  document.body.append(dialog);

  let lastResult, revision = 0, view, ownerScope, expiry;
  const state = () => getContext?.()?.state;
  const owner = () => privateViewAllowed(state(), {owner: true});
  const identity = () => privateViewIdentity(state());
  const clerk = () => {
    const {staff = {}, station = {}} = state() || {};
    return JSON.stringify([station.id, station.deviceId, staff.signInRequired,
      staff.current?.id, staff.current?.signedInAt, staff.current?.signInKey]);
  };

  // Editing the source invalidates the rendered rows, every output action
  // and any asynchronous read or audit that still refers to the old text.
  function invalidate(message) {
    revision++;
    lastResult = null;
    reportSheet.replaceChildren();
    printBtn.disabled = csvBtn.disabled = true;
    runBtn.disabled = false;
    statusEl.textContent = message;
    return revision;
  }

  function clear(message) {
    clearTimeout(expiry);
    csvArea.value = fileInput.value = '';
    invalidate(message);
  }

  function checkAccess() {
    if (!dialog.open) return;
    clearTimeout(expiry);
    const scope = owner() ? identity() : null;
    if (view !== clerk() || (ownerScope && ownerScope !== scope)) {
      clear('Access changed. Choose the carrier file again to run a new audit.');
    }
    view = clerk();
    ownerScope = scope;
    const deadlines = [state()?.manager?.expiresAt, state()?.staff?.current?.expiresAt].filter(Number.isFinite);
    if (scope && deadlines.length) expiry = setTimeout(checkAccess, Math.max(10, Math.min(...deadlines) - Date.now() + 10));
  }

  function current(token) {
    checkAccess();
    return dialog.open && token === revision;
  }
  const canOutput = () => current(lastResult?.revision) && ownerScope && lastResult.csvText === csvArea.value;
  for (const type of ['shipsimple:state', 'shipsimple:manager', 'shipsimple:staff']) {
    document.addEventListener(type, checkAccess);
  }
  dialog.addEventListener('close', () => {
    if (!dialog.open) clear(initialStatus);
  });
  csvArea.addEventListener('input', () => {
    fileInput.value = '';
    invalidate(csvArea.value.trim() ? 'Rows changed. Run the audit to check these charges.' : initialStatus);
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    const token = invalidate('Reading carrier file…');
    csvArea.value = fileInput.value = '';
    runBtn.disabled = true;
    try {
      if (file.size > 4 * 1024 * 1024) throw Error('Choose a CSV file smaller than 4 MB.');
      const text = await file.text();
      if (!current(token)) return;
      csvArea.value = text;
      statusEl.textContent = `Loaded ${file.name} (${file.size.toLocaleString()} bytes). Click Run Profit-Leak Audit.`;
    } catch (error) {
      if (current(token)) statusEl.textContent = error.message || 'Could not read this file. Choose another CSV.';
    } finally {
      if (current(token)) runBtn.disabled = false;
    }
  });

  sampleBtn.addEventListener('click', () => {
    csvArea.value = SAMPLE_CSV;
    invalidate('Loaded sample UPS/FedEx/USPS invoice CSV. Click Run Profit-Leak Audit.');
  });

  function renderReport(report) {
    reportSheet.replaceChildren();
    const s = report.summary;
    const printHeader = el('div');
    printHeader.append(
      el('h3', `${report.businessName || 'ToughShip'} — Carrier Invoice Audit Report`),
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
      const header = el('th', col);
      header.scope = 'col';
      hr.append(header);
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
    const scroll = el('div', undefined, 'caud-table-scroll');
    scroll.setAttribute('role', 'region');
    scroll.setAttribute('aria-label', 'Audited shipment charges');
    scroll.tabIndex = 0;
    scroll.append(table);
    reportSheet.append(printHeader, kpis, scroll);
  }

  runBtn.addEventListener('click', async () => {
    if (!dialog.open || runBtn.disabled) return;
    checkAccess();
    if (!owner()) {
      const token = invalidate('Unlock Owner settings, then return here and run the audit.');
      openManager?.({isCurrent: () => current(token)});
      return;
    }
    if (!csvArea.value.trim()) {
      statusEl.textContent = 'Upload or paste a carrier billing CSV first.';
      return;
    }
    const token = invalidate('Matching carrier charges against saved shipments…');
    const csvText = csvArea.value;
    runBtn.disabled = true;
    try {
      const res = await api('/api/reports/carrier-audit', {csvText});
      if (!current(token) || !ownerScope || csvText !== csvArea.value) return;
      renderReport(res.report);
      lastResult = {revision: token, csvText, csv: res.csv, filename: res.filename};
      printBtn.disabled = false;
      csvBtn.disabled = false;
      const sum = res.report.summary;
      statusEl.textContent = sum.matchedCount > 0
        ? `Audit complete: ${sum.uniqueShipments} shipments checked (${sum.matchedCount} matched) · ${money(sum.totalActualBilledCents)} billed · ${money(sum.totalOverbillCents)} matched overbill.`
        : `Audit complete: ${sum.uniqueShipments} billed shipments (${money(sum.totalActualBilledCents)} total). None matched saved local shipments yet — review unmatched items below.`;
      announce?.('Carrier invoice audit complete.');
    } catch (error) {
      if (current(token)) invalidate(error.message || 'Could not audit this CSV.');
    } finally {
      if (current(token)) runBtn.disabled = false;
    }
  });

  printBtn.addEventListener('click', () => {
    if (!canOutput()) return;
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
    if (!canOutput() || !lastResult.csv) return;
    saveCsv(lastResult.filename || 'shipsimple-carrier-audit.csv', lastResult.csv);
  });

  return {
    open() {
      if (dialog.open) return;
      clear(initialStatus);
      view = clerk();
      ownerScope = null;
      dialog.showModal();
      checkAccess();
    },
  };
}
