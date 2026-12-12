/**
 * Counter-side Customer Display Address Confirmation & Signature bridge.
 * Uses same-origin BroadcastChannel('shipsimple-customer-display') to send the
 * current delivery address to the customer-facing monitor and receive live confirmation.
 */

const $ = id => document.getElementById(id);

export function initCustomerAddressConfirm({ getContext, getCustomerRates, getPackageSummary, announce } = {}) {
  const anchor = document.querySelector('.customer-save-row');
  if (!anchor || $('send-address-confirm')) return null;

  const wrap = document.createElement('div');
  wrap.className = 'customer-confirm-row';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'send-address-confirm';
  btn.className = 'secondary-button customer-confirm-btn';
  btn.textContent = 'Confirm address on customer display';
  btn.title = 'Show the delivery address on the customer-facing display so they can verify and sign.';

  const badge = document.createElement('span');
  badge.id = 'address-confirm-badge';
  badge.className = 'customer-confirm-badge';
  badge.setAttribute('role', 'status');
  badge.setAttribute('aria-live', 'polite');
  badge.hidden = true;

  wrap.append(btn, badge);
  anchor.after(wrap);

  let channel = null;
  let pendingRequest = null;

  const setBadge = (text, state = '') => {
    badge.textContent = text || '';
    badge.dataset.state = state;
    badge.hidden = !text;
  };

  const clearConfirmation = () => {
    pendingRequest = null;
    setBadge('');
  };

  const buildPayload = () => {
    const street1 = $('destinationStreet')?.value?.trim() || '';
    const street2 = $('destinationStreet2')?.value?.trim() || '';
    const city = $('destinationCity')?.value?.trim() || '';
    const state = $('destinationState')?.value?.trim() || '';
    const postal = $('destination')?.value?.trim() || '';
    const countrySelect = $('country');
    const countryText = countrySelect?.selectedOptions?.[0]?.textContent?.trim() || countrySelect?.value || 'United States';
    const recipientName = $('counter-recipient-name')?.value?.trim() || '';
    const recipientCompany = $('counter-recipient-company')?.value?.trim() || '';
    const phone = $('counter-recipient-phone')?.value?.trim() || '';
    const senderName = $('counter-sender-name')?.value?.trim() || '';
    const businessName = getContext?.()?.state?.settings?.businessName || 'ToughShip Counter';
    const cityState = [city, state].filter(Boolean).join(', ');
    const cityStateZip = [cityState, postal].filter(Boolean).join(' ').trim();
    const selected = getCustomerRates?.().options.find(option => option.selected);
    const serviceSummary = [selected?.carrierName, selected?.serviceName].filter(Boolean).join(' · ');
    const declaredRaw = $('declaredValue')?.value?.trim() || '';
    const declaredNum = Number(declaredRaw.replace(/[$,\s]/g, ''));
    const declaredValueSummary = declaredRaw && Number.isFinite(declaredNum) && declaredNum > 0
      ? `Declared value: $${declaredNum.toFixed(2)}`
      : 'Standard carrier coverage (no extra declared value)';
    const hasStorePacking = [...document.querySelectorAll('#packing-choices .packing-quantity input, #packing-choices [data-quantity]')].some(el => Number(el.value || el.dataset?.quantity || 0) > 0);
    const packingLabel = hasStorePacking ? 'Store-packed by counter staff' : 'Customer-packed box';

    if (!street1 && !cityStateZip) return null;

    return {
      schema: 'shipsimple-display-address-confirm-v1',
      requestId: (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()),
      businessName,
      senderName,
      recipientName: recipientName || recipientCompany || 'Recipient',
      recipientCompany: recipientName ? recipientCompany : '',
      streetLines: [street1, street2].filter(Boolean),
      cityStateZip,
      country: countryText,
      phone,
      packageSummary: typeof getPackageSummary === 'function' ? getPackageSummary() : '',
      serviceSummary,
      declaredValueSummary,
      packingLabel
    };
  };

  const retirePending = () => { if (pendingRequest) clearConfirmation(); };
  document.addEventListener('shipsimple:display-rates-request', retirePending);
  if (typeof BroadcastChannel === 'function') {
    channel = new BroadcastChannel('shipsimple-customer-display');
    channel.addEventListener('message', event => {
      const msg = event.data;
      if (msg?.schema === 'shipsimple-display-rates-v1') return retirePending();
      if (msg?.schema === 'shipsimple-display-ready' && pendingRequest) {
        try { channel.postMessage(pendingRequest); } catch {}
        return;
      }
      if (msg?.schema === 'shipsimple-display-address-confirmed-v1' && pendingRequest && msg.requestId === pendingRequest.requestId) {
        const at = new Date(msg.confirmedAt || Date.now()).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        if (msg.confirmed) {
          const termsNote = msg.hazmatConfirmed && msg.termsAccepted ? 'Address, hazmat & terms' : 'Address';
          setBadge(msg.signed ? `${termsNote} confirmed & signed by customer (${at})` : `${termsNote} confirmed by customer (${at})`, 'confirmed');
          announce?.('Customer confirmed the delivery address, hazmat declaration, and shipping terms on the customer display.');
        } else {
          setBadge(`Customer asked for an address correction (${at})`, 'declined');
          announce?.('Customer requested a correction to the delivery address.');
        }
        pendingRequest = null;
      }
    });
  }

  btn.addEventListener('click', () => {
    const payload = buildPayload();
    if (!payload) {
      setBadge('Enter the street address or ZIP code first.', 'error');
      $('destinationStreet')?.focus();
      return;
    }
    pendingRequest = payload;
    try {
      window.open('./customer-display.html', 'shipsimple-customer-display');
    } catch {}
    try {
      channel?.postMessage(payload);
      setTimeout(() => { if (pendingRequest?.requestId === payload.requestId) channel?.postMessage(payload); }, 650);
    } catch {}
    setBadge('Sent to customer display — waiting for confirmation…', 'waiting');
    announce?.('Sent delivery address to the customer display for verification.');
  });

  for (const id of ['counter-recipient-name', 'counter-recipient-company', 'counter-recipient-phone', 'destinationStreet', 'destinationStreet2', 'destinationCity', 'destinationState', 'destination', 'country']) {
    for (const ev of ['input', 'change']) {
      $(id)?.addEventListener(ev, clearConfirmation);
    }
  }
  $('confirm-reset')?.addEventListener('click', clearConfirmation);
  document.addEventListener('shipsimple:address-filled', clearConfirmation);

  return { clearConfirmation };
}
