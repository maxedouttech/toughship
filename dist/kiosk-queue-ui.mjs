// ToughShip 3.0 Clerk Walk-In Kiosk Queue & Printable Counter QR Tent Card UI
import {icon} from './counter-icons.mjs';
import {renderQrSvg} from './qr-svg-core.mjs';
import {privateViewAllowed, privateViewIdentity} from './private-view-scope.mjs';

function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
}

function setFieldValue(id, value) {
  const node = document.getElementById(id);
  if (!node || value === undefined || value === null) return;
  node.value = String(value);
  node.dispatchEvent(new Event('input', {bubbles: true}));
  node.dispatchEvent(new Event('change', {bubbles: true}));
}

// Use the live counter's field IDs. Set the country and postal code before
// city and state because a country change can reset the destination fields.
export function kioskShipmentFields({sender, recipient, package: parcel}) {
  return {
    'counter-sender-name': sender.name,
    'counter-sender-phone': sender.phone || '',
    country: recipient.country || 'US',
    destination: recipient.postalCode,
    'counter-recipient-name': recipient.name,
    'counter-recipient-company': recipient.company || '',
    destinationStreet: recipient.street1,
    destinationStreet2: recipient.street2 || '',
    destinationCity: recipient.city,
    destinationState: recipient.state,
    contents: parcel.contents || '',
    declaredValue: parcel.declaredValue || '',
    signature: parcel.signature || 'none',
  };
}

// Check both before reserving and after the reply. The clerk may have moved on.
export function kioskTransferProblem(entry, field = id => document.getElementById(id)) {
  const fields = kioskShipmentFields(entry);
  for (const [id, value] of Object.entries(fields)) {
    const target = field(id);
    if (!target || typeof value !== 'string' || (target.maxLength > 0 && value.length > target.maxLength) ||
        (target.options && !Array.from(target.options).some(option => option.value === value))) {
      return 'This ticket needs a clerk to review its details. It is still in the walk-in line.';
    }
  }
  const contactFields = ['counter-sender-street', 'counter-sender-street2', 'counter-sender-zip',
    'counter-sender-city', 'counter-sender-state', 'counter-recipient-phone', 'counter-recipient-email'];
  const defaults = {country: 'US', signature: 'none'};
  const occupied = [...Object.keys(fields), ...contactFields].some(id => {
    const value = field(id)?.value?.trim();
    return value && value !== defaults[id];
  });
  const hasBox = ['weightLb', 'weightOz', 'length', 'width', 'height'].some(id => Number(field(id)?.value) > 0);
  if (occupied || hasBox) return 'A shipment is already open. Finish it or choose Hold Customer & Help Next before loading this ticket. The ticket is still waiting.';
  return '';
}

export function applyKioskEntryToShipForm(entry) {
  for (const [id, value] of Object.entries(kioskShipmentFields(entry))) setFieldValue(id, value);
}

// A lost or late reservation reply must never consume a ticket or overwrite a draft.
export async function transferKioskTicket({api, id, current, check = kioskTransferProblem,
  apply = applyKioskEntryToShipForm, now = Date.now}) {
  const path = '/api/kiosk/queue/' + encodeURIComponent(id);
  const start = now();
  const {entry, token} = await api(path + '/reserve', {});
  if (!current()) return;
  // Leave five seconds for the acknowledgment before the 30-second hold expires.
  const elapsed = now() - start;
  if (entry?.id !== id || !token || elapsed < 0 || elapsed >= 25000) {
    throw new Error('The ticket took too long to load. Wait 30 seconds and try again.');
  }
  const problem = check(entry);
  if (problem) throw new Error(problem);
  apply(entry);
  try {
    await api(path + '/claim', {token});
    return {entry, confirmed: true};
  } catch {
    // The fields are already filled. Never apply them twice to recover a lost reply.
    return {entry, confirmed: false};
  }
}

