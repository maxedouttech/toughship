// ToughShip 3.0 Customer Counter Kiosk Script
const $ = id => document.getElementById(id);
const form = $('kiosk-form');
// Only the register server stamps its HTML. The isolated LAN kiosk has no
// desktop modules, register session or access to the register APIs.
const isRegister = Boolean(document.querySelector('meta[name="shipsimple-release"]')?.content);
if (isRegister) {
  void import('./lifecycle-client.mjs').then(client => client.initDesktopLifecycleClient()).catch(() => {});
}

async function submissionHeaders() {
  const headers = {'Content-Type': 'application/json'};
  if (isRegister) {
    await import('./release-client.mjs');
    const response = await fetch('/api/session', {cache: 'no-store', credentials: 'same-origin'});
    const session = response.ok && await response.json();
    if (!session?.csrfToken) throw new Error('Could not reach the counter. Please ask the clerk for help.');
    headers['X-CSRF-Token'] = session.csrfToken;
  }
  return headers;
}

async function boot() {
  try {
    const infoRes = await fetch('/api/kiosk/info', {cache: 'no-store'});
    if (infoRes.ok) {
      const info = await infoRes.json();
      if (info.businessName) $('kiosk-store-name').textContent = info.businessName + ' · Express Check-In';
    }
  } catch { /* ignore */ }
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const errEl = $('kiosk-error');
  const btn = $('k-submit');
  if (btn.disabled || $('kiosk-form-card').hidden) return;
  errEl.hidden = true;
  errEl.textContent = '';
  btn.disabled = true;
  form.inert = true;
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

    const headers = await submissionHeaders();
    const res = await fetch('/api/kiosk/submit', {
      method: 'POST',
      credentials: 'same-origin',
      headers,
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not check in. Please check the required fields.');

    if (!/^K-\d{4}$/.test(data.ticket)) {
      throw new Error('No ticket number was confirmed. Ask the clerk to check before sending again.');
    }
    form.reset();
    $('kiosk-ticket-code').textContent = data.ticket;
    $('kiosk-form-card').hidden = true;
    $('kiosk-success-card').hidden = false;
    $('k-another').focus();
  } catch (error) {
    errEl.textContent = error.message;
    errEl.hidden = false;
  } finally {
    form.inert = false;
    btn.disabled = false;
    btn.textContent = 'Send to Counter Clerk →';
  }
});

$('k-another').addEventListener('click', () => {
  if ($('kiosk-success-card').hidden) return;
  $('kiosk-ticket-code').textContent = '';
  $('kiosk-success-card').hidden = true;
  $('kiosk-form-card').hidden = false;
  $('k-sender-name').focus();
});

void boot();
