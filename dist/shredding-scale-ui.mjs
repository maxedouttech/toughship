// ToughShip 3.5.1 Grandpa-Simple Quick Services (Notary, Passport, Fax, Scan, Copy) & USB Scale Shredding UI
import {icon} from './counter-icons.mjs';
import {calculateShreddingPrice, calculateQuickService, QUICK_SERVICE_PRESETS} from './shredding-scale-core.mjs';

function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
}

function money(cents) {
  return '$' + ((Number(cents) || 0) / 100).toFixed(2);
}

const PRESET_VISUALS = {
  notary: {iconName: 'stamp', color: 'violet', shortLabel: 'Notary Public'},
  passport: {iconName: 'card', color: 'rose', shortLabel: 'Passport Photos'},
  fax: {iconName: 'document', color: 'blue', shortLabel: 'Fax (Send/Recv)'},
  scan: {iconName: 'email', color: 'teal', shortLabel: 'Scan to Email'},
  laminate: {iconName: 'packing', color: 'amber', shortLabel: 'Laminating'},
  copy_bw: {iconName: 'printer', color: 'slate', shortLabel: 'Copy / Print'},
};

/**
 * Adds a service charge directly to the active open Register cart (or creates one cleanly)
 * using the canonical POST /api/register/carts/:id/service endpoint with expectedRevision & requestId.
 */
export async function addServiceToRegisterCart({api, getActiveCartId, name, amountCents} = {}) {
  const cleanName = String(name || 'Counter Service').trim().slice(0, 100);
  const cents = Math.round(Number(amountCents));
  if (!cleanName || !Number.isSafeInteger(cents) || cents <= 0) {
    throw new Error('Enter a service name and a price greater than $0.00.');
  }
  let cart = null;
  const candidateId = typeof getActiveCartId === 'function' ? getActiveCartId() : null;
  if (candidateId) {
    try {
      const existing = await api(`/api/register/carts/${encodeURIComponent(candidateId)}`, undefined, 'GET');
      if (existing && (existing.status === 'open' || existing.status === 'draft')) {
        cart = existing;
      }
    } catch { /* fall back to creating a fresh open cart */ }
  }
  if (!cart) {
    const created = await api('/api/register/carts', {requestId: crypto.randomUUID()});
    cart = created?.cart || created;
  }
  if (!cart?.id) {
    throw new Error('Could not start a Register sale. Sign in and open Register first.');
  }
  const updated = await api(`/api/register/carts/${encodeURIComponent(cart.id)}/service`, {
    expectedRevision: cart.revision,
    requestId: crypto.randomUUID(),
    name: cleanName,
    amountCents: cents,
    taxCategory: 'services',
  });
  return updated?.cart || updated || cart;
}

