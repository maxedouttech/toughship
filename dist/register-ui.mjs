import { saveCsv } from './local-file-download.mjs';
import { registerOnlyCopy } from './record-scope-copy.mjs';
import { staffNavigationAllows } from './staff-policy-core.mjs';
import { resolveCatalogIdentifier } from './catalog-identifiers-core.mjs';
import { refundedQuantity } from './refund-summary-core.mjs';
import { requestActionApproval } from './action-approval-ui.mjs';
import { clearReceiptPaper } from './receipt-paper.mjs';
import { createRegisterReceiptUI, receiptCardProvider } from './register-receipt-ui.mjs';
import { RECEIPT_MESSAGES, DEFAULT_RECEIPT_MESSAGE } from './message-defaults.mjs';
import { watchSharedList } from './shared-refresh.mjs';
import { api, getContext, openManager, refreshConnectedState } from './connected.mjs';
import { reviewShipment } from './shipment-guards.mjs';
import { formatMoney, parseMoneyToCents } from './quote-core.mjs';
import { getManualSelection, announce } from './app.mjs';
import { displayServiceName } from './service-label.mjs';
import { createLazyWorkspace } from './lazy-workspace.mjs';
import {
  registerContext,
  cartMatchesContext,
  contextLineMatches,
  findContextCart,
  assertCartContext,
  currentContextPayment,
  populateContextSources,
} from './register-context-core.mjs';
import { calculateSplitTender } from './register-split-tender-core.mjs';
import { icon } from './counter-icons.mjs';
import {
  loadCatalogVisuals,
  getCachedCatalogVisuals,
  renderItemVisualInto,
  renderCategoryVisualInto,
} from './catalog-visuals-ui.mjs';
import {
  parseDiscountPercent,
  previewLineDiscount,
  isDiscountableLine as coreDiscountableLine,
} from './register-discount-core.mjs';
import {
  REGISTER_FAVORITES_LIMIT,
  registerFavoritesKey,
  readRegisterFavorites,
  saveRegisterFavorites,
  favoriteCatalogItems,
  toggleRegisterFavorite,
} from './register-favorites-core.mjs';
import {
  REGISTER_SCAN_LIMIT,
  scanQueueBinding,
  createScanQueue,
  scanQueueCounts,
  acceptScan,
  savedScan,
  queuedScansBlockPayment,
  scanContextMatches,
  scanRecoveryState,
} from './register-scan-core.mjs';
import { createCashDenominationCalculator } from './cash-denominations-ui.mjs';
import { cashCountInputText } from './cash-denominations-core.mjs';
import { privateViewIdentity } from './private-view-scope.mjs';
import { activeCardPayment, CARD_TERMINALS, createRegisterCardPayments } from './register-card-payments.mjs';
import { appendCardOptions, showCardSending } from './register-square-terminal-ui.mjs';

const $ = id => document.getElementById(id);
const el = (tag, text, css) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (css) n.className = css;
  return n;
};
const action = (label, callback, css = 'secondary-button', accessibleLabel, focusKey) => {
  const n = el('button', label, css);
  n.type = 'button';
  if (accessibleLabel) n.setAttribute('aria-label', accessibleLabel);
  if (focusKey) n.dataset.registerFocus = focusKey;
  n.addEventListener('click', callback);
  return n;
};
const input = (label, id, { type = 'text', value = '', placeholder = '', max = 150 } = {}) => {
  const wrap = el('label', label),
    field = el('input');
  field.id = id;
  field.type = type;
  field.value = value;
  field.placeholder = placeholder;
  field.maxLength = max;
  field.autocomplete = 'off';
  if (type === 'text') field.inputMode = 'text';
  wrap.append(field);
  return { wrap, field };
};
const requestId = () => crypto.randomUUID();
let retailInventory, pendingInventoryUnlock;
let initialized = false,
  dialog,
  content,
  message,
  paymentRecovery,
  state = null,
  cart = null,
  receipt = null,
  busy = false,
  paidCallback = null,
  paidCallbackContext = null,
  pendingContext = null,
  displayChannel = null,
  manualSale = null,
  pendingPayment = null,
  pendingRefund = null,
  pendingTill = null,
  pendingResume = null,
  staffAccess = null,
  managerTimer = null,
  currentView = 'sale',
  lastView = null;
let redirectInitialSetup;
let productCategory = '',
  refreshSaleProducts = null,
  refreshSaleReview = null,
  sharedCatalogPending = false,
  sharedCatalogSequence = 0;
let activeCashCalculator = null;
let productBrowse = { key: '', limit: 36, scroll: 0, columnScroll: 0 };
const cartListViews = new Map();
function cartListAnchor(list) {
  const box = list.getBoundingClientRect(),
    row = [...list.querySelectorAll('[data-cart-line-id]')].find(
      node => node.getBoundingClientRect().bottom > box.top + 1
    );
  return row ? { id: row.dataset.cartLineId, offset: row.getBoundingClientRect().top - box.top } : null;
}
function rememberCartListView() {
  const list = content?.querySelector('.register-lines[data-cart-id]');
  if (!list || !list.getClientRects().length) return;
  const id = list.dataset.cartId,
    previous = cartListViews.get(id);
  if (previous) {
    previous.scroll = list.scrollTop;
    previous.anchor = cartListAnchor(list);
    cartListViews.delete(id);
    cartListViews.set(id, previous);
  }
  while (cartListViews.size > 40) cartListViews.delete(cartListViews.keys().next().value);
}
const favoritePreferences = new Map();
function stationFavorites() {
  const stationId = state?.station?.id,
    key = registerFavoritesKey(stationId) || 'current-window';
  if (!favoritePreferences.has(key)) {
    let storage;
    try {
      storage = localStorage;
    } catch {}
    const itemIds = readRegisterFavorites(storage, stationId);
    favoritePreferences.set(key, {
      stationId,
      itemIds,
      view: itemIds.length ? 'favorites' : 'all',
      saved: true,
    });
  }
  return favoritePreferences.get(key);
}
function keepStationFavorites(preferences, itemIds) {
  preferences.itemIds = itemIds;
  let storage;
  try {
    storage = localStorage;
  } catch {}
  preferences.saved = saveRegisterFavorites(storage, preferences.stationId, itemIds);
}
const ACTIVE_CART_KEY = 'shipsimple-active-register-cart-v1';
let preferredCartId = null;
const saleEntryDrafts = new Map();
let suspendedRegister = null;
const scanQueues = new Map(),
  SCAN_STORAGE = 'shipsimple-register-scans-v1';
let scanDrainScheduled = false,
  refreshScanStatus = null,
  prefixScan = null;
try {
  const stored = JSON.parse(sessionStorage.getItem(SCAN_STORAGE) || '[]');
  for (const [id, queue] of stored.slice(0, 20)) {
    if (
      typeof id !== 'string' ||
      queue?.version !== 1 ||
      !Array.isArray(queue.entries) ||
      queue.entries.length > REGISTER_SCAN_LIMIT
    )
      continue;
    for (const entry of queue.entries)
      if (entry.status === 'saving') {
        entry.status = entry.payload ? 'uncertain' : 'pending';
        entry.error = entry.payload ? 'This scan needs a saved-sale check.' : null;
      }
    scanQueues.set(id, queue);
  }
} catch {}
function keepScans() {
  try {
    sessionStorage.setItem(SCAN_STORAGE, JSON.stringify([...scanQueues].filter(([, q]) => q.entries.length)));
  } catch {
    notice(
      'Keep this window open until the waiting scans are saved. This browser could not keep a recovery copy.',
      true
    );
  }
}
function currentScanBinding() {
  const person = staffContext()?.current;
  return scanQueueBinding({
    cartId: cart?.id,
    stationId: state?.station?.id,
    staffId: person?.id || registerStaffBinding(),
    signInKey: registerStaffBinding(),
  });
}
function currentScanQueue(create = false) {
  if (!cart?.id) return null;
  let queue = scanQueues.get(cart.id);
  if (create && queue && !queue.entries.length && !scanContextMatches(queue, currentScanBinding()))
    queue = null;
  if (!queue && create) {
    if ([...scanQueues.values()].filter(q => q.entries.length).length >= 20)
      throw Error('Finish the waiting scans in earlier sales before scanning into another sale.');
    queue = createScanQueue(currentScanBinding());
    queue.staffId = staffContext()?.current?.id || registerStaffBinding();
    queue.staffName = staffContext()?.current?.name || 'the original employee';
    queue.stationId = state?.station?.id;
    scanQueues.set(cart.id, queue);
    if (scanQueues.size > 40)
      for (const [id, saved] of scanQueues)
        if (id !== cart.id && !saved.entries.length) {
          scanQueues.delete(id);
          if (scanQueues.size <= 40) break;
        }
  }
  return queue;
}
function scanStopReason(queue = currentScanQueue()) {
  if (!queue) return null;
  if (cardPayments.locked(cart)) return 'Finish checking the card payment before adding items.';
  if (!scanContextMatches(queue, currentScanBinding()))
    return 'Waiting scans belong to ' + queue.staffName + '. That employee can sign in and resume them.';
  if (document.body.dataset.hubOffline === 'true' || !navigator.onLine)
    return 'Connection lost. Keep this sale open. Waiting scans are kept here.';
  if (!paymentViewCurrent(registerStaffBinding()) || currentView !== 'sale')
    return 'Scanning is paused. Open this sale and sign in to continue.';
  if (cart.status !== 'open' || cart.stationId !== queue.stationId || state?.station?.id !== queue.stationId)
    return 'This sale moved or closed. Waiting scans stay at this register for review.';
  if (cart.needsReview || cart.reviewRequired)
    return 'Review current prices before saving the waiting scans.';
  if (queue.pause) return queue.pause;
  if (queue.entries.some(e => ['uncertain', 'failed'].includes(e.status)))
    return 'Check the waiting scans below before taking payment.';
  return null;
}
function scanPaymentGuard() {
  const queue = currentScanQueue();
  if (!queuedScansBlockPayment(queue)) return true;
  notice('Finish or review the waiting scans before taking payment.', true);
  $('register-scan-status')?.focus();
  return false;
}
// A text-field Enter must never submit a money action. A focused payment
// button still accepts mouse, Space and Enter through its normal click event.
function deliberateForm(form, button, callback) {
  button.type = 'button';
  button.dataset.deliberateAction = 'true';
  const binding = registerStaffBinding();
  form.addEventListener('keydown', event => {
    if (event.key === 'Enter' && event.target?.matches('input,select')) {
      event.preventDefault();
      notice('Check the amount, then choose “' + button.textContent + '”.');
    }
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    notice('Check the amount, then choose “' + button.textContent + '”.');
  });
  button.addEventListener('click', event => {
    event.preventDefault();
    if (busy || !form.isConnected || !paymentViewCurrent(binding)) return;
    callback(event);
  });
}
function acceptBarcode(barcode) {
  barcode = String(barcode || '').trim();
  if (!barcode) return false;
  let queue;
  try {
    queue = currentScanQueue(true);
  } catch (error) {
    notice(error.message, true);
    return false;
  }
  const stop = scanStopReason(queue);
  if (stop) {
    notice(stop, true);
    refreshScanStatus?.();
    return false;
  }
  const resolved = resolveCatalogIdentifier(state.catalog, barcode),
    item = resolved.status === 'matched' ? resolved : null,
    accepted = acceptScan(queue, {
      requestId: requestId(),
      barcode,
      itemId: item?.itemId,
      name: item?.name,
      unitsPerScan: item?.unitsPerScan,
      scan: item?.resolutionFingerprint
        ? {
            code: barcode,
            unitsPerScan: item.unitsPerScan,
            resolutionFingerprint: item.resolutionFingerprint,
          }
        : null,
    });
  if (accepted.entry && resolved.status !== 'matched') accepted.entry.error = resolved.message;
  if (!accepted.accepted) {
    notice(
      'The waiting list is full (' +
        REGISTER_SCAN_LIMIT +
        ' scans). Stop scanning until it clears. This barcode was not accepted: ' +
        barcode,
      true
    );
    refreshScanStatus?.();
    keepScans();
    return false;
  }
  keepScans();
  refreshScanStatus?.();
  scheduleScanDrain();
  return true;
}
function scheduleScanDrain() {
  if (scanDrainScheduled) return;
  scanDrainScheduled = true;
  queueMicrotask(() => {
    scanDrainScheduled = false;
    if (!busy) void drainScanQueue();
  });
}
async function drainScanQueue() {
  const queue = currentScanQueue(),
    entry = queue?.entries.find(value => value.status === 'pending');
  if (!entry || scanStopReason(queue)) return;
  const cartId = cart.id,
    binding = currentScanBinding();
  entry.status = 'saving';
  keepScans();
  refreshScanStatus?.();
  await run(async () => {
    let sent = false;
    try {
      // A delayed earlier reply cannot establish current ownership. Check the
      // canonical cart again before running the next accepted input.
      const latest = await api('/api/register/carts/' + encodeURIComponent(cartId), undefined, 'GET');
      if (
        cart?.id !== cartId ||
        binding !== currentScanBinding() ||
        !paymentViewCurrent(registerStaffBinding()) ||
        currentView !== 'sale'
      ) {
        entry.status = 'pending';
        keepScans();
        return;
      }
      if (latest.status !== 'open' || latest.stationId !== queue.stationId) {
        entry.status = 'pending';
        queue.pause = 'This sale moved or closed. Check its current location before continuing.';
        keepScans();
        return;
      }
      cart = latest;
      if (cart.needsReview || cart.reviewRequired) {
        entry.status = 'pending';
        keepScans();
        renderSale();
        publishDisplay();
        return;
      }
      entry.payload = {
        expectedRevision: cart.revision,
        requestId: entry.requestId,
        itemId: entry.itemId,
        quantity: entry.unitsPerScan || 1,
        ...(entry.scan ? { scan: entry.scan } : {}),
      };
      sent = true;
      keepScans();
      const result = await api('/api/register/carts/' + encodeURIComponent(cartId) + '/lines', entry.payload),
        fresh = result.cart || result;
      savedScan(queue, entry, fresh);
      keepScans();
      if (
        cart?.id === cartId &&
        binding === currentScanBinding() &&
        paymentViewCurrent(registerStaffBinding()) &&
        currentView === 'sale'
      ) {
        const typed = $('register-search')?.value || '';
        cart = fresh;
        renderSale();
        const field = $('register-search');
        if (field) {
          field.value = typed;
          field.dispatchEvent(new Event('input', { bubbles: true }));
          field.focus({ preventScroll: true });
        }
        publishDisplay();
      }
    } catch (error) {
      entry.status = !sent
        ? 'pending'
        : error.status >= 400 && error.status < 500 && error.code !== 'REGISTER_REQUEST_CONFLICT'
          ? 'failed'
          : 'uncertain';
      entry.error =
        entry.status === 'uncertain'
          ? 'The reply was interrupted. Check whether this scan saved before retrying.'
          : error.message;
      if (!sent) queue.pause = 'The sale could not be checked. Restore the connection and check again.';
      keepScans();
      refreshScanStatus?.();
      stationRecovery(error);
      if (entry.status === 'uncertain') await checkScanAcknowledgements(queue, cartId);
    }
  });
  refreshScanStatus?.();
  scheduleScanDrain();
}
async function checkScanAcknowledgements(queue = currentScanQueue(), cartId = cart?.id) {
  if (!queue || !cartId) return;
  try {
    const fresh = await api('/api/register/carts/' + encodeURIComponent(cartId), undefined, 'GET');
    for (const entry of [...queue.entries])
      if (entry.payload && ['saving', 'uncertain'].includes(entry.status)) {
        if (scanRecoveryState(entry, fresh) === 'saved') savedScan(queue, entry, fresh);
        else entry.checked = true;
      }
    if (fresh.status !== 'open') {
      queue.closed = true;
      queue.pause =
        'This sale is already closed. Waiting scans are kept here for review; they cannot be added to a closed sale.';
      keepScans();
      refreshScanStatus?.();
      return fresh;
    }
    if (fresh.stationId === queue.stationId) queue.pause = null;
    keepScans();
    if (
      cart?.id === cartId &&
      scanContextMatches(queue, currentScanBinding()) &&
      paymentViewCurrent(registerStaffBinding())
    ) {
      cart = fresh;
      renderSale();
      publishDisplay();
    }
    return fresh;
  } catch (error) {
    queue.pause =
      error.code === 'REGISTER_CART_OTHER_STATION'
        ? 'This sale moved. Review the waiting scans at the original register.'
        : 'Saved scans could not be checked. Restore the connection, then check again.';
    keepScans();
    refreshScanStatus?.();
    return null;
  }
}
function scanQueuePanel() {
  const box = el('section', undefined, 'register-scan-panel'),
    status = el('p', undefined, 'register-scan-status'),
    detail = el('div', undefined, 'register-scan-detail');
  box.id = 'register-scan-queue';
  status.id = 'register-scan-status';
  status.tabIndex = -1;
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  box.append(status, detail);
  const options = el('details', undefined, 'register-scanner-options'),
    profile = el('label', undefined, 'checkbox-label'),
    enabled = el('input');
  enabled.type = 'checkbox';
  enabled.id = 'register-scanner-prefix';
  const profileKey = 'shipsimple-scanner-f9-' + (state?.station?.id || 'local');
  try {
    enabled.checked = localStorage.getItem(profileKey) === 'true';
  } catch {}
  profile.append(enabled, el('span', 'My scanner sends F9 before each barcode'));
  options.append(
    el('summary', 'Scanner options'),
    profile,
    el(
      'p',
      'Usually you can scan straight into the barcode box. Only turn this on if your scanner is set to send F9 first. It then works anywhere in this sale.',
      'field-hint'
    )
  );
  enabled.addEventListener('change', () => {
    prefixScan = null;
    try {
      localStorage.setItem(profileKey, String(enabled.checked));
    } catch {}
  });
  box.append(options);
  refreshScanStatus = () => {
    if (!box.isConnected && content?.contains(box) === false) return;
    const queue = currentScanQueue(),
      counts = scanQueueCounts(queue),
      stop = queue && scanStopReason(queue),
      ready = !!queue && !queue.entries.length && !stop && !counts.rejected && !queue.removed;
    status.textContent = ready
      ? `${counts.saved} saved · Ready for the next item`
      : queue
        ? `${counts.saved} saved · ${counts.pending} waiting · ${counts.failed} need help · ${counts.accepted} accepted${counts.rejected ? ' · ' + counts.rejected + ' not accepted' : ''}${queue.removed ? ' · ' + queue.removed + ' removed' : ''}`
        : 'Ready to scan';
    box.dataset.waiting = String(!!queue?.entries.length);
    detail.replaceChildren();
    if (queue?.lastSaved && !queue.entries.length)
      detail.append(el('p', 'Last scan saved: ' + queue.lastSaved.name, 'register-scan-confirmation'));
    if (!queue?.entries.length) return;
    if (stop) detail.append(el('p', stop, 'register-scan-warning'));
    const samePerson = queue.staffId === (staffContext()?.current?.id || registerStaffBinding()),
      sameStation = queue.stationId === state?.station?.id && cart?.stationId === queue.stationId;
    if (!scanContextMatches(queue, currentScanBinding()) && samePerson && sameStation) {
      const resume = action(
        'Resume my waiting scans',
        () =>
          run(async () => {
            const binding = currentScanBinding();
            if (queue.staffId !== (staffContext()?.current?.id || registerStaffBinding())) return;
            const fresh = await checkScanAcknowledgements(queue, cart.id);
            if (
              !fresh ||
              fresh.status !== 'open' ||
              fresh.stationId !== queue.stationId ||
              binding !== currentScanBinding() ||
              !paymentViewCurrent(registerStaffBinding()) ||
              queue.staffId !== (staffContext()?.current?.id || registerStaffBinding())
            )
              return;
            queue.binding = binding;
            queue.pause = null;
            keepScans();
            renderSale();
            scheduleScanDrain();
          }),
        'secondary-button'
      );
      resume.id = 'register-resume-scans';
      detail.append(resume);
    }
    if (
      queue.pause &&
      !queue.closed &&
      samePerson &&
      sameStation &&
      scanContextMatches(queue, currentScanBinding())
    )
      detail.append(
        action('Check connection and continue', () =>
          run(async () => {
            const fresh = await checkScanAcknowledgements(queue, cart.id);
            if (fresh?.status === 'open' && fresh.stationId === queue.stationId) {
              queue.pause = null;
              keepScans();
              renderSale();
              scheduleScanDrain();
            }
          })
        )
      );
    if (queue.entries.some(entry => entry.status === 'uncertain')) {
      const check = action('Check saved scans', () => run(() => checkScanAcknowledgements(queue, cart.id)));
      check.id = 'register-check-scans';
      detail.append(check);
    }
    const list = el('ul', undefined, 'register-scan-list');
    for (const entry of queue.entries.slice(0, 8)) {
      const row = el('li'),
        copy = el('div');
      copy.append(
        el('strong', entry.name),
        el(
          'small',
          entry.status === 'saving'
            ? 'Saving this scan…'
            : entry.status === 'pending'
              ? 'Waiting to save'
              : entry.error || 'Needs checking'
        )
      );
      row.dataset.scanRequest = entry.requestId;
      row.dataset.scanStatus = entry.status;
      row.append(copy);
      if (
        entry.status === 'uncertain' &&
        !queue.closed &&
        entry.checked &&
        samePerson &&
        sameStation &&
        scanContextMatches(queue, currentScanBinding())
      )
        row.append(
          action(
            'Try this scan again',
            () =>
              run(async () => {
                const binding = currentScanBinding(),
                  fresh = await checkScanAcknowledgements(queue, cart.id);
                if (
                  !fresh ||
                  fresh.status !== 'open' ||
                  fresh.stationId !== queue.stationId ||
                  !queue.entries.includes(entry) ||
                  !paymentViewCurrent(registerStaffBinding()) ||
                  binding !== currentScanBinding() ||
                  !scanContextMatches(queue, binding)
                )
                  return;
                entry.status = 'saving';
                keepScans();
                try {
                  const result = await api(
                      '/api/register/carts/' + encodeURIComponent(cart.id) + '/lines',
                      entry.payload
                    ),
                    saved = result.cart || result;
                  savedScan(queue, entry, saved);
                  if (binding === currentScanBinding()) {
                    cart = saved;
                    renderSale();
                    publishDisplay();
                  }
                } catch (error) {
                  entry.status =
                    error.status >= 400 && error.status < 500 && error.code !== 'REGISTER_REQUEST_CONFLICT'
                      ? 'failed'
                      : 'uncertain';
                  entry.error = error.message;
                }
                keepScans();
                refreshScanStatus?.();
              }),
            'secondary-button'
          )
        );
      if (['pending', 'failed'].includes(entry.status))
        row.append(
          action(
            'Remove this scan',
            () => {
              queue.entries = queue.entries.filter(value => value !== entry);
              queue.removed = (queue.removed || 0) + 1;
              keepScans();
              refreshScanStatus?.();
              scheduleScanDrain();
            },
            'text-button'
          )
        );
      list.append(row);
    }
    detail.append(list);
    if (queue.entries.length > 8)
      detail.append(
        el('p', `${queue.entries.length - 8} more scans are kept in the waiting list.`, 'field-hint')
      );
    detail.append(
      el(
        'p',
        'Waiting scans must be saved or removed before payment. Removing one here does not remove a saved item.',
        'field-hint'
      )
    );
  };
  queueMicrotask(() => {
    refreshScanStatus?.();
    scheduleScanDrain();
  });
  return box;
}
let discountDraft = null,
  pendingDiscount = null,
  pendingDiscountUnlock;
