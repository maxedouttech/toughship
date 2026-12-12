import {saveCsv} from './local-file-download.mjs';
import {parseMoneyToCents} from './quote-core.mjs';
import {icon} from './counter-icons.mjs';
import {privateViewCurrent,privateViewIdentity} from './private-view-scope.mjs';

const CARRIER_LABELS = { ups: 'UPS', fedex: 'FedEx', usps: 'USPS', dhl: 'DHL Express' };
const REASON_LABELS = {
  damaged: 'Damaged in transit',
  lost: 'Lost package',
  missing_contents: 'Missing contents',
  late_guarantee: 'Late service guarantee'
};
const STATUS_LABELS = {
  draft: 'Draft (not filed)',
  filed: 'Filed with carrier',
  inspection_requested: 'Carrier inspection',
  approved: 'Approved',
  paid_to_store: 'Paid to store',
  reimbursed_customer: 'Customer reimbursed',
  denied: 'Denied',
  closed: 'Closed'
};

const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
};
const money = cents => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format((Number.isSafeInteger(cents) ? cents : 0) / 100);
function amountField(cents) {
  const input = el('input');
  input.inputMode = 'decimal';
  input.maxLength = 24;
  input.value = Number.isSafeInteger(cents) ? (cents / 100).toFixed(2) : '';
  input.addEventListener('input', () => input.setCustomValidity(''));
  return input;
}

function readAmount(input) {
  const value = input.value.trim();
  if (!value) return undefined;
  const cents = parseMoneyToCents(value);
  if (cents === null || cents > 50000000) {
    input.setCustomValidity('Enter $0 to $500,000 in dollars and cents, for example 125.50.');
    input.reportValidity();
    return null;
  }
  return cents;
}

let instance;
export const openClaimsManager = options => instance?.open(options);

