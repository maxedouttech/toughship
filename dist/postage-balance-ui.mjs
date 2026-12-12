import {
  POSTAGE_REVIEW_SOURCES, MAX_POSTAGE_ROWS, calculatePostageBalance, calculateStampLine,
  formatPostageMoney as money, postageLocalToday
} from './postage-balance-core.mjs';

function el(tag, text, css) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (css) node.className = css;
  return node;
}

function field(label, id, type = 'text', initial = '') {
  const wrap = el('label');
  const caption = el('span', label);
  const control = el(type === 'select' ? 'select' : 'input');
  control.id = 'pb-' + id;
  if (type !== 'select') {
    control.type = type;
    control.value = initial;
    control.autocomplete = 'off';
  }
  if (type === 'text') control.inputMode = 'decimal';
  if (type === 'checkbox') {
    wrap.className = 'pb-check';
    wrap.append(control, caption);
  } else wrap.append(caption, control);
  return {wrap, control, caption};
}

function sourceField(id, shared = false) {
  const source = field('Where was this checked?', id, 'select');
  if (shared) source.control.append(new Option('Same source as retail postage', 'same-reviewed-source'));
  for (const option of POSTAGE_REVIEW_SOURCES) source.control.append(new Option(option.label, option.id));
  return source;
}

function button(text, id) {
  const node = el('button', text, 'secondary-button');
  node.type = 'button';
  if (id) node.id = 'pb-' + id;
  return node;
}

function showBalance(result, balance) {
  const {status, remainingCents, attachedCents, requiredCents, overageCents, lines} = balance;
  result.dataset.state = status;
  const heading = status === 'over' ? 'More than required' : status === 'exact' ? 'Amounts match' : 'Postage still needed';
  const totals = el('dl');
  totals.append(el('dt', 'Retail postage'), el('dd', money(requiredCents)),
    el('dt', 'Stamps attached'), el('dd', money(attachedCents)));
  result.replaceChildren(el('h3', heading), el('strong', money(remainingCents), 'pb-remaining'),
    el('p', remainingCents ? 'Add this much postage by value.' : 'No additional postage by amount.', 'pb-result-copy'), totals);
  if (overageCents) result.append(el('p', 'Extra attached value of ' + money(overageCents) + '. No credit or refund is issued.', 'pb-overage'));
  if (!lines.length) result.append(el('p', 'No attached stamps entered.', 'pb-copy'));
}

function createStamp(key, refresh, remove) {
  const row = el('fieldset', undefined, 'pb-stamp-row');
  const legend = el('legend');
  const kind = field('Stamp type', 'kind-' + key, 'select');
  kind.control.append(new Option('Printed dollar amount', 'denomination'), new Option('Forever stamp', 'forever'),
    new Option('Other stamp with no printed amount', 'nvi'));
  const value = field('Value of one stamp ($)', 'value-' + key);
  value.control.placeholder = '0.00';
  const count = field('Number attached', 'count-' + key, 'text', '1');
  count.control.inputMode = 'numeric';
  const values = el('div', undefined, 'pb-stamp-values');
  values.append(value.wrap, count.wrap);
  const review = el('section', undefined, 'pb-current-value');
  const source = sourceField('value-source-' + key, true);
  const date = field('Value checked on', 'value-date-' + key, 'date', postageLocalToday());
  const confirmed = field('I checked this stamp’s current value today.', 'value-confirm-' + key, 'checkbox');
  review.append(source.wrap, date.wrap, confirmed.wrap);
  review.hidden = true;
  const total = el('p', '', 'pb-line-total');
  const removeButton = button('Remove stamp type');
  row.append(legend, kind.wrap, values, review, total, removeButton);

  function invalidate() { confirmed.control.checked = false; }
  function read() {
    const item = {kind:kind.control.value, value:value.control.value, count:count.control.value};
    if (!review.hidden) Object.assign(item, {
      reviewedDate:date.control.value, valueSource:source.control.value, valueConfirmed:confirmed.control.checked
    });
    return item;
  }
  function number(index) {
    legend.textContent = 'Stamp type ' + (index + 1);
    removeButton.setAttribute('aria-label', 'Remove stamp type ' + (index + 1));
  }
  function subtotal(item, today, index) {
    try {
      const line = calculateStampLine(item, {today, index});
      total.textContent = line.count + ' × ' + money(line.valueCents) + ' = ' + money(line.totalCents);
    } catch (error) {
      total.textContent = !item.value.trim() ? 'Enter the value of one stamp or remove this row.' : error.message;
    }
  }
  kind.control.addEventListener('change', () => {
    review.hidden = kind.control.value === 'denomination';
    invalidate();
    value.control.value = '';
    value.caption.textContent = review.hidden ? 'Value of one stamp ($)' : 'Current value ($)';
    source.control.selectedIndex = 0;
    date.control.value = postageLocalToday();
    refresh();
  });
  // The check refers to the unit value, not the number of identical stamps.
  for (const input of [value, source, date]) input.control.addEventListener('input', invalidate);
  for (const input of [value, count, source, date, confirmed]) input.control.addEventListener('input', refresh);
  removeButton.addEventListener('click', () => remove(row));
  return {row, read, number, subtotal, invalidate, focus:() => kind.control.focus(),
    shared:() => source.control.value === 'same-reviewed-source'};
}

