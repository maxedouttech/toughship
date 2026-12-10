// ToughShip 3.0 Global Hardware Barcode Wedge & Scan-Anything Router
import {classifyBarcode} from './scan-router-core.mjs';
import {privateViewCurrent, privateViewIdentity} from './private-view-scope.mjs';

function isEditableTarget(target) {
  if (!(target instanceof Element)) return false;
  if (target.closest('input, textarea, select, [contenteditable="true"]')) return true;
  return false;
}

export function initScanRouter({
  api,
  getContext,
  openShipmentHub,
  openRegister,
  openMailboxes,
  openDropoffs,
  applyBoxPreset,
  announce,
} = {}) {
  if (document.getElementById('ss3-scan-bar')) return null;

  const bar = document.createElement('div');
  bar.id = 'ss3-scan-bar';
  bar.hidden = true;
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'Scan a barcode');

  const form = document.createElement('form');
  const input = document.createElement('input');
  input.id = 'ss3-scan-input';
  input.setAttribute('aria-label', 'Barcode, tracking number, mailbox or receipt');
  input.type = 'text';
  input.autocomplete = 'off';
  input.placeholder = 'Tracking #, SKU, #101, or receipt…';

  const goBtn = document.createElement('button');
  goBtn.type = 'submit';
  goBtn.className = 'primary-button';
  goBtn.textContent = 'Look up';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'secondary-button';
  closeBtn.textContent = 'Close';
  function closeBar() {
    bar.hidden = true;
    document.getElementById('ss3-scan-trigger')?.focus({preventScroll: true});
  }
  closeBtn.addEventListener('click', closeBar);

  const meta = document.createElement('div');
  meta.className = 'ss3-scan-meta';
  const livePreview = document.createElement('span');
  const scanHint = 'Scan a barcode or type a number and press Enter.';
  livePreview.textContent = scanHint;
  const hint = document.createElement('span');
  hint.textContent = 'Press / to open · Esc to close';
  meta.append(livePreview, hint);

  form.append(input, goBtn, closeBtn);
  bar.append(form, meta);
  document.body.append(bar);

  const toast = document.createElement('div');
  toast.id = 'ss3-scan-toast';
  toast.hidden = true;
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  document.body.append(toast);

  let toastTimer = null;
  function showToast(title, detail, actions = []) {
    clearTimeout(toastTimer);
    toast.replaceChildren();
    const h = document.createElement('strong');
    h.textContent = title;
    const p = document.createElement('div');
    p.textContent = detail;
    toast.append(h, p);
    if (actions.length) {
      const row = document.createElement('div');
      row.className = 'ss3-toast-actions';
      for (const act of actions) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = act.label;
        b.addEventListener('click', () => {
          toast.hidden = true;
          act.onClick?.();
        });
        row.append(b);
      }
      toast.append(row);
    }
    toast.hidden = false;
    toastTimer = setTimeout(() => { toast.hidden = true; }, 6500);
  }

  async function routeScan(rawValue) {
    const info = classifyBarcode(rawValue);
    if (info.kind === 'unknown' && !info.normalized) return;
    const identity = privateViewIdentity(getContext?.()?.state);
    const current = () => !getContext || privateViewCurrent(getContext()?.state, identity, {capability: 'counter'});
    if (!current()) return;

    bar.hidden = true;
    input.value = '';

    if (info.kind === 'tracking') {
      // Check fast SQLite / API lookup first if available
      let fastMatches = [];
      try {
        const res = await api?.('/api/search/fast?q=' + encodeURIComponent(info.normalized), undefined, 'GET');
        fastMatches = Array.isArray(res?.results) ? res.results : [];
      } catch { /* fallback cleanly */ }
      if (!current()) return;

      const existing = fastMatches.find(r => r.kind === 'shipment' || r.kind === 'intake');
      if (existing) {
        showToast(
          `${info.carrierName} ${info.normalized} found`,
          existing.subtitle || 'Opening matching record in Shipment Hub.',
          [
            {label: 'Open Drop-Off Intake', onClick: () => openDropoffs?.({tracking: info.normalized, carrier: info.carrier})},
          ],
        );
        openShipmentHub?.({search: info.normalized});
      } else {
        showToast(
          `New ${info.carrierName} Barcode`,
          `${info.normalized} — routing to Shipment Hub & Drop-Off lookup.`,
          [
            {label: 'Receive Drop-Off', onClick: () => openDropoffs?.({tracking: info.normalized, carrier: info.carrier})},
            {label: 'Search Hub', onClick: () => openShipmentHub?.({search: info.normalized})},
          ],
        );
        openShipmentHub?.({search: info.normalized});
      }
      announce?.(`Scanned ${info.carrierName} tracking ${info.normalized}.`);
      return;
    }

    if (info.kind === 'mailbox') {
      showToast(info.label, 'Opening Mailboxes to box #' + info.boxNumber);
      openMailboxes?.({search: info.boxNumber});
      announce?.(`Opening Mailbox ${info.boxNumber}.`);
      return;
    }

    if (info.kind === 'receipt') {
      showToast('Receipt Lookup', `Opening Register for ${info.normalized}`);
      openRegister?.({search: info.normalized});
      announce?.(`Opening receipt ${info.normalized}.`);
      return;
    }

    if (info.kind === 'retail') {
      // A box preset belongs to the shipment. Never change a hidden shipment
      // from the register or treat a failed box application as a retail scan.
      if (!document.querySelector('dialog[open]') && applyBoxPreset) {
        let preset;
        try {
          const result = await api?.('/api/counter/presets/barcode?value=' + encodeURIComponent(info.normalized), undefined, 'GET');
          preset = result?.preset;
        } catch { /* Unmatched codes still open the register for lookup. */ }
        if (!current() || document.querySelector('dialog[open]')) return;
        if (preset) {
          try {
            const message = applyBoxPreset(preset);
            showToast('Box 1 size applied', message);
            announce?.(message);
          } catch (error) {
            showToast('Check Box 1', error.message);
            announce?.(error.message);
          }
          return;
        }
      }

      showToast(info.label, `Opening Register for ${info.normalized}.`, [
        {label: 'Search Shipment Hub', onClick: () => openShipmentHub?.({search: info.normalized})},
      ]);
      openRegister?.({scanCode: info.normalized});
      announce?.(`Opening Register for ${info.normalized}.`);
      return;
    }

    showToast('General Barcode Lookup', `Searching Shipment Hub for ${info.normalized}`);
    openShipmentHub?.({search: info.normalized});
  }

  input.addEventListener('input', () => {
    const info = classifyBarcode(input.value);
    if (!input.value.trim()) {
      livePreview.textContent = scanHint;
    } else {
      livePreview.textContent = `Detected: ${info.label} (${info.normalized})`;
    }
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    void routeScan(input.value);
  });

  // Global hardware barcode wedge detector (captures rapid bursts < 45ms between chars)
  let wedgeBuffer = '';
  let wedgeLastTime = 0;
  let wedgeTimer = null;

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !bar.hidden) {
      closeBar();
      return;
    }
    if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !isEditableTarget(event.target)) {
      event.preventDefault();
      bar.hidden = false;
      input.focus();
      input.select();
      return;
    }

    if (isEditableTarget(event.target)) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    const now = performance.now();
    if (event.key === 'Enter') {
      if (wedgeBuffer.length >= 6 && now - wedgeLastTime <= 120) {
        event.preventDefault();
        const scanned = wedgeBuffer;
        wedgeBuffer = '';
        clearTimeout(wedgeTimer);
        void routeScan(scanned);
      } else {
        wedgeBuffer = '';
      }
      return;
    }

    if (event.key.length === 1) {
      if (wedgeBuffer && now - wedgeLastTime > 65) {
        wedgeBuffer = '';
      }
      wedgeBuffer += event.key;
      wedgeLastTime = now;
      clearTimeout(wedgeTimer);
      wedgeTimer = setTimeout(() => { wedgeBuffer = ''; }, 140);
    }
  }, true);

  return {
    openBar() {
      bar.hidden = false;
      input.focus();
      input.select();
    },
    routeScan,
  };
}