export function initClaimsUI({ api, getContext = () => ({}), announce } = {}) {
  if (instance) return instance;
  if (typeof api !== 'function') throw Error('Claims manager needs the store connection.');

  if (!document.getElementById('claims-ui-style')) {
    const link = el('link');
    link.id = 'claims-ui-style';
    link.rel = 'stylesheet';
    link.href = new URL('./claims-ui.css', import.meta.url).href;
    document.head.append(link);
  }

  // Add "Carrier claims" button into All Tools menu
  const moreContent = document.querySelector('#fast-more-tools .fast-more-content');
  if (moreContent && !document.getElementById('station-claims')) {
    const toolBtn = el('button', undefined, 'station-nav-button cs-tool-button');
    toolBtn.type = 'button';
    toolBtn.id = 'station-claims';
    toolBtn.title = 'Track UPS, FedEx, USPS & DHL damaged or lost package claims, carrier deadlines, payouts, and customer reimbursements.';
    toolBtn.append(icon('shield', 22), el('span', 'Carrier claims'));
    toolBtn.addEventListener('click', () => {
      document.getElementById('fast-more-tools')?.removeAttribute('open');
      void open();
    });
    moreContent.append(toolBtn);
  }

  const dialog = el('dialog', undefined, 'clm-dialog');
  dialog.id = 'claims-dialog';
  dialog.setAttribute('aria-labelledby', 'clm-title');

  const header = el('header', undefined, 'clm-header');
  const brand = el('div', undefined, 'clm-brand');
  const badge = el('span', undefined, 'clm-badge');
  badge.append(icon('shield', 22));
  const titleWrap = el('div');
  const title = el('h2', 'Carrier Claims Manager');
  title.id = 'clm-title';
  title.tabIndex = -1;
  titleWrap.append(title, el('p', 'Track damaged & lost package claims, filing deadlines, carrier payouts, and customer reimbursements.', 'clm-subtitle'));
  brand.append(badge, titleWrap);

  const btn = (label, onClick, cls = 'clm-btn') => {
    const b = el('button', label, cls);
    b.type = 'button';
    if (onClick) b.addEventListener('click', onClick);
    return b;
  };

  const newBtn = btn('New claim', () => showNewClaimForm(), 'clm-btn clm-primary');
  newBtn.id = 'clm-new-btn';
  newBtn.prepend(icon('add', 17));
  const exportBtn = btn('Export CSV', () => void exportCsv(), 'clm-btn');
  exportBtn.prepend(icon('download', 17));
  const closeBtn = btn('Back to counter', () => dialog.close(), 'clm-btn');

  const headActions = el('div', undefined, 'clm-head-actions');
  headActions.append(newBtn, exportBtn, closeBtn);
  header.append(brand, headActions);

  const body = el('div', undefined, 'clm-body');
  const statusEl = el('p', '', 'clm-status');
  statusEl.setAttribute('role', 'status');
  statusEl.hidden = true;

  const kpis = el('section', undefined, 'clm-kpis');
  const filtersBar = el('div', undefined, 'clm-filters');

  const searchInput = el('input');
  searchInput.type = 'search';
  searchInput.id = 'clm-search';
  searchInput.setAttribute('aria-label', 'Search claims by number, tracking or customer');
  searchInput.placeholder = 'Search claim #, tracking #, customer, or carrier claim #…';
  searchInput.maxLength = 120;

  const statusFilter = el('select');
  statusFilter.id = 'clm-status-filter';
  statusFilter.setAttribute('aria-label', 'Claim status');
  for (const [val, lbl] of [['', 'All statuses'], ['open', 'Open claims only'], ...Object.entries(STATUS_LABELS)]) {
    statusFilter.append(new Option(lbl, val));
  }

  const carrierFilter = el('select');
  carrierFilter.id = 'clm-carrier-filter';
  carrierFilter.setAttribute('aria-label', 'Carrier');
  for (const [val, lbl] of [['', 'All carriers'], ...Object.entries(CARRIER_LABELS)]) {
    carrierFilter.append(new Option(lbl, val));
  }

  filtersBar.append(searchInput, statusFilter, carrierFilter);

  const workspace = el('div', undefined, 'clm-workspace');
  const listPane = el('div', undefined, 'clm-list-pane');
  const detailPane = el('aside', undefined, 'clm-detail-pane');
  workspace.append(listPane, detailPane);

  body.append(statusEl, kpis, filtersBar, workspace);
  dialog.append(header, body);
  document.body.append(dialog);

  let state = null;
  let selectedId = null;
  let creating = false;
  let pendingPrefill = null;
  let searchTimer = null;
  let view = null;
  let searchSequence = 0;
  // The request and its original fields stay together in memory across a
  // closed dialog or employee switch. Only that employee can retry it.
  const pendingCreates = new Map();
  function draftOwner() {
    const state = ctx(), station = state.station || state.register?.station;
    return JSON.stringify([state.staff?.current?.id ?? privateViewIdentity(state), station?.id ?? station?.stationId ?? null,
      station?.deviceId ?? null, state.practice?.id ?? !!state.practice]);
  }

  const ctx = () => getContext()?.state || {};
  const signedOut = () => !ctx().register || document.body.dataset.staffEntryRequired === 'true' || ctx().staff?.signInRequired === true;

  function current(scope) {
    return dialog.open && scope === view && !signedOut() && privateViewCurrent(ctx(), scope?.identity);
  }

  function setStatus(msg, isError = false) {
    statusEl.textContent = msg || '';
    statusEl.hidden = !msg;
    statusEl.classList.toggle('is-error', isError);
  }

  async function refresh({savedClaim} = {}) {
    const scope = view;
    if (!current(scope)) return;
    const request = ++searchSequence;
    setStatus('');
    try {
      const qs = new URLSearchParams({
        status: statusFilter.value,
        carrier: carrierFilter.value,
        query: searchInput.value.trim()
      });
      const data = await api('/api/claims?' + qs.toString(), undefined, 'GET');
      if (!current(scope) || request !== searchSequence) return;
      // Keep a successful save tied to its own payout form. An old filter
      // may hide the claim, including after a successful retry.
      if (savedClaim && !data.claims.some(row => row.id === savedClaim.id)) {
        if (!statusFilter.value && !carrierFilter.value && searchInput.value === savedClaim.claimCode) return false;
        statusFilter.value = carrierFilter.value = '';
        searchInput.value = savedClaim.claimCode;
        return refresh({savedClaim});
      }
      state = data;
      if (!creating && (!selectedId || !state.claims.some(c => c.id === selectedId))) {
        selectedId = state.claims[0]?.id || null;
      }
      render();
      return true;
    } catch (error) {
      if (!current(scope) || request !== searchSequence) return;
      setStatus(error.message || 'Could not load carrier claims right now.', true);
      return false;
    }
  }

  async function exportCsv() {
    const scope = view;
    if (!current(scope)) return;
    try {
      const data = await api('/api/claims/export', undefined, 'GET');
      if (!current(scope)) return;
      saveCsv(data.filename || 'shipsimple-carrier-claims.csv', data.csv);
      announce?.('Exported carrier claims CSV.');
    } catch (error) {
      if (!current(scope)) return;
      setStatus(error.message || 'Could not export claims CSV.', true);
    }
  }

  function showNewClaimForm(prefill = null) {
    clearTimeout(searchTimer);
    searchSequence++;
    creating = true;
    pendingPrefill = prefill;
    renderDetail();
  }

  function renderKpis() {
    kpis.replaceChildren();
    const s = state?.summary || { openCount: 0, urgentDeadlineCount: 0, pendingPayoutCents: 0, totalPayoutReceivedCents: 0, totalCustomerReimbursedCents: 0 };
    for (const card of [
      { label: 'Open claims', val: String(s.openCount), sub: `${state?.summary?.total || 0} total recorded`, tone: s.openCount > 0 ? 'info' : 'calm' },
      { label: 'Pending carrier payout', val: money(s.pendingPayoutCents), sub: `Received: ${money(s.totalPayoutReceivedCents)}`, tone: s.pendingPayoutCents > 0 ? 'warn' : 'calm' },
      { label: 'Customer reimbursed', val: money(s.totalCustomerReimbursedCents), sub: 'Paid back to shippers', tone: 'good' },
      { label: 'Urgent filing deadlines', val: String(s.urgentDeadlineCount), sub: 'Draft claims due within 7 days', tone: s.urgentDeadlineCount > 0 ? 'danger' : 'calm' }
    ]) {
      const c = el('div', undefined, `clm-kpi clm-kpi-${card.tone}`);
      c.append(el('span', card.label, 'clm-kpi-label'), el('strong', card.val, 'clm-kpi-val'), el('small', card.sub, 'clm-kpi-sub'));
      kpis.append(c);
    }
  }

  function renderList() {
    listPane.replaceChildren();
    const claims = state?.claims || [];
    if (!claims.length) {
      const empty = el('div', undefined, 'clm-empty');
      empty.append(
        icon('shield', 38),
        el('h3', 'No carrier claims found'),
        el('p', 'Record damaged, lost, or missing-contents shipments here to track carrier claim numbers, filing deadlines, and payouts.'),
        btn('+ Open first claim', () => showNewClaimForm(), 'clm-btn clm-primary')
      );
      listPane.append(empty);
      return;
    }

    const tbl = el('table', undefined, 'clm-table');
    const thead = el('thead');
    const hr = el('tr');
    for (const h of ['Claim & Status', 'Carrier & Tracking', 'Customer & Reason', 'Claimed / Payout', 'Filing Deadline']) {
      hr.append(el('th', h));
    }
    thead.append(hr);
    const tbody = el('tbody');
    for (const c of claims) {
      const tr = el('tr', undefined, 'clm-row' + (!creating && c.id === selectedId ? ' is-selected' : ''));
      tr.tabIndex = 0;
      const selectRow = () => {
        clearTimeout(searchTimer);
        searchSequence++;
        creating = false;
        selectedId = c.id;
        renderList();
        renderDetail();
      };
      tr.addEventListener('click', selectRow);
      tr.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectRow(); } });

      const td1 = el('td');
      td1.append(el('strong', c.claimCode), el('span', STATUS_LABELS[c.status] || c.status, `clm-pill clm-st-${c.status}`));

      const td2 = el('td');
      td2.append(el('span', CARRIER_LABELS[c.carrier] || c.carrier, 'clm-carrier'), el('code', c.trackingNumber, 'clm-code'));
      if (c.carrierClaimNumber) td2.append(el('small', `Carrier #: ${c.carrierClaimNumber}`, 'clm-sub'));

      const td3 = el('td');
      td3.append(el('strong', c.customerName), el('small', REASON_LABELS[c.reason] || c.reason, 'clm-sub'));

      const td4 = el('td');
      td4.append(el('strong', money(c.claimAmountCents)), el('small', c.payoutReceivedCents ? `Paid: ${money(c.payoutReceivedCents)}` : 'Pending payout', 'clm-sub'));

      const td5 = el('td');
      const dLabel = c.deadlineDate || '—';
      const dSub = c.daysUntilDeadline === null ? '' : c.daysUntilDeadline < 0 ? `${Math.abs(c.daysUntilDeadline)}d past` : `${c.daysUntilDeadline}d left`;
      td5.append(el('span', dLabel, c.deadlineUrgent ? 'clm-urgent' : ''), el('small', dSub, 'clm-sub'));

      tr.append(td1, td2, td3, td4, td5);
      tbody.append(tr);
    }
    tbl.append(thead, tbody);
    listPane.append(tbl);
  }

  async function showSavedClaim(scope, claim, message) {
    announce?.(message);
    selectedId = claim.id;
    clearTimeout(searchTimer);
    // The write has settled. Never leave a resubmittable form on screen
    // or let a late list read replace a newly opened draft.
    detailPane.replaceChildren(el('p', message, 'clm-sub'));
    const refreshed = await refresh({savedClaim: claim});
    if (refreshed) {
      setStatus(message);
    } else if (refreshed === false && current(scope) && !creating && selectedId === claim.id) {
      state = {...state, claims: [claim, ...(state?.claims || []).filter(row => row.id !== claim.id)]};
      renderDetail();
      setStatus(message + ' The list could not be refreshed.', true);
    }
  }

  async function submitNewClaim(scope, request) {
    if (!current(scope) || scope.savingClaim) return;
    const previous = pendingCreates.get(scope.owner);
    if (previous && previous !== request) return;
    pendingCreates.set(scope.owner, request);
    scope.savingClaim = true;
    setStatus('');
    renderNewForm();
    let claim;
    try {
      const result = await api('/api/claims', request);
      claim = result?.claim;
      if (!claim?.id || claim.requestId !== request.requestId) throw Error('Could not confirm the original claim.');
    } catch (error) {
      if (!current(scope)) return;
      scope.savingClaim = false;
      if (error.status >= 400 && error.status < 500 && /^CLAIMS_(INVALID_|LIMIT_REACHED)/.test(error.code || '')) {
        pendingCreates.delete(scope.owner);
        pendingPrefill = request;
        setStatus(error.message, true);
      } else {
        setStatus('The save could not be confirmed. Retry this same claim to check the original request.', true);
      }
      if (creating) renderNewForm();
      return;
    }
    if (!current(scope)) return;
    scope.savingClaim = false;
    pendingCreates.delete(scope.owner);
    pendingPrefill = null;
    const message = 'Saved ' + claim.claimCode + '.';
    if (!creating) return setStatus(message);
    creating = false;
    await showSavedClaim(scope, claim, message);
  }

  function renderNewForm() {
    detailPane.replaceChildren();
    const scope = view;
    const pending = pendingCreates.get(scope.owner);
    if (pending) {
      const panel = el('section', undefined, 'clm-form');
      panel.append(el('h3', scope.savingClaim ? 'Saving claim…' : 'Check the original claim'),
        el('p', pending.customerName + ' · ' + pending.trackingNumber),
        el('p', CARRIER_LABELS[pending.carrier] + ' · ' + REASON_LABELS[pending.reason] + ' · ' + money(pending.claimAmountCents)));
      if (!scope.savingClaim) {
        panel.append(el('p', 'Retry sends the original details. A saved claim will open without creating another one.'),
          btn('Retry original claim', () => void submitNewClaim(scope, pending), 'clm-btn clm-primary'));
      }
      detailPane.append(panel);
      return;
    }
    const p = pendingPrefill || {};
    const form = el('form', undefined, 'clm-form');
    form.append(el('h3', 'Open a carrier claim'));

    const mkField = (label, node) => {
      const wrap = el('label', undefined, 'clm-field');
      wrap.append(el('span', label), node);
      return wrap;
    };

    const carrierSel = el('select');
    for (const [k, v] of Object.entries(CARRIER_LABELS)) carrierSel.append(new Option(v, k));
    if (p.carrier && CARRIER_LABELS[p.carrier]) carrierSel.value = p.carrier;

    const reasonSel = el('select');
    for (const [k, v] of Object.entries(REASON_LABELS)) reasonSel.append(new Option(v, k));
    if (p.reason && REASON_LABELS[p.reason]) reasonSel.value = p.reason;

    const trackIn = el('input'); trackIn.required = true; trackIn.maxLength = 80; trackIn.value = p.trackingNumber || ''; trackIn.placeholder = '1Z..., 7946..., 9400...';
    const custIn = el('input'); custIn.required = true; custIn.maxLength = 120; custIn.value = p.customerName || ''; custIn.placeholder = 'Shipper / customer name';
    const contactIn = el('input'); contactIn.maxLength = 120; contactIn.value = p.customerContact || ''; contactIn.placeholder = 'Phone or email';
    const shipDateIn = el('input'); shipDateIn.type = 'date'; shipDateIn.value = p.shipDate || new Date().toISOString().slice(0, 10);
    const amtIn = amountField(p.claimAmountCents);
    amtIn.placeholder = '100.00';
    const carrierRefIn = el('input'); carrierRefIn.maxLength = 80; carrierRefIn.placeholder = 'Optional carrier claim # if already filed';
    const descIn = el('textarea'); descIn.rows = 3; descIn.maxLength = 500; descIn.placeholder = 'Describe box damage, photos taken, or carrier scan issue…';
    carrierRefIn.value = p.carrierClaimNumber || '';
    descIn.value = p.description || '';

    const row2 = el('div', undefined, 'clm-grid2');
    row2.append(mkField('Carrier', carrierSel), mkField('Claim reason', reasonSel));
    const row3 = el('div', undefined, 'clm-grid2');
    row3.append(mkField('Ship date', shipDateIn), mkField('Claim amount (USD)', amtIn));

    const actions = el('div', undefined, 'clm-form-actions');
    const saveBtn = el('button', 'Save claim', 'clm-btn clm-primary'); saveBtn.type = 'submit';
    const cancelBtn = btn('Cancel', () => { creating = false; pendingPrefill = null; renderDetail(); }, 'clm-btn');
    actions.append(saveBtn, cancelBtn);

    form.append(
      row2,
      mkField('Tracking number', trackIn),
      mkField('Customer name', custIn),
      mkField('Customer phone / email', contactIn),
      row3,
      mkField('Carrier claim # (optional)', carrierRefIn),
      mkField('Damage / loss notes', descIn),
      actions
    );

    form.addEventListener('submit', e => {
      e.preventDefault();
      if (!current(scope) || !form.isConnected || !form.reportValidity()) return;
      const amount = readAmount(amtIn);
      if (amount === null) return;
      void submitNewClaim(scope, {
        requestId: crypto.randomUUID(),
        carrier: carrierSel.value,
        reason: reasonSel.value,
        trackingNumber: trackIn.value.trim(),
        shipmentId: p.shipmentId || undefined,
        customerName: custIn.value.trim(),
        customerContact: contactIn.value.trim(),
        shipDate: shipDateIn.value,
        claimAmountCents: amount ?? 0,
        carrierClaimNumber: carrierRefIn.value.trim(),
        description: descIn.value.trim()
      });
    });

    detailPane.append(form);
    trackIn.focus();
  }

  function renderDetail() {
    if (creating) { renderNewForm(); return; }
    detailPane.replaceChildren();
    const claim = (state?.claims || []).find(c => c.id === selectedId);
    if (!claim) {
      const empty = el('div', undefined, 'clm-detail-empty');
      empty.append(el('strong', 'Select a claim'), el('p', 'Choose a claim on the left to update its carrier status, record payouts, or add notes.'));
      detailPane.append(empty);
      return;
    }

    const head = el('div', undefined, 'clm-det-head');
    head.append(
      el('span', `${claim.claimCode} · ${CARRIER_LABELS[claim.carrier] || claim.carrier}`, 'clm-det-kicker'),
      el('h3', claim.customerName),
      el('p', `Tracking: ${claim.trackingNumber} · Deadline: ${claim.deadlineDate || '—'} (${claim.policyDays || 60}d carrier window)`, 'clm-sub')
    );

    const form = el('form', undefined, 'clm-form');
    const mkField = (label, node) => { const w = el('label', undefined, 'clm-field'); w.append(el('span', label), node); return w; };

    const stSel = el('select');
    for (const [k, v] of Object.entries(STATUS_LABELS)) stSel.append(new Option(v, k));
    stSel.value = claim.status;

    const cNumIn = el('input'); cNumIn.maxLength = 80; cNumIn.value = claim.carrierClaimNumber || ''; cNumIn.placeholder = 'Carrier claim reference #';
    const payoutIn = amountField(claim.payoutReceivedCents);
    const reimbIn = amountField(claim.customerReimbursedCents);
    const noteIn = el('textarea'); noteIn.rows = 2; noteIn.maxLength = 400; noteIn.placeholder = 'Add an audit note (photos uploaded, check # mailed, carrier call ref)…';

    const moneyRow = el('div', undefined, 'clm-grid2');
    moneyRow.append(mkField('Carrier payout received ($)', payoutIn), mkField('Reimbursed customer ($)', reimbIn));

    const saveBtn = el('button', 'Save update', 'clm-btn clm-primary'); saveBtn.type = 'submit';
    const reloadBtn = btn('Reload saved claim', async () => {
      if (!current(scope)) return;
      const note = noteIn.value;
      statusFilter.value = carrierFilter.value = '';
      searchInput.value = claim.claimCode;
      if (await refresh() && current(scope) && !creating && selectedId === claim.id) {
        const draft = detailPane.querySelector('textarea');
        if (draft) draft.value = note;
        setStatus('Review the latest saved claim. Your progress note was kept.');
      }
    });

    form.append(
      mkField('Claim status', stSel),
      mkField('Carrier claim #', cNumIn),
      moneyRow,
      el('p', 'Leave an amount blank to keep its saved value. Enter 0.00 to clear it.', 'clm-sub'),
      mkField('Add progress note', noteIn),
      saveBtn
    );

    const scope = view;
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (!current(scope) || saveBtn.disabled || !form.isConnected || !form.reportValidity()) return;
      const payout = readAmount(payoutIn);
      if (payout === null) return;
      const reimbursement = readAmount(reimbIn);
      if (reimbursement === null) return;
      if (!claim.editFingerprint) return setStatus('Reopen this claim to load the latest saved amounts.', true);
      const patch = {};
      if (stSel.value !== claim.status) patch.status = stSel.value;
      if (cNumIn.value.trim() !== claim.carrierClaimNumber) patch.carrierClaimNumber = cNumIn.value.trim();
      if (payout !== undefined && payout !== claim.payoutReceivedCents) patch.payoutReceivedCents = payout;
      if (reimbursement !== undefined && reimbursement !== claim.customerReimbursedCents) patch.customerReimbursedCents = reimbursement;
      if (noteIn.value.trim()) patch.note = noteIn.value.trim();
      if (!Object.keys(patch).length) return setStatus('No changes to save.');
      saveBtn.disabled = true;
      try {
        const result = await api('/api/claims/' + encodeURIComponent(claim.id) + '/update', {
          expectedFingerprint: claim.editFingerprint, ...patch
        });
        if (!current(scope) || !form.isConnected) return;
        if (result?.claim?.id !== claim.id) throw Error('Check the saved claim before trying again.');
        await showSavedClaim(scope, result.claim, 'Updated ' + claim.claimCode + '.');
      } catch (error) {
        if (!current(scope) || !form.isConnected) return;
        setStatus(error.message || 'Could not update claim.', true);
        if (error.code === 'CLAIMS_CHANGED') form.insertBefore(reloadBtn, saveBtn);
        else saveBtn.disabled = false;
      }
    });

    const hist = el('section', undefined, 'clm-history');
    hist.append(el('h4', 'Activity log'));
    const ul = el('ul');
    for (const h of [...(claim.history || [])].reverse()) {
      const li = el('li');
      li.append(el('strong', `${new Date(h.at).toLocaleString()} · ${h.by || 'Staff'}`), el('p', h.note));
      ul.append(li);
    }
    hist.append(ul);

    detailPane.append(head, form, hist);
  }

  function render() {
    renderKpis();
    renderList();
    renderDetail();
  }

  searchInput.addEventListener('input', () => {
    searchSequence++;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => void refresh(), 180);
  });
  statusFilter.addEventListener('change', () => void refresh());
  carrierFilter.addEventListener('change', () => void refresh());

  for (const ev of ['shipsimple:state', 'shipsimple:staff', 'shipsimple:staff-entry']) {
    document.addEventListener(ev, () => {
      if (dialog.open && !current(view)) {
        dialog.close();
      }
    });
  }

  async function open(options = {}) {
    if (signedOut()) return false;
    const staff = ctx().staff;
    exportBtn.hidden = Boolean(staff?.enabled && !staff.ownerUnlocked && !staff.permissions?.includes('reports'));
    const identity = privateViewIdentity(ctx());
    if (view && view.identity !== identity) {
      searchInput.value = '';
      statusFilter.selectedIndex = carrierFilter.selectedIndex = 0;
      selectedId = null;
    }
    clearTimeout(searchTimer);
    view = {identity, owner: draftOwner()};
    state = null;
    kpis.replaceChildren();
    listPane.replaceChildren();
    detailPane.replaceChildren();
    if (!dialog.open) dialog.showModal();
    title.focus({ preventScroll: true });
    if (options.prefill || pendingCreates.has(view.owner)) {
      creating = true;
      pendingPrefill = options.prefill;
    } else {
      creating = false;
      pendingPrefill = null;
    }
    await refresh();
    return true;
  }

  instance = { open, refresh, close: () => dialog.close(), dialog };
  return instance;
}
