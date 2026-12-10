// ToughShip 3.6 EasyPost Shipping Services Manager UI (Add / Remove Services on Prices & Payment)
import {icon} from './counter-icons.mjs';
import {privateViewAllowed, privateViewIdentity} from './private-view-scope.mjs';
import {
  EASYPOST_SERVICE_CARRIERS,
  listServicesForCarrier,
  normalizeEasyPostServicesConfig,
  serviceKey,
} from './easypost-services-core.mjs';

const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
};

let cachedConfig = normalizeEasyPostServicesConfig({});
let discoveredQuotes = [];

export function getCachedEasyPostServices() {
  return cachedConfig;
}

export function setCachedEasyPostServices(next) {
  cachedConfig = normalizeEasyPostServicesConfig(next || {});
  return cachedConfig;
}

export function recordDiscoveredEasyPostQuotes(quotes = []) {
  if (!Array.isArray(quotes)) return;
  const seen = new Set(discoveredQuotes.map(q => serviceKey(q.carrier, q.serviceName || q.service)));
  for (const q of quotes) {
    if (!q?.carrier) continue;
    const key = serviceKey(q.carrier, q.serviceName || q.service);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    discoveredQuotes.push({carrier: q.carrier, service: q.service || '', serviceName: q.serviceName || q.service || ''});
  }
}

export async function loadEasyPostServices(api) {
  try {
    const data = await api('/api/easypost-services', undefined, 'GET');
    return setCachedEasyPostServices(data);
  } catch {
    return cachedConfig;
  }
}

/**
 * Syncs manual carrier card visibility & enabled service <datalist> suggestions
 * on the Prices & Payment screen.
 */
export function applyServicesToManualCards(config = cachedConfig) {
  const cfg = normalizeEasyPostServicesConfig(config || {});
  const hiddenCarriers = new Set(cfg.hiddenCarriers);

  for (const carrier of EASYPOST_SERVICE_CARRIERS) {
    const card = document.getElementById(`card-${carrier.id}`);
    if (card) {
      card.hidden = hiddenCarriers.has(carrier.id);
    }
    const input = document.getElementById(`service-${carrier.id}`);
    if (input) {
      const listId = `ep-services-list-${carrier.id}`;
      let dl = document.getElementById(listId);
      if (!dl) {
        dl = document.createElement('datalist');
        dl.id = listId;
        input.after(dl);
      }
      input.setAttribute('list', listId);
      dl.replaceChildren();
      const enabled = listServicesForCarrier(carrier.id, cfg, discoveredQuotes).filter(s => s.enabled);
      for (const svc of enabled) {
        dl.append(new Option(svc.label, svc.label));
      }
    }
  }

  // Show subtle helper if any manual carrier cards are hidden
  const manualPanel = document.querySelector('.carriers-panel');
  if (manualPanel) {
    let note = document.getElementById('ep-manual-hidden-note');
    if (hiddenCarriers.size > 0) {
      if (!note) {
        note = el('p', '', 'ep-hidden-note');
        note.id = 'ep-manual-hidden-note';
        const cards = document.getElementById('carrier-cards');
        if (cards) cards.before(note);
      }
      const names = EASYPOST_SERVICE_CARRIERS.filter(c => hiddenCarriers.has(c.id)).map(c => c.name).join(', ');
      note.textContent = `Hidden on this counter: ${names}. Click "Add / Remove Services" above to turn them back on.`;
      note.hidden = false;
    } else if (note) {
      note.hidden = true;
    }
  }
}

