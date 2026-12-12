import {createSavedTrackingPanel, initTrackingInbox} from './tracking-ui.mjs';
import {privateViewAllowed, privateViewIdentity} from './private-view-scope.mjs';

const $ = id => document.getElementById(id);
function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

let installed, trackingInbox, reviewRequired = false;
export const deliveryAddressNeedsReview = () => reviewRequired;

const fields = {
  street1:'destinationStreet', street2:'destinationStreet2', city:'destinationCity',
  state:'destinationState', postalCode:'destination', countryCode:'country'
};
const address = () => Object.fromEntries(Object.entries(fields).map(([key, id]) => [key, $(id)?.value.trim() || '']));
const sameAddress = (a, b) => Object.keys(fields).every(key => a?.[key] === b?.[key]);
const complete = a => a.street1 && a.city && a.countryCode &&
  (!['US','CA'].includes(a.countryCode) || (a.state && a.postalCode));
const line = a => [a.street1, a.street2, [a.city, a.state, a.postalCode].filter(Boolean).join(' '), a.countryCode]
  .filter(Boolean).join(' · ');

function initAddressCheck({api, getContext}) {
  const panel = el('section', undefined, 'address-verification');
  panel.id = 'delivery-address-check';
  panel.hidden = true;
  panel.setAttribute('aria-live', 'polite');
  const status = el('p');
  status.tabIndex = -1;
  panel.append(status);
  const position = () => {
    const people = $('shipping-people');
    if (people) people.append(panel);
    else $('destination-details')?.after(panel);
  };
  position();
  document.addEventListener('shipsimple:simple-ready', position, {once:true});

  let timer, active, applying = false;
  function identity() {
    const state = getContext().state, settings = state?.shippingAssistance;
    if (!privateViewAllowed(state) || !settings?.verifyDeliveryAddress ||
        !settings.providerConnected || settings.environment !== 'production') return null;
    return JSON.stringify([privateViewIdentity(state), settings.revision]);
  }

  function review(value) {
    if (reviewRequired === value) return;
    reviewRequired = value;
    document.dispatchEvent(new CustomEvent('shipsimple:address-review',{detail:{requiresReview:value}}));
  }

  function reset() {
    clearTimeout(timer);
    active = null;
    panel.hidden = true;
    status.textContent = '';
    panel.replaceChildren(status);
    review(false);
  }

  function current(view) {
    return view === active && view.identity === identity() && sameAddress(view.input, address());
  }

  function display(text) {
    panel.replaceChildren(status);
    panel.hidden = false;
    status.textContent = text;
  }

  function action(view, id, label, work, primary = false) {
    const button = el('button', label, primary ? 'primary-button' : 'secondary-button');
    button.type = 'button';
    button.id = id;
    button.addEventListener('click', () => {
      if (!panel.contains(button) || !current(view)) return;
      if (view.type !== $('addressType').value) return schedule();
      work();
    });
    panel.append(button);
  }

  function accept(view, text) {
    view.input = address();
    view.type = $('addressType').value;
    view.accepted = true;
    display(text);
    review(false);
    status.focus({preventScroll:true});
  }

  function apply(view, suggestion) {
    applying = true;
    try {
      for (const [key, id] of Object.entries(fields)) {
        if (key === 'countryCode' || $(id).value === suggestion[key]) continue;
        $(id).value = suggestion[key];
        $(id).dispatchEvent(new Event('input', {bubbles:true}));
      }
      // The provider's home/business flag cannot classify a PO Box.
      if (view.type !== 'poBox' && typeof suggestion.residential === 'boolean') {
        const type = suggestion.residential ? 'residential' : 'commercial';
        if ($('addressType').value !== type) {
          $('addressType').value = type;
          $('addressType').dispatchEvent(new Event('change', {bubbles:true}));
        }
      }
    } finally {
      applying = false;
    }
    if (view === active && view.identity === identity())
      accept(view, 'Suggested delivery address applied. Check the apartment or suite with the customer.');
  }

  function showResult(view) {
    const {result, input} = view;
    const suggestion = result.suggested;
    view.type = $('addressType').value;
    const verified = result.status === 'verified';
    const typeChanged = view.type !== 'poBox' && typeof suggestion?.residential === 'boolean' &&
      suggestion.residential !== (view.type === 'residential');
    display(verified ? 'Delivery address checked.' : result.message);
    if (verified && !result.changed && !typeChanged) {
      review(false);
      return;
    }
    if (verified) status.textContent = 'Review the suggested delivery address with the customer.';
    review(true);
    const addLine = (label, value) => {
      const row = el('p', undefined, 'address-check-line');
      row.append(el('strong', label), el('span', value));
      panel.append(row);
    };
    addLine('Entered', line(input) + (typeChanged ? ' · ' + (view.type === 'residential' ? 'Residential' : 'Business') : ''));
    const dropsUnit = verified && input.street2 && !suggestion.street2;
    if (verified) {
      addLine('Suggested', line(suggestion) + (typeChanged ? ' · ' + (suggestion.residential ? 'Residential' : 'Business') : ''));
      if (dropsUnit) panel.append(el('p',
        'The suggestion leaves the apartment or suite line blank. Confirm the complete address with the customer.', 'address-unit-warning'));
    }
    action(view, 'keep-entered-address', verified ? 'Keep the address as entered' : 'I checked this address with the customer',
      () => accept(view, 'Customer-confirmed address kept. Carrier acceptance is still checked when shipping.'), !!dropsUnit);
    if (verified) action(view, 'use-verified-address', dropsUnit ? 'Use suggestion with blank second line' : 'Use suggested address',
      () => apply(view, suggestion), !dropsUnit);
  }

  async function check() {
    if (applying) return;
    const input = address(), key = identity();
    if (!key || !complete(input)) return reset();
    if (active && current(active)) {
      if (active.type !== $('addressType').value && active.result) showResult(active);
      return;
    }
    reset();
    const view = active = {identity:key, input, type:$('addressType').value};
    display('Checking the delivery address…');
    try {
      const result = await api('/api/addresses/verify', {address:input});
      if (!current(view)) return;
      if (result.environment !== 'production' || !sameAddress(result.original, input) ||
          !['verified','not_verified'].includes(result.status) ||
          (result.status === 'verified' && (!result.suggested || !complete(result.suggested) ||
            result.suggested.countryCode !== input.countryCode)))
        throw Error('The reply did not match the current address.');
      view.result = result;
      showResult(view);
    } catch (error) {
      if (!current(view)) return;
      review(false);
      view.type = $('addressType').value;
      display('The address check is unavailable. Check the address with the customer. ' + error.message);
      action(view, 'retry-delivery-check', 'Retry address check', () => {
        reset();
        void check();
        status.focus({preventScroll:true});
      });
    }
  }

  function schedule(delay = 1500) {
    if (applying) return;
    if (active && current(active)) {
      if (active.type === $('addressType').value) return;
      if (active.result && sameAddress(active.result.original, active.input)) {
        active.accepted = false;
        return showResult(active);
      }
      if (!active.accepted) {
        active.type = $('addressType').value;
        return;
      }
    }
    reset();
    const key = identity();
    if (key && complete(address())) timer = setTimeout(() => {
      if (key === identity()) void check();
    }, delay);
  }
  for (const id of [...Object.values(fields), 'addressType']) {
    const input = $(id);
    input?.addEventListener('input', () => schedule());
    input?.addEventListener('change', () => schedule());
    input?.addEventListener('blur', () => schedule(250));
  }
  $('confirm-reset')?.addEventListener('click', reset);
  for (const name of ['shipsimple:staff-needed','shipsimple:shipment-draft-restored'])
    document.addEventListener(name, reset);
  for (const name of ['shipsimple:state','shipsimple:staff','shipsimple:manager'])
    document.addEventListener(name, () => {
      if (active && !current(active)) reset();
    });
  return {check};
}

