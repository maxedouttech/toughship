import { saveBlob } from './local-file-download.mjs';
import { itemAvailability } from './item-availability-core.mjs';
import { recordSaved, windowScopeCopy } from './record-scope-copy.mjs';
import { privateViewIdentity, privateViewAllowed } from './private-view-scope.mjs';
import { migrationSource, renderInventoryMigration } from './inventory-migration-ui.mjs';
import { isCanonicalInventoryHeaders } from './inventory-migration-core.mjs';
import { createCatalogIdentifiersUI } from './catalog-identifiers-ui.mjs';
import { createImportDraftSupport } from './import-drafts-ui.mjs';
import {
  inventoryImportSourceContent,
  inventoryImportDraft,
  rebuildInventoryCsv,
  restoreInventoryReview,
  volatileImportEntries,
  rememberVolatileImport,
  removeVolatileImport,
} from './import-draft-core.mjs';
import { watchSharedList } from './shared-refresh.mjs';
import { icon } from './counter-icons.mjs';
import { formatMoney, parseMoneyToCents } from './quote-core.mjs';
import {
  loadCatalogVisuals,
  getCachedCatalogVisuals,
  setCachedCatalogVisuals,
  renderItemVisualInto,
  renderCategoryVisualInto,
  createItemVisualPicker,
  createCategoryVisualEditor,
} from './catalog-visuals-ui.mjs';

const make = (tag, text, css) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = String(text);
  if (css) n.className = css;
  return n;
};
const categories = { products: 'Retail products', packing: 'Packing supplies', services: 'Other services' };
const dollars = (value) => (Number.isSafeInteger(value) ? (value / 100).toFixed(2) : '');
const requestFor = () => {
  let last;
  return (payload) => {
    const fingerprint = JSON.stringify(payload);
    if (last?.fingerprint !== fingerprint) last = { fingerprint, id: crypto.randomUUID() };
    return { ...payload, requestId: last.id };
  };
};

