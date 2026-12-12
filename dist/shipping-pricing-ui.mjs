import {validateShippingPriceRules, calculateShippingPrice} from './shipping-pricing-core.mjs';
import {formatMoney} from './quote-core.mjs';
import {privateViewIdentity, privateViewCurrent} from './private-view-scope.mjs';

function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

function button(text, action, cls = 'secondary-button') {
  const node = el('button', text, cls);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

function ruleEditor(rule, remove) {
  const row = el('section', undefined, 'pricing-rule');
  const heading = el('h3'), fields = el('div', undefined, 'pricing-fields');
  const example = el('p', '', 'field-hint pricing-example');
  example.id = 'pricing-example-' + rule.id;
  const inputs = {};
  function field(key, label, input = el('input')) {
    const wrap = el('label', label);
    inputs[key] = input;
    input.setAttribute('aria-label', label);
    input.value = rule[key];
    input.autocomplete = 'off';
    if (key === 'service') {
      input.maxLength = 100;
      input.placeholder = 'Blank for all services';
    } else if (key !== 'carrier') {
      input.inputMode = 'decimal';
      input.maxLength = 12;
    }
    wrap.append(input);
    fields.append(wrap);
  }
  const carrier = el('select');
  for (const [id, name] of [['fedex','FedEx'], ['ups','UPS'], ['dhl','DHL Express'], ['usps','USPS']]) {
    if (['fedex','ups'].includes(id) || rule.carrier === id) carrier.append(new Option(name, id));
  }
  field('carrier', 'Carrier', carrier);
  field('service', 'Service');
  field('markupPercent', 'Markup (%)');
  field('flatFee', 'Handling fee ($)');
  field('minimumPrice', 'Minimum shipping price ($)');
  const enabledLabel = el('label', undefined, 'pricing-check');
  const enabled = el('input');
  enabled.type = 'checkbox';
  enabled.checked = rule.enabled;
  enabledLabel.append(enabled, el('span', 'Use this rule'));
  const removeButton = button('Remove this rule', () => remove(row), 'text-button');
  const top = el('div', undefined, 'pricing-rule-heading');
  top.append(heading, removeButton);
  row.append(top, fields, enabledLabel, example);
  return {
    row, inputs, example,
    number(index) {
      heading.textContent = 'Rule ' + (index + 1);
      row.setAttribute('aria-label', heading.textContent);
      removeButton.setAttribute('aria-label', 'Remove this rule (' + (index + 1) + ')');
    },
    value() {
      const values = {id:rule.id, enabled:enabled.checked};
      for (const [key, input] of Object.entries(inputs)) values[key] = input.value.trim();
      return values;
    }
  };
}

export function initShippingPricing({api, getContext, refreshContext, invalidatePackage}) {
  const css = el('link');
  css.rel = 'stylesheet';
  css.href = './shipping-pricing-ui.css';
  document.head.append(css);
  const dialog = el('dialog', undefined, 'pricing-dialog');
  dialog.id = 'pricing-dialog';
  const head = el('div', undefined, 'dialog-heading');
  const title = el('h2', 'Carrier price rules');
  title.id = 'pricing-title';
  title.tabIndex = -1;
  dialog.setAttribute('aria-labelledby', title.id);
  const close = button('Close', () => leave());
  head.append(title, close);
  const message = el('p', '', 'notice');
  message.tabIndex = -1;
  message.hidden = true;
  const body = el('div');
  const guard = el('section', undefined, 'notice amber pricing-leave');
  guard.hidden = true;
  guard.setAttribute('role', 'alert');
  const keep = button('Keep editing', keepEditing, 'primary-button');
  const discard = button('Discard changes', () => {
    const next = scope?.leave;
    if (!next || !current(scope)) return;
    scope.dirty = false;
    next();
  });
  guard.append(el('h3', 'Discard unsaved price rules?'), keep, discard);
  dialog.append(head, guard, message, body);
  document.body.append(dialog);

  const state = () => getContext().state;
  const read = () => api('/api/shipping-pricing', undefined, 'GET');
  let scope, timer;
  const current = view => !!view && scope === view && dialog.open &&
    privateViewCurrent(state(), view.identity, {owner:true, allowOwnerSetup:true});

  function say(text, error = false) {
    message.setAttribute('role', error ? 'alert' : 'status');
    message.classList.toggle('amber', error);
    message.hidden = !text;
    message.textContent = text;
  }

  function clear() {
    clearTimeout(timer);
    scope = null;
    guard.hidden = true;
    body.hidden = body.inert = close.disabled = false;
    dialog.setAttribute('aria-busy', 'false');
    body.replaceChildren();
    say('');
  }

  function checkAccess() {
    if (!scope) return;
    if (!current(scope)) {
      clear();
      dialog.close();
      return;
    }
    clearTimeout(timer);
    const {manager, staff} = state();
    const expiry = Math.min(manager.expiresAt ?? Infinity, staff?.current?.expiresAt ?? Infinity);
    if (Number.isFinite(expiry)) timer = setTimeout(checkAccess, Math.max(1, expiry - Date.now() + 5));
  }

  function leave(next = () => dialog.close()) {
    if (scope?.saving || scope?.leave) return;
    if (!scope?.dirty || !current(scope)) return next();
    scope.leave = next;
    body.hidden = true;
    guard.hidden = false;
    keep.focus();
  }

  function keepEditing() {
    if (!current(scope)) return checkAccess();
    scope.leave = null;
    guard.hidden = true;
    body.hidden = false;
    (scope.focus?.isConnected ? scope.focus : title).focus();
  }

  async function open() {
    if (dialog.open && (scope?.saving || scope?.dirty)) return;
    clear();
    const view = scope = {identity:privateViewIdentity(state())};
    if (!dialog.open) dialog.showModal();
    checkAccess();
    if (!current(view)) return;
    title.focus();
    say('Opening price rules…');
    try {
      const data = await read();
      if (!current(view)) return;
      render(view, data);
      say('');
    } catch (error) {
      if (!current(view)) return;
      say(error.message, true);
      const retry = button('Retry price rules', open);
      body.replaceChildren(retry);
      retry.focus();
    }
  }

  async function syncSaved(view) {
    if (!current(view) || view.syncing) return;
    view.syncing = true;
    body.inert = true;
    say('Refreshing saved prices…');
    try {
      const updated = await refreshContext();
      if (!current(view)) return;
      render(view, updated.shippingPricing);
      say('Carrier price rules saved. Find fresh quotes before taking a shipping payment.');
      message.focus();
    } catch {
      if (!current(view)) return;
      const retry = button('Refresh saved prices', () => syncSaved(view));
      body.replaceChildren(retry);
      say('Price rules were saved. Refresh before using these prices at the counter.', true);
      body.inert = false;
      retry.focus();
    } finally {
      view.syncing = false;
      if (current(view)) body.inert = false;
    }
  }

  async function save(view, revision, rules) {
    if (!current(view) || view.saving || view.leave) return;
    view.saving = close.disabled = body.inert = true;
    dialog.setAttribute('aria-busy', 'true');
    say('Saving price rules…');
    try {
      try {
        await api('/api/shipping-pricing', {expectedRevision:revision, rules});
      } catch (error) {
        if (!current(view)) return;
        if (error.status && error.status < 500) throw error;
        // A lost reply may follow a successful write. Reconcile without resubmitting.
        const saved = await read().catch(() => null);
        if (!current(view)) return;
        if (saved?.revision !== revision + 1 || JSON.stringify(saved.rules) !== JSON.stringify(rules)) {
          invalidatePackage();
          throw Error('Could not confirm the save. Check the saved price rules before trying again.');
        }
      }
      if (!current(view)) return;
      invalidatePackage();
      view.dirty = false;
      body.replaceChildren();
      await syncSaved(view);
    } catch (error) {
      if (!current(view)) return;
      say(error.message, true);
      message.focus();
    } finally {
      view.saving = false;
      if (current(view)) {
        close.disabled = body.inert = false;
        dialog.setAttribute('aria-busy', 'false');
      }
    }
  }

  function render(view, data) {
    const editors = [];
    const form = el('form'), list = el('div', undefined, 'pricing-list');
    const actions = el('div', undefined, 'pricing-actions');
    const settings = state().settings;
    const intro = el('p', 'A service rule takes priority over a carrier rule. Otherwise the store uses ' +
      settings.markupPercent + '% markup and a $' + settings.flatFee + ' fee. Packing and tax are separate.', 'pricing-intro');
    const add = button('Add a carrier price rule', () => {
      const editor = append({id:crypto.randomUUID(), carrier:'ups', service:'',
        markupPercent:settings.markupPercent ?? '20', flatFee:'0.00', minimumPrice:'0.00', enabled:true});
      update();
      editor.inputs.carrier.focus();
    });
    const submit = el('button', 'Save price rules', 'primary-button');
    submit.type = 'submit';
    actions.append(add, submit);
    form.append(intro, list, actions, el('p',
      'Saving clears current quotes. Paid receipts and purchased labels keep their original amounts.', 'field-hint'));
    body.replaceChildren(form);
    const values = () => editors.map(editor => editor.value());
    function append(rule) {
      const editor = ruleEditor(rule, remove);
      editors.push(editor);
      list.append(editor.row);
      return editor;
    }
    function remove(row) {
      const index = editors.findIndex(editor => editor.row === row);
      editors.splice(index, 1);
      row.remove();
      update();
      ((editors[index] ?? editors[index - 1])?.inputs.carrier ?? add).focus();
    }
    for (const rule of data.rules) append(rule);
    const baseline = JSON.stringify(values());

    function update(focusError = false) {
      const draft = values();
      view.dirty = baseline !== JSON.stringify(draft);
      say('');
      add.disabled = editors.length >= 200;
      for (const input of form.querySelectorAll('[aria-invalid]')) {
        input.removeAttribute('aria-invalid');
        input.removeAttribute('aria-describedby');
      }
      editors.forEach((editor, index) => {
        editor.number(index);
        editor.example.classList.remove('pricing-invalid');
      });
      try {
        const rules = validateShippingPriceRules(draft);
        rules.forEach((rule, index) => {
          const price = calculateShippingPrice(1000, rule.carrier, rule.service, settings, {revision:data.revision, rules});
          const source = !price?.pricingRuleId ? 'store prices' : price.pricingRuleId === rule.id ?
            'this rule' : 'rule ' + (1 + rules.findIndex(item => item.id === price.pricingRuleId));
          editors[index].example.textContent = price ?
            '$10.00 carrier cost → ' + formatMoney(price.totalCents) + ' shipping using ' + source + '.' :
            'Check the store markup and fee to see an example.';
        });
        return rules;
      } catch (error) {
        for (const editor of editors) editor.example.textContent = 'Fix the highlighted rule to see prices.';
        const editor = editors[error.index], input = editor?.inputs[error.field];
        if (!input) { say(error.message, true); return; }
        editor.example.textContent = error.message;
        editor.example.classList.add('pricing-invalid');
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', editor.example.id);
        if (focusError) {
          say('Rule ' + (error.index + 1) + '. ' + error.message, true);
          input.focus();
        }
      }
    }
    update();
    form.addEventListener('focusin', event => { view.focus = event.target; });
    form.addEventListener('input', () => update());
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!current(view) || view.saving || view.leave) return;
      const rules = update(true);
      if (rules) void save(view, data.revision, rules);
    });
  }

  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    if (scope?.leave) keepEditing();
    else leave();
  });
  dialog.addEventListener('shipsimple:request-back', event => {
    if (!scope?.dirty && !scope?.saving) return;
    event.preventDefault();
    leave(event.detail?.confirm);
  });
  dialog.addEventListener('close', () => { if (!dialog.open) clear(); });
  for (const name of ['shipsimple:manager','shipsimple:staff','shipsimple:state','shipsimple:owner-activity','shipsimple:staff-activity'])
    document.addEventListener(name, checkAccess);
  document.addEventListener('shipsimple:staff-needed', () => {
    if (scope) { clear(); dialog.close(); }
  });
  const shortcut = el('section', undefined, 'pricing-shortcut');
  shortcut.append(el('h3', 'Carrier price rules'), el('p',
    'Use the normal markup for every carrier, or set different prices for a carrier or service.', 'field-hint'),
    button('Set carrier price rules', open));
  document.getElementById('manager-lock')?.before(shortcut);
  return {open};
}
