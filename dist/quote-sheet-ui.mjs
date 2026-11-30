import {icon} from './counter-icons.mjs';

const $ = id => document.getElementById(id);
const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
};

/**
 * Pure helper to format a customer-facing plain-text shipping estimate.
 * Never includes wholesale carrier cost or store markup percentages.
 */
export function formatQuoteSheetText({
  businessName = 'ShipSimple Counter',
  storePhone = '',
  route = '',
  packageDesc = '',
  options = [],
  generatedAt = Date.now()
} = {}) {
  const lines = [
    `${businessName} — Shipping Estimate`,
    `Date: ${new Date(generatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
  ];
  if (route) lines.push(`Route: ${route}`);
  if (packageDesc) lines.push(`Package: ${packageDesc}`);
  lines.push('');
  if (options.length) {
    lines.push('Estimated Shipping Options (USD, before sales tax):');
    for (const opt of options) {
      const parts = [opt.carrier, opt.service, opt.transit ? `(${opt.transit})` : '', `— ${opt.customerPrice}`].filter(Boolean);
      lines.push(`• ${parts.join(' ')}`);
    }
  } else {
    lines.push('Select a shipping option at the counter to finalize pricing.');
  }
  lines.push('');
  lines.push('Note: Estimates are valid for today and subject to final weight/dimension verification at label purchase.');
  if (storePhone) lines.push(`Questions? Call ${storePhone}`);
  return lines.join('\n');
}

let instance;
export const openQuoteSheet = () => instance?.open();

export function initQuoteSheetUI({ getContext = () => ({}), announce } = {}) {
  if (instance) return instance;

  if (!document.getElementById('counter-tools-251-style')) {
    const link = el('link');
    link.id = 'counter-tools-251-style';
    link.rel = 'stylesheet';
    link.href = new URL('./counter-tools-251.css', import.meta.url).href;
    document.head.append(link);
  }

  const copySummaryBtn = $('copy-summary');
  if (copySummaryBtn && !$('open-quote-sheet')) {
    const btn = el('button', undefined, 'text-button quote-sheet-launch');
    btn.type = 'button';
    btn.id = 'open-quote-sheet';
    btn.append(icon('document', 16), el('span', 'Print / copy customer estimate'));
    btn.addEventListener('click', () => open());
    copySummaryBtn.after(btn);
  }

  const dialog = el('dialog', undefined, 'qs-dialog');
  dialog.id = 'quote-sheet-dialog';
  dialog.setAttribute('aria-labelledby', 'qs-title');

  const bar = el('div', undefined, 'qs-bar no-print');
  const title = el('h2', 'Customer Shipping Estimate');
  title.id = 'qs-title';
  const actions = el('div', undefined, 'qs-actions');

  const copyBtn = el('button', 'Copy text', 'secondary-button');
  copyBtn.type = 'button';
  copyBtn.id = 'qs-copy-text';
  const printBtn = el('button', 'Print estimate', 'primary-button');
  printBtn.type = 'button';
  printBtn.id = 'qs-print-btn';
  const closeBtn = el('button', 'Close', 'secondary-button');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', () => dialog.close());

  actions.append(copyBtn, printBtn, closeBtn);
  bar.append(title, actions);

  const sheet = el('div', undefined, 'qs-sheet');
  dialog.append(bar, sheet);
  document.body.append(dialog);

  let lastData = null;

  function collectEstimateData() {
    const settings = getContext()?.state?.settings || {};
    const businessName = settings.businessName || settings.origin?.company || 'ShipSimple Counter';
    const storePhone = settings.origin?.contact?.phone || '';
    const storeStreet = settings.origin?.streetLines?.[0] || '';
    const storeCityState = [settings.origin?.city, settings.origin?.state, settings.origin?.postalCode].filter(Boolean).join(', ');
    const storeAddress = [storeStreet, storeCityState].filter(Boolean).join(' · ');
    const originZip = $('origin')?.value?.trim() || settings.origin?.postalCode || '';
    const destCity = $('destinationCity')?.value?.trim() || '';
    const destState = $('destinationState')?.value?.trim() || '';
    const destZip = $('destination')?.value?.trim() || '';
    const destCountry = $('country')?.value || 'US';
    const destLabel = [[destCity, destState].filter(Boolean).join(', '), destZip, destCountry !== 'US' ? destCountry : ''].filter(Boolean).join(' ').trim();
    const route = originZip && destLabel ? `${originZip} → ${destLabel}` : destLabel || originZip;

    const lb = Number($('weightLb')?.value || 0);
    const oz = Number($('weightOz')?.value || 0);
    const l = $('length')?.value?.trim();
    const w = $('width')?.value?.trim();
    const h = $('height')?.value?.trim();
    const wtPart = lb || oz ? `${lb ? lb + ' lb ' : ''}${oz ? oz + ' oz' : ''}`.trim() : '';
    const dimPart = l && w && h ? `${l}" × ${w}" × ${h}"` : '';
    const packageDesc = [wtPart, dimPart].filter(Boolean).join(' · ');

    const options = [];
    const seen = new Set();

    // Primary selected customer-facing quote
    const selCarrier = $('selected-carrier')?.textContent?.trim() || '';
    const selService = $('selected-service')?.textContent?.trim() || '';
    const selTime = $('selected-time')?.textContent?.trim() || '';
    const selPrice = $('total-price')?.textContent?.trim() || '';
    if (selPrice && (selCarrier || selService)) {
      const key = `${selCarrier}|${selService}|${selPrice}`;
      seen.add(key);
      options.push({ carrier: selCarrier, service: selService, transit: selTime, customerPrice: selPrice, selected: true });
    }

    // Also include other visible customer-price rate options (live rate buttons or manual cards)
    for (const rateNode of document.querySelectorAll('#automatic-results .rate-option')) {
      const carrier = rateNode.querySelector('.rate-carrier, .carrier-tag')?.textContent?.trim() || '';
      const service = rateNode.querySelector('.rate-service, strong')?.textContent?.trim() || '';
      const transit = rateNode.querySelector('.rate-time, small')?.textContent?.trim() || '';
      const price = rateNode.querySelector('.rate-price, .customer-price')?.textContent?.trim() || '';
      if (!price || !price.includes('$')) continue;
      const key = `${carrier}|${service}|${price}`;
      if (seen.has(key)) continue;
      seen.add(key);
      options.push({ carrier, service, transit, customerPrice: price, selected: false });
      if (options.length >= 6) break;
    }

    return {
      businessName,
      storePhone,
      storeAddress,
      storeCityState,
      quoteRef: `EST-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(new Date().getHours()).padStart(2, '0')}${String(new Date().getMinutes()).padStart(2, '0')}`,
      route,
      packageDesc,
      options,
      generatedAt: Date.now()
    };
  }

  function renderSheet(data) {
    sheet.replaceChildren();
    const head = el('header', undefined, 'qs-head');
    const left = el('div');
    left.append(
      el('p', data.businessName, 'qs-store'),
      el('h3', 'Shipping Price Estimate'),
      el('p', [data.storeAddress || data.storeCityState, data.storePhone].filter(Boolean).join(' · '), 'qs-meta')
    );
    const right = el('div', undefined, 'qs-date');
    right.append(
      el('strong', new Date(data.generatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })),
      el('span', `${data.quoteRef} · Valid today (USD)`)
    );
    head.append(left, right);

    const summary = el('dl', undefined, 'qs-summary');
    if (data.route) {
      const d = el('div'); d.append(el('dt', 'Route'), el('dd', data.route)); summary.append(d);
    }
    if (data.packageDesc) {
      const d = el('div'); d.append(el('dt', 'Package'), el('dd', data.packageDesc)); summary.append(d);
    }

    sheet.append(head, summary);

    if (!data.options.length) {
      sheet.append(el('p', 'Enter package details and choose a carrier price on the counter first, then open this estimate to print or copy for the customer.', 'qs-empty'));
    } else {
      const tbl = el('table', undefined, 'qs-table');
      const th = el('thead');
      const hr = el('tr');
      for (const c of ['Carrier & Service', 'Estimated Transit', 'Customer Price']) hr.append(el('th', c));
      th.append(hr);
      const tb = el('tbody');
      for (const opt of data.options) {
        const tr = el('tr', undefined, opt.selected ? 'is-selected' : '');
        tr.append(
          el('td', [opt.carrier, opt.service].filter(Boolean).join(' — ')),
          el('td', opt.transit || 'Per carrier schedule'),
          el('td', opt.customerPrice, 'qs-price')
        );
        tb.append(tr);
      }
      tbl.append(th, tb);
      sheet.append(tbl);
    }

    sheet.append(el('p', 'Customer-facing estimate before applicable sales tax. Final price is confirmed when the physical package is weighed, measured, and paid at the register.', 'qs-footnote'));
  }

  copyBtn.addEventListener('click', () => {
    if (!lastData) return;
    const text = formatQuoteSheetText(lastData);
    navigator.clipboard?.writeText(text).then(
      () => {
        copyBtn.textContent = 'Copied!';
        setTimeout(() => { copyBtn.textContent = 'Copy text'; }, 1800);
        announce?.('Copied customer shipping estimate to clipboard.');
      },
      () => announce?.('Could not access clipboard.')
    );
  });

  printBtn.addEventListener('click', () => {
    document.body.dataset.printingQuote = 'true';
    const cleanup = () => {
      delete document.body.dataset.printingQuote;
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 2500);
  });

  function open() {
    lastData = collectEstimateData();
    renderSheet(lastData);
    if (!dialog.open) dialog.showModal();
  }

  instance = { open, close: () => dialog.close(), dialog };
  return instance;
}
