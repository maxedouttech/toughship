// ToughShip 3.2 Counter-side Bridge for Tap-to-Choose Shipping Rate Cards on Monitor 2
import {buildCustomerRateCards} from './customer-display-rates-core.mjs';

const $ = id => document.getElementById(id);

// Retire a review when its shipment, price, employee or available choices
// change. Recheck synchronously as well before copying, printing or selecting.
export function watchCustomerRates(snapshot, onStale) {
  const listener = new AbortController();
  const {signal} = listener;
  const expiresAt = Math.min(...snapshot.options.map(q => q.expiresAt));
  const timer = setTimeout(stop, Math.max(0, expiresAt - Date.now()));
  function close() {
    clearTimeout(timer);
    listener.abort();
  }
  function stop() {
    if (signal.aborted) return;
    close();
    onStale();
  }
  function check() {
    if (signal.aborted) return false;
    if (snapshot.isCurrent()) return true;
    stop();
    return false;
  }
  for (const name of ['state', 'staff-entry', 'staff', 'invalidate', 'packing-changed',
    'carrier-quotes-changed', 'manual-selection', 'shipment-draft-review', 'rate-picked',
    'rates', 'easypost-services-updated']) {
    document.addEventListener('shipsimple:' + name, check, {signal});
  }
  document.addEventListener('change', check, {signal});
  $('rate-filter-reset')?.addEventListener('click', check, {signal});
  window.addEventListener('pagehide', stop, {signal});
  return {check, close, expiresAt};
}

export function initCustomerDisplayRates({getContext, getCustomerRates, announce} = {}) {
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
  const setStatus = (msg, state = '') => {
    status.textContent = msg || '';
    status.dataset.state = state;
    status.hidden = !msg;
  };

  const stale = 'Shipping options changed or expired. Check the prices and send them again.';
  function endRequest(message) {
    if (!pendingRequest) return;
    const {payload, review} = pendingRequest;
    pendingRequest = null;
    review.close();
    try { channel.postMessage({schema: 'shipsimple-display-rates-cancel-v1', requestId: payload.requestId}); } catch {}
    setStatus(message || '', message ? 'error' : '');
  }

  function publish() {
    if (pendingRequest?.phase !== 'waiting' || !pendingRequest.review.check()) return;
    try { channel.postMessage(pendingRequest.payload); }
    catch { endRequest('Could not send rates to the customer display.'); }
  }

  if (typeof BroadcastChannel === 'function') {
    channel = new BroadcastChannel('shipsimple-customer-display');
    channel.addEventListener('message', async event => {
      if (!pendingRequest) return;
      const msg = event.data;
      if (msg?.schema === 'shipsimple-display-ready') return publish();
      if (msg?.schema === 'shipsimple-display-address-confirm-v1' || msg?.schema === 'shipsimple-display-rates-v1') {
        endRequest('Another request replaced these options on the customer display.');
        return;
      }
      if (pendingRequest.phase !== 'waiting') return;
      const request = pendingRequest;
      const {payload, snapshot, review} = request;
      if (msg?.schema !== 'shipsimple-display-rate-chosen-v1' || msg.requestId !== payload.requestId) return;
      const card = payload.options.find(option => option.optionId === msg.optionId);
      if (!card || msg.totalCents !== card.totalCents || !review.check()) return;
      request.phase = 'verifying';
      setStatus('Checking the selected shipping price…', 'waiting');
      const accepted = await snapshot.select(card.optionId, () => {
        if (pendingRequest !== request || !review.check()) return false;
        // The verified selection itself updates the receipt and rate list.
        review.close();
        return true;
      }).catch(() => false);
      if (pendingRequest !== request) return;
      if (!accepted) return endRequest('Could not verify that shipping price. Review the current rates and send them again.');
      const current = getCustomerRates();
      if (!current.options.some(q => q.selected && q.optionId === card.optionId && q.totalCents === card.totalCents)) return endRequest(stale);
      request.phase = 'confirmed';
      request.review = watchCustomerRates(current, () => endRequest());
      const choice = `${card.carrierName} ${card.serviceName} ($${(card.totalCents / 100).toFixed(2)})`;
      setStatus('Customer tapped: ' + choice, 'confirmed');
      announce?.('Customer tapped ' + choice + ' on the customer display.');
    });
  }

  function sendQuotes() {
    endRequest();
    if (!channel) {
      setStatus('This browser cannot connect to the customer display.', 'error');
      return false;
    }
    const snapshot = getCustomerRates?.();
    const cards = buildCustomerRateCards(snapshot?.options, {maxCards: 4});
    if (!cards.length) {
      setStatus('Enter or fetch a current carrier price first. Test rates cannot be shared.', 'error');
      return false;
    }
    const city = $('destinationCity')?.value?.trim() || '';
    const state = $('destinationState')?.value?.trim() || '';
    const postal = $('destination')?.value?.trim() || '';
    const destinationSummary = [[city, state].filter(Boolean).join(', '), postal].filter(Boolean).join(' ');
    const review = watchCustomerRates(snapshot, () => endRequest(stale));
    const payload = {
      schema: 'shipsimple-display-rates-v1',
      requestId: crypto.randomUUID(),
      businessName: getContext?.()?.state?.settings?.businessName || 'ToughShip Counter',
      destinationSummary,
      options: cards,
      expiresAt: review.expiresAt,
    };
    document.dispatchEvent(new CustomEvent('shipsimple:display-rates-request'));
    pendingRequest = {payload, snapshot, review, phase: 'waiting'};
    try { window.open('./customer-display.html', 'shipsimple-customer-display'); } catch {}
    publish();
    if (!pendingRequest) return false;
    setTimeout(() => { if (pendingRequest?.payload === payload) publish(); }, 650);
    setStatus(`Sent ${cards.length} shipping option${cards.length === 1 ? '' : 's'} to Monitor 2 — waiting for customer tap…`, 'waiting');
    announce?.(`Sent ${cards.length} shipping rate cards to the customer display.`);
    return true;
  }
  btn.addEventListener('click', sendQuotes);
  return {sendQuotes};
}
