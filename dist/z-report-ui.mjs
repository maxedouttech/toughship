import {icon} from './counter-icons.mjs';
import {CASH_DENOMINATIONS, calculateDrawerCount, loadZReport} from './z-report-core.mjs';
import {privateViewCurrent, privateViewIdentity} from './private-view-scope.mjs';

const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
};
const money = cents => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format((Number.isSafeInteger(cents) ? cents : 0) / 100);
const signedMoney = cents => (cents > 0 ? '+' : '') + money(cents);

let instance;
export const openZReport = () => instance?.open();

export function initZReportUI({ api, getContext = () => ({}), announce } = {}) {
  if (instance) return instance;

  if (!document.getElementById('z-report-style')) {
    const link = el('link');
    link.id = 'z-report-style';
    link.rel = 'stylesheet';
    link.href = new URL('./z-report-ui.css', import.meta.url).href;
    document.head.append(link);
  }

  const moreContent = document.querySelector('#fast-more-tools .fast-more-content');
  if (moreContent && !document.getElementById('station-z-report')) {
    const toolBtn = el('button', undefined, 'station-nav-button cs-tool-button');
    toolBtn.type = 'button';
    toolBtn.id = 'station-z-report';
    toolBtn.title = 'Count down the cash drawer by bills & coins, check over/short variance, and print an End-of-Shift Z-Report (Alt+7).';
    toolBtn.append(icon('register', 22), el('span', 'End-of-shift Z-report'));
    toolBtn.addEventListener('click', () => {
      document.getElementById('fast-more-tools')?.removeAttribute('open');
      void open();
    });
    moreContent.append(toolBtn);
  }

  const dialog = el('dialog', undefined, 'zr-dialog');
  dialog.id = 'z-report-dialog';
  dialog.setAttribute('aria-labelledby', 'zr-title');

  const header = el('header', undefined, 'zr-header no-print');
  const brand = el('div', undefined, 'zr-brand');
  const badge = el('span', undefined, 'zr-badge');
  badge.append(icon('register', 22));
  const titleWrap = el('div');
  const title = el('h2', 'End-of-Shift Z-Report & Drawer Counter');
  title.id = 'zr-title';
  title.tabIndex = -1;
  titleWrap.append(title, el('p', 'Review today’s payments on this register. Count this drawer separately for the shift.', 'zr-sub'));
  brand.append(badge, titleWrap);

  const actions = el('div', undefined, 'zr-actions');
  const paperSel = el('select', undefined, 'zr-paper-sel');
  paperSel.setAttribute('aria-label', 'Z-Report paper size');
  paperSel.append(new Option('Letter (8.5 × 11")', 'letter'), new Option('Thermal receipt (80mm)', 'thermal'));
  const resetBtn = el('button', 'Clear count', 'secondary-button');
  resetBtn.type = 'button';
  const printBtn = el('button', 'Print Z-Report', 'primary-button');
  printBtn.type = 'button';
  const closeBtn = el('button', 'Back to counter', 'secondary-button');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', requestClose);
  actions.append(paperSel, resetBtn, printBtn, closeBtn);
  header.append(brand, actions);

  const workspace = el('div', undefined, 'zr-workspace');
  const counterPane = el('div', undefined, 'zr-counter-pane no-print');
  const sheetPane = el('div', undefined, 'zr-sheet-pane');

  const floatRow = el('div', undefined, 'zr-float-row');
  const floatWrap = el('label', undefined, 'zr-field');
  const floatIn = el('input');
  floatIn.readOnly = true;
  floatWrap.append(el('span', 'Starting cash'), floatIn);

  const noteWrap = el('label', undefined, 'zr-field');
  const noteIn = el('input');
  noteIn.maxLength = 160;
  noteIn.placeholder = 'Optional note';
  noteWrap.append(el('span', 'Shift note'), noteIn);
  floatRow.append(floatWrap, noteWrap);

  const denomGrid = el('div', undefined, 'zr-denom-grid');
  const denomInputs = new Map();
  const denomTotals = new Map();

  for (const d of CASH_DENOMINATIONS) {
    const card = el('label', undefined, 'zr-denom-row');
    const inp = el('input');
    inp.type = 'number';
    inp.min = '0';
    inp.max = '100000';
    inp.step = '1';
    inp.placeholder = '0';
    inp.inputMode = 'numeric';
    const sub = el('span', '$0.00', 'zr-denom-sub');
    denomInputs.set(d.key, inp);
    denomTotals.set(d.key, sub);
    card.append(el('span', d.label, 'zr-denom-lbl'), inp, sub);
    denomGrid.append(card);
  }

  const countHint = el('p', '', 'zr-count-hint');
  countHint.setAttribute('role', 'status');
  counterPane.append(el('h3', 'Cash in this drawer'), floatRow, countHint, denomGrid);

  const sheet = el('div', undefined, 'zr-sheet');
  sheetPane.append(sheet);
  workspace.append(counterPane, sheetPane);
  const guard = el('section', undefined, 'zr-discard no-print');
  const guardTitle = el('h3', 'Discard this cash count?');
  guardTitle.id = 'zr-discard-title';
  guard.setAttribute('role', 'alertdialog');
  guard.setAttribute('aria-labelledby', guardTitle.id);
  const keep = el('button', 'Keep counting', 'primary-button');
  const discard = el('button', 'Discard count', 'secondary-button');
  keep.type = discard.type = 'button';
  guard.append(guardTitle, el('p', 'The quantities and shift note entered here will be cleared. Saved drawer records will stay unchanged.'), keep, discard);
  guard.hidden = true;
  dialog.append(header, guard, workspace);
  document.body.append(dialog);

  let snapshot;
  let identity;
  let generation = 0;

  function currentCounts() {
    const out = {};
    for (const [k, inp] of denomInputs) out[k] = Number(inp.value) || 0;
    return out;
  }

  function render() {
    const {sales, drawer} = snapshot || {};
    const active = drawer?.status === 'open';
    const closed = drawer?.status === 'closed';
    const inputs = [...denomInputs.values()];
    const invalid = inputs.some(input => !input.validity.valid);
    const counted = closed || (!invalid && inputs.some(input => input.value !== ''));
    const calc = calculateDrawerCount({...drawer, counts: currentCounts()});
    floatIn.value = active || closed ? money(drawer.openingFloatCents) : '—';
    printBtn.disabled = !snapshot || invalid || (!sales && !counted);
    resetBtn.disabled = closed;
    denomGrid.hidden = closed;
    const hint = closed ? 'The saved closing count is shown on the report.'
      : invalid ? 'Enter a whole number from 0 to 100,000 for each bill or coin.'
      : 'Enter the number of each bill and coin. For an empty drawer, enter 0 in one box.';
    if (hint !== countHint.textContent) countHint.textContent = hint;

    for (const line of calc.lines) {
      const subEl = denomTotals.get(line.key);
      if (subEl) subEl.textContent = money(line.subtotalCents);
    }

    sheet.replaceChildren();
    const state = getContext()?.state || {};
    const storeName = state.settings?.businessName || 'ToughShip Counter';
    const staffName = state.staff?.current?.name || 'Counter staff';
    const stationName = state.station?.name || state.register?.station?.name || 'This register';

    const docHead = el('header', undefined, 'zr-doc-head');
    docHead.append(
      el('p', storeName, 'zr-doc-store'),
      el('h3', 'END-OF-SHIFT Z-REPORT'),
      el('p', `${new Date().toLocaleString()} · ${stationName} · ${staffName}`, 'zr-doc-meta')
    );
    sheet.append(docHead);

    if (!snapshot) {
      sheet.append(el('p', 'Checking this register’s sales and cash drawer…', 'zr-notice'));
      return;
    }
    if (sales) {
      const s = sales.summary;
      const salesSec = el('section', undefined, 'zr-sec');
      salesSec.append(el('h4', 'Today’s Register Totals'));
      const dl = el('dl', undefined, 'zr-dl');
      const addLine = (k, v, cls = '') => { const r = el('div', undefined, cls); r.append(el('dt', k), el('dd', v)); dl.append(r); };
      addLine('Net sales (after refunds)', money(s.netSalesCents));
      addLine('Sales tax collected', money(s.netTaxCents));
      addLine('Total collected (after refunds)', money(s.netCollectedCents), 'zr-strong');
      for (const p of sales.rows) addLine(p.method[0].toUpperCase() + p.method.slice(1), money(p.netCollectedCents));
      salesSec.append(dl);
      sheet.append(salesSec);
    } else sheet.append(el('p', 'Sales totals unavailable. Reopen the report or ask a supervisor to check access.', 'zr-notice'));

    const drawerSec = el('section', undefined, 'zr-sec');
    drawerSec.append(el('h4', closed ? 'Most recent drawer closed today' : active ? 'Open drawer shift' : 'Cash count only'));
    const dl2 = el('dl', undefined, 'zr-dl');
    const add2 = (k, v, cls = '') => { const r = el('div', undefined, cls); r.append(el('dt', k), el('dd', v)); dl2.append(r); };
    if (active || closed) {
      add2('Starting cash', money(calc.openingFloatCents));
      add2('Cash sales less cash refunds', money(calc.netCashSalesCents));
      add2('Cash added less cash removed', signedMoney(drawer.netMovementCents));
      add2('Expected cash in drawer', money(calc.expectedDrawerCents), 'zr-strong');
    } else {
      drawerSec.append(el('p', drawer ? 'No open drawer shift. Check earlier counts in Cash Drawer.'
        : 'Drawer totals unavailable. Reopen the report or ask a supervisor to check access.', 'zr-notice'));
    }
    add2(closed ? 'Saved closing count' : 'Cash counted', counted ? money(calc.totalCountedCents)
      : invalid ? 'Check quantities' : 'Not counted', 'zr-strong');
    if (counted && (active || closed)) {
      const varText = calc.varianceStatus === 'balanced'
        ? 'Balanced ($0.00)'
        : `${calc.varianceStatus === 'over' ? 'OVER' : 'SHORT'} ${signedMoney(calc.varianceCents)}`;
      add2('Drawer variance', varText, `zr-var zr-var-${calc.varianceStatus}`);
      if (active) add2('Cash above starting amount', money(calc.depositToSafeCents), 'zr-deposit');
    }
    drawerSec.append(dl2);

    const nonZero = calc.lines.filter(l => l.qty > 0);
    if (!closed && !invalid && nonZero.length) {
      const denomTbl = el('table', undefined, 'zr-denom-table');
      const dth = el('thead');
      const dhr = el('tr');
      for (const h of ['Denomination', 'Qty', 'Subtotal']) dhr.append(el('th', h));
      dth.append(dhr);
      const dtb = el('tbody');
      for (const l of nonZero) {
        const tr = el('tr');
        tr.append(el('td', l.label), el('td', String(l.qty), 'zr-num'), el('td', money(l.subtotalCents), 'zr-num'));
        dtb.append(tr);
      }
      denomTbl.append(dth, dtb);
      drawerSec.append(denomTbl);
    }
    if (noteIn.value.trim()) {
      drawerSec.append(el('p', `Shift Note: ${noteIn.value.trim()}`, 'zr-breakdown'));
    }
    sheet.append(drawerSec);

    const signoff = el('div', undefined, 'zr-signoff');
    signoff.append(
      el('div', 'Cashier Signature: ________________________'),
      el('div', 'Manager / Witness: _______________________')
    );
    sheet.append(signoff);
  }

  for (const inp of [noteIn, ...denomInputs.values()]) {
    inp.addEventListener('input', render);
  }
  function clearCount() {
    for (const inp of denomInputs.values()) inp.value = '';
    noteIn.value = '';
  }
  let pendingDiscard = null;
  function hideGuard() {
    pendingDiscard = null;
    guard.hidden = true;
    header.inert = workspace.inert = false;
  }
  function confirmDiscard(action) {
    if (!current() || pendingDiscard) return;
    const entered = input => input.value !== '' || input.validity.badInput;
    if (!noteIn.value.trim() && ![...denomInputs.values()].some(entered)) return action();
    pendingDiscard = {action, focus: document.activeElement};
    header.inert = workspace.inert = true;
    guard.hidden = false;
    keep.focus();
  }
  function requestClose() {
    confirmDiscard(() => dialog.close());
  }
  function keepCounting() {
    const focus = pendingDiscard?.focus;
    hideGuard();
    (focus?.isConnected && dialog.contains(focus) ? focus : noteIn).focus();
  }
  keep.addEventListener('click', keepCounting);
  discard.addEventListener('click', () => {
    if (!current() || !pendingDiscard) return;
    const {action} = pendingDiscard;
    hideGuard();
    action();
  });
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    if (!current()) return;
    if (pendingDiscard) keepCounting();
    else requestClose();
  });
  dialog.addEventListener('shipsimple:request-back', event => {
    event.preventDefault();
    confirmDiscard(event.detail.confirm);
  });
  resetBtn.addEventListener('click', () => confirmDiscard(() => {
    clearCount();
    render();
    resetBtn.focus();
    announce?.('Cleared cash drawer counts.');
  }));
  printBtn.addEventListener('click', () => {
    if (!current()) return;
    document.body.dataset.printingZreport = 'true';
    document.body.dataset.zreportPaper = paperSel.value;
    const cleanup = () => {
      delete document.body.dataset.printingZreport;
      delete document.body.dataset.zreportPaper;
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 2500);
  });

  function current() {
    if (!dialog.open || document.body.dataset.staffEntryRequired === 'true' || !privateViewCurrent(getContext()?.state, identity)) {
      dialog.close();
      return false;
    }
    return true;
  }
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    generation++;
    hideGuard();
    clearCount();
    snapshot = null;
    floatIn.value = '';
    sheet.replaceChildren();
    for (const sub of denomTotals.values()) sub.textContent = '';
  });
  for (const event of ['shipsimple:manager', 'shipsimple:state', 'shipsimple:staff', 'shipsimple:staff-entry']) {
    document.addEventListener(event, () => { if (dialog.open) current(); });
  }

  async function open() {
    if (dialog.open) return current();
    const version = ++generation;
    const state = getContext()?.state;
    const station = state?.station || state?.register?.station;
    identity = privateViewIdentity(state);
    hideGuard();
    clearCount();
    snapshot = null;
    dialog.showModal();
    render();
    title.focus({ preventScroll: true });
    const next = await loadZReport(api, station?.id || station?.stationId);
    if (version !== generation || !current()) return false;
    snapshot = next;
    render();
    return true;
  }

  instance = { open, close: requestClose, dialog };
  return instance;
}
