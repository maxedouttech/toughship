// ShipSimple 3.2 Counter-side Bridge for Tap-to-Choose Shipping Rate Cards on Monitor 2
import {buildCustomerRateCards} from './customer-display-rates-core.mjs';

const $ = id => document.getElementById(id);

function parseDollarsToCents(text) {
  const m = String(text ?? '').match(/\$?\s*(\d{1,5}(?:,\d{3})*(?:\.\d{2})?)/);
  if (!m) return 0;
  const num = Number(m[1].replace(/,/g, ''));
  return Number.isFinite(num) && num > 0 ? Math.round(num * 100) : 0;
}

function scrapeLiveDisplayedQuotes() {
  const quotes = [];
  // 1. Automatic EasyPost / live rate cards
  const autoButtons = document.querySelectorAll('#automatic-results [data-quote-id], #automatic-results .rate-option, #automatic-results .automatic-rate');
  for (const node of autoButtons) {
    const id = node.dataset?.quoteId || node.getAttribute('data-quote-id') || '';
    const text = node.textContent || '';
    const totalCents = parseDollarsToCents(text);
    if (!totalCents) continue;
    const carrierMatch = text.match(/\b(UPS|FedEx|USPS|DHL)\b/i);
    const carrier = carrierMatch ? carrierMatch[1].toLowerCase() : 'carrier';
    const serviceEl = node.querySelector('strong, .service-name, h4');
    const serviceName = serviceEl?.textContent?.trim() || text.split('$')[0].trim().slice(0, 60) || 'Shipping';
    const etaMatch = text.match(/(\d+)\s*(?:business\s*)?day/i);
    quotes.push({
      optionId: id || `auto-${quotes.length + 1}`,
      carrier,
      serviceName,
      totalCents,
      deliveryDays: etaMatch ? Number(etaMatch[1]) : null,
      _element: node,
    });
  }

  // 2. Manual carrier quote cards (#carrier-cards)
  if (!quotes.length) {
    const cards = document.querySelectorAll('#carrier-cards .carrier-card');
    for (const card of cards) {
      const brand = card.querySelector('.carrier-brand')?.textContent?.trim() || '';
      const priceInput = card.querySelector('input[inputmode="decimal"], input[type="number"]');
      const serviceInput = card.querySelector('input[type="text"], input:not([inputmode="decimal"])');
      const selectBtn = card.querySelector('.select-quote');
      const rawVal = parseDollarsToCents(priceInput?.value || card.querySelector('.rate-status')?.textContent || '');
      if (!rawVal) continue;
      quotes.push({
        optionId: `manual-${brand.toLowerCase() || quotes.length + 1}`,
        carrier: brand.toLowerCase(),
        carrierName: brand || 'Carrier',
        serviceName: serviceInput?.value?.trim() || `${brand} Shipping`,
        totalCents: rawVal,
        _element: selectBtn || card,
      });
    }
  }
  return quotes;
}

export function initCustomerDisplayRates({getContext, announce} = {}) {
  const anchor = document.querySelector('.price-panel .receipt-heading') || document.querySelector('.carriers-panel .section-heading');
  if (!anchor || $('send-rates-display')) return null;

  const bar = document.createElement('div');
  bar.className = 'customer-confirm-row';
  bar.style.margin = '10px 0 6px';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'send-rates-display';
  btn.className = 'secondary-button';
  btn.textContent = 'Show rate options on customer display';
  btn.title = 'Push top shipping choices to Monitor 2 so the customer can tap the speed & price they want.';

  const status = document.createElement('span');
  status.id = 'rates-display-status';
  status.className = 'customer-confirm-badge';
  status.setAttribute('role', 'status');
  status.hidden = true;

  bar.append(btn, status);
  anchor.after(bar);

  let channel = null;
  let pendingRequest = null;
  let lastElements = new Map();

  const setStatus = (msg, state = '') => {
    status.textContent = msg || '';
    status.dataset.state = state;
    status.hidden = !msg;
  };

  if (typeof BroadcastChannel === 'function') {
    channel = new BroadcastChannel('shipsimple-customer-display');
    channel.addEventListener('message', event => {
      const msg = event.data;
      if (msg?.schema === 'shipsimple-display-ready' && pendingRequest) {
        try { channel.postMessage(pendingRequest); } catch {}
        return;
      }
      if (msg?.schema === 'shipsimple-display-rate-chosen-v1' && pendingRequest && msg.requestId === pendingRequest.requestId) {
        const priceStr = `$${((Number(msg.totalCents) || 0) / 100).toFixed(2)}`;
        setStatus(`Customer tapped: ${msg.carrierName} ${msg.serviceName} (${priceStr})`, 'confirmed');
        announce?.(`Customer selected ${msg.carrierName} ${msg.serviceName} (${priceStr}) on the customer display.`);
        const target = lastElements.get(msg.optionId);
        if (target && typeof target.click === 'function') {
          try { target.click(); } catch {}
        }
        pendingRequest = null;
      }
    });
  }

  btn.addEventListener('click', () => {
    const rawQuotes = scrapeLiveDisplayedQuotes();
    const cards = buildCustomerRateCards(rawQuotes, {maxCards: 4});
    if (!cards.length) {
      setStatus('Enter or fetch at least one carrier shipping rate first.', 'error');
      return;
    }
    lastElements = new Map();
    for (const q of rawQuotes) {
      if (q.optionId && q._element) lastElements.set(q.optionId, q._element);
    }
    const city = $('destinationCity')?.value?.trim() || '';
    const state = $('destinationState')?.value?.trim() || '';
    const postal = $('destination')?.value?.trim() || '';
    const destinationSummary = [[city, state].filter(Boolean).join(', '), postal].filter(Boolean).join(' ');
    const payload = {
      schema: 'shipsimple-display-rates-v1',
      requestId: (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()),
      businessName: getContext?.()?.state?.settings?.businessName || 'ShipSimple Counter',
      destinationSummary,
      options: cards,
    };
    pendingRequest = payload;
    try { window.open('./customer-display.html', 'shipsimple-customer-display'); } catch {}
    try {
      channel?.postMessage(payload);
      setTimeout(() => { if (pendingRequest?.requestId === payload.requestId) channel?.postMessage(payload); }, 650);
    } catch {}
    setStatus(`Sent ${cards.length} shipping option${cards.length === 1 ? '' : 's'} to Monitor 2 — waiting for customer tap…`, 'waiting');
    announce?.(`Sent ${cards.length} shipping rate cards to the customer display.`);
  });

  return {
    sendQuotes(quotes) {
      const cards = buildCustomerRateCards(quotes, {maxCards: 4});
      if (!cards.length) return false;
      const payload = {
        schema: 'shipsimple-display-rates-v1',
        requestId: (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()),
        businessName: getContext?.()?.state?.settings?.businessName || 'ShipSimple Counter',
        options: cards,
      };
      pendingRequest = payload;
      try { channel?.postMessage(payload); } catch {}
      return true;
    },
  };
}
