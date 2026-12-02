// ShipSimple 3.0 Clerk Walk-In Kiosk Queue & Printable Counter QR Tent Card UI
import {icon} from './counter-icons.mjs';
import {renderQrSvg} from './qr-svg-core.mjs';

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

export function applyKioskEntryToShipForm(entry) {
  if (!entry) return;
  setFieldValue('counter-sender-name', entry.sender?.name || '');
  setFieldValue('counter-sender-phone', entry.sender?.phone || '');
  setFieldValue('counter-sender-email', entry.sender?.email || '');

  setFieldValue('country', entry.recipient?.country || 'US');
  setFieldValue('destinationName', entry.recipient?.name || '');
  setFieldValue('destinationCompany', entry.recipient?.company || '');
  setFieldValue('destinationStreet1', entry.recipient?.street1 || '');
  setFieldValue('destinationStreet2', entry.recipient?.street2 || '');
  setFieldValue('destinationCity', entry.recipient?.city || '');
  setFieldValue('destinationState', entry.recipient?.state || '');
  setFieldValue('destination', entry.recipient?.postalCode || '');

  if (entry.package?.contents) setFieldValue('contents', entry.package.contents);
  if (entry.package?.declaredValue) setFieldValue('declaredValue', entry.package.declaredValue);
  if (entry.package?.signature) setFieldValue('signature', entry.package.signature);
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
  const qrHeading = el('h3', 'Customer Check-In QR');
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
  const lanHint = el('p', 'Local tablet mode only. Enable Phone Wi-Fi QR (isolated port, zero store data access) so walk-ins can scan on their own phones.', 'kq-meta');
  const printTentBtn = el('button', undefined, 'secondary-button');
  printTentBtn.type = 'button';
  printTentBtn.append(icon('printer', 17), el('span', 'Print Counter QR Sign'));
  qrActions.append(openTabBtn, lanToggleBtn, printTentBtn, lanHint);
  qrCard.append(qrHeading, qrBox, urlText, qrActions);

  const listCard = el('section', undefined, 'kq-list-card');
  const listHeading = el('h3', 'Waiting Walk-In Customers');
  const listBody = el('div');
  listCard.append(listHeading, listBody);
  layout.append(qrCard, listCard);

  const printTent = el('section', undefined, 'kq-print-tent');
  dialog.append(head, layout, printTent);
  document.body.append(dialog);

  let currentKioskUrl = location.origin + '/kiosk.html';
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

  function renderQr(url) {
    currentKioskUrl = url || (location.origin + '/kiosk.html');
    urlText.textContent = currentKioskUrl;
    try {
      qrBox.innerHTML = renderQrSvg(currentKioskUrl, {pixelSize: 210});
    } catch {
      qrBox.textContent = currentKioskUrl;
    }
    const storeName = getContext?.()?.state?.settings?.businessName || 'ShipSimple Counter';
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

  async function refresh({silent = false} = {}) {
    try {
      const data = await api('/api/kiosk/queue', undefined, 'GET');
      const entries = Array.isArray(data?.entries) ? data.entries : [];
      document.dispatchEvent(new CustomEvent('shipsimple:kiosk-queue-count', {detail: {count: entries.length}}));

      lanEnabled = data?.lan?.enabled === true;
      lanToggleBtn.replaceChildren(icon('international', 17), el('span', lanEnabled ? `Phone Wi-Fi QR: ON (:${data.lan.port})` : 'Enable Phone Wi-Fi QR'));
      lanHint.textContent = lanEnabled
        ? `Isolated customer kiosk listening on LAN port ${data.lan.port} — customers on store Wi-Fi can scan the QR code above. Zero store data exposed.`
        : 'Local tablet mode only. Enable Phone Wi-Fi QR (isolated port, zero store data access) so walk-ins can scan on their own phones.';

      const preferredUrl = (lanEnabled && data?.lanUrls && data.lanUrls[0]) || data?.localUrl || (location.origin + '/kiosk.html');
      renderQr(preferredUrl);

      if (!dialog.open && silent) return entries.length;
      listBody.replaceChildren();
      if (!entries.length) {
        listBody.append(el('p', 'No walk-in customers waiting in the kiosk queue yet. Open the Kiosk Tablet Screen or print the counter QR sign so customers can enter their own address while waiting.', 'kq-meta'));
        return 0;
      }

      for (const entry of entries) {
        const row = el('article', undefined, 'kq-row');
        const info = el('div');
        const top = el('div');
        top.append(el('span', entry.ticket, 'kq-ticket'), el('strong', `${entry.sender.name} → ${entry.recipient.name}`));
        const addr = `${entry.recipient.street1}${entry.recipient.street2 ? ' ' + entry.recipient.street2 : ''}, ${entry.recipient.city}, ${entry.recipient.state} ${entry.recipient.postalCode} (${entry.recipient.country})`;
        const extra = [
          entry.package?.contents ? `Contents: ${entry.package.contents}` : '',
          entry.package?.declaredValue ? `Value: $${entry.package.declaredValue}` : '',
          entry.package?.servicePref ? `Pref: ${entry.package.servicePref}` : '',
        ].filter(Boolean).join(' · ');
        info.append(top, el('p', addr, 'kq-meta'));
        if (extra) info.append(el('p', extra, 'kq-meta'));

        const actions = el('div', undefined, 'kq-row-actions');
        const loadBtn = el('button', 'Load into Ship Form', 'primary-button');
        loadBtn.type = 'button';
        loadBtn.addEventListener('click', async () => {
          try {
            const res = await api(`/api/kiosk/queue/${encodeURIComponent(entry.id)}/claim`, {});
            applyKioskEntryToShipForm(res.entry || entry);
            dialog.close();
            onLoadEntry?.(res.entry || entry);
            announce?.(`Loaded walk-in ticket ${entry.ticket} into the Ship form.`);
            void refresh({silent: true});
          } catch (error) {
            announce?.(error.message || 'Could not load kiosk ticket.');
          }
        });

        const dismissBtn = el('button', 'Clear', 'secondary-button');
        dismissBtn.type = 'button';
        dismissBtn.addEventListener('click', async () => {
          try {
            await api(`/api/kiosk/queue/${encodeURIComponent(entry.id)}`, {}, 'DELETE');
            void refresh();
          } catch (error) {
            announce?.(error.message || 'Could not clear kiosk ticket.');
          }
        });

        actions.append(loadBtn, dismissBtn);
        row.append(info, actions);
        listBody.append(row);
      }
      return entries.length;
    } catch {
      return 0;
    }
  }

  refreshBtn.addEventListener('click', () => void refresh());

  // Gentle background polling every 12s while page is visible
  const poll = setInterval(() => {
    if (document.visibilityState === 'visible') void refresh({silent: true});
  }, 12000);
  window.addEventListener('beforeunload', () => clearInterval(poll));

  void refresh({silent: true});

  return {
    open() {
      if (!dialog.open) dialog.showModal();
      void refresh();
    },
    openTablet() {
      window.open('/kiosk.html', 'shipsimple-kiosk', 'noopener');
    },
    async toggleLan() {
      if (!dialog.open) dialog.showModal();
      await refresh();
      lanToggleBtn.focus({preventScroll: true});
      lanToggleBtn.click();
    },
    async printQrSign() {
      if (!dialog.open) dialog.showModal();
      await refresh();
      printTentBtn.click();
    },
    isLanEnabled: () => lanEnabled,
    refresh,
  };
}