export function initKioskQueueUI({api, getContext, onLoadEntry, announce} = {}) {
  if (document.getElementById('kiosk-queue-dialog')) return null;

  const css = el('link');
  css.rel = 'stylesheet';
  css.href = new URL('./kiosk-queue-ui.css', import.meta.url).href;
  document.head.append(css);

  const dialog = el('dialog');
  dialog.id = 'kiosk-queue-dialog';
  dialog.setAttribute('aria-labelledby', 'kq-title');

  const head = el('div', undefined, 'kq-head');
  const title = el('h2');
  title.id = 'kq-title';
  title.append(icon('customers', 22), el('span', 'Walk-In Customer Line'));
  const headBtns = el('div', undefined, 'kq-row-actions');
  const refreshBtn = el('button', undefined, 'secondary-button');
  refreshBtn.type = 'button';
  refreshBtn.append(icon('refresh', 17), el('span', 'Refresh'));
  const closeBtn = el('button', 'Close', 'secondary-button');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', () => dialog.close());
  headBtns.append(refreshBtn, closeBtn);
  head.append(title, headBtns);

  const layout = el('div', undefined, 'kq-layout');

  const qrCard = el('section', undefined, 'kq-qr-card');
  const qrHeading = el('h3', 'Customer check-in');
  const qrBox = el('div', undefined, 'kq-qr-box');
  const urlText = el('p', '', 'kq-url');
  const qrActions = el('div', undefined, 'kq-qr-actions');
  const openTabBtn = el('button', undefined, 'primary-button');
  openTabBtn.type = 'button';
  openTabBtn.append(icon('eye', 17), el('span', 'Open Kiosk Tablet Screen'));
  const lanToggleBtn = el('button', undefined, 'secondary-button');
  lanToggleBtn.type = 'button';
  lanToggleBtn.id = 'kq-lan-toggle';
  lanToggleBtn.append(icon('international', 17), el('span', 'Enable Phone Wi-Fi QR'));
  const lanHint = el('p', 'Checking phone access…', 'kq-meta');
  const printTentBtn = el('button', undefined, 'secondary-button');
  printTentBtn.type = 'button';
  printTentBtn.append(icon('printer', 17), el('span', 'Print Counter QR Sign'));
  qrActions.append(openTabBtn, lanToggleBtn, printTentBtn, lanHint);
  qrCard.append(qrHeading, qrBox, urlText, qrActions);

  const listCard = el('section', undefined, 'kq-list-card');
  const listHeading = el('h3', 'Waiting Walk-In Customers');
  const transferMessage = el('p', '', 'kq-meta');
  transferMessage.setAttribute('role', 'alert');
  transferMessage.hidden = true;
  const listBody = el('div');
  listCard.append(listHeading, transferMessage, listBody);
  layout.append(qrCard, listCard);

  const printTent = el('section', undefined, 'kq-print-tent');
  dialog.append(head, layout, printTent);
  document.body.append(dialog);

  printTentBtn.disabled = true;
  qrBox.hidden = urlText.hidden = true;
  let lanEnabled = false;

  lanToggleBtn.addEventListener('click', async () => {
    lanToggleBtn.disabled = true;
    try {
      const res = await api('/api/kiosk/lan', {enabled: !lanEnabled});
      lanEnabled = res?.lan?.enabled === true;
      announce?.(lanEnabled
        ? `Phone Wi-Fi Kiosk active on isolated port ${res.lan.port}.`
        : 'Phone Wi-Fi Kiosk stopped.');
      await refresh();
    } catch (error) {
      announce?.(error.message || 'Unlock Owner settings first to toggle Phone Wi-Fi Kiosk.');
      lanHint.textContent = error.message || 'Owner PIN required to start/stop Phone Wi-Fi Kiosk.';
    } finally {
      lanToggleBtn.disabled = false;
    }
  });

  function renderQr(currentKioskUrl) {
    // A loopback URL would send a customer's phone to itself.
    printTentBtn.disabled = true;
    qrBox.hidden = urlText.hidden = !currentKioskUrl;
    printTent.replaceChildren();
    qrBox.replaceChildren();
    urlText.textContent = '';
    if (!currentKioskUrl) return;
    urlText.textContent = currentKioskUrl;
    try {
      qrBox.innerHTML = renderQrSvg(currentKioskUrl, {pixelSize: 210});
    } catch {
      lanHint.textContent = 'Could not create the QR code. Open the tablet screen instead.';
      return;
    }
    const storeName = getContext?.()?.state?.settings?.businessName || 'ToughShip Counter';
    printTent.replaceChildren(
      el('p', storeName.toUpperCase()),
      el('h1', 'Skip the Wait — Express Check-In'),
      el('p', 'Scan this QR code on your phone or use our counter tablet to type your shipping address while you wait in line.'),
      (() => {
        const wrap = el('div');
        try { wrap.innerHTML = renderQrSvg(currentKioskUrl, {pixelSize: 280}); } catch { /* ignore */ }
        return wrap;
      })(),
      el('p', currentKioskUrl),
    );
    printTentBtn.disabled = !printTent.querySelector('svg');
  }

  openTabBtn.addEventListener('click', () => {
    window.open('/kiosk.html', 'shipsimple-kiosk', 'noopener');
  });

  printTentBtn.addEventListener('click', () => {
    document.body.dataset.printingKioskQr = 'true';
    const cleanup = () => {
      delete document.body.dataset.printingKioskQr;
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 2000);
  });

  function activeEmployee() {
    const state = getContext()?.state;
    if (!state?.register || document.body.dataset.staffEntryRequired === 'true') return null;
    return privateViewAllowed(state, {capability: 'counter'}) ? privateViewIdentity(state) : null;
  }
  let identity = null;
  let requestNumber = 0;
  let takingTicket = false;
  dialog.addEventListener('close', () => {
    if (takingTicket) requestNumber++;
  });
  function syncEmployee() {
    const next = activeEmployee();
    if (identity === next) return;
    identity = next;
    requestNumber++;
    if (dialog.open) dialog.close();
    listBody.replaceChildren();
    renderQr(null);
    transferMessage.hidden = true;
    document.dispatchEvent(new CustomEvent('shipsimple:kiosk-queue-count', {detail: {count: 0}}));
    if (identity) void refresh({silent: true});
  }
  async function refresh({silent = false} = {}) {
    if (takingTicket) return null;
    const employee = activeEmployee();
    if (!employee) return null;
    const request = ++requestNumber;
    const current = () => employee === activeEmployee() && request === requestNumber;
    try {
      const data = await api('/api/kiosk/queue', undefined, 'GET');
      if (!current()) return null;
      const entries = Array.isArray(data?.entries) ? data.entries : [];
      document.dispatchEvent(new CustomEvent('shipsimple:kiosk-queue-count', {detail: {count: entries.length}}));

      lanEnabled = data?.lan?.enabled === true;
      lanToggleBtn.replaceChildren(icon('international', 17), el('span', lanEnabled ? `Phone Wi-Fi QR: ON (:${data.lan.port})` : 'Enable Phone Wi-Fi QR'));
      const phoneUrl = lanEnabled && data.lanUrls?.[0];
      lanHint.textContent = phoneUrl
        ? 'Test the QR code on a phone connected to store Wi-Fi before you print the sign.'
        : lanEnabled ? 'No store Wi-Fi address found. Check the connection and refresh.'
          : 'Use the tablet screen here. To print a sign for phones, the owner must first enable Phone Wi-Fi QR.';
      renderQr(phoneUrl);

      if (!dialog.open && silent) return entries.length;
      listBody.replaceChildren();
      if (!entries.length) {
        listBody.append(el('p', 'No customers waiting. New check-ins will appear here automatically.', 'kq-meta'));
        return 0;
      }

      for (const entry of entries) {
        const row = el('article', undefined, 'kq-row');
        const info = el('div');
        const top = el('div');
        top.append(el('span', entry.ticket, 'kq-ticket'), el('strong', `${entry.sender.name} → ${entry.recipient.name}`));
        const addr = `${entry.recipient.street1}${entry.recipient.street2 ? ' ' + entry.recipient.street2 : ''}, ${entry.recipient.city}, ${entry.recipient.state} ${entry.recipient.postalCode} (${entry.recipient.country})`;
        const extra = [
          entry.sender.email ? `Sender email: ${entry.sender.email}` : '',
          entry.package?.contents ? `Contents: ${entry.package.contents}` : '',
          entry.package?.declaredValue ? `Value: $${entry.package.declaredValue}` : '',
          entry.package?.servicePref ? `Preference: ${entry.package.servicePref}` : '',
        ].filter(Boolean).join(' · ');
        info.append(top, el('p', addr, 'kq-meta'));
        if (extra) info.append(el('p', extra, 'kq-meta'));

        const actions = el('div', undefined, 'kq-row-actions');
        if (entry.reserved) {
          actions.append(el('span', 'Loading at a register…', 'kq-meta'));
          row.append(info, actions);
          listBody.append(row);
          continue;
        }
        const loadBtn = el('button', 'Load into Ship Form', 'primary-button');
        loadBtn.type = 'button';
        loadBtn.addEventListener('click', async () => {
          if (!current() || takingTicket || loadBtn.disabled) return;
          const problem = kioskTransferProblem(entry);
          transferMessage.textContent = problem;
          transferMessage.hidden = !problem;
          if (problem) {
            transferMessage.scrollIntoView({block: 'nearest'});
            return;
          }
          takingTicket = true;
          loadBtn.disabled = true;
          try {
            const result = await transferKioskTicket({
              api, id: entry.id, current: () => current() && dialog.open
            });
            if (!result || !current() || !dialog.open) return;
            dialog.close();
            onLoadEntry?.(result.entry);
            announce?.(result.confirmed
              ? `Loaded walk-in ticket ${entry.ticket} into the Ship form.`
              : `Shipment filled. If ticket ${entry.ticket} reappears, clear it. Do not load it again.`);
          } catch (error) {
            loadBtn.disabled = false;
            if (current() && dialog.open) {
              transferMessage.hidden = false;
              transferMessage.textContent = error.message || 'Could not load ticket. Wait 30 seconds and try again.';
              transferMessage.scrollIntoView({block: 'nearest'});
            }
          } finally {
            takingTicket = false;
            void refresh({silent: true});
          }
        });

        const dismissBtn = el('button', 'Clear', 'secondary-button');
        dismissBtn.type = 'button';
        dismissBtn.addEventListener('click', async () => {
          if (!current() || takingTicket || dismissBtn.disabled) return;
          dismissBtn.disabled = true;
          try {
            await api(`/api/kiosk/queue/${encodeURIComponent(entry.id)}`, {}, 'DELETE');
            if (employee !== activeEmployee()) return;
            void refresh();
          } catch (error) {
            dismissBtn.disabled = false;
            if (employee === activeEmployee()) announce?.(error.message || 'Could not clear kiosk ticket.');
          }
        });

        actions.append(loadBtn, dismissBtn);
        row.append(info, actions);
        listBody.append(row);
      }
      return entries.length;
    } catch {
      if (current() && dialog.open) {
        renderQr(null);
        listBody.replaceChildren(el('p', 'Could not check the walk-in line. Refresh to try again.', 'kq-meta'));
      }
      return null;
    }
  }

  refreshBtn.addEventListener('click', () => void refresh());

  // Gentle background polling every 12s while page is visible
  const poll = setInterval(() => {
    if (document.visibilityState === 'visible') void refresh({silent: true});
  }, 12000);
  window.addEventListener('beforeunload', () => clearInterval(poll));

  for (const event of ['shipsimple:state', 'shipsimple:staff', 'shipsimple:staff-entry']) {
    document.addEventListener(event, syncEmployee);
  }
  syncEmployee();

  return {
    open() {
      if (!activeEmployee()) return;
      transferMessage.hidden = true;
      if (!dialog.open) dialog.showModal();
      void refresh();
    },
    openTablet() {
      window.open('/kiosk.html', 'shipsimple-kiosk', 'noopener');
    },
    async toggleLan() {
      if (!activeEmployee()) return;
      if (!dialog.open) dialog.showModal();
      if (await refresh() === null || !dialog.open) return;
      lanToggleBtn.focus({preventScroll: true});
      lanToggleBtn.click();
    },
    async printQrSign() {
      if (!activeEmployee()) return;
      if (!dialog.open) dialog.showModal();
      if (await refresh() === null || !dialog.open) return;
      if (printTentBtn.disabled) announce?.(lanHint.textContent);
      else printTentBtn.click();
    },
    isLanEnabled: () => lanEnabled,
    refresh,
  };
}