export function initShreddingScaleUI({api, getActiveCartId, openRegister, announce} = {}) {
  if (document.getElementById('shredding-scale-dialog')) return null;

  const css = el('link');
  css.rel = 'stylesheet';
  css.href = new URL('./shredding-scale-ui.css', import.meta.url).href;
  document.head.append(css);

  const dialog = el('dialog');
  dialog.id = 'shredding-scale-dialog';
  dialog.setAttribute('aria-labelledby', 'ss-shred-title');

  const head = el('div', undefined, 'ss-head');
  const titleWrap = el('div');
  const title = el('h2');
  title.id = 'ss-shred-title';
  title.append(icon('stamp', 22), el('span', 'Notary, Shredding & Quick Services'));
  const sub = el('p', 'Step 1: Tap a service below. Step 2: Check quantity or weight. Step 3: Tap the big green button to ring it up.', 'ss-sub');
  titleWrap.append(title, sub);
  const closeBtn = el('button', 'Close', 'secondary-button');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', () => dialog.close());
  head.append(titleWrap, closeBtn);

  const body = el('div', undefined, 'ss-body');

  const statusMsg = el('p', '', 'ss-status-banner');
  statusMsg.setAttribute('role', 'status');
  statusMsg.setAttribute('aria-live', 'polite');
  statusMsg.hidden = true;

  function showStatus(text, isError = false) {
    statusMsg.textContent = text || '';
    statusMsg.hidden = !text;
    statusMsg.classList.toggle('is-error', isError);
    if (text) announce?.(text);
  }

  // ── CARD 1 (TOP): Quick Counter Services — Big 1-Tap Visual Cards ──────────
  const svcCard = el('section', undefined, 'ss-card');
  const svcH = el('h3');
  svcH.append(icon('stamp', 20), el('span', 'Quick Services — Tap One to Ring Up'));

  let selectedPresetId = QUICK_SERVICE_PRESETS[0].id;
  const presetGrid = el('div', undefined, 'ss-preset-grid');
  presetGrid.setAttribute('role', 'group');
  presetGrid.setAttribute('aria-label', 'Choose a counter service');
  const presetButtons = new Map();

  for (const p of QUICK_SERVICE_PRESETS) {
    const vis = PRESET_VISUALS[p.id] || {iconName: 'tools', color: 'teal', shortLabel: p.name};
    const btn = el('button', undefined, 'ss-preset-btn');
    btn.type = 'button';
    btn.dataset.presetId = p.id;
    const badge = el('span', undefined, 'ss-preset-ico');
    badge.dataset.visualColor = vis.color;
    badge.append(icon(vis.iconName, 22));
    const copy = el('span', undefined, 'ss-preset-copy');
    copy.append(
      el('strong', vis.shortLabel),
      el('small', `${money(p.defaultRateCents)} / ${p.unitLabel.replace(/s$/, '')}`),
    );
    btn.append(badge, copy);
    btn.addEventListener('click', () => {
      selectedPresetId = p.id;
      rateInput.value = (p.defaultRateCents / 100).toFixed(2);
      qtyInput.value = '1';
      showStatus('');
      renderSvc();
    });
    presetButtons.set(p.id, btn);
    presetGrid.append(btn);
  }

  const svcControls = el('div', undefined, 'ss-svc-controls');

  // Big Grandpa-Friendly Quantity Stepper (− 1 +)
  const qtyWrap = el('div', undefined, 'ss-qty-wrap');
  const qtyCaption = el('span', 'How many signatures?', 'ss-ctrl-label');
  const stepper = el('div', undefined, 'ss-stepper');
  const minusBtn = el('button', '−', 'secondary-button ss-step-btn');
  minusBtn.type = 'button';
  minusBtn.setAttribute('aria-label', 'Decrease quantity');
  const qtyInput = el('input');
  qtyInput.id = 'ss-svc-qty';
  qtyInput.type = 'number';
  qtyInput.min = '1';
  qtyInput.max = '500';
  qtyInput.value = '1';
  qtyInput.setAttribute('aria-label', 'Quantity');
  const plusBtn = el('button', '+', 'secondary-button ss-step-btn');
  plusBtn.type = 'button';
  plusBtn.setAttribute('aria-label', 'Increase quantity');
  minusBtn.addEventListener('click', () => {
    qtyInput.value = String(Math.max(1, (Number.parseInt(qtyInput.value, 10) || 1) - 1));
    renderSvc();
  });
  plusBtn.addEventListener('click', () => {
    qtyInput.value = String(Math.min(500, (Number.parseInt(qtyInput.value, 10) || 1) + 1));
    renderSvc();
  });
  stepper.append(minusBtn, qtyInput, plusBtn);
  qtyWrap.append(qtyCaption, stepper);

  const rateWrap = el('label', 'Price each ($)', 'ss-rate-wrap');
  const rateInput = el('input');
  rateInput.id = 'ss-svc-rate';
  rateInput.type = 'number';
  rateInput.min = '0';
  rateInput.step = '0.25';
  rateInput.value = (QUICK_SERVICE_PRESETS[0].defaultRateCents / 100).toFixed(2);
  rateWrap.append(rateInput);

  svcControls.append(qtyWrap, rateWrap);

  const svcBar = el('div', undefined, 'ss-total-bar');
  const svcSummary = el('div', '', 'ss-bar-copy');
  const svcTotal = el('strong', '$15.00');
  const addSvcBtn = el('button', undefined, 'primary-button ss-big-add');
  addSvcBtn.type = 'button';
  addSvcBtn.id = 'ss-add-service-btn';
  addSvcBtn.append(icon('cart', 19), el('span', 'Add to Register — $15.00'));
  svcBar.append(svcSummary, svcTotal, addSvcBtn);

  svcCard.append(svcH, presetGrid, svcControls, svcBar);

  // ── CARD 2 (BOTTOM): Secure Document Shredding by Weight ───────────────────
  const shredCard = el('section', undefined, 'ss-card');
  const shredH = el('h3');
  shredH.append(icon('scale', 20), el('span', 'Document Shredding (Weigh or Enter Pounds)'));

  const shredRow = el('div', undefined, 'ss-row');
  const lbLabel = el('label', 'Weight (lb)');
  const lbInput = el('input');
  lbInput.id = 'ss-shred-lb';
  lbInput.type = 'number'; lbInput.min = '0'; lbInput.step = 'any'; lbInput.placeholder = '0';
  lbLabel.append(lbInput);

  const ozLabel = el('label', 'Ounces (oz)');
  const ozInput = el('input');
  ozInput.id = 'ss-shred-oz';
  ozInput.type = 'number'; ozInput.min = '0'; ozInput.max = '15.9999'; ozInput.step = 'any'; ozInput.placeholder = '0';
  ozLabel.append(ozInput);

  const tareLabel = el('label', 'Empty bin weight (lb)');
  const tareInput = el('input');
  tareInput.type = 'number'; tareInput.min = '0'; tareInput.step = 'any'; tareInput.value = '0';
  tareLabel.append(tareInput);

  const minLabel = el('label', 'Minimum ($)');
  const minInput = el('input');
  minInput.type = 'number'; minInput.min = '0'; minInput.step = '0.01'; minInput.value = '5.00'; minInput.required = true;
  minLabel.append(minInput);

  shredRow.append(lbLabel, ozLabel, tareLabel, minLabel);

  const scaleHelp = 'Place the bin on the USB scale and choose Read Scale, or enter the displayed weight above.';
  const scaleStatus = el('p', scaleHelp, 'ss-scale-status');
  scaleStatus.setAttribute('role', 'status');
  const shredBar = el('div', undefined, 'ss-total-bar');
  const shredSummary = el('div', '', 'ss-bar-copy');
  const shredTotal = el('strong', '$0.00');
  const shredActions = el('div', undefined, 'ss-actions');
  const pullScaleBtn = el('button', undefined, 'secondary-button');
  pullScaleBtn.type = 'button';
  pullScaleBtn.append(icon('scale', 17), el('span', 'Read Scale'));
  const addShredBtn = el('button', undefined, 'primary-button ss-big-add');
  addShredBtn.type = 'button';
  addShredBtn.id = 'ss-add-shred-btn';
  addShredBtn.append(icon('cart', 19), el('span', 'Add Shredding'));
  shredActions.append(pullScaleBtn, addShredBtn);
  shredBar.append(shredSummary, shredTotal, shredActions);

  shredCard.append(shredH, shredRow, scaleStatus, shredBar);

  body.append(statusMsg, svcCard, shredCard);
  dialog.append(head, body);
  document.body.append(dialog);

  let lastShred = null;
  let lastSvc = null;
  let submitting = false;
  let scaleApplied = false;

  function resetWeight() {
    lbInput.value = ozInput.value = '';
    scaleApplied = false;
    scaleStatus.textContent = scaleHelp;
  }

  function renderShred() {
    const error = !lbInput.validity.valid ? 'Enter a nonnegative weight in pounds.'
      : !ozInput.validity.valid ? 'Enter ounces from 0 to less than 16.'
      : !tareInput.validity.valid ? 'Check the empty bin weight.'
      : !minInput.validity.valid ? 'Enter a minimum in dollars and cents. Use 0 for no minimum.'
      : '';
    if (error) {
      lastShred = null;
      shredSummary.textContent = error;
      shredTotal.textContent = '—';
      addShredBtn.querySelector('span').textContent = 'Add Shredding';
      addShredBtn.disabled = true;
      return;
    }
    lastShred = calculateShreddingPrice({
      pounds: Number(lbInput.value) || 0,
      ounces: Number(ozInput.value) || 0,
      tareLb: Number(tareInput.value) || 0,
      minimumCents: Math.round((Number(minInput.value) || 0) * 100),
    });
    shredSummary.textContent = lastShred.billableLb > 0
      ? `${lastShred.billableLb} lb @ ${money(lastShred.rateCentsPerLb)}/lb${lastShred.minimumApplied ? ' (minimum applied)' : ''}`
      : lastShred.grossLb > 0 ? 'Weight must exceed the empty bin weight.' : 'Enter the weight to see the charge.';
    shredTotal.textContent = money(lastShred.totalCents);
    addShredBtn.querySelector('span').textContent = `Add Shredding (${money(lastShred.totalCents)}) to Sale →`;
    addShredBtn.disabled = submitting || lastShred.totalCents <= 0;
  }

  function renderSvc() {
    const preset = QUICK_SERVICE_PRESETS.find(x => x.id === selectedPresetId) || QUICK_SERVICE_PRESETS[0];
    qtyCaption.textContent = `How many ${preset.unitLabel}?`;
    for (const [id, btn] of presetButtons) {
      btn.setAttribute('aria-pressed', String(id === selectedPresetId));
    }
    lastSvc = calculateQuickService({
      presetId: selectedPresetId,
      quantity: Math.max(1, Number(qtyInput.value) || 1),
      unitRateCents: Math.round((Number(rateInput.value) || 0) * 100),
    });
    svcSummary.textContent = `${lastSvc.lineName} · ${money(lastSvc.unitRateCents)} each`;
    svcTotal.textContent = money(lastSvc.totalCents);
    addSvcBtn.querySelector('span').textContent = `Add ${preset.name} (${money(lastSvc.totalCents)}) to Sale →`;
    addSvcBtn.disabled = submitting || lastSvc.totalCents <= 0;
  }

  for (const inp of [lbInput, ozInput]) inp.addEventListener('input', () => {
    scaleApplied = false;
    scaleStatus.textContent = scaleHelp;
    renderShred();
  });
  for (const inp of [tareInput, minInput]) inp.addEventListener('input', renderShred);
  for (const inp of [qtyInput, rateInput]) inp.addEventListener('input', renderSvc);

  // Ask the register's live scale for one fresh reading. The package form
  // may contain a typed or restored weight for a different customer.
  pullScaleBtn.addEventListener('click', () => {
    if (submitting || !dialog.open) return;
    let reading;
    document.dispatchEvent(new CustomEvent('shipsimple:request-shredding-weight', {
      detail: {accept: value => {reading = value;}},
    }));
    if (reading) {
      lbInput.value = String(reading.pounds);
      ozInput.value = String(reading.ounces);
      scaleApplied = true;
      scaleStatus.textContent = `USB scale read ${reading.pounds} lb ${reading.ounces} oz. Check the display and empty bin weight before adding.`;
    } else {
      if (scaleApplied) resetWeight();
      scaleStatus.textContent = 'No new steady USB weight. Lift the bin and set it back down, or enter the weight manually.';
    }
    renderShred();
  });

  async function submitCharge({name, amountCents}) {
    if (submitting) return;
    submitting = true;
    addSvcBtn.disabled = true;
    addShredBtn.disabled = true;
    showStatus(`Adding ${name} (${money(amountCents)}) to Register…`);
    try {
      const cart = await addServiceToRegisterCart({api, getActiveCartId, name, amountCents});
      showStatus(`Added ${name} (${money(amountCents)}) to Register!`);
      dialog.close();
      openRegister?.({cartId: cart.id});
    } catch (error) {
      showStatus(error?.message || 'Could not add this service to the Register. Please sign in and try again.', true);
    } finally {
      submitting = false;
      renderSvc();
      renderShred();
    }
  }

  addShredBtn.addEventListener('click', () => {
    renderShred();
    if (!lastShred || lastShred.totalCents <= 0) return;
    void submitCharge({name: lastShred.lineName, amountCents: lastShred.totalCents});
  });

  addSvcBtn.addEventListener('click', () => {
    if (!lastSvc || lastSvc.totalCents <= 0) return;
    void submitCharge({name: lastSvc.lineName, amountCents: lastSvc.totalCents});
  });

  renderShred();
  renderSvc();

  return {
    open(options = {}) {
      if (!dialog.open) resetWeight();
      if (options?.presetId && presetButtons.has(options.presetId)) {
        selectedPresetId = options.presetId;
        const p = QUICK_SERVICE_PRESETS.find(x => x.id === selectedPresetId);
        if (p) rateInput.value = (p.defaultRateCents / 100).toFixed(2);
        qtyInput.value = '1';
      }
      showStatus('');
      renderShred();
      renderSvc();
      if (!dialog.open) dialog.showModal();
    },
  };
}
