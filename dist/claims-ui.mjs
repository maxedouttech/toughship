import {saveCsv} from './local-file-download.mjs';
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
const parseUsdCents = val => {
  const num = Number(String(val ?? '').replace(/[^0-9.]/g, ''));
  return Number.isFinite(num) && num >= 0 ? Math.round(num * 100) : 0;
};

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

  async function refresh() {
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
      state = data;
      if (!creating && (!selectedId || !state.claims.some(c => c.id === selectedId))) {
        selectedId = state.claims[0]?.id || null;
      }
      render();
    } catch (error) {
      if (!current(scope) || request !== searchSequence) return;
      setStatus(error.message || 'Could not load carrier claims right now.', true);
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

  function renderNewForm() {
    detailPane.replaceChildren();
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

    const trackIn = el('input'); trackIn.required = true; trackIn.maxLength = 80; trackIn.value = p.trackingNumber || ''; trackIn.placeholder = '1Z..., 7946..., 9400...';
    const custIn = el('input'); custIn.required = true; custIn.maxLength = 120; custIn.value = p.customerName || ''; custIn.placeholder = 'Shipper / customer name';
    const contactIn = el('input'); contactIn.maxLength = 120; contactIn.value = p.customerContact || ''; contactIn.placeholder = 'Phone or email';
    const shipDateIn = el('input'); shipDateIn.type = 'date'; shipDateIn.value = p.shipDate || new Date().toISOString().slice(0, 10);
    const amtIn = el('input'); amtIn.type = 'number'; amtIn.step = '0.01'; amtIn.min = '0'; amtIn.value = p.claimAmountCents ? (p.claimAmountCents / 100).toFixed(2) : ''; amtIn.placeholder = '100.00';
    const carrierRefIn = el('input'); carrierRefIn.maxLength = 80; carrierRefIn.placeholder = 'Optional carrier claim # if already filed';
    const descIn = el('textarea'); descIn.rows = 3; descIn.maxLength = 500; descIn.placeholder = 'Describe box damage, photos taken, or carrier scan issue…';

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

    const scope = view;
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (!current(scope)) return;
      if (!form.reportValidity()) return;
      saveBtn.disabled = true;
      try {
        const res = await api('/api/claims', {
          requestId: crypto.randomUUID(),
          carrier: carrierSel.value,
          reason: reasonSel.value,
          trackingNumber: trackIn.value.trim(),
          shipmentId: p.shipmentId || undefined,
          customerName: custIn.value.trim(),
          customerContact: contactIn.value.trim(),
          shipDate: shipDateIn.value,
          claimAmountCents: parseUsdCents(amtIn.value),
          carrierClaimNumber: carrierRefIn.value.trim(),
          description: descIn.value.trim()
        });
        if (!current(scope)) return;
        creating = false;
        pendingPrefill = null;
        selectedId = res.claim?.id || null;
        setStatus(`Opened claim ${res.claim?.claimCode} (filing deadline ${res.claim?.deadlineDate}).`);
        announce?.(`Saved carrier claim ${res.claim?.claimCode}.`);
        await refresh();
      } catch (error) {
        if (!current(scope)) return;
        setStatus(error.message || 'Could not save carrier claim.', true);
        saveBtn.disabled = false;
      }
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
    const payoutIn = el('input'); payoutIn.type = 'number'; payoutIn.step = '0.01'; payoutIn.min = '0'; payoutIn.value = (claim.payoutReceivedCents / 100).toFixed(2);
    const reimbIn = el('input'); reimbIn.type = 'number'; reimbIn.step = '0.01'; reimbIn.min = '0'; reimbIn.value = (claim.customerReimbursedCents / 100).toFixed(2);
    const noteIn = el('textarea'); noteIn.rows = 2; noteIn.maxLength = 400; noteIn.placeholder = 'Add an audit note (photos uploaded, check # mailed, carrier call ref)…';

    const moneyRow = el('div', undefined, 'clm-grid2');
    moneyRow.append(mkField('Carrier payout received ($)', payoutIn), mkField('Reimbursed customer ($)', reimbIn));

    const saveBtn = el('button', 'Save update', 'clm-btn clm-primary'); saveBtn.type = 'submit';

    form.append(
      mkField('Claim status', stSel),
      mkField('Carrier claim #', cNumIn),
      moneyRow,
      mkField('Add progress note', noteIn),
      saveBtn
    );

    const scope = view;
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (!current(scope)) return;
      saveBtn.disabled = true;
      try {
        await api(`/api/claims/${encodeURIComponent(claim.id)}/update`, {
          status: stSel.value,
          carrierClaimNumber: cNumIn.value.trim(),
          payoutReceivedCents: parseUsdCents(payoutIn.value),
          customerReimbursedCents: parseUsdCents(reimbIn.value),
          note: noteIn.value.trim()
        });
        if (!current(scope)) return;
        setStatus(`Updated ${claim.claimCode}.`);
        announce?.(`Updated claim ${claim.claimCode}.`);
        await refresh();
      } catch (error) {
        if (!current(scope)) return;
        setStatus(error.message || 'Could not update claim.', true);
        saveBtn.disabled = false;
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

  searchInput.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => void refresh(), 180); });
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
    view = {identity};
    state = null;
    kpis.replaceChildren();
    listPane.replaceChildren();
    detailPane.replaceChildren();
    if (!dialog.open) dialog.showModal();
    title.focus({ preventScroll: true });
    if (options.prefill) {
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