const saleEntryFields = [
  'register-search',
  'register-cash-received',
  'register-check-number',
  'register-split-check',
  'register-split-reference',
  'register-split-cash',
  'register-service-name',
  'register-service-price',
];
const saleEntryBinding = value =>
  JSON.stringify([
    value.stationId || null,
    (value.transfers || [])
      .filter(transfer => transfer.fromStationId !== transfer.stationId)
      .map(transfer => transfer.requestId),
    (value.lines || []).map(line => [
      line.id,
      line.itemId,
      line.quantity,
      line.unitPriceCents,
      line.subtotalCents,
    ]),
    value.totalCents,
    value.taxCents,
  ]);
function captureSaleEntry() {
  if (!dialog?.open || !content?.getClientRects().length) return;
  rememberCartListView();
  if (currentView !== 'sale' || !cart || !content?.querySelector('.register-sale-workspace')) return;
  const binding = saleEntryBinding(cart),
    previous = saleEntryDrafts.get(cart.id),
    kept = previous?.binding === binding ? previous : null;
  saleEntryDrafts.delete(cart.id);
  saleEntryDrafts.set(cart.id, {
    cartId: cart.id,
    revision: cart.revision,
    binding,
    values: {
      ...kept?.values,
      ...Object.fromEntries(
        saleEntryFields.flatMap(id => ($(id) && content.contains($(id)) ? [[id, $(id).value]] : []))
      ),
    },
    details: ['register-service-name', 'register-check-number', 'register-split-check'].map(id => ({
      id,
      open: $(id)
        ? $(id).closest('details')?.open === true
        : kept?.details.find(saved => saved.id === id)?.open === true,
    })),
    focus: saleEntryFields.includes(document.activeElement?.id) ? document.activeElement.id : null,
    scroll: dialog.scrollTop,
    paneScrolls: Object.fromEntries(
      ['.register-checkout', '.register-add-column'].map(selector => [
        selector,
        content.querySelector(selector)?.scrollTop || 0,
      ])
    ),
  });
  while (saleEntryDrafts.size > 40) saleEntryDrafts.delete(saleEntryDrafts.keys().next().value);
}
function restoreSaleEntry() {
  const draft = saleEntryDrafts.get(cart?.id);
  if (!draft) return;
  if (draft.binding !== saleEntryBinding(cart)) {
    saleEntryDrafts.delete(cart.id);
    return;
  }
  for (const [id, value] of Object.entries(draft.values)) {
    const field = $(id);
    if (field && content.contains(field)) field.value = value;
  }
  for (const saved of draft.details) {
    const details = $(saved.id)?.closest('details');
    if (details) details.open = saved.open;
  }
  for (const id of Object.keys(draft.values)) $(id)?.dispatchEvent(new Event('input', { bubbles: true }));
  dialog.scrollTop = draft.scroll;
  for (const [selector, scroll] of Object.entries(draft.paneScrolls || {})) {
    const pane = content.querySelector(selector);
    if (pane) pane.scrollTop = scroll;
  }
  if (draft.focus && dialog.open) $(draft.focus)?.focus({ preventScroll: true });
}
export function setRegisterCartPreference(reader) {
  preferredCartId = typeof reader === 'function' ? reader : null;
}
function rememberCart(value) {
  try {
    if (value) sessionStorage.setItem(ACTIVE_CART_KEY, value);
    else sessionStorage.removeItem(ACTIVE_CART_KEY);
  } catch {}
}
function rememberedCart() {
  try {
    const value = sessionStorage.getItem(ACTIVE_CART_KEY);
    return /^[a-f0-9-]{36}$/i.test(value || '') ? value : null;
  } catch {
    return null;
  }
}
const categories = {
  products: 'Products',
  packing: 'Packing',
  postage: 'Shipping',
  services: 'Other services',
};
const money = value => formatMoney(Number.isSafeInteger(value) ? value : 0);
function itemName(line) {
  if (line.kind !== 'shipping') return line.name;
  const original = /^(FEDEX|UPS|DHL|USPS)\s+(.+)$/i.exec(String(line.name || '')),
    carrier =
      { fedex: 'FedEx', ups: 'UPS', dhl: 'DHL', usps: 'USPS' }[
        line.shipping?.carrier || original?.[1].toLowerCase()
      ] || '',
    service = displayServiceName(line.shipping?.serviceName || original?.[2] || line.name);
  return (
    (carrier && !service.toLowerCase().startsWith(carrier.toLowerCase()) ? carrier + ' ' : '') +
    service +
    (line.shipping?.manual ? ' · carrier website' : '')
  );
}
const staffContext = () => staffAccess || getContext().state?.staff;
const isManager = () => {
  const m = getContext().state?.manager,
    staff = staffContext(),
    expired =
      staff?.current && Number.isFinite(staff.current.expiresAt) && staff.current.expiresAt <= Date.now();
  return (
    m?.unlocked === true &&
    (!m.expiresAt || Date.now() < m.expiresAt) &&
    staff?.ownerUnlocked !== false &&
    !expired
  );
};
function registerStaffBinding() {
  const staff = staffContext(),
    person = staff?.current;
  if (
    staff?.signInRequired ||
    (person && Number.isFinite(person.expiresAt) && person.expiresAt <= Date.now())
  )
    return null;
  return person
    ? JSON.stringify([person.id, person.signInKey || person.signedInAt || null])
    : isManager()
      ? 'owner'
      : staff?.enabled !== true
        ? 'staff-off'
        : null;
}
const paymentViewCurrent = binding =>
  binding !== null &&
  binding === registerStaffBinding() &&
  dialog.open &&
  document.body.dataset.staffEntryRequired !== 'true';
function cashCalculatorScope() {
  const connected = getContext().state,
    physical = connected?.station || connected?.register?.station || {},
    logical = state?.station || {};
  return JSON.stringify([
    privateViewIdentity(connected ? { ...connected, staff: staffContext() } : null),
    staffContext()?.ownerUnlocked ?? null,
    physical.deviceGeneration ?? null,
    logical.id ?? logical.stationId ?? null,
    logical.deviceId ?? null,
    logical.authGeneration ?? null,
    logical.deviceGeneration ?? null,
  ]);
}
function deferPaidReceipt(record) {
  saleEntryDrafts.delete(record.cartId);
  cart = null;
  receipt = record;
  pendingPayment = null;
  paidCallback = null;
  paidCallbackContext = null;
  pendingContext = null;
  currentView = 'payment-saved';
  suspendedRegister = { saleId: record.id || record.saleId };
  content.replaceChildren(empty('Payment is saved. Sign in to view the receipt.'));
  if (dialog.open) dialog.close();
  setTimeout(() => {
    if (
      !busy &&
      registerStaffBinding() !== null &&
      document.body.dataset.staffEntryRequired !== 'true' &&
      !document.querySelector('dialog[open]')
    ) {
      const options = suspendedRegister;
      if (options?.saleId === (record.id || record.saleId)) {
        suspendedRegister = null;
        void openRegister(options);
      }
    }
  }, 0);
}
function hasFinancialPermission(permission) {
  const staff = staffContext();
  if (isManager() && !staff?.permissionPolicy) return true;
  const key = !staff?.permissionPolicy && permission === 'discounts' ? 'catalog' : permission;
  return (
    staff?.enabled === true &&
    Number.isFinite(staff.current?.expiresAt) &&
    staff.current.expiresAt > Date.now() &&
    staff.permissions?.includes(key)
  );
}
function expireManagerView() {
  activeCashCalculator?.refresh();
  if (
    discountDraft &&
    (discountDraft.binding !== discountSessionKey() || !hasFinancialPermission('discounts'))
  )
    discountDraft = null;
  updateRegisterSession();
  if (!isManager() && state?.catalog) {
    state.catalog.items = state.catalog.items.map(({ unitCostCents, ...item }) => item);
    delete state.catalog.fingerprint;
  }
  const blocked =
    (currentView === 'settings' && !isManager()) ||
    (currentView === 'reports' && !hasFinancialPermission('reports')) ||
    (currentView === 'till' && !hasFinancialPermission('cash_management'));
  if (blocked) {
    content.replaceChildren(
      empty('Access is locked. Sign in as a supervisor, or unlock Store setup if owner access is required.'),
      action('Back to sale', () => run(returnToCurrentSale), 'primary-button')
    );
    notice('Access ended. Your saved sales and settings are unchanged.');
  } else if (currentView === 'receipt' && receipt) renderReceipt(receipt);
  else if (currentView === 'sale' && cart) renderSale();
}
function armManagerExpiry() {
  clearTimeout(managerTimer);
  const now = Date.now(),
    deadlines = [getContext().state?.manager?.expiresAt, staffContext()?.current?.expiresAt].filter(
      value => Number.isFinite(value) && value > now
    );
  if (deadlines.length)
    managerTimer = setTimeout(
      () => {
        expireManagerView();
        armManagerExpiry();
      },
      Math.min(Math.min(...deadlines) - now, 2147483647)
    );
}

function notice(text, error = false) {
  message.textContent = text || '';
  message.hidden = !text;
  message.classList.toggle('register-error', error);
  if (paymentRecovery) paymentRecovery.hidden = !pendingPayment?.ambiguous;
}
function clearClosedRegisterView() {
  cardPayments.pause();
  activeCashCalculator?.dispose();
  activeCashCalculator = null;
  discountDraft = null;
  pendingDiscountUnlock?.();
  clearReceiptPaper();
}
function showRegisterDialog() {
  if (dialog.open) return;
  document.body.append(dialog);
  dialog.showModal();
}
async function run(work) {
  if (busy) return;
  const focusKey = document.activeElement?.dataset?.registerFocus,
    previousView = currentView,
    scroll = dialog.scrollTop;
  busy = true;
  dialog.setAttribute('aria-busy', 'true');
  dialog.querySelectorAll('button').forEach(b => {
    b.dataset.wasDisabled = String(b.disabled);
    b.disabled = true;
  });
  notice('Please wait…');
  try {
    await work();
    notice('');
  } catch (error) {
    notice(
      error.message ||
        'The register could not confirm that action. Check saved sales before trying a payment again.',
      true
    );
    stationRecovery(error);
  } finally {
    busy = false;
    dialog.removeAttribute('aria-busy');
    dialog.querySelectorAll('button').forEach(b => {
      if (b.dataset.wasDisabled !== undefined) {
        b.disabled = b.dataset.wasDisabled === 'true';
        delete b.dataset.wasDisabled;
      }
    });
    activeCashCalculator?.refresh();
    if (focusKey && dialog.open && previousView === currentView) {
      const target =
        [...content.querySelectorAll('[data-register-focus]')].find(
          n => n.dataset.registerFocus === focusKey
        ) || $('register-search');
      if (target && !target.disabled) target.focus({ preventScroll: true });
      dialog.scrollTop = scroll;
    }
    if (sharedCatalogPending) queueMicrotask(refreshSharedCatalog);
    scheduleScanDrain();
  }
}
async function refreshSharedCatalog() {
  if (!dialog?.open || currentView !== 'sale' || !cart || cart.status !== 'open') {
    sharedCatalogPending = false;
    return;
  }
  if (busy) {
    sharedCatalogPending = true;
    return;
  }
  sharedCatalogPending = false;
  const { id, revision } = cart;
  const hasLines = cart.lines?.length > 0,
    seq = ++sharedCatalogSequence;
  const view = cardPayments.capture();
  try {
    const [fresh, , review] = await Promise.all([
      api('/api/register/catalog', undefined, 'GET'),
      loadCatalogVisuals(api, { force: true }),
      hasLines
        ? api('/api/register/carts/' + encodeURIComponent(id), undefined, 'GET')
        : Promise.resolve(null),
    ]);
    if (seq !== sharedCatalogSequence || !view.current()) return;
    if (busy || cart.revision !== revision) {
      sharedCatalogPending = true;
      if (!busy) queueMicrotask(refreshSharedCatalog);
      return;
    }
    state.catalog = fresh;
    const cardUpdate = review && view.refresh(review);
    if (cardUpdate) {
      await cardUpdate;
      return;
    }
    refreshSaleProducts?.();
    if (review) refreshSaleReview?.(review);
  } catch (error) {
    if (error.code === 'REGISTER_CART_OTHER_STATION' && view.current()) {
      stationRecovery(error);
      publishDisplay();
    }
    // Payment always rechecks canonical ownership and stock.
  }
}
function stationRecovery(error) {
  if (error.code !== 'REGISTER_CART_OTHER_STATION' || !/^[a-f0-9-]{36}$/i.test(error.cartId || '')) return;
  const scans = scanQueues.get(error.cartId);
  if (scans?.entries.length) {
    scans.pause = 'This sale moved. Waiting scans have not been sent to the other register.';
    keepScans();
  }
  const box = surface(
    error.stationId
      ? 'This sale is at ' + (error.stationName || 'the other register')
      : 'Bring this earlier sale to this register'
  );
  box.append(
    el(
      'p',
      error.stationId
        ? 'This register has stopped editing that sale. Open unfinished sales to continue it here, or let the cashier finish at the other register.'
        : 'This sale was saved before register setup. Its items and amount are kept.'
    )
  );
  if (scans?.entries.length)
    box.append(
      el(
        'p',
        'This register still holds ' +
          scans.entries.length +
          ' waiting scans. They will not be added at the other register automatically.',
        'register-scan-warning'
      ),
      scanQueuePanel()
    );
  box.append(
    action('Open unfinished sales', () => run(showDrafts), 'primary-button'),
    action('Start a separate new sale', () => run(nextSale))
  );
  currentView = 'moved';
  showContent(box);
}
function surface(title) {
  const box = el('section', undefined, 'register-surface');
  if (title) box.append(el('h3', title));
  return box;
}
async function load() {
  const [nextState] = await Promise.all([
    api('/api/register/state', undefined, 'GET'),
    loadCatalogVisuals(api, { force: true }),
  ]);
  state = nextState;
  if ($('register-title'))
    $('register-title').textContent = state.station?.name ? 'Register · ' + state.station.name : 'Register';
  updateRegisterSession();
  return state;
}
function updateRegisterSession() {
  const session = $('register-session-context');
  if (!session) return;
  const staff = staffContext(),
    current = staff?.current,
    active = current && (!Number.isFinite(current.expiresAt) || current.expiresAt > Date.now()),
    name = active
      ? current.name
      : isManager()
        ? 'Owner access'
        : staff?.enabled
          ? 'Sign in required'
          : 'Staff sign-in is off';
  const employee = el('div', undefined, 'register-session-cell'),
    drawer = el('div', undefined, 'register-session-cell');
  employee.append(el('span', 'Employee'), el('strong', name));
  drawer.append(
    el('span', 'Cash drawer shift'),
    el('strong', state?.till?.open ? 'Open on this register' : 'Starting count needed')
  );
  session.replaceChildren(employee, drawer);
  session.dataset.signedIn = String(!!active || isManager());
  const record =
    currentView === 'sale'
      ? cart
      : currentView === 'receipt' && receipt?.payment?.status === 'paid'
        ? receipt
        : null;
  if (Number.isSafeInteger(record?.totalCents)) {
    const total = el('div', undefined, 'register-session-cell register-session-total'),
      review = currentView === 'sale' && (cart.needsReview || cart.reviewRequired);
    total.id = 'register-header-total';
    total.dataset.needsReview = String(!!review);
    total.append(
      el(
        'span',
        review ? 'Sale total · review needed' : currentView === 'receipt' ? 'Paid total' : 'Sale total'
      ),
      el('strong', money(record.totalCents))
    );
    session.append(total);
  }
}
function publishDisplay() {
  const record = currentView === 'moved' ? null : receipt || cart;
  const activeId = getActiveRegisterCartId();
  document.dispatchEvent(
    new CustomEvent('shipsimple:register-view', {
      detail: {
        cartId: activeId,
        paid: !activeId && receipt?.payment?.status === 'paid',
        moved: currentView === 'moved',
      },
    })
  );
  const lines = (record?.lines || []).map(line => ({
    name: itemName(line),
    quantity: line.quantity,
    subtotalCents: line.subtotalCents,
    ...(line.unitDiscountCents > 0
      ? { discountCents: Math.round(line.unitDiscountCents * line.quantity) }
      : {}),
  }));
  const totalDiscountCents = lines.reduce((sum, line) => sum + (line.discountCents || 0), 0);
  const payment = record === receipt && receipt?.payment?.status === 'paid' ? receipt.payment : null;
  displayChannel?.postMessage({
    schema: 'shipsimple-display-v1',
    businessName: getContext().state?.settings?.businessName || 'ToughShip',
    currency: 'USD',
    paid: !!payment,
    receiptNumber: record === receipt ? receipt?.receiptNumber || '' : '',
    lines,
    subtotalCents: record?.subtotalCents || 0,
    taxCents: record?.taxCents || 0,
    totalCents: record?.totalCents || 0,
    totalDiscountCents,
    ...(payment
      ? {
          paymentMethod: payment.provider || payment.tenderType || '',
          tenderedCents: Number.isSafeInteger(payment.tenderedCents) ? payment.tenderedCents : null,
          changeCents: Number.isSafeInteger(payment.changeCents) ? payment.changeCents : null,
        }
      : {}),
    sentAt: Date.now(),
  });
}
function recoverManualLink(record) {
  const selection = getManualSelection();
  if (!selection) return;
  const line = (record.lines || []).find(
    line => line.shipping?.manual && line.shipping.manualId === selection.requestId
  );
  if (!line) return;
  manualSale = {
    saleId: record.id || record.saleId,
    receiptNumber: record.receiptNumber,
    fingerprint: selection.fingerprint,
    manualId: line.shipping.manualId,
  };
  if ($('silver-ticket')) $('silver-ticket').value = record.receiptNumber || '';
  if ($('station-manual-register'))
    $('station-manual-register').textContent = `Paid receipt ${record.receiptNumber} — view receipt`;
}
function paidEvent(record) {
  recoverManualLink(record);
  const saleId = record.id || record.saleId,
    sources = (record.lines || [])
      .filter(line => line.sourceType && line.sourceId)
      .map(line => ({ sourceType: line.sourceType, sourceId: line.sourceId }));
  document.dispatchEvent(
    new CustomEvent('shipsimple:register-paid', { detail: { saleId, sources, receipt: record } })
  );
}
async function approvedFinancial(path, own, action, sourceId, lineId, payload) {
  const body = {
    ...payload,
    requestId: own.requestId,
    ...(own.approvalId ? { approvalId: own.approvalId } : {}),
  };
  try {
    return await api(path, body);
  } catch (error) {
    if (error.code !== 'REGISTER_APPROVAL_REQUIRED') throw error;
    const { approvalId: ignored, ...actionPayload } = body;
    own.approvalId = await requestActionApproval({
      api,
      getContext,
      action,
      sourceId,
      lineId,
      actionPayload,
    });
    return api(path, { ...actionPayload, approvalId: own.approvalId });
  }
}
async function saveRefund(record, payload) {
  const saleId = record.id || record.saleId,
    fingerprint = JSON.stringify({ saleId, ...payload }),
    binding = registerStaffBinding();
  if (pendingRefund && pendingRefund.fingerprint !== fingerprint)
    throw new Error('Check the earlier refund in Saved sales before changing its items or amount.');
  pendingRefund ??= { saleId, fingerprint, requestId: requestId() };
  const own = pendingRefund,
    current = () => pendingRefund === own && paymentViewCurrent(binding);
  try {
    const result = await approvedFinancial(
      `/api/register/sales/${encodeURIComponent(saleId)}/refunds`,
      own,
      'refund',
      saleId,
      null,
      payload
    );
    if (!current())
      throw Error(
        'The employee changed. The original refund must be checked in Saved sales before money is returned.'
      );
    pendingRefund = null;
    return result;
  } catch (error) {
    if (!current()) throw error;
    try {
      const response = await api(
          `/api/register/sales/${encodeURIComponent(saleId)}/refund-request/${encodeURIComponent(own.requestId)}`,
          undefined,
          'GET'
        ),
        known = response.refund;
      if (known && current()) {
        pendingRefund = null;
        return known;
      }
    } catch {}
    throw error;
  }
}
async function mutate(route, payload) {
  if (cardPayments.locked(cart)) throw Error('Finish checking the card payment before changing this sale.');
  const result = await api(`/api/register/carts/${encodeURIComponent(cart.id)}/${route}`, {
    expectedRevision: cart.revision,
    requestId: requestId(),
    ...payload,
  });
  cart = result.cart || result;
  renderSale();
  publishDisplay();
  return cart;
}
async function newCart() {
  const result = await api('/api/register/carts', { requestId: requestId() });
  cart = result.cart || result;
  rememberCart(cart.id);
  receipt = null;
  pendingPayment = null;
  const favorites = stationFavorites();
  favorites.view = favoriteCatalogItems(state?.catalog?.items, favorites.itemIds).length
    ? 'favorites'
    : 'all';
  productCategory = '';
  renderSale();
  publishDisplay();
}
async function nextSale({ returnTo } = {}) {
  if (pendingPayment)
    throw new Error('Check the earlier payment in Saved sales before starting another sale.');
  if (cardPayments.locked(cart) || cardPayments.pendingCartId)
    throw Error('Finish checking the card payment before starting another sale.');
  pendingContext = returnTo === 'returns' ? { returnTo } : null;
  paidCallback = null;
  paidCallbackContext = null;
  return newCart();
}
async function returnToCurrentSale(previousContext, current = () => true) {
  if (!current()) return;
  if (!cart) return newCart();
  const id = cart.id;
  await load();
  if (!current()) return;
  const saved = await api('/api/register/carts/' + encodeURIComponent(id), undefined, 'GET');
  if (!current()) return;
  const latest = saved.cart || saved;
  if (latest.status === 'paid' && latest.saleId) {
    const paid = await savedReceipts.read(latest.saleId);
    if (!current()) return;
    receipt = paid;
    cart = null;
    renderReceipt(paid, previousContext);
  } else {
    if (latest.status !== 'open')
      throw new Error(
        'This sale can no longer be continued. Open Unfinished sales to choose your current work.'
      );
    cart = latest;
    renderSale(previousContext);
  }
  publishDisplay();
}
async function resumeRememberedCart(options, previousContext) {
  if (cart) return false;
  const id = rememberedCart();
  if (!id) return false;
  let saved;
  try {
    saved = await api(`/api/register/carts/${encodeURIComponent(id)}`, undefined, 'GET');
  } catch (error) {
    if (error.status === 404) {
      rememberCart(null);
      return false;
    }
    if (error.code === 'REGISTER_CART_OTHER_STATION') throw error;
    throw new Error(
      'The last sale could not be checked. Open Saved sales before collecting another payment.'
    );
  }
  if (saved.status === 'open') {
    cart = saved;
    receipt = null;
    return false;
  }
  if (
    saved.status === 'paid' &&
    !options.quoteId &&
    !options.manualShipping &&
    !options.sourceId &&
    !options.sources
  ) {
    receipt =
      saved.receipt ||
      (await api(`/api/register/sales/${encodeURIComponent(saved.saleId)}/receipt`, undefined, 'GET'));
    renderReceipt(receipt, previousContext);
    publishDisplay();
    return true;
  }
  return false;
}
async function payCart(tender) {
  if (cardPayments.locked(cart))
    throw Error('Finish checking the card payment before taking another payment for this sale.');
  if (pendingContext?.sources) assertCartContext(cart, pendingContext);
  const own = { cartId: cart.id, revision: cart.revision, tender },
    fingerprint = JSON.stringify(own);
  if (pendingPayment && pendingPayment.fingerprint !== fingerprint)
    throw new Error(
      'The earlier payment needs a saved-sale check. Open Saved sales before changing the payment method or amount, or starting another payment.'
    );
  pendingPayment ??= { ...own, fingerprint, requestId: requestId() };
  try {
    const result = await api('/api/register/carts/' + encodeURIComponent(own.cartId) + '/pay', {
      expectedRevision: own.revision,
      requestId: pendingPayment.requestId,
      ...tender,
    });
    const saved = result.receipt || result;
    if (saved.payment?.status !== 'paid' || saved.cartId !== own.cartId)
      throw new Error(
        'The register could not confirm the saved payment. Check Saved sales before trying again.'
      );
    pendingPayment = null;
    return { saved, recovered: false };
  } catch (error) {
    let confirmedOpen = false;
    try {
      const latest = await api('/api/register/carts/' + encodeURIComponent(own.cartId), undefined, 'GET');
      if (latest.id === own.cartId && latest.status === 'paid' && latest.saleId) {
        const saved = await savedReceipts.read(latest.saleId);
        if (saved.cartId === own.cartId && saved.payment?.status === 'paid') {
          pendingPayment = null;
          return { saved, recovered: true };
        }
      }
      confirmedOpen = latest.id === own.cartId && latest.status === 'open';
    } catch {}
    // A rejected cash/check attempt can be corrected. An earlier uncertain reply
    // still needs a canonical open cart or paid receipt before changing its amount.
    if (
      error.status >= 400 &&
      error.status < 500 &&
      error.code !== 'REGISTER_REQUEST_CONFLICT' &&
      (!pendingPayment?.ambiguous || confirmedOpen)
    )
      pendingPayment = null;
    else if (pendingPayment) pendingPayment.ambiguous = true;
    throw error;
  }
}
function empty(text) {
  return el('p', text, 'register-empty');
}
async function checkSavedPayment() {
  const attempt = pendingPayment;
  if (!attempt) return;
  const binding = registerStaffBinding();
  const current = () => pendingPayment === attempt && paymentViewCurrent(binding);
  captureSaleEntry();
  const latest = await api('/api/register/carts/' + encodeURIComponent(attempt.cartId), undefined, 'GET');
  if (!current()) return;
  if (latest.status !== 'paid' || !latest.saleId)
    throw new Error(
      'No paid receipt is saved yet. Keep this sale open and check again before collecting any more money.'
    );
  const result = await api(
    '/api/register/sales/' + encodeURIComponent(latest.saleId) + '/receipt',
    undefined,
    'GET'
  );
  if (!current()) return;
  const saved = result.receipt || result;
  if (saved.cartId !== attempt.cartId || saved.payment?.status !== 'paid')
    throw new Error(
      'The saved payment still needs review. Keep this sale open and ask a supervisor to check it.'
    );
  // Reconcile the original receipt only. A check must never retry payment,
  // purchase postage, print, or run a paid-task continuation automatically.
  pendingPayment = null;
  saleEntryDrafts.delete(attempt.cartId);
  cart = null;
  receipt = saved;
  renderReceipt(saved);
  publishDisplay();
  paidEvent(saved);
}
function registerItemIcon(item) {
  const name = String(item.name || '').toLowerCase();
  return /tape/.test(name)
    ? 'tape'
    : /envelope|mailer/.test(name)
      ? 'envelope'
      : /stamp|postage/.test(name)
        ? 'stamp'
        : /bubble|cushion|wrap/.test(name)
          ? 'cushioning'
          : /box|carton/.test(name)
            ? 'parcel'
            : /print|copy|scan/.test(name)
              ? 'printer'
              : item.category === 'packing'
                ? 'packing'
                : item.category === 'services'
                  ? 'tools'
                  : 'store';
}
function showContent(node) {
  cardPayments.pause();
  activeCashCalculator?.dispose();
  activeCashCalculator = null;
  content.replaceChildren(node);
  dialog.dataset.registerView = currentView;
  updateRegisterSession();
  const intro = dialog.querySelector(':scope > .register-intro');
  if (intro)
    intro.textContent =
      {
        settings: 'Choose approved tax rates, payment options and receipt wording.',
        till: 'Start or count the cash in this register’s drawer.',
        drafts: 'Unfinished sales stay saved. Choose where to continue.',
        moved: 'This saved sale is now at another register.',
        receipt: 'View the saved payment and customer receipt.',
      }[currentView] || 'Add items, check the total, then take payment.';
  if (lastView !== currentView) dialog.scrollTop = 0;
  lastView = currentView;
}
function discountSavings(record) {
  return (record?.lines || []).reduce(
    (sum, line) =>
      sum +
      (Number.isSafeInteger(line.unitDiscountCents) && Number.isSafeInteger(line.quantity)
        ? line.unitDiscountCents * line.quantity
        : 0),
    0
  );
}
function summary(record) {
  const totals = el('dl', undefined, 'register-totals');
  const savings = discountSavings(record);
  function addRow(label, cents, css) {
    const row = el('div', undefined, css);
    row.append(el('dt', label), el('dd', cents < 0 ? '−' + money(-cents) : money(cents)));
    totals.append(row);
  }
  if (savings) {
    addRow('Subtotal before discounts', record.subtotalCents + savings);
    addRow('Discounts', -savings, 'register-savings');
  }
  addRow('Subtotal', record.subtotalCents);
  addRow('Tax', record.taxCents);
  addRow(
    record.payment?.status === 'paid' ? 'Total paid' : 'Customer pays',
    record.totalCents,
    'register-grand'
  );
  return totals;
}

