import {icon} from './counter-icons.mjs';
import {estimateCustomsSummary, searchHsTariffCodes} from './hs-tariff-core.mjs';

const $ = id => document.getElementById(id);
const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
};
const money = cents => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format((Number.isSafeInteger(cents) ? cents : 0) / 100);

let instance;
export const openCustomsInvoice = () => instance?.open();

export function initCustomsInvoiceUI({ getContext = () => ({}), announce } = {}) {
  if (instance) return instance;

  if (!document.getElementById('customs-invoice-style')) {
    const link = el('link');
    link.id = 'customs-invoice-style';
    link.rel = 'stylesheet';
    link.href = new URL('./customs-invoice-ui.css', import.meta.url).href;
    document.head.append(link);
  }

  // Add button to All Tools -> Shipping & returns
  const moreContent = document.querySelector('#fast-more-tools .fast-more-content');
  if (moreContent && !document.getElementById('station-customs-invoice')) {
    const toolBtn = el('button', undefined, 'station-nav-button cs-tool-button');
    toolBtn.type = 'button';
    toolBtn.id = 'station-customs-invoice';
    toolBtn.title = 'Look up 6-digit HS tariff codes and print a 3-copy Commercial Invoice for international shipments.';
    toolBtn.append(icon('document', 22), el('span', 'Commercial invoice & HS codes'));
    toolBtn.addEventListener('click', () => {
      document.getElementById('fast-more-tools')?.removeAttribute('open');
      open();
    });
    moreContent.append(toolBtn);
  }

  // Also add quick launch button inside the Step 1 International notice box
  const intlNote = $('international-note');
  if (intlNote && !$('open-customs-helper-inline')) {
    const inlineBtn = el('button', 'Open HS Tariff Helper & Commercial Invoice', 'secondary-button ci-inline-btn');
    inlineBtn.type = 'button';
    inlineBtn.id = 'open-customs-helper-inline';
    inlineBtn.addEventListener('click', () => open());
    intlNote.append(inlineBtn);
  }

  const dialog = el('dialog', undefined, 'ci-dialog');
  dialog.id = 'customs-invoice-dialog';
  dialog.setAttribute('aria-labelledby', 'ci-title');

  const header = el('header', undefined, 'ci-header no-print');
  const brand = el('div', undefined, 'ci-brand');
  const badge = el('span', undefined, 'ci-badge');
  badge.append(icon('document', 22));
  const titleWrap = el('div');
  const title = el('h2', 'Commercial Invoice & HS Tariff Helper');
  title.id = 'ci-title';
  title.tabIndex = -1;
  titleWrap.append(title, el('p', 'Search 6-digit HS codes, check destination duty rules, and print a clean Commercial Invoice.', 'ci-sub'));
  brand.append(badge, titleWrap);

  const actions = el('div', undefined, 'ci-actions');
  const printBtn = el('button', 'Print Commercial Invoice', 'primary-button');
  printBtn.type = 'button';
  printBtn.id = 'ci-print-btn';
  const closeBtn = el('button', 'Back to counter', 'secondary-button');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', () => dialog.close());
  actions.append(printBtn, closeBtn);
  header.append(brand, actions);

  const workspace = el('div', undefined, 'ci-workspace');
  const editorPane = el('div', undefined, 'ci-editor no-print');
  const previewPane = el('div', undefined, 'ci-preview-pane');

  // HS Code Lookup Widget
  const hsBox = el('section', undefined, 'ci-hs-box');
  hsBox.append(el('h3', '1. Search HS Tariff Codes'));
  const hsSearch = el('input');
  hsSearch.id = 'ci-hs-search';
  hsSearch.setAttribute('aria-label', 'Search HS tariff codes by item');
  hsSearch.type = 'search';
  hsSearch.placeholder = 'Type item (e.g. sneakers, laptop, t-shirt, coffee, vitamins, watch)…';
  const hsResults = el('div', undefined, 'ci-hs-results');
  hsBox.append(hsSearch, hsResults);

  // Invoice Options
  const optBox = el('section', undefined, 'ci-opt-box');
  optBox.append(el('h3', '2. Export Details & Line Items'));
  const optGrid = el('div', undefined, 'ci-opt-grid');

  const reasonSel = el('select');
  for (const [v, l] of [['SALE', 'Sale / Merchandise'], ['GIFT', 'Personal Gift'], ['SAMPLE', 'Commercial Sample'], ['RETURN', 'Returned Goods'], ['PERSONAL_EFFECTS', 'Personal Effects']]) {
    reasonSel.append(new Option(l, v));
  }
  const incoSel = el('select');
  incoSel.append(new Option('DAP / DDU — Recipient pays duties & taxes', 'DAP'), new Option('DDP — Sender pays duties & taxes', 'DDP'));
  const invNumIn = el('input');
  invNumIn.placeholder = 'Auto-generated';

  const mkLbl = (txt, ctrl) => { const l = el('label', undefined, 'ci-field'); l.append(el('span', txt), ctrl); return l; };
  optGrid.append(mkLbl('Reason for export', reasonSel), mkLbl('Duty payer (Incoterms)', incoSel), mkLbl('Invoice #', invNumIn));

  const linesWrap = el('div', undefined, 'ci-lines-wrap');
  const addLineBtn = el('button', '+ Add customs item', 'secondary-button ci-add-line');
  addLineBtn.type = 'button';

  optBox.append(optGrid, linesWrap, addLineBtn);
  editorPane.append(hsBox, optBox);

  const sheet = el('div', undefined, 'ci-sheet');
  previewPane.append(sheet);

  workspace.append(editorPane, previewPane);
  dialog.append(header, workspace);
  document.body.append(dialog);

  let items = [
    { description: 'Cotton T-shirts', hsCode: '6109.10', originCountry: 'US', quantity: 2, unitValueUsd: 25, weightLb: 1 }
  ];

  function collectParties() {
    const settings = getContext()?.state?.settings || {};
    const senderName = $('counter-sender-name')?.value?.trim() || settings.origin?.contact?.name || settings.businessName || 'Shipper';
    const senderStreet = [$('counter-sender-street')?.value?.trim() || settings.origin?.streetLines?.[0] || '', $('counter-sender-street2')?.value?.trim() || ''].filter(Boolean).join(', ');
    const senderCityState = [[$('counter-sender-city')?.value?.trim() || settings.origin?.city || '', $('counter-sender-state')?.value?.trim() || settings.origin?.state || ''].filter(Boolean).join(', '), $('counter-sender-zip')?.value?.trim() || settings.origin?.postalCode || ''].filter(Boolean).join(' ');
    const senderPhone = $('counter-sender-phone')?.value?.trim() || settings.origin?.contact?.phone || '';

    const recName = $('counter-recipient-name')?.value?.trim() || 'Recipient';
    const recCompany = $('counter-recipient-company')?.value?.trim() || '';
    const recStreet = [$('destinationStreet')?.value?.trim() || '', $('destinationStreet2')?.value?.trim() || ''].filter(Boolean).join(', ');
    const recCityState = [[$('destinationCity')?.value?.trim() || '', $('destinationState')?.value?.trim() || ''].filter(Boolean).join(', '), $('destination')?.value?.trim() || ''].filter(Boolean).join(' ');
    const countryEl = $('country');
    const recCountryCode = countryEl?.value && countryEl.value !== 'US' ? countryEl.value : 'CA';
    const recCountryName = countryEl?.selectedOptions?.[0]?.textContent?.trim() || recCountryCode;
    const recPhone = $('counter-recipient-phone')?.value?.trim() || '';

    return {
      businessName: settings.businessName || 'ToughShip Counter',
      sender: { name: senderName, street: senderStreet, cityState: senderCityState, country: 'United States (US)', phone: senderPhone },
      recipient: { name: recName, company: recCompany, street: recStreet, cityState: recCityState, countryCode: recCountryCode, countryName: recCountryName, phone: recPhone }
    };
  }

  function renderHsResults() {
    hsResults.replaceChildren();
    const matches = searchHsTariffCodes(hsSearch.value, 8);
    if (!matches.length) {
      hsResults.append(el('p', 'No matching HS code. Try broader words like clothing, electronics, book, food, metal, or plastic.', 'ci-muted'));
      return;
    }
    for (const m of matches) {
      const row = el('div', undefined, 'ci-hs-row');
      const info = el('div');
      info.append(el('code', m.code, 'ci-hs-code'), el('strong', m.title), el('span', m.category, 'ci-hs-cat'));
      if (m.caution) info.append(el('small', m.caution, 'ci-hs-caution'));
      const insertBtn = el('button', '+ Add', 'secondary-button ci-hs-add');
      insertBtn.type = 'button';
      insertBtn.addEventListener('click', () => {
        items.push({ description: m.title, hsCode: m.code, originCountry: 'US', quantity: 1, unitValueUsd: 25, weightLb: 1 });
        renderLines();
        renderInvoiceSheet();
        announce?.(`Added HS ${m.code} (${m.title}) to Commercial Invoice.`);
      });
      row.append(info, insertBtn);
      hsResults.append(row);
    }
  }

  function renderLines() {
    linesWrap.replaceChildren();
    items.forEach((item, idx) => {
      const row = el('div', undefined, 'ci-line-card');
      const desc = el('input'); desc.value = item.description; desc.placeholder = 'Item description';
      desc.addEventListener('input', () => { item.description = desc.value; renderInvoiceSheet(); });

      const hs = el('input'); hs.value = item.hsCode; hs.placeholder = 'HS Code';
      hs.addEventListener('input', () => { item.hsCode = hs.value; renderInvoiceSheet(); });

      const orig = el('input'); orig.value = item.originCountry; orig.maxLength = 2; orig.placeholder = 'US';
      orig.addEventListener('input', () => { item.originCountry = orig.value.toUpperCase(); renderInvoiceSheet(); });

      const qty = el('input'); qty.type = 'number'; qty.min = '1'; qty.value = String(item.quantity);
      qty.addEventListener('input', () => { item.quantity = Number(qty.value) || 1; renderInvoiceSheet(); });

      const val = el('input'); val.type = 'number'; val.min = '0'; val.step = '0.01'; val.value = String(item.unitValueUsd);
      val.addEventListener('input', () => { item.unitValueUsd = Number(val.value) || 0; renderInvoiceSheet(); });

      const wt = el('input'); wt.type = 'number'; wt.min = '0'; wt.step = '0.1'; wt.value = String(item.weightLb);
      wt.addEventListener('input', () => { item.weightLb = Number(wt.value) || 0; renderInvoiceSheet(); });

      const rm = el('button', 'Remove', 'text-button ci-rm-btn');
      rm.type = 'button';
      rm.disabled = items.length <= 1;
      rm.addEventListener('click', () => {
        if (items.length <= 1) return;
        items.splice(idx, 1);
        renderLines();
        renderInvoiceSheet();
      });

      const grid = el('div', undefined, 'ci-line-grid');
      grid.append(
        mkLbl('Description', desc),
        mkLbl('HS Code', hs),
        mkLbl('Origin', orig),
        mkLbl('Qty', qty),
        mkLbl('Unit USD', val),
        mkLbl('Wt (lb)', wt)
      );
      row.append(grid, rm);
      linesWrap.append(row);
    });
  }

  function renderInvoiceSheet() {
    sheet.replaceChildren();
    const parties = collectParties();
    const summary = estimateCustomsSummary({ items, countryCode: parties.recipient.countryCode, incoterms: incoSel.value });
    const invoiceNumber = invNumIn.value.trim() || `CI-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;

    // Duty / Caution banner on screen preview
    const alertBar = el('div', undefined, 'ci-duty-bar no-print' + (summary.likelyDutiable ? ' is-warn' : ''));
    alertBar.append(
      el('strong', `${summary.deMinimis.country} duty preview: `),
      el('span', summary.deMinimis.note)
    );
    sheet.append(alertBar);
    for (const c of summary.cautions) {
      sheet.append(el('p', `Carrier caution: ${c}`, 'ci-caution-bar no-print'));
    }

    const head = el('header', undefined, 'ci-inv-head');
    const left = el('div');
    left.append(
      el('p', parties.businessName, 'ci-inv-store'),
      el('h3', 'COMMERCIAL INVOICE'),
      el('p', 'Print 3 signed copies and attach in exterior customs pouch · Country of Export: United States', 'ci-inv-copy-note')
    );
    const right = el('div', undefined, 'ci-inv-meta');
    right.append(
      el('div', `Invoice #: ${invoiceNumber}`),
      el('div', `Date: ${new Date().toLocaleDateString('en-US')}`),
      el('div', `Export Reason: ${reasonSel.value} · Incoterms: ${summary.incoterms}`),
      el('div', 'Currency: USD')
    );
    head.append(left, right);

    const partyGrid = el('div', undefined, 'ci-party-grid');
    const mkParty = (label, p) => {
      const box = el('div', undefined, 'ci-party-box');
      box.append(el('h4', label), el('strong', p.name));
      if (p.company) box.append(el('div', p.company));
      if (p.street) box.append(el('div', p.street));
      if (p.cityState) box.append(el('div', p.cityState));
      box.append(el('div', p.countryName || p.country));
      if (p.phone) box.append(el('div', `Tel: ${p.phone}`));
      return box;
    };
    partyGrid.append(mkParty('SHIPPER / EXPORTER', parties.sender), mkParty('CONSIGNEE / RECIPIENT', parties.recipient));

    const tbl = el('table', undefined, 'ci-inv-table');
    const th = el('thead');
    const hr = el('tr');
    for (const col of ['Qty', 'Description of Goods', 'HS Tariff #', 'Origin', 'Weight (lb)', 'Unit Value', 'Total USD']) {
      hr.append(el('th', col));
    }
    th.append(hr);
    const tb = el('tbody');
    for (const line of summary.items) {
      const tr = el('tr');
      tr.append(
        el('td', String(line.quantity)),
        el('td', line.description),
        el('td', line.hsCode || '—', 'ci-mono'),
        el('td', line.originCountry),
        el('td', String(line.weightLb)),
        el('td', money(line.unitValueCents), 'ci-num'),
        el('td', money(line.lineValueCents), 'ci-num')
      );
      tb.append(tr);
    }
    const tf = el('tfoot');
    const fr = el('tr');
    fr.append(
      el('td', String(summary.totalQuantity)),
      el('td', 'TOTAL DECLARED CUSTOMS VALUE (USD)'),
      el('td', ''),
      el('td', ''),
      el('td', `${summary.totalWeightLb} lb`),
      el('td', ''),
      el('td', money(summary.totalValueCents), 'ci-num')
    );
    tf.append(fr);
    tbl.append(th, tb, tf);

    const decl = el('div', undefined, 'ci-decl');
    decl.append(
      el('p', 'I hereby certify that the information on this invoice is true and correct and that the contents and value of this shipment are as stated above.'),
      el('div', undefined, 'ci-sig-row')
    );
    decl.lastChild.append(
      el('span', 'Shipper Signature: ____________________________'),
      el('span', 'Printed Name: ______________________'),
      el('span', 'Date: ______________')
    );

    sheet.append(head, partyGrid, tbl, decl);
  }

  hsSearch.addEventListener('input', renderHsResults);
  reasonSel.addEventListener('change', renderInvoiceSheet);
  incoSel.addEventListener('change', renderInvoiceSheet);
  invNumIn.addEventListener('input', renderInvoiceSheet);
  addLineBtn.addEventListener('click', () => {
    items.push({ description: '', hsCode: '', originCountry: 'US', quantity: 1, unitValueUsd: 10, weightLb: 1 });
    renderLines();
    renderInvoiceSheet();
  });

  printBtn.addEventListener('click', () => {
    document.body.dataset.printingInvoice = 'true';
    const cleanup = () => {
      delete document.body.dataset.printingInvoice;
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 2500);
  });

  function open() {
    const contentsVal = $('contents')?.value?.trim();
    const declaredVal = Number($('declaredValue')?.value || 0);
    if (contentsVal && items.length === 1 && items[0].description === 'Cotton T-shirts') {
      const topHs = searchHsTariffCodes(contentsVal, 1)[0];
      items = [{
        description: contentsVal,
        hsCode: topHs?.code || '',
        originCountry: 'US',
        quantity: 1,
        unitValueUsd: declaredVal > 0 ? declaredVal : 25,
        weightLb: Number($('weightLb')?.value || 1) || 1
      }];
    }
    renderHsResults();
    renderLines();
    renderInvoiceSheet();
    if (!dialog.open) dialog.showModal();
    title.focus({ preventScroll: true });
  }

  instance = { open, close: () => dialog.close(), dialog };
  return instance;
}
