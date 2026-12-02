// ToughShip 3.0 Customer Counter Kiosk Script
import {initDesktopLifecycleClient} from './lifecycle-client.mjs';
initDesktopLifecycleClient();
const $ = id => document.getElementById(id);
let csrfToken = '';

async function boot() {
  try {
    const [infoRes, sessRes] = await Promise.all([
      fetch('/api/kiosk/info', {cache: 'no-store'}),
      fetch('/api/session', {cache: 'no-store', credentials: 'same-origin'}),
    ]);
    if (infoRes.ok) {
      const info = await infoRes.json();
      if (info.businessName) $('kiosk-store-name').textContent = info.businessName + ' · Express Check-In';
    }
    if (sessRes.ok) {
      const sess = await sessRes.json();
      if (sess?.csrfToken) csrfToken = sess.csrfToken;
    }
  } catch { /* ignore */ }
}

$('kiosk-form').addEventListener('submit', async event => {
  event.preventDefault();
  const errEl = $('kiosk-error');
  const btn = $('k-submit');
  errEl.hidden = true;
  btn.disabled = true;
  btn.textContent = 'Sending to counter…';

  try {
    const payload = {
      senderName: $('k-sender-name').value.trim(),
      senderPhone: $('k-sender-phone').value.trim(),
      senderEmail: $('k-sender-email').value.trim(),
      recipientName: $('k-rec-name').value.trim(),
      recipientCompany: $('k-rec-company').value.trim(),
      street1: $('k-rec-street1').value.trim(),
      street2: $('k-rec-street2').value.trim(),
      city: $('k-rec-city').value.trim(),
      state: $('k-rec-state').value.trim(),
      postalCode: $('k-rec-postal').value.trim(),
      country: $('k-rec-country').value,
      contents: $('k-contents').value.trim(),
      declaredValue: $('k-value').value.trim(),
      servicePref: $('k-pref').value,
    };

    const res = await fetch('/api/kiosk/submit', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...(csrfToken ? {'X-CSRF-Token': csrfToken} : {}),
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not check in. Please check the required fields.');

    $('kiosk-ticket-code').textContent = data.ticket || 'K-READY';
    $('kiosk-form-card').hidden = true;
    $('kiosk-success-card').hidden = false;
  } catch (error) {
    errEl.textContent = error.message;
    errEl.hidden = false;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Send to Counter Clerk →';
  }
});

$('k-another').addEventListener('click', () => {
  $('kiosk-form').reset();
  $('kiosk-success-card').hidden = true;
  $('kiosk-form-card').hidden = false;
  $('k-sender-name').focus();
});

void boot();