export function initPostageBalance() {
  let dialog, body, midnightTimer;
  function clear() {
    clearTimeout(midnightTimer);
    body.replaceChildren();
  }

  function render() {
    let day = postageLocalToday(), key = 0;
    const rows = [];
    const first = el('section', undefined, 'pb-panel pb-retail');
    const required = field('USPS retail postage required ($)', 'required');
    required.control.placeholder = '0.00';
    const source = sourceField('source');
    const date = field('Retail price checked on', 'reviewed-date', 'date', day);
    const confirmed = field('I checked today’s USPS retail postage for this piece.', 'confirmed', 'checkbox');
    first.append(el('h3', '1. Retail postage'), el('p', 'Enter the full amount before subtracting stamps. Leave out store markup and account discounts.', 'pb-copy'),
      required.wrap, source.wrap, date.wrap, confirmed.wrap);
    const second = el('section', undefined, 'pb-panel pb-attached');
    const stamps = el('div');
    stamps.id = 'pb-stamps';
    const add = button('Add another stamp type', 'add');
    const limit = el('p', 'All ' + MAX_POSTAGE_ROWS + ' stamp types are in use. Remove one to add another.', 'pb-copy');
    limit.setAttribute('role', 'status');
    second.append(el('h3', '2. Stamps attached'), el('p', 'Group identical stamps in one row. Remove any unused rows.', 'pb-copy'), stamps, add, limit);
    const result = el('section', undefined, 'pb-result');
    result.id = 'pb-result';
    result.setAttribute('role', 'status');
    result.setAttribute('aria-atomic', 'true');
    const note = el('details', undefined, 'pb-note');
    note.append(el('summary', 'About this calculator'), el('p',
      'This checks amounts only. Verify stamp and service eligibility separately. No postage, label, payment or credit is created. Nothing entered here is saved.', 'pb-copy'));
    body.append(first, second, result, note);

    function refresh() {
      if (!dialog.open || !first.isConnected) return;
      const today = postageLocalToday();
      if (day !== today) {
        day = today;
        confirmed.control.checked = false;
        rows.forEach(row => row.invalidate());
      }
      const payload = {
        requiredPostage:required.control.value, requiredSource:source.control.value,
        requiredReviewedDate:date.control.value, requiredSourceConfirmed:confirmed.control.checked,
        stamps:rows.map(row => row.read())
      };
      rows.forEach((row,i) => row.subtotal(payload.stamps[i], today, i));
      add.disabled = rows.length >= MAX_POSTAGE_ROWS;
      limit.hidden = !add.disabled;
      add.textContent = rows.length ? 'Add another stamp type' : 'Add a stamp type';
      try {
        showBalance(result, calculatePostageBalance(payload, {today}));
      } catch (error) {
        result.dataset.state = 'waiting';
        const message = !payload.requiredPostage.trim() ? 'Enter the checked USPS retail postage.' : error.message;
        result.replaceChildren(el('h3', 'Postage still needed'), el('p', message, 'pb-result-copy'));
      }
    }

    function remove(row) {
      const index = rows.findIndex(stamp => stamp.row === row);
      if (index < 0) return;
      rows.splice(index, 1);
      row.remove();
      rows.forEach((stamp,i) => stamp.number(i));
      refresh();
      (rows[index] || rows[index - 1] || add).focus();
    }
    function addRow() {
      if (rows.length >= MAX_POSTAGE_ROWS) return;
      const stamp = createStamp(++key, refresh, remove);
      stamp.number(rows.length);
      rows.push(stamp);
      stamps.append(stamp.row);
      refresh();
      return stamp;
    }
    add.addEventListener('click', () => addRow()?.focus());
    for (const input of [required, source, date]) input.control.addEventListener('input', () => {
      confirmed.control.checked = false;
      if (input === source) rows.filter(row => row.shared()).forEach(row => row.invalidate());
      refresh();
    });
    confirmed.control.addEventListener('input', refresh);
    function scheduleReview() {
      const tomorrow = new Date();
      tomorrow.setHours(24, 0, 0, 0);
      midnightTimer = setTimeout(() => {
        if (!dialog.open || !first.isConnected) return;
        refresh();
        scheduleReview();
      }, Math.max(100, tomorrow.getTime() - Date.now()));
    }
    addRow();
    scheduleReview();
    required.control.focus();
  }

  function create() {
    const css = el('link');
    css.rel = 'stylesheet';
    css.href = new URL('./postage-balance-ui.css', import.meta.url).href;
    document.head.append(css);
    dialog = el('dialog', undefined, 'pb-dialog');
    dialog.id = 'postage-balance-dialog';
    dialog.setAttribute('aria-labelledby', 'pb-title');
    const head = el('header', undefined, 'pb-head');
    const title = el('h2', 'Postage still needed');
    title.id = 'pb-title';
    const close = button('Close', 'close');
    head.append(title, close);
    body = el('div');
    body.id = 'pb-body';
    dialog.append(head, body);
    document.body.append(dialog);
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => { if (!dialog.open) clear(); });
    document.addEventListener('shipsimple:staff-needed', () => { if (dialog.open) dialog.close(); });
  }
  return {open() {
    if (!dialog) create();
    if (dialog.open) return body.querySelector('#pb-required')?.focus();
    clear();
    dialog.showModal();
    render();
    dialog.scrollTop = 0;
  }};
}
