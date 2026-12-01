// ShipSimple 3.2 USB Scale Shredding-by-the-Pound & Quick-Service Pricer UI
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
  const title = el('h2');
  title.id = 'ss-shred-title';
  title.append(icon('scale', 22), el('span', 'Shredding by the lb & Quick Services'));
  const closeBtn = el('button', 'Close', 'secondary-button');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', () => dialog.close());
  head.append(title, closeBtn);

  const body = el('div', undefined, 'ss-body');

  // Card 1: Shredding by the Pound (connected to USB scale)
  const shredCard = el('section', undefined, 'ss-card');
  const shredH = el('h3');
  shredH.append(icon('scale', 18), el('span', 'Secure Document Shredding (USB Scale / Weight)'));

  const shredRow = el('div', undefined, 'ss-row');
  const lbLabel = el('label', 'Scale Pounds (lb)');
  const lbInput = el('input');
  lbInput.type = 'number'; lbInput.min = '0'; lbInput.step = '0.1'; lbInput.value = '10';
  lbLabel.append(lbInput);

  const ozLabel = el('label', 'Ounces (oz)');
  const ozInput = el('input');
  ozInput.type = 'number'; ozInput.min = '0'; ozInput.max = '15.9'; ozInput.step = '0.1'; ozInput.value = '0';
  ozLabel.append(ozInput);

  const tareLabel = el('label', 'Bin Tare (lb)');
  const tareInput = el('input');
  tareInput.type = 'number'; tareInput.min = '0'; tareInput.step = '0.5'; tareInput.value = '0';
  tareLabel.append(tareInput);

  const minLabel = el('label', 'Minimum ($)');
  const minInput = el('input');
  minInput.type = 'number'; minInput.min = '0'; minInput.step = '0.50'; minInput.value = '5.00';
  minLabel.append(minInput);

  shredRow.append(lbLabel, ozLabel, tareLabel, minLabel);

  const shredBar = el('div', undefined, 'ss-total-bar');
  const shredSummary = el('div');
  const shredTotal = el('strong', '$14.90');
  shredBar.append(shredSummary, shredTotal);

  const shredActions = el('div', undefined, 'ss-actions');
  const pullScaleBtn = el('button', undefined, 'secondary-button');
  pullScaleBtn.type = 'button';
  pullScaleBtn.append(icon('scale', 17), el('span', 'Read Live Ship Scale'));
  const addShredBtn = el('button', undefined, 'primary-button');
  addShredBtn.type = 'button';
  addShredBtn.append(icon('cart', 17), el('span', 'Add Shredding to Register'));
  shredActions.append(pullScaleBtn, addShredBtn);

  shredCard.append(shredH, shredRow, shredBar, shredActions);

  // Card 2: Quick Counter Services (Notary / Passport / Fax / Scan / Laminate)
  const svcCard = el('section', undefined, 'ss-card');
  const svcH = el('h3');
  svcH.append(icon('document', 18), el('span', 'High-Margin Counter Services'));

  const svcRow = el('div', undefined, 'ss-row');
  const presetLabel = el('label', 'Service Type');
  const presetSel = el('select');
  for (const p of QUICK_SERVICE_PRESETS) {
    const opt = el('option', `${p.name} (${money(p.defaultRateCents)}/${p.unitLabel.replace(/s$/, '')})`);
    opt.value = p.id;
    presetSel.append(opt);
  }
  presetLabel.append(presetSel);

  const qtyLabel = el('label', 'Quantity');
  const qtyInput = el('input');
  qtyInput.type = 'number'; qtyInput.min = '1'; qtyInput.max = '500'; qtyInput.value = '1';
  qtyLabel.append(qtyInput);

  const rateLabel = el('label', 'Unit Price ($)');
  const rateInput = el('input');
  rateInput.type = 'number'; rateInput.min = '0'; rateInput.step = '0.25'; rateInput.value = '15.00';
  rateLabel.append(rateInput);

  svcRow.append(presetLabel, qtyLabel, rateLabel);

  const svcBar = el('div', undefined, 'ss-total-bar');
  const svcSummary = el('div');
  const svcTotal = el('strong', '$15.00');
  svcBar.append(svcSummary, svcTotal);

  const addSvcBtn = el('button', undefined, 'primary-button');
  addSvcBtn.type = 'button';
  addSvcBtn.append(icon('cart', 17), el('span', 'Add Service to Register'));

  svcCard.append(svcH, svcRow, svcBar, addSvcBtn);

  const statusMsg = el('p', 'Tiered shredding rates: $1.49/lb (1–25 lb) · $1.19/lb (26–99 lb) · $0.99/lb (100+ lb).');
  body.append(statusMsg, shredCard, svcCard);
  dialog.append(head, body);
  document.body.append(dialog);

  let lastShred = null;
  let lastSvc = null;

  function renderShred() {
    lastShred = calculateShreddingPrice({
      pounds: Number(lbInput.value) || 0,
      ounces: Number(ozInput.value) || 0,
      tareLb: Number(tareInput.value) || 0,
      minimumCents: Math.round((Number(minInput.value) || 0) * 100),
    });
    shredSummary.textContent = lastShred.billableLb > 0
      ? `${lastShred.tierLabel} · Net ${lastShred.netLb} lb → Billable ${lastShred.billableLb} lb @ ${money(lastShred.rateCentsPerLb)}/lb${lastShred.minimumApplied ? ' (min applied)' : ''}`
      : 'Enter weight or place shredding bin on the USB scale.';
    shredTotal.textContent = money(lastShred.totalCents);
    addShredBtn.disabled = lastShred.totalCents <= 0;
  }

  function renderSvc() {
    lastSvc = calculateQuickService({
      presetId: presetSel.value,
      quantity: Number(qtyInput.value) || 1,
      unitRateCents: Math.round((Number(rateInput.value) || 0) * 100),
    });
    svcSummary.textContent = `${lastSvc.lineName} @ ${money(lastSvc.unitRateCents)} each`;
    svcTotal.textContent = money(lastSvc.totalCents);
    addSvcBtn.disabled = lastSvc.totalCents <= 0;
  }

  presetSel.addEventListener('change', () => {
    const p = QUICK_SERVICE_PRESETS.find(x => x.id === presetSel.value);
    if (p) rateInput.value = (p.defaultRateCents / 100).toFixed(2);
    renderSvc();
  });

  for (const inp of [lbInput, ozInput, tareInput, minInput]) inp.addEventListener('input', renderShred);
  for (const inp of [qtyInput, rateInput]) inp.addEventListener('input', renderSvc);

  // Listen to live USB scale weight events automatically
  document.addEventListener('shipsimple:scale-weight', event => {
    if (!dialog.open) return;
    if (Number.isFinite(event?.detail?.pounds)) lbInput.value = String(event.detail.pounds);
    if (Number.isFinite(event?.detail?.ounces)) ozInput.value = String(event.detail.ounces);
    renderShred();
    statusMsg.textContent = `Live USB scale weight loaded: ${lbInput.value} lb ${ozInput.value} oz.`;
  });

  pullScaleBtn.addEventListener('click', () => {
    const shipLb = document.getElementById('weightLb')?.value;
    const shipOz = document.getElementById('weightOz')?.value;
    if (shipLb || shipOz) {
      lbInput.value = shipLb || '0';
      ozInput.value = shipOz || '0';
      renderShred();
      statusMsg.textContent = `Copied scale weight (${lbInput.value} lb ${ozInput.value} oz) from counter box scale.`;
    } else {
      statusMsg.textContent = 'Put the bin on your connected USB scale (or enter pounds above).';
    }
  });

  async function addChargeToRegister({name, amountCents, taxable}) {
    try {
      let cartId = typeof getActiveCartId === 'function' ? getActiveCartId() : null;
      if (!cartId) {
        const created = await api('/api/register/carts', {});
        cartId = created?.cart?.id || created?.id;
      }
      if (!cartId) throw new Error('Open the Register first to start a sale.');
      await api(`/api/register/carts/${encodeURIComponent(cartId)}/lines`, {
        type: 'service',
        name,
        unitPriceCents: amountCents,
        quantity: 1,
        taxable: Boolean(taxable),
      });
      dialog.close();
      openRegister?.();
      announce?.(`Added ${name} (${money(amountCents)}) to Register cart.`);
    } catch (error) {
      // Fallback gracefully by copying price & opening register
      statusMsg.textContent = error.message || 'Open the Register and use "Add a service or one-time charge".';
      announce?.(statusMsg.textContent);
    }
  }

  addShredBtn.addEventListener('click', () => {
    if (!lastShred || lastShred.totalCents <= 0) return;
    void addChargeToRegister({name: lastShred.lineName, amountCents: lastShred.totalCents, taxable: false});
  });

  addSvcBtn.addEventListener('click', () => {
    if (!lastSvc || lastSvc.totalCents <= 0) return;
    void addChargeToRegister({name: lastSvc.lineName, amountCents: lastSvc.totalCents, taxable: lastSvc.taxable});
  });

  renderShred();
  renderSvc();

  return {
    open() {
      renderShred();
      renderSvc();
      if (!dialog.open) dialog.showModal();
    },
  };
}