async function notifyPaidContext(record) {
  if (!paidCallback) return;
  const callback = paidCallback,
    options = paidCallbackContext,
    viewContext = pendingContext,
    binding = registerStaffBinding();
  if (!paymentViewCurrent(binding)) {
    deferPaidReceipt(record);
    return;
  }
  if (registerContext(options || {})) {
    const result = await currentContextPayment(api, options, record.id || record.saleId);
    if (
      paidCallback !== callback ||
      paidCallbackContext !== options ||
      pendingContext !== viewContext ||
      !dialog.open
    )
      return;
    if (!paymentViewCurrent(binding)) {
      deferPaidReceipt(record);
      return;
    }
    if (!result.paid) {
      paidCallback = null;
      paidCallbackContext = null;
      content.prepend(
        el(
          'p',
          'This saved receipt needs payment review for the selected charge. Do not collect payment again. Return to the original task and ask the owner to check its current status.',
          'register-message register-error'
        )
      );
      return;
    }
  }
  paidCallback = null;
  paidCallbackContext = null;
  await callback(record);
}
function callbackPaymentContext(options) {
  const context = registerContext(options);
  if (!context) return null;
  if (context.kind === 'mail-services-group')
    return Object.freeze({
      sources: Object.freeze(
        context.ids.map(sourceId => Object.freeze({ sourceType: 'mail-services', sourceId }))
      ),
    });
  if (context.kind === 'manual-shipping')
    return Object.freeze({ manualShipping: Object.freeze(structuredClone(options.manualShipping)) });
  return Object.freeze(
    context.kind === 'shipment'
      ? { shipmentId: context.id }
      : { sourceType: context.kind, sourceId: context.id }
  );
}
async function showCompletedPayment(saved, binding) {
  if (!paymentViewCurrent(binding)) {
    deferPaidReceipt(saved);
    return;
  }
  receipt = saved;
  saleEntryDrafts.delete(receipt.cartId);
  cart = null;
  renderReceipt(receipt);
  publishDisplay();
  paidEvent(receipt);
  document.dispatchEvent(
    new CustomEvent('shipsimple:sale-paid', { detail: { saleId: receipt.id || receipt.saleId, receipt } })
  );
  await notifyPaidContext(receipt);
}
async function finishPayment(tender) {
  const binding = registerStaffBinding(),
    canPrint = receiptViewGuard(nativeReceiptPrinterHere);
  const { saved, recovered } = await payCart(tender);
  if (!recovered && tender.tenderType === 'cash' && canPrint()) {
    api('/api/printer-routing/print-sale', { saleId: saved.id || saved.saleId, autoOnly: true }).catch(
      () => {}
    );
  }
  await showCompletedPayment(saved, binding);
}

const cardPayments = createRegisterCardPayments({
  api,
  isManager,
  getSale() {
    const staff = registerStaffBinding();
    const visible = dialog?.open && paymentViewCurrent(staff);
    return {
      cart,
      register: state,
      screen: currentView,
      binding: visible ? staff : null,
      staffEnabled: staffContext()?.enabled === true,
      cashPending: !!pendingPayment,
      busy,
      hidden: document.hidden,
    };
  },
  canStart: scanPaymentGuard,
  onSending(provider) {
    renderSale();
    showCardSending(provider);
  },
  onCart(fresh, changed) {
    cart = fresh;
    if (changed) {
      renderSale();
      publishDisplay();
    }
  },
  onPaid: showCompletedPayment,
  async onHold(current) {
    await load();
    if (!current()) return;
    pendingContext = null;
    paidCallback = null;
    paidCallbackContext = null;
    await newCart();
  },
  onPollError: stationRecovery,
});

function refreshRegisterCardOptions() {
  const connected = getContext().state?.register;
  if (
    !dialog?.open ||
    busy ||
    currentView !== 'sale' ||
    !cart ||
    !state ||
    !connected ||
    connected.station?.id !== state.station?.id ||
    !registerStaffBinding()
  )
    return;
  const terminals = Object.values(CARD_TERMINALS).map(({ state: key }) => key);
  if (
    state.cardPaymentInProgress === connected.cardPaymentInProgress &&
    terminals.every(
      key =>
        state[key]?.available === connected[key]?.available &&
        state[key]?.deviceName === connected[key]?.deviceName &&
        state[key]?.testOnly === connected[key]?.testOnly
    )
  )
    return;
  captureSaleEntry();
  for (const key of terminals) state[key] = connected[key];
  state.cardPaymentInProgress = connected.cardPaymentInProgress;
  renderSale();
}
// Resume only the same view after the owner unlocks the register.
async function requestCardOwner(afterUnlock, draftRow) {
  const reviewCurrent = cardPayments.captureOwnerReview();
  const current = () => reviewCurrent() && (!draftRow || draftRow.isConnected);
  const ownerDialog = $('manager-dialog');
  function cleanup() {
    document.removeEventListener('shipsimple:manager', ready);
    ownerDialog?.removeEventListener('close', cleanup);
  }
  function ready() {
    if (!isManager()) return;
    cleanup();
    queueMicrotask(() => {
      if (!current()) return;
      if (ownerDialog?.open) ownerDialog.close();
      void run(afterUnlock);
    });
  }
  document.addEventListener('shipsimple:manager', ready);
  ownerDialog?.addEventListener('close', cleanup);
  try {
    await openManager({ isCurrent: current });
    if (!ownerDialog?.open) cleanup();
  } catch (error) {
    cleanup();
    throw error;
  }
}

async function reviewCardPayment(view, paymentId) {
  if (!view.current()) return;
  if (!isManager()) return requestCardOwner(() => reviewCardPayment(cardPayments.capture(), paymentId));
  const message = await view.recover(paymentId);
  if (message)
    setTimeout(() => {
      if (view.current()) notice(message);
    }, 0);
}

const discountReasons = [
  'Customer discount',
  'Promotion',
  'Loyal customer',
  'Price match',
  'Damaged item',
  'Other reason',
];
function isDiscountableLine(line) {
  return (
    coreDiscountableLine(line) &&
    (!line.itemId || state?.catalog?.items?.some(item => item.id === line.itemId && item.active !== false))
  );
}
const discountSessionKey = () =>
  JSON.stringify([
    staffContext()?.current?.id || null,
    staffContext()?.current?.role || null,
    staffContext()?.current?.signInKey || null,
    staffContext()?.permissionPolicy?.revision || 0,
    !staffContext()?.permissionPolicy && isManager() ? getContext().state?.manager?.leaseId || 0 : 0,
  ]);
function discountContextCurrent() {
  return (
    cart?.status === 'open' &&
    !cart.needsReview &&
    !cart.reviewRequired &&
    cart.catalogRevision === state?.catalog?.revision &&
    cart.taxRevision === state?.settings?.revision &&
    !content?.querySelector('.register-shared-review')
  );
}
function openDiscount(lineId) {
  if (busy || cardPayments.locked(cart)) return;
  if (pendingPayment) {
    notice('Check the earlier payment in Saved sales before changing a price.', true);
    return;
  }
  if (!cart || cart.status !== 'open') return;
  captureSaleEntry();
  const eligible = (cart.lines || []).filter(isDiscountableLine),
    line = eligible.find(value => value.id === lineId) || (eligible.length === 1 ? eligible[0] : null),
    existing = line?.unitDiscountCents || 0,
    reason = line?.discount?.reason || 'Customer discount';
  discountDraft = {
    cartId: cart.id,
    revision: cart.revision,
    binding: discountSessionKey(),
    lineId: line?.id || '',
    mode: existing ? 'amount' : 'percent',
    value: existing ? (existing / 100).toFixed(2) : '10',
    reason: discountReasons.includes(reason) ? reason : 'Other reason',
    otherReason: discountReasons.includes(reason) ? '' : reason,
  };
  renderSale();
  queueMicrotask(() => {
    const target = $('register-discount-item');
    if (target && !target.disabled) target.focus({ preventScroll: false });
    else $('register-discount-editor')?.focus();
  });
}
function closeDiscount() {
  discountDraft = null;
  renderSale();
  queueMicrotask(() => $('register-discount-open')?.focus({ preventScroll: true }));
}
function requestDiscountUnlock(lineId) {
  captureSaleEntry();
  const cartId = cart?.id;
  discountDraft = null;
  pendingDiscountUnlock?.();
  const manager = $('manager-dialog');
  const cleanup = () => {
    document.removeEventListener('shipsimple:manager', ready);
    manager?.removeEventListener('close', cleanup);
    pendingDiscountUnlock = null;
  };
  const ready = () => {
    if (!isManager()) return;
    cleanup();
    queueMicrotask(() => {
      if (manager?.open) manager.close();
      if (!dialog.open || currentView !== 'sale' || cart?.id !== cartId) return;
      let restored = false;
      run(async () => {
        await load();
        const fresh = await api(`/api/register/carts/${encodeURIComponent(cartId)}`, undefined, 'GET');
        if (
          !dialog.open ||
          currentView !== 'sale' ||
          cart?.id !== cartId ||
          !hasFinancialPermission('discounts')
        )
          return;
        cart = fresh.cart || fresh;
        renderSale();
        restored = true;
      }).then(() => {
        if (restored) openDiscount(lineId);
      });
    });
  };
  pendingDiscountUnlock = cleanup;
  document.addEventListener('shipsimple:manager', ready);
  manager?.addEventListener('close', cleanup);
  openManager();
}
async function saveDiscount(inputValue, reason) {
  const draft = discountDraft,
    line = cart?.lines?.find(row => row.id === draft?.lineId);
  if (
    !draft ||
    !line ||
    draft.cartId !== cart.id ||
    draft.revision !== cart.revision ||
    !hasFinancialPermission('discounts')
  )
    throw new Error('Ask a supervisor or owner to review this discount.');
  if (!discountContextCurrent()) throw new Error('Review current prices before changing this discount.');
  const payload = {
      expectedRevision: cart.revision,
      expectedOriginalUnitPriceCents: line.originalUnitPriceCents,
      expectedCatalogRevision: cart.catalogRevision,
      expectedTaxRevision: cart.taxRevision,
      ...inputValue,
      reason,
    },
    fingerprint = JSON.stringify({ cartId: cart.id, lineId: line.id, ...payload }),
    binding = discountSessionKey();
  if (pendingDiscount && pendingDiscount.fingerprint !== fingerprint)
    throw new Error('Check the previous discount below before changing its amount.');
  pendingDiscount ??= { cartId: cart.id, lineId: line.id, fingerprint, payload, requestId: requestId() };
  const own = pendingDiscount;
  let result;
  try {
    result = await approvedFinancial(
      `/api/register/carts/${encodeURIComponent(own.cartId)}/lines/${encodeURIComponent(own.lineId)}/discount`,
      own,
      'discount',
      own.cartId,
      own.lineId,
      own.payload
    );
  } catch (error) {
    if (!Number.isFinite(error.status) || error.status >= 500) {
      try {
        const latest = await api(`/api/register/carts/${encodeURIComponent(own.cartId)}`, undefined, 'GET');
        if (latest.requests?.some(saved => saved.requestId === own.requestId)) result = latest;
      } catch {}
    }
    if (!result) {
      if (error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429)
        pendingDiscount = null;
      throw error;
    }
  }
  if (pendingDiscount === own) pendingDiscount = null;
  if (cart?.id !== own.cartId || !dialog.open || currentView !== 'sale' || binding !== discountSessionKey())
    return;
  cart = result.cart || result;
  discountDraft = null;
  renderSale();
  publishDisplay();
}
async function checkPendingDiscount() {
  if (!pendingDiscount) return;
  const own = pendingDiscount,
    fresh = await api(`/api/register/carts/${encodeURIComponent(own.cartId)}`, undefined, 'GET');
  if (pendingDiscount !== own || cart?.id !== own.cartId) return;
  pendingDiscount = null;
  discountDraft = null;
  cart = fresh.cart || fresh;
  renderSale();
  publishDisplay();
}
function discountEditor() {
  const draft = discountDraft;
  if (!draft || draft.cartId !== cart?.id || draft.revision !== cart.revision) {
    discountDraft = null;
    return null;
  }
  const box = el('section', undefined, 'register-discount-editor');
  box.id = 'register-discount-editor';
  box.tabIndex = -1;
  box.setAttribute('aria-labelledby', 'register-discount-title');
  const head = el('div', undefined, 'register-discount-heading'),
    title = el('h4', 'Discount an item');
  title.id = 'register-discount-title';
  head.append(title, action('Cancel', closeDiscount, 'text-button'));
  box.append(head);
  const eligible = (cart.lines || []).filter(isDiscountableLine);
  if (!eligible.length) {
    box.append(
      el(
        'p',
        'Discounts are available for retail items and separate one-time services. Shipping, postage and linked package or mailbox charges keep their required price.',
        'field-hint'
      )
    );
    return box;
  }
  if (!hasFinancialPermission('discounts')) {
    box.append(
      el('p', 'A supervisor or owner can apply discounts. Your sale stays saved.', 'field-hint'),
      action(
        'Switch employee',
        () => {
          $('register-switch-employee')?.click();
        },
        'secondary-button'
      ),
      ...(!staffContext()?.permissionPolicy
        ? [action('Unlock owner', () => requestDiscountUnlock(draft.lineId), 'primary-button')]
        : [])
    );
    return box;
  }
  if (!discountContextCurrent()) {
    box.append(
      el(
        'p',
        'The item prices or tax rules changed. Use Review current prices before adding a discount.',
        'register-message'
      )
    );
    return box;
  }
  const form = el('form'),
    choose = el('label', 'Which item?'),
    select = el('select');
  select.id = 'register-discount-item';
  select.append(new Option('Choose an item', ''));
  for (const line of eligible)
    select.append(
      new Option(itemName(line) + ' · ' + line.quantity + ' × ' + money(line.originalUnitPriceCents), line.id)
    );
  select.value = draft.lineId;
  choose.append(select);
  form.append(choose);
  const fields = el('div', undefined, 'register-discount-fields'),
    types = el('fieldset', undefined, 'register-discount-types');
  types.append(el('legend', 'How much off each item?'));
  const typeInputs = [];
  for (const [value, label] of [
    ['amount', '$ off each'],
    ['percent', '% off each'],
  ]) {
    const wrap = el('label'),
      radio = el('input');
    radio.type = 'radio';
    radio.name = 'register-discount-type';
    radio.value = value;
    radio.id = 'register-discount-type-' + value;
    radio.checked = draft.mode === value;
    wrap.append(radio, document.createTextNode(label));
    types.append(wrap);
    typeInputs.push(radio);
  }
  fields.append(types);
  const amount = input(
    draft.mode === 'amount' ? 'Amount off each item ($)' : 'Percent off each item (%)',
    'register-discount-value',
    { value: draft.value, max: 12 }
  );
  amount.field.inputMode = 'decimal';
  amount.field.dataset.money = 'none';
  const amountShell = el('span', undefined, 'register-discount-number'),
    prefix = el('span', draft.mode === 'amount' ? '$' : '%', 'register-discount-prefix');
  prefix.setAttribute('aria-hidden', 'true');
  amountShell.dataset.moneyWrapper = 'true';
  amount.field.before(amountShell);
  amountShell.append(prefix, amount.field);
  fields.append(amount.wrap);
  const presets = el('div', undefined, 'register-discount-presets');
  for (const value of [10, 15, 20])
    presets.append(
      action(
        value + '% off',
        () => {
          draft.mode = 'percent';
          draft.value = String(value);
          amount.field.value = draft.value;
          for (const radio of typeInputs) radio.checked = radio.value === 'percent';
          update();
        },
        'secondary-button'
      )
    );
  fields.append(presets);
  const reasonLabel = el('label', 'Reason'),
    reason = el('select');
  reason.id = 'register-discount-reason';
  for (const value of discountReasons) reason.append(new Option(value, value));
  reason.value = draft.reason;
  reasonLabel.append(reason);
  fields.append(reasonLabel);
  const other = input('Short reason', 'register-discount-other-reason', {
    value: draft.otherReason,
    max: 300,
  });
  other.field.dataset.money = 'none';
  fields.append(other.wrap);
  const preview = el('div', undefined, 'register-discount-preview');
  preview.id = 'register-discount-preview';
  preview.setAttribute('role', 'status');
  const error = el('p', undefined, 'register-discount-error');
  error.id = 'register-discount-error';
  error.setAttribute('role', 'alert');
  const controls = el('div', undefined, 'register-discount-actions'),
    save = el('button', 'Apply discount', 'primary-button');
  save.type = 'submit';
  save.id = 'register-discount-apply';
  const remove = action(
    'Remove discount',
    () => {
      if (!form.isConnected) return;
      run(() => saveDiscount({ unitDiscountCents: 0 }, 'Discount removed'));
    },
    'secondary-button'
  );
  remove.id = 'register-discount-remove';
  controls.append(save, remove, action('Cancel', closeDiscount, 'text-button'));
  fields.append(preview, error, controls);
  form.append(fields);
  box.append(form);
  if ((cart.lines || []).some(line => !isDiscountableLine(line)))
    box.append(
      el(
        'p',
        'Only the selected retail item or separate service changes. Shipping, postage and linked charges keep their required price.',
        'field-hint'
      )
    );
  if (pendingDiscount?.cartId === cart.id)
    box.append(
      el(
        'p',
        'A previous discount needs a saved-sale check before a different amount can be used.',
        'field-hint'
      ),
      action('Check saved discount', () => run(checkPendingDiscount), 'secondary-button')
    );
  function values() {
    if (draft.mode === 'percent') {
      const percentBasisPoints = parseDiscountPercent(amount.field.value);
      if (percentBasisPoints === null)
        throw new Error('Enter a percent from 0 to 100, with up to two decimal places.');
      return { percentBasisPoints };
    }
    const unitDiscountCents = parseMoneyToCents(amount.field.value.trim());
    if (unitDiscountCents === null) throw new Error('Enter an amount such as 1.00.');
    return { unitDiscountCents };
  }
  function reasonValue() {
    return reason.value === 'Other reason' ? other.field.value.trim() : reason.value;
  }
  function update() {
    draft.lineId = select.value;
    draft.value = amount.field.value;
    draft.reason = reason.value;
    draft.otherReason = other.field.value;
    for (const radio of typeInputs) if (radio.checked) draft.mode = radio.value;
    amount.wrap.firstChild.textContent =
      draft.mode === 'amount' ? 'Amount off each item ($)' : 'Percent off each item (%)';
    prefix.textContent = draft.mode === 'amount' ? '$' : '%';
    other.wrap.hidden = reason.value !== 'Other reason';
    fields.hidden = !select.value;
    error.textContent = '';
    preview.replaceChildren();
    const line = eligible.find(value => value.id === select.value);
    remove.hidden = !line?.unitDiscountCents;
    save.disabled = true;
    if (!line) return;
    try {
      const value = previewLineDiscount(cart, line.id, values());
      const text = el('p');
      text.append(
        el('strong', money(value.unitPriceCents) + ' each'),
        document.createTextNode(' after ' + money(value.unitDiscountCents) + ' off each item.')
      );
      preview.append(
        text,
        el(
          'p',
          'Discount for ' +
            value.quantity +
            ' ' +
            (value.quantity === 1 ? 'item' : 'items') +
            ': ' +
            money(value.discountTotalCents)
        ),
        el('p', 'Updated tax: ' + money(value.taxCents)),
        el('strong', 'Customer pays ' + money(value.totalCents), 'register-discount-new-total')
      );
      if (value.zeroTotalUnsupported)
        error.textContent = 'This would make the whole sale $0.00. Choose a smaller discount to continue.';
      else
        save.disabled = !reasonValue() || !hasFinancialPermission('discounts') || !discountContextCurrent();
    } catch (e) {
      error.textContent = e.message;
    }
  }
  select.addEventListener('change', () => {
    const line = eligible.find(value => value.id === select.value);
    if (line?.unitDiscountCents) {
      draft.mode = 'amount';
      amount.field.value = (line.unitDiscountCents / 100).toFixed(2);
      for (const radio of typeInputs) radio.checked = radio.value === 'amount';
    }
    update();
  });
  for (const field of [...typeInputs, amount.field, reason, other.field])
    field.addEventListener('input', update);
  deliberateForm(form, save, event => {
    if (!form.isConnected || save.disabled) return;
    try {
      const value = values(),
        check = previewLineDiscount(cart, draft.lineId, value);
      if (check.zeroTotalUnsupported || !reasonValue()) return;
      run(() => saveDiscount(value, reasonValue()));
    } catch (e) {
      error.textContent = e.message;
    }
  });
  update();
  return box;
}

