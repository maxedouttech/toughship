import {icon} from './counter-icons.mjs';
import {FIND_LIMIT, findQuery, findSources, findRows, findViewer} from './find-anything-core.mjs';

const statuses = {
  archived: 'Archived · saved history', paid: 'Paid', purchased: 'Label purchased',
  purchase_unknown: 'Check saved purchase', purchasing: 'Check saved purchase', prepared: 'Not purchased',
  purchase_rejected: 'Purchase not completed', purchase_not_created: 'Not purchased',
  received: 'In store', handed_over: 'Handed to carrier', collected: 'Collected', cancelled: 'Cancelled',
  available: 'Available', occupied: 'Rented', reserved: 'Reserved', active: 'Active rental',
  closed: 'Closed rental', voided: 'Postage voided',
};
const sharedDomains = new Set(['all','register','shipments','operations','mail-services','customer-accounts','counter']);

function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

function button(text, id, action, cls = 'secondary-button') {
  const node = el('button', text, cls);
  node.type = 'button';
  if (id) node.id = id;
  if (action) node.addEventListener('click', action);
  return node;
}

function resultButton(row, onOpen) {
  const item = button(undefined, '', () => onOpen(row, item), 'find-row');
  item.dataset.findKind = row.kind;
  item.dataset.findId = row.id;
  const text = el('span', undefined, 'find-row-copy');
  text.append(el('strong', row.title));
  if (row.detail) text.append(el('span', row.detail));
  if (row.reference) text.append(el('small', row.reference));
  if (Object.hasOwn(statuses, row.status)) text.append(el('small', statuses[row.status], 'find-record-status'));
  item.append(text, el('span', 'Open ›', 'find-row-open'));
  return item;
}