export function initShippingAssistance({api, getContext, refreshContext, setManagerFormDraft}) {
  const css = el('link');
  css.rel = 'stylesheet';
  css.href = './shipping-assistance-ui.css';
  document.head.append(css);
  installed = {api, getContext};
  initOptions({api, getContext, refreshContext, setManagerFormDraft});
  return initAddressCheck(installed);
}

function initOptions({api, getContext, refreshContext, setManagerFormDraft}) {
  const section=el('section',undefined,'counter-manager-section'),form=el('form');
  section.append(el('h3','Address checks & tracking'),el('p','Optional EasyPost services. Address checks send street, city, state, ZIP code and country. Provider fees may apply.','field-hint'));
  function checkbox(id,label){
    const wrapper=el('label',undefined,'checkbox-label'),input=el('input');
    input.type='checkbox';input.id=id;wrapper.append(input,el('span',label));form.append(wrapper);return input;
  }
  const verify=checkbox('enable-delivery-check','Check delivery addresses automatically after typing');
  const tracking=checkbox('enable-tracking-check','Let staff check tracking from saved shipments');
  const automatic=checkbox('enable-automatic-tracking','Check recent shipments automatically');
  const automaticHelp=el('p',undefined,'field-hint');automaticHelp.id='automatic-tracking-help';automatic.setAttribute('aria-describedby',automaticHelp.id);
  const save=el('button','Save address & tracking options','secondary-button'),result=el('p',undefined,'field-hint');
  save.type='submit';result.setAttribute('role','status');form.append(automaticHelp,save,result);section.append(form);$('manager-lock')?.before(section);
  const state=()=>getContext().state?.shippingAssistance;
  function availability(){
    const live=state()?.providerConnected&&state()?.environment==='production';
    automatic.disabled=!tracking.checked||!live;
    automaticHelp.textContent=live
      ? (tracking.checked?'ToughShip checks recent EasyPost shipments while the main store PC is running. Find alerts in Shipment history → Tracking to review.':'Allow staff tracking first to turn on automatic checks.')
      : 'Connect a live EasyPost account to use automatic tracking.';
  }
  let baseline, owner, dirty = false, pending;
  const identity = () => privateViewIdentity(getContext().state);
  const values = () => ({
    verifyDeliveryAddress:verify.checked,
    tracking:tracking.checked,
    automaticTracking:automatic.checked && tracking.checked
  });
  const same = (a,b) => a && b && Object.keys(values()).every(key => !!a[key] === !!b[key]);
  const draft = (changed, field) => {
    dirty = changed;
    setManagerFormDraft?.(form, changed, field);
  };
  function draw(settings) {
    baseline = settings;
    verify.checked = !!settings?.verifyDeliveryAddress;
    tracking.checked = !!settings?.tracking;
    automatic.checked = !!settings?.automaticTracking;
    draft(false);
  }
  function reflect() {
    const key = identity(), settings = state();
    if (owner !== key) {
      owner = key;
      result.textContent = '';
      pending = null;
      draw(settings);
    } else if (!pending && !dirty && !(baseline?.revision > settings?.revision)) {
      draw(settings);
    }
    const stale = baseline?.revision > settings?.revision;
    const conflict = dirty && settings?.revision !== baseline?.revision;
    if (conflict && !pending) result.textContent = 'Options changed in another window. Review the saved options before editing again.';
    const busy = !!pending;
    verify.disabled = tracking.disabled = busy || stale;
    availability();
    if (busy || stale) automatic.disabled = true;
    save.disabled = busy || conflict || stale;
    reload.textContent = stale ? 'Refresh saved options' : 'Use latest saved options';
    reload.hidden = !(conflict || stale) || busy;
    form.setAttribute('aria-busy', String(busy));
  }
  const reload = el('button','Use latest saved options','secondary-button');
  reload.type = 'button';
  reload.addEventListener('click', async () => {
    if (pending || owner !== identity()) return;
    if (baseline?.revision > state()?.revision) {
      const run = pending = {};
      reflect();
      try {
        await refreshContext({invalidateQuotes:false});
        if (pending !== run) return;
      } catch {
        if (pending === run) result.textContent = 'Options were saved. Refresh again to load them at the counter.';
        return;
      } finally {
        if (pending === run) { pending = null; reflect(); }
      }
    }
    draw(state());
    result.textContent = 'Showing the saved options.';
    reflect();
    verify.focus();
  });
  form.append(reload);
  form.addEventListener('change', event => {
    if (pending) return;
    if (!tracking.checked) automatic.checked = false;
    draft(!same(values(), baseline), event.target);
    result.textContent = '';
    reflect();
  });
  for (const name of ['shipsimple:state','shipsimple:manager','shipsimple:staff'])
    document.addEventListener(name, reflect);
  $('manager-dialog')?.addEventListener('close', () => {
    if (!$('manager-dialog').open) { owner = null; reflect(); }
  });
  reflect();

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (pending || save.disabled || owner !== identity() ||
        !privateViewAllowed(getContext().state, {owner:true,allowOwnerSetup:true})) return;
    const payload = {expectedRevision:baseline?.revision ?? 0, ...values()};
    if (automatic.disabled) payload.automaticTracking = false;
    const run = pending = {};
    const current = () => pending === run && owner === identity();
    reflect();
    result.textContent = 'Saving address and tracking options…';
    try {
      let saved;
      try {
        saved = await api('/api/shipping-assistance', payload);
      } catch (error) {
        if (!current()) return;
        if (error.status && error.status < 500 && error.code !== 'ASSISTANCE_SETTINGS_CHANGED') throw error;
        const latest = await refreshContext({invalidateQuotes:false});
        if (!current()) return;
        saved = latest.shippingAssistance;
        if (saved?.revision !== payload.expectedRevision + 1 || !same(saved,payload)) throw error;
        draw(saved);
        result.textContent = 'Confirmed the saved address and tracking options.';
        return;
      }
      if (!current()) return;
      draw(saved);
      try {
        await refreshContext({invalidateQuotes:false});
        if (current()) result.textContent = 'Address and tracking options saved.';
      } catch {
        if (current()) result.textContent = 'Options saved. Refresh to load them at the counter.';
      }
    } catch (error) {
      if (current()) result.textContent = error.message;
    } finally {
      if (pending === run) {
        pending = null;
        reflect();
      }
    }
  });
}

export function createTrackingPanel(job){return installed?createSavedTrackingPanel(job,installed):null;}
export function openTrackingIssues(options={}){if(!installed)return false;trackingInbox??=initTrackingInbox({...installed,...options});return trackingInbox.open();}