function splitPayment() {
  const details = el('details', undefined, 'register-split-payment');
  details.append(el('summary', 'Pay part by check and part in cash'));
  if ((state.station?.effectiveRequireOpenTill ?? state.settings?.requireOpenTill) && !state.till?.open) {
    details.append(
      el(
        'p',
        'Open and count this register’s cash drawer before taking part of a payment in cash.',
        'field-hint'
      )
    );
    return details;
  }
  const form = el('form'),
    check = input('Check amount ($)', 'register-split-check', { max: 14 }),
    reference = input('Check number', 'register-split-reference', { max: 80 }),
    cash = input('Cash received ($)', 'register-split-cash', { max: 14 }),
    change = el('p', 'Enter both amounts to see the cash still needed and any change.', 'register-change'),
    save = el('button', 'Finish split payment', 'secondary-button full-width');
  save.type = 'submit';
  check.field.inputMode = cash.field.inputMode = 'decimal';
  function update() {
    const checkCents = parseMoneyToCents(check.field.value.trim()),
      cashCents = parseMoneyToCents(cash.field.value.trim());
    if (checkCents === null || cashCents === null) {
      change.textContent = 'Enter both amounts, such as 10.00.';
      return;
    }
    if (checkCents > cart.totalCents) {
      change.textContent = 'The check cannot be more than the sale total.';
      return;
    }
    const remaining = cart.totalCents - checkCents - cashCents;
    change.textContent =
      remaining > 0 ? `${money(remaining)} more cash needed` : `Cash change to give: ${money(-remaining)}`;
  }
  check.field.addEventListener('input', update);
  cash.field.addEventListener('input', update);
  form.append(
    check.wrap,
    reference.wrap,
    cash.wrap,
    change,
    el(
      'p',
      'Check the physical check using the store’s policy. Change is returned from the cash portion only.',
      'field-hint'
    ),
    save
  );
  deliberateForm(form, save, event => {
    if (!scanPaymentGuard()) return;
    const checkCents = parseMoneyToCents(check.field.value.trim()),
      cashCents = parseMoneyToCents(cash.field.value.trim());
    if (
      checkCents === null ||
      cashCents === null ||
      checkCents <= 0 ||
      cashCents <= 0 ||
      checkCents > cart.totalCents ||
      checkCents + cashCents < cart.totalCents ||
      !reference.field.value.trim()
    ) {
      notice('Enter a valid check amount and number, plus enough cash for the rest of the sale.', true);
      (checkCents === null || checkCents <= 0 || checkCents > cart.totalCents
        ? check.field
        : !reference.field.value.trim()
          ? reference.field
          : cash.field
      ).focus();
      return;
    }
    run(() =>
      finishPayment({
        tenders: [
          { method: 'check', amountCents: checkCents, reference: reference.field.value.trim() },
          { method: 'cash', amountCents: cashCents },
        ],
      })
    );
  });
  details.append(form);
  return details;
}

