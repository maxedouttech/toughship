import {icon} from './counter-icons.mjs';
import {PADDING_LEVELS, recommendBoxes} from './box-fitter-core.mjs';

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

  const intro = el('p', 'Enter the unpacked item size and protection level. ShipSimple finds the tightest fitting box and compares UPS/FedEx (÷139) and USPS (÷166) dimensional weight before you pack.', 'dialog-intro');

  const form = el('div', undefined, 'bf-controls');
  const mkNum = (label, id, placeholder) => {
    const wrap = el('label', undefined, 'bf-field');
    const inp = el('input');
    inp.id = id;
    inp.type = 'number';
    inp.min = '0.1';
    inp.max = '120';
    inp.step = '0.5';
    inp.placeholder = placeholder;
    wrap.append(el('span', label), inp);
    return { wrap, inp };
  };

  const fL = mkNum('Item Length (in)', 'bf-length', '10');
  const fW = mkNum('Item Width (in)', 'bf-width', '8');
  const fH = mkNum('Item Height (in)', 'bf-height', '4');
  const fWt = mkNum('Actual Weight (lb)', 'bf-weight', '3');
  fWt.inp.min = '0';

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
  form.append(dimsRow, padWrap);

  const reqLine = el('p', '', 'bf-req-line');
  const results = el('div', undefined, 'bf-results');

  dialog.append(head, intro, form, reqLine, results);
  document.body.append(dialog);

  function applyBox(box) {
    const len = document.getElementById('length');
    const wid = document.getElementById('width');
    const hgt = document.getElementById('height');
    if (len && wid && hgt) {
      len.value = String(box.length);
      wid.value = String(box.width);
      hgt.value = String(box.height);
      for (const field of [len, wid, hgt]) {
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new Event('change', { bubbles: true }));
      }
      if (fWt.inp.value && Number(fWt.inp.value) > 0) {
        const wLb = document.getElementById('weightLb');
        if (wLb && !wLb.value) {
          wLb.value = String(fWt.inp.value);
          wLb.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }
      dialog.close();
      announce?.(`Applied ${box.length} × ${box.width} × ${box.height} in box to Box 1.`);
      len.focus();
    }
  }

  function renderResults() {
    results.replaceChildren();
    const presets = getContext()?.state?.counter?.boxPresets || [];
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

    reqLine.textContent = `Minimum interior box size needed: ${out.required.length}" × ${out.required.width}" × ${out.required.height}" (${out.required.paddingLabel})`;

    const cards = [...out.matches];
    if (out.customExact) cards.push(out.customExact);

    for (let i = 0; i < cards.length; i++) {
      const box = cards[i];
      const m = box.metrics;
      const card = el('div', undefined, 'bf-card' + (i === 0 ? ' is-best' : ''));

      const top = el('div', undefined, 'bf-card-top');
      const nameWrap = el('div');
      const badges = el('div', undefined, 'bf-badges');
      if (i === 0 && box.source !== 'custom') badges.append(el('span', 'Best Fit', 'bf-badge bf-badge-best'));
      if (box.source === 'store') badges.append(el('span', 'Store Box', 'bf-badge bf-badge-store'));
      if (box.source === 'custom') badges.append(el('span', 'Custom Cut', 'bf-badge'));
      nameWrap.append(badges, el('strong', box.name), el('small', `L+Girth: ${m.lengthPlusGirth}" · Volume: ${m.volumeCuIn.toLocaleString()} in³`, 'bf-sub'));

      const useBtn = el('button', 'Use this box', i === 0 ? 'primary-button bf-use-btn' : 'secondary-button bf-use-btn');
      useBtn.type = 'button';
      useBtn.addEventListener('click', () => applyBox(box));
      top.append(nameWrap, useBtn);

      const dimRow = el('div', undefined, 'bf-dim-row');
      dimRow.append(
        el('span', `UPS / FedEx DIM: ${m.upsFedexDimLb} lb${m.dimTriggerUpsFedex ? ' (higher than actual)' : ''}`, m.dimTriggerUpsFedex ? 'bf-dim-pill is-warn' : 'bf-dim-pill'),
        el('span', m.uspsDimLb ? `USPS DIM: ${m.uspsDimLb} lb` : 'USPS: Actual weight (<1 cu ft)', 'bf-dim-pill')
      );

      card.append(top, dimRow);
      for (const w of m.warnings) {
        card.append(el('p', w.text, `bf-warn bf-warn-${w.level}`));
      }
      results.append(card);
    }
  }

  for (const field of [fL.inp, fW.inp, fH.inp, fWt.inp, padSel]) {
    field.addEventListener('input', renderResults);
    field.addEventListener('change', renderResults);
  }

  function open() {
    if (!dialog.open) dialog.showModal();
    renderResults();
    fL.inp.focus();
  }

  instance = { open, close: () => dialog.close(), dialog };
  return instance;
}
