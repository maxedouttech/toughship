import {saveCsv} from './local-file-download.mjs';
import {icon} from './counter-icons.mjs';
import {privateViewCurrent,privateViewIdentity} from './private-view-scope.mjs';

const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
};
const svgEl = (tag, attrs = {}) => {
  const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
};
const money = cents => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format((Number.isSafeInteger(cents) ? cents : 0) / 100);

let instance;
export const openStoreAnalytics = () => instance?.open();

export function initStoreAnalyticsUI({ api, getContext = () => ({}), onUnlock, announce } = {}) {
  if (instance) return instance;
  if (typeof api !== 'function') throw Error('Store Analytics requires API access.');

  if (!document.getElementById('store-analytics-style')) {
    const link = el('link');
    link.id = 'store-analytics-style';
    link.rel = 'stylesheet';
    link.href = new URL('./store-analytics-ui.css', import.meta.url).href;
    document.head.append(link);
  }

  const dialog = el('dialog', undefined, 'sa-dialog');
  dialog.id = 'store-analytics-dialog';
  dialog.setAttribute('aria-labelledby', 'sa-title');

  const header = el('header', undefined, 'sa-header');
  const brand = el('div', undefined, 'sa-brand');
  const badge = el('span', undefined, 'sa-badge');
  badge.append(icon('chart', 22));
  const headingCopy = el('div');
  const title = el('h2', 'Store Analytics Dashboard');
  title.id = 'sa-title';
  title.tabIndex = -1;
  headingCopy.append(title, el('p', 'Revenue trends, carrier volume share, and counter peak-hour heatmap.', 'sa-sub'));
  brand.append(badge, headingCopy);

  const controls = el('div', undefined, 'sa-head-controls');
  const rangeGroup = el('div', undefined, 'sa-range-pills');
  let selectedDays = 30;
  const rangeBtns = [];
  for (const d of [7, 14, 30, 90]) {
    const b = el('button', `${d}d`, 'sa-range-pill');
    b.type = 'button';
    b.dataset.days = String(d);
    b.addEventListener('click', () => {
      selectedDays = d;
      syncRangePills();
      void load();
    });
    rangeBtns.push(b);
    rangeGroup.append(b);
  }

  const exportBtn = el('button', 'Export CSV', 'secondary-button sa-btn');
  exportBtn.type = 'button';
  exportBtn.addEventListener('click', () => void downloadCsv());
  const closeBtn = el('button', 'Back to counter', 'secondary-button sa-btn');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', () => dialog.close());
  controls.append(rangeGroup, exportBtn, closeBtn);
  header.append(brand, controls);

  const body = el('div', undefined, 'sa-body');
  const statusEl = el('p', '', 'sa-status');
  statusEl.hidden = true;
  const content = el('div', undefined, 'sa-content');
  body.append(statusEl, content);
  dialog.append(header, body);
  document.body.append(dialog);

  let view = null;
  let reportSequence = 0;
  const state = () => getContext()?.state;
  const ownerAccess = {owner: true};
  function current(scope) {
    return dialog.open && scope === view && document.body.dataset.staffEntryRequired !== 'true' &&
      privateViewCurrent(state(), scope?.identity, ownerAccess);
  }

  function syncRangePills() {
    for (const b of rangeBtns) {
      b.setAttribute('aria-pressed', String(Number(b.dataset.days) === selectedDays));
    }
  }
  syncRangePills();

  function setStatus(msg, isError = false) {
    statusEl.textContent = msg || '';
    statusEl.hidden = !msg;
    statusEl.classList.toggle('is-error', isError);
  }

  async function downloadCsv() {
    const scope = view;
    const request = reportSequence;
    const sameReport = () => request === reportSequence && current(scope);
    if (exportBtn.disabled || !sameReport()) return;
    exportBtn.disabled = true;
    try {
      const data = await api(`/api/reports/analytics?days=${selectedDays}&format=csv`, undefined, 'GET');
      if (!sameReport()) return;
      saveCsv(data.filename || 'shipsimple-analytics.csv', data.csv);
      announce?.('Exported Store Analytics CSV.');
    } catch (error) {
      if (!sameReport()) return;
      setStatus(error.message || 'Could not export analytics CSV.', true);
    } finally {
      if (sameReport()) exportBtn.disabled = false;
    }
  }

  function renderRevenueChart(dailyTrend = []) {
    const card = el('section', undefined, 'sa-card sa-chart-card');
    card.append(el('h3', `Daily Net Revenue (${selectedDays}-day trend)`));
    if (!dailyTrend.length) {
      card.append(el('p', 'No revenue data recorded yet.', 'sa-empty'));
      return card;
    }

    const maxRev = Math.max(100, ...dailyTrend.map(d => Math.max(0, d.netRevenueCents)));
    const width = 720, height = 210, padL = 56, padR = 12, padT = 16, padB = 28;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const svg = svgEl('svg', { viewBox: `0 0 ${width} ${height}`, class: 'sa-svg-chart', role: 'img', 'aria-label': 'Daily net revenue bar chart' });

    // 3 horizontal gridlines
    for (const frac of [0, 0.5, 1]) {
      const y = padT + plotH * (1 - frac);
      svg.append(svgEl('line', { x1: padL, y1: y, x2: width - padR, y2: y, class: 'sa-grid-line' }));
      const lbl = svgEl('text', { x: padL - 8, y: y + 4, 'text-anchor': 'end', class: 'sa-axis-text' });
      lbl.textContent = money(Math.round(maxRev * frac)).replace(/\.00$/, '');
      svg.append(lbl);
    }

    const step = plotW / dailyTrend.length;
    const barW = Math.max(4, Math.min(28, step * 0.68));
    const labelEvery = dailyTrend.length > 30 ? 10 : dailyTrend.length > 14 ? 5 : 2;

    dailyTrend.forEach((day, idx) => {
      const rev = Math.max(0, day.netRevenueCents);
      const h = (rev / maxRev) * plotH;
      const x = padL + idx * step + (step - barW) / 2;
      const y = padT + plotH - h;
      const rect = svgEl('rect', { x: x.toFixed(1), y: y.toFixed(1), width: barW.toFixed(1), height: Math.max(2, h).toFixed(1), rx: 3, class: 'sa-bar' });
      const titleNode = svgEl('title');
      titleNode.textContent = `${day.shortLabel}: ${money(day.netRevenueCents)} (${day.salesCount} sales · ${day.packages} pkgs)`;
      rect.append(titleNode);
      svg.append(rect);

      if (idx % labelEvery === 0 || idx === dailyTrend.length - 1) {
        const xl = svgEl('text', { x: (x + barW / 2).toFixed(1), y: height - 8, 'text-anchor': 'middle', class: 'sa-axis-text' });
        xl.textContent = day.shortLabel;
        svg.append(xl);
      }
    });

    card.append(svg);
    return card;
  }

  function renderCarrierMix(carrierMix = []) {
    const card = el('section', undefined, 'sa-card');
    card.append(el('h3', 'Carrier Package Share'));
    const list = el('div', undefined, 'sa-carrier-list');
    for (const c of carrierMix) {
      const row = el('div', undefined, 'sa-carrier-row');
      const top = el('div', undefined, 'sa-carrier-top');
      top.append(el('strong', c.carrierName), el('span', `${c.packages} pkgs (${c.sharePct}%)`));
      const track = el('div', undefined, 'sa-bar-track');
      const fill = el('div', undefined, `sa-bar-fill sa-carrier-${c.carrier}`);
      fill.style.width = `${Math.max(c.packages > 0 ? 4 : 0, c.sharePct)}%`;
      track.append(fill);
      row.append(top, track);
      list.append(row);
    }
    card.append(list);
    return card;
  }

  function renderPeakHours(hourly = []) {
    const card = el('section', undefined, 'sa-card');
    card.append(el('h3', 'Counter Peak Hours (7 AM – 7 PM)'));
    const grid = el('div', undefined, 'sa-heat-grid');
    for (const h of hourly) {
      const cell = el('div', undefined, 'sa-heat-cell');
      const level = h.events === 0 ? 0 : h.intensity >= 0.75 ? 4 : h.intensity >= 0.5 ? 3 : h.intensity >= 0.25 ? 2 : 1;
      cell.dataset.level = String(level);
      cell.title = `${h.label}: ${h.events} counter actions · ${money(h.revenueCents)}`;
      cell.append(el('span', h.label.replace(' ', ''), 'sa-heat-hr'), el('strong', String(h.events)));
      grid.append(cell);
    }
    card.append(grid, el('p', 'Combines register checkouts and package intakes by local store hour for staff scheduling.', 'sa-hint'));
    return card;
  }

  function renderCategories(categoryMix = []) {
    const card = el('section', undefined, 'sa-card');
    card.append(el('h3', 'Top Revenue Categories'));
    if (!categoryMix.length) {
      card.append(el('p', 'No categorized sales in this period.', 'sa-empty'));
      return card;
    }
    const ul = el('ul', undefined, 'sa-cat-list');
    for (const c of categoryMix) {
      const li = el('li');
      const rawCat = String(c.category || 'Other');
      const niceCat = rawCat.charAt(0).toUpperCase() + rawCat.slice(1).replace(/[_-]+/g, ' ');
      li.append(el('span', niceCat), el('strong', money(c.cents)));
      ul.append(li);
    }
    card.append(ul);
    return card;
  }

  function render(data) {
    content.replaceChildren();
    const s = data.summary;
    const kpiRow = el('section', undefined, 'sa-kpis');
    for (const k of [
      { label: 'Net Revenue', val: money(s.netRevenueCents), sub: `${s.saleCount} sales · Avg ${money(s.avgTicketCents)}` },
      { label: 'Total Packages', val: String(s.totalPackages), sub: `${s.outboundPackages} outbound · ${s.dropoffPackages} drop-off · ${s.returnPackages} return` },
      { label: 'Busiest Hour', val: s.peakHourLabel, sub: `${data.filters.from} to ${data.filters.to}` },
      { label: 'Active Mailboxes', val: String(s.activeMailboxes), sub: `Store time zone: ${data.timeZone}` }
    ]) {
      const card = el('div', undefined, 'sa-kpi');
      card.append(el('span', k.label, 'sa-kpi-label'), el('strong', k.val, 'sa-kpi-val'), el('small', k.sub, 'sa-kpi-sub'));
      kpiRow.append(card);
    }

    const rowMid = el('div', undefined, 'sa-grid-main');
    rowMid.append(renderRevenueChart(data.dailyTrend), renderCarrierMix(data.carrierMix));

    const rowBot = el('div', undefined, 'sa-grid-bottom');
    rowBot.append(renderPeakHours(data.hourlyHeatmap), renderCategories(data.categoryMix));

    content.append(kpiRow, rowMid, rowBot);
  }

  function promptOwnerUnlock() {
    if (!onUnlock) return;
    const managerDialog = document.getElementById('manager-dialog');
    const cleanup = () => {
      document.removeEventListener('shipsimple:manager', onManagerChanged);
      managerDialog?.removeEventListener('close', cleanup);
    };
    const onManagerChanged = () => {
      if (!getContext?.()?.state?.manager?.unlocked) return;
      cleanup();
      if (managerDialog?.open) managerDialog.close();
      queueMicrotask(() => void open());
    };
    document.addEventListener('shipsimple:manager', onManagerChanged);
    managerDialog?.addEventListener('close', cleanup);
    dialog.close();
    onUnlock();
  }

  async function load() {
    if (!dialog.open) return;
    const scope = view;
    const request = ++reportSequence;
    exportBtn.disabled = true;
    content.replaceChildren();
    if (!current(scope)) {
      setStatus('Unlock Store settings with the owner PIN to view Sales & Store Reports.', false);
      if (onUnlock) {
        const btn = el('button', 'Unlock with owner PIN', 'primary-button');
        btn.type = 'button';
        btn.addEventListener('click', promptOwnerUnlock);
        content.append(btn);
      }
      return;
    }
    setStatus('Loading live store analytics…');
    try {
      const data = await api(`/api/reports/analytics?days=${selectedDays}`, undefined, 'GET');
      if (!current(scope) || request !== reportSequence) return;
      setStatus('');
      render(data);
      exportBtn.disabled = false;
    } catch (error) {
      if (!current(scope) || request !== reportSequence) return;
      if (error.status === 401 || error.status === 403) {
        setStatus('Unlock Store settings with the owner PIN to view Store Analytics.', true);
        content.replaceChildren();
        if (onUnlock) {
          const btn = el('button', 'Unlock with owner PIN', 'primary-button');
          btn.type = 'button';
          btn.addEventListener('click', promptOwnerUnlock);
          content.append(btn);
        }
      } else {
        setStatus(error.message || 'Could not load analytics right now.', true);
      }
    }
  }

  for (const ev of ['shipsimple:state', 'shipsimple:staff', 'shipsimple:staff-entry']) {
    document.addEventListener(ev, () => {
      const next = privateViewIdentity(state());
      if (dialog.open && (view?.identity !== next || document.body.dataset.staffEntryRequired === 'true')) {
        dialog.close();
      }
    });
  }

  async function open() {
    view = {identity: privateViewIdentity(state())};
    if (!dialog.open) dialog.showModal();
    title.focus({ preventScroll: true });
    await load();
    return true;
  }

  instance = { open, close: () => dialog.close(), dialog };
  return instance;
}