let current;
export function initFindAnything({api, getContext, openReceipt, openShipment, openOperation, openMail, openCustomer} = {}) {
  if (current) return current;
  const css = el('link');
  css.rel = 'stylesheet';
  css.href = new URL('./find-anything-ui.css', import.meta.url).href;
  document.head.append(css);
  const launch = button(undefined, 'find-anything-open', open, 'cs-find-open');
  launch.append(icon('search', 22), el('span', 'Find anything'));
  document.querySelector('.cs-toolbar')?.insertBefore(launch, document.getElementById('cs-cart-shortcut'));

  const dialog = el('dialog', undefined, 'find-dialog');
  dialog.id = 'find-anything-dialog';
  dialog.dataset.counterWorkspace = 'true';
  const head = el('header', undefined, 'cw-workspace-head find-heading');
  const copy = el('div', undefined, 'find-heading-copy');
  const title = el('h2', 'Find anything');
  title.id = 'find-anything-title';
  dialog.setAttribute('aria-labelledby', title.id);
  const signedIn = el('p', '', 'find-current-employee');
  signedIn.id = 'find-anything-current-employee';
  copy.append(title, signedIn);
  const actions = el('div', undefined, 'find-heading-actions');
  const switchStaff = button('Switch employee', 'find-anything-switch-employee', () => document.getElementById('staff-switch')?.click());
  const lock = button('Lock register', 'find-anything-lock-register', () => document.getElementById('staff-lock')?.click());
  actions.append(switchStaff, lock, button('Close', 'find-anything-close', () => dialog.close()));
  head.append(copy, actions);

  const body = el('div', undefined, 'find-body');
  const form = el('form', undefined, 'find-form');
  const label = el('label', 'Name, phone, receipt, tracking or mailbox number');
  const input = el('input');
  input.id = 'find-anything-query';
  input.type = 'search';
  input.maxLength = 100;
  input.autocomplete = 'off';
  input.placeholder = 'Scan or type here';
  label.htmlFor = input.id;
  label.append(input);
  const submit = button('Find', 'find-anything-submit', null, 'primary-button');
  submit.type = 'submit';
  form.append(label, submit, button('Clear', 'find-anything-clear', () => {
    clearResults(true);
    input.focus();
  }));

  const summary = el('div', undefined, 'find-summary');
  const status = el('p', '', 'find-status');
  status.id = 'find-anything-status';
  status.setAttribute('role', 'status');
  const filter = el('select');
  filter.id = 'find-anything-type';
  filter.setAttribute('aria-label', 'Show matches by record type');
  const retry = button('Retry unavailable searches', 'find-anything-retry', retryFailed);
  filter.hidden = retry.hidden = true;
  const results = el('div', undefined, 'find-results');
  results.id = 'find-anything-results';
  filter.setAttribute('aria-controls', results.id);
  input.setAttribute('aria-describedby', status.id);
  summary.append(status, retry, filter);
  body.append(form, summary, results);
  dialog.append(head, body);
  document.body.append(dialog);

  // A search owns its seven independent reads and any subsequent detail view.
  // Object identity also distinguishes consecutive scans of the same reference.
  let active, opening, detail, expiry, identity, focusBefore;
  const viewer = () => findViewer(getContext()?.state, {
    offline: document.body.dataset.hubOffline === 'true',
    entryRequired: document.body.dataset.staffEntryRequired === 'true',
  });

  function clearResults(clearQuery = false) {
    active = opening = detail = null;
    results.replaceChildren();
    results.removeAttribute('aria-busy');
    filter.replaceChildren();
    filter.hidden = retry.hidden = true;
    if (clearQuery) input.value = '';
    status.textContent = findQuery(input.value).message;
  }

  function privacy() {
    const who = viewer();
    launch.disabled = switchStaff.disabled = lock.disabled = !who.allowed;
    const person = who.allowed && getContext()?.state?.staff?.current?.name;
    signedIn.textContent = person ? 'Signed in: ' + person : '';
    signedIn.hidden = !person;
    if (identity !== who.key || !who.allowed) {
      identity = who.key;
      clearResults(true);
      if (dialog.open && !who.allowed) dialog.close();
    }
    clearTimeout(expiry);
    const at = getContext()?.state?.staff?.current?.expiresAt;
    if (who.allowed && Number.isFinite(at)) expiry = setTimeout(privacy, Math.max(1, Math.min(2147483647, at - Date.now() + 5)));
    return who;
  }

  function valid(search) {
    return search && active === search && dialog.open && viewer().key === search.key &&
      findQuery(input.value).query === search.query;
  }

  function focusVisible(node) {
    node.focus({preventScroll:true});
    const rect = node.getBoundingClientRect();
    if (rect.top < head.getBoundingClientRect().bottom || rect.bottom > dialog.getBoundingClientRect().bottom) {
      node.scrollIntoView({block:'center'});
    }
  }

  function showRecipient(record, trigger) {
    const panel = el('section', undefined, 'find-group find-detail');
    const back = button('Back to results', '', () => {
      panel.remove();
      detail = null;
      showGroups();
      focusVisible(trigger);
    });
    panel.append(back, el('h3', record.name || 'Saved recipient'));
    const address = record.address || {};
    const lines = [record.company, record.phone, record.email, ...(address.streetLines || []),
      [address.city, address.state, address.postalCode].filter(Boolean).join(', '), address.countryCode];
    for (const line of lines) if (typeof line === 'string' && line) panel.append(el('p', line));
    panel.append(el('p', 'Viewing this saved address leaves the shipment unchanged.', 'find-help'));
    detail = panel;
    results.append(panel);
    showGroups();
    status.textContent = 'Saved recipient details';
    focusVisible(back);
  }

  const actionsByKind = {
    receipt: row => openReceipt(row.id),
    shipment: row => openShipment(row.id),
    operation: row => openOperation(row.id),
    package: row => openMail({packageId:row.id}),
    customer: row => openCustomer({customerId:row.id}),
    lease: row => openMail({leaseId:row.id}),
    mailbox: row => openMail(row.leaseId ? {leaseId:row.leaseId} : {tab:'mailboxes', mailboxId:row.id}),
  };

  async function openRow(row, trigger) {
    const search = active;
    if (!valid(search) || !trigger.isConnected || detail || opening && opening.kind !== 'recipient') return;
    const request = {kind:row.kind};
    opening = request;
    status.textContent = 'Opening the saved record…';
    const live = () => request === opening && valid(search);
    try {
      if (row.kind === 'recipient') {
        const {contact} = await api('/api/counter/contacts/' + encodeURIComponent(row.id), undefined, 'GET');
        if (!live()) return;
        if (contact?.id !== row.id) throw Error('That saved recipient is no longer available. Search again.');
        showRecipient(contact, trigger);
      } else {
        await actionsByKind[row.kind](row);
        if (live()) status.textContent = 'Close the saved record to return to these results.';
      }
    } catch (error) {
      if (live()) status.textContent = error.message || 'The record could not open. Try again in its original tool.';
    } finally {
      if (opening === request) opening = null;
    }
  }

  function showGroups() {
    const groups = active.groups;
    const pending = groups.some(group => group.pending);
    const failed = groups.filter(group => group.error);
    const matched = groups.filter(group => group.rows.length);
    const total = matched.reduce((count, group) => count + group.rows.length, 0);
    const selected = filter.value;
    results.setAttribute('aria-busy', String(pending));
    results.classList.toggle('is-single', Boolean(selected) || matched.length + failed.length === 1);
    for (const group of groups) {
      group.section.hidden = !!detail || (selected ? group.key !== selected : !group.rows.length && !group.error);
    }
    filter.hidden = !!detail || matched.length < 2;
    retry.hidden = !!detail || !failed.length;
    if (detail || opening) return;
    const count = selected ? matched.find(group => group.key === selected)?.rows.length : total;
    let message = count ? 'Showing ' + count + (count === 1 ? ' match.' : ' matches.') :
      pending ? 'Looking through saved store records…' : failed.length ? '' : 'No matching records. Check the name or number, then try again.';
    if (pending && count) message += ' Checking other records…';
    if (failed.length) message += ' Some record types could not be checked.';
    if (active.changed) message += ' Store records changed. Choose Find to refresh the list.';
    status.textContent = message.trim();
  }

  function updateFilter() {
    const previous = filter.value;
    const matches = active.groups.filter(group => group.rows.length);
    const total = matches.reduce((sum, group) => sum + group.rows.length, 0);
    filter.replaceChildren(new Option('All record types (' + total + ')', ''));
    for (const group of matches) filter.add(new Option(group.title + ' (' + group.rows.length + ')', group.key));
    if (matches.some(group => group.key === previous)) filter.value = previous;
  }

  // Each reply updates its own section. Late replies cannot replace a button
  // while the clerk is focusing it or viewing the corresponding record.
  async function loadGroup(search, group) {
    const {section, title, path, payload, method, key} = group;
    group.pending = true;
    group.error = '';
    section.replaceChildren();
    try {
      const data = await api(path, payload, method, {timeoutMs:8000});
      if (!valid(search)) return;
      const {rows, more} = findRows(key, data);
      group.rows = rows;
      if (rows.length) {
        const heading = el('h3', title);
        heading.append(el('span', String(rows.length), 'find-count'));
        section.append(heading);
        for (const row of rows) section.append(resultButton(row, openRow));
        if (more) section.append(el('p', 'Showing up to ' + FIND_LIMIT + ' matches. Add more of the name or number to narrow the list.', 'find-help'));
      }
    } catch (error) {
      if (!valid(search)) return;
      group.error = error.status === 401 || error.status === 403
        ? 'Sign-in or permission is required for these records.'
        : 'Temporarily unavailable. Retry this search above.';
      section.append(el('h3', title), el('p', group.error));
    }
    group.pending = false;
    section.classList.toggle('find-unavailable', !!group.error);
    updateFilter();
    showGroups();
  }

  function retryFailed() {
    if (!valid(active)) return;
    const failed = active.groups.filter(group => group.error);
    if (!failed.length) return;
    // The retry button disappears while the failed sources are being checked.
    if (document.activeElement === retry) input.focus();
    for (const group of failed) void loadGroup(active, group);
    showGroups();
  }

  function search() {
    const who = privacy();
    if (!dialog.open || !who.allowed) return;
    const check = findQuery(input.value);
    clearResults();
    if (!check.valid) return;
    const groups = findSources(check.query).map(source => {
      const section = el('section', undefined, 'find-group');
      section.dataset.findGroup = source.key;
      section.hidden = true;
      results.append(section);
      return {...source, section, rows:[], pending:true};
    });
    active = {groups, key:who.key, query:check.query, changed:false};
    showGroups();
    dialog.scrollTop = 0;
    for (const group of groups) void loadGroup(active, group);
  }

  function open() {
    if (!privacy().allowed) return;
    if (!dialog.open) {
      clearResults(true);
      focusBefore = document.activeElement;
      dialog.showModal();
    }
    input.focus();
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    search();
    // Scanners send a trailing Enter. The next scan should replace this reference.
    if (document.activeElement === input) input.select();
  });
  input.addEventListener('input', () => {
    clearResults();
    if (findQuery(input.value).valid) status.textContent = 'Choose Find or press Enter to search saved records.';
  });
  filter.addEventListener('change', () => {
    if (!valid(active)) return;
    if (opening?.kind === 'recipient') opening = null;
    showGroups();
    dialog.scrollTop = 0;
  });
  dialog.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing || detail) return;
    const down = event.key === 'ArrowDown';
    if (!down && event.key !== 'ArrowUp') return;
    const row = event.target.closest('[data-find-id]');
    if (!row && (event.target !== input || !down)) return;
    const items = [...results.querySelectorAll('.find-group:not([hidden]) [data-find-id]')];
    if (!items.length) return;
    event.preventDefault();
    const next = row ? items.indexOf(row) + (down ? 1 : -1) : 0;
    focusVisible(next < 0 ? input : items[Math.min(next, items.length - 1)]);
  });

  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    clearResults(true);
    if (focusBefore?.isConnected && !document.querySelector('dialog[open]')) focusBefore.focus({preventScroll:true});
  });
  for (const name of ['state','staff','staff-entry','manager','staff-activity']) {
    document.addEventListener('shipsimple:' + name, () => queueMicrotask(privacy));
  }
  document.addEventListener('shipsimple:staff-needed', () => {
    clearResults(true);
    if (dialog.open) dialog.close();
  });
  document.addEventListener('shipsimple:shared-update', event => {
    const changed = event.detail?.domains || [];
    if (!dialog.open || !active || !changed.some(domain => sharedDomains.has(domain))) return;
    if (detail || opening?.kind === 'recipient') {
      const restore = results.contains(document.activeElement);
      clearResults();
      status.textContent = 'Store records changed. Choose Find to show the latest matches.';
      if (restore) input.focus();
    } else {
      active.changed = true;
      showGroups();
    }
  });
  const observer = new MutationObserver(privacy);
  observer.observe(document.body, {attributes:true, attributeFilter:['data-hub-offline','data-staff-entry-required']});
  window.addEventListener('pagehide', () => { observer.disconnect(); clearTimeout(expiry); clearResults(true); });
  privacy();
  current = {open, clear:() => clearResults(true)};
  return current;
}
