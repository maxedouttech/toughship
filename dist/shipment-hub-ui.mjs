import {icon} from './counter-icons.mjs';
import {privateViewCurrent, privateViewIdentity} from './private-view-scope.mjs';

const CARRIER_NAMES = { fedex: 'FedEx', ups: 'UPS', usps: 'USPS', dhl: 'DHL Express' };
const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
};
const money = cents =>
  Number.isSafeInteger(cents)
    ? new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100)
    : '';
const boxesLabel = n => `${n} ${n === 1 ? 'box' : 'boxes'}`;
const relTime = ts => {
  if (!ts) return '';
  const diff = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

let instance;
export const openShipmentHub = options => instance?.open(options);

export function initShipmentHubUI({
  api,
  getContext = () => ({}),
  openNewShipment,
  openIntake,
  openMail,
  openShipment,
  repeatShipment,
  openRegister,
  openCarrierPickup,
  openDropoffs,
  openClaims,
  announce
} = {}) {
  if (instance) return instance;
  if (typeof api !== 'function') throw Error('Shipment Hub needs the store connection.');

  if (!document.getElementById('shipment-hub-style')) {
    const link = el('link');
    link.id = 'shipment-hub-style';
    link.rel = 'stylesheet';
    link.href = new URL('./shipment-hub-ui.css', import.meta.url).href;
    document.head.append(link);
  }

  const dialog = el('dialog', undefined, 'nx-dialog');
  dialog.id = 'shipment-hub-dialog';
  dialog.setAttribute('aria-labelledby', 'nx-title');

  // Topbar launch button (placed right beside Primary Nav / before Find anything)
  const launch = el('button', undefined, 'cs-hub-open');
  launch.type = 'button';
  launch.id = 'shipment-hub-open';
  launch.title = 'Open Shipment Hub — view all shipments, drop-offs, returns, holds, and pending actions in one place.';
  launch.append(icon('compare', 19), el('span', 'Shipment Hub'));
  const toolbar = document.querySelector('.cs-toolbar');
  if (toolbar) {
    const anchor = document.getElementById('find-anything-open') || document.getElementById('cs-cart-shortcut');
    toolbar.insertBefore(launch, anchor);
  }
  launch.addEventListener('click', () => void open());

  // Header
  const header = el('header', undefined, 'nx-header');
  const brandWrap = el('div', undefined, 'nx-brand');
  const badge = el('span', undefined, 'nx-badge');
  badge.append(icon('parcels', 24));
  const headingCopy = el('div', undefined, 'nx-heading-copy');
  const title = el('h2', 'Shipment Hub');
  title.id = 'nx-title';
  title.tabIndex = -1;
  title.dataset.noCounterIcons = 'true';
  const subtitle = el(
    'p',
    'Unified view of every shipment, return, drop-off, and hold — see what is here and what needs action.',
    'nx-subtitle'
  );
  headingCopy.append(title, subtitle);
  brandWrap.append(badge, headingCopy);

  const headerActions = el('div', undefined, 'nx-header-actions');
  const btn = (label, onClick, cls = 'nx-btn') => {
    const b = el('button', label, cls);
    b.type = 'button';
    if (onClick) b.addEventListener('click', onClick);
    return b;
  };

  const newShipBtn = btn('New shipment', () => {
    dialog.close();
    openNewShipment?.();
  }, 'nx-btn nx-primary');
  newShipBtn.id = 'nx-new-shipment';
  newShipBtn.prepend(icon('add', 18));

  const pickupBtn = btn('Carrier pickup', () => {
    dialog.close();
    openCarrierPickup?.();
  }, 'nx-btn');
  pickupBtn.id = 'nx-open-pickup';
  pickupBtn.prepend(icon('truck', 18));

  const manifestBtn = btn('End-of-day manifest', () => void openManifest(), 'nx-btn');
  manifestBtn.id = 'nx-print-manifest';
  manifestBtn.title = 'Generate a printable End-of-Day Carrier Handover Manifest for all boxes ready for pickup.';
  manifestBtn.prepend(icon('printer', 18));

  const exportBtn = btn('Export CSV', () => exportCsv(), 'nx-btn');
  exportBtn.id = 'nx-export-csv';
  exportBtn.prepend(icon('download', 18));

  const refreshBtn = btn('Refresh', () => refresh(), 'nx-btn');
  refreshBtn.id = 'nx-refresh';
  refreshBtn.prepend(icon('refresh', 18));

  const closeBtn = btn('Back to counter', () => {
    if (!busy) dialog.close();
  }, 'nx-btn nx-close');
  closeBtn.id = 'nx-close';

  headerActions.append(newShipBtn, pickupBtn, manifestBtn, exportBtn, refreshBtn, closeBtn);
  header.append(brandWrap, headerActions);

  // Body
  const body = el('div', undefined, 'nx-body');
  const statusBar = el('p', '', 'nx-status');
  statusBar.id = 'nx-status';
  statusBar.setAttribute('role', 'status');
  statusBar.setAttribute('aria-live', 'polite');
  statusBar.hidden = true;

  // 4 Pipeline KPI Cards
  const kpiGrid = el('section', undefined, 'nx-kpis');
  kpiGrid.setAttribute('aria-label', 'Shipment status summary');

  // Filter / Control Bar
  const controls = el('section', undefined, 'nx-controls');
  controls.setAttribute('aria-label', 'Filter shipments');

  const stageTabs = el('div', undefined, 'nx-stage-tabs');
  stageTabs.setAttribute('role', 'tablist');
  stageTabs.setAttribute('aria-label', 'Workflow queues');

  const filterRow = el('div', undefined, 'nx-filter-row');
  const searchWrap = el('label', undefined, 'nx-search-wrap');
  searchWrap.append(el('span', 'Search shipments', 'sr-only'), icon('search', 18));
  const searchInput = el('input');
  searchInput.id = 'nx-search';
  searchInput.setAttribute('aria-label', 'Search shipments');
  searchInput.type = 'search';
  searchInput.maxLength = 150;
  searchInput.autocomplete = 'off';
  searchInput.placeholder = 'Search customer, tracking #, destination, shelf, or reference…';
  searchWrap.append(searchInput);
  const receiveBtn = btn('Receive drop-off', () => {
    if (!viewCurrent() || !dropoff || dropoff.tracking !== searchInput.value.trim()) return;
    const prefill = dropoff;
    dialog.close();
    openDropoffs(prefill);
  });
  receiveBtn.id = 'nx-receive-scan';

  const carrierPills = el('div', undefined, 'nx-carrier-pills');
  carrierPills.setAttribute('role', 'group');
  carrierPills.setAttribute('aria-label', 'Filter by carrier');

  const kindSelect = el('select');
  kindSelect.id = 'nx-kind-filter';
  kindSelect.setAttribute('aria-label', 'Filter by shipment type');
  for (const [val, lbl] of [
    ['', 'All types'],
    ['outbound', 'Outbound shipments'],
    ['return', 'Prepaid returns'],
    ['dropoff', 'Carrier drop-offs'],
    ['hold', 'Customer holds'],
    ['unpaid_cart', 'Unpaid carts']
  ]) {
    kindSelect.append(new Option(lbl, val));
  }

  filterRow.append(searchWrap, carrierPills, kindSelect);
  controls.append(stageTabs, filterRow);

  // Master-Detail Workspace
  const workspace = el('div', undefined, 'nx-workspace');
  const tablePane = el('div', undefined, 'nx-table-pane');
  const tableWrap = el('div', undefined, 'nx-table-wrap');
  const table = el('table', undefined, 'nx-table');
  const thead = el('thead');
  const headRow = el('tr');
  for (const col of ['Status', 'Customer & Route', 'Carrier & Tracking', 'Boxes & Value', 'Next Step']) {
    headRow.append(el('th', col));
  }
  thead.append(headRow);
  const tbody = el('tbody');
  table.append(thead, tbody);
  tableWrap.append(table);

  const emptyBox = el('div', undefined, 'nx-empty');
  emptyBox.hidden = true;
  const pager = el('div', undefined, 'nx-pager');
  tablePane.append(tableWrap, emptyBox, pager);

  const inspector = el('aside', undefined, 'nx-inspector');
  inspector.id = 'nx-inspector';
  inspector.setAttribute('aria-label', 'Selected shipment details');

  workspace.append(tablePane, inspector);
  body.append(statusBar, kpiGrid, controls, workspace);
  dialog.append(header, body);
  document.body.append(dialog);

  // Printable End-of-Day Carrier Manifest Dialog
  const manifestDialog = el('dialog', undefined, 'nx-manifest-dialog');
  manifestDialog.id = 'nx-manifest-dialog';
  manifestDialog.setAttribute('aria-labelledby', 'nx-manifest-title');
  const manifestHeader = el('div', undefined, 'nx-manifest-bar no-print');
  const manifestTitle = el('h2', 'End-of-Day Carrier Handover Manifest');
  manifestTitle.id = 'nx-manifest-title';
  const manifestActions = el('div', undefined, 'nx-manifest-actions');
  const manifestPrintBtn = btn('Print manifest', () => {
    document.body.dataset.printingManifest = 'true';
    const cleanup = () => {
      delete document.body.dataset.printingManifest;
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 2500);
  }, 'nx-btn nx-primary');
  manifestPrintBtn.prepend(icon('printer', 18));
  const manifestCloseBtn = btn('Close', () => manifestDialog.close(), 'nx-btn');
  manifestActions.append(manifestPrintBtn, manifestCloseBtn);
  manifestHeader.append(manifestTitle, manifestActions);
  const manifestBody = el('div', undefined, 'nx-manifest-sheet');
  manifestDialog.append(manifestHeader, manifestBody);
  document.body.append(manifestDialog);

  let stageGroup = 'active';
  let carrier = '';
  let kind = '';
  let offset = 0;
  let state = null;
  let selectedKey = null;
  let busy = false;
  let generation = 0;
  let manifestSequence = 0;
  let dropoff = null;
  let searchTimer = null;
  let viewIdentity = null;

  const context = () => getContext()?.state || {};
  const signedOut = () =>
    !context().register ||
    document.body.dataset.hubOffline === 'true' ||
    document.body.dataset.staffEntryRequired === 'true' ||
    context().staff?.signInRequired === true;
  function syncAccess() {
    launch.disabled = signedOut();
  }
  syncAccess();

  function viewCurrent() {
    return dialog.open && !signedOut() && privateViewCurrent(context(), viewIdentity, {capability: 'counter'});
  }

  function setDropoff(prefill) {
    dropoff = prefill && openDropoffs && prefill.tracking === searchInput.value.trim() ? prefill : null;
    if (dropoff) searchWrap.after(receiveBtn);
    else receiveBtn.remove();
  }

  function setStatus(msg, isError = false) {
    statusBar.textContent = msg || '';
    statusBar.hidden = !msg;
    statusBar.classList.toggle('is-error', isError);
  }

  function clearPrivate() {
    generation++;
    manifestSequence++;
    if (manifestDialog.open) manifestDialog.close();
    manifestBody.replaceChildren();
    setDropoff(null);
    busy = false;
    viewIdentity = null;
    state = null;
    selectedKey = null;
    clearTimeout(searchTimer);
    searchInput.value = '';
    stageTabs.replaceChildren();
    carrierPills.replaceChildren();
    tbody.replaceChildren();
    kpiGrid.replaceChildren();
    inspector.replaceChildren();
    pager.replaceChildren();
    setStatus('');
  }

  async function refresh({ keepSelection = true } = {}) {
    if (!dialog.open || signedOut()) return false;
    clearTimeout(searchTimer);
    const own = ++generation;
    setStatus('');
    tablePane.setAttribute('aria-busy', 'true');
    try {
      const params = new URLSearchParams({
        stageGroup,
        carrier,
        kind,
        query: searchInput.value.trim(),
        offset: String(offset),
        limit: '60'
      });
      const data = await api('/api/operations/shipment-hub?' + params.toString(), undefined, 'GET');
      if (own !== generation || !viewCurrent()) return false;
      state = data;
      if (!keepSelection || !state.records.some(r => r.key === selectedKey)) {
        selectedKey = state.records[0]?.key || null;
      }
      render();
      return true;
    } catch (error) {
      if (own === generation && viewCurrent()) {
        setStatus(error.message || 'Shipment Hub could not load right now.', true);
      }
      return false;
    } finally {
      if (own === generation) tablePane.setAttribute('aria-busy', 'false');
    }
  }

  function exportCsv() {
    const params = new URLSearchParams({
      stageGroup,
      carrier,
      kind,
      query: searchInput.value.trim()
    });
    const url = '/api/operations/shipment-hub/export?' + params.toString();
    const a = document.createElement('a');
    a.href = url;
    a.download = 'shipsimple-shipment-hub.csv';
    document.body.append(a);
    a.click();
    a.remove();
    announce?.('Exported Shipment Hub CSV.');
  }

  async function openManifest() {
    if (!viewCurrent()) return;
    const request = ++manifestSequence;
    const view = generation;
    const current = () => request === manifestSequence && view === generation && viewCurrent();
    setStatus('Building End-of-Day Carrier Handover Manifest…');
    try {
      const qs = carrier ? '?carrier=' + encodeURIComponent(carrier) : '';
      const data = await api('/api/operations/shipment-hub/manifest' + qs, undefined, 'GET');
      if (!current()) return;
      setStatus('');
      renderManifestSheet(data);
      if (!manifestDialog.open) manifestDialog.showModal();
    } catch (error) {
      if (!current()) return;
      setStatus(error.message || 'Could not generate the carrier manifest right now.', true);
    }
  }

  function renderManifestSheet(data) {
    manifestBody.replaceChildren();
    const settings = context().settings || {};
    const storeAddr = [
      settings.origin?.streetLines?.[0],
      [settings.origin?.city, settings.origin?.state, settings.origin?.postalCode].filter(Boolean).join(', '),
      settings.origin?.contact?.phone
    ].filter(Boolean).join(' · ');

    const top = el('header', undefined, 'nx-ms-head');
    const titleBlock = el('div');
    titleBlock.append(
      el('p', data.businessName || settings.businessName || 'ToughShip Counter', 'nx-ms-store'),
      el('h3', 'End-of-Day Carrier Handover Manifest')
    );
    if (storeAddr) titleBlock.append(el('p', storeAddr, 'nx-ms-addr'));
    titleBlock.append(
      el('p', `Manifest ${data.manifestNumber} · Generated ${new Date(data.generatedAt).toLocaleString()}${data.staffName ? ` · Prepared by ${data.staffName}` : ''}`, 'nx-ms-meta')
    );

    const totalsBlock = el('div', undefined, 'nx-ms-totals');
    totalsBlock.append(
      el('span', 'TOTAL STAGED', 'nx-ms-kicker'),
      el('div', `${data.totalBoxes} ${data.totalBoxes === 1 ? 'Box' : 'Boxes'}`, 'nx-ms-big'),
      el('div', `${data.totalShipments} ${data.totalShipments === 1 ? 'Shipment' : 'Shipments'} · ${data.groups.length} ${data.groups.length === 1 ? 'Carrier' : 'Carriers'}`, 'nx-ms-small')
    );
    top.append(titleBlock, totalsBlock);
    manifestBody.append(top);

    if (!data.groups?.length) {
      const empty = el('p', 'No packages are currently staged as Ready for Carrier pickup. Check in labeled boxes first, then generate the End-of-Day manifest.', 'nx-ms-empty');
      manifestBody.append(empty);
      return;
    }

    for (const group of data.groups) {
      const sec = el('section', undefined, 'nx-ms-group');
      const gHead = el('div', undefined, 'nx-ms-group-head');
      gHead.append(
        el('h4', `${group.carrierName} — Pickup Handover`),
        el('span', `${group.shipmentCount} ${group.shipmentCount === 1 ? 'shipment' : 'shipments'} · ${group.boxCount} ${group.boxCount === 1 ? 'box' : 'boxes'}`, 'nx-ms-group-pill')
      );
      const tbl = el('table', undefined, 'nx-ms-table');
      const th = el('thead');
      const htr = el('tr');
      for (const c of ['✓', 'Tracking Number(s)', 'Customer & Destination', 'Service', 'Boxes / Wt']) {
        htr.append(el('th', c));
      }
      th.append(htr);
      const tb = el('tbody');
      for (const entry of group.entries) {
        const tr = el('tr');
        tr.append(
          el('td', '☐', 'nx-ms-check'),
          el('td', entry.trackingNumbers.length ? entry.trackingNumbers.join('\n') : 'No tracking assigned', 'nx-ms-code'),
          el('td', [entry.customerName, entry.destination].filter(Boolean).join(' → ')),
          el('td', entry.service),
          el('td', [boxesLabel(entry.boxCount), entry.weightLabel].filter(Boolean).join(' · '))
        );
        tb.append(tr);
      }
      tbl.append(th, tb);
      const signoff = el('div', undefined, 'nx-ms-signoff');
      signoff.append(
        el('div', 'Driver Signature: ____________________________'),
        el('div', 'Printed Name / Route #: _____________________'),
        el('div', `Pieces Verified (${group.boxCount}): ______   Time: _________`)
      );
      sec.append(gHead, tbl, signoff);
      manifestBody.append(sec);
    }
  }

  async function checkInRecord(row) {
    if (busy || !row?.canCheckIn || !row.shipmentId) return;
    busy = true;
    setStatus('Checking boxes into store custody…');
    try {
      await api('/api/operations/shipments/' + encodeURIComponent(row.shipmentId) + '/check-in', {
        custodyFingerprint: row.custodyFingerprint,
        requestId: crypto.randomUUID()
      });
      announce?.(`Checked in ${boxesLabel(row.packageCount)} for ${row.customerName}.`);
      await refresh({ keepSelection: false });
      setStatus(`Checked in ${boxesLabel(row.packageCount)} for ${row.customerName} — now ready for carrier pickup.`);
    } catch (error) {
      setStatus(error.message || 'Could not check in those boxes right now.', true);
    } finally {
      busy = false;
    }
  }

  function runRowAction(row) {
    if (!row) return;
    if (row.nextActionKind === 'check_in' && row.canCheckIn) {
      void checkInRecord(row);
      return;
    }
    if (row.nextActionKind === 'register' && row.cartId) {
      dialog.close();
      openRegister?.({ cartId: row.cartId });
      return;
    }
    if (row.nextActionKind === 'pickup') {
      dialog.close();
      openCarrierPickup?.({ carrier: row.carrier });
      return;
    }
    if (row.nextActionKind === 'mail') {
      dialog.close();
      openMail?.({ packageId: row.sourceId });
      return;
    }
    if (row.nextActionKind === 'intake') {
      dialog.close();
      openIntake?.(row.sourceId);
      return;
    }
    if (row.shipmentId) {
      dialog.close();
      openShipment?.(row.shipmentId);
    }
  }

  function copyText(value, label = 'Tracking number') {
    if (!value) return;
    navigator.clipboard?.writeText(value).then(
      () => {
        setStatus(`Copied ${label}: ${value}`);
        announce?.(`Copied ${label}.`);
      },
      () => setStatus(`Select and copy: ${value}`)
    );
  }

  function renderKpis() {
    kpiGrid.replaceChildren();
    const s = state.summary;
    const actionParts = [];
    if (s.actionNeeded.unpaidCarts) actionParts.push(`${s.actionNeeded.unpaidCarts} unpaid`);
    if (s.actionNeeded.needsPacking) actionParts.push(`${s.actionNeeded.needsPacking} to pack`);
    if (s.actionNeeded.needsLabel) actionParts.push(`${s.actionNeeded.needsLabel} label`);
    if (s.actionNeeded.unconfirmedLabels) actionParts.push(`${s.actionNeeded.unconfirmedLabels} to check in`);
    if (s.actionNeeded.attention) actionParts.push(`${s.actionNeeded.attention} issue`);

    const carrierParts = ['ups', 'fedex', 'usps', 'dhl']
      .filter(c => (s.readyForCarrier.byCarrier[c] || 0) > 0)
      .map(c => `${CARRIER_NAMES[c].split(' ')[0]} ${s.readyForCarrier.byCarrier[c]}`);

    const cards = [
      {
        group: 'action_needed',
        tone: s.actionNeeded.total > 0 ? 'warn' : 'calm',
        label: 'Needs Action',
        value: s.actionNeeded.total,
        detail: actionParts.length ? actionParts.join(' · ') : 'All caught up — nothing blocked',
        iconName: 'tools'
      },
      {
        group: 'ready_pickup',
        tone: 'good',
        label: 'Ready for Carrier',
        value: s.readyForCarrier.boxes,
        unit: s.readyForCarrier.boxes === 1 ? 'box' : 'boxes',
        detail: carrierParts.length ? carrierParts.join(' · ') : 'No boxes staged for pickup yet',
        iconName: 'truck'
      },
      {
        group: 'customer_pickup',
        tone: s.customerPickup.agedOver7Days > 0 ? 'warn' : 'info',
        label: 'Customer Holds',
        value: s.customerPickup.boxes,
        unit: s.customerPickup.boxes === 1 ? 'pkg' : 'pkgs',
        detail:
          s.customerPickup.agedOver7Days > 0
            ? `${s.customerPickup.agedOver7Days} waiting 7+ days`
            : s.customerPickup.boxes
              ? 'On shelf waiting for pickup'
              : 'No holds waiting on shelf',
        iconName: 'customers'
      },
      {
        group: 'completed',
        tone: 'neutral',
        label: 'Completed Today',
        value: s.completed.todayCount,
        detail: `${s.completed.total} total in recent history`,
        iconName: 'check'
      }
    ];

    for (const c of cards) {
      const card = el('button', undefined, `nx-kpi nx-kpi-${c.tone}`);
      card.type = 'button';
      card.dataset.stageGroup = c.group;
      card.setAttribute('aria-pressed', String(stageGroup === c.group));
      card.addEventListener('click', () => {
        stageGroup = stageGroup === c.group ? 'active' : c.group;
        offset = 0;
        void refresh();
      });
      const top = el('div', undefined, 'nx-kpi-top');
      top.append(el('span', c.label, 'nx-kpi-label'), icon(c.iconName, 19));
      const numRow = el('div', undefined, 'nx-kpi-num');
      numRow.append(el('strong', String(c.value)));
      if (c.unit) numRow.append(el('span', c.unit, 'nx-kpi-unit'));
      card.append(top, numRow, el('p', c.detail, 'nx-kpi-detail'));
      kpiGrid.append(card);
    }
  }

  function renderTabsAndPills() {
    const s = state.summary;
    stageTabs.replaceChildren();
    const tabs = [
      ['active', 'All Active', s.totalActive],
      ['action_needed', 'Needs Action', s.actionNeeded.total],
      ['ready_pickup', 'Ready for Carrier', s.readyForCarrier.total],
      ['customer_pickup', 'Customer Holds', s.customerPickup.total],
      ['completed', 'Completed', s.completed.total]
    ];
    if ((s.tracking?.exceptions || 0) > 0 || stageGroup === 'exceptions') {
      tabs.splice(2, 0, ['exceptions', 'Exceptions / Delays', s.tracking?.exceptions || 0]);
    }
    if (stageGroup === 'all') tabs.unshift(['all', 'All stages', s.totalActive + s.completed.total]);
    for (const [id, label, count] of tabs) {
      const tab = el('button', undefined, 'nx-tab' + (id === 'exceptions' ? ' nx-tab-exception' : ''));
      tab.type = 'button';
      tab.role = 'tab';
      tab.id = 'nx-tab-' + id;
      tab.setAttribute('aria-selected', String(stageGroup === id));
      tab.append(el('span', label), el('b', String(count), 'nx-tab-count'));
      tab.addEventListener('click', () => {
        if (stageGroup === id) return;
        stageGroup = id;
        offset = 0;
        void refresh();
      });
      stageTabs.append(tab);
    }

    carrierPills.replaceChildren();
    for (const [id, label] of [
      ['', 'All carriers'],
      ['ups', 'UPS'],
      ['fedex', 'FedEx'],
      ['usps', 'USPS'],
      ['dhl', 'DHL']
    ]) {
      const pill = el('button', label, 'nx-pill' + (id ? ' nx-carrier-' + id : ''));
      pill.type = 'button';
      pill.setAttribute('aria-pressed', String(carrier === id));
      pill.addEventListener('click', () => {
        if (carrier === id) return;
        carrier = id;
        offset = 0;
        void refresh();
      });
      carrierPills.append(pill);
    }
    kindSelect.value = kind;
  }

  function renderTable() {
    tbody.replaceChildren();
    const rows = state.records || [];
    tableWrap.hidden = rows.length === 0;
    emptyBox.hidden = rows.length > 0;

    if (!rows.length) {
      emptyBox.replaceChildren(
        icon(stageGroup === 'action_needed' ? 'check' : 'parcels', 42),
        el(
          'h3',
          searchInput.value.trim()
            ? 'No matching shipments found'
            : stageGroup === 'action_needed'
              ? 'Nothing needs action right now'
              : 'No shipments in this queue'
        ),
        el(
          'p',
          searchInput.value.trim()
            ? 'Try clearing your search or switching carrier/status filters.'
            : 'New shipments, returns, carrier drop-offs, and held packages appear here automatically.'
        )
      );
      if (searchInput.value.trim() || carrier || kind || stageGroup !== 'active') {
        emptyBox.append(
          btn('Reset filters', () => {
            stageGroup = 'active';
            carrier = '';
            kind = '';
            searchInput.value = '';
            setDropoff(null);
            offset = 0;
            void refresh();
          })
        );
      }
      return;
    }

    for (const row of rows) {
      const tr = el('tr', undefined, 'nx-row' + (row.key === selectedKey ? ' is-selected' : ''));
      tr.dataset.key = row.key;
      tr.tabIndex = 0;
      tr.addEventListener('click', e => {
        if (e.target.closest('button')) return;
        selectedKey = row.key;
        for (const r of tbody.querySelectorAll('tr')) r.classList.toggle('is-selected', r.dataset.key === selectedKey);
        renderInspector();
      });
      tr.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectedKey = row.key;
          for (const r of tbody.querySelectorAll('tr')) r.classList.toggle('is-selected', r.dataset.key === selectedKey);
          renderInspector();
        }
      });

      // Col 1: Status pill
      const tdStatus = el('td');
      const statusPill = el('span', row.stageLabel, `nx-stage-pill nx-group-${row.stageGroup}`);
      tdStatus.append(statusPill);
      if (row.updatedAt) tdStatus.append(el('small', relTime(row.updatedAt), 'nx-sub'));

      // Col 2: Customer & Route
      const tdCustomer = el('td');
      const custLine = el('div', undefined, 'nx-cust-line');
      custLine.append(el('strong', row.customerName), el('span', row.kindLabel, `nx-kind nx-kind-${row.kind}`));
      const routeCopy = [
        row.recipientName && row.recipientName !== row.customerName ? `To ${row.recipientName}` : '',
        row.destination ? `→ ${row.destination}` : '',
        row.reference ? `Ref ${row.reference}` : ''
      ]
        .filter(Boolean)
        .join(' · ');
      tdCustomer.append(custLine, el('small', routeCopy || 'Counter record', 'nx-sub'));

      // Col 3: Carrier & Tracking
      const tdCarrier = el('td');
      const carrierLine = el('div', undefined, 'nx-carrier-line');
      if (row.carrier) {
        carrierLine.append(
          el('span', (CARRIER_NAMES[row.carrier] || row.carrier).split(' ')[0], `nx-carrier-badge nx-carrier-${row.carrier}`)
        );
      }
      if (row.service) carrierLine.append(el('span', row.service, 'nx-service'));
      const firstTrack = row.pieces?.[0]?.trackingNumber || '';
      const trackNote = firstTrack
        ? row.pieces.length > 1
          ? `${firstTrack} (+${row.pieces.length - 1})`
          : firstTrack
        : 'No tracking yet';
      tdCarrier.append(carrierLine, el('code', trackNote, 'nx-track-code'));
      if (row.trackingStatusLabel) {
        const tp = el('span', row.trackingStatusLabel, `nx-track-pill nx-track-${row.trackingStatus || 'in_transit'}`);
        if (row.trackingDetail) tp.title = row.trackingDetail;
        tdCarrier.append(tp);
      }

      // Col 4: Boxes & Value
      const tdDetail = el('td');
      const metrics = [
        boxesLabel(row.packageCount),
        row.weightLabel,
        row.shelf ? `Shelf ${row.shelf}` : '',
        row.inStore && row.ageDays !== null ? (row.ageDays === 0 ? 'Today' : `${row.ageDays}d`) : ''
      ]
        .filter(Boolean)
        .join(' · ');
      tdDetail.append(el('span', metrics, 'nx-metrics'));
      if (Number.isSafeInteger(row.priceCents)) {
        tdDetail.append(el('strong', money(row.priceCents), 'nx-price'));
      }

      // Col 5: Next Action
      const tdAction = el('td', undefined, 'nx-action-cell');
      const actionBtn = btn(
        row.nextAction,
        () => runRowAction(row),
        'nx-row-action' + (row.stageGroup === 'action_needed' ? ' is-urgent' : '')
      );
      tdAction.append(actionBtn);

      tr.append(tdStatus, tdCustomer, tdCarrier, tdDetail, tdAction);
      tbody.append(tr);
    }

    pager.replaceChildren();
    if (state.total > 0) {
      const start = state.offset + 1;
      const end = Math.min(state.offset + rows.length, state.total);
      pager.append(el('span', `Showing ${start}–${end} of ${state.total} records`, 'nx-pager-info'));
      const navBtns = el('div', undefined, 'nx-pager-btns');
      if (state.offset > 0) {
        navBtns.append(
          btn('Previous', () => {
            offset = Math.max(0, offset - 60);
            void refresh();
          })
        );
      }
      if (state.hasMore) {
        navBtns.append(
          btn('Next', () => {
            offset += 60;
            void refresh();
          })
        );
      }
      if (navBtns.childElementCount) pager.append(navBtns);
    }
  }

  function renderInspector() {
    inspector.replaceChildren();
    const row = (state?.records || []).find(r => r.key === selectedKey);
    if (!row) {
      const blank = el('div', undefined, 'nx-inspector-empty');
      blank.append(
        icon('parcels', 36),
        el('strong', 'Select a shipment'),
        el('p', 'Click any row in the table to inspect its tracking numbers, fulfillment timeline, and direct next steps.')
      );
      inspector.append(blank);
      return;
    }

    const top = el('div', undefined, 'nx-ins-head');
    const tags = el('div', undefined, 'nx-ins-tags');
    tags.append(
      el('span', row.stageLabel, `nx-stage-pill nx-group-${row.stageGroup}`),
      el('span', row.kindLabel, `nx-kind nx-kind-${row.kind}`)
    );
    if (row.carrier) {
      tags.append(el('span', CARRIER_NAMES[row.carrier] || row.carrier, `nx-carrier-badge nx-carrier-${row.carrier}`));
    }
    if (row.trackingStatusLabel) {
      tags.append(el('span', row.trackingStatusLabel, `nx-track-pill nx-track-${row.trackingStatus || 'in_transit'}`));
    }
    top.append(tags, el('h3', row.customerName));
    if (row.destination || row.recipientName) {
      top.append(
        el(
          'p',
          [row.recipientName && row.recipientName !== row.customerName ? `To ${row.recipientName}` : '', row.destination]
            .filter(Boolean)
            .join(' · '),
          'nx-ins-route'
        )
      );
    }

    // Timeline
    const timeline = el('ol', undefined, 'nx-timeline');
    timeline.setAttribute('aria-label', 'Fulfillment progress');
    let firstPendingFound = false;
    for (const step of row.timeline || []) {
      const li = el('li');
      if (step.done) li.classList.add('is-done');
      else if (!firstPendingFound) {
        firstPendingFound = true;
        li.classList.add('is-next');
      }
      li.append(el('i', '', 'nx-dot'), el('span', step.label));
      timeline.append(li);
    }

    // Next Action Callout Card
    const callout = el('section', undefined, `nx-callout nx-callout-${row.stageGroup}`);
    const guidance =
      row.issueNote ||
      (row.stageGroup === 'ready_pickup'
        ? `Staged and ready for ${CARRIER_NAMES[row.carrier] || 'carrier'} driver collection.`
        : row.stageGroup === 'customer_pickup'
          ? `Held on ${row.shelf ? 'shelf ' + row.shelf : 'store shelf'} for customer pickup.`
          : 'Completed record. Open the original record for receipts or carrier tracking.');
    callout.append(
      el('span', row.stageGroup === 'action_needed' ? 'ACTION NEEDED' : 'NEXT STEP', 'nx-callout-kicker'),
      el('p', guidance)
    );
    const primaryAct = btn(row.nextAction, () => runRowAction(row), 'nx-btn nx-primary nx-full');
    callout.append(primaryAct);

    // Tracking Numbers
    const trackSection = el('section', undefined, 'nx-ins-section');
    trackSection.append(el('h4', `Tracking & Boxes (${boxesLabel(row.packageCount)})`));
    const trackList = el('ul', undefined, 'nx-track-list');
    const pieces = row.pieces?.length ? row.pieces : [{ sequenceNumber: 1, trackingNumber: '' }];
    for (const p of pieces) {
      const li = el('li');
      const left = el('div');
      left.append(el('span', `Box ${p.sequenceNumber}`, 'nx-box-num'), el('code', p.trackingNumber || 'Not assigned yet'));
      li.append(left);
      if (p.trackingNumber) {
        const cp = btn('Copy', () => copyText(p.trackingNumber, `Box ${p.sequenceNumber} tracking`), 'nx-mini-btn');
        cp.prepend(icon('copy', 15));
        li.append(cp);
      }
      trackList.append(li);
    }
    trackSection.append(trackList);

    // Metadata Facts
    const facts = el('dl', undefined, 'nx-facts');
    const addFact = (k, v) => {
      if (!v) return;
      const item = el('div');
      item.append(el('dt', k), el('dd', v));
      facts.append(item);
    };
    addFact('Service', row.service);
    if (row.trackingStatusLabel) {
      addFact('Carrier tracking', [row.trackingStatusLabel, row.trackingDetail].filter(Boolean).join(' — '));
    }
    if (row.trackingObservedAt) {
      addFact('Last carrier scan', new Date(row.trackingObservedAt).toLocaleString());
    }
    addFact('Weight', row.weightLabel);
    if (Number.isSafeInteger(row.priceCents)) addFact('Customer total', money(row.priceCents));
    addFact('Shelf', row.shelf);
    addFact('Reference', row.reference);
    if (row.inStore && row.ageDays !== null) addFact('Time in store', row.ageDays === 0 ? 'Received today' : `${row.ageDays} days`);
    if (row.handledBy) addFact('Handled by', row.handledBy);
    if (row.updatedAt) addFact('Updated', new Date(row.updatedAt).toLocaleString());

    // Secondary Actions
    const secActions = el('div', undefined, 'nx-ins-actions');
    if (row.source === 'operations' && openIntake) {
      secActions.append(
        btn('Open package record', () => {
          dialog.close();
          openIntake(row.sourceId);
        })
      );
    }
    if (row.shipmentId && openShipment) {
      secActions.append(
        btn('Labels & carrier tracking', () => {
          dialog.close();
          openShipment(row.shipmentId);
        })
      );
    }
    if (row.shipmentId && repeatShipment) {
      const againBtn = btn('Ship Again (Clone)', () => {
        dialog.close();
        repeatShipment(row.shipmentId);
      });
      againBtn.dataset.hubRepeat = row.shipmentId;
      secActions.append(againBtn);
    }
    if (row.source === 'mail-services' && openMail) {
      secActions.append(
        btn('Open customer pickup', () => {
          dialog.close();
          openMail({ packageId: row.sourceId });
        })
      );
    }
    if (openDropoffs && row.stageGroup !== 'completed') {
      secActions.append(
        btn('Batch drop-off', () => {
          dialog.close();
          openDropoffs();
        })
      );
    }
    if (openClaims && (row.pieces?.[0]?.trackingNumber || row.shipmentId)) {
      secActions.append(
        btn('File carrier claim', () => {
          dialog.close();
          openClaims({
            prefill: {
              carrier: row.carrier || 'ups',
              trackingNumber: row.pieces?.[0]?.trackingNumber || '',
              customerName: row.customerName || '',
              shipmentId: row.shipmentId || undefined,
              claimAmountCents: Number.isSafeInteger(row.priceCents) ? row.priceCents : 0
            }
          });
        })
      );
    }

    inspector.append(top, timeline, callout, trackSection, facts);
    if (secActions.childElementCount) inspector.append(secActions);
  }

  function render() {
    if (!state) return;
    renderKpis();
    renderTabsAndPills();
    renderTable();
    renderInspector();
  }

  searchInput.addEventListener('input', () => {
    manifestSequence++;
    setDropoff(null);
    clearTimeout(searchTimer);
    offset = 0;
    searchTimer = setTimeout(() => void refresh(), 180);
  });
  kindSelect.addEventListener('change', () => {
    kind = kindSelect.value;
    offset = 0;
    void refresh();
  });

  for (const ev of ['shipsimple:shared-update', 'shipsimple:sale-paid', 'shipsimple:job-saved']) {
    document.addEventListener(ev, () => {
      if (dialog.open && !signedOut()) void refresh();
    });
  }
  for (const ev of ['shipsimple:state', 'shipsimple:staff', 'shipsimple:staff-entry']) {
    document.addEventListener(ev, () => {
      syncAccess();
      if (dialog.open && !viewCurrent()) {
        clearPrivate();
        dialog.close();
      }
    });
  }

  dialog.addEventListener('close', () => {
    if (!dialog.open) clearPrivate();
  });

  async function open(options = {}) {
    if (signedOut()) return false;
    viewIdentity = privateViewIdentity(context());
    if (!privateViewCurrent(context(), viewIdentity, {capability: 'counter'})) return false;
    if (options.stageGroup) stageGroup = options.stageGroup;
    if (options.carrier !== undefined) carrier = options.carrier;
    if (options.kind !== undefined) kind = options.kind;
    if (options.query !== undefined) searchInput.value = options.query;
    kindSelect.value = kind;
    setDropoff(options.dropoff);
    offset = 0;
    if (!dialog.open) dialog.showModal();
    if (options.query) searchInput.select();
    else title.focus({ preventScroll: true });
    const loaded = await refresh({ keepSelection: false });
    if (loaded && options.manifest) await openManifest();
    return loaded;
  }

  instance = { open, refresh, close: () => dialog.close(), dialog };
  return instance;
}
