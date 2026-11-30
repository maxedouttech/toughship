import {icon} from './counter-icons.mjs';
import {CASH_DENOMINATIONS, calculateDrawerCount} from './z-report-core.mjs';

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
  titleWrap.append(title, el('p', 'Count bills & coins, compare against today’s recorded cash & card totals, and print a shift closeout slip.', 'zr-sub'));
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
  closeBtn.addEventListener('click', () => dialog.close());
  actions.append(paperSel, resetBtn, printBtn, closeBtn);
  header.append(brand, actions);

  const workspace = el('div', undefined, 'zr-workspace');
  const counterPane = el('div', undefined, 'zr-counter-pane no-print');
  const sheetPane = el('div', undefined, 'zr-sheet-pane');

  const floatRow = el('div', undefined, 'zr-float-row');
  const floatWrap = el('label', undefined, 'zr-field');
  const floatIn = el('input');
  floatIn.type = 'number';
  floatIn.step = '1';
  floatIn.min = '0';
  floatIn.value = '200';
  floatWrap.append(el('span', 'Opening cash float ($)'), floatIn);

  const noteWrap = el('label', undefined, 'zr-field');
  const noteIn = el('input');
  noteIn.maxLength = 160;
  noteIn.placeholder = 'Optional shift closeout note (e.g. Safe drop #2)';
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
    inp.step = '1';
    inp.placeholder = '0';
    inp.inputMode = 'numeric';
    const sub = el('span', '$0.00', 'zr-denom-sub');
    denomInputs.set(d.key, inp);
    denomTotals.set(d.key, sub);
    card.append(el('span', d.label, 'zr-denom-lbl'), inp, sub);
    denomGrid.append(card);
  }

  counterPane.append(el('h3', '1. Register Cash Count'), floatRow, denomGrid);

  const sheet = el('div', undefined, 'zr-sheet');
  sheetPane.append(sheet);
  workspace.append(counterPane, sheetPane);
  dialog.append(header, workspace);
  document.body.append(dialog);

  let salesData = null;
  let paymentRows = [];
  let reportNotice = '';

  function currentCounts() {
    const out = {};
    for (const [k, inp] of denomInputs) out[k] = Number(inp.value) || 0;
    return out;
  }

  function render() {
    const netCashSalesCents = paymentRows
      .filter(r => String(r.method || r.label || '').toLowerCase().includes('cash'))
      .reduce((sum, r) => sum + (Number.isSafeInteger(r.netCents) ? r.netCents : Number.isSafeInteger(r.totalCents) ? r.totalCents : 0), 0);

    const calc = calculateDrawerCount({
      counts: currentCounts(),
      openingFloatCents: Math.round((Number(floatIn.value) || 0) * 100),
      netCashSalesCents
    });

    for (const line of calc.lines) {
      const subEl = denomTotals.get(line.key);
      if (subEl) subEl.textContent = money(line.subtotalCents);
    }

    sheet.replaceChildren();
    const state = getContext()?.state || {};
    const storeName = state.settings?.businessName || 'ShipSimple Counter';
    const staffName = state.staff?.current?.name || 'Counter staff';
    const stationName = state.station?.name || 'Main Register';

    const docHead = el('header', undefined, 'zr-doc-head');
    docHead.append(
      el('p', storeName, 'zr-doc-store'),
      el('h3', 'END-OF-SHIFT Z-REPORT'),
      el('p', `${new Date().toLocaleString()} · ${stationName} · ${staffName}`, 'zr-doc-meta')
    );
    sheet.append(docHead);

    if (reportNotice) {
      sheet.append(el('p', reportNotice, 'zr-notice no-print'));
    }

    if (salesData?.summary) {
      const s = salesData.summary;
      const salesSec = el('section', undefined, 'zr-sec');
      salesSec.append(el('h4', 'Today’s Register Totals'));
      const dl = el('dl', undefined, 'zr-dl');
      const addLine = (k, v, cls = '') => { const r = el('div', undefined, cls); r.append(el('dt', k), el('dd', v)); dl.append(r); };
      addLine('Net sales (after refunds)', money(s.netSalesCents));
      addLine('Sales tax collected', money(s.netTaxCents));
      addLine('Total collected (after refunds)', money(s.netCollectedCents), 'zr-strong');
      for (const p of paymentRows) {
        const amt = Number.isSafeInteger(p.netCents) ? p.netCents : Number.isSafeInteger(p.totalCents) ? p.totalCents : 0;
        addLine(`  ${p.label || p.method || 'Payment'}`, money(amt));
      }
      salesSec.append(dl);
      sheet.append(salesSec);
    }

    const drawerSec = el('section', undefined, 'zr-sec');
    drawerSec.append(el('h4', 'Cash Drawer Reconciliation'));
    const dl2 = el('dl', undefined, 'zr-dl');
    const add2 = (k, v, cls = '') => { const r = el('div', undefined, cls); r.append(el('dt', k), el('dd', v)); dl2.append(r); };
    add2('Opening float', money(calc.openingFloatCents));
    add2('Recorded net cash sales', money(calc.netCashSalesCents));
    add2('Expected cash in drawer', money(calc.expectedDrawerCents), 'zr-strong');
    add2(`Actual counted (${money(calc.billsCents)} bills + ${money(calc.coinsCents)} coins)`, money(calc.totalCountedCents), 'zr-strong');

    const varText = calc.varianceStatus === 'balanced'
      ? 'Balanced ($0.00)'
      : `${calc.varianceStatus === 'over' ? 'OVER' : 'SHORT'} ${signedMoney(calc.varianceCents)}`;
    add2('Drawer variance', varText, `zr-var zr-var-${calc.varianceStatus}`);
    add2('Net cash deposit to safe (keep float)', money(calc.depositToSafeCents), 'zr-deposit');
    drawerSec.append(dl2);

    const nonZero = calc.lines.filter(l => l.qty > 0);
    if (nonZero.length) {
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

  for (const inp of [floatIn, noteIn, ...denomInputs.values()]) {
    inp.addEventListener('input', render);
  }
  resetBtn.addEventListener('click', () => {
    for (const inp of denomInputs.values()) inp.value = '';
    noteIn.value = '';
    render();
    announce?.('Cleared cash drawer counts.');
  });
  printBtn.addEventListener('click', () => {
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

  async function open() {
    salesData = null;
    paymentRows = [];
    reportNotice = '';
    if (!dialog.open) dialog.showModal();
    render();
    if (typeof api === 'function') {
      try {
        const [ov, pay] = await Promise.all([
          api('/api/register/retail-reports?kind=overview', undefined, 'GET'),
          api('/api/register/retail-reports?kind=payments', undefined, 'GET')
        ]);
        salesData = ov;
        paymentRows = Array.isArray(pay?.rows) ? pay.rows : [];
      } catch {
        reportNotice = 'Live register totals require supervisor/owner report access — you can still count and print your cash drawer slip below.';
      }
      render();
    }
    title.focus({ preventScroll: true });
    return true;
  }

  instance = { open, close: () => dialog.close(), dialog };
  return instance;
}
