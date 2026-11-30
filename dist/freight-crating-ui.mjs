import {icon} from './counter-icons.mjs';
import {CRATE_STYLES, calculateFreightAndCrate} from './freight-crating-core.mjs';

const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
};
const money = cents => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format((Number.isSafeInteger(cents) ? cents : 0) / 100);

let instance;
export const openFreightCrating = () => instance?.open();

export function initFreightCratingUI({ getContext = () => ({}), announce } = {}) {
  if (instance) return instance;

  if (!document.getElementById('freight-crating-style')) {
    const link = el('link');
    link.id = 'freight-crating-style';
    link.rel = 'stylesheet';
    link.href = new URL('./freight-crating-ui.css', import.meta.url).href;
    document.head.append(link);
  }

  const moreContent = document.querySelector('#fast-more-tools .fast-more-content');
  if (moreContent && !document.getElementById('station-freight-crating')) {
    const toolBtn = el('button', undefined, 'station-nav-button cs-tool-button');
    toolBtn.type = 'button';
    toolBtn.id = 'station-freight-crating';
    toolBtn.title = 'Calculate NMFC Freight Class by density, custom wood crate materials & labor, and print an LTL work order.';
    toolBtn.append(icon('truck', 22), el('span', 'Freight & custom crating'));
    toolBtn.addEventListener('click', () => {
      document.getElementById('fast-more-tools')?.removeAttribute('open');
      open();
    });
    moreContent.append(toolBtn);
  }

  const dialog = el('dialog', undefined, 'fc-dialog');
  dialog.id = 'freight-crating-dialog';
  dialog.setAttribute('aria-labelledby', 'fc-title');

  const header = el('header', undefined, 'fc-header no-print');
  const brand = el('div', undefined, 'fc-brand');
  const badge = el('span', undefined, 'fc-badge');
  badge.append(icon('truck', 22));
  const titleWrap = el('div');
  const title = el('h2', 'Freight / LTL & Custom Crating Calculator');
  title.id = 'fc-title';
  title.tabIndex = -1;
  titleWrap.append(title, el('p', 'Auto-calculate NMFC density freight class, wood crate lumber/labor, accessorials, and a customer work order.', 'fc-sub'));
  brand.append(badge, titleWrap);

  const actions = el('div', undefined, 'fc-actions');
  const copyBtn = el('button', 'Copy summary', 'secondary-button');
  copyBtn.type = 'button';
  const printBtn = el('button', 'Print work order', 'primary-button');
  printBtn.type = 'button';
  const closeBtn = el('button', 'Back to counter', 'secondary-button');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', () => dialog.close());
  actions.append(copyBtn, printBtn, closeBtn);
  header.append(brand, actions);

  const workspace = el('div', undefined, 'fc-workspace');
  const formPane = el('div', undefined, 'fc-form-pane no-print');
  const previewPane = el('div', undefined, 'fc-preview-pane');

  const mkField = (label, node) => { const w = el('label', undefined, 'fc-field'); w.append(el('span', label), node); return w; };
  const mkNum = (val, step = '1', min = '0') => { const i = el('input'); i.type = 'number'; i.value = String(val); i.step = step; i.min = min; return i; };

  const custIn = el('input'); custIn.placeholder = 'Customer name';
  const itemDescIn = el('input'); itemDescIn.placeholder = 'e.g. Antique oak dresser, industrial pump';
  const destIn = el('input'); destIn.placeholder = 'Destination City, State ZIP';

  const lenIn = mkNum(44, '0.5', '1');
  const widIn = mkNum(30, '0.5', '1');
  const hgtIn = mkNum(34, '0.5', '1');
  const wtIn = mkNum(185, '1', '1');

  const styleSel = el('select');
  for (const st of Object.values(CRATE_STYLES)) styleSel.append(new Option(st.label, st.id));
  styleSel.value = 'economy_crate';

  const laborRateIn = mkNum(85, '5', '0');
  const linehaulIn = mkNum(340, '10', '0');
  const markupIn = mkNum(25, '5', '0');

  const mkCheck = label => {
    const w = el('label', undefined, 'fc-check');
    const cb = el('input'); cb.type = 'checkbox';
    w.append(cb, el('span', label));
    return { w, cb };
  };
  const lgPick = mkCheck('Liftgate pickup (+$95)');
  const lgDel = mkCheck('Liftgate delivery (+$95)');
  const resDel = mkCheck('Residential delivery (+$110)');
  const inDel = mkCheck('Inside delivery (+$125)');

  const dimsGrid = el('div', undefined, 'fc-grid4');
  dimsGrid.append(mkField('Item L (in)', lenIn), mkField('Item W (in)', widIn), mkField('Item H (in)', hgtIn), mkField('Item Wt (lb)', wtIn));

  const rateGrid = el('div', undefined, 'fc-grid3');
  rateGrid.append(mkField('Shop labor ($/hr)', laborRateIn), mkField('Carrier LTL quote ($)', linehaulIn), mkField('Freight markup (%)', markupIn));

  const checkGrid = el('div', undefined, 'fc-checks');
  checkGrid.append(lgPick.w, lgDel.w, resDel.w, inDel.w);

  formPane.append(
    el('h3', '1. Job & Item Dimensions'),
    mkField('Customer name', custIn),
    mkField('Item description', itemDescIn),
    mkField('Destination', destIn),
    dimsGrid,
    el('h3', '2. Crating & LTL Pricing'),
    mkField('Build style', styleSel),
    rateGrid,
    checkGrid
  );

  const sheet = el('div', undefined, 'fc-sheet');
  previewPane.append(sheet);
  workspace.append(formPane, previewPane);
  dialog.append(header, workspace);
  document.body.append(dialog);

  let lastCalc = null;

  function render() {
    sheet.replaceChildren();
    const calc = calculateFreightAndCrate({
      itemLengthIn: lenIn.value,
      itemWidthIn: widIn.value,
      itemHeightIn: hgtIn.value,
      itemWeightLb: wtIn.value,
      crateStyle: styleSel.value,
      laborRatePerHourCents: Math.round((Number(laborRateIn.value) || 0) * 100),
      carrierLinehaulCents: Math.round((Number(linehaulIn.value) || 0) * 100),
      markupPercent: Number(markupIn.value) || 0,
      liftgatePickup: lgPick.cb.checked,
      liftgateDelivery: lgDel.cb.checked,
      residentialDelivery: resDel.cb.checked,
      insideDelivery: inDel.cb.checked
    });
    lastCalc = calc;
    if (!calc) {
      sheet.append(el('p', 'Enter valid item dimensions and weight to compute NMFC freight class and crating costs.', 'fc-empty'));
      return;
    }

    const settings = getContext()?.state?.settings || {};
    const storeName = settings.businessName || 'ShipSimple Counter';
    const storeLine = [
      settings.origin?.streetLines?.[0],
      [settings.origin?.city, settings.origin?.state, settings.origin?.postalCode].filter(Boolean).join(', '),
      settings.origin?.contact?.phone
    ].filter(Boolean).join(' · ');

    const head = el('header', undefined, 'fc-doc-head');
    const left = el('div');
    left.append(
      el('p', storeName, 'fc-doc-store'),
      el('h3', 'Freight & Custom Crating Work Order')
    );
    if (storeLine) left.append(el('p', storeLine, 'fc-note'));
    const right = el('div', undefined, 'fc-class-pill');
    right.append(el('span', 'NMFC EST. CLASS'), el('strong', `Class ${calc.freightClass}`));
    head.append(left, right);

    const kpis = el('div', undefined, 'fc-kpi-strip');
    for (const [k, v] of [
      ['Outer Crate Size', `${calc.outerDimensionsIn.length}" × ${calc.outerDimensionsIn.width}" × ${calc.outerDimensionsIn.height}"`],
      ['Total Crated Weight', `${calc.totalWeightLb} lb (tare ${calc.crateTareWeightLb} lb)`],
      ['Volume / Density', `${calc.cubicFeet} ft³ · ${calc.densityPcf} PCF`],
      ['Customer Quote', money(calc.totalCustomerQuoteCents)]
    ]) {
      const box = el('div', undefined, 'fc-kpi');
      box.append(el('span', k), el('strong', v));
      kpis.append(box);
    }

    const meta = el('p', [
      custIn.value.trim() ? `Customer: ${custIn.value.trim()}` : '',
      itemDescIn.value.trim() ? `Item: ${itemDescIn.value.trim()}` : '',
      destIn.value.trim() ? `To: ${destIn.value.trim()}` : '',
      `Build: ${calc.style.label}`
    ].filter(Boolean).join(' · '), 'fc-meta');

    const tbl = el('table', undefined, 'fc-table');
    const tb = el('tbody');
    const addRow = (label, detail, amt, cls = '') => {
      const tr = el('tr', undefined, cls);
      tr.append(el('td', label), el('td', detail), el('td', money(amt), 'fc-num'));
      tb.append(tr);
    };
    addRow('Crating & Packing Materials', `${calc.surfaceAreaSqFt} sq ft exterior · ${calc.style.label}`, calc.materialsCents);
    addRow('Custom Shop Labor', `${calc.laborHours} hrs`, calc.laborCents);
    addRow('LTL Freight & Accessorials', calc.accessorials.length ? `Includes ${calc.accessorials.map(a => a.label).join(', ')}` : 'Standard dock-to-dock LTL', calc.freightCustomerCents);
    addRow('TOTAL CUSTOMER ESTIMATE (USD)', 'Before applicable sales tax', calc.totalCustomerQuoteCents, 'fc-total-row');
    tbl.append(tb);

    sheet.append(head, kpis, meta);
    for (const w of calc.warnings) {
      sheet.append(el('p', `Notice: ${w}`, 'fc-warn'));
    }
    const approval = el('div', undefined, 'fc-approval');
    approval.append(
      el('div', 'Customer Approval Signature: __________________________'),
      el('div', 'Date: ____________   Deposit Collected: $___________')
    );
    sheet.append(tbl, el('p', `${calc.freightClassLabel}. Final LTL carrier rate is confirmed upon dispatch booking and official pallet scale verification.`, 'fc-note'), approval);
  }

  for (const ctrl of [custIn, itemDescIn, destIn, lenIn, widIn, hgtIn, wtIn, styleSel, laborRateIn, linehaulIn, markupIn, lgPick.cb, lgDel.cb, resDel.cb, inDel.cb]) {
    ctrl.addEventListener('input', render);
    ctrl.addEventListener('change', render);
  }

  copyBtn.addEventListener('click', () => {
    if (!lastCalc) return;
    const text = [
      `Freight & Crating Estimate — Class ${lastCalc.freightClass} (${lastCalc.densityPcf} PCF)`,
      `Outer Size: ${lastCalc.outerDimensionsIn.length}"x${lastCalc.outerDimensionsIn.width}"x${lastCalc.outerDimensionsIn.height}" (${lastCalc.cubicFeet} cu ft) · Crated Weight: ${lastCalc.totalWeightLb} lb`,
      `Build: ${lastCalc.style.label} (${money(lastCalc.cratingSubtotalCents)})`,
      `Freight & Accessorials: ${money(lastCalc.freightCustomerCents)}`,
      `Total Customer Estimate: ${money(lastCalc.totalCustomerQuoteCents)}`
    ].join('\n');
    navigator.clipboard?.writeText(text).then(() => {
      copyBtn.textContent = 'Copied!';
      setTimeout(() => { copyBtn.textContent = 'Copy summary'; }, 1600);
      announce?.('Copied freight and crating estimate.');
    }, () => {});
  });

  printBtn.addEventListener('click', () => {
    document.body.dataset.printingFreight = 'true';
    const cleanup = () => {
      delete document.body.dataset.printingFreight;
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 2500);
  });

  function open() {
    if (!dialog.open) dialog.showModal();
    render();
    title.focus({ preventScroll: true });
  }

  instance = { open, close: () => dialog.close(), dialog };
  return instance;
}
