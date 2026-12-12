import {clockHeaderStatus, clockEmployeeKey} from './staff-clock-status.mjs';
import {icon} from './counter-icons.mjs';

const el = (tag, text, css) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (css) node.className = css;
  return node;
};

/** The header only submits an action in response to an explicit button click. */
export function initStaffClockHeader({
  parent, actions, api, getContext, refreshContext, announce = () => {},
  openClock = () => document.getElementById('station-staff')?.click()
} = {}) {
  const row = el('div', undefined, 'sg-clock-row');
  const status = el('span', 'Checking time clock…', 'sg-clock-status');
  const button = el('button', undefined, 'sg-top-button sg-clock-action');
  const label = el('span', 'Time clock');
  row.id = 'staff-clock-header';
  status.id = 'staff-header-clock-status';
  status.setAttribute('aria-live', 'off');
  button.id = 'staff-header-clock-action';
  button.type = 'button';
  button.setAttribute('aria-describedby', status.id);
  button.append(icon('clock', 16), label);
  row.append(status);
  parent.append(row);
  actions.append(button);

  let sample = null, sampledAt = 0, key = null, stale = true;
  let reading = null, acting = null, pending = null, refreshQueued = false;
  let pollTimer, tickTimer, stopped = false;
  const online = () => document.body.dataset.hubOffline !== 'true';
  function employee() {
    const staff = getContext()?.state?.staff;
    const person = staff?.current;
    if (!person || staff.signInRequired || (Number.isFinite(person.expiresAt) && person.expiresAt <= Date.now())) return null;
    return clockEmployeeKey(staff);
  }
  const current = () => !stopped && key !== null && key === employee();
  const elapsed = () => clockHeaderStatus(sample, performance.now() - sampledAt);

  function setAction(text, title) {
    if (label.textContent !== text) label.textContent = text;
    button.title = title;
  }

  function paint() {
    const visible = current();
    row.hidden = button.hidden = !visible;
    button.disabled = !visible || !!acting || !!reading || !online();
    if (!visible) {
      status.textContent = '';
      row.dataset.clockPhase = 'unknown';
      return;
    }
    const view = elapsed();
    const unavailable = stale || !online();
    const text = !online() ? 'Time clock offline' : stale ?
      (reading ? 'Checking time clock…' : 'Clock status unavailable') : view.text;
    if (status.textContent !== text) status.textContent = text;
    row.dataset.clockPhase = unavailable ? 'unknown' : view.phase;
    if (pending && !pending.notFound) {
      setAction('Check saved clock action', 'Check whether the original clock action was saved.');
    } else if (sample?.maintenanceRequired) {
      setAction('Time clock', 'Open your saved time clock and history.');
    } else if (pending) {
      setAction(pending.payload.action === 'in' ? 'Retry Clock in' : 'Retry End break', 'Send the same clock action again.');
    } else if (stale) {
      setAction('Check status', 'Refresh your time clock status.');
    } else {
      setAction(view.button, view.action === 'in' ? 'Start your time record now. Signing in does not clock you in.' :
        view.action === 'break_end' ? 'Record the end of your current break now.' : 'Open your saved time clock and history.');
    }
  }

  function accept(value) {
    sample = value;
    sampledAt = performance.now();
    stale = false;
  }

  // A register update can arrive before our own write response. Queue a read
  // for that case without invalidating the outstanding receipt or its retry ID.
  async function readStatus() {
    if (!current() || !online() || document.hidden) return;
    if (acting) { refreshQueued = true; return; }
    const read = reading = {};
    paint();
    try {
      const value = await api('/api/staff/state', undefined, 'GET');
      if (reading !== read || !current()) return;
      if (clockEmployeeKey(value) === key) accept(value);
      else {
        stale = true;
        await refreshContext?.({invalidateQuotes:false});
      }
    } catch {
      if (reading === read) stale = true;
    } finally {
      if (reading === read) { reading = null; paint(); }
    }
  }

  function identityChanged() {
    const who = employee();
    if (who !== key) {
      key = who;
      reading = acting = pending = sample = null;
      refreshQueued = false;
      stale = true;
    }
    if (!online()) { reading = null; stale = true; }
    paint();
    if (current() && !acting) void readStatus();
  }

  async function checkOriginal({payload}) {
    const params = new URLSearchParams({action:payload.action, expectedShiftId:payload.expectedShiftId ?? 'none'});
    const path = '/api/staff/clock/requests/' + encodeURIComponent(payload.requestId) + '?' + params;
    const found = await api(path, undefined, 'GET');
    if (found?.recorded !== true) throw Error('The saved clock action could not be confirmed.');
  }

  async function perform(request, lookup) {
    const operation = acting = {};
    const ownsReply = () => acting === operation && current();
    paint();
    try {
      if (lookup) {
        await checkOriginal(request);
        if (!ownsReply()) return;
        stale = refreshQueued = true;
        announce('Your original clock action is saved.');
      } else {
        const value = await api('/api/staff/clock', request.payload);
        if (!ownsReply()) return;
        if (clockEmployeeKey(value) !== key) {
          stale = true;
          request.notFound = false;
          return;
        }
        accept(value);
        announce(request.payload.action === 'in' ? 'You are clocked in.' : 'Your break has ended.');
      }
      pending = null;
      await refreshContext?.({invalidateQuotes:false});
    } catch (error) {
      if (!ownsReply()) return;
      if (!pending) {
        // A failed context read does not undo a confirmed action.
        refreshQueued = true;
      } else if (lookup) {
        if (error.code === 'STAFF_CLOCK_REQUEST_NOT_FOUND') {
          request.notFound = true;
          announce('No saved result was found yet. Choose Retry to send the original action again.');
        } else announce(error.message || 'The saved clock action could not be checked.');
      } else if (!error.ambiguous && error.status >= 400 && error.status < 500 && ![408,429].includes(error.status)) {
        pending = null;
        stale = refreshQueued = true;
        announce(error.message || 'Check your time clock before continuing.');
      } else {
        request.notFound = false;
        stale = true;
        announce('The reply was interrupted. Choose Check saved clock action.');
      }
    } finally {
      if (acting === operation) {
        acting = null;
        paint();
        if (refreshQueued) { refreshQueued = false; void readStatus(); }
      }
    }
  }

  button.addEventListener('click', () => {
    if (button.disabled || !current() || !online()) return;
    if (pending && !pending.notFound) return perform(pending, true);
    if (sample?.maintenanceRequired) return openClock();
    if (pending) return perform(pending, false);
    if (stale) return readStatus();
    const {action} = elapsed();
    if (!action) return openClock();
    pending = {payload:{
      requestId:crypto.randomUUID(), action, expectedStaffId:sample.current.id,
      expectedShiftId:sample.current.shift?.id || null
    }};
    return perform(pending, false);
  });

  function pause() {
    reading = null;
    clearInterval(tickTimer);
    clearInterval(pollTimer);
    pollTimer = tickTimer = null;
  }
  function resume() {
    if (stopped || document.hidden || tickTimer) return;
    tickTimer = setInterval(paint, 1000);
    pollTimer = setInterval(() => { if (!acting && !reading) void readStatus(); }, 30000);
    identityChanged();
  }
  for (const event of ['shipsimple:state', 'shipsimple:staff', 'shipsimple:staff-entry'])
    document.addEventListener(event, identityChanged);
  document.addEventListener('shipsimple:shared-update', event => {
    if ((event.detail?.domains || []).some(domain => domain === 'staff' || domain === 'all')) void readStatus();
  });
  document.addEventListener('visibilitychange', () => document.hidden ? pause() : resume());
  window.addEventListener('pagehide', event => { stopped = !event.persisted; pause(); });
  window.addEventListener('pageshow', resume);
  resume();
  return {refresh:identityChanged};
}