async function reviewSharedSale() {
  const savedDraft = saleEntryDrafts.get(cart?.id),
    draft = savedDraft?.binding === saleEntryBinding(cart) ? savedDraft : null,
    fields = saleEntryFields
      .map(id => {
        const field = $(id);
        return field
          ? { id, value: field.value, open: field.closest('details')?.open }
          : typeof draft?.values[id] === 'string'
            ? { id, value: draft.values[id], open: draft.details.find(saved => saved.id === id)?.open }
            : null;
      })
      .filter(Boolean);
  await load();
  cart = await api(`/api/register/carts/${encodeURIComponent(cart.id)}`, undefined, 'GET');
  await mutate('review', {});
  for (const saved of fields) {
    const field = $(saved.id);
    if (!field) continue;
    field.value = saved.value;
    if (saved.open !== undefined && field.closest('details')) field.closest('details').open = saved.open;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }
  $('register-cash-received')?.focus();
}
function canonicalRecordContext(record, options = pendingContext, previousContext) {
  const requested = registerContext(options || {});
  if (requested && cartMatchesContext(record, requested)) return options;
  const cartId = record.cartId || record.id,
    knownReturn = [options, previousContext].find(
      value => value?.returnTo === 'returns' && value.cartId === cartId
    );
  if (knownReturn) return knownReturn;
  if (options?.returnTo === 'returns' && !options.cartId && !options.saleId) return { ...options, cartId };
  const lines = record.lines || [],
    shipmentIds = [
      ...new Set(
        lines
          .filter(line => line.kind === 'shipping' && line.shipping && !line.shipping.manual)
          .map(line => line.shipping.shipmentId)
      ),
    ],
    manualGroups = [
      ...new Map(
        lines.filter(line => line.shipping?.manual).map(line => [line.shipping.manualId, line.shipping])
      ).values(),
    ],
    sources = [
      ...new Map(
        lines
          .filter(line => ['mail-services', 'customer-accounts'].includes(line.sourceType) && line.sourceId)
          .map(line => [
            line.sourceType + ':' + line.sourceId,
            { sourceType: line.sourceType, sourceId: line.sourceId },
          ])
      ).values(),
    ];
  const candidates = [
    ...shipmentIds.map(shipmentId => ({ shipmentId })),
    ...manualGroups.map(group => ({
      manualShipping: {
        manualId: group.manualId,
        carrier: group.carrier,
        serviceName: group.serviceName,
        carrierCostCents: group.carrierCostCents,
        shipment: group.rawShipment,
        packingLines: group.packingLines || [],
        packingCatalogRevision: group.packingCatalogRevision,
        allBoxesConfirmed: true,
      },
    })),
    ...sources,
  ].filter(candidate => cartMatchesContext(record, registerContext(candidate)));
  return candidates.length === 1 ? candidates[0] : null;
}
function renderSale(previousContext) {
  rememberCartListView();
  cardPayments.reconcile(cart);
  const discountFocus =
    discountDraft && document.activeElement?.closest?.('#register-discount-editor')
      ? {
          id: document.activeElement.id,
          start: document.activeElement.selectionStart,
          end: document.activeElement.selectionEnd,
        }
      : null;
  currentView = 'sale';
  if (!cart) return;
  if (cart.canClaim || (state.station?.sharedStore && !cart.stationId)) {
    stationRecovery({
      code: 'REGISTER_CART_OTHER_STATION',
      cartId: cart.id,
      stationId: null,
      expectedRevision: cart.revision,
    });
    return;
  }
  pendingContext = canonicalRecordContext(cart, pendingContext, previousContext);
  receipt = null;
  const workspace = el('div', undefined, 'register-sale-workspace'),
    layout = el('div', undefined, 'register-workspace'),
    left = el('div', undefined, 'register-add-column'),
    right = el('section', undefined, 'register-cart'),
    saleItems = surface('This sale');
  saleItems.classList.add('register-sale-items');
  right.append(saleItems);
  const cartHeading = saleItems.querySelector('h3'),
    itemCount = (cart.lines || []).reduce((total, line) => total + line.quantity, 0),
    count = el('span', `${itemCount} ${itemCount === 1 ? 'item' : 'items'}`, 'register-item-count');
  cartHeading.append(count);
  const discountOpen = action(
    'Discount',
    () => openDiscount(),
    'secondary-button register-discount-open',
    'Discount an item in this sale',
    'discount:open'
  );
  discountOpen.id = 'register-discount-open';
  discountOpen.prepend(icon('edit', 20));
  discountOpen.disabled = !cart.lines?.length;
  discountOpen.hidden = !!staffContext()?.permissionPolicy && !hasFinancialPermission('discounts');
  const saleHeading = el('div', undefined, 'register-sale-heading');
  cartHeading.before(saleHeading);
  saleHeading.append(cartHeading, discountOpen);
  const editor = discountEditor();
  if (editor) saleItems.append(editor);
  const shipmentIdsInCart = [
    ...new Set(
      (cart.lines || []).filter(line => line.shipping?.shipmentId).map(line => line.shipping.shipmentId)
    ),
  ];
  if (shipmentIdsInCart.length > 1)
    saleItems.prepend(
      el(
        'p',
        `Combined sale: ${shipmentIdsInCart.length} shipments on one receipt. After payment, return to each shipment (or Shipment history) to buy and print its label.`,
        'register-context-note'
      )
    );
  const paymentContext = registerContext(pendingContext || {});
  if (paymentContext && cartMatchesContext(cart, paymentContext)) {
    const contextNote = el(
      'p',
      paymentContext.kind === 'mail-services-group'
        ? 'Storage payment for all selected packages'
        : paymentContext.kind === 'mail-services'
          ? 'Payment for this package or mailbox'
          : paymentContext.kind === 'customer-accounts'
            ? 'Payment for this invoice'
            : 'Payment for this shipment',
      'register-context-note'
    );
    saleItems.prepend(contextNote);
    if (cart.lines.some(line => !contextLineMatches(line, paymentContext)))
      saleItems.append(
        el(
          'p',
          'This sale also includes other items. Check the full total before collecting payment.',
          'register-context-note'
        )
      );
  }
  const toolbar = el('div', undefined, 'register-sale-toolbar register-no-print'),
    savedNote = el('p', 'Items stay saved when you close or change employee.', 'register-save-note'),
    saleActions = el('div', undefined, 'register-sale-navigation');
  const unfinished = action('Unfinished sales', () => run(showDrafts), 'secondary-button'),
    savedSales = action('Saved sales', () => run(showSales));
  unfinished.title = 'Continue an unpaid sale, or move it here from another register.';
  savedSales.title = 'Find a paid receipt, reprint it, or record a refund.';
  saleActions.append(unfinished, savedSales);
  toolbar.append(savedNote, saleActions);
  workspace.append(toolbar);
  const products = surface('Add items'),
    scan = el('form', undefined, 'register-barcode'),
    search = input('Scan a barcode or find an item', 'register-search', {
      placeholder: 'Scan barcode or type item name',
    }),
    find = el('button', 'Find item', 'secondary-button');
  products.classList.add('register-add-items');
  products.querySelector('h3').prepend(icon('barcode', 25));
  find.type = 'submit';
  scan.append(search.wrap, find);
  const searchHint = el(
    'p',
    pendingContext?.returnFees
      ? 'Scan or choose retail items here. They’ll go on the same receipt as the return fees.'
      : 'Scan to add an item. If you type a name, choose the item below.',
    'register-search-hint'
  );
  searchHint.id = 'register-search-hint';
  search.field.setAttribute('aria-describedby', searchHint.id);
  find.title = 'Search by item name, or add a matching barcode.';
  products.append(scan, searchHint, scanQueuePanel());
  const tiles = el('div', undefined, 'register-products'),
    categoryNav = el('div', undefined, 'register-category-shortcuts'),
    categoryLabel = el('label', 'More categories', 'register-category-filter'),
    categorySelect = el('select'),
    productResults = el('p', undefined, 'register-product-results'),
    favoriteHelp = el('p', undefined, 'register-favorites-help'),
    clearSearch = action(
      'Clear search',
      () => {
        search.field.value = '';
        search.field.dispatchEvent(new Event('input', { bubbles: true }));
        search.field.focus();
      },
      'text-button register-clear-search'
    ),
    favorites = stationFavorites();
  let choosingFavorites = false;
  categoryNav.setAttribute('role', 'group');
  categoryNav.setAttribute('aria-label', 'Browse items and favorites');
  productResults.setAttribute('role', 'status');
  favoriteHelp.setAttribute('role', 'status');
  favoriteHelp.hidden = true;
  clearSearch.hidden = true;
  categorySelect.id = 'register-product-category';
  categoryLabel.append(categorySelect);
  const searchTools = el('div', undefined, 'register-search-tools');
  searchTools.append(productResults, clearSearch);
  products.append(categoryNav, categoryLabel, favoriteHelp, searchTools, tiles);
  let catalog = [];
  categorySelect.addEventListener('change', () => {
    favorites.view = 'all';
    productCategory = categorySelect.value;
    showCategories();
    showProducts(search.field.value);
  });
  function showCategories() {
    categoryNav.replaceChildren();
    const options = [...categorySelect.options].filter(option => option.value !== 'uncategorized');
    if (categorySelect.querySelector('option[value=uncategorized]'))
      options.push(categorySelect.querySelector('option[value=uncategorized]'));
    categoryNav.hidden = !catalog.length;
    if (favoriteCatalogItems(catalog, favorites.itemIds).length && !choosingFavorites) {
      const choice = action(
        'Favorites',
        () => {
          favorites.view = 'favorites';
          productCategory = '';
          categorySelect.value = '';
          search.field.value = '';
          showCategories();
          showProducts();
          categoryNav.querySelector('#register-favorites-view')?.focus({ preventScroll: true });
        },
        'register-category-choice register-favorites-view'
      );
      choice.id = 'register-favorites-view';
      choice.prepend(el('span', '★', 'register-favorite-star'));
      choice.querySelector('span').setAttribute('aria-hidden', 'true');
      choice.setAttribute(
        'aria-pressed',
        String(favorites.view === 'favorites' && !productCategory && !search.field.value.trim())
      );
      categoryNav.append(choice);
    }
    for (const option of options.slice(0, 7)) {
      const choice = action(
        option.label,
        () => {
          favorites.view = 'all';
          productCategory = option.value;
          categorySelect.value = option.value;
          showCategories();
          showProducts(search.field.value);
          [...categoryNav.querySelectorAll('.register-category-choice')]
            .find(button => button.getAttribute('aria-pressed') === 'true')
            ?.focus({ preventScroll: true });
        },
        'register-category-choice'
      );
      if (option.value && option.value !== 'uncategorized') {
        const catObj = (state.catalog?.retailCategories || []).find(group => group.id === option.value);
        if (catObj) {
          const badge = el('span', undefined, 'cv-cat-pill-icon');
          badge.setAttribute('aria-hidden', 'true');
          renderCategoryVisualInto(badge, catObj, getCachedCatalogVisuals(), { iconSize: 15 });
          choice.prepend(badge);
        }
      }
      choice.setAttribute(
        'aria-pressed',
        String(
          productCategory === option.value &&
            (favorites.view !== 'favorites' || choosingFavorites || !!search.field.value.trim())
        )
      );
      categoryNav.append(choice);
    }
    if (catalog.length) {
      const edit = action(
        choosingFavorites
          ? 'Done choosing'
          : favorites.itemIds.length
            ? 'Edit favorites'
            : 'Choose favorites',
        () => {
          choosingFavorites = !choosingFavorites;
          favorites.view = choosingFavorites
            ? 'all'
            : favoriteCatalogItems(catalog, favorites.itemIds).length
              ? 'favorites'
              : 'all';
          productCategory = '';
          categorySelect.value = '';
          search.field.value = '';
          showCategories();
          showProducts();
          categoryNav.querySelector('#register-edit-favorites')?.focus({ preventScroll: true });
        },
        'secondary-button register-favorites-edit'
      );
      edit.id = 'register-edit-favorites';
      edit.setAttribute('aria-pressed', String(choosingFavorites));
      categoryNav.append(edit);
    }
  }
  function updateProducts() {
    catalog = (state.catalog?.items || []).filter(item => item.active !== false);
    const activePins = favoriteCatalogItems(catalog, favorites.itemIds).map(item => item.id.toLowerCase());
    if (
      Array.isArray(state.catalog?.items) &&
      JSON.stringify(activePins) !== JSON.stringify(favorites.itemIds)
    )
      keepStationFavorites(favorites, activePins);
    if (!activePins.length && favorites.view === 'favorites') favorites.view = 'all';
    const groups = (state.catalog?.retailCategories || []).filter(group =>
      catalog.some(item => item.retailCategoryId === group.id)
    );
    if (
      !groups.length ||
      (productCategory &&
        productCategory !== 'uncategorized' &&
        !groups.some(group => group.id === productCategory))
    )
      productCategory = '';
    categorySelect.replaceChildren(new Option('All items', ''));
    for (const group of groups) categorySelect.append(new Option(group.name, group.id));
    if (catalog.some(item => !item.retailCategoryId))
      categorySelect.append(new Option('Uncategorized', 'uncategorized'));
    categorySelect.value = productCategory;
    categoryLabel.hidden = categorySelect.options.length <= 7;
    showCategories();
    showProducts(search.field.value);
  }
  refreshSaleProducts = updateProducts;
  let browseKey = '';
  const moreItems = action(
    'Show more items',
    () => {
      productBrowse.limit = Math.min(500, productBrowse.limit + 36);
      showProducts(search.field.value);
    },
    'secondary-button register-more-items',
    'Show more items'
  );
  moreItems.id = 'register-show-more-items';
  tiles.addEventListener(
    'scroll',
    () => {
      if (tiles.isConnected && productBrowse.key === browseKey) productBrowse.scroll = tiles.scrollTop;
    },
    { passive: true }
  );
  left.addEventListener(
    'scroll',
    () => {
      if (left.isConnected && productBrowse.key === browseKey) productBrowse.columnScroll = left.scrollTop;
    },
    { passive: true }
  );
  function showProducts(query = '') {
    const text = query.trim().toLowerCase(),
      favoritesOnly = favorites.view === 'favorites' && !text && !productCategory && !choosingFavorites,
      key = JSON.stringify([cart.id, productCategory, text, favoritesOnly, choosingFavorites]);
    if (productBrowse.key !== key) productBrowse = { key, limit: 36, scroll: 0, columnScroll: 0 };
    browseKey = key;
    const scroll = productBrowse.scroll;
    tiles.replaceChildren();
    const matching = (favoritesOnly ? favoriteCatalogItems(catalog, favorites.itemIds) : catalog).filter(
        item =>
          (!productCategory ||
            (productCategory === 'uncategorized'
              ? !item.retailCategoryId
              : item.retailCategoryId === productCategory)) &&
          (!text ||
            item.name.toLowerCase().includes(text) ||
            String(item.barcode || '')
              .toLowerCase()
              .includes(text) ||
            (state.catalog?.identifierLookup?.codes || []).some(
              row => row.itemId === item.id && row.code.toLowerCase().includes(text)
            ))
      ),
      visible = Math.min(productBrowse.limit, matching.length);
    for (const item of matching.slice(0, visible)) {
      const chosen = favorites.itemIds.includes(item.id.toLowerCase()),
        add = action(
          '',
          choosingFavorites
            ? () => {
                const next = toggleRegisterFavorite(catalog, favorites.itemIds, item.id);
                if (next.full) {
                  favoriteHelp.hidden = false;
                  favoriteHelp.textContent =
                    'Choose up to ' +
                    REGISTER_FAVORITES_LIMIT +
                    ' favorites. Remove a star before adding another.';
                  return;
                }
                if (!next.changed) return;
                keepStationFavorites(favorites, next.itemIds);
                showCategories();
                showProducts(search.field.value);
                [...tiles.querySelectorAll('[data-favorite-id]')]
                  .find(button => button.dataset.favoriteId === item.id)
                  ?.focus({ preventScroll: true });
              }
            : () => run(() => mutate('lines', { itemId: item.id, quantity: 1 })),
          'register-product' + (choosingFavorites ? ' register-favorite-choice' : '')
        ),
        picture = el('span', undefined, 'register-product-picture'),
        copy = el('span', undefined, 'register-product-copy');
      if (choosingFavorites) {
        const star = el('span', chosen ? '★' : '☆', 'register-favorite-star');
        star.setAttribute('aria-hidden', 'true');
        picture.append(star);
        add.dataset.favoriteId = item.id;
        add.setAttribute('aria-pressed', String(chosen));
        add.setAttribute(
          'aria-label',
          (chosen ? 'Remove ' : 'Add ') + item.name + (chosen ? ' from favorites' : ' to favorites')
        );
        copy.append(
          el('strong', item.name),
          el('small', chosen ? 'Saved favorite' : 'Choose as favorite', 'register-favorite-choice-label')
        );
      } else {
        renderItemVisualInto(picture, item, getCachedCatalogVisuals(), { iconSize: 28 });
        copy.append(el('strong', item.name), el('small', money(item.unitPriceCents)));
      }
      picture.setAttribute('aria-hidden', 'true');
      add.dataset.registerFocus = 'item:' + item.id;
      add.dataset.itemId = item.id;
      if (!choosingFavorites) add.title = 'Add ' + item.name + ' · ' + money(item.unitPriceCents);
      add.append(picture, copy);
      tiles.append(add);
    }
    if (!matching.length)
      tiles.append(
        empty(
          catalog.length
            ? 'No matching item. Check the barcode or item name.'
            : 'No products yet. The owner can add items in Items & stock.'
        )
      );
    if (visible < matching.length) {
      moreItems.textContent = 'Show ' + Math.min(36, matching.length - visible) + ' more items';
      tiles.append(moreItems);
    }
    clearSearch.hidden = !text;
    favoriteHelp.hidden = !choosingFavorites && favorites.saved;
    favoriteHelp.textContent =
      (choosingFavorites
        ? 'Choose a star for items you sell often, then choose Done choosing. This does not add items to the sale. ' +
          registerOnlyCopy('Your Favorites list') +
          ''
        : '') +
      (!favorites.saved
        ? ' Favorites are kept in this window, but this browser could not save them for next time.'
        : '');
    productResults.textContent = choosingFavorites
      ? favorites.itemIds.length + ' of ' + REGISTER_FAVORITES_LIMIT + ' favorites chosen'
      : visible < matching.length
        ? 'Showing ' + visible + ' of ' + matching.length + ' items. Scroll down for more.'
        : text
          ? matching.length + ' matching item' + (matching.length === 1 ? '' : 's')
          : favoritesOnly
            ? matching.length + ' favorite' + (matching.length === 1 ? '' : 's') + ' on this register'
            : matching.length > 36
              ? matching.length + ' items'
              : '';
    tiles.scrollTop = scroll;
  }

  function submitSearch() {
    const query = search.field.value.trim(),
      exact = resolveCatalogIdentifier(state.catalog, query).status === 'matched';
    if (!choosingFavorites && (exact || /^[0-9]{6,}$/.test(query))) {
      if (acceptBarcode(query)) {
        search.field.value = '';
        search.field.dispatchEvent(new Event('input', { bubbles: true }));
        search.field.focus();
      }
    } else {
      showCategories();
      showProducts(query);
    }
  }
  scan.addEventListener('submit', event => {
    event.preventDefault();
    submitSearch();
  });
  search.field.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      submitSearch();
    }
  });
  search.field.addEventListener('input', () => {
    showCategories();
    showProducts(search.field.value);
  });
  updateProducts();
  left.append(products);
  const extra = surface('Quick counter services (1-tap)'),
    quickServices = el('div', undefined, 'register-quick-services');
  quickServices.setAttribute('role', 'group');
  quickServices.setAttribute('aria-label', 'Quick counter services');
  const oneTapServices = [
    {
      id: 'notary',
      label: 'Notary Public',
      sub: '1 signature',
      priceCents: 1500,
      lineName: 'Notary Public (1 signature)',
      iconName: 'stamp',
      color: 'violet',
    },
    {
      id: 'passport',
      label: 'Passport Photo',
      sub: '1 set',
      priceCents: 1699,
      lineName: 'Passport Photos (1 set)',
      iconName: 'card',
      color: 'rose',
    },
    {
      id: 'fax',
      label: 'Fax',
      sub: '1 page',
      priceCents: 200,
      lineName: 'Fax — Send / Receive (1 page)',
      iconName: 'document',
      color: 'blue',
    },
    {
      id: 'scan',
      label: 'Scan to Email',
      sub: '1 page',
      priceCents: 100,
      lineName: 'Scan to Email (1 page)',
      iconName: 'email',
      color: 'teal',
    },
    {
      id: 'copy',
      label: 'Copy / Print',
      sub: '1 page',
      priceCents: 25,
      lineName: 'B&W Copy / Print (1 page)',
      iconName: 'printer',
      color: 'slate',
    },
  ];
  for (const svc of oneTapServices) {
    const tile = action(
      '',
      () =>
        run(() =>
          mutate('service', { name: svc.lineName, amountCents: svc.priceCents, taxCategory: 'services' })
        ),
      'register-product register-service-tile',
      `Add ${svc.label} ${money(svc.priceCents)}`,
      'service:' + svc.id
    );
    tile.dataset.quickService = svc.id;
    const pic = el('span', undefined, 'register-product-picture');
    pic.dataset.visualColor = svc.color;
    pic.setAttribute('aria-hidden', 'true');
    pic.append(icon(svc.iconName, 26));
    const copy = el('span', undefined, 'register-product-copy');
    copy.append(el('strong', svc.label), el('small', money(svc.priceCents)));
    tile.append(pic, copy);
    quickServices.append(tile);
  }
  const shredTile = action(
    '',
    () => {
      if (dialog.open) {
        captureSaleEntry();
        dialog.close();
      }
      document.dispatchEvent(new CustomEvent('shipsimple:open-shredding-scale'));
    },
    'register-product register-service-tile',
    'Open Shredding, Notary & Quick Services calculator',
    'service:shredding'
  );
  shredTile.dataset.quickService = 'shredding';
  const shredPic = el('span', undefined, 'register-product-picture');
  shredPic.dataset.visualColor = 'emerald';
  shredPic.setAttribute('aria-hidden', 'true');
  shredPic.append(icon('scale', 26));
  const shredCopy = el('span', undefined, 'register-product-copy');
  shredCopy.append(el('strong', 'Shredding / More'), el('small', 'Weigh or qty…'));
  shredTile.append(shredPic, shredCopy);
  quickServices.append(shredTile);
  extra.append(quickServices);
  const service = el('details'),
    serviceSummary = el('summary', 'Add a custom service or one-time price');
  service.append(serviceSummary);
  const serviceForm = el('form', undefined, 'register-service-form'),
    serviceName = input('What is the charge for?', 'register-service-name', {
      placeholder: 'For example, extra notary witness or custom print',
    }),
    servicePrice = input('Price ($)', 'register-service-price', { placeholder: '0.00', max: 12 });
  servicePrice.field.inputMode = 'decimal';
  const serviceButton = el('button', 'Add charge', 'secondary-button');
  serviceButton.type = 'submit';
  serviceForm.append(serviceName.wrap, servicePrice.wrap, serviceButton);
  deliberateForm(serviceForm, serviceButton, event => {
    const amountCents = parseMoneyToCents(servicePrice.field.value.trim());
    if (amountCents === null || amountCents <= 0 || !serviceName.field.value.trim()) {
      notice('Enter the charge name and a price greater than zero.', true);
      (!serviceName.field.value.trim() ? serviceName.field : servicePrice.field).focus();
      return;
    }
    run(() =>
      mutate('service', { name: serviceName.field.value.trim(), amountCents, taxCategory: 'services' })
    );
  });
  service.append(serviceForm);
  extra.append(service);
  extra.append(
    el(
      'p',
      'Tap any service above to add it straight to this sale. Shipping and packing come from the Ship screen.',
      'field-hint'
    )
  );
  extra.append(
    action('Print / copy / scan prices', () =>
      document.dispatchEvent(new CustomEvent('shipsimple:open-service-prices'))
    )
  );
  left.append(extra);
  const tools = el('details', undefined, 'register-more-tools register-no-print'),
    toolActions = el('div', undefined, 'register-actions');
  tools.append(el('summary', 'More register tools'));
  toolActions.append(
    action('Customer display', () => {
      window.open('./customer-display.html', 'shipsimple-customer-display');
      setTimeout(publishDisplay, 500);
    })
  );
  toolActions.append(action('Edit items, photos & icons', () => openInventory()));
  if (hasFinancialPermission('reports'))
    toolActions.append(action('Sales & cash count', () => run(showReports)));
  tools.append(toolActions);
  extra.append(tools);
  const drawer = el('section', undefined, 'register-drawer-status'),
    drawerCopy = el('div'),
    drawerOpen = state.till?.open === true;
  const needsDrawerCount =
    (state.station?.effectiveRequireOpenTill ?? state.settings?.requireOpenTill) === true && !drawerOpen;
  const canCountDrawer = hasFinancialPermission('cash_management');
  drawer.id = 'register-drawer-status';
  drawer.append(icon('cash', 30));
  drawerCopy.append(
    el(
      'strong',
      drawerOpen
        ? 'Cash drawer is ready'
        : needsDrawerCount
          ? 'Starting cash count needed'
          : 'Cash drawer shift is closed'
    ),
    el(
      'span',
      drawerOpen
        ? 'Cash sales count toward this register’s drawer.'
        : needsDrawerCount
          ? 'Count the cash in this drawer before taking cash.'
          : 'A starting cash count is optional here. Open a drawer shift to track this register’s cash.'
    )
  );
  drawer.append(drawerCopy);
  if (canCountDrawer) {
    const drawerAction = action(
      drawerOpen ? 'View / close cash drawer' : 'Start cash drawer shift',
      () => run(() => showTill()),
      needsDrawerCount ? 'primary-button' : 'secondary-button'
    );
    drawerAction.id = 'register-open-drawer-count';
    drawer.append(drawerAction);
  } else if (needsDrawerCount) drawerCopy.append(el('span', 'Ask a supervisor to enter the starting cash.'));
  left.prepend(drawer);
  if (cart.status && cart.status !== 'open' && cart.status !== 'draft')
    saleItems.append(el('p', `Sale status: ${cart.status}`, 'register-status-pill'));
  const lines = el('div', undefined, 'register-lines'),
    listHelp = el('p', 'Items in this sale', 'register-list-help');
  listHelp.id = 'register-list-help';
  lines.dataset.cartId = cart.id;
  lines.setAttribute('aria-describedby', listHelp.id);
  lines.tabIndex = 0;
  lines.setAttribute('role', 'region');
  lines.setAttribute('aria-label', 'Items in this sale');
  if (!cart.lines?.length) {
    const noItems = el('div', undefined, 'register-cart-empty');
    noItems.append(
      icon('register', 42),
      el('strong', 'Ready for the next customer'),
      empty('Scan or choose an item to start. Shipping and packing are added from the shipment screen.')
    );
    lines.append(noItems);
  }
  for (const line of cart.lines || []) {
    const row = el('div', undefined, 'register-line'),
      details = el('div');
    details.append(
      el('strong', itemName(line)),
      el('small', `${line.quantity} × ${money(line.unitPriceCents)}`)
    );
    row.append(details, el('span', money(line.subtotalCents), 'register-line-total'));
    if (['shipping', 'packing', 'source'].includes(line.kind)) {
      details.append(
        el('small', line.kind === 'source' ? 'Linked service charge' : 'Linked shipment charge')
      );
      if (line.kind === 'shipping')
        details.append(
          action(
            'Remove shipping from this sale',
            () => run(() => mutate('remove-shipping', { shipmentId: line.shipping?.shipmentId })),
            'text-button register-remove'
          )
        );
      if (line.kind === 'source')
        details.append(
          action(
            'Remove this service charge',
            () => run(() => mutate(`lines/${encodeURIComponent(line.id)}`, { quantity: 0 })),
            'text-button register-remove'
          )
        );
    } else {
      const qty = el('div', undefined, 'register-line-tools');
      const qtyInput = document.createElement('input');
      qtyInput.type = 'text';
      qtyInput.inputMode = 'decimal';
      qtyInput.className = 'register-qty-input';
      qtyInput.value = String(line.quantity);
      qtyInput.setAttribute('aria-label', 'Quantity for ' + itemName(line));
      qtyInput.dataset.registerFocus = 'line:' + line.id + ':qty';
      const commitQty = () => {
        const parsed = Number(qtyInput.value.trim());
        if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1000000) {
          qtyInput.value = String(line.quantity);
          return;
        }
        const rounded = Math.round(parsed * 1000) / 1000;
        if (rounded === line.quantity) {
          qtyInput.value = String(line.quantity);
          return;
        }
        run(() => mutate(`lines/${encodeURIComponent(line.id)}`, { quantity: rounded }));
      };
      qtyInput.addEventListener('keydown', event => {
        if (event.key === 'Enter') {
          event.preventDefault();
          commitQty();
        } else if (event.key === 'Escape') {
          qtyInput.value = String(line.quantity);
          qtyInput.blur();
        }
      });
      qtyInput.addEventListener('change', commitQty);
      qty.append(
        action(
          '−',
          () =>
            run(() =>
              mutate(`lines/${encodeURIComponent(line.id)}`, { quantity: Math.max(0, line.quantity - 1) })
            ),
          'register-quantity',
          'Decrease quantity for ' + itemName(line),
          'line:' + line.id + ':less'
        ),
        qtyInput,
        action(
          '+',
          () => run(() => mutate(`lines/${encodeURIComponent(line.id)}`, { quantity: line.quantity + 1 })),
          'register-quantity',
          'Increase quantity for ' + itemName(line),
          'line:' + line.id + ':more'
        ),
        action(
          'Remove',
          () => run(() => mutate(`lines/${encodeURIComponent(line.id)}`, { quantity: 0 })),
          'register-remove',
          'Remove ' + itemName(line),
          'line:' + line.id + ':remove'
        )
      );
      const removeItem = qty.querySelector('.register-remove');
      removeItem.textContent = '';
      removeItem.append(icon('trash', 19));
      removeItem.title = 'Remove ' + itemName(line);
      details.append(qty);
      if (line.unitDiscountCents)
        details.append(
          el(
            'small',
            `Discount: ${money(line.unitDiscountCents)} off each item · ${line.discount?.reason || ''}`,
            'register-discount-note'
          )
        );
      if (isDiscountableLine(line)) {
        const discount = action(
          line.unitDiscountCents ? 'Change discount' : 'Discount',
          () => openDiscount(line.id),
          'text-button register-line-discount',
          'Discount ' + itemName(line),
          'line:' + line.id + ':discount'
        );
        discount.dataset.discountLine = line.id;
        discount.textContent = '';
        discount.append(icon('edit', 19));
        discount.title = (line.unitDiscountCents ? 'Change discount for ' : 'Discount ') + itemName(line);
        qty.append(discount);
      }
    }
    row.dataset.cartLineId = line.id;
    lines.append(row);
  }
  const earlierList = cartListViews.get(cart.id),
    lineIds = (cart.lines || []).map(line => line.id),
    addedLine = earlierList && lineIds.some(id => !earlierList.lineIds.includes(id)),
    listRestore = {
      scroll: earlierList?.scroll || 0,
      anchor: earlierList?.anchor ? { ...earlierList.anchor } : null,
    },
    listView = { ...listRestore, lineIds };
  cartListViews.set(cart.id, listView);
  lines.addEventListener(
    'scroll',
    () => {
      if (
        lines.isConnected &&
        lines.getClientRects().length &&
        cartListViews.get(lines.dataset.cartId) === listView
      ) {
        listView.scroll = lines.scrollTop;
        listView.anchor = cartListAnchor(lines);
      }
    },
    { passive: true }
  );
  saleItems.append(listHelp, lines);
  const checkout = surface('Take payment');
  checkout.classList.add('register-checkout');
  right.append(checkout);
  checkout.append(summary(cart));
  const view = cardPayments.capture();
  const showCards = () =>
    appendCardOptions(checkout, {
      cart,
      register: state,
      store: getContext().state,
      view,
      run,
      onRecover: reviewCardPayment,
      cashPending: !!pendingPayment,
    });
  if (view.provider) {
    left.inert = true;
    for (const control of saleItems.querySelectorAll('button,input,select,textarea')) control.disabled = true;
    unfinished.disabled = true;
    showCards();
  } else if (cart.needsReview || cart.reviewRequired) {
    checkout.append(
      el('p', 'Prices or tax settings changed. Review this sale before taking payment.', 'register-message'),
      action('Review current prices', () => run(reviewSharedSale), 'primary-button full-width')
    );
  } else if (!state.taxConfigured || !state.configured) {
    checkout.append(
      el(
        'p',
        'A manager must finish Register setup before a sale can be paid. Tax settings are never guessed.',
        'register-message'
      ),
      action('Open Store setup', () => openManager(), 'primary-button full-width')
    );
  } else if (paymentContext?.kind === 'mail-services-group' && !cartMatchesContext(cart, paymentContext)) {
    checkout.append(
      el(
        'p',
        'These storage charges are still being added. Return to the package pickup and open its payment again. Cash cannot be taken until every selected charge is shown.',
        'register-message'
      )
    );
  } else {
    showCards();
    if (cart.lines?.length) {
      const payment = el('form', undefined, 'register-cash'),
        tender = input('Cash received ($)', 'register-cash-received', { placeholder: '0.00', max: 14 });
      tender.field.inputMode = 'decimal';
      const change = el('p', 'Enter cash to see change.', 'register-change'),
        pay = el('button', 'Finish cash sale', 'primary-button full-width');
      pay.id = 'register-pay-cash';
      pay.type = 'submit';
      const paymentHeading = el('h4', 'Cash');
      paymentHeading.prepend(icon('cash', 24));
      payment.append(paymentHeading);
      tender.field.addEventListener('input', () => {
        const amount = parseMoneyToCents(tender.field.value.trim());
        change.textContent =
          amount === null
            ? 'Enter an amount such as 20.00.'
            : amount < cart.totalCents
              ? `${money(cart.totalCents - amount)} still needed`
              : `Change to give: ${money(amount - cart.totalCents)}`;
        if (
          amount !== null &&
          amount >= cart.totalCents &&
          message.textContent === 'Enter enough cash to cover the customer total.'
        )
          notice('');
      });
      const cashEntry = el('div', undefined, 'register-cash-entry'),
        cashHelp = el('div', undefined, 'register-cash-help');
      const setCashAmount = cents => {
        tender.field.value = String(Math.trunc(cents / 100)) + '.' + String(cents % 100).padStart(2, '0');
        tender.field.dispatchEvent(new Event('input', { bubbles: true }));
        tender.field.focus();
      };
      const exactCash = action(
        'Exact cash',
        () => setCashAmount(cart.totalCents),
        'secondary-button register-exact-cash'
      );
      exactCash.id = 'register-exact-cash';
      const quickBills = el('div', undefined, 'register-quick-bills');
      quickBills.setAttribute('role', 'group');
      quickBills.setAttribute('aria-label', 'Quick cash bills');
      for (const dollars of [5, 10, 20, 50, 100]) {
        const bill = action(
          '$' + dollars,
          () => setCashAmount(dollars * 100),
          'secondary-button register-quick-bill',
          'Set cash received to $' + dollars
        );
        bill.dataset.cashBill = String(dollars);
        quickBills.append(bill);
      }
      cashHelp.append(change, exactCash);
      cashEntry.append(tender.wrap, cashHelp);
      payment.append(cashEntry, quickBills, pay);
      deliberateForm(payment, pay, event => {
        if (!scanPaymentGuard()) return;
        const tenderedCents = parseMoneyToCents(tender.field.value.trim());
        if (tenderedCents === null || tenderedCents < cart.totalCents) {
          notice('Enter enough cash to cover the customer total.', true);
          tender.field.focus();
          return;
        }
        run(() => finishPayment({ tenderType: 'cash', tenderedCents }));
      });
      checkout.append(payment);
      const splitCalc = el('details');
      splitCalc.className = 'register-split-helper';
      splitCalc.append(el('summary', 'Split tender calculator (Cash + Card)'));
      const splitBox = el('div', undefined, 'register-split-box'),
        suggestedSplit = cart.totalCents > 200 ? (Math.floor(cart.totalCents / 2) / 100).toFixed(2) : '1.00',
        splitCash = input('Cash portion ($)', 'register-split-cash', {
          placeholder: suggestedSplit,
          max: 14,
        });
      splitCash.field.inputMode = 'decimal';
      const splitResult = el(
        'p',
        'Enter the cash portion to calculate the exact card balance.',
        'field-hint'
      );
      splitCash.field.addEventListener('input', () => {
        const c = parseMoneyToCents(splitCash.field.value.trim());
        const res = calculateSplitTender({
          totalCents: cart.totalCents,
          cashCents: c === null ? 0 : c,
          secondMethod: 'card',
        });
        splitResult.textContent = res.valid ? res.summary : res.reason;
      });
      splitBox.append(splitCash.wrap, splitResult);
      splitCalc.append(splitBox);
      checkout.append(splitCalc);
      if (state.paymentMethods?.includes('check')) {
        const checks = el('details');
        checks.append(el('summary', 'Customer is paying by check'));
        const checkForm = el('form'),
          reference = input('Check number', 'register-check-number', { max: 80 }),
          finish = el('button', 'Record check payment', 'secondary-button full-width');
        finish.type = 'submit';
        checkForm.append(
          reference.wrap,
          el(
            'p',
            'Accept and check the physical payment using the store’s policy. This records the check; it does not verify bank clearance.',
            'field-hint'
          ),
          finish
        );
        deliberateForm(checkForm, finish, event => {
          if (!scanPaymentGuard()) return;
          if (!reference.field.value.trim()) {
            notice('Enter the check number.', true);
            reference.field.focus();
            return;
          }
          run(async () => {
            await finishPayment({
              tenders: [
                { method: 'check', amountCents: cart.totalCents, reference: reference.field.value.trim() },
              ],
            });
          });
        });
        checks.append(checkForm);
        checkout.append(checks, splitPayment());
      }
    }
  }
  layout.append(left, right);
  const cash = right.querySelector('.register-cash');
  if (needsDrawerCount && cash) {
    for (const control of cash.querySelectorAll('input,button')) control.disabled = true;
    const till = el('section', undefined, 'register-message');
    till.append(
      el('strong', 'Count the drawer before taking cash'),
      el(
        'p',
        canCountDrawer
          ? 'Enter the cash already in this register’s drawer.'
          : 'Ask a supervisor to enter the starting cash for this drawer.'
      )
    );
    if (canCountDrawer)
      till.append(action('Enter starting cash', () => run(() => showTill()), 'secondary-button'));
    cash.before(till);
  }
  refreshSaleReview = fresh => {
    if (cardPayments.locked(cart) || (!fresh.needsReview && !fresh.reviewRequired)) return;
    cart.needsReview = true;
    cart.reviewRequired = true;
    updateRegisterSession();
    right.querySelector('.register-shared-review')?.remove();
    const review = el('section', undefined, 'register-message register-shared-review');
    review.append(
      el('strong', 'Check the updated sale'),
      el(
        'p',
        `Store items or tax changed. Current customer total: ${money(fresh.totalCents)}. Check it before taking payment.`
      ),
      action('Review current prices', () => run(reviewSharedSale), 'primary-button')
    );
    checkout.prepend(review);
    for (const submit of right.querySelectorAll(
      'form button[data-deliberate-action],form button[type=submit],#register-square-start,#register-stripe-start'
    ))
      submit.disabled = true;
  };
  workspace.append(layout);
  showContent(workspace);
  const refreshListHelp = () => {
    const overflow = lines.scrollHeight > lines.clientHeight + 2;
    listHelp.textContent = overflow ? 'Scroll for more items.' : 'All items shown.';
    listHelp.hidden = !lineIds.length;
  };
  queueMicrotask(() => {
    if (
      !dialog.open ||
      !lines.isConnected ||
      !lines.getClientRects().length ||
      cartListViews.get(lines.dataset.cartId) !== listView
    )
      return;
    lines.scrollTop = addedLine ? lines.scrollHeight : listRestore.scroll;
    if (!addedLine && listRestore.anchor) {
      const anchor = [...lines.querySelectorAll('[data-cart-line-id]')].find(
        row => row.dataset.cartLineId === listRestore.anchor.id
      );
      if (anchor)
        lines.scrollTop +=
          anchor.getBoundingClientRect().top - lines.getBoundingClientRect().top - listRestore.anchor.offset;
    }
    listView.scroll = lines.scrollTop;
    listView.anchor = cartListAnchor(lines);
    refreshListHelp();
  });
  const browseSnapshot = {
    key: productBrowse.key,
    scroll: productBrowse.scroll,
    columnScroll: productBrowse.columnScroll || 0,
  };
  queueMicrotask(() => {
    if (
      dialog.open &&
      currentView === 'sale' &&
      content.contains(tiles) &&
      productBrowse.key === browseSnapshot.key
    ) {
      tiles.scrollTop = browseSnapshot.scroll;
      left.scrollTop = browseSnapshot.columnScroll;
    }
  });
  restoreSaleEntry();
  if (discountFocus?.id && discountDraft)
    queueMicrotask(() => {
      const field = $(discountFocus.id);
      if (field && !field.disabled) {
        field.focus({ preventScroll: true });
        if (typeof field.setSelectionRange === 'function' && Number.isInteger(discountFocus.start))
          field.setSelectionRange(discountFocus.start, discountFocus.end);
      }
    });
  cardPayments.schedule();
}

