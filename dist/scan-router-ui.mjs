// ToughShip 3.0 Global Hardware Barcode Wedge & Scan-Anything Router
import {classifyBarcode, scanDestination} from './scan-router-core.mjs';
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
  function showToast(title, detail) {
    clearTimeout(toastTimer);
    toast.replaceChildren();
    const h = document.createElement('strong');
    h.textContent = title;
    const p = document.createElement('div');
    p.textContent = detail;
    toast.append(h, p);
    toast.hidden = false;
    toastTimer = setTimeout(() => { toast.hidden = true; }, 6500);
  }

  let scanSequence = 0;
  function openBar() {
    if (document.querySelector('dialog[open]')) return;
    scanSequence++;
    bar.hidden = false;
    input.focus();
    input.select();
  }

  async function routeScan(rawValue) {
    const info = classifyBarcode(rawValue);
    const destination = scanDestination(info);
    if (!destination) return;
    const identity = privateViewIdentity(getContext?.()?.state);
    const own = ++scanSequence;
    const current = () => own === scanSequence && !document.querySelector('dialog[open]') &&
      (!getContext || privateViewCurrent(getContext()?.state, identity, {capability: 'counter'}));
    if (!current()) return;

    bar.hidden = true;
    input.value = '';
    livePreview.textContent = scanHint;
    toast.hidden = true;
    if (info.kind === 'retail' && applyBoxPreset) {
      // A box preset belongs to the shipment. Never apply it to a hidden
      // shipment or fall through to retail after a rejected application.
      let preset;
      try {
        const result = await api?.('/api/counter/presets/barcode?value=' + encodeURIComponent(info.normalized), undefined, 'GET');
        preset = result?.preset;
      } catch { /* Unmatched codes still open the register for lookup. */ }
      if (!current()) return;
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

    const {target, options} = destination;
    const lookup = options.productLookup || info.normalized;
    const message = target === 'hub' ? `Searching Shipments for ${lookup}.`
      : target === 'mailboxes' ? `Opening Mailbox ${lookup}.` : `Opening Register for ${lookup}.`;
    showToast(info.label, message);
    announce?.(message);
    return {register: openRegister, mailboxes: openMailboxes, hub: openShipmentHub}[target]?.(options);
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

  let scanOwner = privateViewIdentity(getContext?.()?.state);
  function syncOwner(event) {
    const next = privateViewIdentity(getContext?.()?.state);
    if (scanOwner === next && !event.detail?.locking && document.body.dataset.staffEntryRequired !== 'true') return;
    scanOwner = next;
    scanSequence++;
    wedgeBuffer = '';
    input.value = '';
    livePreview.textContent = scanHint;
    bar.hidden = true;
    clearTimeout(toastTimer);
    toast.hidden = true;
    toast.replaceChildren();
  }
  for (const event of ['shipsimple:staff', 'shipsimple:staff-entry', 'shipsimple:state']) {
    document.addEventListener(event, syncOwner);
  }

  document.addEventListener('keydown', event => {
    if (document.querySelector('dialog[open]')) {
      wedgeBuffer = '';
      return;
    }
    if (event.key === 'Escape' && !bar.hidden) {
      closeBar();
      return;
    }
    if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !isEditableTarget(event.target)) {
      event.preventDefault();
      openBar();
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
    openBar,
    routeScan,
  };
}
