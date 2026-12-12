import {icon} from './counter-icons.mjs';
import {PADDING_LEVELS, recommendBoxes} from './box-fitter-core.mjs';
import {applySavedBoxPreset} from './box-barcodes-ui.mjs';
import {privateViewCurrent, privateViewIdentity} from './private-view-scope.mjs';

const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
};

let instance;
export const openBoxFitter = () => instance?.open();

export function initBoxFitterUI({ getContext = () => ({}), announce } = {}) {
  if (instance) return instance;

  if (!document.getElementById('counter-tools-251-style')) {
    const link = el('link');
    link.id = 'counter-tools-251-style';
    link.rel = 'stylesheet';
    link.href = new URL('./counter-tools-251.css', import.meta.url).href;
    document.head.append(link);
  }

  // Inject compact launch button next to Saved Box dropdown on Step 1
  const savedBoxLabel = document.querySelector('.saved-box-select') || document.querySelector('.measurements');
  if (savedBoxLabel && !document.getElementById('open-box-fitter')) {
    const launchBtn = el('button', undefined, 'secondary-button box-fitter-launch');
    launchBtn.type = 'button';
    launchBtn.id = 'open-box-fitter';
    launchBtn.title = 'Enter item dimensions & fragility to pick the tightest box with lowest carrier DIM weight (Alt+B)';
    launchBtn.append(icon('packing', 17), el('span', 'Smart Box Fitter & DIM'));
    launchBtn.addEventListener('click', () => open());
    savedBoxLabel.after(launchBtn);
  }

  const dialog = el('dialog', undefined, 'bf-dialog');
  dialog.id = 'box-fitter-dialog';
  dialog.setAttribute('aria-labelledby', 'bf-title');

  const head = el('div', undefined, 'dialog-heading');
  const titleBox = el('div');
  const title = el('h2', 'Smart Box Fitter & DIM Optimizer');
  title.id = 'bf-title';
  titleBox.append(el('p', 'SAVE ON CARRIER DIM WEIGHT', 'eyebrow'), title);
  const closeBtn = el('button', '×', 'close-button');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', 'Close box fitter');
  closeBtn.addEventListener('click', () => dialog.close());
  head.append(titleBox, closeBtn);

  const intro = el('p', 'Compare estimated dimensional weights. Saved sizes are outside measurements. Check the inside fit and measure the packed box before getting rates.', 'dialog-intro');

  const form = el('div', undefined, 'bf-controls');
  const mkNum = (label, id, placeholder) => {
    const wrap = el('label', undefined, 'bf-field');
    const inp = el('input');
    inp.id = id;
    inp.type = 'number';
    inp.min = '0.1';
    inp.max = '120';
    inp.step = 'any';
    inp.inputMode = 'decimal';
    inp.placeholder = placeholder;
    wrap.append(el('span', label), inp);
    return { wrap, inp };
  };

  const fL = mkNum('Item Length (in)', 'bf-length', '10');
  const fW = mkNum('Item Width (in)', 'bf-width', '8');
  const fH = mkNum('Item Height (in)', 'bf-height', '4');
  const fWt = mkNum('Item weight (lb, optional)', 'bf-weight', '3');
  fWt.inp.min = '0';
  const fields = [fL, fW, fH, fWt];
  const targetWrap = el('label', 'Apply size to', 'bf-field');
  const target = el('select');
  target.id = 'bf-target';
  targetWrap.append(target);

  const padWrap = el('label', undefined, 'bf-field bf-pad-field');
  const padSel = el('select');
  padSel.id = 'bf-padding';
  for (const p of Object.values(PADDING_LEVELS)) {
    padSel.append(new Option(p.label, p.id));
  }
  padSel.value = 'fragile';
  padWrap.append(el('span', 'Packing protection'), padSel);

  const dimsRow = el('div', undefined, 'bf-dims-grid');
  dimsRow.append(fL.wrap, fW.wrap, fH.wrap, fWt.wrap);
  const options = el('div', undefined, 'bf-options');
  options.append(padWrap, targetWrap);
  const hint = el('p', 'Item weight is for comparison only. Applying a size replaces packaging and clears any scanned box charge. Packed weight stays unchanged.', 'bf-hint');
  hint.id = 'bf-hint';
  fWt.inp.setAttribute('aria-describedby', hint.id);
  form.append(dimsRow, options, hint);

  const reqLine = el('p', '', 'bf-req-line');
  reqLine.setAttribute('role', 'status');
  const results = el('div', undefined, 'bf-results');

  dialog.append(head, intro, form, reqLine, results);
  document.body.append(dialog);

  const state = () => getContext()?.state;
  const rows = () => [...document.querySelectorAll('#package-boxes > .package-box')];
  const name = row => row.querySelector('legend')?.textContent || row.id;
  const presetsNow = () => state()?.counter?.boxPresets || [];
  let identity, packageRows, stockSnapshot;
  function applyBox(box, preset) {
    if (!dialog.open) return;
    if (!privateViewCurrent(state(), identity)) {
      dialog.close();
      return;
    }
    const row = packageRows.find(candidate => candidate.id === target.value);
    if (!row || !row.isConnected || rows().some((current, i) => packageRows[i] !== current) || rows().length !== packageRows.length) {
      showTargets();
      renderResults();
      reqLine.textContent = 'The shipment boxes changed. Choose the correct box and review the size again.';
      return;
    }
    if (stockSnapshot !== JSON.stringify(presetsNow())) {
      renderResults();
      reqLine.textContent = 'Saved boxes changed. Check the latest recommendations before applying a size.';
      return;
    }
    try {
      // Reuse the normal size-only rules, including carrier stock approval and
      // removal of a previous barcode charge even when dimensions are equal.
      const choice = preset || {...box, unit:'IN'};
      const message = applySavedBoxPreset(row, choice, {state:state()});
      dialog.close();
      announce?.(message);
      row.querySelector('#length,[data-box-field="length"]')?.focus();
    } catch (error) {
      reqLine.textContent = error.message;
      reqLine.scrollIntoView({block:'nearest'});
    }
  }

  function showTargets() {
    packageRows = rows();
    target.replaceChildren(...packageRows.map(row => new Option(name(row), row.id)));
  }

  function renderResults() {
    results.replaceChildren();
    const invalid = fields.find(({inp}) => !inp.validity.valid);
    if (invalid) {
      reqLine.textContent = invalid === fWt
        ? 'Enter an optional item weight from 0 to 120 lb.'
        : 'Use dimensions from 0.1 to 120 inches.';
      return;
    }
    const presets = presetsNow();
    stockSnapshot = JSON.stringify(presets);
    const out = recommendBoxes({
      itemLength: fL.inp.value,
      itemWidth: fW.inp.value,
      itemHeight: fH.inp.value,
      actualWeightLb: fWt.inp.value,
      padding: padSel.value,
      storePresets: presets
    });

    if (!out.required) {
      reqLine.textContent = 'Enter the item’s length, width, and height above to see recommended boxes and DIM weight.';
      return;
    }

    reqLine.textContent = `Interior space needed with padding · ${out.required.length} × ${out.required.width} × ${out.required.height} in`;

    const cards = [...out.matches];
    if (out.customExact) cards.push(out.customExact);

    for (let i = 0; i < cards.length; i++) {
      const box = cards[i];
      const preset = box.source === 'store' ? presets.find(value => value.id === box.id) : null;
      const m = box.metrics;
      const card = el('div', undefined, 'bf-card' + (i === 0 ? ' is-best' : ''));

      const top = el('div', undefined, 'bf-card-top');
      const nameWrap = el('div');
      const badges = el('div', undefined, 'bf-badges');
      if (i === 0 && box.source !== 'custom') badges.append(el('span', 'Best Fit', 'bf-badge bf-badge-best'));
      if (box.source === 'store') badges.append(el('span', 'Store Box', 'bf-badge bf-badge-store'));
      if (box.source === 'custom') badges.append(el('span', 'Custom Cut', 'bf-badge'));
      const size = preset || box;
      const measurements = `${size.length} × ${size.width} × ${size.height} in`;
      nameWrap.append(badges, el('strong', box.name));
      if (preset) nameWrap.append(el('span', measurements, 'bf-size'));
      nameWrap.append(el('small', `Length + girth ${m.lengthPlusGirth}" · Volume ${m.volumeCuIn.toLocaleString()} in³`, 'bf-sub'));

      const useBtn = el('button', 'Use this box', i === 0 ? 'primary-button bf-use-btn' : 'secondary-button bf-use-btn');
      useBtn.type = 'button';
      useBtn.setAttribute('aria-label', 'Use this box · ' + box.name + ' · ' + measurements);
      useBtn.addEventListener('click', () => applyBox(box, preset));
      top.append(nameWrap, useBtn);

      const dimRow = el('div', undefined, 'bf-dim-row');
      dimRow.append(
        el('span', `UPS / FedEx DIM: ${m.upsFedexDimLb} lb${m.dimTriggerUpsFedex ? ' (higher than actual)' : ''}`, m.dimTriggerUpsFedex ? 'bf-dim-pill is-warn' : 'bf-dim-pill'),
        el('span', m.uspsDimLb ? `USPS DIM: ${m.uspsDimLb} lb` : 'USPS: Actual weight (≤1 cu ft)', 'bf-dim-pill')
      );

      card.append(top, dimRow);
      for (const w of m.warnings) {
        card.append(el('p', w.text, `bf-warn bf-warn-${w.level}`));
      }
      results.append(card);
    }
  }

  // A second render on blur would remove the button between pointerdown and click.
  for (const {inp} of fields) inp.addEventListener('input', renderResults);
  padSel.addEventListener('change', renderResults);
  for (const event of ['shipsimple:state','shipsimple:staff','shipsimple:manager']) {
    document.addEventListener(event, () => {
      if (identity && !privateViewCurrent(state(), identity)) {
        for (const {inp} of fields) inp.value = '';
        padSel.value = 'fragile';
        results.replaceChildren();
        if (dialog.open) dialog.close();
        identity = null;
      }
    });
  }

  function open() {
    identity = privateViewIdentity(state());
    showTargets();
    if (!dialog.open) dialog.showModal();
    renderResults();
    fL.inp.focus();
  }

  instance = { open, close: () => dialog.close(), dialog };
  return instance;
}