const savedReceipts = createRegisterReceiptUI({ el, action, money, itemName, summary, api, notice });

function receiptViewGuard(visible) {
  const binding = registerStaffBinding();
  const identity = () => {
    const connected = getContext().state;
    return connected ? privateViewIdentity({ ...connected, staff: staffContext() }) : null;
  };
  const scope = identity(),
    station = getContext().state?.station;
  return () =>
    scope !== null &&
    paymentViewCurrent(binding) &&
    identity() === scope &&
    getContext().state?.station?.main === station?.main &&
    visible();
}

function nativeReceiptPrinterHere() {
  const station = getContext().state?.station;
  return !station?.shared || station.main === true;
}

async function openSavedReceipt(saleId, current, options, previousContext) {
  if (!current()) return;
  let saved;
  try {
    saved = await savedReceipts.read(saleId);
  } catch (error) {
    if (current()) throw error;
    return;
  }
  if (!current()) return;
  if (options) assertCartContext(saved, options);
  receipt = saved;
  renderReceipt(receipt, previousContext);
  return true;
}

function appendReceiptActions(buttons, record, previousContext, current, nativePrinter) {
  if (nativePrinter) {
    let opening = false;
    const drawer = action('Open drawer', async () => {
      if (!current() || opening) return;
      opening = true;
      drawer.disabled = true;
      try {
        const result = await api('/api/printer-routing/kick-drawer', {});
        const mode = result.drawerProtocol ? ' (' + result.drawerProtocol + ')' : '';
        if (current()) notice('Cash drawer opened via ' + result.printerName + mode + '.');
      } catch (error) {
        if (current())
          notice(error.message || 'Assign a receipt printer in Printers & Cash Drawer first.', true);
      } finally {
        opening = false;
        if (current()) drawer.disabled = false;
      }
    });
    drawer.id = 'register-kick-drawer';
    buttons.append(drawer);
  }
  buttons.append(
    action('New sale', () => {
      if (current()) run(nextSale);
    })
  );
  if (cart?.status === 'open' && cart.id !== record.cartId) {
    const unpaidCartId = cart.id;
    const back = action('Back to sale', () => {
      if (current() && cart?.id === unpaidCartId) run(() => returnToCurrentSale(previousContext, current));
    });
    back.id = 'register-back-to-sale';
    buttons.append(back);
  }
  if (pendingContext?.shipmentId) {
    const shipmentId = pendingContext.shipmentId;
    buttons.append(
      action(
        'Continue shipping labels',
        () =>
          run(async () => {
            if (!current()) return;
            const { openSavedShipment } = await import('./checkout.mjs');
            if (!current()) return;
            dialog.close();
            await openSavedShipment(shipmentId);
          }),
        'primary-button'
      )
    );
  } else {
    const returnLabel =
      pendingContext?.returnLabel ||
      {
        'mail-services': 'Return to packages & mailboxes',
        'customer-accounts': 'Return to customers & invoices',
      }[pendingContext?.sourceType] ||
      'Close';
    buttons.append(
      action(returnLabel, () => {
        if (current()) dialog.close();
      })
    );
  }
  const manualGroups = new Map(
    (record.lines || [])
      .filter(line => line.shipping?.manual)
      .map(line => [line.shipping.manualId, line.shipping])
  );
  for (const [manualId, group] of manualGroups) {
    const saleId = record.id || record.saleId,
      carrier = { ups: 'UPS', fedex: 'FedEx', dhl: 'DHL', usps: 'USPS' }[group.carrier] || 'carrier';
    const button = action(
      'Continue ' + carrier + ' website labels',
      () =>
        run(async () => {
          if (!current()) return;
          const { openPaidManualShipment } = await import('./website-workflow.mjs');
          if (!current()) return;
          dialog.close();
          await openPaidManualShipment(saleId, manualId);
        }),
      'primary-button'
    );
    button.dataset.manualId = manualId;
    buttons.append(button);
  }
}

function renderReceipt(record, previousContext) {
  currentView = 'receipt';
  cardPayments.receiptOpened(record);
  if (pendingPayment && record.payment?.status === 'paid' && record.cartId === pendingPayment.cartId)
    pendingPayment = null;
  pendingContext = canonicalRecordContext(record, pendingContext, previousContext);
  recoverManualLink(record);
  const box = surface(),
    station = getContext().state?.station;
  const current = receiptViewGuard(() => box.isConnected && currentView === 'receipt' && receipt === record);
  const nativePrinter = nativeReceiptPrinterHere();
  const buttons = savedReceipts.display(box, record, {
    settings: {
      businessName: getContext().state?.settings?.businessName,
      receiptFooter: state?.settings?.receiptFooter,
    },
    stationId: station?.id,
    nativePrinter,
    dialog,
    current,
  });
  appendReceiptActions(buttons, record, previousContext, current, nativePrinter);
  if (
    pendingRefund?.saleId === (record.id || record.saleId) &&
    record.refunds?.some(saved => saved.requestId === pendingRefund.requestId)
  )
    pendingRefund = null;
  const refundable = (record.lines || []).some(line => line.quantity > refundedQuantity(record, line.id));
  if (hasFinancialPermission('refunds') && !refundable)
    box.append(
      el(
        'p',
        'All item quantities on this receipt have already been refunded. The original sale and refund history are kept.',
        'register-message'
      )
    );
  const refundProvider = receiptCardProvider(record),
    cardRefund = !!refundProvider;
  if (hasFinancialPermission('refunds') && refundable) {
    const refund = el('details', undefined, 'register-no-print');
    refund.append(el('summary', 'Return or refund items'));
    const note = input('Reason for the refund', 'register-refund-reason', { max: 300 }),
      fields = [];
    for (const line of record.lines || []) {
      const returned = refundedQuantity(record, line.id),
        remaining = Math.max(0, line.quantity - returned);
      if (!remaining) continue;
      const item = input(
        `${itemName(line)} — quantity to return (${remaining} available)`,
        'refund-' + line.id,
        { type: 'number', value: '0', max: 5 }
      );
      item.field.min = '0';
      item.field.max = String(remaining);
      item.field.step = '1';
      refund.append(item.wrap);
      fields.push({ id: line.id, input: item.field });
    }
    const restockLabel = el('label', undefined, 'checkbox-label'),
      restock = el('input');
    restock.type = 'checkbox';
    restockLabel.append(
      restock,
      el('span', 'Put returned products and unused packing supplies back in stock')
    );
    const saleId = record.id || record.saleId,
      path = `/api/register/sales/${encodeURIComponent(saleId)}/refunds`;
    const refundViewCurrent = () => current() && hasFinancialPermission('refunds');
    const showCompleted = saved => {
      if (manualSale?.saleId === saved.saleId) {
        manualSale = null;
        if ($('station-manual-register'))
          $('station-manual-register').textContent = 'Open register & take payment';
      }
      currentView = 'refund-confirmation';
      const done = surface(cardRefund ? 'Card refund confirmed' : 'Cash refund saved');
      done.append(
        el(
          'p',
          cardRefund
            ? `${refundProvider} confirmed ${money(saved.totalCents)} to the original card.`
            : `Return ${money(saved.totalCents)} to the customer once.`,
          'register-change'
        ),
        el('p', `Items: ${money(saved.subtotalCents)} · tax returned: ${money(saved.taxCents)}`),
        el('p', saved.reason || 'Refund recorded'),
        action(
          'View updated receipt',
          () =>
            run(async () => {
              await openSavedReceipt(
                saved.saleId,
                receiptViewGuard(() => done.isConnected && currentView === 'refund-confirmation')
              );
            }),
          'primary-button'
        )
      );
      showContent(done);
    };
    const pending = el('section', undefined, 'register-message register-no-print');
    pending.hidden = true;
    const checkRefund = operation =>
      run(async () => {
        if (!refundViewCurrent()) return;
        renderPending(await api(path, { method: 'card', action: operation }));
      });
    const renderPending = result => {
      if (!refundViewCurrent()) return;
      if (result.status === 'completed' && result.refund) {
        showCompleted(result.refund);
        return;
      }
      const waiting = ['pending', 'review'].includes(result.status);
      refund.hidden = waiting;
      pending.hidden = !waiting && result.status !== 'failed';
      pending.replaceChildren();
      if (waiting)
        pending.append(
          el('strong', 'Card refund needs a check'),
          el(
            'p',
            result.amountCents
              ? `${refundProvider} is still checking the ${money(result.amountCents)} refund.`
              : refundProvider + ' is still checking the original refund.'
          ),
          action('Check card refund', () => checkRefund('check'), 'secondary-button')
        );
      if (waiting && result.canResume)
        pending.append(action('Resume original refund', () => checkRefund('resume'), 'secondary-button'));
      if (result.status === 'failed')
        pending.append(
          el(
            'p',
            refundProvider + ' did not confirm a refund. Review the original payment before trying again.'
          )
        );
    };
    refund.append(
      note.wrap,
      restockLabel,
      el(
        'p',
        'Only return supplies to stock if they are physically back on the shelf and unused. Used packing stays deducted.',
        'field-hint'
      ),
      el(
        'p',
        cardRefund
          ? refundProvider +
              ' returns the selected amount to the original card. Check carrier postage separately.'
          : 'This records cash returned at the register. Check carrier postage separately.',
        'field-hint'
      ),
      action(
        cardRefund ? 'Refund original card' : 'Record cash refund',
        () =>
          run(async () => {
            if (!refundViewCurrent()) return;
            const lines = fields
              .map(({ id, input }) => ({ lineId: id, quantity: Number(input.value) }))
              .filter(line => line.quantity > 0);
            if (!lines.length || !note.field.value.trim())
              throw new Error('Choose an available item quantity and enter the refund reason.');
            const saved = await saveRefund(record, {
              lines,
              reason: note.field.value.trim(),
              restock: restock.checked,
              method: cardRefund ? 'card' : 'cash',
            });
            if (!refundViewCurrent()) return;
            if (cardRefund && saved.status) renderPending(saved);
            else showCompleted(saved);
          }),
        'secondary-button full-width'
      )
    );
    box.append(pending, refund);
    if (cardRefund) {
      refund.hidden = true;
      api(path, undefined, 'GET').then(renderPending, error => {
        if (refundViewCurrent()) notice(error.message, true);
      });
    }
  }
  showContent(box);
}
async function showSales(query = '') {
  currentView = 'history';
  const anchor = content.firstElementChild,
    current = receiptViewGuard(() => currentView === 'history' && content.firstElementChild === anchor);
  let result;
  try {
    result = await api(
      '/api/register/sales' + (query ? '?query=' + encodeURIComponent(query) : ''),
      undefined,
      'GET'
    );
  } catch (error) {
    if (current()) throw error;
    return;
  }
  if (!current()) return;
  const box = surface('Saved sales');
  const visible = receiptViewGuard(() => box.isConnected && currentView === 'history');
  const search = el('form', undefined, 'register-barcode');
  const term = input('Find a receipt number', 'register-sale-search', {
    value: query,
    placeholder: 'Enter the number printed on the receipt',
    max: 100,
  });
  const find = el('button', 'Find receipt', 'secondary-button');
  find.type = 'submit';
  search.append(term.wrap, find);
  search.addEventListener('submit', event => {
    event.preventDefault();
    if (visible()) run(() => showSales(term.field.value.trim()));
  });
  box.append(
    search,
    el(
      'p',
      result.notice ||
        (query
          ? 'Matching saved receipts'
          : 'Latest 100 sales. Use the receipt number to find an older sale.'),
      'field-hint'
    )
  );
  const list = el('div', undefined, 'register-sales-list');
  for (const sale of result.sales || []) {
    const row = el('div', undefined, 'register-sale-row'),
      description = el('div');
    description.append(
      el('strong', (sale.receiptNumber || sale.id) + ' · ' + money(sale.totalCents)),
      el(
        'small',
        new Date(sale.createdAt).toLocaleString() + (sale.stationName ? ' · ' + sale.stationName : '')
      )
    );
    row.append(
      description,
      action('Open receipt', () => run(() => openSavedReceipt(sale.id, visible)))
    );
    list.append(row);
  }
  if (!list.children.length)
    list.append(empty(query ? 'No matching receipt. Check the number and try again.' : 'No paid sales yet.'));
  box.append(
    list,
    action('Back to sale', () => {
      if (visible()) run(() => returnToCurrentSale(undefined, visible));
    })
  );
  showContent(box);
}
async function showDrafts() {
  currentView = 'drafts';
  const result = await api('/api/register/handoffs', undefined, 'GET'),
    box = surface('Unfinished sales'),
    drafts = (result.carts || []).filter(value => value.lines?.length);
  box.id = 'register-unfinished-sales';
  const intro = el('div', undefined, 'register-drafts-intro'),
    copy = el('div');
  copy.append(
    el(
      'p',
      'Choose a sale to continue at ' + (state.station?.name || 'this register') + '.',
      'register-drafts-lead'
    ),
    el(
      'p',
      'Move here keeps its items and total, and stops the previous register from editing it. Payment is taken only when you finish the sale.',
      'field-hint'
    )
  );
  intro.append(
    copy,
    action('Refresh list', () => run(showDrafts))
  );
  box.append(intro);
  for (const draft of drafts) {
    const row = el('div', undefined, 'register-sale-row register-draft-row'),
      copy = el('div'),
      description = draft.lines.slice(0, 2).map(itemName).join(' · '),
      here = draft.stationId === state.station?.id || (!draft.stationId && !state.station?.sharedStore);
    row.dataset.cartId = draft.id;
    copy.append(
      el('strong', description),
      el(
        'span',
        here
          ? 'At this register'
          : draft.stationName
            ? 'At ' + draft.stationName
            : 'Saved before register setup',
        'register-draft-location'
      ),
      el(
        'small',
        `${draft.lines.length} ${draft.lines.length === 1 ? 'item' : 'items'} · ${money(draft.totalCents)}${Number.isFinite(draft.updatedAt) ? ' · ' + new Date(draft.updatedAt).toLocaleString() : ''}`
      )
    );
    const needsCardCheck = here && cardPayments.locked(draft),
      backupCheck = !here && activeCardPayment(draft);
    if (backupCheck) {
      copy.append(
        el('p', 'This sale has a card payment waiting. The owner can check it here.', 'register-draft-reason')
      );
      row.append(
        copy,
        action(
          isManager() ? 'Check card payment' : 'Unlock to check payment',
          () =>
            run(async () => {
              const binding = registerStaffBinding();
              const current = () =>
                paymentViewCurrent(binding) && currentView === 'drafts' && row.isConnected;
              if (!current()) return;
              if (!isManager()) return requestCardOwner(showDrafts, row);
              const result = await cardPayments.recoverHeld(draft);
              if (!current() || !result) return;
              if (result.receipt) {
                receipt = result.receipt;
                paidEvent(receipt);
                renderReceipt(receipt);
                return;
              }
              await showDrafts();
              if (paymentViewCurrent(binding) && currentView === 'drafts') notice(result.message);
            }),
          'secondary-button'
        )
      );
      box.append(row);
      continue;
    }
    if (draft.canResume !== true && !needsCardCheck)
      copy.append(
        el(
          'p',
          draft.resumeBlockedReason || 'Open the original task to check this sale before moving it.',
          'register-draft-reason'
        )
      );
    const resume = action(
      needsCardCheck ? 'Check card payment' : here ? 'Continue sale' : 'Move here',
      () => (needsCardCheck ? openRegister({ cartId: draft.id }) : run(() => resumeUnpaidSale(draft))),
      here ? 'secondary-button' : 'primary-button'
    );
    resume.disabled = !needsCardCheck && draft.canResume !== true;
    resume.dataset.resumeCart = draft.id;
    resume.title = needsCardCheck
      ? 'Check the card request at this register'
      : here
        ? 'Continue this saved sale here'
        : 'Continue this saved sale at ' + (state.station?.name || 'this register');
    row.append(copy, resume);
    box.append(row);
  }
  if (!drafts.length) box.append(empty('No unfinished sales with items. Empty sales stay out of this list.'));
  const navigation = el('div', undefined, 'register-actions register-drafts-navigation');
  navigation.append(
    action('Back to current sale', () => run(returnToCurrentSale)),
    action('Start a new sale', () => run(nextSale))
  );
  box.append(navigation);
  showContent(box);
}

async function resumeUnpaidSale(draft) {
  if (pendingPayment)
    throw new Error('Check the earlier payment in Saved sales before moving or changing this sale.');
  if (pendingResume && pendingResume.cartId !== draft.id)
    throw new Error(
      'Check the sale you just moved before choosing another. Refresh unfinished sales and try that same sale again.'
    );
  pendingResume ??= { cartId: draft.id, requestId: requestId(), expectedRevision: draft.revision };
  const attempt = pendingResume;
  let saved;
  try {
    saved = await api(`/api/register/carts/${encodeURIComponent(draft.id)}/resume`, {
      requestId: attempt.requestId,
      expectedRevision: attempt.expectedRevision,
    });
  } catch (error) {
    if (!Number.isFinite(error.status) || error.status >= 500)
      try {
        const checked = await api(`/api/register/carts/${encodeURIComponent(draft.id)}`, undefined, 'GET');
        if (
          checked.status === 'open' &&
          (checked.stationId === state.station?.id || (!checked.stationId && !state.station?.sharedStore))
        ) {
          if (checked.handoffPending === true) {
            error = new Error(
              'This sale move still needs to finish. Refresh unfinished sales and choose this same sale again.'
            );
            error.code = 'REGISTER_HANDOFF_SYNC_PENDING';
            error.status = 409;
          } else saved = checked;
        }
      } catch {}
    if (!saved) {
      if (error.status >= 400 && error.status < 500 && error.code !== 'REGISTER_HANDOFF_SYNC_PENDING')
        pendingResume = null;
      throw error;
    }
  }
  saved = saved.cart || saved;
  if (saved.status !== 'open')
    throw new Error('That sale has changed. Open its saved receipt before taking payment.');
  if (saved.handoffPending === true)
    throw new Error(
      'This sale move still needs to finish. Refresh unfinished sales and choose this same sale again.'
    );
  const oldContext = pendingContext;
  pendingContext = canonicalRecordContext(saved);
  if (cart?.id !== saved.id || pendingContext !== oldContext) {
    paidCallback = null;
    paidCallbackContext = null;
  }
  cart = saved;
  pendingResume = null;
  rememberCart(cart.id);
  receipt = null;
  renderSale();
  publishDisplay();
}

async function saveTill(operation, payload) {
  const fingerprint = JSON.stringify({ operation, payload });
  if (pendingTill && pendingTill.fingerprint !== fingerprint)
    throw new Error(
      'Check the earlier till action before changing its cash amount. Do not move the cash twice.'
    );
  pendingTill ??= { operation, payload, fingerprint, requestId: requestId() };
  const own = pendingTill,
    binding = registerStaffBinding(),
    current = () =>
      pendingTill === own && paymentViewCurrent(binding) && hasFinancialPermission('cash_management');
  try {
    const result = await api(`/api/register/till/${operation}`, { ...payload, requestId: own.requestId });
    if (!current())
      throw Error(
        'The employee changed. Check the original saved cash drawer action before moving cash again.'
      );
    pendingTill = null;
    return result;
  } catch (error) {
    if (!current()) throw error;
    try {
      const saved = await api(
          '/api/register/till/request/' + encodeURIComponent(own.requestId),
          undefined,
          'GET'
        ),
        collection = { open: 'tillShifts', close: 'tillClosures', movements: 'cashMovements' }[operation];
      if (current() && saved.collection === collection && saved.record?.requestId === own.requestId) {
        pendingTill = null;
        return saved.record;
      }
    } catch {}
    if (current() && error.status >= 400 && error.status < 500) pendingTill = null;
    throw error;
  }
}

