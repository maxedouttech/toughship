import {icon} from './counter-icons.mjs';
import {formatMoney} from './quote-core.mjs';
import {watchCustomerRates} from './customer-display-rates.mjs';

const $ = id => document.getElementById(id);
const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
};

// One instant in the store's time zone for both the printed date and reference.
export function estimateStamp(generatedAt, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23',
  }).formatToParts(generatedAt);
  const {year, month, day, hour, minute} = Object.fromEntries(parts.map(({type, value}) => [type, value]));
  return {
    date: new Date(generatedAt).toLocaleDateString('en-US', {timeZone, month:'short', day:'numeric', year:'numeric'}),
    ref: `EST-${year}${month}${day}-${hour}${minute}`,
  };
}

function serviceLabel({carrier, service}, separator = ' ') {
  if (carrier && service?.toLowerCase().startsWith(carrier.toLowerCase() + ' ')) return service;
  return [carrier, service].filter(Boolean).join(separator);
}

/**
 * Pure helper to format a customer-facing plain-text shipping estimate.
 * Never includes wholesale carrier cost or store markup percentages.
 */
export function formatQuoteSheetText({
  businessName = 'ToughShip Counter',
  storePhone = '',
  route = '',
  packageDesc = '',
  options = [],
  generatedAt = Date.now(),
  timeZone
} = {}) {
  const lines = [
    `${businessName} — Shipping Estimate`,
    `Date: ${estimateStamp(generatedAt, timeZone).date}`
  ];
  if (route) lines.push(`Route: ${route}`);
  if (packageDesc) lines.push(`Package: ${packageDesc}`);
  lines.push('');
  if (options.length) {
    lines.push('Estimated Shipping Options (USD, before sales tax):');
    for (const opt of options) {
      const parts = [serviceLabel(opt), opt.transit ? `(${opt.transit})` : '', `— ${opt.customerPrice}`].filter(Boolean);
      lines.push(`• ${parts.join(' ')}`);
    }
  } else {
    lines.push('Select a shipping option at the counter to finalize pricing.');
  }
  lines.push('');
  lines.push('Prices may change. Recheck the price, weight and dimensions before purchasing a label.');
  if (storePhone) lines.push(`Questions? Call ${storePhone}`);
  return lines.join('\n');
}

let instance;
export const openQuoteSheet = () => instance?.open();

export function initQuoteSheetUI({ getContext = () => ({}), getCustomerRates, announce } = {}) {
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
  let review;

  function collectEstimateData(rates) {
    const context = getContext();
    const settings = context?.state?.settings || {};
    const businessName = settings.businessName || settings.origin?.company || 'ToughShip Counter';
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

    const boxes = context?.shipment?.packages || [context?.shipment || {}];
    const packageDesc = boxes.map(({weightLb, weightOz, length, width, height}, index) => {
      const weight = [Number(weightLb) ? weightLb + ' lb' : '', Number(weightOz) ? weightOz + ' oz' : ''].filter(Boolean).join(' ');
      const size = length && width && height ? `${length}" × ${width}" × ${height}"` : '';
      return [boxes.length > 1 ? 'Box ' + (index + 1) : '', weight, size].filter(Boolean).join(' · ');
    }).join(' / ');

    const options = [];
    const seen = new Set();
    for (const rate of [...rates].sort((a,b) => Number(b.selected) - Number(a.selected))) {
      const key = JSON.stringify([rate.carrier, rate.serviceName, rate.totalCents]);
      if (seen.has(key)) continue;
      seen.add(key);
      options.push({
        carrier: rate.carrierName, service: rate.serviceName, transit: rate.deliveryText,
        customerPrice: formatMoney(rate.totalCents), selected: rate.selected,
      });
      if (options.length >= 6) break;
    }

    return {
      businessName,
      storePhone,
      storeAddress,
      storeCityState,
      timeZone: settings.origin?.timeZone,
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
    const stamp = estimateStamp(data.generatedAt, data.timeZone);
    right.append(
      el('strong', stamp.date),
      el('span', `${stamp.ref} · Estimate (USD)`)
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
          el('td', serviceLabel(opt, ' — ')),
          el('td', opt.transit || 'Per carrier schedule'),
          el('td', opt.customerPrice, 'qs-price')
        );
        tb.append(tr);
      }
      tbl.append(th, tb);
      sheet.append(tbl);
    }

    sheet.append(el('p', 'Estimate before applicable sales tax. Prices may change. Recheck the price, weight and dimensions before purchasing a label.', 'qs-footnote'));
  }

  copyBtn.addEventListener('click', () => {
    if (!review?.check()) return;
    if (!navigator.clipboard?.writeText) {
      announce?.('Could not access clipboard.');
      return;
    }
    const text = formatQuoteSheetText(lastData);
    navigator.clipboard.writeText(text).then(
      () => {
        copyBtn.textContent = 'Copied!';
        setTimeout(() => { copyBtn.textContent = 'Copy text'; }, 1800);
        announce?.('Copied customer shipping estimate to clipboard.');
      },
      () => announce?.('Could not access clipboard.')
    );
  });

  printBtn.addEventListener('click', () => {
    if (!review?.check()) return;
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
    review?.close();
    const snapshot = getCustomerRates?.();
    lastData = collectEstimateData(snapshot?.options || []);
    renderSheet(lastData);
    copyBtn.textContent = 'Copy text';
    copyBtn.disabled = printBtn.disabled = !lastData.options.length;
    if (lastData.options.length) {
      review = watchCustomerRates(snapshot, () => {
        lastData = null;
        copyBtn.disabled = printBtn.disabled = true;
        sheet.replaceChildren(el('p', 'Shipping options changed or expired. Close this estimate and review the current prices before sharing.', 'qs-empty'));
      });
    }
    if (!dialog.open) dialog.showModal();
  }
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    review?.close();
    review = null;
    lastData = null;
    sheet.replaceChildren();
  });

  instance = { open, close: () => dialog.close(), dialog };
  return instance;
}
