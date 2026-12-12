import {icon} from './counter-icons.mjs';
import {CRATE_STYLES, calculateFreightAndCrate} from './freight-crating-core.mjs';
import {formatMoney as money, parseMoneyToCents} from './quote-core.mjs';
import {privateViewAllowed, privateViewCurrent, privateViewIdentity} from './private-view-scope.mjs';

const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
};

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
  const title = el('h2', 'Freight & custom crating');
  title.id = 'fc-title';
  title.tabIndex = -1;
  const status = el('p', '', 'fc-sub');
  status.setAttribute('role', 'status');
  status.id = 'fc-status';
  titleWrap.append(title, status);
  brand.append(badge, titleWrap);

  const actions = el('div', undefined, 'fc-actions');
  const copyBtn = el('button', 'Copy summary', 'secondary-button');
  copyBtn.type = 'button';
  const printBtn = el('button', 'Print work order', 'primary-button');
  printBtn.type = 'button';
  const closeBtn = el('button', 'Back to counter', 'secondary-button fc-close');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', () => dialog.close());
  const resetBtn = el('button', 'New job', 'secondary-button');
  resetBtn.type = 'button';
  actions.append(resetBtn, copyBtn, printBtn, closeBtn);
  header.append(brand, actions);

  const workspace = el('div', undefined, 'fc-workspace');
  const formPane = el('div', undefined, 'fc-form-pane no-print');
  const previewPane = el('div', undefined, 'fc-preview-pane');

  const mkField = (label, node) => { const w = el('label', undefined, 'fc-field'); w.append(el('span', label), node); return w; };
  const mkNum = (initial = '') => {
    const input = el('input');
    input.inputMode = 'decimal';
    input.defaultValue = initial;
    input.required = true;
    input.setAttribute('aria-describedby', status.id);
    return input;
  };

  const custIn = el('input'); custIn.placeholder = 'Customer name';
  const itemDescIn = el('input'); itemDescIn.placeholder = 'e.g. Antique oak dresser, industrial pump';
  const destIn = el('input'); destIn.placeholder = 'Destination City, State ZIP';

  const [lenIn, widIn, hgtIn, wtIn] = [mkNum(), mkNum(), mkNum(), mkNum()];

  const styleSel = el('select');
  for (const st of Object.values(CRATE_STYLES)) styleSel.append(new Option(st.label, st.id));
  styleSel.value = 'economy_crate';

  const laborRateIn = mkNum('85');
  const linehaulIn = mkNum();
  const markupIn = mkNum('25');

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
  dimsGrid.append(mkField('Length (in)', lenIn), mkField('Width (in)', widIn), mkField('Height (in)', hgtIn), mkField('Weight (lb)', wtIn));

  const rateGrid = el('div', undefined, 'fc-grid3');
  rateGrid.append(mkField('Shop labor ($/hr)', laborRateIn), mkField('Carrier LTL quote ($)', linehaulIn), mkField('Freight markup (%)', markupIn));

  const checkGrid = el('div', undefined, 'fc-checks');
  checkGrid.append(lgPick.w, lgDel.w, resDel.w, inDel.w);

  formPane.append(
    el('h3', '1. Job and item dimensions'),
    mkField('Customer name', custIn),
    mkField('Item description', itemDescIn),
    mkField('Destination', destIn),
    dimsGrid,
    el('h3', '2. Crating and freight pricing'),
    mkField('Build style', styleSel),
    rateGrid,
    checkGrid,
    el('p', 'Check labor and markup for this job. Enter 0 for a crating-only quote with no carrier charge. Markup applies to freight and selected extras.', 'fc-sub')
  );

  const sheet = el('div', undefined, 'fc-sheet');
  previewPane.append(sheet);
  workspace.append(formPane, previewPane);
  dialog.append(header, workspace);
  document.body.append(dialog);

  const state = () => getContext()?.state;
  const current = () => privateViewCurrent(state(), viewer);
  let viewer = null;
  let revision = 0;
  const measurements = [lenIn, widIn, hgtIn, wtIn];
  const prices = [laborRateIn, linehaulIn];

  function validate() {
    const problems = [];
    function check(input, valid, message) {
      input.setAttribute('aria-invalid', String(!valid && !!input.value));
      if (!valid) problems.push(message);
    }
    for (const field of measurements) {
      const value = Number(field.value);
      check(field, /^(?:\d+|\d*\.\d+)$/.test(field.value.trim()) && value > 0 && value <= Number.MAX_SAFE_INTEGER,
        'Enter positive numbers for length, width, height and weight.');
    }
    const [labor, quote] = prices.map(field => parseMoneyToCents(field.value));
    check(laborRateIn, labor !== null, 'Enter a labor rate with up to two decimal places.');
    check(linehaulIn, quote !== null, 'Enter the carrier quote with up to two decimal places.');
    const markup = parseMoneyToCents(markupIn.value);
    check(markupIn, markup !== null && markup <= 30000, 'Enter a markup of 0–300% with up to two decimal places.');
    if (problems.length) return {problem: problems[0]};

    const calc = calculateFreightAndCrate({
      itemLengthIn: lenIn.value,
      itemWidthIn: widIn.value,
      itemHeightIn: hgtIn.value,
      itemWeightLb: wtIn.value,
      crateStyle: styleSel.value,
      laborRatePerHourCents: labor,
      carrierLinehaulCents: quote,
      markupPercent: markup / 100,
      liftgatePickup: lgPick.cb.checked,
      liftgateDelivery: lgDel.cb.checked,
      residentialDelivery: resDel.cb.checked,
      insideDelivery: inDel.cb.checked
    });
    if (!calc || !Number.isSafeInteger(calc.totalCustomerQuoteCents) || !Number.isSafeInteger(calc.totalWeightLb))
      return {problem: 'These measurements or prices are too large. Check the job details.'};
    return {calc};
  }

  function render() {
    if (!current()) return clearSession();
    revision++;
    sheet.replaceChildren();
    const {problem, calc} = validate();
    copyBtn.disabled = printBtn.disabled = !calc;
    status.textContent = problem || 'Customer estimate ' + money(calc.totalCustomerQuoteCents) + ' before tax';
    if (problem) {
      sheet.append(el('h3', 'Work order preview'), el('p', problem, 'fc-empty'));
      return;
    }

    const settings = getContext()?.state?.settings || {};
    const storeName = settings.businessName || 'ToughShip Counter';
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
    return calc;
  }

  const keep = el('button', 'Keep editing', 'secondary-button');
  const discard = el('button', 'Clear job', 'primary-button');
  keep.type = discard.type = 'button';
  actions.append(keep, discard);
  let dirty = false;
  function confirmReset(show) {
    revision++;
    for (const action of [resetBtn, copyBtn, printBtn, closeBtn]) action.hidden = show;
    keep.hidden = discard.hidden = !show;
    workspace.inert = show;
    if (show) {
      status.textContent = 'Clear this customer, measurements and pricing for a new job?';
      keep.focus();
    }
  }
  function reset() {
    confirmReset(false);
    for (const field of formPane.querySelectorAll('input')) {
      if (field.type === 'checkbox') field.checked = false;
      else field.value = field.defaultValue;
      field.removeAttribute('aria-invalid');
    }
    styleSel.value = 'economy_crate';
    dirty = false;
    resetBtn.disabled = true;
    status.textContent = '';
    sheet.replaceChildren();
    revision++;
    cleanupPrint();
  }
  function clearSession() {
    viewer = null;
    reset();
    if (dialog.open) dialog.close();
  }
  function checkSession() {
    if (viewer !== null && !current()) clearSession();
  }
  for (const event of ['shipsimple:staff', 'shipsimple:state', 'shipsimple:manager'])
    document.addEventListener(event, checkSession);
  formPane.addEventListener('input', () => {
    dirty = true;
    resetBtn.disabled = false;
    render();
  });
  resetBtn.addEventListener('click', () => confirmReset(true));
  keep.addEventListener('click', () => {
    confirmReset(false);
    render();
    resetBtn.focus();
  });
  dialog.addEventListener('cancel', event => {
    if (keep.hidden) return;
    event.preventDefault();
    keep.click();
  });
  discard.addEventListener('click', () => {
    reset();
    render();
    custIn.focus();
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    confirmReset(false);
    cleanupPrint();
    revision++;
  });

  copyBtn.addEventListener('click', async () => {
    const lastCalc = render();
    if (!lastCalc) return;
    const submitted = revision;
    const text = [
      `Freight & Crating Estimate — Class ${lastCalc.freightClass} (${lastCalc.densityPcf} PCF)`,
      `Outer Size: ${lastCalc.outerDimensionsIn.length}"x${lastCalc.outerDimensionsIn.width}"x${lastCalc.outerDimensionsIn.height}" (${lastCalc.cubicFeet} cu ft) · Crated Weight: ${lastCalc.totalWeightLb} lb`,
      `Build: ${lastCalc.style.label} (${money(lastCalc.cratingSubtotalCents)})`,
      `Freight & Accessorials: ${money(lastCalc.freightCustomerCents)}`,
      `Total Customer Estimate: ${money(lastCalc.totalCustomerQuoteCents)}`
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      if (submitted === revision && dialog.open) status.textContent = 'Estimate copied.';
    } catch {
      if (submitted === revision && dialog.open) status.textContent = 'Copy unavailable. Select text in the work order or print it.';
    }
  });

  let printTimer;
  function cleanupPrint() {
    clearTimeout(printTimer);
    delete document.body.dataset.printingFreight;
    window.removeEventListener('afterprint', cleanupPrint);
  }
  printBtn.addEventListener('click', () => {
    if (!render()) return;
    cleanupPrint();
    document.body.dataset.printingFreight = 'true';
    window.addEventListener('afterprint', cleanupPrint);
    try {
      printTimer = setTimeout(cleanupPrint, 2500);
      window.print();
    } catch {
      cleanupPrint();
      status.textContent = 'The print window did not open. Try again or copy the estimate.';
    }
  });

  function open() {
    checkSession();
    if (!privateViewAllowed(state())) return announce?.('Sign in to prepare a freight estimate.');
    if (viewer === null) reset();
    viewer = privateViewIdentity(state());
    confirmReset(false);
    if (!dialog.open) dialog.showModal();
    render();
    if (dirty) status.textContent = 'Resumed this job. Choose New job for another customer. ' + status.textContent;
    title.focus({ preventScroll: true });
  }

  instance = { open, close: () => dialog.close(), dialog };
  return instance;
}