async function showTill(shiftId) {
  currentView = 'till';
  if (!hasFinancialPermission('cash_management'))
    throw new Error('Sign in as a supervisor or unlock Store settings to start or count the cash drawer.');
  const calculatorBinding = registerStaffBinding(),
    calculatorScope = cashCalculatorScope(),
    calculatorOwnerRequired = getContext().state?.manager?.unlocked === true;
  let nextCashCalculator = null;
  const status = await api(
    '/api/register/till' + (shiftId ? '?shiftId=' + encodeURIComponent(shiftId) : ''),
    undefined,
    'GET'
  );
  if (!hasFinancialPermission('cash_management')) {
    expireManagerView();
    return;
  }
  const box = surface((state.station?.name || 'This register') + ' cash drawer'),
    current = status.current;
  box.id = 'register-cash-drawer';
  box.append(
    el(
      'p',
      'Start with the cash already in this drawer before the first cash sale. Starting cash is separate from sales and from the staff time clock.',
      'field-hint'
    )
  );
  if (!current) {
    box.append(
      el(
        'p',
        'Count the cash that is already in this drawer. Enter 0.00 only if it is empty.',
        'register-message'
      )
    );
    const form = el('form', undefined, 'register-till-form register-no-print'),
      opening = input('Starting cash in this drawer ($)', 'register-till-opening', {
        placeholder: 'For example, 50.00',
        max: 14,
      }),
      note = input('Opening note — optional', 'register-till-opening-note', { max: 500 }),
      notes = el('details'),
      save = el('button', 'Start cash drawer shift', 'primary-button');
    opening.field.inputMode = 'decimal';
    opening.field.required = true;
    save.type = 'submit';
    notes.append(el('summary', 'Add a note (optional)'), note.wrap);
    form.append(opening.wrap, notes, save);
    deliberateForm(form, save, event => {
      const openingCashCents = parseMoneyToCents(opening.field.value.trim());
      if (openingCashCents === null) {
        notice('Count the starting cash and enter that amount. Use 0.00 only if the drawer is empty.', true);
        return;
      }
      run(async () => {
        const opened = await saveTill('open', { openingCashCents, note: note.field.value.trim() });
        await load();
        await showTill(opened.id);
      });
    });
    box.append(form);
  } else {
    box.append(
      el(
        'strong',
        current.status === 'closed' ? 'Cash drawer shift closed' : 'Cash drawer shift open',
        'register-status-pill'
      ),
      el('p', `Opened ${new Date(current.createdAt).toLocaleString()}`)
    );
    const totals = el('dl', undefined, 'register-totals');
    for (const [label, value] of [
      ['Starting cash in this drawer', current.openingCashCents],
      ['Cash kept from sales', current.totals.cashSalesCents],
      ['Cash refunds returned', -current.totals.cashRefundedCents],
      ['Cash added', current.totals.cashInCents],
      ['Cash removed', -current.totals.cashOutCents],
      ['Cash expected now', current.expectedCashCents],
    ]) {
      const row = el('div');
      row.append(el('dt', label), el('dd', money(value)));
      totals.append(row);
    }
    box.append(
      totals,
      el(
        'p',
        `${current.totals.saleCount} sales · ${current.totals.refundCount} refunds · checks recorded: ${money(current.totals.checkSalesCents)}. Checks are not counted as cash.`,
        'field-hint'
      )
    );
    if (current.status === 'closed') {
      box.append(
        el(
          'p',
          `Closing cash counted: ${money(current.closure.countedCashCents)}. Difference: ${money(current.closure.differenceCents)}.`,
          'register-message'
        )
      );
      const actions = el('div', undefined, 'register-actions register-no-print');
      actions.append(
        action('Print closing count', () => window.print()),
        action('View current cash drawer', () => run(() => showTill()))
      );
      box.append(actions);
    } else {
      const move = el('details', undefined, 'register-no-print');
      move.append(el('summary', 'Add or remove cash — manager'));
      const form = el('form', undefined, 'register-till-form'),
        directionLabel = el('label', 'What happened to the cash?'),
        direction = el('select');
      direction.id = 'register-till-direction';
      direction.append(
        new Option('Cash added to the drawer', 'in'),
        new Option('Cash removed from the drawer', 'out')
      );
      directionLabel.append(direction);
      const amount = input('Amount of cash moved ($)', 'register-till-amount', { max: 14 }),
        reason = input('Reason for moving the cash', 'register-till-reason', { max: 300 }),
        save = el('button', 'Save this cash movement', 'secondary-button');
      amount.field.inputMode = 'decimal';
      save.type = 'submit';
      form.append(
        directionLabel,
        amount.wrap,
        reason.wrap,
        el(
          'p',
          'Record one movement once. This does not create a sale or move money electronically.',
          'field-hint'
        ),
        save
      );
      deliberateForm(form, save, event => {
        const amountCents = parseMoneyToCents(amount.field.value.trim());
        if (amountCents === null || amountCents <= 0 || !reason.field.value.trim()) {
          notice('Enter the cash amount and why it was moved.', true);
          return;
        }
        run(async () => {
          await saveTill('movements', {
            shiftId: current.id,
            direction: direction.value,
            amountCents,
            reason: reason.field.value.trim(),
          });
          await showTill(current.id);
        });
      });
      move.append(form);
      box.append(move);
      const close = el('details', undefined, 'register-no-print');
      close.append(el('summary', 'Count cash and end this drawer shift'));
      const closeForm = el('form', undefined, 'register-till-form'),
        count = input('Cash counted in this drawer now ($)', 'register-till-counted', {
          placeholder: 'Count the actual cash before entering an amount',
          max: 14,
        }),
        note = input('Closing note — optional', 'register-till-close-note', { max: 500 }),
        finish = el('button', 'Save count & end drawer shift', 'primary-button');
      count.field.inputMode = 'decimal';
      finish.type = 'submit';
      const calculatorCurrent = () =>
        closeForm.isConnected &&
        content.contains(closeForm) &&
        currentView === 'till' &&
        paymentViewCurrent(calculatorBinding) &&
        hasFinancialPermission('cash_management') &&
        (!calculatorOwnerRequired || isManager()) &&
        calculatorScope === cashCalculatorScope() &&
        state?.till?.open === true &&
        state.till.shiftId === current.id;
      nextCashCalculator = createCashDenominationCalculator({
        isCurrent: calculatorCurrent,
        blockedReason: () =>
          busy
            ? 'Finish the current drawer action before using this total.'
            : pendingTill
              ? 'An earlier cash drawer action still needs its saved-result check. Keep its original amount and note.'
              : null,
        onUse: cents => {
          if (!calculatorCurrent() || busy || pendingTill) return false;
          count.field.value = cashCountInputText(cents);
          count.field.dispatchEvent(new Event('input', { bubbles: true }));
          count.field.focus();
          return true;
        },
      });
      closeForm.append(
        count.wrap,
        nextCashCalculator.element,
        note.wrap,
        el(
          'p',
          'Cash counted is compared with the recorded cash above. This closes this shift; it does not change its sales or refunds.',
          'field-hint'
        ),
        finish
      );
      deliberateForm(closeForm, finish, event => {
        const countedCashCents = parseMoneyToCents(count.field.value.trim());
        if (countedCashCents === null) {
          notice('Count the cash in the till and enter the amount before closing.', true);
          return;
        }
        run(async () => {
          await saveTill('close', { shiftId: current.id, countedCashCents, note: note.field.value.trim() });
          await load();
          await showTill(current.id);
        });
      });
      close.append(closeForm);
      box.append(close);
    }
    if (current.movements.length || current.movementPage?.total) {
      const history = el('details', undefined, 'register-no-print');
      history.append(el('summary', 'Cash movements in this shift'));
      if (current.movementPage)
        history.append(
          el(
            'p',
            `${current.movementPage.total} saved movements. Drawer totals include every movement.`,
            'field-hint'
          )
        );
      const append = rows => {
        for (const record of rows)
          history.append(
            el(
              'p',
              `${record.direction === 'in' ? 'Added' : 'Removed'} ${money(record.amountCents)} · ${record.reason} · ${new Date(record.createdAt).toLocaleString()}`
            )
          );
      };
      append(current.movements);
      if (current.movementPage?.hasMore) {
        let next = current.movementPage.nextOffset;
        const binding = registerStaffBinding(),
          more = action('Show more cash movements', () =>
            run(async () => {
              const response = await api(
                `/api/register/till?shiftId=${encodeURIComponent(current.id)}&movementOffset=${next}&movementHead=${encodeURIComponent(current.movementPage.sourceHead)}`,
                undefined,
                'GET'
              );
              if (
                !history.isConnected ||
                !paymentViewCurrent(binding) ||
                !hasFinancialPermission('cash_management')
              )
                return;
              more.remove();
              append(response.current?.movements || []);
              next = response.current?.movementPage?.nextOffset;
              if (response.current?.movementPage?.hasMore) history.append(more);
            })
          );
        history.append(more);
      }
      box.append(history);
    }
  }
  if (status.shifts?.length) {
    const shifts = el('details', undefined, 'register-no-print');
    shifts.append(el('summary', 'Earlier cash drawer shifts'));
    for (const saved of status.shifts) {
      const row = el('div', undefined, 'register-sale-row');
      row.append(
        el(
          'span',
          `${new Date(saved.createdAt).toLocaleString()} · ${saved.status === 'closed' ? 'Closed' : 'Open'}`
        ),
        action('View this count', () => run(() => showTill(saved.id)))
      );
      shifts.append(row);
    }
    box.append(shifts);
  }
  const back = action('Back to sale', () => run(returnToCurrentSale));
  back.classList.add('register-no-print');
  box.append(back);
  showContent(box);
  activeCashCalculator = nextCashCalculator;
  activeCashCalculator?.refresh();
}

async function showReports(from, to, stationFilter = 'all') {
  currentView = 'reports';
  if (!hasFinancialPermission('reports'))
    throw new Error('Sign in as a supervisor or unlock Store setup to view register reports.');
  const staffBinding = registerStaffBinding(),
    key = () =>
      JSON.stringify([
        registerStaffBinding(),
        getContext().state?.manager?.leaseId || null,
        state?.station?.id,
      ]),
    binding = key(),
    currentReport = () =>
      paymentViewCurrent(staffBinding) &&
      currentView === 'reports' &&
      hasFinancialPermission('reports') &&
      key() === binding;
  const zone = getContext().state?.settings?.origin?.timeZone || 'America/Los_Angeles',
    today = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  from ??= today;
  to ??= today;
  const report = await api(
    `/api/register/reports?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&stationId=${encodeURIComponent(stationFilter)}`,
    undefined,
    'GET'
  );
  if (!currentReport()) return;
  const separateRegisters =
      state.station?.sharedStore ||
      (report.stations || []).some(row => row.id !== 'unassigned' && row.id !== state.station?.id),
    box = surface('Sales & cash count'),
    dates = el('form', undefined, 'register-settings-grid'),
    first = input('From', 'register-report-from', { type: 'date', value: from }),
    last = input('Through', 'register-report-to', { type: 'date', value: to }),
    find = el('button', 'Show these dates', 'secondary-button');
  find.type = 'submit';
  const scope = el('select');
  scope.id = 'register-report-station';
  const stationOptions = new Map([
    ['all', 'Whole store'],
    ['current', 'This register'],
  ]);
  for (const saved of report.stations || [])
    if (saved.id && saved.id !== 'unassigned') stationOptions.set(saved.id, saved.name || 'Register');
  stationOptions.set('unassigned', 'Earlier records');
  for (const [id, name] of stationOptions) scope.append(new Option(name, id));
  scope.value = stationFilter;
  const scopeLabel = el('label', 'Show sales from');
  scopeLabel.append(scope);
  if (separateRegisters) dates.append(scopeLabel);
  dates.append(first.wrap, last.wrap, find);
  dates.addEventListener('submit', event => {
    event.preventDefault();
    run(() => showReports(first.field.value, last.field.value, scope.value));
  });
  box.append(dates);
  const totals = el('dl', undefined, 'register-totals');
  for (const [label, key] of [
    ['Sales including tax', 'grossSalesCents'],
    ['Tax collected before refunds', 'taxCents'],
    ['Refunds including tax', 'refundTotalCents'],
    ['Net total including tax', 'netSalesCents'],
    ['Card payments', 'cardReceivedCents'],
    ['Card refunds', 'cardRefundedCents'],
    ['Cash kept from sales', 'cashReceivedCents'],
    ['Cash returned', 'cashRefundedCents'],
    ['Cash added to the drawer', 'cashInCents'],
    ['Cash removed from the drawer', 'cashOutCents'],
    ['Net cash including cash movements', 'expectedCashCents'],
  ]) {
    if (
      (key === 'cardReceivedCents' &&
        !report.totals?.cardReceivedCents &&
        !Object.values(CARD_TERMINALS).some(({ state: key }) => state[key]?.available === true)) ||
      (key === 'cardRefundedCents' && !report.totals?.cardRefundedCents)
    )
      continue;
    const row = el('div');
    row.append(el('dt', label), el('dd', money(report.totals?.[key])));
    totals.append(row);
  }
  box.append(
    totals,
    el('p', `${report.totals?.saleCount || 0} sales · ${report.totals?.refundCount || 0} refunds`)
  );
  const count = el('details');
  count.append(el('summary', 'Count the cash in the till'));
  const form = el('form'),
    opening = input('Opening cash for these dates ($)', 'register-opening-cash', {
      placeholder: 'Enter the float added before these sales',
      max: 14,
    }),
    counted = input('Cash counted now ($)', 'register-counted-cash', {
      placeholder: 'Count the actual cash in the till',
      max: 14,
    }),
    note = input('Cash count note', 'register-count-note', { max: 500 }),
    save = el('button', 'Save cash count', 'primary-button');
  save.type = 'submit';
  opening.field.inputMode = counted.field.inputMode = 'decimal';
  form.append(
    el(
      'p',
      'Use the same dates as the sales total above. The opening cash is added to net cash from those sales. This records a count; it does not move money.',
      'field-hint'
    ),
    opening.wrap,
    counted.wrap,
    note.wrap,
    save
  );
  deliberateForm(form, save, event => {
    run(async () => {
      const openingCashCents = parseMoneyToCents(opening.field.value.trim()),
        countedCashCents = parseMoneyToCents(counted.field.value.trim());
      if (openingCashCents === null || countedCashCents === null)
        throw new Error('Enter the opening cash and the cash counted. Use 0 if there was none.');
      const result = await api('/api/register/settlements', {
        requestId: requestId(),
        from,
        to,
        openingCashCents,
        countedCashCents,
        note: note.field.value.trim(),
      });
      const message = el(
        'p',
        `Cash count saved. Expected ${money(result.expectedCashCents)}; counted ${money(result.countedCashCents)}; difference ${money(result.differenceCents)}.`,
        'register-message'
      );
      form.replaceChildren(message);
    });
  });
  count.append(form);
  if (separateRegisters)
    box.append(
      el(
        'p',
        'Sales totals above can include all registers. Count each physical drawer separately.',
        'field-hint'
      ),
      action('Count ' + state.station.name + ' cash drawer', () => run(() => showTill()))
    );
  else box.append(count);
  if (report.lowStock?.length) {
    box.append(el('h3', 'Low stock'));
    for (const item of report.lowStock) box.append(el('p', `${item.name}: ${item.stockQuantity} remaining`));
  }
  if (report.recordCoverage)
    box.append(
      el(
        'p',
        'Totals include every sale, refund and cash movement for these dates. Open Saved sales or the cash drawer to review individual records.',
        'field-hint'
      )
    );
  const unfulfilledCount =
    report.recordCoverage?.unfulfilledShipping?.total ?? report.unfulfilledShipping?.length;
  if (unfulfilledCount)
    box.append(
      el(
        'p',
        `${unfulfilledCount} paid shipping record(s), across all dates, still need labels or a completion check.`,
        'register-message'
      )
    );
  box.append(
    action('Export this report', () =>
      run(async () => {
        if (!currentReport()) return;
        await refreshConnectedState({ invalidateQuotes: false });
        if (!currentReport()) return;
        const lines = [
          ['Metric', 'Amount or count'],
          ...Object.entries(report.totals || {}).map(([key, value]) => [
            key,
            key.endsWith('Cents') ? (value / 100).toFixed(2) : String(value),
          ]),
        ];
        const csv = lines
          .map(row => row.map(value => '"' + String(value).replaceAll('"', '""') + '"').join(','))
          .join('\r\n');
        saveCsv(`ToughShip-register-${from}-${to}.csv`, csv);
      })
    ),
    action('Back to sale', () => run(returnToCurrentSale))
  );
  showContent(box);
}

async function renderSettings() {
  currentView = 'settings';
  if (!isManager()) {
    notice('Unlock Store setup first to change register prices or taxes.', true);
    return;
  }
  await load();
  if (!isManager()) {
    expireManagerView();
    return;
  }
  const catalogResult = await api('/api/register/catalog?costs=1', undefined, 'GET');
  if (!isManager()) {
    expireManagerView();
    return;
  }
  state.catalog = catalogResult;
  const box = surface('Register setup');
  box.append(
    el(
      'p',
      'Choose the store’s approved tax treatment, accepted payment types and printed receipt message.',
      'register-intro'
    )
  );
  if (state.history?.status === 'unavailable')
    box.append(
      el(
        'p',
        state.history.notice ||
          'Saved receipts are protected. Ask the setup person to check faster history loading.',
        'register-message register-error'
      )
    );
  const taxForm = el('form');
  taxForm.id = 'register-settings-form';
  const taxGrid = el('div', undefined, 'register-settings-grid'),
    taxFields = {};
  for (const key of Object.keys(categories)) {
    const row = el('div', undefined, 'register-tax-row'),
      rule = state.settings?.taxRules?.[key] || {},
      rate = input(`${categories[key]} tax (%)`, 'register-tax-' + key, {
        value: rule.percent ?? '',
        placeholder: 'Enter the approved rate',
        max: 7,
      });
    rate.field.inputMode = 'decimal';
    const exempt = el('label', undefined, 'register-tax-exempt'),
      check = el('input');
    check.type = 'checkbox';
    check.checked = rule.exempt === true;
    check.addEventListener('change', () => {
      rate.field.disabled = check.checked;
    });
    rate.field.disabled = check.checked;
    exempt.append(check, el('span', 'No tax / exempt'));
    row.append(rate.wrap, exempt);
    taxGrid.append(row);
    taxFields[key] = { rate: rate.field, exempt: check };
  }
  const tillRule = el('label', undefined, 'checkbox-label'),
    requireTill = el('input');
  requireTill.type = 'checkbox';
  requireTill.checked = state.station?.sharedStore || state.settings?.requireOpenTill === true;
  requireTill.disabled = state.station?.sharedStore === true;
  tillRule.append(requireTill, el('span', 'Require an open, counted till for cash sales and cash refunds'));
  const accept = el('label', undefined, 'checkbox-label'),
    acceptInput = el('input');
  acceptInput.type = 'checkbox';
  acceptInput.checked = state.settings?.acceptChecks === true;
  accept.append(acceptInput, el('span', 'Allow check payments'));
  const footer = input('Receipt message', 'register-receipt-footer', {
      value: state.settings?.receiptFooter || DEFAULT_RECEIPT_MESSAGE,
      max: 500,
    }),
    saveTax = el('button', 'Save register settings', 'primary-button');
  saveTax.type = 'submit';
  const wording = el('section', undefined, 'register-receipt-wording');
  wording.id = 'register-receipt-wording';
  const preset = el('label', 'Choose a ready-made message'),
    choices = el('select');
  choices.id = 'register-receipt-preset';
  for (const message of RECEIPT_MESSAGES) choices.append(new Option(message.name, message.id));
  preset.append(choices);
  const sample = el('div', undefined, 'register-receipt-sample'),
    sampleCopy = el('p');
  sample.append(
    el('strong', 'SAMPLE RECEIPT · no sale or printing'),
    el('p', 'Packing supplies — $10.00'),
    el('p', 'Total paid — $10.00'),
    sampleCopy
  );
  const updateSample = () => {
    sampleCopy.textContent = footer.field.value.trim() || DEFAULT_RECEIPT_MESSAGE;
  };
  footer.field.addEventListener('input', updateSample);
  const useMessage = action('Use selected message', () => {
    footer.field.value = RECEIPT_MESSAGES.find(message => message.id === choices.value).text;
    updateSample();
    footer.field.focus();
  });
  wording.append(
    el('h4', 'Printed receipt message'),
    el(
      'p',
      'Ready to use as written. Choose a message or write your own, then save below. This changes new receipts only. Leaving it blank uses the friendly thank-you.',
      'field-hint'
    ),
    preset,
    useMessage,
    footer.wrap,
    sample
  );
  updateSample();
  taxForm.append(
    taxGrid,
    el(
      'p',
      'Choose either the approved percentage or “No tax / exempt” for every category. ToughShip does not choose tax rates for the store.',
      'field-hint'
    ),
    accept,
    tillRule,
    wording,
    saveTax
  );
  taxForm.addEventListener('submit', event => {
    event.preventDefault();
    run(async () => {
      const taxRules = Object.fromEntries(
        Object.entries(taxFields).map(([key, field]) => [
          key,
          field.exempt.checked ? { exempt: true } : { percent: field.rate.value.trim() },
        ])
      );
      await api('/api/register/settings', {
        requestId: requestId(),
        expectedRevision: state.settings?.revision || 0,
        taxRules,
        acceptChecks: acceptInput.checked,
        requireOpenTill: requireTill.checked,
        receiptFooter: footer.field.value.trim(),
      });
      await load();
      await renderSettings();
      notice('Register settings saved.');
      document.dispatchEvent(new CustomEvent('shipsimple:setup-task-saved', { detail: { key: 'register' } }));
    });
  });
  box.append(taxForm);
  const inventory = surface('Items & stock');
  inventory.append(
    el(
      'p',
      'Add retail items, scan or create their barcodes, and import your inventory from a simple template.',
      'field-hint'
    ),
    action('Manage items & stock', () => openInventory())
  );
  box.append(
    inventory,
    action('Back to register', () => run(returnToCurrentSale))
  );
  showContent(box);
}