export function initEasyPostServicesUI({api, getContext, openManager, announce} = {}) {
  if (document.getElementById('easypost-services-dialog')) return null;

  if (!document.getElementById('easypost-services-style')) {
    const css = el('link');
    css.id = 'easypost-services-style';
    css.rel = 'stylesheet';
    css.href = new URL('./easypost-services-ui.css', import.meta.url).href;
    document.head.append(css);
  }

  const dialog = el('dialog', undefined, 'eps-dialog');
  dialog.id = 'easypost-services-dialog';
  dialog.setAttribute('aria-labelledby', 'eps-title');

  const head = el('header', undefined, 'eps-head');
  const titleWrap = el('div');
  const title = el('h2', 'Add / Remove EasyPost Shipping Services');
  title.id = 'eps-title';
  title.prepend(icon('truck', 22));
  const sub = el('p', 'Tap any carrier or shipping service below to turn it ON (green) or OFF (hidden) on the Prices & Payment screen.', 'eps-sub');
  titleWrap.append(title, sub);
  const closeBtn = el('button', 'Close', 'secondary-button');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', () => dialog.close());
  head.append(titleWrap, closeBtn);

  const body = el('div', undefined, 'eps-body');
  const statusEl = el('p', '', 'eps-status');
  statusEl.setAttribute('role', 'status');
  statusEl.setAttribute('aria-live', 'polite');
  statusEl.hidden = true;

  // Add Custom EasyPost Service Form
  const addBox = el('form', undefined, 'eps-add-card');
  addBox.id = 'eps-add-form';
  const addHead = el('strong', 'Add another EasyPost shipping service');
  const addRow = el('div', undefined, 'eps-add-row');
  const carrierSel = el('select');
  carrierSel.id = 'eps-add-carrier';
  carrierSel.setAttribute('aria-label', 'Carrier');
  for (const c of EASYPOST_SERVICE_CARRIERS) carrierSel.append(new Option(c.name, c.id));
  const nameInput = el('input');
  nameInput.id = 'eps-add-name';
  nameInput.type = 'text';
  nameInput.maxLength = 80;
  nameInput.placeholder = 'Service name (e.g. UPS SurePost or FedEx Ground Economy)';
  nameInput.setAttribute('aria-label', 'EasyPost service name');
  const addBtn = el('button', undefined, 'secondary-button');
  addBtn.type = 'submit';
  addBtn.id = 'eps-add-btn';
  addBtn.append(icon('add', 17), el('span', 'Add Service'));
  addRow.append(carrierSel, nameInput, addBtn);
  addBox.append(addHead, addRow);

  const carriersGrid = el('div', undefined, 'eps-carriers');

  const foot = el('footer', undefined, 'eps-foot');
  const resetBtn = el('button', 'Show All Services', 'secondary-button');
  resetBtn.type = 'button';
  resetBtn.id = 'eps-reset-btn';
  const saveBtn = el('button', undefined, 'primary-button');
  saveBtn.type = 'button';
  saveBtn.id = 'eps-save-btn';
  saveBtn.append(icon('check', 18), el('span', 'Save Service List'));
  foot.append(resetBtn, saveBtn);

  body.append(statusEl, addBox, carriersGrid);
  dialog.append(head, body, foot);
  document.body.append(dialog);

  let draft = normalizeEasyPostServicesConfig(cachedConfig);
  let busy = false;

  function setStatus(text, isError = false) {
    statusEl.textContent = text || '';
    statusEl.hidden = !text;
    statusEl.classList.toggle('is-error', isError);
  }

  function render() {
    carriersGrid.replaceChildren();
    const hiddenCarrierSet = new Set(draft.hiddenCarriers);
    const hiddenServiceSet = new Set(draft.hiddenServices);

    for (const carrier of EASYPOST_SERVICE_CARRIERS) {
      const isCarrierHidden = hiddenCarrierSet.has(carrier.id);
      const services = listServicesForCarrier(carrier.id, draft, discoveredQuotes);
      const enabledCount = services.filter(s => s.enabled).length;

      const card = el('section', undefined, `eps-carrier-card${isCarrierHidden ? ' is-hidden-carrier' : ''}`);
      card.dataset.carrier = carrier.id;

      const cHead = el('div', undefined, 'eps-carrier-head');
      const cTitle = el('div');
      cTitle.append(
        el('h3', carrier.name),
        el('small', isCarrierHidden ? 'Hidden from counter' : `${enabledCount} of ${services.length} services active`),
      );
      const cToggle = el('button', isCarrierHidden ? 'Turn Carrier ON' : 'Hide Carrier', isCarrierHidden ? 'secondary-button' : 'secondary-button is-on');
      cToggle.type = 'button';
      cToggle.dataset.toggleCarrier = carrier.id;
      cToggle.addEventListener('click', () => {
        if (hiddenCarrierSet.has(carrier.id)) {
          draft.hiddenCarriers = draft.hiddenCarriers.filter(id => id !== carrier.id);
        } else {
          draft.hiddenCarriers = [...draft.hiddenCarriers, carrier.id];
        }
        setStatus('Click "Save Service List" below to keep your changes.');
        render();
      });
      cHead.append(cTitle, cToggle);

      const pills = el('div', undefined, 'eps-service-pills');
      for (const svc of services) {
        const pillWrap = el('div', undefined, 'eps-pill-wrap');
        const pill = el('button', undefined, `eps-service-pill${svc.enabled ? ' is-enabled' : ' is-disabled'}`);
        pill.type = 'button';
        pill.disabled = isCarrierHidden;
        pill.dataset.serviceKey = svc.key;
        pill.setAttribute('aria-pressed', String(svc.enabled));
        pill.append(
          el('span', svc.enabled ? '✓' : '✕', 'eps-pill-mark'),
          el('span', svc.label),
        );
        pill.addEventListener('click', () => {
          const keys = [svc.key, svc.codeKey].filter(Boolean);
          if (svc.enabled) {
            const next = new Set(draft.hiddenServices);
            for (const k of keys) next.add(k);
            draft.hiddenServices = [...next];
          } else {
            draft.hiddenServices = draft.hiddenServices.filter(k => !keys.includes(k));
          }
          setStatus('Click "Save Service List" below to keep your changes.');
          render();
        });
        pillWrap.append(pill);

        if (svc.custom) {
          const rm = el('button', '×', 'eps-custom-remove');
          rm.type = 'button';
          rm.title = `Remove custom service "${svc.label}"`;
          rm.setAttribute('aria-label', `Remove ${svc.label}`);
          rm.addEventListener('click', () => {
            draft.customServices = draft.customServices.filter(
              c => !(c.carrier === carrier.id && serviceKey(c.carrier, c.label) === svc.key),
            );
            draft.hiddenServices = draft.hiddenServices.filter(k => k !== svc.key && k !== svc.codeKey);
            setStatus(`Removed "${svc.label}". Click "Save Service List" to apply.`);
            render();
          });
          pillWrap.append(rm);
        }

        pills.append(pillWrap);
      }

      card.append(cHead, pills);
      carriersGrid.append(card);
    }
  }

  addBox.addEventListener('submit', event => {
    event.preventDefault();
    const carrier = carrierSel.value;
    const label = nameInput.value.trim();
    if (!label) {
      setStatus('Type an EasyPost service name first (for example: UPS SurePost).', true);
      nameInput.focus();
      return;
    }
    const key = serviceKey(carrier, label);
    const existing = listServicesForCarrier(carrier, draft, discoveredQuotes);
    const match = existing.find(s => s.key === key || s.codeKey === key);
    if (match) {
      // Just turn it back ON cleanly!
      draft.hiddenCarriers = draft.hiddenCarriers.filter(c => c !== carrier);
      draft.hiddenServices = draft.hiddenServices.filter(k => k !== match.key && k !== match.codeKey);
      nameInput.value = '';
      setStatus(`"${match.label}" is already in your list — turned it ON! Click Save Service List to keep it.`);
      render();
      return;
    }
    draft.hiddenCarriers = draft.hiddenCarriers.filter(c => c !== carrier);
    draft.customServices = [...draft.customServices, {carrier, code: label, label}];
    nameInput.value = '';
    setStatus(`Added "${label}". Click "Save Service List" below to keep it.`);
    render();
  });

  resetBtn.addEventListener('click', () => {
    draft = normalizeEasyPostServicesConfig({customServices: draft.customServices});
    setStatus('All carriers and services turned ON. Click "Save Service List" to apply.');
    render();
  });

  async function saveNow() {
    if (busy) return;
    if (!getContext?.()?.state?.manager?.unlocked) {
      setStatus('Unlock with Owner PIN to save your store’s shipping service list.');
      const managerDialog = document.getElementById('manager-dialog');
      const cleanup = () => {
        document.removeEventListener('shipsimple:manager', onUnlocked);
        managerDialog?.removeEventListener('close', cleanup);
      };
      const onUnlocked = () => {
        if (!getContext?.()?.state?.manager?.unlocked) return;
        cleanup();
        if (managerDialog?.open) managerDialog.close();
        queueMicrotask(() => {
          if (!dialog.open) dialog.showModal();
          void saveNow();
        });
      };
      document.addEventListener('shipsimple:manager', onUnlocked);
      managerDialog?.addEventListener('close', cleanup);
      openManager?.();
      return;
    }

    busy = true;
    saveBtn.disabled = true;
    setStatus('Saving shipping services…');
    try {
      const saved = await api('/api/easypost-services', draft);
      setCachedEasyPostServices(saved);
      draft = normalizeEasyPostServicesConfig(saved);
      applyServicesToManualCards(saved);
      document.dispatchEvent(new CustomEvent('shipsimple:easypost-services-updated', {detail: saved}));
      setStatus('Shipping services saved! Your Prices & Payment screen is updated.');
      announce?.('EasyPost shipping services updated.');
      render();
    } catch (err) {
      setStatus(err?.message || 'Could not save shipping services.', true);
    } finally {
      busy = false;
      saveBtn.disabled = false;
    }
  }

  saveBtn.addEventListener('click', () => void saveNow());

  // Mount "Add / Remove Services" trigger buttons on BOTH Automatic & Manual Prices & Payment panels
  function mountButtons() {
    const autoHead = document.querySelector('#automatic-results .section-heading');
    if (autoHead && !document.getElementById('ep-manage-services-auto')) {
      const btn = el('button', undefined, 'secondary-button eps-trigger-btn');
      btn.type = 'button';
      btn.id = 'ep-manage-services-auto';
      btn.append(icon('tools', 17), el('span', 'Add / Remove Services'));
      btn.addEventListener('click', () => void open());
      autoHead.append(btn);
    }

    const manualHead = document.querySelector('.carriers-panel .section-heading');
    if (manualHead && !document.getElementById('ep-manage-services-manual')) {
      const btn = el('button', undefined, 'secondary-button eps-trigger-btn');
      btn.type = 'button';
      btn.id = 'ep-manage-services-manual';
      btn.append(icon('tools', 17), el('span', 'Add / Remove Services'));
      btn.addEventListener('click', () => void open());
      manualHead.append(btn);
    }
  }

  async function open() {
    await loadEasyPostServices(api);
    draft = normalizeEasyPostServicesConfig(cachedConfig);
    setStatus('');
    render();
    if (!dialog.open) dialog.showModal();
  }

  // The initial page may be a PIN screen. Load the store list after sign-in
  // and ignore replies for a previous employee or superseded configuration.
  let loadedFor = null;
  function syncServices() {
    mountButtons();
    const state = getContext?.()?.state;
    const identity = state?.register && privateViewAllowed(state, {capability: 'counter'})
      ? privateViewIdentity(state) : null;
    applyServicesToManualCards(cachedConfig);
    if (identity === loadedFor) return;
    loadedFor = identity;
    if (!identity) return;
    const previous = cachedConfig;
    void api('/api/easypost-services', undefined, 'GET').then(data => {
      if (loadedFor !== identity || cachedConfig !== previous) return;
      const cfg = setCachedEasyPostServices(data);
      applyServicesToManualCards(cfg);
      document.dispatchEvent(new CustomEvent('shipsimple:easypost-services-updated', {detail: cfg}));
    }).catch(() => {
      if (loadedFor === identity) loadedFor = null;
    });
  }
  syncServices();
  document.addEventListener('shipsimple:state', syncServices);

  return {open, close: () => dialog.close(), dialog};
}
