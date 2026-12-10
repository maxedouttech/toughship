import { privateViewIdentity, privateViewAllowed } from './private-view-scope.mjs';
import { formatMoney } from './quote-core.mjs';
import { packageLabel } from './packages-ui.mjs';

// Shipment cost reports require a separate owner unlock and keep their private
// rows, pending reads and download URL scoped to the employee who opened them.
export function initShipmentReports({ api, getContext, refreshConnectedState, openSavedShipment, announce }) {
  const $ = id => document.getElementById(id);
  const node = (tag, text, css) => {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (css) el.className = css;
    return el;
  };
  let reportsDialog,
    reportData = null,
    reportSnapshot = null,
    savedReportId = null,
    reportsUnlockedHere = false,
    reportBusy = false,
    reportSequence = 0,
    reportAccessTimer,
    reportViewIdentity = null,
    reportDownloadUrl = null,
    reportUnlockScope = null,
    reportOpening = null,
    reportOpenVersion = 0;
  const reportIdentity = () => privateViewIdentity(getContext().state),
    reportAllowed = () => privateViewAllowed(getContext().state, { owner: true, capability: 'cost_view' }),
    reportRoleAllowed = () => privateViewAllowed(getContext().state, { capability: 'cost_view' }),
    reportEmployee = () => {
      const state = getContext().state,
        person = state?.staff?.current,
        station = state?.station || state?.register?.station;
      return JSON.stringify([
        person?.id,
        person?.signInKey,
        person?.signedInAt,
        person?.role,
        state?.staff?.permissionPolicy?.revision,
        station,
      ]);
    };
  const reportScope = () => ({ sequence: reportSequence, identity: reportViewIdentity }),
    reportCurrent = own =>
      reportsDialog?.open &&
      own.sequence === reportSequence &&
      own.identity !== null &&
      own.identity === reportViewIdentity &&
      own.identity === reportIdentity() &&
      reportAllowed();
  const reportChanged = () =>
    Object.assign(Error('The employee or owner access changed. Reopen Shipment reports.'), {
      code: 'REPORT_VIEW_CHANGED',
      status: 409,
    });
  function clearReportData() {
    reportSequence++;
    reportData = null;
    reportSnapshot = null;
    savedReportId = null;
    reportViewIdentity = null;
    reportUnlockScope = null;
    reportBusy = false;
    reportsUnlockedHere = false;
    for (const key of ['reports-pin', 'report-from', 'report-to', 'report-ticket', 'report-carrier'])
      if ($(key)) $(key).value = '';
    for (const key of ['report-results', 'report-summary', 'saved-report-list']) $(key).replaceChildren();
    $('report-status').textContent = '';
    $('report-save').disabled = $('report-csv').disabled = true;
    $('reports-unlock').querySelector('button').disabled = false;
    if (reportDownloadUrl) {
      URL.revokeObjectURL(reportDownloadUrl);
      reportDownloadUrl = null;
    }
  }
  function hideReportData(message) {
    clearTimeout(reportAccessTimer);
    clearReportData();
    const role = reportRoleAllowed();
    $('reports-unlock').hidden = !role;
    $('reports-content').hidden = true;
    $('reports-error').textContent =
      message ||
      (role
        ? 'Owner access ended. Unlock to view Shipment reports. Saved reports are kept.'
        : 'Shipment reports contain store costs. Close this window, then choose an authorized employee at the top.');
  }
  function updateReportAccess() {
    clearTimeout(reportAccessTimer);
    if (!reportsDialog?.open) return;
    if (reportUnlockScope && reportUnlockScope.employee === reportEmployee() && reportRoleAllowed()) return;
    if (!reportAllowed() || reportViewIdentity !== reportIdentity()) {
      hideReportData();
      return;
    }
    const state = getContext().state,
      expires = Math.min(state?.manager?.expiresAt ?? Infinity, state?.staff?.current?.expiresAt ?? Infinity);
    if (Number.isFinite(expires))
      reportAccessTimer = setTimeout(
        () => {
          if (reportsDialog.open) hideReportData();
        },
        Math.max(1, Math.min(expires - Date.now() + 5, 2147483647))
      );
  }
  async function checkReportDelivery(own) {
    if (!reportCurrent(own)) throw reportChanged();
    const latest = await api('/api/session', undefined, 'GET');
    if (!reportCurrent(own)) throw reportChanged();
    if (
      privateViewIdentity(latest) !== own.identity ||
      !privateViewAllowed(latest, { owner: true, capability: 'cost_view' })
    ) {
      hideReportData();
      throw reportChanged();
    }
    return true;
  }
  async function reportCall(own, path, payload, method = 'POST') {
    if (!reportCurrent(own)) throw reportChanged();
    let value;
    try {
      value = await api(path, payload, method);
    } catch (error) {
      if (!reportCurrent(own)) throw reportChanged();
      if (
        [401, 403].includes(error.status) ||
        [
          'STAFF_SIGN_IN_CHANGED',
          'REGISTER_READER_ACCESS_CHANGED',
          'REGISTER_READER_STATION_CHANGED',
          'REPORT_ACCESS_CHANGED',
          'owner_approval_changed',
          'station_revoked',
        ].includes(error.code)
      ) {
        hideReportData(error.message);
        throw reportChanged();
      }
      throw error;
    }
    await checkReportDelivery(own);
    return value;
  }
  for (const event of ['shipsimple:before-employee-change', 'shipsimple:staff-entry'])
    document.addEventListener(event, signal => {
      if (
        reportsDialog?.open &&
        (event === 'shipsimple:before-employee-change' || signal.detail?.required === true)
      )
        hideReportData('Sign in again, then reopen Shipment reports. Saved reports are kept.');
    });
  function reportError(error) {
    $('reports-error').textContent = error.message;
    if (error.status === 401 || error.status === 403) hideReportData(error.message);
  }

  function createReports() {
    reportsDialog = document.createElement('dialog');
    reportsDialog.id = 'reports-dialog';
    reportsDialog.className = 'reports-dialog';
    reportsDialog.setAttribute('aria-labelledby', 'reports-title');
    reportsDialog.innerHTML = /* HTML */ `
      <div class="dialog-heading">
        <div>
          <p class="eyebrow">ENCRYPTED ON THIS WINDOWS PC</p>
          <h2 id="reports-title">Shipment reports</h2>
        </div>
        <button type="button" class="close-button" id="reports-close" aria-label="Close reports">×</button>
      </div>
      <p class="dialog-intro">
        Find shipments by date or receipt reference. These shipping amounts are before register tax. Open the
        register report for sales, tax, payment methods and refunds.
      </p>
      <p id="reports-error" class="field-error" role="alert"></p>
      <form id="reports-unlock">
        <label>
          Manager PIN or passphrase for reports
          <input id="reports-pin" type="password" autocomplete="current-password" maxlength="128" required />
        </label>
        <button class="primary-button full-width" type="submit">Unlock local reports</button>
      </form>
      <div id="reports-content" hidden>
        <form id="reports-filter" class="reports-filter">
          <label>
            From date
            <input id="report-from" type="date" required />
          </label>
          <label>
            Through date
            <input id="report-to" type="date" required />
          </label>
          <label class="report-ticket-filter">
            External receipt
            <input id="report-ticket" maxlength="64" placeholder="All tickets" autocomplete="off" />
          </label>
          <button type="submit" class="primary-button">Show report</button>
        </form>
        <div class="report-actions">
          <button type="button" class="text-button" id="report-today">Today</button>
          <button type="button" class="secondary-button" id="report-save" disabled>Save this report</button>
          <button type="button" class="secondary-button" id="report-csv" disabled>Download CSV</button>
        </div>
        <p id="report-status" class="counter-status" role="status"></p>
        <div id="report-summary" class="report-summary"></div>
        <div id="report-results"></div>
        <p class="field-hint">
          CSV downloads contain business data in readable form. Encrypted saved reports stay protected for
          this Windows user. Amounts exclude any register tax and do not prove final carrier billing or
          refunds.
        </p>
      </div>
    `;
    document.body.append(reportsDialog);
    $('reports-close').addEventListener('click', closeReports);
    reportsDialog.addEventListener('cancel', event => {
      event.preventDefault();
      closeReports();
    });
    reportsDialog.addEventListener('close', () => {
      if (!reportsDialog.open && !reportOpening) clearReportData();
    });
    $('reports-unlock').addEventListener('submit', unlockReports);
    const carrier = node('label', 'Carrier'),
      select = document.createElement('select');
    select.id = 'report-carrier';
    select.append(
      new Option('All carriers', ''),
      ...['dhl', 'fedex', 'ups', 'usps'].map(id => new Option(id.toUpperCase(), id))
    );
    carrier.append(select);
    $('reports-filter').querySelector('button').before(carrier);
    const saved = node('details', undefined, 'saved-reports');
    saved.append(node('summary', 'Previously saved encrypted reports'));
    const reload = node('button', 'Refresh saved reports', 'text-button');
    reload.type = 'button';
    reload.addEventListener('click', loadSavedReports);
    const list = node('div');
    list.id = 'saved-report-list';
    saved.append(reload, list);
    $('report-results').after(saved);
    $('report-csv').textContent = 'Save report & download spreadsheet (CSV)';
    $('reports-filter').addEventListener('submit', event => {
      event.preventDefault();
      loadReports();
    });
    $('reports-filter').addEventListener('input', () => {
      reportSequence++;
      reportData = null;
      reportSnapshot = null;
      savedReportId = null;
      $('report-save').disabled = $('report-csv').disabled = true;
      $('report-status').textContent =
        'Filters changed. Choose Show report to update the results before saving or exporting.';
    });
    $('report-today').addEventListener('click', () => {
      const today = storeDate();
      $('report-from').value = today;
      $('report-to').value = today;
      loadReports();
    });
    $('report-save').addEventListener('click', saveReport);
    $('report-csv').addEventListener('click', downloadCsv);
  }
  function storeDate() {
    const timeZone =
      getContext().state?.settings?.origin?.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone;
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type).value).join('-');
  }
  async function unlockReports(event) {
    event.preventDefault();
    if (reportBusy) return;
    if (!reportRoleAllowed()) {
      hideReportData();
      return;
    }
    const own = { employee: reportEmployee(), sequence: ++reportSequence },
      button = event.submitter;
    reportUnlockScope = own;
    reportBusy = true;
    button.disabled = true;
    $('reports-error').textContent = '';
    try {
      await api('/api/unlock', { pin: $('reports-pin').value });
      if (reportUnlockScope !== own || !reportsDialog.open || own.employee !== reportEmployee()) {
        if (reportsDialog.open && reportUnlockScope === own) hideReportData();
        return;
      }
      $('reports-pin').value = '';
      await refreshConnectedState({ invalidateQuotes: false });
      if (
        reportUnlockScope !== own ||
        !reportsDialog.open ||
        own.employee !== reportEmployee() ||
        !reportAllowed()
      ) {
        if (reportsDialog.open && reportUnlockScope === own) hideReportData();
        return;
      }
      reportUnlockScope = null;
      reportBusy = false;
      button.disabled = false;
      reportsUnlockedHere = true;
      reportViewIdentity = reportIdentity();
      $('reports-unlock').hidden = true;
      $('reports-content').hidden = false;
      if (!$('report-from').value) $('report-from').value = $('report-to').value = storeDate();
      updateReportAccess();
      await loadReports();
      await loadSavedReports();
    } catch (error) {
      if (reportUnlockScope === own && reportsDialog.open && own.employee === reportEmployee()) {
        $('reports-error').textContent = error.message;
        $('reports-pin').value = '';
      }
    } finally {
      if (reportUnlockScope === own) {
        reportUnlockScope = null;
        reportBusy = false;
        button.disabled = false;
      }
    }
  }
  async function openReports() {
    const openVersion = ++reportOpenVersion;
    if (reportsDialog.open) reportsDialog.close();
    clearReportData();
    const entry = reportIdentity(),
      own = { sequence: reportSequence };
    reportOpening = own;
    try {
      await refreshConnectedState({ invalidateQuotes: false });
      if (reportOpening !== own || openVersion !== reportOpenVersion) return;
      if (entry !== reportIdentity()) {
        announce('The sign-in changed. Open Shipment reports again with the current employee.');
        return;
      }
      reportViewIdentity = reportIdentity();
      $('reports-error').textContent = '';
      $('reports-unlock').hidden = reportAllowed();
      $('reports-content').hidden = !reportAllowed();
      if (!$('report-from').value) $('report-from').value = $('report-to').value = storeDate();
      reportsDialog.showModal();
      reportOpening = null;
      updateReportAccess();
      if (reportAllowed() && reportViewIdentity === reportIdentity()) {
        await loadReports();
        await loadSavedReports();
      } else if (!reportRoleAllowed()) hideReportData();
      else $('reports-pin').focus();
    } catch (error) {
      if (openVersion === reportOpenVersion) announce(error.message);
    } finally {
      if (reportOpening === own) reportOpening = null;
    }
  }
  async function closeReports() {
    if (reportBusy) return;
    const version = reportOpenVersion;
    if (reportsUnlockedHere && reportAllowed() && reportViewIdentity === reportIdentity()) {
      try {
        await api('/api/lock', {});
        await refreshConnectedState({ invalidateQuotes: false });
        if (version !== reportOpenVersion) return;
      } catch (error) {
        if (version === reportOpenVersion)
          $('reports-error').textContent =
            'Owner access could not be locked. Try Close again, or use Lock at the top.';
        return;
      }
    }
    if (version !== reportOpenVersion) return;
    clearReportData();
    reportsDialog.close();
  }
  function reportFilters() {
    return {
      from: $('report-from').value,
      to: $('report-to').value,
      ticketQuery: $('report-ticket').value.trim(),
      carrier: $('report-carrier').value,
    };
  }
  async function loadReports() {
    if (!reportAllowed() || reportViewIdentity !== reportIdentity()) {
      hideReportData();
      return;
    }
    reportSequence++;
    const own = reportScope(),
      filters = reportFilters();
    reportData = null;
    reportSnapshot = null;
    savedReportId = null;
    $('reports-error').textContent = '';
    $('report-status').textContent = 'Loading local records…';
    $('report-save').disabled = $('report-csv').disabled = true;
    try {
      const result = await reportCall(own, '/api/reports/preview', filters);
      if (!reportCurrent(own)) return;
      reportData = result;
      reportSnapshot = filters;
      renderReport(reportData);
      $('report-save').disabled = $('report-csv').disabled = false;
    } catch (error) {
      if (!reportCurrent(own)) return;
      reportData = null;
      reportError(error);
      $('report-status').textContent = '';
    }
  }
  function renderReport(data) {
    const rows = data.rows || [],
      summary = data.totals || {};
    $('report-status').textContent =
      `${rows.length} local shipment record${rows.length === 1 ? '' : 's'}. ${data.notice || 'Carrier purchase responses, staff-entered costs and pending estimates are separate.'}`;
    $('report-summary').replaceChildren();
    for (const [label, value] of [
      ['Carrier-confirmed customer charges', summary.confirmedCustomerChargeCents],
      ['Carrier purchase cost', summary.confirmedCarrierChargeCents],
      ['Confirmed charge difference', summary.confirmedDifferenceCents],
      ['Website customer charges · staff confirmed', summary.staffReportedCustomerChargeCents],
      ['Website carrier cost · staff entered', summary.staffReportedCarrierChargeCents],
      ['Website difference · staff entered', summary.staffReportedDifferenceCents],
      ['Packing revenue · completed shipments', summary.packingRevenueCents],
      ['Known packing material costs', summary.packingKnownCostCents],
    ])
      if (Number.isInteger(value)) {
        $('report-summary').append(node('div'));
        $('report-summary').lastChild.append(node('span', label), node('strong', formatMoney(value)));
      }
    const counts = node(
      'p',
      `${summary.confirmedCount || 0} carrier-confirmed · ${summary.staffReportedCount || 0} website / staff-reported · ${summary.pendingCount || 0} pending · ${summary.reviewCount || 0} need review · ${summary.voidOrRefundCount || 0} void / refund records`,
      'field-hint'
    );
    $('report-summary').append(counts);
    if (summary.packingUnknownCostCount)
      $('report-summary').append(
        node(
          'p',
          String(summary.packingUnknownCostCount) +
            ' packing records have unknown material costs. Charge difference is not net profit.',
          'field-hint'
        )
      );
    const list = $('report-results');
    list.replaceChildren();
    if (!rows.length) {
      list.append(node('p', 'No saved shipments match these filters.', 'notice'));
      return;
    }
    const table = document.createElement('table');
    table.className = 'report-table';
    const caption = node('caption', 'Saved shipping transactions');
    table.append(caption);
    const head = document.createElement('thead'),
      header = document.createElement('tr');
    for (const label of ['Date / ticket', 'Shipment', 'Customer charge', 'Carrier cost', 'Status']) {
      const th = node('th', label);
      th.scope = 'col';
      header.append(th);
    }
    head.append(header);
    table.append(head);
    const body = document.createElement('tbody');
    for (const row of rows) {
      const tr = document.createElement('tr'),
        date = node('td');
      date.append(
        node('span', row.storeDay || new Date(row.createdAt).toLocaleDateString()),
        node('small', row.ticketReference ? `Receipt ${row.ticketReference}` : 'No receipt reference')
      );
      const shipment = node('td');
      shipment.append(
        node('strong', `${String(row.carrier || '').toUpperCase()} · ${row.serviceName || 'Shipment'}`),
        node(
          'small',
          `${packageLabel(row.packageCount || 1)}${row.trackingNumbers?.length ? ' · ' + row.trackingNumbers.join(' · ') : row.trackingNumber ? ' · ' + row.trackingNumber : ''}`
        )
      );
      if (row.id) {
        const button = node('button', 'Open record', 'text-button');
        button.type = 'button';
        button.addEventListener('click', async () => {
          await closeReports();
          if (!reportsDialog.open) await openSavedShipment(row.id);
        });
        shipment.append(button);
      }
      const charge = node(
        'td',
        Number.isInteger(row.customerChargeCents) ? formatMoney(row.customerChargeCents) : 'Not recorded'
      );
      if (Number.isInteger(row.packingChargeCents) && row.packingChargeCents > 0)
        charge.append(node('small', 'Includes ' + formatMoney(row.packingChargeCents) + ' packing'));
      if (row.paymentSource === 'shipsimple_register')
        charge.append(node('small', 'Linked ToughShip receipt'));
      else if (row.paymentAttested) charge.append(node('small', 'Legacy staff payment confirmation'));
      else charge.append(node('small', 'No linked payment proof'));
      const cost = node('td');
      if (Number.isInteger(row.carrierConfirmedChargeCents))
        cost.append(
          node('strong', formatMoney(row.carrierConfirmedChargeCents)),
          node('small', 'Carrier purchase response')
        );
      else if (Number.isInteger(row.carrierStaffReportedChargeCents))
        cost.append(
          node('strong', formatMoney(row.carrierStaffReportedChargeCents)),
          node('small', 'Website cost · staff entered')
        );
      else
        cost.append(
          node(
            'strong',
            Number.isInteger(row.carrierEstimateCents)
              ? formatMoney(row.carrierEstimateCents)
              : 'Not recorded'
          ),
          node('small', 'Estimate · actual cost not recorded')
        );
      const status = node('td', String(row.status || '').replaceAll('_', ' '));
      status.append(node('small', String(row.financialStatus || '').replaceAll('_', ' ')));
      tr.append(date, shipment, charge, cost, status);
      body.append(tr);
    }
    table.append(body);
    const scroll = node('div', undefined, 'report-table-scroll');
    scroll.tabIndex = 0;
    scroll.setAttribute('role', 'region');
    scroll.setAttribute('aria-label', 'Shipping report table, scroll horizontally for all columns');
    scroll.append(table);
    list.append(scroll);
  }
  async function saveReport() {
    if (!reportData || !reportSnapshot || !reportAllowed()) return;
    const own = reportScope(),
      snapshot = { ...reportSnapshot };
    $('report-save').disabled = true;
    try {
      const result = await reportCall(own, '/api/reports/save', snapshot);
      if (!reportCurrent(own)) return;
      savedReportId = result.id || result.report?.id;
      if (!savedReportId) throw new Error('No saved report identifier was returned.');
      $('report-status').textContent = 'Report saved securely for this store.';
      await loadSavedReports();
    } catch (error) {
      if (reportCurrent(own)) {
        reportError(error);
        if (error.code !== 'REPORT_VIEW_CHANGED')
          $('report-status').textContent =
            'If the save was interrupted, refresh Previously saved reports before saving again. The original report may already be saved.';
      }
    } finally {
      if (reportCurrent(own)) $('report-save').disabled = !reportData;
    }
  }
  async function downloadCsv() {
    if (!reportData || !reportSnapshot || !reportAllowed()) return;
    const own = reportScope(),
      snapshot = { ...reportSnapshot };
    let id = savedReportId;
    $('report-csv').disabled = true;
    try {
      if (!id) {
        const result = await reportCall(own, '/api/reports/save', snapshot);
        if (!reportCurrent(own)) return;
        id = result.id || result.report?.id;
        savedReportId = id;
      }
      if (!id) throw new Error('The report could not be saved before exporting.');
      const response = await fetch('/api/reports/' + encodeURIComponent(id) + '/csv', {
        credentials: 'same-origin',
        cache: 'no-store',
        signal: AbortSignal.timeout(45000),
      });
      if (!reportCurrent(own)) return;
      if (!response.ok) {
        const error = new Error('The CSV could not be downloaded. Unlock reports and try again.');
        error.status = response.status;
        throw error;
      }
      const blob = await response.blob();
      await checkReportDelivery(own);
      if (!reportCurrent(own)) return;
      if (reportDownloadUrl) URL.revokeObjectURL(reportDownloadUrl);
      const url = URL.createObjectURL(blob);
      reportDownloadUrl = url;
      const link = node('a');
      link.href = url;
      link.download = `ToughShip-${snapshot.from}-${snapshot.to}.csv`;
      if (!reportCurrent(own)) {
        URL.revokeObjectURL(url);
        if (reportDownloadUrl === url) reportDownloadUrl = null;
        return;
      }
      link.click();
      setTimeout(() => {
        URL.revokeObjectURL(url);
        if (reportDownloadUrl === url) reportDownloadUrl = null;
      }, 5000);
      $('report-status').textContent =
        'Encrypted report saved and CSV downloaded. Keep the readable CSV in a private location.';
    } catch (error) {
      if (reportCurrent(own)) reportError(error);
    } finally {
      if (reportCurrent(own)) $('report-csv').disabled = !reportData;
    }
  }
  async function loadSavedReports() {
    if (!reportAllowed() || reportViewIdentity !== reportIdentity()) return;
    const own = reportScope();
    try {
      const data = await reportCall(own, '/api/reports', undefined, 'GET');
      if (!reportCurrent(own)) return;
      $('saved-report-list').replaceChildren();
      for (const report of data.reports || []) {
        const row = node('div', undefined, 'saved-box-row');
        row.append(
          node(
            'span',
            `${report.from} – ${report.to} · ${report.rowCount} records · saved ${new Date(report.savedAt).toLocaleString()}`
          )
        );
        const open = node('button', 'View', 'text-button');
        open.type = 'button';
        open.addEventListener('click', async () => {
          if (!reportAllowed() || reportViewIdentity !== reportIdentity()) return;
          reportSequence++;
          const own = reportScope();
          try {
            const saved = await reportCall(
              own,
              '/api/reports/' + encodeURIComponent(report.id),
              undefined,
              'GET'
            );
            if (!reportCurrent(own)) return;
            reportData = saved;
            reportSnapshot = { from: saved.from, to: saved.to, ...saved.filters };
            savedReportId = saved.id;
            $('report-from').value = saved.from;
            $('report-to').value = saved.to;
            $('report-ticket').value = saved.filters?.ticketQuery || '';
            $('report-carrier').value = saved.filters?.carrier || '';
            renderReport(saved);
            $('report-status').textContent =
              'Viewing a saved report. Choose Show report for updated figures.';
            $('report-save').disabled = $('report-csv').disabled = false;
          } catch (error) {
            if (reportCurrent(own)) reportError(error);
          }
        });
        row.append(open);
        $('saved-report-list').append(row);
      }
      if (!data.reports?.length)
        $('saved-report-list').append(
          node('p', 'No reports have been explicitly saved yet.', 'counter-status')
        );
    } catch (error) {
      if (reportCurrent(own)) reportError(error);
    }
  }

  createReports();
  document.addEventListener('shipsimple:state', updateReportAccess);
  document.addEventListener('shipsimple:manager', updateReportAccess);
  return { open: openReports };
}