export function initRegisterUI({ onInitialSetup } = {}) {
  if (typeof onInitialSetup === 'function') redirectInitialSetup = onInitialSetup;
  if (initialized) return;
  initialized = true;
  const link = el('link');
  link.rel = 'stylesheet';
  link.href = './register-ui.css';
  document.head.append(link);
  dialog = el('dialog', undefined, 'register-dialog');
  dialog.id = 'register-dialog';
  dialog.setAttribute('aria-labelledby', 'register-title');
  const heading = el('div', undefined, 'dialog-heading'),
    title = el('h2', 'Register'),
    session = el('div', undefined, 'register-session-context');
  title.id = 'register-title';
  session.id = 'register-session-context';
  session.setAttribute('role', 'group');
  session.setAttribute('aria-label', 'Current employee and local cash drawer');
  heading.append(
    title,
    session,
    action(
      'Close',
      () => {
        if (!busy) {
          captureSaleEntry();
          dialog.close();
        }
      },
      'close-button register-no-print'
    )
  );
  message = el('p', undefined, 'register-message');
  message.id = 'register-message';
  message.hidden = true;
  message.setAttribute('role', 'status');
  content = el('div');
  content.id = 'register-content';
  paymentRecovery = el('div', undefined, 'register-recovery-actions register-no-print');
  paymentRecovery.hidden = true;
  const checkPayment = action('Check saved payment', () => run(checkSavedPayment), 'secondary-button');
  checkPayment.id = 'register-check-payment';
  checkPayment.prepend(icon('receipt', 20));
  paymentRecovery.append(checkPayment);
  dialog.append(
    heading,
    el('p', 'Add items, check the total, then take payment.', 'register-intro'),
    message,
    paymentRecovery,
    content
  );
  document.body.append(dialog);
  dialog.addEventListener('cancel', event => {
    if (busy) event.preventDefault();
  });
  dialog.addEventListener('close', () => {
    if (!dialog.open) {
      activeCashCalculator?.dispose();
      activeCashCalculator = null;
    }
  });
  document.addEventListener(
    'keydown',
    event => {
      if (
        !dialog.open ||
        currentView !== 'sale' ||
        document.body.dataset.staffEntryRequired === 'true' ||
        !registerStaffBinding() ||
        cardPayments.locked(cart)
      ) {
        prefixScan = null;
        return;
      }
      if (event.key === 'F9' && $('register-scanner-prefix')?.checked) {
        event.preventDefault();
        event.stopImmediatePropagation();
        prefixScan = { value: '', binding: currentScanBinding() };
        return;
      }
      if (!prefixScan) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (prefixScan.binding !== currentScanBinding() || event.key === 'Escape') {
        prefixScan = null;
        return;
      }
      if (event.key === 'Enter') {
        const value = prefixScan.value;
        prefixScan = null;
        acceptBarcode(value);
        return;
      }
      if (event.key === 'Backspace') {
        prefixScan.value = prefixScan.value.slice(0, -1);
        return;
      }
      if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        if (prefixScan.value.length < 150) prefixScan.value += event.key;
        else {
          prefixScan = null;
          notice('This barcode is too long. Scan into the barcode box again.', true);
        }
      }
    },
    true
  );
  for (const name of ['online', 'offline'])
    window.addEventListener(name, () => {
      refreshScanStatus?.();
      if (name === 'online') scheduleScanDrain();
    });
  const staffActions = el('div', undefined, 'register-staff-actions register-no-print');
  for (const [label, target, id] of [
    ['Switch employee', 'staff-switch', 'register-switch-employee'],
    ['Lock', 'staff-lock', 'register-lock'],
  ]) {
    const button = action(
      label,
      () => {
        if (!busy) $(target)?.click();
      },
      'secondary-button'
    );
    button.id = id;
    staffActions.append(button);
  }
  heading.insertBefore(staffActions, heading.lastChild);
  for (const event of ['input', 'change']) content.addEventListener(event, captureSaleEntry);
  content.addEventListener('toggle', captureSaleEntry, true);
  document.addEventListener('shipsimple:suspend-task', event => {
    if (event.detail?.dialogId !== 'register-dialog' || !dialog.open) return;
    discountDraft = null;
    captureSaleEntry();
    const options = { ...(pendingContext || {}), ...(paidCallback ? { onPaid: paidCallback } : {}) };
    suspendedRegister =
      currentView === 'sale' && cart
        ? { ...options, cartId: cart.id }
        : currentView === 'receipt' && receipt
          ? { ...options, saleId: receipt.id || receipt.saleId }
          : currentView === 'drafts'
            ? { drafts: true }
            : null;
  });
  document.addEventListener('shipsimple:resume-task', event => {
    if (
      event.detail?.dialogId !== 'register-dialog' ||
      !suspendedRegister ||
      busy ||
      dialog.open ||
      !getContext().state?.staff?.current ||
      getContext().state.staff.signInRequired
    )
      return;
    const options = suspendedRegister;
    suspendedRegister = null;
    openRegister(options);
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    clearClosedRegisterView();
    const context = pendingContext,
      target = { returns: 'returns-dialog', 'customer-accounts': 'ca-dialog', 'mail-services': 'ms-dialog' }[
        context?.returnTo || context?.sourceType
      ];
    if (
      !target ||
      !getContext().state?.staff?.current ||
      getContext().state.staff.signInRequired ||
      document.body.dataset.staffEntryRequired === 'true'
    )
      return;
    requestAnimationFrame(() => {
      if (
        pendingContext === context &&
        !document.querySelector('dialog[open]') &&
        getContext().state?.staff?.current &&
        !getContext().state.staff.signInRequired &&
        document.body.dataset.staffEntryRequired !== 'true'
      )
        document.dispatchEvent(new CustomEvent('shipsimple:resume-task', { detail: { dialogId: target } }));
    });
  });
  if (typeof BroadcastChannel === 'function') {
    displayChannel = new BroadcastChannel('shipsimple-customer-display');
    displayChannel.addEventListener('message', event => {
      if (event.data?.schema === 'shipsimple-display-ready') publishDisplay();
    });
    window.addEventListener('pagehide', () => {
      try {
        displayChannel?.postMessage({ schema: 'shipsimple-display-idle' });
      } catch {}
    });
  }
  const manager = $('manager-settings');
  if (manager) {
    const section = surface('Register prices and taxes');
    section.classList.add('register-manager-shortcut');
    section.append(
      el(
        'p',
        'Set up the register once. Cash payments and receipts work locally. Card payments need a separate supported connection.',
        'field-hint'
      ),
      action('Open register setup', () => openRegister({ settings: true }))
    );
    $('manager-lock')?.before(section);
  }
  const nav = $('station-new-shipment');
  if (nav) {
    const register = action('Register', () => openRegister(), 'station-nav-button');
    register.id = 'station-register';
    register.disabled = !getContext().state;
    nav.after(register);
  }
  if ($('station-manual-payment')) {
    const pay = action(
      'Open register & take payment',
      async () => {
        const selection = getManualSelection();
        if (!selection) {
          announce('Choose a shipping price first.');
          return;
        }
        if (manualSale?.fingerprint === selection.fingerprint) {
          await openRegister({ saleId: manualSale.saleId });
          return;
        }
        await openRegister({
          manualShipping: {
            manualId: selection.requestId,
            carrier: selection.carrier,
            serviceName: selection.serviceName,
            carrierCostCents: selection.carrierCostCents,
            shipment: getContext().shipment,
            packingLines: selection.packingLines,
            packingCatalogRevision: selection.packingCatalogRevision,
            allBoxesConfirmed: true,
          },
          onPaid: sale => {
            manualSale = {
              saleId: sale.id || sale.saleId,
              receiptNumber: sale.receiptNumber,
              fingerprint: selection.fingerprint,
              manualId: sale.lines?.find(line => line.shipping?.manual)?.shipping.manualId,
            };
            if ($('silver-ticket')) $('silver-ticket').value = sale.receiptNumber || '';
            pay.textContent = `Paid receipt ${sale.receiptNumber} — view receipt`;
            document.dispatchEvent(
              new CustomEvent('shipsimple:manual-sale-paid', { detail: { saleId: manualSale.saleId } })
            );
          },
        });
      },
      'primary-button full-width'
    );
    pay.id = 'station-manual-register';
    $('station-manual-payment').querySelector('h3')?.after(pay);
    pay.disabled = !getContext().state;
  }
  for (const id of ['copy-total', 'auto-copy-total', 'checkout-copy-price', 'website-begin-button'])
    if ($(id)) $(id).hidden = true;
  document.addEventListener('shipsimple:state', () => {
    if ($('station-register')) $('station-register').disabled = !getContext().state;
  });
  document.addEventListener('shipsimple:owner-activity', () => {
    staffAccess = null;
    armManagerExpiry();
  });
  document.addEventListener('shipsimple:manager', () => {
    staffAccess = null;
    armManagerExpiry();
    expireManagerView();
  });
  document.addEventListener('shipsimple:staff', event => {
    staffAccess = event.detail || null;
    armManagerExpiry();
    expireManagerView();
  });
  document.addEventListener('shipsimple:state', () => {
    staffAccess = null;
    armManagerExpiry();
    if (dialog.open) {
      expireManagerView();
      refreshRegisterCardOptions();
    }
  });
  document.addEventListener('shipsimple:inventory-updated', () => {
    if (!dialog.open) return;
    // Keep a catalog editor's original revision: refreshing only its revision
    // would allow its older quantity fields to overwrite a received delivery.
    if (currentView === 'settings' || busy) {
      notice(
        'Stock changed after a counted delivery. Close and reopen this screen to review the current counts before saving.'
      );
      return;
    }
    run(async () => {
      await load();
      if (currentView === 'sale' && cart && cart.status === 'open') {
        const saved = await api(`/api/register/carts/${encodeURIComponent(cart.id)}`, undefined, 'GET');
        cart = saved.cart || saved;
        renderSale();
        publishDisplay();
      }
    });
  });
  document.addEventListener('visibilitychange', cardPayments.schedule);
  document.addEventListener('shipsimple:manual-selection', () => {
    const selection = getManualSelection();
    if (manualSale && manualSale.fingerprint !== selection?.fingerprint) {
      $('station-manual-register').textContent = 'Open register & take payment';
    }
  });
  watchSharedList({
    dialog,
    content,
    domains: ['register', 'inventory-purchasing'],
    isSafe: () => !busy && ['history', 'drafts', 'reports'].includes(currentView),
    refresh: () =>
      run(async () => {
        await load();
        if (currentView === 'history') await showSales($('register-sale-search')?.value || '');
        else if (currentView === 'drafts') await showDrafts();
        else if (currentView === 'reports')
          await showReports(
            $('register-report-from')?.value,
            $('register-report-to')?.value,
            $('register-report-station')?.value || 'all'
          );
      }),
  });
  document.addEventListener('shipsimple:shared-update', event => {
    const domains = event.detail?.domains || [];
    if (domains.some(value => ['all', 'register', 'inventory-purchasing'].includes(value)))
      refreshSharedCatalog();
  });
  document.addEventListener('shipsimple:catalog-visuals-updated', () => {
    if (dialog?.open && currentView === 'sale') refreshSaleProducts?.();
  });
  $('confirm-reset')?.addEventListener('click', () => {
    manualSale = null;
    if ($('station-manual-register'))
      $('station-manual-register').textContent = 'Open register & take payment';
  });
}
export async function openRegister(options = {}) {
  initRegisterUI();
  if (busy) return;
  const connected = getContext().state;
  if (!options.settings && !staffNavigationAllows(connected?.staff, 'counter')) {
    announce('Your sign-in does not include register sales. Choose one of your tasks at the top.');
    return;
  }
  if (
    !options.settings &&
    connected &&
    !connected.practice &&
    (connected.settings?.configured !== true || connected.manager?.configured !== true) &&
    redirectInitialSetup
  ) {
    if ((await redirectInitialSetup()) || busy) return;
  }
  if (!dialog.open) clearClosedRegisterView();
  const previousContext = pendingContext;
  if (!getContext().state) {
    notice('The register runs in the Windows app. The web link is a preview.', true);
    if (!dialog.open) showRegisterDialog();
    return;
  }
  const closeButton = dialog.querySelector(':scope > .dialog-heading .close-button');
  if (closeButton) {
    closeButton.textContent =
      {
        returns: 'Back to return',
        'customer-accounts': 'Back to customer account',
        'mail-services': 'Back to packages & mailboxes',
      }[options.returnTo] || 'Close';
    closeButton.setAttribute('aria-label', closeButton.textContent);
  }
  if (
    !options.cartId &&
    !options.saleId &&
    !options.newSale &&
    !options.settings &&
    !options.till &&
    !options.drafts &&
    !options.shipmentId &&
    !options.manualShipping &&
    !options.sourceId
  ) {
    const preferred = preferredCartId?.(),
      selected =
        cardPayments.pendingCartId ||
        (/^[a-f0-9-]{36}$/i.test(preferred || '') ? preferred : rememberedCart());
    if (selected && selected !== cart?.id) options = { ...options, cartId: selected };
  }
  if (pendingPayment && (options.newSale || (options.cartId && options.cartId !== pendingPayment.cartId))) {
    notice('Check the earlier payment in Saved sales before opening another sale.', true);
    if (!dialog.open) showRegisterDialog();
    return;
  }
  captureSaleEntry();
  const groupBinding = options.sources ? registerStaffBinding() : null;
  if (dialog.open) {
    clearClosedRegisterView();
    dialog.close();
  }
  pendingContext = options;
  paidCallback = !options.saleId && typeof options.onPaid === 'function' ? options.onPaid : null;
  paidCallbackContext = paidCallback ? callbackPaymentContext(options) : null;
  if (options.saleId) currentView = 'opening-receipt';
  const opening = empty('Opening the register…');
  content.replaceChildren(opening);
  showRegisterDialog();
  const receiptOpening = options.saleId
    ? receiptViewGuard(() => opening.isConnected && pendingContext === options)
    : null;
  await run(async () => {
    await load();
    armManagerExpiry();
    if (options.saleId) {
      if (await openSavedReceipt(options.saleId, receiptOpening, options, previousContext)) publishDisplay();
      return;
    }
    if (options.sources) {
      const current = () => pendingContext === options && dialog.open && paymentViewCurrent(groupBinding),
        check = () => {
          if (!current())
            throw Object.assign(
              Error('The employee or pickup view changed. Reopen the original group payment.'),
              { code: 'REGISTER_GROUP_VIEW_CHANGED', status: 409 }
            );
        },
        scopedApi = async (...args) => {
          check();
          const value = await api(...args);
          check();
          return value;
        };
      check();
      const context = registerContext(options);
      for (const id of context.ids) {
        const known = await scopedApi(
          '/api/register/source/mail-services/' + encodeURIComponent(id) + '/payment',
          undefined,
          'GET'
        );
        if (known.saleId) {
          const original = { sourceType: 'mail-services', sourceId: id };
          paidCallbackContext = Object.freeze(original);
          const result = await scopedApi(
            '/api/register/sales/' + encodeURIComponent(known.saleId) + '/receipt',
            undefined,
            'GET'
          );
          receipt = result.receipt || result;
          assertCartContext(receipt, original);
          renderReceipt(receipt, previousContext);
          publishDisplay();
          if (known.paid === true && known.requiresReview !== true) await notifyPaidContext(receipt);
          else
            content.prepend(
              el(
                'p',
                'This storage charge has an earlier receipt that needs review. No new payment was taken. Return to the pickup and check its original charge.',
                'register-message register-error'
              )
            );
          return;
        }
      }
      const groupCart = await populateContextSources(scopedApi, options, cart);
      check();
      cart = groupCart;
      rememberCart(cart.id);
      pendingPayment = null;
      receipt = null;
      if (cart.status === 'paid') {
        const result = await scopedApi(
          '/api/register/sales/' + encodeURIComponent(cart.saleId) + '/receipt',
          undefined,
          'GET'
        );
        receipt = result.receipt || result;
        assertCartContext(receipt, options);
        renderReceipt(receipt, previousContext);
        await notifyPaidContext(receipt);
      } else renderSale(previousContext);
      publishDisplay();
      return;
    }
    if (options.newSale) {
      await nextSale(options);
      return;
    }
    if (options.till) {
      await showTill();
      return;
    }
    if (options.drafts) {
      await showDrafts();
      return;
    }
    if (options.settings) {
      await renderSettings();
      return;
    }
    if (options.cartId) {
      const saved = await api(`/api/register/carts/${encodeURIComponent(options.cartId)}`, undefined, 'GET');
      if (!options.addShipment) assertCartContext(saved, options);
      cart = saved;
      rememberCart(cart.id);
      pendingPayment = null;
      receipt = null;
      if (saved.status === 'paid') {
        receipt =
          saved.receipt ||
          (await api(`/api/register/sales/${encodeURIComponent(saved.saleId)}/receipt`, undefined, 'GET'));
        if (!options.addShipment) assertCartContext(receipt, options);
        renderReceipt(receipt, previousContext);
        publishDisplay();
        await notifyPaidContext(receipt);
      } else {
        if (options.addShipment && !cardPayments.locked(cart))
          await mutate('shipping', { ...options.addShipment, keepOtherShipments: true });
        renderSale(previousContext);
        publishDisplay();
      }
      return;
    }
    if (options.manualShipping) {
      const known = await api('/api/register/manual-shipping/payment', {
        manualShipping: options.manualShipping,
      });
      if (known.requiresReview === true) {
        const result = await api(
          `/api/register/sales/${encodeURIComponent(known.saleId)}/receipt`,
          undefined,
          'GET'
        );
        receipt = result.receipt || result;
        renderReceipt(receipt, previousContext);
        content.prepend(
          el(
            'p',
            'This package already has a paid receipt for an earlier shipping option. Do not collect payment again. Ask a manager to review or refund that receipt before changing the shipping option.',
            'register-message register-error'
          )
        );
        publishDisplay();
        return;
      }
      if (known.paid === true) {
        const result = await api(
          `/api/register/sales/${encodeURIComponent(known.saleId)}/receipt`,
          undefined,
          'GET'
        );
        receipt = result.receipt || result;
        renderReceipt(receipt, previousContext);
        await notifyPaidContext(receipt);
        return;
      }
    }
    if (options.sourceType && options.sourceId) {
      const known = await api(
        `/api/register/source/${encodeURIComponent(options.sourceType)}/${encodeURIComponent(options.sourceId)}/payment`,
        undefined,
        'GET'
      );
      if (known.saleId) {
        const result = await api(
          `/api/register/sales/${encodeURIComponent(known.saleId)}/receipt`,
          undefined,
          'GET'
        );
        receipt = result.receipt || result;
        renderReceipt(receipt, previousContext);
        publishDisplay();
        if (known.paid === true && paidCallback) {
          await notifyPaidContext(receipt);
        } else if (known.requiresReview)
          content.prepend(
            el(
              'p',
              'This charge already has a saved receipt with a refund or payment change. Do not collect payment again. Return to the package or mailbox and ask a manager to check its current charge.',
              'register-message register-error'
            )
          );
        return;
      }
    }
    const paymentContext = registerContext(options);
    if (paymentContext) {
      cart = await findContextCart(api, options, cart);
      rememberCart(cart.id);
      receipt = null;
      pendingPayment = null;
      if (cart.status === 'paid') {
        if (!cart.saleId || !cartMatchesContext(cart, paymentContext))
          throw Error('This saved sale changed. Open its original receipt before taking payment again.');
        receipt =
          cart.receipt ||
          (await api(`/api/register/sales/${encodeURIComponent(cart.saleId)}/receipt`, undefined, 'GET'));
        renderReceipt(receipt, previousContext);
        publishDisplay();
        await notifyPaidContext(receipt);
        return;
      }
      if (cardPayments.locked(cart)) {
        renderSale(previousContext);
        publishDisplay();
        return;
      }
      if (options.quoteId && options.shipmentId)
        await mutate('shipping', {
          quoteId: options.quoteId,
          shipmentId: options.shipmentId,
          packingLines: options.packingLines || [],
          packingCatalogRevision: options.packingCatalogRevision,
        });
      if (options.manualShipping) {
        await reviewShipment(options.manualShipping.shipment);
        await mutate('manual-shipping', options.manualShipping);
      }
      if (options.sourceType && options.sourceId)
        await mutate('source', { sourceType: options.sourceType, sourceId: options.sourceId });
      renderSale(previousContext);
      publishDisplay();
      return;
    }
    if (await resumeRememberedCart(options, previousContext)) return;
    if (cart?.status === 'open') {
      const checked = await api(`/api/register/carts/${encodeURIComponent(cart.id)}`, undefined, 'GET');
      if (checked.status === 'paid') {
        receipt =
          checked.receipt ||
          (await api(`/api/register/sales/${encodeURIComponent(checked.saleId)}/receipt`, undefined, 'GET'));
        cart = null;
        renderReceipt(receipt, previousContext);
        publishDisplay();
        return;
      }
      cart = checked;
    }
    if (!cart || receipt || !['open', 'draft'].includes(cart.status || 'open')) await newCart();
    if (cardPayments.locked(cart)) {
      renderSale(previousContext);
      publishDisplay();
      return;
    }
    if (options.quoteId && options.shipmentId)
      await mutate('shipping', {
        quoteId: options.quoteId,
        shipmentId: options.shipmentId,
        packingLines: options.packingLines || [],
        packingCatalogRevision: options.packingCatalogRevision,
      });
    if (options.manualShipping) {
      await reviewShipment(options.manualShipping.shipment);
      await mutate('manual-shipping', options.manualShipping);
    }
    if (options.sourceType && options.sourceId)
      await mutate('source', { sourceType: options.sourceType, sourceId: options.sourceId });
    renderSale(previousContext);
    publishDisplay();
  });
}
export function getActiveRegisterCartId() {
  const s = getContext().state,
    staff = s?.staff;
  if (
    !s ||
    staff?.signInRequired ||
    document.body.dataset.hubOffline === 'true' ||
    (staff?.current && Number.isFinite(staff.current.expiresAt) && staff.current.expiresAt <= Date.now()) ||
    currentView === 'moved'
  )
    return null;
  const id = rememberedCart() || cart?.id || null;
  return receipt?.payment?.status === 'paid' && receipt.cartId === id ? null : id;
}
export function closeRegister() {
  if (dialog?.open && !busy) {
    captureSaleEntry();
    dialog.close();
  }
}
export function getManualRegisterPayment() {
  const selection = getManualSelection();
  return selection && manualSale?.fingerprint === selection.fingerprint ? { ...manualSale } : null;
}

function requestInventoryUnlock() {
  pendingInventoryUnlock?.();
  const manager = document.getElementById('manager-dialog');
  const cleanup = () => {
    document.removeEventListener('shipsimple:manager', ready);
    manager?.removeEventListener('close', cleanup);
    pendingInventoryUnlock = null;
  };
  const ready = () => {
    if (isManager()) {
      cleanup();
      queueMicrotask(() => {
        if (manager?.open) manager.close();
        openInventory();
      });
    }
  };
  pendingInventoryUnlock = cleanup;
  document.addEventListener('shipsimple:manager', ready);
  manager?.addEventListener('close', cleanup);
  openManager();
}
export async function openInventory(options = {}) {
  initRegisterUI();
  if (busy) return;
  retailInventory ??= createLazyWorkspace({
    name: 'Items & stock',
    module: './retail-inventory-ui.mjs',
    dialogId: 'retail-inventory-dialog',
    getContext,
    announce,
    styles: ['./retail-inventory-ui.css', './catalog-identifiers-ui.css', './catalog-visuals-ui.css'],
    initialize: module =>
      module.initRetailInventory({
        api,
        getContext,
        refreshContext: () => refreshConnectedState({ invalidateQuotes: false }),
        onUnlock: requestInventoryUnlock,
        onBarcodeLabel: detail =>
          document.dispatchEvent(new CustomEvent('shipsimple:retail-barcode-label', { detail })),
      }),
  });
  return retailInventory.open(options, {
    beforeOpen: () => {
      if (dialog?.open) {
        captureSaleEntry();
        dialog.close();
      }
    },
  });
}
