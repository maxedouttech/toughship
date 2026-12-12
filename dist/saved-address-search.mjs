import {captureCounterReplyScope} from './counter-session-core.mjs';
import {privateViewAllowed} from './private-view-scope.mjs';

// Consent and details can change between typing the query and choosing a row.
export async function readSavedContact(api, match, account = false) {
  const id = encodeURIComponent(match.id);
  const current = account
    ? (await api('/api/customer-accounts/contact-lookup?id=' + id, undefined, 'GET')).customers?.[0]
    : (await api('/api/counter/contacts/' + id, undefined, 'GET')).contact;
  if (!current || current.id !== match.id || current.active === false || current.consent?.granted === false) {
    throw Error('This contact is no longer available. Press Enter to search again.');
  }
  if (account ? match.revision !== current.revision : match.updatedAt !== current.updatedAt) {
    throw Error('This contact changed. Press Enter to check the latest details.');
  }
  return current;
}

// Focus stays in the editable combobox, including when the highlighted row scrolls.
export function savedAddressSearch({
  input, list, status, party, getState, snapshot, lookup, option, resolve, apply,
}) {
  let timer, generation = 0, active = -1, rows = [], pending = false, chooseRow;
  let identity = captureCounterReplyScope(getState()).staff;
  const isSender = party === 'sender';
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-controls', list.id);
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-describedby', status.id);
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Saved ' + party + ' matches');

  function close(message = '') {
    clearTimeout(timer);
    timer = chooseRow = undefined;
    generation++;
    pending = false;
    active = -1;
    rows = [];
    list.hidden = true;
    list.replaceChildren();
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    input.removeAttribute('aria-busy');
    status.textContent = message;
  }
  function reset() {
    close();
    input.value = '';
  }
  function highlight(index) {
    if (active >= 0) list.children[active]?.setAttribute('aria-selected', 'false');
    active = index;
    const item = list.children[index];
    item.setAttribute('aria-selected', 'true');
    input.setAttribute('aria-activedescendant', item.id);
    item.scrollIntoView({block:'nearest'});
  }
  function available() {
    return !input.disabled && document.body.dataset.staffEntryRequired !== 'true'
      && privateViewAllowed(getState());
  }
  function schedule(immediate = false) {
    close();
    const query = input.value.trim();
    if (!available()) return;
    if (query.length < 2) {
      if (immediate) status.textContent = 'Enter at least two letters or digits.';
      return;
    }
    const own = generation, before = snapshot();
    const current = () => {
      if (own !== generation) return false;
      if (available() && input.value.trim() === query && before === snapshot()
          && identity === captureCounterReplyScope(getState()).staff) return true;
      close();
      return false;
    };
    async function find() {
      if (!current()) return;
      timer = undefined;
      pending = true;
      input.setAttribute('aria-busy', 'true');
      status.textContent = 'Looking for saved ' + party + 's…';
      try {
        const {items, message} = await lookup(query);
        if (!current()) return;
        rows = items;
        const fragment = document.createDocumentFragment();
        items.forEach((candidate,index) => {
          const item = option(candidate);
          item.id = list.id + '-' + index;
          item.setAttribute('role','option');
          item.setAttribute('aria-selected','false');
          item.addEventListener('pointerdown', event => event.preventDefault());
          item.addEventListener('click', () => choose(index));
          fragment.append(item);
        });
        list.replaceChildren(fragment);
        list.hidden = !items.length;
        list.scrollTop = 0;
        input.setAttribute('aria-expanded', String(!list.hidden));
        status.textContent = message;
      } catch {
        if (current()) close('Saved ' + party + 's unavailable. Press Enter to retry or enter the details below.');
      } finally {
        if (own === generation) {
          pending = false;
          input.removeAttribute('aria-busy');
        }
      }
    }
    async function choose(index) {
      if (pending || !current() || !rows[index]) return;
      highlight(index);
      input.setAttribute('aria-busy','true');
      status.textContent = 'Checking the saved ' + party + '…';
      pending = true;
      try {
        const candidate = await resolve(rows[index]);
        if (!current()) return;
        const {name,message} = apply(candidate);
        close(message);
        input.value = name;
      } catch (error) {
        if (current()) close(error.message || 'Check the saved ' + party + ' and try again.');
      }
    }
    chooseRow = choose;
    if (immediate) void find();
    else timer = setTimeout(find, 250);
  }
  input.addEventListener('input', event => event.isComposing ? close() : schedule());
  input.addEventListener('keydown', event => {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    const key = event.key;
    if (key === 'Escape' && (timer || rows.length || pending)) {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (key === 'Enter') {
      event.preventDefault();
      if (pending || event.repeat) return;
      if (!rows.length) schedule(true);
      else if (active >= 0) void chooseRow(active);
      else if (isSender && rows.length === 1) void chooseRow(0);
      else status.textContent = 'Use the arrow keys and Enter, or click a saved ' + party + '.';
    } else if (rows.length && (key === 'ArrowDown' || key === 'ArrowUp')) {
      event.preventDefault();
      if (!pending) highlight(active < 0 ? (key === 'ArrowUp' ? rows.length - 1 : 0)
        : (active + (key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length);
    }
  });
  input.addEventListener('blur', () => {
    if (timer || rows.length || pending) close();
  });
  document.addEventListener('shipsimple:state', () => {
    const next = captureCounterReplyScope(getState()).staff;
    if (identity !== next || !available()) reset();
    identity = next;
  });
  document.addEventListener('shipsimple:staff-entry', event => {
    if (event.detail?.required) reset();
  });
  document.addEventListener('shipsimple:shipment-draft-replacing', reset);
  close();
  return {close, reset};
}