export function initRetailInventory({
  api,
  getContext,
  refreshContext,
  onUnlock,
  onUpdated,
  onBarcodeLabel,
} = {}) {
  if (typeof api !== 'function' || typeof getContext !== 'function')
    throw new TypeError('Inventory needs the local register connection.');
  const identifiers = createCatalogIdentifiersUI({
    api,
    getContext,
    onUpdated: () => {
      onUpdated?.();
      if (dialog.open) run(reload);
    },
  });
  const css = make('link');
  css.rel = 'stylesheet';
  css.href = './retail-inventory-ui.css';
  document.head.append(css);
  const dialog = make('dialog', undefined, 'ri-dialog');
  dialog.id = 'retail-inventory-dialog';
  dialog.setAttribute('aria-labelledby', 'ri-title');
  const head = make('header', undefined, 'ri-head'),
    heading = make('div'),
    title = make('h2', 'Items & stock');
  title.id = 'ri-title';
  title.tabIndex = -1;
  heading.append(title, make('p', 'Your prices, barcodes and quantities — all in one place.', 'ri-subtitle'));
  const close = button('Close', () => leave(() => dialog.close()), 'close');
  close.id = 'ri-close';
  head.append(heading, close);
  const body = make('div', undefined, 'ri-body'),
    status = make('p', undefined, 'ri-status'),
    leavePanel = make('div', undefined, 'ri-leave');
  status.id = 'ri-status';
  status.hidden = true;
  status.setAttribute('role', 'status');
  leavePanel.hidden = true;
  leavePanel.setAttribute('role', 'alert');
  const recovery = make('div', undefined, 'ri-recovery');
  recovery.hidden = true;
  const foot = make('footer', undefined, 'ri-foot');
  foot.append(status, recovery, leavePanel);
  dialog.append(head, body, foot);
  document.body.append(dialog);
  new ResizeObserver(() => dialog.style.setProperty('--ri-footer-height', foot.offsetHeight + 'px')).observe(
    foot
  );
  let focusAfterSave = false,
    retiredSearch = { query: '', offset: 0 };
  let catalog = null,
    busy = false,
    generation = 0,
    dirty = false,
    uncertainSave = false,
    view = 'closed',
    ownerTimer,
    afterLeave = null,
    filterState = { query: '', category: 'all', status: 'active' },
    recentImport = null,
    importChanged = false,
    staffAccess = null,
    draftEmployee = null,
    activeImport = null,
    importSubmitting = false,
    resumeNeedsRefresh = false,
    operationIdentity = null,
    importIdentity = null,
    activeEditLine = null,
    inventoryPending = null,
    privacyGeneration = 0,
    activeRun = 0,
    viewIdentity = null,
    viewEmployee = null,
    acceptedImportNotice = null;
  // Unacknowledged typing stays private in memory; acknowledged import drafts use protected storage, never browser storage.
  const suspendedImports = new Map(),
    staff = () => staffAccess || getContext()?.state?.staff,
    employee = () => staff()?.current?.id;
  const privateState = () => ({ ...getContext()?.state, staff: staff() });
  const owner = () =>
    privateViewAllowed(getContext()?.state ? privateState() : null, { owner: true, capability: 'cost_view' });
  const identity = () => privateViewIdentity(getContext()?.state ? privateState() : null);
  const suspendedRetail = new Map(),
    mutationNotes = new Map();
  const viewChanged = () =>
    Object.assign(
      Error('The employee or owner access changed. Reopen Items & stock to check your saved work.'),
      { code: 'RETAIL_VIEW_CHANGED', status: 409 }
    );
  async function scopedApi(path, payload, method = 'POST') {
    const epoch = privacyGeneration,
      key = identity(),
      person = employee();
    if (!owner()) throw viewChanged();
    const note =
      method === 'POST' && payload?.requestId
        ? { id: payload.requestId, path, status: 'waiting', epoch, generation }
        : null;
    if (note) {
      const notes = mutationNotes.get(person) || new Map();
      notes.set(note.id, note);
      mutationNotes.set(person, notes);
    }
    let value;
    try {
      value = await api(path, payload, method);
      if (note) {
        note.status = 'saved';
        note.resultId = value.item?.id || value.category?.id || value.adjustment?.id || null;
      }
    } catch (error) {
      if (note)
        note.status =
          error.status >= 400 && error.status < 500 && !error.ambiguous ? 'not_saved' : 'uncertain';
      if (epoch !== privacyGeneration || key !== identity() || !owner()) throw viewChanged();
      throw error;
    }
    if (epoch !== privacyGeneration || key !== identity() || !owner()) throw viewChanged();
    if (note) mutationNotes.get(person)?.delete(note.id);
    return value;
  }
  const drafts = createImportDraftSupport({
    api,
    kind: 'inventory_import',
    identity,
    employee,
    enabled: () => dialog.open && owner() && /^[0-9a-f-]{36}$/i.test(employee() || ''),
    container: dialog,
    capture: () =>
      ['migration', 'preview', 'import-editor'].includes(view) && activeImport
        ? inventoryImportDraft(activeImport, { editor: importEditorDraft(), pendingCommit: inventoryPending })
        : null,
    restore: restoreInventoryDraft,
  });
  dialog.insertBefore(drafts.panel, body);
  const freezeDraft = (value) => {
    if (value && typeof value === 'object') {
      for (const child of Object.values(value)) freezeDraft(child);
      Object.freeze(value);
    }
    return value;
  };
  function storedFileReview(data, scope, seq) {
    if (!fresh(seq) || !noticeScopeCurrent(scope)) return;
    activeImport = null;
    body.replaceChildren(
      make('h3', 'Review this file before continuing', 'ri-section-title'),
      make(
        'p',
        'This draft’s saved-import reference could not be matched to its file and current edits. Your file and its original reference are still kept. Nothing has been imported or closed from this review.',
        'ri-note'
      )
    );
    let detached = false;
    const review = button(
      'Review this file separately',
      () =>
        run(async () => {
          if (!fresh(seq) || !noticeScopeCurrent(scope)) return;
          const separate = structuredClone(data);
          delete separate.pendingCommit;
          if (!detached) {
            drafts.hide();
            inventoryPending = null;
            detached = true;
          }
          await drafts.saveNow(separate);
          if (!fresh(seq) || !noticeScopeCurrent(scope)) return;
          const mounted = await restoreInventoryDraft(separate);
          if (mounted !== undefined && fresh(mounted) && noticeScopeCurrent(scope))
            message(
              'Your file is open separately for review. The earlier draft and its original reference are still kept.'
            );
        }),
      'primary',
      'compare'
    );
    review.id = 'ri-review-kept-file';
    body.append(review);
    message('Your file is kept. Review it separately before saving any inventory.');
  }
  async function restoreInventoryDraft(input) {
    if (!input) return;
    const data = freezeDraft(structuredClone(input));
    resetPage('import-restore');
    inventoryPending = data.pendingCommit || null;
    draftEmployee = employee();
    importIdentity = identity();
    const originalView = generation,
      originalScope = { epoch: privacyGeneration, key: identity(), person: employee() };
    if (inventoryPending) {
      const row = data.editor
          ? data.sourceRows?.find((value) => value.line === data.editor.line && !value.removed)
          : null,
        edited =
          !!data.editor &&
          (!row ||
            Object.entries(data.editor.fields).some(
              ([key, value]) => String(row.fields[key] ?? '') !== value
            ));
      let fingerprint;
      try {
        const bytes = new TextEncoder().encode(JSON.stringify(inventoryImportSourceContent(data.sourceRows))),
          digest = await crypto.subtle.digest('SHA-256', bytes);
        if (!fresh(originalView) || !noticeScopeCurrent(originalScope)) return;
        fingerprint = [...new Uint8Array(digest)]
          .map((value) => value.toString(16).padStart(2, '0'))
          .join('');
      } catch {
        if (fresh(originalView) && noticeScopeCurrent(originalScope))
          storedFileReview(data, originalScope, originalView);
        return;
      }
      if (edited || fingerprint !== data.pendingCommit.contentFingerprint) {
        storedFileReview(data, originalScope, originalView);
        return generation;
      }
      const original = await savedImportResult(data.pendingCommit);
      if (!fresh(originalView) || !noticeScopeCurrent(originalScope)) return;
      if (original) {
        const closure = await drafts.complete(data.pendingCommit.requestId);
        if (!fresh(originalView) || !noticeScopeCurrent(originalScope)) return;
        if (closure?.completed !== true) {
          message('The original import is saved. Your file is kept while its draft completion is checked.');
          const check = button(
            'Check original saved import',
            () => {
              if (fresh(originalView) && noticeScopeCurrent(originalScope))
                run(() => restoreInventoryDraft(data));
            },
            'primary',
            'refresh'
          );
          check.id = 'ri-check-original-completion';
          recovery.append(check);
          recovery.hidden = false;
          return generation;
        }
        inventoryPending = null;
        const mounted = await reload();
        if (mounted === undefined || !fresh(mounted) || !noticeScopeCurrent(originalScope)) return;
        acceptedImportMessage('The original import was already saved. Nothing was imported twice.');
        changed();
        return mounted;
      }
      inventoryPending = null;
    }
    if (data.migration) {
      renderMigration(structuredClone(data.migration));
      message(
        'Your file and column choices are kept. Check price, stock and tax choices again before continuing.'
      );
      return generation;
    }
    uncertainSave = false;
    activeImport = { sourceRows: data.sourceRows, rows: [], errors: [], summary: {}, restoredDraft: true };
    const mounted = await rebuildImport(activeImport);
    if (mounted === undefined || !fresh(mounted) || !noticeScopeCurrent(originalScope)) return;
    if (data.editor && activeImport) {
      const row = sourceImportRows(activeImport).find((row) => row.line === data.editor.line);
      if (row && !row.removed)
        renderImportEditor(
          { ...activeImport, rows: (activeImport.rows || []).filter((value) => value.line !== row.line) },
          { ...row, fields: { ...row.fields, ...data.editor.fields } }
        );
    }
    drafts.schedule();
    return generation;
  }
  function importEditorDraft() {
    if (view !== 'import-editor' || !activeEditLine) return undefined;
    const map = {
        item_name: 'name',
        selling_price: 'price',
        barcode: 'barcode',
        retail_category: 'group',
        stock_quantity: 'quantity',
        low_stock_at: 'low',
        category: 'category',
        unit_cost: 'cost',
      },
      fields = {};
    for (const [key, id] of Object.entries(map)) {
      const input = body.querySelector('#ri-import-edit-' + id);
      if (input) fields[key] = input.value;
    }
    for (const [key, id] of [
      ['track_stock', 'stock'],
      ['active', 'active'],
    ]) {
      const input = body.querySelector('#ri-import-edit-' + id);
      if (input) fields[key] = input.checked ? 'yes' : 'no';
    }
    return { line: activeEditLine, fields };
  }
  async function savedImportResult(pending) {
    try {
      const result = await call(
        '/imports/receipts/' + encodeURIComponent(pending.requestId),
        undefined,
        'GET'
      );
      if (result.receipt?.contentFingerprint !== pending.contentFingerprint)
        throw Error(
          'The original import result differs from this draft. Keep the draft and ask the owner to review it.'
        );
      return result.receipt;
    } catch (error) {
      if (error.status === 404 || error.code === 'REGISTER_INVENTORY_RECEIPT_NOT_FOUND') return null;
      throw error;
    }
  }
  const fresh = (seq) =>
    dialog.open &&
    seq === generation &&
    viewIdentity === identity() &&
    owner() &&
    (!busy || operationIdentity === identity());
  const call = (path, payload, method = 'POST') =>
    scopedApi('/api/register/inventory' + path, payload, method);
  function button(text, callback, kind = 'secondary', picture) {
    const n = make('button', undefined, 'ri-button ri-' + kind);
    n.type = 'button';
    if (picture) n.append(icon(picture, 22));
    n.append(make('span', text));
    n.addEventListener('click', callback);
    return n;
  }
  function field(label, id, { value = '', type = 'text', max = 100, required = false, options } = {}) {
    const wrap = make('label', label, 'ri-field'),
      input = make(options ? 'select' : 'input');
    input.id = id;
    if (options) for (const [key, text] of options) input.append(new Option(text, key));
    else {
      input.type = type;
      input.maxLength = max;
      input.autocomplete = 'off';
    }
    input.value = String(value ?? '');
    input.required = required;
    wrap.append(input);
    return { wrap, input };
  }
  function check(label, id, checked = false) {
    const wrap = make('label', undefined, 'ri-check'),
      input = make('input');
    input.type = 'checkbox';
    input.id = id;
    input.checked = checked;
    wrap.append(input, make('span', label));
    return { wrap, input };
  }
  function message(text, error = false) {
    acceptedImportNotice = null;
    status.textContent = text || '';
    status.hidden = !text;
    status.classList.toggle('ri-error', error);
    status.setAttribute('role', error ? 'alert' : 'status');
    recovery.replaceChildren();
    recovery.hidden = true;
  }
  const noticeScopeCurrent = (value) =>
    !!value &&
    value.epoch === privacyGeneration &&
    value.key === identity() &&
    value.person === employee() &&
    owner();
  function acceptedImportMessage(text) {
    message(text);
    acceptedImportNotice = {
      text,
      epoch: privacyGeneration,
      key: identity(),
      person: employee(),
      generation,
    };
  }
  function invalid(input, text) {
    throw Object.assign(new Error(text), { focusId: input.id });
  }
  function disable(node, value) {
    if (node.hasAttribute('data-ri-disabled')) node.dataset.riDisabled = String(value);
    node.disabled = busy ? true : value;
  }
  function lock(value) {
    busy = value;
    dialog.setAttribute('aria-busy', String(value));
    for (const n of dialog.querySelectorAll('button,input,select,textarea')) {
      if (value) {
        if (!n.hasAttribute('data-ri-disabled')) n.dataset.riDisabled = String(n.disabled);
        n.disabled = true;
      } else if (n.hasAttribute('data-ri-disabled')) {
        n.disabled = n.dataset.riDisabled === 'true';
        delete n.dataset.riDisabled;
      }
    }
  }
  async function run(work) {
    if (busy) return;
    const own = ++activeRun,
      epoch = privacyGeneration,
      key = identity(),
      current = () => own === activeRun && epoch === privacyGeneration && key === identity() && owner();
    operationIdentity = key;
    lock(true);
    let errorField;
    try {
      await work();
    } catch (error) {
      if (current() && dialog.open && error.code !== 'RETAIL_VIEW_CHANGED') {
        message(
          error.message ||
            'This action could not be confirmed. Open the latest inventory before making another change.',
          true
        );
        errorField = error.focusId;
        if (typeof error.recheckImport === 'function') {
          const recheck = button(
            'Review latest inventory',
            () => run(error.recheckImport),
            'primary',
            'refresh'
          );
          recheck.id = 'ri-refresh-import-review';
          recovery.append(recheck);
          recovery.hidden = false;
          const consent = body.querySelector('#ri-import-reviewed');
          if (consent) consent.checked = false;
          const save = foot.querySelector('#ri-save-import');
          if (save) disable(save, true);
        } else if (error.reviewFileAgain || error.code === 'REGISTER_INVENTORY_PREVIEW_EXPIRED') {
          const again = button('Choose file again', () => leave(renderImport), 'secondary', 'up');
          again.id = 'ri-import-reload-file';
          recovery.append(again);
          recovery.hidden = false;
        }
        if (
          error.recoverInventory ||
          [
            'REGISTER_CATALOG_CHANGED',
            'REGISTER_CHANGED',
            'REGISTER_STOCK_CHANGED',
            'REGISTER_STOCK_REVIEW_EXPIRED',
          ].includes(error.code)
        ) {
          recovery.append(
            button('Check saved items', () => leave(() => run(reload)), 'secondary', 'refresh')
          );
          recovery.hidden = false;
        }
      }
    } finally {
      if (current()) {
        lock(false);
        if (errorField && dialog.open && owner()) {
          const input = document.getElementById(errorField);
          if (input && body.contains(input)) {
            for (let parent = input.parentElement; parent && parent !== body; parent = parent.parentElement)
              if (parent.tagName === 'DETAILS') parent.open = true;
            input.setAttribute('aria-invalid', 'true');
            input.focus();
            input.scrollIntoView({ block: 'center' });
          }
        } else if (focusAfterSave && dialog.open && owner()) {
          const input = body.querySelector('#' + focusAfterSave);
          input?.focus();
          input?.select();
        }
        focusAfterSave = false;
      }
    }
  }
  function resetPage(next) {
    generation++;
    viewIdentity = identity();
    viewEmployee = employee();
    view = next;
    dialog.dataset.inventoryView = next;
    dirty = false;
    uncertainSave = false;
    body.replaceChildren();
    foot.querySelector('#ri-shared-change')?.remove();
    foot.querySelector('.ri-import-footer')?.remove();
    leavePanel.replaceChildren();
    leavePanel.hidden = true;
    afterLeave = null;
    message('');
    dialog.scrollTop = 0;
  }
  function leave(action) {
    if (busy) return;
    if (
      ['import', 'migration', 'preview', 'import-editor'].includes(view) &&
      /^[0-9a-f-]{36}$/i.test(employee() || '')
    ) {
      (() => {
        const epoch = privacyGeneration,
          key = identity();
        drafts
          .flush()
          .then(() => {
            if (epoch === privacyGeneration && key === identity() && owner() && dialog.open) action();
          })
          .catch((error) => {
            if (epoch === privacyGeneration && key === identity() && owner() && dialog.open)
              message('Your latest import is not saved yet. ' + error.message, true);
          });
      })();
      return;
    }
    if (!dirty && !uncertainSave && !(view === 'import-editor' && importChanged)) {
      action();
      return;
    }
    afterLeave = action;
    leavePanel.replaceChildren(
      make(
        'strong',
        uncertainSave ? 'This save may already be recorded.' : 'You have changes that have not been saved.'
      ),
      make(
        'p',
        uncertainSave
          ? 'Keep this draft, or leave it to check the saved inventory before adding this item again.'
          : windowScopeCopy() + ' Keep editing, or discard these changes. Saved items will stay as they are.'
      )
    );
    const actions = make('div', undefined, 'ri-actions');
    actions.append(
      button(
        'Keep editing',
        () => {
          leavePanel.hidden = true;
          afterLeave = null;
        },
        'primary'
      ),
      button(uncertainSave ? 'Leave this draft' : 'Discard changes', () => {
        dirty = false;
        leavePanel.hidden = true;
        const next = afterLeave;
        afterLeave = null;
        next?.();
      })
    );
    leavePanel.append(actions);
    leavePanel.hidden = false;
    leavePanel.querySelector('button').focus();
  }
  async function reload({ notice, passive = false } = {}) {
    const kept =
      passive &&
      view === 'list' &&
      acceptedImportNotice?.generation === generation &&
      noticeScopeCurrent(acceptedImportNotice)
        ? acceptedImportNotice
        : null;
    viewIdentity = identity();
    viewEmployee = employee();
    const seq = ++generation;
    message('Opening your items…');
    const [data] = await Promise.all([
      scopedApi('/api/register/catalog?costs=1', undefined, 'GET'),
      loadCatalogVisuals(api, { force: true }),
    ]);
    if (!fresh(seq)) return;
    catalog = data;
    renderList();
    offerRetailResume();
    offerImportResume();
    const mounted = generation;
    if (!drafts.current().draft && !drafts.current().pending) await drafts.refresh();
    if (!fresh(mounted)) return;
    if (notice) message(notice);
    else if (kept && noticeScopeCurrent(kept)) acceptedImportMessage(kept.text);
    return mounted;
  }
  function focusSearch() {
    if (busy) {
      focusAfterSave = 'ri-search';
      return;
    }
    const input = body.querySelector('#ri-search');
    input?.focus();
    input?.select();
  }
  function changed() {
    document.dispatchEvent(new CustomEvent('shipsimple:inventory-updated'));
    onUpdated?.();
  }
  function download(path, name) {
    return run(async () => {
      if (!owner()) return wipe();
      const seq = generation,
        maximum = 1024 * 1024;
      let response;
      try {
        response = await fetch('/api/register/inventory/' + path, {
          credentials: 'same-origin',
          cache: 'no-store',
          signal: AbortSignal.timeout(20000),
        });
      } catch {
        throw Error('The inventory download could not finish. Check the connection and try again.');
      }
      if (!response.ok) {
        await response.body?.cancel();
        const locked = response.status === 401 || response.status === 403;
        if (locked) {
          try {
            await refreshContext?.();
          } catch {}
          wipe();
        }
        throw Error(
          locked
            ? 'Store setup is locked. Unlock it to download inventory. No file was saved.'
            : 'The inventory download could not finish. Try again. No file was saved.'
        );
      }
      if (!/^text\/csv(?:;|$)/i.test(response.headers.get('content-type') || ''))
        throw Error('The inventory download was not a CSV file. Try again; no file was saved.');
      if (Number(response.headers.get('content-length')) > maximum) {
        await response.body?.cancel();
        throw Error('The inventory download is too large. Ask the owner to check the saved items.');
      }
      const chunks = [];
      let size = 0;
      const reader = response.body?.getReader();
      try {
        if (reader) {
          try {
            for (;;) {
              const { done, value } = await reader.read();
              if (done) break;
              size += value.byteLength;
              if (size > maximum) {
                await reader.cancel();
                throw Error('The inventory download is too large. No file was saved.');
              }
              chunks.push(value);
            }
          } finally {
            reader.releaseLock();
          }
        } else {
          const bytes = new Uint8Array(await response.arrayBuffer());
          if (bytes.byteLength > maximum)
            throw Error('The inventory download is too large. No file was saved.');
          chunks.push(bytes);
        }
      } catch (error) {
        if (['AbortError', 'TimeoutError'].includes(error.name))
          throw Error(
            'The inventory download took too long. Check the connection and try again. No file was saved.'
          );
        throw error;
      }
      if (!fresh(seq)) return;
      saveBlob(name, new Blob(chunks, { type: 'text/csv;charset=utf-8' }));
      message('Inventory download ready. Your saved items were not changed.');
    });
  }

  const storeCategoryName = (item) =>
    (catalog?.retailCategories || []).find((category) => category.id === item.retailCategoryId)?.name || '';
  function openItemReport(item) {
    leave(() => {
      dialog.close();
      queueMicrotask(() =>
        document.dispatchEvent(new CustomEvent('shipsimple:item-report', { detail: { itemId: item.id } }))
      );
    });
  }
  async function openBarcodeLabel(saved, { priceTag = false } = {}) {
    if (dirty) throw Error('Save this item before making its barcode sticker.');
    if (!priceTag && !/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,23}$/.test(saved.barcode || ''))
      throw Error(
        'Barcode stickers support up to 24 letters, numbers, spaces, dots, hyphens or underscores. The saved barcode has not been changed.'
      );
    if (/[^\x20-\x7e]/.test(saved.name))
      throw Error(
        'This sticker template uses English letters, numbers and simple punctuation. The saved item has not been changed.'
      );
    const seq = generation,
      latest = await scopedApi('/api/register/catalog?costs=1', undefined, 'GET');
    if (!fresh(seq)) return;
    const exact = latest.items.find((item) => item.id === saved.id);
    if (
      !exact ||
      exact.barcode !== saved.barcode ||
      exact.name !== saved.name ||
      (priceTag && exact.unitPriceCents !== saved.unitPriceCents)
    )
      throw Object.assign(
        new Error('This item changed elsewhere. Check the saved item before making a sticker.'),
        { recoverInventory: true }
      );
    if (typeof onBarcodeLabel !== 'function') throw Error('Open Labels & tools to make a barcode sticker.');
    dialog.close();
    onBarcodeLabel({
      id: exact.id,
      name: exact.name,
      barcode: exact.barcode || '',
      unitPriceCents: exact.unitPriceCents,
      labelStyle: priceTag ? 'price' : 'barcode',
    });
  }

  function renderList() {
    resetPage('list');
    const items = catalog.items || [],
      active = items.filter((i) => i.active !== false),
      low = active.filter((i) => i.trackStock && i.stockQuantity <= i.reorderPoint);
    if (recentImport) {
      const summary = make('section', undefined, 'ri-imported-summary');
      summary.id = 'ri-imported-summary';
      const words = make('div');
      words.append(
        make('h3', recentImport.only ? 'Just imported' : 'Your imported items are saved'),
        make(
          'p',
          recentImport.only
            ? 'Edit an item below, or choose Stop selling. Saved receipts and stock history stay intact.'
            : 'You are viewing all inventory. You can return to the items from your last import.'
        )
      );
      const show = button(
        recentImport.only ? 'Show all items' : 'Show imported items',
        () => {
          recentImport.only = !recentImport.only;
          filterState = { query: '', category: 'all', status: 'all' };
          renderList();
        },
        'secondary',
        'label'
      );
      show.id = recentImport.only ? 'ri-show-all-items' : 'ri-show-imported-items';
      summary.append(icon('check', 30), words, show);
      body.append(summary);
    }
    const search = field('Scan or find an item', 'ri-search', { value: filterState.query, max: 100 });
    search.input.type = 'search';
    search.input.placeholder = 'Scan a barcode or type an item name';
    const find = make('section', undefined, 'ri-find-bar');
    find.setAttribute('aria-label', 'Find or add an item');
    const add = button('Add an item', () => renderEditor(), 'primary', 'add');
    add.id = 'ri-add-item';
    add.hidden = recentImport?.only === true;
    if (recentImport?.only) {
      search.wrap.firstChild.textContent = 'Find an imported item';
      search.input.placeholder = 'Name or barcode from this import';
    }
    find.append(search.wrap, add);
    body.append(find);
    const jobs = make('section', undefined, 'ri-stock-jobs ri-main-actions');
    jobs.setAttribute('aria-label', 'Inventory actions');
    const batchTags = button(
      'Print several price tags',
      () =>
        leave(() => {
          dialog.close();
          document.dispatchEvent(new CustomEvent('shipsimple:retail-tag-batches-open'));
        }),
      'secondary',
      'label'
    );
    batchTags.id = 'ri-batch-tags';
    jobs.append(batchTags);
    const receive = button(
      'Receive a delivery',
      () =>
        leave(() => {
          dialog.close();
          document.dispatchEvent(
            new CustomEvent('shipsimple:stock-orders-open', { detail: { deliveries: true } })
          );
        }),
      'secondary',
      'truck'
    );
    receive.id = 'ri-receive-delivery';
    const lowStock = button(
      'Show low stock',
      () => {
        filterState = { query: '', category: 'all', status: 'low' };
        renderList();
      },
      'secondary',
      'packing'
    );
    lowStock.id = 'ri-show-low-stock';
    const lowCount = make('span', low.length, 'ri-count-badge' + (low.length ? ' ri-count-warning' : ''));
    lowCount.setAttribute('aria-hidden', 'true');
    lowStock.append(lowCount);
    const more = make('details', undefined, 'ri-more ri-manage'),
      summary = make('summary', 'Import & organize'),
      tools = make('div', undefined, 'ri-manage-actions');
    more.id = 'ri-manage-tools';
    more.append(
      summary,
      make('p', 'Bring in a spreadsheet, organize categories or review stock history.', 'ri-manage-copy'),
      tools
    );
    const upload = button('Import inventory', () => renderImport(), 'secondary', 'up');
    upload.id = 'ri-import';
    const history = button(
      'Stock history',
      () =>
        leave(() => {
          dialog.close();
          document.dispatchEvent(new CustomEvent('shipsimple:stock-report-open'));
        }),
      'secondary',
      'history'
    );
    history.id = 'ri-stock-history';
    const retired = button(
      'Retired items',
      () => run(() => openRetiredItems({ query: '', offset: 0 })),
      'secondary',
      'history'
    );
    retired.id = 'ri-retired-items';
    tools.append(
      button(
        'Extra barcodes & supplier references',
        () => leave(() => identifiers.open()),
        'secondary',
        'barcode'
      ),
      retired,
      upload,
      button('Manage categories', () => renderCategories(), 'secondary', 'label'),
      button(
        'Download template',
        () => download('template', 'ToughShip-inventory-template.csv'),
        'secondary',
        'document'
      ),
      button(
        'Export current inventory',
        () => download('export', 'ToughShip-inventory.csv'),
        'secondary',
        'down'
      ),
      history
    );
    jobs.append(receive, lowStock, more);
    jobs.hidden = recentImport?.only === true;
    body.append(jobs);
    const filters = make('div', undefined, 'ri-filters'),
      category = field('Category', 'ri-category-filter', {
        value: filterState.category,
        options: [
          ['all', 'All categories'],
          ['none', 'No store category'],
          ...(catalog.retailCategories || []).map((category) => [category.id, category.name]),
        ],
      }),
      availability = field('Show', 'ri-status-filter', {
        value: filterState.status,
        options: [
          ['active', 'Selling now'],
          ['low', 'Low stock'],
          ['missing', 'Needs a barcode'],
          ['stopped', 'Stopped items'],
          ['all', 'All saved items'],
        ],
      });
    filters.append(category.wrap, availability.wrap);
    filters.hidden = recentImport?.only === true;
    body.append(filters);
    const counts = make('div', undefined, 'ri-counts');
    counts.setAttribute('aria-label', 'Inventory summary');
    for (const [label, value, kind] of [
      ['Selling now', active.length, 'store'],
      ['Low stock', low.length, 'packing'],
      ['Saved items', items.length + ' / 500', 'label'],
    ]) {
      const card = make('div');
      card.append(icon(kind, 20), make('strong', value), make('span', label));
      counts.append(card);
    }
    counts.hidden = recentImport?.only === true;
    body.append(counts);
    const list = make('div', undefined, 'ri-list');
    list.id = 'ri-items';
    const count = make('p', undefined, 'ri-small');
    count.id = 'ri-match-count';
    count.setAttribute('role', 'status');
    body.append(count, list);
    const aliases = catalog.identifiers?.aliases || [];
    const barcodesByItem = new Map();
    for (const code of catalog.identifierLookup?.codes || []) {
      if (code.kind === 'primary') continue;
      const codes = barcodesByItem.get(code.itemId) || [];
      codes.push(code);
      barcodesByItem.set(code.itemId, codes);
    }
    const hasBarcode = (item) => !!item.barcode || barcodesByItem.has(item.id);
    let matching = [];
    function results() {
      filterState = {
        query: search.input.value,
        category: category.input.value,
        status: availability.input.value,
      };
      const text = filterState.query.trim().toLowerCase();
      matching = items.filter(
        (item) =>
          (!recentImport?.only || recentImport.ids.has(item.id)) &&
          (!text ||
            item.name.toLowerCase().includes(text) ||
            String(item.barcode || '')
              .toLowerCase()
              .includes(text) ||
            aliases.some((row) => row.itemId === item.id && row.code.toLowerCase().includes(text)) ||
            (catalog.identifiers?.supplierReferences?.[item.id] || []).some((row) =>
              (row.supplierName + ' ' + row.sku).toLowerCase().includes(text)
            )) &&
          (filterState.category === 'all' ||
            (filterState.category === 'none' && !item.retailCategoryId) ||
            item.retailCategoryId === filterState.category) &&
          (filterState.status === 'all' ||
            (filterState.status === 'active' && item.active !== false) ||
            (filterState.status === 'stopped' && item.active === false) ||
            (filterState.status === 'missing' && item.active !== false && !hasBarcode(item)) ||
            (filterState.status === 'low' &&
              item.active !== false &&
              item.trackStock &&
              item.stockQuantity <= item.reorderPoint))
      );
      list.replaceChildren();
      count.textContent = `${matching.length} ${matching.length === 1 ? 'item' : 'items'} shown`;
      if (!matching.length) {
        const empty = make('div', undefined, 'ri-empty');
        empty.append(
          icon('packing', 48),
          make('h3', items.length ? 'No matching items' : 'Start with your first retail item'),
          make(
            'p',
            items.length
              ? 'Try another name or barcode.'
              : 'Add one item, or download the template to bring in your whole list.'
          )
        );
        if (
          items.length &&
          !recentImport?.only &&
          (filterState.category !== 'all' || filterState.status !== 'all')
        )
          empty.append(
            button(
              'Clear filters',
              () => {
                category.input.value = 'all';
                availability.input.value = 'all';
                results();
                search.input.focus();
              },
              'secondary',
              'search'
            )
          );
        const scanned = search.input.value.trim(),
          knownCode =
            items.some((item) => item.barcode === scanned) || aliases.some((row) => row.code === scanned);
        if (
          !recentImport?.only &&
          !knownCode &&
          /^[A-Za-z0-9][A-Za-z0-9._-]{1,79}$/.test(scanned) &&
          /\d/.test(scanned)
        ) {
          empty.append(make('p', 'New item with barcode ' + scanned + '?', 'ri-small'));
          const addScanned = button(
            'Add this barcode',
            () => renderEditor(undefined, { barcode: scanned }),
            'primary',
            'barcode'
          );
          addScanned.id = 'ri-add-scanned-barcode';
          empty.append(addScanned);
        }
        list.append(empty);
        return;
      }
      for (const item of matching) {
        const row = make('article', undefined, 'ri-item' + (item.active === false ? ' ri-stopped' : '')),
          picture = make('div', undefined, 'ri-item-icon');
        renderItemVisualInto(picture, item, getCachedCatalogVisuals(), { iconSize: 28 });
        const detail = make('div', undefined, 'ri-item-copy');
        detail.append(make('h3', item.name));
        const meta = make('p', storeCategoryName(item) || categories[item.category] || 'Item', 'ri-small');
        detail.append(meta);
        const barcode = make('p', undefined, 'ri-item-barcode');
        const extra = barcodesByItem.get(item.id) || [],
          first = extra[0];
        const firstCode =
          first && (first.kind === 'case' ? first.code + ' · case of ' + first.unitsPerScan : first.code);
        barcode.append(icon('barcode', 19), make('span', item.barcode || firstCode || 'No barcode yet'));
        detail.append(barcode);
        const otherCount = extra.length - (first && !item.barcode ? 1 : 0);
        if (otherCount > 0)
          detail.append(
            make('p', otherCount + ' extra ' + (otherCount === 1 ? 'barcode' : 'barcodes'), 'ri-small')
          );
        if (item.active === false) detail.append(make('span', 'Stopped — history kept', 'ri-badge'));
        const values = make('div', undefined, 'ri-item-values');
        values.append(make('strong', formatMoney(item.unitPriceCents)));
        if (item.trackStock) {
          const stockEdit = button(
            `${item.stockQuantity} in stock · Count / adjust`,
            () => run(() => openStockAdjustment(item)),
            'secondary'
          );
          stockEdit.classList.add('ri-stock-edit');
          stockEdit.setAttribute('aria-label', 'Count or adjust stock for ' + item.name);
          if (item.active !== false && item.stockQuantity <= item.reorderPoint)
            stockEdit.classList.add('ri-warning');
          values.append(stockEdit);
        } else values.append(make('span', 'Stock not counted', 'ri-small'));
        const edit = button(
          hasBarcode(item) ? 'Edit item' : 'Add barcode / edit',
          () => renderEditor(item),
          'secondary',
          hasBarcode(item) ? 'tools' : 'barcode'
        );
        edit.dataset.itemId = item.id;
        const actions = make('div', undefined, 'ri-item-actions');
        actions.append(edit);
        const report = button('View item report', () => openItemReport(item), 'secondary', 'chart');
        report.dataset.riReport = item.id;
        report.setAttribute('aria-label', 'View item report for ' + item.name);
        actions.append(report);
        if (item.active !== false) {
          const priceTag = button(
            'Print price tag',
            () => run(() => openBarcodeLabel(item, { priceTag: true })),
            'secondary',
            'printer'
          );
          priceTag.dataset.riPriceTag = item.id;
          actions.append(priceTag);
        }
        if (item.barcode) {
          const sticker = button(
            'Print barcode sticker',
            () => run(() => openBarcodeLabel(item)),
            'secondary',
            'printer'
          );
          sticker.dataset.riSticker = item.id;
          actions.append(sticker);
        }
        {
          const availability = itemAvailability(item),
            changeAvailability = button(
              availability.label,
              () => renderAvailabilityReview(item),
              'secondary',
              availability.restoring ? 'refresh' : 'store'
            );
          changeAvailability.dataset[item.active === false ? 'riRestore' : 'riRemove'] = item.id;
          changeAvailability.dataset.riAvailability = item.id;
          actions.insertBefore(changeAvailability, actions.children[1] || null);
        }
        if (item.active === false) {
          const retire = button(
            'Retire item',
            () => run(() => openItemLifecycle(item, 'retire')),
            'secondary',
            'history'
          );
          retire.dataset.riRetire = item.id;
          actions.append(retire);
        }
        row.dataset.itemId = item.id;
        row.append(picture, detail, values, actions);
        list.append(row);
      }
    }
    for (const n of [search.input, category.input, availability.input])
      n.addEventListener(n === search.input ? 'input' : 'change', results);
    search.input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      const code = search.input.value.trim();
      if (!code) return;
      const exact = matching.filter(
        (item) => item.barcode === code || aliases.some((row) => row.itemId === item.id && row.code === code)
      );
      if (exact.length === 1) renderEditor(exact[0]);
    });
    results();
    if (busy) lock(true);
  }

  async function openStockAdjustment(item) {
    const sequence = ++generation,
      result = await call('/reference?itemId=' + encodeURIComponent(item.id), undefined, 'GET');
    if (!fresh(sequence)) return;
    catalog = result.catalog;
    const current = result.item;
    if (!current || !(current.trackStock || (current.retired && current.stockQuantity > 0)))
      throw Error('Choose an item with stock counting turned on.');
    renderStockAdjustment(current);
  }
  function renderStockAdjustment(item, values = {}) {
    resetPage('stock-adjustment');
    body.append(
      button('Back to items', () => leave(renderList), 'secondary', 'back'),
      make('h3', 'Count or adjust ' + item.name, 'ri-section-title'),
      ...(item.retired
        ? [
            make(
              'p',
              'This item is retired. Returned units stay in stock history and reports. It remains unavailable for sale until you restore it.',
              'ri-note'
            ),
          ]
        : []),
      make(
        'p',
        'Current shared count: ' +
          item.stockQuantity +
          ' units. Review the change before saving; nothing is changed by typing here.',
        'ri-note'
      )
    );
    const form = make('form', undefined, 'ri-editor'),
      mode = field('What do you need to do?', 'ri-stock-mode', {
        value: values.mode || 'count',
        options: [
          ['count', 'Recount — enter what is on the shelf'],
          ['add', 'Add units — found stock or a correction'],
          ['remove', 'Remove units — damaged, lost or used'],
        ],
      }),
      quantity = field('Quantity counted on the shelf', 'ri-stock-quantity', {
        value: values.quantity ?? '',
        type: 'number',
        required: true,
      }),
      reason = field('Reason', 'ri-stock-reason', {
        value: values.reason || 'Shelf count',
        options: [
          ['Shelf count', 'Shelf count'],
          ['Damaged stock', 'Damaged stock'],
          ['Missing stock', 'Missing stock'],
          ['Found stock', 'Found stock'],
          ['Used supplies', 'Used supplies'],
          ['Other', 'Other — write a reason'],
        ],
      }),
      other = field('Write the reason', 'ri-stock-other', { value: values.other || '', max: 300 }),
      preview = button('Review stock change', () => {}, 'primary', 'check');
    quantity.input.min = '0';
    quantity.input.max = '1000000';
    quantity.input.step = '1';
    other.wrap.hidden = reason.input.value !== 'Other';
    other.input.required = !other.wrap.hidden;
    preview.type = 'submit';
    preview.id = 'ri-stock-preview';
    const explain = make(
      'p',
      'For a supplier delivery, use Receive a delivery so the order and supplier history stay linked.',
      'ri-small'
    );
    const sync = () => {
      quantity.wrap.firstChild.textContent =
        mode.input.value === 'count'
          ? 'Quantity counted on the shelf'
          : mode.input.value === 'add'
            ? 'How many units are you adding?'
            : 'How many units are you removing?';
      quantity.input.min = mode.input.value === 'count' ? '0' : '1';
    };
    mode.input.addEventListener('change', sync);
    reason.input.addEventListener('change', () => {
      other.wrap.hidden = reason.input.value !== 'Other';
      other.input.required = !other.wrap.hidden;
    });
    sync();
    form.append(
      mode.wrap,
      quantity.wrap,
      reason.wrap,
      other.wrap,
      explain,
      preview,
      button('Cancel', () => leave(renderList))
    );
    form.addEventListener('input', () => {
      dirty = true;
      if (view === 'import-editor') drafts.schedule();
    });
    form.addEventListener('change', () => {
      dirty = true;
      if (view === 'import-editor') drafts.schedule();
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      run(async () => {
        if (!/^[0-9]+$/.test(quantity.input.value) || !Number.isSafeInteger(Number(quantity.input.value)))
          invalid(quantity.input, 'Enter a whole number of units.');
        const fields = {
            mode: mode.input.value,
            quantity: quantity.input.value,
            reason: reason.input.value,
            other: other.input.value,
          },
          result = await call('/stock/preview', {
            itemId: item.id,
            mode: fields.mode,
            quantity: Number(fields.quantity),
            reason: fields.reason === 'Other' ? fields.other.trim() : fields.reason,
          });
        if (!owner() || !dialog.open) return;
        renderStockReview(item, fields, result);
      });
    });
    body.append(form);
    quantity.input.focus();
  }
  function renderStockReview(item, fields, review) {
    resetPage('stock-review');
    dirty = true;
    body.append(make('h3', 'Check this stock change', 'ri-section-title'));
    const panel = make('section', undefined, 'ri-editor'),
      facts = make('dl', undefined, 'ri-stock-review');
    for (const [label, value] of [
      ['Item', review.item.name],
      ['Before', review.beforeQuantity + ' units'],
      ['Change', (review.quantityChange > 0 ? '+' : '') + review.quantityChange + ' units'],
      ['New count', review.afterQuantity + ' units'],
      ['Reason', review.reason],
    ]) {
      const row = make('div');
      row.append(make('dt', label), make('dd', value));
      facts.append(row);
    }
    const consent = check(
        'I counted or checked these units and this reason is correct.',
        'ri-stock-confirmed'
      ),
      save = button(
        'Save stock change',
        () =>
          run(async () => {
            if (!consent.input.checked) throw Error('Check the units and reason before saving.');
            let result;
            try {
              result = await call(
                '/stock/commit',
                request({ previewToken: review.previewToken, confirmed: true })
              );
            } catch (error) {
              if (!error.status || error.status >= 500) {
                uncertainSave = true;
                error.message =
                  'The stock-change reply could not be confirmed. Open Stock history or Check saved items before trying a new adjustment.';
                error.recoverInventory = true;
              }
              throw error;
            }
            if (!owner() || !dialog.open) return;
            catalog = result.catalog;
            dirty = false;
            if (item.retired) await openRetiredItems(retiredSearch);
            else renderList();
            message(
              recordSaved('Stock change', getContext()?.state) +
                ' The reason, employee and register are kept in Stock history.'
            );
            changed();
          }),
        'primary',
        'check'
      ),
      request = requestFor();
    save.id = 'ri-stock-save';
    save.disabled = true;
    consent.input.addEventListener('change', () => disable(save, !consent.input.checked));
    panel.append(
      facts,
      consent.wrap,
      save,
      button('Edit this change', () => {
        dirty = false;
        renderStockAdjustment(item, fields);
      }),
      button('Cancel', () => leave(renderList))
    );
    body.append(panel);
    message('This is a review only. The shared stock changes after Save stock change.');
  }

  function renderCategories(editing) {
    resetPage('categories');
    body.append(
      button('Back to items', () => leave(renderList), 'secondary', 'back'),
      make('h3', 'Store categories', 'ri-section-title'),
      make(
        'p',
        'Use names such as Boxes, Tape or Greeting cards. Categories organize items; they do not change prices, stock or tax.',
        'ri-note'
      )
    );
    const form = make('form', undefined, 'ri-editor'),
      name = field(editing ? 'New name for ' + editing.name : 'Add a category', 'ri-category-name', {
        value: editing?.name || '',
        required: true,
        max: 40,
      }),
      save = button(editing ? 'Save category name' : 'Add category', () => {}, 'primary', 'check'),
      request = requestFor(),
      categoryId = editing?.id || crypto.randomUUID();
    save.type = 'submit';
    save.id = 'ri-save-category';
    form.append(name.wrap, save);
    if (editing) form.append(button('Cancel rename', () => leave(() => renderCategories())));
    form.addEventListener('input', () => (dirty = true));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      run(async () => {
        if (uncertainSave)
          throw Object.assign(new Error('Check saved items before saving this category again.'), {
            recoverInventory: true,
          });
        const seq = generation,
          payload = {
            expectedRevision: catalog.revision,
            expectedCatalogFingerprint: catalog.fingerprint,
            category: { id: categoryId, name: name.input.value.trim() },
          };
        let result;
        try {
          result = await call('/categories', request(payload));
        } catch (error) {
          if (error.status === 400) error.focusId = name.input.id;
          if (!error.status || error.status >= 500) {
            uncertainSave = true;
            error.message =
              'That category save could not be confirmed. Check saved items before trying again.';
            error.recoverInventory = true;
          }
          throw error;
        }
        if (!fresh(seq)) return;
        catalog = result.catalog;
        renderCategories();
        message(recordSaved('Category', getContext()?.state) + ' Your items and prices are unchanged.');
        focusAfterSave = 'ri-category-name';
        changed();
      });
    });
    body.append(form);
    const list = make('div', undefined, 'ri-category-list');
    let openVisualCategoryId = null;
    function renderCategoryRows() {
      list.replaceChildren();
      const visuals = getCachedCatalogVisuals();
      for (const category of catalog.retailCategories || []) {
        const row = make('article', undefined, 'ri-category-row');
        const badge = make('span', undefined, 'ri-cat-badge');
        badge.setAttribute('aria-hidden', 'true');
        renderCategoryVisualInto(badge, category, visuals, { iconSize: 22 });
        const iconBtn = button(
          openVisualCategoryId === category.id ? 'Close icon' : 'Icon & color',
          () => {
            openVisualCategoryId = openVisualCategoryId === category.id ? null : category.id;
            renderCategoryRows();
          },
          'secondary',
          'edit'
        );
        iconBtn.dataset.riCategoryVisual = category.id;
        row.append(
          badge,
          make('strong', category.name),
          make(
            'span',
            (catalog.items || []).filter((item) => item.retailCategoryId === category.id).length + ' items',
            'ri-small'
          ),
          iconBtn,
          button('Rename', () => leave(() => renderCategories(category)))
        );
        if (openVisualCategoryId === category.id) {
          row.append(
            createCategoryVisualEditor({
              category,
              visuals,
              onCancel: () => {
                openVisualCategoryId = null;
                renderCategoryRows();
              },
              onSave: (payload) =>
                run(async () => {
                  const seq = generation,
                    res = await scopedApi('/api/catalog-visuals/category', payload);
                  if (!fresh(seq)) return;
                  setCachedCatalogVisuals(res.visuals);
                  openVisualCategoryId = null;
                  renderCategoryRows();
                  message(
                    'Category icon & color saved. Items in ' + category.name + ' now show it at the register.'
                  );
                  document.dispatchEvent(
                    new CustomEvent('shipsimple:catalog-visuals-updated', { detail: res.visuals })
                  );
                  changed();
                }),
            })
          );
        }
        list.append(row);
      }
    }
    renderCategoryRows();
    body.append(list);
    if (!(catalog.retailCategories || []).length)
      body.append(
        make(
          'p',
          'No store categories yet. Add one above, or type a category when adding an item.',
          'ri-note'
        )
      );
    if (busy) {
      lock(true);
      focusAfterSave = 'ri-category-name';
    } else name.input.focus();
  }

  function renderEditor(saved, options = {}) {
    resetPage('editor');
    const item = saved
        ? structuredClone(saved)
        : {
            id: crypto.randomUUID(),
            category: categories[options.category] ? options.category : 'products',
            barcode: options.barcode || '',
            retailCategoryId: options.retailCategoryId || null,
            active: true,
            trackStock: false,
            stockQuantity: 0,
            reorderPoint: 0,
          },
      form = make('form', undefined, 'ri-editor');
    form.noValidate = true;
    const back = button('Back to items', () => leave(renderList), 'secondary', 'back');
    back.id = 'ri-back';
    body.append(back, make('h3', saved ? 'Edit ' + saved.name : 'Add an item', 'ri-section-title'));
    const name = field('Item name', 'ri-item-name', { value: item.name, required: true, max: 100 }),
      price = field('Selling price ($)', 'ri-item-price', {
        value: dollars(item.unitPriceCents),
        required: true,
        max: 12,
      }),
      category = field('Item type (uses the store tax setting)', 'ri-item-category', {
        value: item.category,
        options: Object.entries(categories),
      }),
      barcode = field('Barcode', 'ri-item-barcode', { value: item.barcode, max: 80 });
    price.input.inputMode = 'decimal';
    barcode.input.spellcheck = false;
    barcode.input.placeholder = 'Scan the item’s existing barcode, or type it';
    const group = field('Store category (optional)', 'ri-item-group', {
        value: storeCategoryName(item),
        max: 40,
      }),
      groupOptions = make('datalist');
    groupOptions.id = 'ri-group-options';
    for (const value of catalog.retailCategories || [])
      groupOptions.append(new Option(value.name, value.name));
    group.input.setAttribute('list', groupOptions.id);
    group.input.placeholder = 'Choose or type a category';
    const basic = make('div', undefined, 'ri-editor-grid');
    basic.append(
      name.wrap,
      price.wrap,
      group.wrap,
      groupOptions,
      make('p', 'Choose a saved category, or type a new one. It is saved with this item.', 'ri-small')
    );
    const barcodeBox = make('section', undefined, 'ri-barcode-box'),
      generate = button(
        'Create a store barcode',
        () =>
          run(async () => {
            const seq = generation,
              data = await call('/barcode', saved ? { itemId: item.id } : {});
            if (!fresh(seq)) return;
            barcode.input.value = data.barcode;
            updateGenerate();
            dirty = true;
            message('Store barcode filled in. Save the item to keep it.');
          }),
        'secondary',
        'barcode'
      );
    generate.id = 'ri-generate-barcode';
    const updateGenerate = () => {
      disable(generate, !!barcode.input.value.trim());
    };
    barcode.input.addEventListener('input', updateGenerate);
    updateGenerate();
    barcodeBox.append(
      barcode.wrap,
      generate,
      make(
        'p',
        'A store barcode works in ToughShip. Keep any manufacturer barcode already printed on the item.',
        'ri-small'
      )
    );
    if (
      saved &&
      !saved.barcode &&
      catalog.identifierLookup?.codes?.some((code) => code.itemId === saved.id && code.kind !== 'primary')
    )
      barcodeBox.append(
        make(
          'p',
          'The saved extra barcodes already scan at the register. Set a barcode here to print product stickers.',
          'ri-small'
        )
      );
    if (saved && saved.active !== false) {
      const priceTag = button(
        'Print price tag',
        () => run(() => openBarcodeLabel(saved, { priceTag: true })),
        'secondary',
        'printer'
      );
      priceTag.id = 'ri-price-label';
      barcodeBox.append(priceTag);
    }
    if (saved?.barcode) {
      const labelButton = button(
        'Print barcode sticker',
        () => run(() => openBarcodeLabel(saved)),
        'secondary',
        'printer'
      );
      labelButton.id = 'ri-barcode-label';
      barcodeBox.append(
        labelButton,
        make(
          'p',
          'Choose a sticker size and preview it before printing. Save any item changes first.',
          'ri-small'
        )
      );
    }
    const stock = check('Keep a count of this item in stock', 'ri-track-stock', item.trackStock === true),
      stockFields = make('div', undefined, 'ri-editor-grid'),
      quantity = field('Quantity in stock now', 'ri-item-stock', {
        type: 'number',
        value: item.stockQuantity ?? 0,
        required: true,
      }),
      low = field('Warn me at this quantity', 'ri-item-low', {
        type: 'number',
        value: item.reorderPoint ?? 0,
        required: true,
      });
    for (const n of [quantity.input, low.input]) {
      n.min = '0';
      n.max = '1000000';
      n.step = '1';
    }
    if (saved) {
      quantity.input.readOnly = true;
      quantity.input.setAttribute('aria-readonly', 'true');
      quantity.wrap.append(
        make('span', 'Use Count or adjust stock to change a saved count with a reason.', 'ri-small')
      );
    }
    stockFields.append(quantity.wrap, low.wrap);
    const syncStock = () => {
      stockFields.hidden = !stock.input.checked;
    };
    stock.input.addEventListener('change', syncStock);
    syncStock();
    const resolveGroupCategoryId = () => {
      const typed = group.input.value.trim().toLowerCase();
      if (!typed) return null;
      return (catalog.retailCategories || []).find((c) => c.name.toLowerCase() === typed)?.id || null;
    };
    const visualPicker = createItemVisualPicker({
      item,
      visuals: getCachedCatalogVisuals(),
      getLiveName: () => name.input.value.trim() || item.name || 'New item',
      getLivePrice: () => {
        const cents = parseMoneyToCents(price.input.value.trim());
        return cents !== null ? formatMoney(cents) : '$0.00';
      },
      getLiveCategoryId: resolveGroupCategoryId,
      onChange: () => {
        dirty = true;
      },
    });
    for (const liveField of [name.input, price.input, group.input, category.input])
      liveField.addEventListener('input', () => visualPicker.refreshPreview());
    const optional = make('details', undefined, 'ri-optional');
    optional.append(make('summary', 'More item details: tax type & private cost'));
    const cost = field('Store cost per item ($)', 'ri-item-cost', {
        value: dollars(item.unitCostCents),
        max: 12,
      }),
      active = check('Sell this item at the register', 'ri-item-active', item.active !== false);
    cost.input.inputMode = 'decimal';
    optional.append(
      category.wrap,
      make(
        'p',
        'Store categories organize items. This item type uses the tax rates already set by the owner.',
        'ri-small'
      ),
      cost.wrap,
      make(
        'p',
        'Private owner cost. Clear this field to remove the saved cost. Old sales keep their original prices.',
        'ri-small'
      )
    );
    const save = button(saved ? 'Save item' : 'Add item', () => {}, 'primary', 'check');
    save.type = 'submit';
    save.id = 'ri-save-item';
    const next = button('Save & add another', () => {}, 'secondary', 'add');
    next.type = 'submit';
    next.id = 'ri-save-next';
    const actions = make('div', undefined, 'ri-actions ri-editor-actions');
    actions.append(save);
    if (!saved) actions.append(next);
    actions.append(button('Cancel', () => leave(renderList)));
    if (saved) {
      const codes = button(
        'Extra barcodes & supplier references',
        () => leave(() => identifiers.open({ itemId: saved.id })),
        'secondary',
        'barcode'
      );
      codes.id = 'ri-extra-codes';
      barcodeBox.append(codes);
    }
    if (saved?.trackStock) {
      const adjust = button(
        'Count or adjust stock',
        () => leave(() => run(() => openStockAdjustment(saved))),
        'secondary',
        'packing'
      );
      adjust.id = 'ri-open-stock-adjustment';
      stockFields.append(adjust);
    }
    if (saved?.active === false) {
      const retire = button(
        'Retire this stopped item',
        () => leave(() => run(() => openItemLifecycle(saved, 'retire'))),
        'secondary',
        'history'
      );
      retire.id = 'ri-retire-item';
      optional.append(
        retire,
        make(
          'p',
          'Retire a zero-stock item to free a working item slot. Its barcode, saved receipts and stock history are kept.',
          'ri-small'
        )
      );
    }
    if (saved) {
      const availability = itemAvailability(saved),
        section = make('section', undefined, 'ri-availability');
      section.append(
        make('strong', availability.status),
        button(
          availability.label,
          () => {
            if (dirty || uncertainSave) {
              message(
                'Save your changes first, or choose Cancel to leave these edits. Nothing has been stopped, restored or saved yet.',
                true
              );
              save.focus();
              return;
            }
            renderAvailabilityReview(saved);
          },
          'secondary',
          availability.restoring ? 'refresh' : 'store'
        )
      );
      form.append(section);
    }
    form.append(
      basic,
      visualPicker.element,
      barcodeBox,
      ...(!saved
        ? [active.wrap, make('p', 'Leave this checked when the new item is ready for sales.', 'ri-small')]
        : []),
      stock.wrap,
      stockFields,
      optional,
      actions
    );
    form.addEventListener('input', () => {
      dirty = true;
      if (view === 'import-editor') drafts.schedule();
    });
    form.addEventListener('change', () => {
      dirty = true;
      if (view === 'import-editor') drafts.schedule();
    });
    const request = requestFor();
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const addAnother = !saved && event.submitter === next;
      if (!form.reportValidity()) return;
      run(async () => {
        const unitPriceCents = parseMoneyToCents(price.input.value.trim());
        if (uncertainSave)
          throw Object.assign(new Error('Check saved items before changing or saving this draft again.'), {
            recoverInventory: true,
          });
        if (unitPriceCents === null) invalid(price.input, 'Enter a selling price such as 4.50.');
        if (!name.input.value.trim()) invalid(name.input, 'Give this item a name.');
        const code = barcode.input.value.trim();
        if (code && !/^[A-Za-z0-9 _.-]+$/.test(code))
          invalid(
            barcode.input,
            'Use the barcode printed on this item, using letters, numbers, spaces, dots, hyphens or underscores.'
          );
        if (code && (catalog.items || []).some((other) => other.id !== item.id && other.barcode === code))
          invalid(
            barcode.input,
            'This barcode belongs to another saved item. Scan the correct barcode or create a new store barcode.'
          );
        const whole = (n, label) => {
          if (!/^\d+$/.test(n.value) || !Number.isSafeInteger(Number(n.value)) || Number(n.value) > 1000000)
            invalid(n, 'Enter a whole number from 0 to 1,000,000 for ' + label + '.');
          return Number(n.value);
        };
        const rawCost = cost.input.value.trim(),
          unitCostCents = rawCost
            ? parseMoneyToCents(rawCost)
            : Number.isSafeInteger(item.unitCostCents)
              ? null
              : undefined;
        if (rawCost && unitCostCents === null)
          invalid(cost.input, 'Enter a store cost such as 2.00, or leave it blank.');
        const payload = {
            expectedRevision: catalog.revision,
            expectedCatalogFingerprint: catalog.fingerprint,
            retailCategoryName: group.input.value.trim(),
            item: {
              id: item.id,
              name: name.input.value.trim(),
              category: category.input.value,
              unitPriceCents,
              barcode: barcode.input.value.trim(),
              trackStock: stock.input.checked,
              stockQuantity: whole(quantity.input, 'stock'),
              reorderPoint: whole(low.input, 'low-stock warning'),
              active: active.input.checked,
              ...(unitCostCents === undefined ? {} : { unitCostCents }),
            },
          },
          seq = generation;
        let result;
        try {
          result = await call('/items', request(payload));
        } catch (error) {
          if (error.code === 'REGISTER_INVALID_CATALOG' && /barcode/i.test(error.message))
            error.focusId = barcode.input.id;
          if (
            error.code === 'REGISTER_INVALID_RETAIL_CATEGORY' ||
            (error.code === 'REGISTER_INVALID' && /category/i.test(error.message))
          )
            error.focusId = group.input.id;
          if (!error.status || error.status >= 500) {
            uncertainSave = true;
            error.message =
              'That save could not be confirmed. Check saved items before adding this item again.';
            error.recoverInventory = true;
          }
          throw error;
        }
        if (!fresh(seq)) return;
        catalog = result.catalog;
        if (visualPicker.hasChanges()) {
          try {
            const visRes = await scopedApi(
              '/api/catalog-visuals/item',
              visualPicker.getPayload(result.item.id)
            );
            if (visRes?.visuals) {
              setCachedCatalogVisuals(visRes.visuals);
              document.dispatchEvent(
                new CustomEvent('shipsimple:catalog-visuals-updated', { detail: visRes.visuals })
              );
            }
          } catch (visErr) {
            if (fresh(seq))
              message(
                'Item saved, but the picture/icon could not be updated: ' + (visErr?.message || 'Try again.'),
                true
              );
          }
        }
        dirty = false;
        filterState = recentImport?.only
          ? { query: '', category: 'all', status: 'all' }
          : {
              query: result.item.name,
              category: 'all',
              status: result.item.active === false ? 'stopped' : 'active',
            };
        if (addAnother) {
          renderEditor(undefined, {
            category: result.item.category,
            retailCategoryId: result.item.retailCategoryId,
          });
          message(recordSaved('Item', getContext()?.state) + ' Add the next item.');
          changed();
          return;
        }
        renderList();
        message(
          recordSaved('Item', getContext()?.state) +
            (result.item.active === false
              ? ' It has stopped selling; its history is kept.'
              : ' It is ready at the register.')
        );
        focusSearch();
        changed();
      });
    });
    body.append(form);
    if (busy) {
      lock(true);
      focusAfterSave = 'ri-item-name';
    } else if (options.focusStock && item.trackStock) {
      quantity.input.focus();
      quantity.input.select();
      quantity.input.scrollIntoView({ block: 'center' });
    } else name.input.focus();
  }

  async function openRetiredItems(options = retiredSearch) {
    const seq = ++generation,
      query = options.query || '',
      offset = options.offset || 0,
      data = await call(
        '/retired?q=' + encodeURIComponent(query) + '&offset=' + offset + '&limit=25',
        undefined,
        'GET'
      );
    if (!fresh(seq)) return;
    catalog = data.catalog;
    retiredSearch = { query, offset: data.offset };
    renderRetiredItems(data);
  }
  function renderRetiredItems(data) {
    resetPage('retired');
    body.append(
      button('Back to items', renderList, 'secondary', 'back'),
      make('h3', 'Retired items', 'ri-section-title'),
      make(
        'p',
        'Earlier items are kept here with their original barcode, receipts and stock history. Restore an original item if you need it again.',
        'ri-note'
      )
    );
    const form = make('form', undefined, 'ri-find-bar'),
      search = field('Find a retired item', 'ri-retired-search', { value: retiredSearch.query, max: 100 }),
      find = button('Search', () => {}, 'secondary', 'search');
    search.input.type = 'search';
    search.input.placeholder = 'Item name or barcode';
    find.type = 'submit';
    find.id = 'ri-retired-find';
    form.append(search.wrap, find);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      run(() => openRetiredItems({ query: search.input.value.trim(), offset: 0 }));
    });
    body.append(form);
    const count = make(
      'p',
      data.total
        ? data.offset +
            1 +
            '–' +
            Math.min(data.offset + data.items.length, data.total) +
            ' of ' +
            data.total +
            ' retired items'
        : 'No retired items match this search.',
      'ri-small'
    );
    count.id = 'ri-retired-count';
    count.setAttribute('role', 'status');
    body.append(count);
    const list = make('div', undefined, 'ri-list');
    list.id = 'ri-retired-list';
    for (const item of data.items) {
      const row = make('article', undefined, 'ri-item ri-stopped'),
        picture = make('div', undefined, 'ri-item-icon'),
        detail = make('div', undefined, 'ri-item-copy'),
        values = make('div', undefined, 'ri-item-values'),
        actions = make('div', undefined, 'ri-item-actions');
      picture.append(icon('history', 30));
      detail.append(
        make('h3', item.name),
        make('p', item.barcode || 'No barcode assigned', 'ri-item-barcode'),
        make('span', 'Retired — history kept', 'ri-badge')
      );
      values.append(
        make('strong', formatMoney(item.unitPriceCents)),
        make(
          'span',
          item.trackStock || item.stockQuantity > 0 ? item.stockQuantity + ' in stock' : 'Stock not counted',
          'ri-small'
        )
      );
      if (item.stockQuantity > 0)
        detail.append(make('p', 'Returned stock is waiting for review.', 'ri-small'));
      const restore = button(
        'Restore to items',
        () => run(() => openItemLifecycle(item, 'restore')),
        'secondary',
        'refresh'
      );
      restore.dataset.riUnretire = item.id;
      actions.append(
        restore,
        button('View item report', () => openItemReport(item), 'secondary', 'chart')
      );
      if (item.trackStock || item.stockQuantity > 0)
        actions.append(
          button('Count / adjust stock', () => run(() => openStockAdjustment(item)), 'secondary', 'packing')
        );
      row.dataset.itemId = item.id;
      row.append(picture, detail, values, actions);
      list.append(row);
    }
    body.append(list);
    const pages = make('div', undefined, 'ri-actions');
    if (data.offset > 0) {
      const previous = button(
        'Previous 25',
        () => run(() => openRetiredItems({ ...retiredSearch, offset: Math.max(0, data.offset - 25) })),
        'secondary',
        'back'
      );
      previous.id = 'ri-retired-previous';
      pages.append(previous);
    }
    if (data.offset + data.items.length < data.total) {
      const next = button(
        'Next 25',
        () => run(() => openRetiredItems({ ...retiredSearch, offset: data.offset + 25 })),
        'secondary',
        'next'
      );
      next.id = 'ri-retired-next';
      pages.append(next);
    }
    body.append(pages);
    if (busy) lock(true);
  }
  async function openItemLifecycle(item, kind) {
    const seq = ++generation,
      result = await call('/reference?itemId=' + encodeURIComponent(item.id), undefined, 'GET');
    if (!fresh(seq)) return;
    catalog = result.catalog;
    renderItemLifecycle(result.item, kind);
  }
  function renderItemLifecycle(item, kind) {
    const retiring = kind === 'retire';
    resetPage('item-lifecycle');
    body.append(
      button(
        retiring ? 'Back to items' : 'Back to retired items',
        () => (retiring ? renderList() : run(() => openRetiredItems(retiredSearch))),
        'secondary',
        'back'
      ),
      make('h3', (retiring ? 'Retire ' : 'Restore ') + item.name + '?', 'ri-section-title')
    );
    const panel = make('section', undefined, 'ri-import-confirm');
    panel.append(
      icon(retiring ? 'history' : 'refresh', 38),
      make(
        'p',
        retiring
          ? 'This frees a working item slot. The original item, barcode, receipts, refunds and stock history are kept.'
          : 'This brings back the original item and its current stock count. It will stay stopped until you turn on Sell this item in Edit item.'
      ),
      make(
        'p',
        item.barcode
          ? 'Barcode ' + item.barcode + ' stays reserved for this item.'
          : 'This item has no barcode.',
        'ri-small'
      )
    );
    const blocked = retiring
      ? item.retired
        ? 'This item is already retired.'
        : item.active !== false
          ? 'Stop selling this item and save it first.'
          : item.stockQuantity !== 0
            ? item.trackStock
              ? 'Count or adjust its stock to zero before retiring it. No stock will be written off.'
              : 'This item has an earlier saved count of ' +
                item.stockQuantity +
                '. In Edit item, turn on Keep a count of this item in stock and save. Then use Count or adjust stock to record the correct quantity. Nothing is written off automatically.'
            : null
      : !item.retired
        ? 'This original item has already been restored.'
        : catalog.items.length >= 500
          ? 'All 500 working item slots are full. Retire another stopped, zero-stock item first.'
          : null;
    if (
      !retiring &&
      item.retailCategoryId &&
      !catalog.retailCategories?.some((category) => category.id === item.retailCategoryId)
    )
      panel.append(
        make(
          'p',
          'Its earlier store category is no longer used. It will return without a category; choose one in Edit item. The original history stays unchanged.',
          'ri-note'
        )
      );
    if (blocked) {
      panel.append(make('p', blocked, 'ri-note'));
      if (retiring && !item.retired) {
        const edit = button(
          item.stockQuantity !== 0 ? 'Edit item & check stock' : 'Edit this item',
          () => {
            renderEditor(item);
            message(blocked);
          },
          'primary',
          'tools'
        );
        edit.id = 'ri-lifecycle-edit-item';
        panel.append(edit);
      }
      body.append(panel);
      return;
    }
    const returnsNeedCounting = !retiring && item.stockQuantity > 0 && item.trackStock === false,
      returnedUnits = item.stockQuantity + ' returned ' + (item.stockQuantity === 1 ? 'unit' : 'units');
    if (returnsNeedCounting)
      panel.append(
        make(
          'p',
          returnedUnits +
            (item.stockQuantity === 1 ? ' is' : ' are') +
            ' saved. Stock counting was previously off. Restoring this item will turn on stock counting for these units and keep the item stopped.',
          'ri-note'
        )
      );
    const reason = field('Reason', 'ri-lifecycle-reason', {
        value: retiring ? 'No longer sold' : 'Needed again',
        required: true,
        max: 300,
      }),
      consent = check(
        retiring
          ? 'I checked this item. Retire it and keep its history.'
          : returnsNeedCounting
            ? 'Restore the original, keep it stopped and turn on stock counting for its ' +
              returnedUnits +
              '.'
            : 'Restore the original item. Keep it stopped for now.',
        'ri-lifecycle-confirmed'
      ),
      request = requestFor(),
      base = {
        itemId: item.id,
        expectedRevision: catalog.revision,
        expectedCatalogFingerprint: catalog.fingerprint,
        confirmed: true,
        ...(returnsNeedCounting ? { trackReturnedStock: true } : {}),
      },
      save = button(
        retiring ? 'Retire item' : 'Restore original item',
        () =>
          run(async () => {
            if (!consent.input.checked) throw Error('Check the review box before saving.');
            if (!reason.input.value.trim()) invalid(reason.input, 'Enter a short reason.');
            const seq = generation;
            let result;
            try {
              result = await call('/' + kind, request({ ...base, reason: reason.input.value.trim() }));
            } catch (error) {
              if (!error.status || error.status >= 500) {
                uncertainSave = true;
                reason.input.readOnly = true;
                save.querySelector('span:last-child').textContent = 'Check saved result';
                error.message =
                  'The reply could not be confirmed. Choose Check saved result to recover this same action safely.';
              }
              throw error;
            }
            if (!fresh(seq)) return;
            catalog = result.catalog;
            dirty = false;
            uncertainSave = false;
            if (retiring) {
              filterState = { query: '', category: 'all', status: 'all' };
              renderList();
              message('Item retired. A working slot is free, and its original barcode and history are kept.');
            } else {
              filterState = { query: result.item.name, category: 'all', status: 'stopped' };
              renderEditor(result.item);
              message(
                'Item is back in your list and still stopped. Check its details, then choose Restore item to allow new sales.'
              );
            }
            changed();
          }),
        'primary',
        retiring ? 'history' : 'refresh'
      );
    save.id = 'ri-lifecycle-save';
    save.disabled = true;
    consent.input.addEventListener('change', () => disable(save, !consent.input.checked));
    reason.input.addEventListener('input', () => (dirty = true));
    panel.append(reason.wrap, consent.wrap, save);
    body.append(panel);
    if (busy) lock(true);
  }

  function renderImport() {
    drafts.hide();
    inventoryPending = null;
    resetPage('import');
    draftEmployee = employee();
    importIdentity = identity();
    activeImport = null;
    resumeNeedsRefresh = false;
    importChanged = false;
    const back = button('Back to items', () => leave(renderList), 'secondary', 'back');
    body.append(back, make('h3', 'Bring in your inventory', 'ri-section-title'));
    const steps = make('ol', undefined, 'ri-import-steps');
    for (const [title, text] of [
      ['Download a template', 'Open it in Excel or another spreadsheet. Keep the column headings.'],
      [
        'Fill it in',
        'Enter each item’s name and selling price. Add stock counts if you use them. Keep barcode cells as Text so starting zeros remain.',
      ],
      [
        'Upload and review',
        'Check what will be added or changed. You can edit or remove rows before saving.',
      ],
    ]) {
      const li = make('li');
      li.append(make('strong', title), make('p', text));
      steps.append(li);
    }
    body.append(
      steps,
      button(
        'Download inventory template',
        () => download('template', 'ToughShip-inventory-template.csv'),
        'secondary',
        'document'
      )
    );
    const guide = make('details', undefined, 'ri-optional');
    guide.append(make('summary', 'More details: columns & updating items'));
    const help = make('ul');
    for (const text of [
      'New items need item_name and selling_price. Enter prices such as 4.50, without a dollar sign.',
      'retail_category: your store category, such as Boxes or Greeting cards. New names are created when you save the reviewed file.',
      'category: products, packing or services. This is the existing item type / tax setting. Use yes or no for track_stock and active.',
      'stock_quantity is your actual quantity now; low_stock_at is the warning level. Use whole numbers.',
      'barcode: keep the cells as Text, especially codes starting with zero. Blank means no change for existing items.',
      'unit_cost is your private store cost. It is optional.',
      'For updates, export your current inventory first and keep item_id, or use the item’s exact existing barcode. Leave item_id blank for a new item.',
      'Use up to 500 item rows per file and a CSV file no larger than 384 KB.',
    ])
      help.append(make('li', text));
    guide.append(help);
    body.append(guide);
    const upload = field('Choose a CSV inventory file', 'ri-import-file', { type: 'file' });
    upload.input.accept = '.csv,text/csv';
    upload.input.removeAttribute('maxlength');
    upload.input.addEventListener('change', () => {
      dirty = false;
    });
    const hint = make(
      'p',
      'Export from another register? Choose its CSV UTF-8 file and match its column headings. Excel .xlsx workbooks must be saved as CSV UTF-8 first. Your existing items stay safe: items missing from the file are kept, and blank optional cells keep their saved values. Nothing changes until you review and save.',
      'ri-note'
    );
    body.append(hint, upload.wrap);
    const review = button(
      'Review this file',
      () =>
        run(async () => {
          const file = upload.input.files?.[0];
          if (!file) throw Error('Choose a CSV inventory file first.');
          if (file.size > 384 * 1024)
            throw Error('This file is too large. Use a CSV file no larger than 384 KB and up to 500 items.');
          const seq = generation,
            source = await migrationSource(file);
          if (!fresh(seq)) return;
          if (!isCanonicalInventoryHeaders(source.parsed.headers)) {
            renderMigration(source.model);
            return;
          }
          const csv = source.model.csv,
            result = await call('/preview', { csv });
          if (!fresh(seq)) return;
          renderPreview(result);
        }),
      'primary',
      'compare'
    );
    review.id = 'ri-review-import';
    body.append(review);
    if (busy) lock(true);
  }

  function renderMigration(model) {
    resetPage('migration');
    draftEmployee = employee();
    importIdentity = identity();
    activeImport = { sourceRows: [], migration: structuredClone(model) };
    resumeNeedsRefresh = false;
    importChanged = true;
    const footer = make('div', undefined, 'ri-import-footer');
    foot.prepend(footer);
    const seq = generation;
    renderInventoryMigration({
      container: body,
      footer,
      model,
      api,
      run,
      onPersist: () => drafts.flush(),
      isCurrent: () => fresh(seq),
      onChange: (data) => {
        if (!fresh(seq)) return;
        activeImport = { sourceRows: [], migration: data };
        drafts.schedule();
      },
      onReview: async (result) => {
        await drafts.flush();
        if (!fresh(seq)) return;
        const reviewed = await call('/preview', { csv: result.csv });
        if (!fresh(seq)) return;
        renderPreview(reviewed);
        message('Columns matched. Check each proposed item, price and stock change before saving.');
      },
      onBack: () => leave(renderImport),
      onStatus: message,
    });
    if (busy) lock(true);
  }

  function renderAvailabilityReview(item) {
    resetPage('item-availability');
    const copy = itemAvailability(item);
    body.append(
      button('Back to items', renderList, 'secondary', 'back'),
      make('h3', copy.heading, 'ri-section-title')
    );
    const panel = make('section', undefined, 'ri-import-confirm');
    panel.append(
      icon(copy.restoring ? 'refresh' : 'store', 34),
      make('h4', item.name),
      make('p', copy.description),
      make(
        'p',
        'Selling price stays ' +
          formatMoney(item.unitPriceCents) +
          '. ' +
          (item.trackStock
            ? 'Stock stays at ' + item.stockQuantity + ' units.'
            : 'Stock counting stays unchanged.'),
        'ri-small'
      )
    );
    const request = requestFor(),
      confirm = button(
        copy.label,
        () => run(() => saveItemAvailability(item, request)),
        copy.restoring ? 'primary' : 'danger',
        copy.restoring ? 'refresh' : 'store'
      );
    confirm.id = 'ri-remove-item-confirm';
    confirm.dataset.riAvailabilityConfirm = item.id;
    const cancel = button('Cancel', renderList);
    cancel.id = 'ri-remove-item-cancel';
    const actions = make('div', undefined, 'ri-actions');
    actions.append(cancel, confirm);
    panel.append(actions);
    body.append(panel);
    if (busy) lock(true);
  }
  async function saveItemAvailability(item, request) {
    const restoring = item.active === false,
      seq = generation,
      keys = [
        'id',
        'name',
        'category',
        'unitPriceCents',
        'barcode',
        'trackStock',
        'stockQuantity',
        'reorderPoint',
        'unitCostCents',
        'active',
        'retailCategoryId',
      ],
      next = Object.fromEntries(
        keys.filter((key) => Object.hasOwn(item, key)).map((key) => [key, item[key]])
      );
    next.active = restoring;
    let result;
    try {
      result = await call(
        '/items',
        request({
          expectedRevision: catalog.revision,
          expectedCatalogFingerprint: catalog.fingerprint,
          item: next,
        })
      );
    } catch (error) {
      if (!error.status || error.status >= 500) {
        error.recoverInventory = true;
        error.message =
          'This item change may already be saved. Choose Check saved items to see its actual status.';
        const confirm = body.querySelector('#ri-remove-item-confirm');
        if (confirm) disable(confirm, true);
      }
      throw error;
    }
    if (!fresh(seq)) return;
    catalog = result.catalog;
    filterState = { query: '', category: 'all', status: 'all' };
    renderList();
    message(itemAvailability(item).notice);
    focusSearch();
    changed();
  }

  function sourceImportRows(preview) {
    return (
      preview.sourceRows ||
      preview.rows?.map((row) => ({
        line: row.line,
        editable: true,
        fields: {
          item_name: row.item?.name || '',
          selling_price: dollars(row.item?.unitPriceCents),
          barcode: row.item?.barcode || '',
        },
      })) ||
      []
    );
  }
  function skippedImportLines(preview) {
    return sourceImportRows(preview)
      .filter((row) => row.removed)
      .map((row) => row.line);
  }
  async function rebuildImport(preview, { edits = [], removedLines = skippedImportLines(preview) } = {}) {
    if (uncertainSave) throw Error('Check the saved import before starting a new review.');
    const rebuilt = rebuildInventoryCsv(sourceImportRows(preview), { edits, removedLines }),
      effective = rebuilt.rows.filter((row) => !row.removed).map((row) => row.fields),
      csv = rebuilt.csv,
      seq = generation;
    if (rebuilt.malformed || !effective.length) {
      importChanged = true;
      resumeNeedsRefresh = true;
      renderPreview({
        sourceRows: rebuilt.rows,
        rows: [],
        summary: {},
        errors: rebuilt.rows
          .filter((row) => !row.removed && row.editable === false)
          .map((row) => ({
            line: row.line,
            message: 'This row has the wrong number of columns. Remove it or choose a corrected file.',
          })),
        canSave: false,
        restoredDraft: true,
      });
      drafts.schedule();
      return generation;
    }
    const latest = await scopedApi('/api/register/catalog?costs=1', undefined, 'GET');
    if (!fresh(seq)) return;
    const conflicts = [];
    for (const fields of effective) {
      const saved = latest.items.find((item) => item.id === fields.item_id);
      if (!saved) continue;
      const changes = [];
      if (
        fields.stock_quantity !== '' &&
        /^\d+$/.test(fields.stock_quantity) &&
        Number(fields.stock_quantity) !== saved.stockQuantity
      )
        changes.push(
          'current stock is ' + saved.stockQuantity + '; this file sets it to ' + fields.stock_quantity
        );
      const price = parseMoneyToCents(fields.selling_price || '');
      if (price !== null && price !== saved.unitPriceCents)
        changes.push(
          'current price is ' +
            formatMoney(saved.unitPriceCents) +
            '; this file sets it to ' +
            formatMoney(price)
        );
      if (changes.length) conflicts.push(saved.name + ': ' + changes.join('. ') + '.');
    }
    const data = await call('/preview', { csv });
    if (!fresh(seq)) return;
    catalog = latest;
    data.importReviewConflicts = conflicts;
    resumeNeedsRefresh = false;
    importChanged = true;
    renderPreview(restoreInventoryReview(data, rebuilt.rows, rebuilt.lineMap));
    message('Your corrections are kept. Check this new review against the latest inventory, then save.');
    return generation;
  }
  async function amendImport(
    preview,
    {
      edits = [],
      removedLines = skippedImportLines(preview),
      notice = 'Import review updated. Check the list before saving.',
    } = {}
  ) {
    if (uncertainSave)
      throw Object.assign(new Error('Check the saved import result before changing this list.'), {
        recoverInventory: true,
      });
    if (resumeNeedsRefresh || preview.restoredDraft) return rebuildImport(preview, { edits, removedLines });
    const seq = generation;
    let data;
    try {
      data = await call('/preview/amend', { previewToken: preview.previewToken, edits, removedLines });
    } catch (error) {
      if (['REGISTER_CATALOG_CHANGED', 'REGISTER_INVENTORY_PREVIEW_EXPIRED'].includes(error.code)) {
        error.message =
          'Inventory changed while you were editing. Your corrections are kept. Review them against the latest inventory.';
        error.recheckImport = () => rebuildImport(preview, { edits, removedLines });
      } else if (!error.status || error.status >= 500) {
        error.message =
          'The review update could not be confirmed. No inventory was saved. Review your corrections again before saving.';
        error.recheckImport = () => rebuildImport(preview, { edits, removedLines });
      }
      throw error;
    }
    if (!fresh(seq)) return;
    importChanged = true;
    renderPreview(data);
    message(notice);
  }
  function renderImportEditor(preview, row) {
    if (uncertainSave) {
      run(async () => {
        throw Object.assign(new Error('Check the saved import result before editing these items.'), {
          recoverInventory: true,
        });
      });
      return;
    }
    resetPage('import-editor');
    activeEditLine = row.line;
    activeImport = preview;
    const current = (preview.rows || []).find((value) => value.line === row.line)?.item || {},
      raw = row.fields || {};
    const back = () => (dirty ? leave(() => renderPreview(preview)) : renderPreview(preview));
    body.append(
      button('Back to import review', back, 'secondary', 'back'),
      make('h3', 'Edit this imported item', 'ri-section-title'),
      make(
        'p',
        'Row ' +
          row.line +
          ' in your file. These changes only update the review; save the import when the whole list is ready.',
        'ri-note'
      )
    );
    const form = make('form', undefined, 'ri-editor ri-import-editor');
    form.noValidate = true;
    const name = field('Item name', 'ri-import-edit-name', {
        value: current.name ?? raw.item_name,
        required: true,
        max: 100,
      }),
      price = field('Selling price ($)', 'ri-import-edit-price', {
        value: current.unitPriceCents === undefined ? raw.selling_price : dollars(current.unitPriceCents),
        required: true,
        max: 12,
      }),
      barcode = field('Barcode', 'ri-import-edit-barcode', {
        value: current.barcode ?? raw.barcode,
        max: 80,
      }),
      group = field('Store category (optional)', 'ri-import-edit-group', {
        value:
          (preview.retailCategories || catalog.retailCategories || []).find(
            (value) => value.id === current.retailCategoryId
          )?.name ||
          raw.retail_category ||
          '',
        max: 40,
      });
    price.input.inputMode = 'decimal';
    barcode.input.spellcheck = false;
    barcode.input.placeholder = 'Scan a barcode or type it — starting zeros are kept';
    const basics = make('div', undefined, 'ri-editor-grid');
    basics.append(name.wrap, price.wrap, barcode.wrap, group.wrap);
    form.append(basics);
    const bool = (key, fallback) =>
        typeof current[key] === 'boolean' ? current[key] : /^(true|yes)$/i.test(raw[fallback] || ''),
      stock = check('Keep a stock count', 'ri-import-edit-stock', bool('trackStock', 'track_stock')),
      quantity = field('Quantity in stock', 'ri-import-edit-quantity', {
        value: current.stockQuantity ?? raw.stock_quantity ?? '0',
        type: 'number',
      }),
      low = field('Warn me at this quantity', 'ri-import-edit-low', {
        value: current.reorderPoint ?? raw.low_stock_at ?? '0',
        type: 'number',
      });
    for (const input of [quantity.input, low.input]) {
      input.min = '0';
      input.max = '1000000';
      input.step = '1';
      if (!input.value) input.value = '0';
    }
    const counts = make('div', undefined, 'ri-editor-grid');
    counts.append(quantity.wrap, low.wrap);
    counts.hidden = !stock.input.checked;
    stock.input.addEventListener('change', () => (counts.hidden = !stock.input.checked));
    form.append(stock.wrap, counts);
    const optional = make('details', undefined, 'ri-optional');
    optional.append(make('summary', 'Item type, private cost & availability'));
    const category = field('Item type (uses your tax settings)', 'ri-import-edit-category', {
        value: current.category || raw.category || 'products',
        options: Object.entries(categories),
      }),
      cost = field('Store cost ($) — optional', 'ri-import-edit-cost', {
        value: current.unitCostCents === undefined ? raw.unit_cost : dollars(current.unitCostCents),
        max: 12,
      }),
      active = check(
        'Sell this item at the register',
        'ri-import-edit-active',
        typeof current.active === 'boolean' ? current.active : !raw.active || /^(true|yes)$/i.test(raw.active)
      );
    cost.input.inputMode = 'decimal';
    optional.append(
      category.wrap,
      cost.wrap,
      active.wrap,
      make(
        'p',
        'Blank barcode or cost cells keep an existing value. To clear a saved value, use Edit item after saving the import.',
        'ri-small'
      )
    );
    form.append(optional);
    const save = button('Update import review', () => {}, 'primary', 'check');
    save.type = 'submit';
    save.id = 'ri-import-edit-save';
    const cancel = button('Cancel', back);
    cancel.id = 'ri-import-edit-cancel';
    const actions = make('div', undefined, 'ri-actions ri-editor-actions');
    actions.append(save, cancel);
    form.append(actions);
    form.addEventListener('input', () => {
      dirty = true;
      if (view === 'import-editor') drafts.schedule();
    });
    form.addEventListener('change', () => {
      dirty = true;
      if (view === 'import-editor') drafts.schedule();
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      run(async () => {
        if (!name.input.value.trim()) invalid(name.input, 'Give this item a name.');
        if (parseMoneyToCents(price.input.value.trim()) === null)
          invalid(price.input, 'Enter a price such as 4.50.');
        for (const input of [quantity.input, low.input])
          if (!/^\d+$/.test(input.value) || Number(input.value) > 1000000)
            invalid(input, 'Enter a whole number from 0 to 1,000,000.');
        const fields = {
          item_name: name.input.value.trim(),
          selling_price: price.input.value.trim(),
          barcode: barcode.input.value.trim(),
          retail_category: group.input.value.trim(),
          track_stock: stock.input.checked ? 'yes' : 'no',
          stock_quantity: quantity.input.value,
          low_stock_at: low.input.value,
          category: category.input.value,
          unit_cost: cost.input.value.trim(),
          active: active.input.checked ? 'yes' : 'no',
        };
        await amendImport(preview, {
          edits: [{ line: row.line, fields }],
          notice: 'Item updated. Review the list before saving.',
        });
      });
    });
    body.append(form);
    if (busy) {
      lock(true);
      focusAfterSave = 'ri-import-edit-name';
    } else name.input.focus();
  }

  function renderPreview(preview) {
    resetPage('preview');
    draftEmployee = employee();
    importIdentity = identity();
    activeImport = preview;
    activeEditLine = null;
    dirty = importChanged;
    drafts.schedule();
    const summary = preview.summary || {},
      rows = sourceImportRows(preview),
      valid = new Map((preview.rows || []).map((row) => [row.line, row])),
      errors = preview.errors || [],
      skipped = rows.filter((row) => row.removed);
    body.append(
      make('h3', 'Review your imported items', 'ri-section-title'),
      make(
        'p',
        `${summary.added || 0} new · ${summary.updated || 0} changed · ${summary.unchanged || 0} unchanged${skipped.length ? ' · ' + skipped.length + ' removed from this import' : ''}`,
        'ri-import-total'
      ),
      make(
        'p',
        'Edit or remove any row below. Nothing changes in your inventory until you save this import. Removing a row keeps any existing saved item as it is.',
        'ri-note'
      )
    );
    if (preview.importReviewConflicts?.length) {
      const changed = make('section', undefined, 'ri-import-confirm');
      changed.id = 'ri-import-current-changes';
      changed.setAttribute('role', 'alert');
      changed.append(
        make('strong', 'Check stock and prices that changed'),
        make(
          'p',
          'These saved values differ from your file. Edit the rows below to keep the current values, or review the changes you intend to make.',
          'ri-note'
        )
      );
      for (const text of preview.importReviewConflicts) changed.append(make('p', text));
      body.append(changed);
    }
    if (preview.warnings?.length) {
      const notes = make('details', undefined, 'ri-optional');
      notes.append(make('summary', 'Import notes'));
      for (const warning of preview.warnings)
        notes.append(make('p', typeof warning === 'string' ? warning : warning.message || '', 'ri-small'));
      body.append(notes);
    }
    if (errors.length) {
      const list = make('ul', undefined, 'ri-import-errors');
      for (const error of errors)
        list.append(
          make(
            'li',
            `Row ${error.line || error.row || '?'}${error.field ? ' · ' + error.field : ''}: ${error.message}`
          )
        );
      body.append(
        make(
          'p',
          'Edit the rows that need attention, or remove them from this import. If the columns are incorrect, choose a corrected CSV file.',
          'ri-note'
        ),
        list
      );
      message('Correct the highlighted rows before saving.', true);
    }
    const list = make('div', undefined, 'ri-import-list');
    list.id = 'ri-import-review-items';
    list.setAttribute('aria-label', 'Uploaded items to review');
    for (const row of rows) {
      const normalized = valid.get(row.line),
        item = normalized?.item || {},
        raw = row.fields || {},
        rowErrors = errors.filter((error) => (error.line || error.row) === row.line),
        card = make(
          'article',
          undefined,
          'ri-import-item' +
            (row.removed ? ' ri-import-skipped' : '') +
            (rowErrors.length ? ' ri-import-needs-review' : '')
        );
      card.dataset.importLine = String(row.line);
      const words = make('div', undefined, 'ri-import-item-copy');
      words.append(
        make(
          'small',
          'CSV row ' +
            row.line +
            ' · ' +
            (row.removed
              ? 'Removed from this import'
              : normalized?.action === 'update'
                ? 'Update saved item'
                : normalized?.action === 'unchanged'
                  ? 'Already saved'
                  : 'New item'),
          'ri-small'
        ),
        make('h4', item.name || raw.item_name || 'Item needs a name')
      );
      if (!row.removed) {
        const value = Number.isSafeInteger(item.unitPriceCents)
            ? item.unitPriceCents
            : parseMoneyToCents(raw.selling_price || ''),
          facts = make('p', undefined, 'ri-import-facts');
        facts.append(
          make('strong', value === null ? 'Check the price' : formatMoney(value)),
          make('span', 'Barcode: ' + (item.barcode || raw.barcode || 'None')),
          make(
            'span',
            item.trackStock
              ? 'Stock: ' + item.stockQuantity
              : raw.track_stock === 'yes' || raw.track_stock === 'true'
                ? 'Stock: ' + (raw.stock_quantity || '0')
                : 'Stock not counted'
          )
        );
        words.append(facts);
        for (const error of rowErrors) words.append(make('p', error.message, 'ri-import-row-error'));
      }
      const actions = make('div', undefined, 'ri-actions ri-import-row-actions');
      if (row.removed) {
        const restore = button(
          'Undo remove',
          () =>
            run(() =>
              amendImport(preview, {
                removedLines: skippedImportLines(preview).filter((line) => line !== row.line),
                notice: 'Row restored to this import. Review the list before saving.',
              })
            ),
          'secondary',
          'refresh'
        );
        restore.id = 'ri-import-restore-' + row.line;
        restore.dataset.importChange = 'true';
        actions.append(restore);
      } else {
        if (row.editable !== false) {
          const edit = button('Edit item', () => renderImportEditor(preview, row), 'secondary', 'tools');
          edit.id = 'ri-import-edit-' + row.line;
          edit.dataset.importChange = 'true';
          actions.append(edit);
        }
        const remove = button(
          'Remove row',
          () =>
            run(() =>
              amendImport(preview, {
                removedLines: [...skippedImportLines(preview), row.line],
                notice: 'Row removed from this import. Existing saved items are unchanged.',
              })
            ),
          'secondary',
          'trash'
        );
        remove.id = 'ri-import-remove-' + row.line;
        remove.dataset.importChange = 'true';
        actions.append(remove);
      }
      card.append(words, actions);
      list.append(card);
    }
    body.append(list);
    const choose = button('Choose another file', () => leave(renderImport));
    choose.dataset.importChange = 'true';
    const footer = make('div', undefined, 'ri-import-footer'),
      actions = make('div', undefined, 'ri-actions ri-import-review-actions');
    actions.id = 'ri-import-review-actions';
    footer.append(actions);
    foot.prepend(footer);
    if (!errors.length && !(summary.added || summary.updated)) {
      body.append(
        make('h3', skipped.length === rows.length ? 'No items selected' : 'Already up to date'),
        make(
          'p',
          skipped.length === rows.length
            ? 'Use Undo remove to bring an item back, or choose another file.'
            : 'The remaining items match your saved inventory. You can still edit a row above.',
          'ri-note'
        )
      );
      actions.append(
        button('Back to items', () => leave(renderList), 'primary', 'check'),
        choose
      );
      if (busy) lock(true);
      return;
    }
    if (preview.canSave === false || errors.length) {
      footer.prepend(make('p', 'Correct or remove the rows that need attention.', 'ri-small'));
      actions.append(choose);
      if (busy) lock(true);
      return;
    }
    const consent = check('I checked the items, prices and stock.', 'ri-import-reviewed'),
      request = requestFor();
    const save = button(
      'Save imported inventory',
      () =>
        run(async () => {
          const seq = generation,
            draftRequired = /^[0-9a-f-]{36}$/i.test(employee() || '');
          let data;
          if (uncertainSave && inventoryPending) {
            const original = await savedImportResult(inventoryPending);
            if (!fresh(seq)) return;
            if (original) {
              data = {
                receipt: original,
                summary: original.summary,
                catalog: await scopedApi('/api/register/catalog?costs=1', undefined, 'GET'),
              };
            } else {
              inventoryPending = null;
              uncertainSave = false;
              await rebuildImport(preview);
              message('The original request has no saved result. Check this fresh review before saving.');
              return;
            }
          } else {
            if (!consent.input.checked) throw Error('Check the review box first.');
            const payload = request({ previewToken: preview.previewToken, confirmed: true });
            inventoryPending = {
              requestId: payload.requestId,
              contentFingerprint: preview.contentFingerprint,
            };
            await drafts.saveNow(inventoryImportDraft(preview, { pendingCommit: inventoryPending }));
            if (!fresh(seq)) return;
            try {
              importSubmitting = true;
              data = await call('/import', payload);
            } catch (error) {
              if (['REGISTER_CATALOG_CHANGED', 'REGISTER_INVENTORY_PREVIEW_EXPIRED'].includes(error.code)) {
                inventoryPending = null;
                error.message =
                  'Inventory changed after this review. Your corrections are kept. Review the latest inventory before saving.';
                error.recheckImport = () => rebuildImport(preview);
              } else if (!error.status || error.status >= 500) {
                uncertainSave = true;
                error.recoverInventory = true;
                error.message =
                  'The import may already be saved. Choose Check saved import to check its original receipt.';
                save.querySelector('span:last-child').textContent = 'Check saved import';
                for (const control of body.querySelectorAll('[data-import-change],#ri-import-reviewed'))
                  disable(control, true);
              } else inventoryPending = null;
              throw error;
            } finally {
              if (fresh(seq)) importSubmitting = false;
            }
          }
          if (!fresh(seq)) return;
          const completed = inventoryPending?.requestId || data.receipt?.requestId;
          catalog = data.catalog;
          recentImport = { ids: new Set((preview.rows || []).map((row) => row.item.id)), only: true };
          if (completed && draftRequired) {
            const closure = await drafts.complete(completed);
            if (!fresh(seq)) return;
            if (closure?.completed !== true) {
              uncertainSave = true;
              save.querySelector('span:last-child').textContent = 'Check saved import';
              disable(save, false);
              for (const control of body.querySelectorAll('[data-import-change],#ri-import-reviewed'))
                disable(control, true);
              message(
                'The original import is saved. Your file is kept while its draft completion is checked.'
              );
              return;
            }
          }
          if (!fresh(seq)) return;
          inventoryPending = null;
          activeImport = null;
          importChanged = false;
          filterState = { query: '', category: 'all', status: 'all' };
          renderList();
          acceptedImportMessage(
            recordSaved('Inventory', getContext()?.state) +
              ` ${data.summary?.added ?? summary.added ?? 0} added, ${data.summary?.updated ?? summary.updated ?? 0} updated. You can edit an item or choose Stop selling below.`
          );
          const exported = button(
            'Export updated inventory',
            () => download('export', 'ToughShip-inventory.csv'),
            'secondary',
            'down'
          );
          exported.id = 'ri-export-updated';
          body.querySelector('.ri-main-actions').append(exported);
          focusSearch();
          changed();
        }),
      'primary',
      'check'
    );
    save.id = 'ri-save-import';
    save.disabled = true;
    consent.input.addEventListener('change', () => disable(save, !consent.input.checked));
    actions.append(save, choose);
    footer.prepend(consent.wrap);
    if (busy) lock(true);
  }

  dialog.addEventListener('input', (event) => {
    if (event.target.getAttribute?.('aria-invalid') === 'true') {
      event.target.removeAttribute('aria-invalid');
      if (status.classList.contains('ri-error')) message('');
    }
  });
  function suspendImport() {
    if (!draftEmployee || !['import', 'migration', 'preview', 'import-editor'].includes(view)) return false;
    if (/^[0-9a-f-]{36}$/i.test(draftEmployee)) {
      const data = drafts.unacknowledged();
      if (data) {
        rememberVolatileImport(suspendedImports, draftEmployee, data);
        return true;
      }
      return false;
    }
    const nodes = document.createDocumentFragment();
    nodes.append(...body.childNodes);
    const footer = foot.querySelector('.ri-import-footer');
    footer?.remove();
    suspendedImports.set(draftEmployee, {
      nodes,
      footer,
      catalog,
      view,
      dirty,
      importChanged,
      activeImport,
      uncertainSave: uncertainSave || importSubmitting,
    });
    return true;
  }
  function offerImportResume() {
    if (/^[0-9a-f-]{36}$/i.test(employee() || '')) {
      const entries = volatileImportEntries(suspendedImports, employee());
      if (!entries.length || !owner()) return;
      const panel = make('section', undefined, 'ri-editor');
      panel.id = 'ri-latest-typing';
      panel.append(
        make('h3', 'Your latest typing is still in this window'),
        make(
          'p',
          'A save could not be confirmed before leaving. Continue an import to check it against the latest inventory.',
          'ri-note'
        )
      );
      for (const latest of entries) {
        const row = make('div', undefined, 'ri-actions');
        row.append(
          make(
            'p',
            (latest.data.sourceRows.find((item) => !item.removed)?.fields.item_name || 'Inventory import') +
              ' · ' +
              latest.data.sourceRows.length +
              ' rows'
          ),
          button(
            'Continue latest typing',
            () =>
              run(async () => {
                await drafts.resumeLocal(latest.data);
                if (!owner()) return;
                removeVolatileImport(suspendedImports, employee(), latest.id);
                row.remove();
                if (!volatileImportEntries(suspendedImports, employee()).length) panel.remove();
              }),
            'primary',
            'refresh'
          ),
          button('Discard this typing', () => {
            removeVolatileImport(suspendedImports, employee(), latest.id);
            row.remove();
            if (!volatileImportEntries(suspendedImports, employee()).length) panel.remove();
            message(
              'This unsaved typing was discarded. Your other drafts and saved inventory stay in place.'
            );
          })
        );
        panel.append(row);
      }
      body.prepend(panel);
      return;
    }

    const saved = suspendedImports.get(employee());
    if (!saved || !owner()) return;
    const panel = make('section', undefined, 'ri-editor');
    panel.id = 'ri-resume-import';
    panel.append(
      make('h3', 'Your unfinished import is ready'),
      make(
        'p',
        'Your corrections are kept in this window until it closes. Resume to check them before saving.',
        'ri-note'
      )
    );
    const resume = button(
      'Resume your import',
      () =>
        run(async () => {
          if (!owner() || suspendedImports.get(employee()) !== saved) return;
          suspendedImports.delete(employee());
          resetPage(saved.view);
          catalog = saved.catalog;
          dirty = saved.dirty;
          importChanged = saved.importChanged;
          activeImport = saved.activeImport;
          uncertainSave = saved.uncertainSave;
          draftEmployee = employee();
          importIdentity = identity();
          resumeNeedsRefresh = !uncertainSave;
          body.append(saved.nodes);
          if (saved.footer) foot.prepend(saved.footer);
          lock(false);
          lock(true);
          if (saved.view === 'preview' && !uncertainSave) {
            await rebuildImport(activeImport);
            return;
          }
          if (uncertainSave) {
            const save = foot.querySelector('#ri-save-import');
            if (save) {
              save.querySelector('span:last-child').textContent = 'Check saved import';
              disable(save, false);
            }
            for (const control of body.querySelectorAll('[data-import-change],#ri-import-reviewed'))
              disable(control, true);
            message('The earlier import may already be saved. Check its saved result before changing rows.');
          } else
            message(
              'Your unfinished changes are back. Update the review to check the latest inventory before saving.'
            );
        }),
      'primary',
      'refresh'
    );
    resume.id = 'ri-resume-import-button';
    panel.append(resume);
    body.prepend(panel);
  }
  function suspendRetail() {
    if (
      !viewEmployee ||
      ![
        'editor',
        'categories',
        'stock-adjustment',
        'stock-review',
        'remove-item',
        'item-availability',
      ].includes(view) ||
      (!dirty && !busy && !uncertainSave)
    )
      return false;
    const nodes = document.createDocumentFragment();
    nodes.append(...body.childNodes);
    for (const n of nodes.querySelectorAll('[data-ri-disabled]')) {
      n.disabled = n.dataset.riDisabled === 'true';
      delete n.dataset.riDisabled;
    }
    suspendedRetail.set(viewEmployee, {
      nodes,
      catalog,
      view,
      dirty,
      uncertainSave:
        uncertainSave ||
        [...(mutationNotes.get(viewEmployee)?.values() || [])].some(
          (note) => note.epoch === privacyGeneration && note.generation === generation
        ),
    });
    return true;
  }
  function offerRetailResume() {
    const person = employee(),
      saved = suspendedRetail.get(person),
      notes = mutationNotes.get(person);
    if (!owner() || (!saved && !notes?.size)) return;
    const panel = make('section', undefined, 'ri-editor');
    panel.id = 'ri-private-recovery';
    panel.append(
      make('h3', 'Your earlier item work is kept'),
      make(
        'p',
        notes?.size
          ? 'An earlier reply arrived after the view changed, or could not be confirmed. Check saved items before repeating a change.'
          : 'Your unfinished item edits are kept privately in this window. Continue to review them before saving.',
        'ri-note'
      )
    );
    if (notes?.size) {
      for (const note of notes.values())
        panel.append(
          make(
            'p',
            'Original request ' +
              note.id +
              ' — ' +
              (note.status === 'saved'
                ? 'saved result received'
                : note.status === 'not_saved'
                  ? 'not saved'
                  : 'check saved records'),
            'ri-small'
          )
        );
      panel.append(
        button(
          'Check saved items',
          () =>
            run(async () => {
              await reload();
              if (!owner()) return;
              const notes = [...(mutationNotes.get(person)?.values() || [])],
                known = notes.every((note) => ['saved', 'not_saved'].includes(note.status));
              if (known) {
                mutationNotes.delete(person);
                const draft = suspendedRetail.get(person);
                if (draft?.uncertainSave) {
                  if (notes.every((note) => note.status === 'saved')) suspendedRetail.delete(person);
                  else if (notes.every((note) => note.status === 'not_saved')) draft.uncertainSave = false;
                }
              }
              renderList();
              offerRetailResume();
              offerImportResume();
              message(
                'Latest saved items opened. Check the original item and Stock history before making another change.'
              );
            }),
          'primary',
          'refresh'
        )
      );
    } else if (saved && !saved.uncertainSave)
      panel.append(
        button(
          'Continue item edits',
          () => {
            if (!owner() || employee() !== person) return;
            suspendedRetail.delete(person);
            resetPage(saved.view);
            catalog = saved.catalog;
            dirty = saved.dirty;
            uncertainSave = saved.uncertainSave;
            body.append(saved.nodes);
            lock(false);
            message(
              'Your unsaved edits are back. Saving still checks the original catalog revision; newer changes will need review.'
            );
          },
          'primary',
          'refresh'
        )
      );
    if (saved?.uncertainSave)
      panel.append(button('Review original typing', () => showOriginalTyping(saved), 'secondary', 'search'));
    panel.append(
      button('Discard this typing', () => {
        suspendedRetail.delete(person);
        if (!mutationNotes.get(person)?.size) panel.remove();
        message(
          'Only this window’s unsaved item typing was discarded. Saved items and original request evidence stay kept.'
        );
      })
    );
    body.prepend(panel);
  }
  function showOriginalTyping(saved) {
    if (!owner()) return;
    resetPage('typing-review');
    body.append(
      make('h3', 'Original unsent or unconfirmed details'),
      make(
        'p',
        'These details are kept for review. Nothing on this screen resubmits the earlier request. Check saved items and Stock history before making a new change.',
        'ri-note'
      )
    );
    const list = make('dl');
    for (const input of saved.nodes.querySelectorAll('input,select,textarea')) {
      if (input.type === 'password') continue;
      const label = input.closest('label')?.firstChild?.textContent || input.id;
      list.append(
        make('dt', label),
        make('dd', input.type === 'checkbox' ? (input.checked ? 'Yes' : 'No') : input.value || 'Blank')
      );
    }
    body.append(
      list,
      button('Back to saved items', () => run(reload), 'primary', 'back')
    );
  }
  function wipe() {
    if (view === 'locked') return;
    const firstOpen = view === 'closed',
      kept = suspendRetail() || suspendImport();
    drafts.hide();
    inventoryPending = null;
    foot.querySelector('#ri-shared-change')?.remove();
    privacyGeneration++;
    activeRun++;
    lock(false);
    importSubmitting = false;
    view = 'locked';
    clearInterval(ownerTimer);
    generation++;
    viewIdentity = null;
    dirty = false;
    foot.querySelector('.ri-import-footer')?.remove();
    catalog = null;
    recentImport = null;
    importChanged = false;
    activeImport = null;
    leavePanel.replaceChildren();
    leavePanel.hidden = true;
    body.replaceChildren(
      make('h3', firstOpen ? 'Owner access is locked' : 'Private item details are hidden'),
      make(
        'p',
        firstOpen
          ? 'Unlock store setup to manage items, prices and stock.'
          : 'The employee or owner access changed. Reopen Items & stock with your own name to continue.'
      )
    );
    const unlock = button(
      'Unlock store setup',
      () => {
        dialog.close();
        onUnlock?.();
      },
      'primary',
      'tools'
    );
    body.append(unlock);
    message(
      kept
        ? 'Your unfinished item work is kept privately in this window for your next sign-in.'
        : 'Saved items and original request results are kept.'
    );
    close.disabled = false;
  }
  function finishClosedView() {
    if (dialog.open || view === 'closed') return;
    suspendRetail();
    suspendImport();
    inventoryPending = null;
    privacyGeneration++;
    activeRun++;
    lock(false);
    generation++;
    viewIdentity = null;
    view = 'closed';
    clearInterval(ownerTimer);
    foot.querySelector('#ri-shared-change')?.remove();
    foot.querySelector('.ri-import-footer')?.remove();
    drafts.hide();
    catalog = null;
    recentImport = null;
    importChanged = false;
    dirty = false;
    body.replaceChildren();
    leavePanel.replaceChildren();
    leavePanel.hidden = true;
    message('');
  }
  async function open(options = {}) {
    if (!dialog.open) finishClosedView();
    if (busy) return;
    if (dialog.open && !owner()) {
      wipe();
      return;
    }
    if (dialog.open) {
      leave(() => run(reload));
      return;
    }
    generation++;
    viewIdentity = identity();
    viewEmployee = employee();
    dialog.showModal();
    title.focus();
    if (!getContext()?.state) {
      resetPage('offline');
      body.append(
        make('p', 'Open the installed Windows app to manage your local items and stock.', 'ri-note')
      );
      return;
    }
    if (!owner()) {
      wipe();
      return;
    }
    await run(async () => {
      await reload();
      if (dialog.open && owner() && options.tab === 'import') renderImport();
      else if (dialog.open && owner() && options.focusSearch !== false) focusSearch();
    });
    clearInterval(ownerTimer);
    ownerTimer = setInterval(() => {
      if (dialog.open && !owner()) wipe();
    }, 500);
  }
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    leave(() => dialog.close());
  });
  dialog.addEventListener('close', finishClosedView);
  document.addEventListener('shipsimple:staff', (event) => {
    staffAccess = event.detail || null;
    if (dialog.open && (!owner() || (viewIdentity && viewIdentity !== identity()))) wipe();
  });
  for (const event of ['shipsimple:manager', 'shipsimple:state'])
    document.addEventListener(event, () => {
      staffAccess = null;
      if (dialog.open && (!owner() || (viewIdentity && viewIdentity !== identity()))) wipe();
    });
  function sharedItemNotice() {
    if (
      !dialog.open ||
      !owner() ||
      viewIdentity !== identity() ||
      ['list', 'locked', 'closed'].includes(view) ||
      !recovery.hidden
    )
      return;
    let notice = foot.querySelector('#ri-shared-change');
    if (!notice) {
      notice = make('p', undefined, 'ri-shared-change');
      notice.id = 'ri-shared-change';
      notice.setAttribute('role', 'status');
      foot.insertBefore(notice, recovery);
    }
    notice.textContent =
      'Store records changed on another screen. Your entries are kept. Review the latest items before saving changes.';
  }
  document.addEventListener('shipsimple:inventory-updated', () => {
    if (dirty) sharedItemNotice();
  });
  watchSharedList({
    dialog,
    content: body,
    domains: ['register', 'inventory-purchasing'],
    isSafe: () => ['list', 'retired'].includes(view) && !busy && !dirty && owner(),
    refresh: () =>
      run(() => (view === 'retired' ? openRetiredItems(retiredSearch) : reload({ passive: true }))),
    onDeferred: sharedItemNotice,
  });
  document.addEventListener('shipsimple:inventory-home', () => open());
  return { open, close: () => leave(() => dialog.close()) };
}
