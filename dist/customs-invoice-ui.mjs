import {getCustomsInput} from './customs-entry.mjs';
import {privateViewAllowed,privateViewIdentity} from './private-view-scope.mjs';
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

  // The itemized worksheet replaces the international notice in automatic mode.
  for (const [host,id] of [['international-note','open-customs-helper-inline'],['itemized-customs','open-customs-helper-worksheet']]) {
    if (!$(host) || $(id)) continue;
    const inlineBtn = el('button', 'Open HS Tariff Helper & Commercial Invoice', 'secondary-button ci-inline-btn');
    inlineBtn.type = 'button';
    inlineBtn.id = id;
    inlineBtn.addEventListener('click', () => open());
    $(host).append(inlineBtn);
  }

  const dialog = el('dialog', undefined, 'customs-invoice-dialog');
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
  const editorPane = el('form', undefined, 'ci-editor no-print');
  editorPane.addEventListener('submit',event=>event.preventDefault());
  const hint = el('p',undefined,'ci-hint no-print');
  hint.setAttribute('role','status');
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
  reasonSel.append(new Option('Choose reason',''));
  reasonSel.required = true;
  for (const [v, l] of [['SALE', 'Sale / Merchandise'], ['GIFT', 'Personal Gift'], ['SAMPLE', 'Commercial Sample'], ['RETURN', 'Returned Goods'], ['PERSONAL_EFFECTS', 'Personal Effects']]) {
    reasonSel.append(new Option(l, v));
  }
  const incoSel = el('select');
  incoSel.append(new Option('DAP / DDU — Recipient pays duties & taxes', 'DAP'), new Option('DDP — Sender pays duties & taxes', 'DDP'));
  const invNumIn = el('input');
  invNumIn.placeholder = 'Auto-generated';
  invNumIn.maxLength = 30;
  invNumIn.autocomplete = hsSearch.autocomplete = 'off';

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
  dialog.append(header,hint,workspace);
  document.body.append(dialog);

  // Invoice edits stay in memory for this clerk and this shipment only.
  // The invoice never writes its own edits back to the carrier worksheet.
  let items = [], scope, expiryTimer, previousPrint;
  const blankItem = () => ({description:'', hsCode:'', originCountry:'', quantity:'1', unitValueUsd:'', weightLb:''});
  const inputValue = id => $(id)?.value?.trim() || '';
  const privateAccess = () => {
    const state = getContext()?.state;
    const staff = state?.staff;
    return document.body.dataset.staffEntryRequired !== 'true' &&
      document.body.dataset.hubOffline !== 'true' &&
      (!state || (privateViewAllowed(state, {owner:state.manager?.unlocked === true}) &&
        (!staff?.enabled || !!staff.current || state.manager?.unlocked)));
  };

  function shipment() {
    const parties = collectParties();
    const worksheet = getCustomsInput();
    const country = parties.recipient.countryCode;
    const domestic = !country || country === 'US';
    const documents = worksheet ? worksheet.reason === 'DOCUMENTS' : inputValue('contentsKind') === 'documents';
    const source = {
      parties, domestic, documents, itemized:!!worksheet,
      invoice:worksheet?.invoiceNumber || '', reason:worksheet?.reason || '',
      lines:[],
    };
    if (domestic || documents) return source;
    if (worksheet) {
      source.lines = worksheet.boxes.flatMap(box=>box.items.map(item=>({
        description:item.description, hsCode:item.hsCode, originCountry:item.countryOfManufacture,
        quantity:item.quantity, unitValueUsd:item.unitValue,
        weightLb:/^\d+(?:\.\d{1,3})?$/.test(item.unitWeightOunces) ? String(Number(item.unitWeightOunces)/16) : '',
      })));
    } else {
      source.lines = [{...blankItem(), description:inputValue('contents'), originCountry:inputValue('manufactureCountry')}];
    }
    return source;
  }

  function clear() {
    clearTimeout(expiryTimer);
    previousPrint?.();
    if (dialog.open) dialog.close();
    scope = null;
    items = [];
    hsSearch.value = invNumIn.value = reasonSel.value = '';
    incoSel.value = 'DAP';
    for (const node of [hsResults,linesWrap,sheet]) node.replaceChildren();
    printBtn.disabled = true;
    hint.textContent = '';
  }

  function watchExpiry() {
    clearTimeout(expiryTimer);
    const state = getContext()?.state;
    const deadlines = [state?.staff?.current?.expiresAt,state?.manager?.unlocked ? state.manager.expiresAt : null].filter(Number.isFinite);
    if (deadlines.length) expiryTimer = setTimeout(current,Math.min(2147483647,Math.max(1,Math.min(...deadlines)-Date.now()+1)));
  }

  function current() {
    if (!scope) return false;
    if (!privateAccess() || scope.clerk !== privateViewIdentity(getContext()?.state)) {
      clear();
      return false;
    }
    if (scope.shipment !== JSON.stringify(shipment())) {
      clear();
      announce?.('The shipment changed. Check the new details before printing.');
      return false;
    }
    watchExpiry();
    return true;
  }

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
    const recCountryCode = countryEl?.value || '';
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
    if (!hsSearch.value.trim()) return;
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
      insertBtn.disabled = scope.source.domestic || scope.source.documents;
      insertBtn.setAttribute('aria-label','Add '+m.title+' to this invoice');
      insertBtn.addEventListener('click', () => {
        addLine(m);
        announce?.(`Added HS ${m.code} (${m.title}) to Commercial Invoice.`);
      });
      row.append(info, insertBtn);
      hsResults.append(row);
    }
  }

  function addLine(match) {
    const next = blankItem();
    if (match) {
      next.description = match.title;
      next.hsCode = match.code;
    }
    if (match && items.length === 1 && JSON.stringify(items[0]) === JSON.stringify(blankItem())) items[0] = next;
    else items.push(next);
    renderLines(items.length-1,match ? 'originCountry' : 'description');
    renderInvoiceSheet();
  }

  function renderLines(focusIndex,key='description') {
    linesWrap.replaceChildren();
    items.forEach((item, idx) => {
      const row = el('div', undefined, 'ci-line-card');
      const grid = el('div', undefined, 'ci-line-grid');
      function field(label,name,options={}) {
        const input = el('input');
        input.id = 'ci-'+name+'-'+idx;
        input.autocomplete = 'off';
        input.value = item[name];
        input.required = !options.optional;
        input.maxLength = options.max || 100;
        if (options.mode) input.inputMode = options.mode;
        if (options.pattern) input.pattern = options.pattern;
        if (options.title) input.title = options.title;
        input.addEventListener('input',()=>{
          item[name] = input.value;
          renderInvoiceSheet();
        });
        grid.append(mkLbl(label,input));
      }
      field('Description','description',{pattern:'.*\\S.*'});
      field('HS code','hsCode',{max:14,optional:true,title:'Enter a checked code of 6 to 10 digits, or leave it blank.'});
      field('Origin','originCountry',{max:2,pattern:'[a-zA-Z]{2}',title:'Two-letter country of manufacture'});
      field('Quantity','quantity',{mode:'numeric',max:4,pattern:'[0-9]+',title:'Enter a positive whole number.'});
      field('Unit USD','unitValueUsd',{mode:'decimal',max:12,pattern:'[0-9]+(?:\\.[0-9]{1,2})?',title:'Enter the value of one item in dollars and cents.'});
      field('Unit lb','weightLb',{mode:'decimal',max:14,pattern:'[0-9]+(?:\\.[0-9]{1,7})?',title:'Enter the weight of one item in pounds.'});
      const rm = el('button', 'Remove', 'text-button ci-rm-btn');
      rm.type = 'button';
      rm.setAttribute('aria-label','Remove item '+(idx+1));
      rm.disabled = items.length <= 1;
      rm.addEventListener('click', () => {
        if (items.length <= 1) return;
        items.splice(idx,1);
        renderLines(Math.min(idx,items.length-1));
        renderInvoiceSheet();
      });
      row.append(grid,rm);
      linesWrap.append(row);
    });
    if (Number.isInteger(focusIndex)) $('ci-'+key+'-'+focusIndex)?.focus();
  }

  function completeItems() {
    items.forEach((item,index)=>{
      const hs = item.hsCode.trim();
      $('ci-hsCode-'+index).setCustomValidity(hs && !/^\d{6,10}$/.test(hs.replace(/[. ]/g,'')) ? 'Check the HS code or leave it blank.' : '');
      for (const key of ['quantity','weightLb','unitValueUsd']) {
        const input = $('ci-'+key+'-'+index);
        input.setCustomValidity(input.value && Number(input.value)<=0 ? 'Enter a value greater than zero.' : '');
      }
    });
    return !!items.length && !linesWrap.querySelector('input:invalid');
  }

  function renderInvoiceSheet() {
    if (!scope) return;
    sheet.replaceChildren();
    const {parties,domestic,documents,itemized} = scope.source;
    const message = domestic ? 'Choose an international destination at the counter to prepare an invoice.'
      : documents ? 'This shipment is marked documents only. There are no goods to invoice.' : '';
    optBox.hidden = !!message;
    if (message) {
      hint.textContent = 'HS code search is still available.';
      printBtn.disabled = true;
      sheet.append(el('p',message,'ci-duty-bar'));
      return;
    }
    const ready = completeItems();
    const summary = estimateCustomsSummary({items:ready?items:[],countryCode:parties.recipient.countryCode,incoterms:incoSel.value});
    const safe = Number.isSafeInteger(summary.totalValueCents);
    printBtn.disabled = !safe;
    hint.textContent = !safe ? 'Check the item quantities and values. The total is too large.'
      : !ready || !reasonSel.value ? 'Choose the export reason and complete each item before printing.'
      : itemized ? 'Copied from this shipment. Invoice edits do not change the shipping worksheet.'
      : 'Check the parties, items and totals before printing. Invoice edits stay with this shipment.';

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

    sheet.append(head,partyGrid);
    if (!ready || !safe) {
      sheet.append(el('p','Complete the goods details to see the invoice total.','ci-duty-bar'));
      return;
    }
    const tbl = el('table', undefined, 'ci-inv-table');
    const th = el('thead');
    const hr = el('tr');
    for (const col of ['Qty', 'Description of Goods', 'HS Tariff #', 'Origin', 'Unit lb', 'Unit Value', 'Total USD']) {
      hr.append(el('th', col));
    }
    th.append(hr);
    const tb = el('tbody');
    let totalWeight = 0;
    for (const [index,line] of summary.items.entries()) {
      const weight = Number(items[index].weightLb);
      totalWeight += weight*line.quantity;
      const tr = el('tr');
      tr.append(
        el('td', String(line.quantity)),
        el('td', line.description),
        el('td', line.hsCode || '—', 'ci-mono'),
        el('td', line.originCountry),
        el('td', String(weight)),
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
      el('td', `${Number(totalWeight.toFixed(7))} lb`),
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

    sheet.append(tbl,decl);
  }

  hsSearch.addEventListener('input',renderHsResults);
  reasonSel.addEventListener('change',renderInvoiceSheet);
  incoSel.addEventListener('change',renderInvoiceSheet);
  invNumIn.addEventListener('input',renderInvoiceSheet);
  addLineBtn.addEventListener('click',()=>addLine());

  printBtn.addEventListener('click',()=>{
    if (!dialog.open || !current() || previousPrint) return;
    renderInvoiceSheet();
    if (printBtn.disabled || !editorPane.reportValidity()) return;
    document.body.dataset.printingInvoice = 'true';
    const cleanup = ()=>{
      if (previousPrint !== cleanup) return;
      previousPrint = null;
      delete document.body.dataset.printingInvoice;
      window.removeEventListener('afterprint',cleanup);
    };
    previousPrint = cleanup;
    window.addEventListener('afterprint',cleanup);
    try { window.print(); }
    catch {
      cleanup();
      hint.textContent = 'The print dialog could not open. Check the printer and try again.';
    }
    setTimeout(cleanup,2500);
  });

  function open() {
    if (!privateAccess()) {
      clear();
      return;
    }
    if (!current()) {
      const source = shipment();
      scope = {clerk:privateViewIdentity(getContext()?.state),shipment:JSON.stringify(source),source};
      invNumIn.value = source.invoice;
      reasonSel.value = source.reason;
      incoSel.value = 'DAP';
      items = source.lines.length ? source.lines : [blankItem()];
      renderHsResults();
      renderLines();
      watchExpiry();
    }
    renderInvoiceSheet();
    if (!dialog.open) dialog.showModal();
    title.focus({preventScroll:true});
  }

  for (const event of ['shipsimple:staff','shipsimple:manager','shipsimple:state','shipsimple:address-filled','shipsimple:boxes-changed'])
    document.addEventListener(event,current);
  for (const event of ['shipsimple:shipment-draft-replacing','shipsimple:sender-intake','shipsimple:before-employee-change','shipsimple:staff-needed'])
    document.addEventListener(event,clear);
  document.addEventListener('shipsimple:staff-entry',event=>{
    if (event.detail?.required || event.detail?.locking) clear();
    else current();
  });
  $('confirm-reset')?.addEventListener('click',clear);
  dialog.addEventListener('close',()=>previousPrint?.());
  instance = {open,close:()=>dialog.close(),dialog};
  return instance;
}
