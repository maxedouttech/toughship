import { linkCurrentRentalPayments, paperworkComplete, rentalPeriod, rentalReview, rentalStatus } from './mailbox-rental.mjs';
export { linkCurrentRentalPayments } from './mailbox-rental.mjs';
import { createMailSourceRecovery } from './mail-source-recovery-ui.mjs';
import { initPickupBundles } from './mail-pickup-bundle-ui.mjs';
import { recordConsent, recordSaved, windowScopeCopy } from './record-scope-copy.mjs';
import { mailEmailStatus } from './mail-email-status.mjs';
import { watchSharedList } from './shared-refresh.mjs';
import { createMailboxWall } from './mailbox-wall-ui.mjs';
import { privateViewIdentity, privateViewCurrent, privateViewAllowed } from './private-view-scope.mjs';
import { captureCounterReplyScope } from './counter-session-core.mjs';
// Incoming custody and mailbox rentals. The local service owns prices and paid status.
import { parseMailboxNumbers, rentalPeriodLabel, mailboxSetupState } from './mailbox-setup-core.mjs';
import { classifyReturnTracking } from './return-labels-core.mjs';
const node = (tag, value, css) => {
  const el = document.createElement(tag);
  if (value !== undefined) el.textContent = String(value);
  if (css) el.className = css;
  return el;
};
const money = (value) =>
  Number.isSafeInteger(value)
    ? new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value / 100)
    : 'Not set';
const valueText = (value) =>
  value === undefined || value === null || value === '' ? 'Not recorded' : String(value);
const names = (value) =>
  Array.isArray(value)
    ? value.map((item) => (typeof item === 'string' ? item : item?.name)).filter(Boolean)
    : [];
const nameLines = (value) => [
  ...new Set(
    String(value || '')
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean)
  ),
];
const CARRIERS = { fedex: 'FedEx', ups: 'UPS', usps: 'USPS', dhl: 'DHL', other: 'Other' };
const PACKAGE_STATUS = {
  received: 'Waiting for pickup',
  picked_up: 'Picked up',
  forwarded: 'Forwarded — staff handoff recorded',
  cancelled: 'Cancelled',
};
const CHARGE_STATUS = {
  pending: 'Payment needed',
  paid: 'Paid in register',
  waived: 'Waived by manager',
  no_charge: 'No charge',
  cancelled: 'Cancelled',
  superseded: 'Replaced by updated charge',
  payment_reversed: 'Payment refunded — payment needed',
};
function requestFor() {
  let previous;
  return (payload) => {
    const fingerprint = JSON.stringify(payload);
    if (previous?.fingerprint !== fingerprint) previous = { fingerprint, id: crypto.randomUUID() };
    return { ...payload, requestId: previous.id };
  };
}
function cents(value, id) {
  const raw = String(value).trim();
  if (!/^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/.test(raw))
    throw Object.assign(new Error('Enter a price such as 4.50. Enter 0 only when this service is free.'), {
      focusId: id,
    });
  const [whole, fraction = ''] = raw.split('.');
  return Number(BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0')));
}
function integer(value, id, { min = 0, max = 3650 } = {}) {
  const result = Number(value);
  if (!/^\d+$/.test(String(value).trim()) || !Number.isSafeInteger(result) || result < min || result > max)
    throw Object.assign(new Error(`Enter a whole number from ${min} to ${max}.`), { focusId: id });
  return result;
}
function dollars(value) {
  return Number.isSafeInteger(value)
    ? `${Math.floor(value / 100)}.${String(value % 100).padStart(2, '0')}`
    : '';
}
function dateTime(value) {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : String(value);
}

export function initMailServices({
  api,
  getContext,
  openRegister,
  openExtras,
  openShelfLabel,
  lookupShelfCode,
} = {}) {
  let promotingDialog = false;
  const pickupGroups = initPickupBundles({ api, getContext, openRegister, lookupShelfCode });
  if (typeof api !== 'function' || typeof getContext !== 'function')
    throw new TypeError('Mail services require the local counter connection.');
  const stylesheet = node('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = new URL('./mail-services-ui.css', import.meta.url).href;
  document.head.append(stylesheet);
  const dialog = node('dialog', undefined, 'ms-dialog');
  dialog.id = 'ms-dialog';
  dialog.setAttribute('aria-labelledby', 'ms-title');
  const heading = node('header', undefined, 'ms-heading'),
    titles = node('div');
  titles.append(node('p', 'LOCAL COUNTER SERVICES', 'ms-kicker'));
  const title = node('h2', 'Incoming packages');
  title.id = 'ms-title';
  title.tabIndex = -1;
  const signedIn = node('p', undefined, 'ms-current-employee');
  signedIn.id = 'ms-current-employee';
  titles.append(
    title,
    node('p', 'Receive a package, find it again, and record who collected it.', 'ms-subtitle'),
    signedIn
  );
  const close = button('Close');
  close.id = 'ms-close';
  close.setAttribute('aria-label', 'Close incoming packages and mailboxes');
  const headerActions = node('div', undefined, 'ms-heading-actions');
  for (const [label, id, target] of [
    ['Switch employee', 'ms-switch-employee', 'staff-switch'],
    ['Lock register', 'ms-lock-register', 'staff-lock'],
  ]) {
    const action = button(label, () => document.getElementById(target)?.click());
    action.id = id;
    headerActions.append(action);
  }
  headerActions.append(close);
  heading.append(titles, headerActions);
  const identity = node('div', undefined, 'ms-identity'),
    staffField = field('Your initials / name', 'staff', { required: true, maxLength: 40 });
  const staffInput = staffField.input;
  identity.append(
    staffField.wrapper,
    node(
      'p',
      'Enter your initials once so saved entries show who handled the package. Staff sign-in is separate.',
      'ms-help'
    )
  );
  const summary = node('div', undefined, 'ms-summary');
  summary.id = 'ms-summary';
  const nav = node('nav', undefined, 'ms-tabs');
  nav.setAttribute('aria-label', 'Mail services');
  const packagesTab = button('Incoming packages', () => leave(() => latestList('packages')), 'ms-tab'),
    mailboxesTab = button('Mailboxes', () => leave(() => latestList('mailboxes')), 'ms-tab');
  packagesTab.id = 'ms-tab-packages';
  mailboxesTab.id = 'ms-tab-mailboxes';
  nav.append(packagesTab, mailboxesTab);
  if (typeof openExtras === 'function') {
    const extras = button(
      'Renewals due',
      () =>
        leave(() => {
          dialog.close();
          openExtras({ tab: 'renewals' });
        }),
      'ms-tab'
    );
    extras.id = 'ms-tab-extras';
    nav.append(extras);
  }
  const setupTab = button('Mailbox setup', () => leave(() => latestList('setup')), 'ms-tab');
  setupTab.id = 'ms-tab-setup';
  setupTab.hidden = true;
  nav.append(setupTab);
  const notifications = node('section', undefined, 'ms-connection-note');
  notifications.id = 'ms-notifications';
  notifications.setAttribute('role', 'status');
  const alert = node('p', undefined, 'ms-error');
  alert.id = 'ms-error';
  alert.hidden = true;
  alert.tabIndex = -1;
  alert.setAttribute('role', 'alert');
  const content = node('div', undefined, 'ms-content');
  content.id = 'ms-content';
  const printSheet = node('article', undefined, 'ms-print-sheet');
  printSheet.id = 'ms-print-sheet';
  printSheet.hidden = true;
  const leavePanel = node('section', undefined, 'ms-leave');
  leavePanel.id = 'ms-leave';
  leavePanel.hidden = true;
  leavePanel.setAttribute('role', 'alert');
  leavePanel.append(
    node('h3', 'Keep your unfinished changes?'),
    node('p', windowScopeCopy() + ' Keep editing, or discard them before leaving.')
  );
  const keepEditing = button(
      'Keep editing',
      () => {
        leavePanel.hidden = true;
        pendingLeave = null;
        const target = lastEdited?.isConnected ? lastEdited : content.querySelector('#mw-title');
        target?.focus();
      },
      'ms-button ms-primary'
    ),
    discard = button('Discard changes', () => {
      const next = pendingLeave;
      clearDraft();
      if (next) Promise.resolve(next()).catch(showError);
    });
  leavePanel.append(keepEditing, discard);
  const sharedNotice = node('section', undefined, 'ms-notice ms-shared-changes');
  sharedNotice.id = 'ms-shared-changes';
  sharedNotice.hidden = true;
  sharedNotice.setAttribute('role', 'status');
  const sharedCopy = node('p');
  sharedNotice.append(
    sharedCopy,
    button('Show latest details', () => leave(refreshLatest), 'ms-button ms-primary')
  );
  dialog.append(
    heading,
    identity,
    summary,
    nav,
    notifications,
    alert,
    sharedNotice,
    leavePanel,
    content,
    printSheet
  );
  document.body.append(dialog);
  const originalPayments = createMailSourceRecovery({ api, getContext, openRegister, dialog });
  let state = null,
    currentView = 'packages',
    currentId = null,
    busy = false,
    generation = 0,
    loadSequence = 0,
    managerTimer = null,
    buttonStates = new Map(),
    dirty = false,
    pendingLeave = null,
    lastEdited = null,
    mailboxView = 'wall',
    mailboxWall = null,
    mailboxPosition = null,
    suspendedTask = null,
    intakeIdentity = null,
    intakeEmployee = null,
    pendingIntake = null,
    currentSignature = null;
  // Owner expiry temporarily empties permissions. Bind the hidden draft to
  // the sign-in and station, and check the refreshed grant separately.
  function clerkIdentity(context = getContext()?.state) {
    return context?.staff?.current ? captureCounterReplyScope(context).staff : null;
  }
  function sameClerk(identity, context = getContext()?.state) {
    return dialog.open && document.body.dataset.staffEntryRequired !== 'true' &&
      document.body.dataset.hubOffline !== 'true' &&
      !!identity && clerkIdentity(context) === identity && privateViewAllowed(context);
  }
  function clerkAccess(identity, context = getContext()?.state) {
    return sameClerk(identity, context) && context.staff.permissions?.includes('counter') &&
      !context.staff.maintenanceRequired;
  }
  function currentIntake() {
    const view = generation, clerk = intakeIdentity;
    return () => view === generation && dialog.open && (!clerk || clerkAccess(clerk));
  }
  function sameRental(mailboxId, leaseId) {
    return state?.leases?.some(
      (lease) => lease.id === leaseId && lease.mailboxId === mailboxId && lease.status === 'active'
    );
  }
  // A staff lock keeps ordinary unfinished entry in this window's memory only.
  // Owner setup and document-review fields are deliberately never resumed.
  function captureTask() {
    const ordinary =
      currentView === 'receive'
        ? '[id^="ms-receive-"]'
        : currentView === 'lease' || currentView === 'renew'
          ? '[id^="ms-lease-"]'
          : currentView === 'package'
            ? '[id^="ms-pickup-"],#ms-signature-consent'
            : null;
    const fields = ordinary
      ? [...content.querySelectorAll(ordinary)]
          .filter((input) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(input.tagName))
          .map((input) => ({ id: input.id, value: input.value, checked: input.checked }))
      : [];
    return {
      view: currentView,
      id: currentId,
      intakeEmployee,
      selectedLeaseId: content.querySelector('#ms-receive-mailbox')?.dataset.leaseId,
      dirty: fields.length > 0 && dirty,
      fields,
      signature: currentView === 'package' ? currentSignature?.value() : null,
      focusId: document.activeElement?.id || '',
    };
  }
  function suspendTask() {
    if (!dialog.open || busy ||
        !['packages', 'mailboxes', 'receive', 'lease', 'renew', 'package', 'lease-detail'].includes(currentView))
      return;
    suspendedTask = captureTask();
  }
  // A failed resume only retains this ordinary entry in the current dialog.
  // Leaving the view or changing sign-in makes the read retry obsolete.
  async function reopenEntry(saved) {
    const view = beginView('resuming', ['lease', 'renew'].includes(saved.view) ? 'mailboxes' : 'packages');
    const clerk = clerkIdentity();
    const isCurrent = () => generation === view && clerkAccess(clerk);
    async function retry() {
      try {
        if (await load({ isCurrent })) await resumeTask(saved, { isCurrent });
      } catch (error) {
        if (!isCurrent()) return;
        content.replaceChildren(
          node('p', 'Your unfinished entry is kept until you leave this screen or switch employees.', 'ms-notice'),
          button('Retry opening my unfinished entry', () => run(retry), 'ms-button ms-primary')
        );
        throw error;
      }
    }
    await retry();
  }
  async function resumeTask(saved, { ownerEnded = false, isCurrent } = {}) {
    if (saved.intakeEmployee && saved.intakeEmployee !== getContext()?.state?.staff?.current?.id) return;
    if (saved.view === 'receive') receiveForm();
    else if (saved.view === 'lease') leaseForm({});
    else if (saved.view === 'renew') {
      const lease = state?.leases?.find((item) => item.id === saved.id);
      if (lease && rentalStatus(lease, today()).localRenewal)
        leaseForm({ lease });
      else {
        await showMailboxes();
        return;
      }
    } else if (saved.view === 'package' && saved.id) {
      if (!(await showPackage(saved.id, { isCurrent }))) return;
    } else if (saved.view === 'lease-detail' && saved.id) await showLease(saved.id);
    else if (saved.view === 'mailboxes') await showMailboxes();
    else await showPackages();
    intakeEmployee = ownerEnded ? getContext()?.state?.staff?.current?.id : saved.intakeEmployee;
    const selectedBox = saved.fields.find((field) => field.id === 'ms-receive-mailbox')?.value;
    const changedRental = !!saved.selectedLeaseId && !sameRental(selectedBox, saved.selectedLeaseId);
    const pickup = content.querySelector('#ms-pickup-person');
    if (saved.view === 'package' && !pickup) return;
    const previousPerson = saved.fields.find((field) => field.id === 'ms-pickup-person')?.value;
    const changedPickup = pickup && previousPerson &&
      ![...pickup.options].some((option) => option.value === previousPerson);
    const typedDisabled = pickup && state?.settings?.typedSignatureAllowed !== true &&
      saved.fields.some((field) => field.id === 'ms-pickup-signature-method' && field.value === 'typed');
    // Never restore the old name or silently select a replacement tenant.
    let fields = saved.fields;
    if (changedRental)
      fields = fields.filter((field) => ['ms-receive-tracking', 'ms-receive-carrier', 'ms-receive-shelf', 'ms-receive-kind'].includes(field.id));
    else if (changedPickup) fields = [];
    else if (typedDisabled) fields = fields.filter((field) => field.id === 'ms-pickup-person');
    for (const field of fields) {
      const input = document.getElementById(field.id);
      if (!input || !content.contains(input) || input.type === 'checkbox') continue;
      input.value = field.value;
      if (input.tagName === 'SELECT') input.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const others = content.querySelector('#ms-receive-authorized');
    if (others?.value.trim()) {
      others.dispatchEvent(new Event('input', { bubbles: true }));
      others.closest('details').open = true;
    }
    for (const field of fields) {
      const input = document.getElementById(field.id);
      if (!input || !content.contains(input)) continue;
      if (input.type === 'checkbox')
        input.checked = field.id === 'ms-pickup-identity' ? false : field.checked;
      else input.value = field.value;
    }
    // Restoring optional dates happens after the plan selection event.
    content.querySelector('#ms-lease-start')?.dispatchEvent(new Event('input', { bubbles: true }));
    if (saved.signature && !changedPickup && !typedDisabled) currentSignature?.restore(saved.signature);
    dirty = !!fields.length && saved.dirty;
    const focus = changedPickup ? pickup : document.getElementById(changedRental ? 'ms-receive-mailbox' : saved.focusId);
    if (focus && content.contains(focus)) {
      lastEdited = focus;
      focus.focus();
    }
    if (saved.fields.length) {
      let message = 'Your unfinished details are kept. Check the customer and continue.';
      if (changedRental)
        message = 'The mailbox rental changed. Choose the mailbox again and check the customer before saving.';
      else if (changedPickup)
        message = 'The authorized pickup list changed. Check the person’s identity and obtain a new signature.';
      else if (typedDisabled)
        message = 'Typed signatures are no longer allowed. Check the pickup person’s identity and collect a new signature on screen if needed.';
      else if (saved.view === 'package')
        message = 'Your unfinished details and signature are kept. Check the pickup person’s identity before releasing the package.';
      const note = node('p', (ownerEnded ? 'Owner access ended. ' : '') + message, 'ms-notice');
      note.id = 'ms-resumed-task';
      note.setAttribute('role', 'status');
      content.prepend(note);
    }
  }
  function clearMailboxWall() {
    mailboxWall?.destroy();
    mailboxWall = null;
  }
  const local = () => !!getContext()?.state;
  const managerSession = () => {
    const access = getContext()?.state?.manager;
    return access?.unlocked === true && (!Number.isFinite(access.expiresAt) || access.expiresAt > Date.now());
  };
  const manager = () => state?.manager === true && managerSession();
  const today = () => {
    const zone = getContext()?.state?.settings?.origin?.timeZone;
    const parts = new Intl.DateTimeFormat('en-CA', {
      ...(zone ? { timeZone: zone } : {}),
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const part = (key) => parts.find((item) => item.type === key)?.value;
    return `${part('year')}-${part('month')}-${part('day')}`;
  };
  function button(label, action, css = 'ms-button') {
    const el = node('button', label, css);
    el.type = 'button';
    if (action) el.addEventListener('click', action);
    return el;
  }
  function field(
    label,
    id,
    { type = 'text', value = '', required = false, maxLength = 350, options, placeholder, help } = {}
  ) {
    const wrapper = node('label', label),
      input = node(options ? 'select' : type === 'textarea' ? 'textarea' : 'input');
    input.id = 'ms-' + id;
    if (options)
      for (const item of options) {
        const option = new Option(item.label ?? item[1], item.value ?? item[0]);
        option.disabled = !!item.disabled;
        input.append(option);
      }
    else if (type === 'textarea') {
      input.rows = 3;
      input.maxLength = maxLength;
    } else {
      input.type = type;
      input.maxLength = maxLength;
    }
    if (placeholder) input.placeholder = placeholder;
    input.value = value ?? '';
    input.required = required;
    input.autocomplete = 'off';
    wrapper.htmlFor = input.id;
    wrapper.append(input);
    if (help) wrapper.append(node('span', help, 'ms-help'));
    return { wrapper, input };
  }
  function check(label, id, { checked = false, required = false } = {}) {
    const wrapper = node('label', undefined, 'ms-check'),
      input = node('input');
    input.type = 'checkbox';
    input.id = 'ms-' + id;
    input.checked = checked;
    input.required = required;
    wrapper.htmlFor = input.id;
    wrapper.append(input, node('span', label));
    return { wrapper, input };
  }
  function form() {
    const el = node('form', undefined, 'ms-form');
    el.noValidate = true;
    return el;
  }
  function panel(label, copy) {
    const el = node('section', undefined, 'ms-panel');
    el.append(node('h3', label));
    if (copy) el.append(node('p', copy, 'ms-panel-copy'));
    return el;
  }
  function clearError() {
    alert.hidden = true;
    alert.textContent = '';
  }
  function showError(error) {
    alert.textContent = error?.message || String(error || 'This action could not be completed.');
    alert.hidden = false;
    const target = error?.focusId ? document.getElementById(error.focusId) : null;
    if (target && dialog.contains(target)) {
      target.setAttribute('aria-invalid', 'true');
      target.focus();
    } else alert.focus();
  }
  function clearDraft() {
    dirty = false;
    pendingLeave = null;
    lastEdited = null;
    leavePanel.hidden = true;
  }
  function leave(action) {
    if (busy) return;
    if (!dirty) {
      Promise.resolve(action()).catch(showError);
      return;
    }
    pendingLeave = action;
    leavePanel.hidden = false;
    keepEditing.focus();
  }
  function actor() {
    const value = staffInput.value.trim();
    if (!value)
      throw Object.assign(new Error('Enter your initials or name before saving this action.'), {
        focusId: 'ms-staff',
      });
    return value;
  }
  function lock(value) {
    busy = value;
    dialog.setAttribute('aria-busy', String(value));
    if (value) {
      buttonStates = new Map(
        [...dialog.querySelectorAll('button,input,select,textarea')].map((el) => [el, el.disabled])
      );
      for (const el of buttonStates.keys()) el.disabled = true;
    } else {
      for (const [el, disabled] of buttonStates) if (el.isConnected) el.disabled = disabled;
      buttonStates.clear();
    }
  }
  async function run(operation, { sourceForm } = {}) {
    if (busy || !local()) return;
    if (sourceForm && !sourceForm.reportValidity()) return;
    clearError();
    lock(true);
    let failed;
    try {
      await operation();
    } catch (error) {
      failed = error;
    } finally {
      lock(false);
    }
    if (failed) showError(failed);
  }
  async function call(path, payload, method = 'POST') {
    if (!local()) throw new Error('Open the installed Windows app to use local mail services.');
    return api('/api/mail-services' + path, payload, method);
  }
  function beginView(view, tab = 'packages') {
    generation++;
    if (!['lease', 'renew', 'lease-detail'].includes(view)) mailboxPosition = null;
    intakeIdentity = ['receive', 'lease', 'renew'].includes(view) ? clerkIdentity() : null;
    intakeEmployee = null;
    pendingIntake = null;
    clearMailboxWall();
    currentSignature = null;
    currentView = view;
    dialog.dataset.ownerSettings = String(
      ['mailbox-setup', 'mailbox-batch', 'mailbox-editor', 'plan-editor', 'settings'].includes(view)
    );
    currentId = null;
    clearDraft();
    clearError();
    content.replaceChildren();
    summary.hidden = tab === 'mailboxes' || tab === 'setup';
    notifications.hidden = tab !== 'packages';
    title.textContent =
      tab === 'setup' ? 'Set up mailboxes' : tab === 'mailboxes' ? 'Mailboxes' : 'Incoming packages';
    heading.querySelector('.ms-subtitle').textContent =
      tab === 'setup'
        ? 'Add your mailbox numbers, then set the rental prices.'
        : tab === 'mailboxes'
          ? 'See every mailbox, open a rental or find a space for a new customer.'
          : 'Receive a package, find it again, and record who collected it.';
    for (const [el, active] of [
      [packagesTab, tab === 'packages'],
      [mailboxesTab, tab === 'mailboxes'],
      [setupTab, tab === 'setup'],
    ]) {
      el.classList.toggle('is-current', active);
      el.setAttribute('aria-current', active ? 'page' : 'false');
    }
    return generation;
  }
  function renderSummary() {
    summary.replaceChildren();
    for (const [label, value] of [
      ['Waiting for pickup', state?.summary?.receivedCount ?? 0],
      ['Active mailbox rentals', state?.summary?.activeLeases ?? 0],
      ['Pending charges', money(state?.summary?.pendingChargeCents)],
    ]) {
      const card = node('div');
      card.append(node('span', label), node('strong', value));
      summary.append(card);
    }
    notifications.replaceChildren(node('p', 'Checking customer email status…'));
    loadEmailStatus();
  }
  async function loadEmailStatus() {
    const sequence = loadSequence,
      viewer = getContext()?.state?.staff?.current?.id;
    let email;
    try {
      email = await api('/api/notifications', undefined, 'GET');
    } catch {}
    if (
      sequence !== loadSequence ||
      !dialog.open ||
      getContext()?.state?.staff?.current?.id !== viewer ||
      getContext()?.state?.staff?.signInRequired
    )
      return;
    const open = button(
      'Customer emails',
      () =>
        leave(() => {
          dialog.close();
          document.dispatchEvent(new CustomEvent('shipsimple:email-open', { detail: { outbox: true } }));
        }),
      'ms-button'
    );
    open.id = 'ms-open-emails';
    notifications.replaceChildren(node('p', mailEmailStatus(email, 'package')), open);
  }
  function hideManagerData() {
    mailboxPosition = null;
    const clerk = intakeIdentity;
    const saved = !busy && dirty && sameClerk(clerk) ? captureTask() : null;
    intakeIdentity = null;
    intakeEmployee = null;
    pendingIntake = null;
    dialog.dataset.ownerSettings = 'false';
    clearTimeout(managerTimer);
    managerTimer = null;
    generation++;
    loadSequence++;
    clearMailboxWall();
    clearDraft();
    state = null;
    setupTab.hidden = true;
    printSheet.replaceChildren();
    printSheet.hidden = true;
    clearError();
    for (const input of content.querySelectorAll('input,textarea,select')) {
      input.value = '';
      if ('checked' in input) input.checked = false;
    }
    currentView = 'owner-expired';
    currentId = null;
    if (dialog.open)
      content.replaceChildren(
        node(
          'p',
          'Manager access ended. Document references and setup fields are hidden. Choose Incoming packages or Mailboxes to continue, or reopen Store setup to unlock manager access.',
          'ms-notice'
        )
      );
    if (saved) {
      pendingIntake = { clerk, saved, view: generation };
      content.append(button('Retry opening my unfinished entry', () => restoreIntake(true)));
      restoreIntake();
    }
  }
  function restoreIntake(retry = false) {
    const pending = pendingIntake;
    if (!pending || busy) return;
    const { clerk, saved, view } = pending;
    const current = () => pendingIntake === pending && view === generation && sameClerk(clerk);
    if (!current()) {
      pendingIntake = null;
      return;
    }
    const ordinaryAccess = context => clerkAccess(clerk, context) &&
      context.manager?.unlocked === false && context.staff.ownerUnlocked !== true;
    // The connected session sends another state event when the clerk's
    // permissions arrive. Keep all fields off screen during that interval.
    if (!retry && !ordinaryAccess(getContext()?.state)) return;
    void run(async () => {
      const context = retry ? await api('/api/session', undefined, 'GET') : getContext()?.state;
      const isCurrent = () => current() && ordinaryAccess(context) &&
        (retry || ordinaryAccess(getContext()?.state));
      if (!isCurrent()) return;
      if (await load({ isCurrent })) await resumeTask(saved, { ownerEnded: true });
    });
  }
  function scheduleOwner() {
    clearTimeout(managerTimer);
    const until = getContext()?.state?.manager?.expiresAt;
    if (dialog.open && state?.manager && managerSession() && Number.isFinite(until))
      managerTimer = setTimeout(
        () => {
          if (!dialog.open) return;
          if (managerSession()) scheduleOwner();
          else hideManagerData();
        },
        Math.max(1, Math.min(until - Date.now() + 5, 2147483647))
      );
  }
  async function load({ isCurrent } = {}) {
    const sequence = ++loadSequence;
    if (!local() || (isCurrent && !isCurrent())) return null;
    const response = await call('', undefined, 'GET');
    if (sequence !== loadSequence || !dialog.open || (isCurrent && !isCurrent())) return null;
    if (response.manager && !managerSession()) {
      hideManagerData();
      return null;
    }
    state = response;
    sharedNotice.hidden = true;
    setupTab.hidden = !manager();
    renderSummary();
    scheduleOwner();
    return response;
  }
  async function latestList(tab) {
    await run(async () => {
      if (!(await load())) return;
      if (tab === 'packages') await showPackages();
      else if (tab === 'setup') showMailboxSetup();
      else await showMailboxes(mailboxPosition);
    });
  }
  async function refreshLatest() {
    const view = currentView,
      id = currentId;
    await run(async () => {
      if (!(await load())) return;
      if (view === 'package' && id) await showPackage(id);
      else if (view === 'lease-detail' && id) await showLease(id);
      else if (view === 'packages' || view === 'receive') await showPackages();
      else if (
        ['mailbox-setup', 'mailbox-editor', 'mailbox-batch', 'plan-editor', 'settings'].includes(view) &&
        manager()
      )
        showMailboxSetup();
      else await showMailboxes();
    });
  }
  function sharedChanged() {
    if (!dialog.open) return;
    sharedNotice.hidden = false;
    sharedCopy.textContent = dirty
      ? 'Store records have changed. Your unfinished details are kept.'
      : 'Store records have changed. Show the latest details before continuing.';
  }
  function localOnly() {
    state = null;
    summary.replaceChildren();
    notifications.textContent = '';
    content.replaceChildren(
      node(
        'div',
        'Incoming package records, mailbox rentals and register payments are available in the installed Windows app. This web preview does not read or save store records.',
        'ms-notice'
      )
    );
    identity.hidden = nav.hidden = true;
    clearError();
  }
  function addBack(label, action) {
    content.append(button(label, () => leave(action), 'ms-button ms-back'));
  }
  function empty(parent, message) {
    parent.append(node('p', message, 'ms-empty'));
  }
  function metadata(parent, entries) {
    const list = node('dl', undefined, 'ms-facts');
    for (const [label, value] of entries) {
      const row = node('div');
      row.append(node('dt', label), node('dd', valueText(value)));
      list.append(row);
    }
    parent.append(list);
    return list;
  }
  function badge(text, attention = false) {
    return node('span', text, attention ? 'ms-badge is-attention' : 'ms-badge');
  }
  function events(parent, list) {
    const details = node('details', undefined, 'ms-history');
    details.append(node('summary', 'Custody & record history'));
    const rows = node('ol');
    for (const event of list || []) {
      const item = node('li');
      item.append(
        node('strong', String(event.label || event.action || 'Saved action').replaceAll('_', ' ')),
        node('span', [dateTime(event.at || event.createdAt), event.staff].filter(Boolean).join(' · '))
      );
      if (event.note || event.reason) item.append(node('p', event.note || event.reason));
      rows.append(item);
    }
    if (!rows.children.length) rows.append(node('li', 'No saved events returned.'));
    details.append(rows);
    parent.append(details);
  }
  function packageCard(record, openRecord) {
    const article = node('article', undefined, 'ms-record'),
      info = node('div');
    info.append(
      node('h4', record.customerName || 'Incoming package'),
      node('p', record.trackingNumber || 'Tracking not recorded'),
      node(
        'small',
        [
          CARRIERS[record.carrier] || record.carrier,
          record.shelf ? 'Shelf ' + record.shelf : 'No shelf assigned',
          dateTime(record.receivedAt),
        ]
          .filter(Boolean)
          .join(' · ')
      ),
      badge(PACKAGE_STATUS[record.status] || record.status)
    );
    article.append(
      info,
      button('Open package', () => openRecord(record.id), 'ms-button ms-primary')
    );
    return article;
  }
  async function showPackages() {
    beginView('packages');
    if (!local()) {
      localOnly();
      return;
    }
    const toolbar = node('div', undefined, 'ms-toolbar');
    toolbar.append(
      node('h3', 'Packages waiting for pickup'),
      button(
        'Collect several packages',
        () =>
          leave(() => {
            dialog.close();
            pickupGroups.open();
          }),
        'ms-button ms-primary'
      ),
      button('+ Receive a package', () => receiveForm(), 'ms-button')
    );
    content.append(toolbar);
    const search = form(),
      query = field('Scan shelf label, name or tracking', 'package-search', {
        maxLength: 120,
        placeholder: 'Scan a shelf barcode, or type a name / tracking number',
        help: 'Results update as you type. Press Enter after scanning a shelf label.',
      }),
      closed = check('Include picked-up and cancelled packages', 'packages-include-closed'),
      submit = button('Find packages');
    submit.type = 'submit';
    search.classList.add('ms-search');
    search.append(query.wrapper, closed.wrapper, submit);
    const list = node('div', undefined, 'ms-record-list');
    list.id = 'ms-package-list';
    content.append(search, list);
    const initial = (state?.packages || []).filter((record) => record.status === 'received'),
      view = generation;
    let searchSequence = 0,
      searchTimer;
    const cancelSearch = () => {
      clearTimeout(searchTimer);
      searchSequence++;
      list.setAttribute('aria-busy', 'false');
    };
    const openRecord = (id) => {
      cancelSearch();
      return run(() => showPackage(id));
    };
    const render = (records) => {
      list.replaceChildren();
      for (const record of records) list.append(packageCard(record, openRecord));
      if (!list.children.length)
        empty(
          list,
          !query.input.value.trim() && !closed.input.checked && !initial.length
            ? 'No packages are waiting for pickup. Choose Receive a package when one arrives.'
            : 'No matching packages. Try the customer name or tracking number.'
        );
    };
    render(initial);
    async function findPackages({ scan = false } = {}) {
      const sequence = ++searchSequence,
        term = query.input.value.trim(),
        includeClosed = closed.input.checked,
        current = () =>
          dialog.open &&
          view === generation &&
          sequence === searchSequence &&
          query.input.value.trim() === term &&
          closed.input.checked === includeClosed;
      list.setAttribute('aria-busy', 'true');
      try {
        if (scan && typeof lookupShelfCode === 'function' && /^P-[A-F0-9]{14}$/i.test(term)) {
          const found = await lookupShelfCode(term);
          if (current()) await showPackage(found.packageId, { isCurrent: current });
          return;
        }
        const result = await call('/search', { query: term, view: 'packages', includeClosed });
        if (current()) render(result.records || []);
      } catch (error) {
        if (current()) {
          alert.textContent =
            error.message || 'The package search could not refresh. Try Find packages again.';
          alert.hidden = false;
        }
      } finally {
        if (current()) list.setAttribute('aria-busy', 'false');
      }
    }
    const updateSearch = () => {
      clearError();
      cancelSearch();
      const term = query.input.value.trim().toLowerCase();
      if (!closed.input.checked)
        render(
          initial.filter((record) =>
            [
              record.customerName,
              record.trackingNumber,
              record.shelf,
              record.customerPhone,
              record.customerEmail,
            ]
              .join(' ')
              .toLowerCase()
              .includes(term)
          )
        );
      if (!term && !closed.input.checked) return;
      searchTimer = setTimeout(() => {
        if (dialog.open && view === generation && query.input.isConnected) findPackages();
      }, 250);
    };
    query.input.addEventListener('input', updateSearch);
    closed.input.addEventListener('change', updateSearch);
    search.addEventListener('submit', (event) => {
      event.preventDefault();
      clearTimeout(searchTimer);
      clearError();
      if (!busy) findPackages({ scan: true });
    });
    query.input.focus();
  }
  function receiveForm({ draft = null, saved = null } = {}) {
    beginView('receive');
    const section = panel(
        'Receive an incoming package',
        'This records store custody. It does not buy postage, verify a carrier scan, or send a customer notification.'
      ),
      entry = form();
    const tracking = field('Tracking number', 'receive-tracking', {
        required: true,
        maxLength: 100,
        help: 'Scan or type the tracking barcode. Supported UPS, FedEx, USPS and DHL barcodes select the carrier automatically.',
      }),
      carrier = field('Carrier', 'receive-carrier', {
        options: [['', 'Choose a carrier'], ...Object.entries(CARRIERS)],
        required: true,
      }),
      customer = field('Customer’s full name', 'receive-name', { required: true, maxLength: 100 }),
      phone = field('Phone', 'receive-phone', { type: 'tel', maxLength: 30 }),
      email = field('Email (optional)', 'receive-email', { type: 'email', maxLength: 150 }),
      shelf = field('Shelf / storage location', 'receive-shelf', {
        required: true,
        maxLength: 80,
        placeholder: 'e.g. Shelf B2',
      }),
      kind = field('Package is for', 'receive-kind', {
        value: 'hold',
        options: [
          ['hold', 'Hold for customer pickup'],
          ['mailbox', 'An existing mailbox customer'],
        ],
      }),
      activeMailboxes = (state?.mailboxes || [])
        .filter(
          (record) =>
            record.active &&
            (state?.leases || []).some((lease) => lease.mailboxId === record.id && lease.status === 'active')
        )
        .map((record) => [
          record.id,
          'Mailbox ' + record.number + (record.customerName ? ' · ' + record.customerName : ''),
        ]),
      mailbox = field('Mailbox (when applicable)', 'receive-mailbox', {
        options: [['', 'Choose a mailbox'], ...activeMailboxes],
      }),
      authorized = field('Other authorized pickup people (one name per line)', 'receive-authorized', {
        type: 'textarea',
        maxLength: 1500,
        help: 'Use names authorized by the customer. The customer is also included in the pickup list.',
      });
    let carrierManual = !!draft?.carrier;
    carrier.input.addEventListener('change', () => {
      carrierManual = !!carrier.input.value;
    });
    const detectCarrier = (normalize = false) => {
      const raw = tracking.input.value.trim();
      if (raw.length < 8) return;
      const guess = classifyReturnTracking(raw);
      if (normalize && guess?.barcodeFormat && guess.normalized && guess.normalized !== raw)
        tracking.input.value = guess.normalized;
      if (!carrierManual && guess?.candidates?.length === 1 && Object.hasOwn(CARRIERS, guess.candidates[0]))
        carrier.input.value = guess.candidates[0];
    };
    tracking.input.addEventListener('input', () => detectCarrier(false));
    tracking.input.addEventListener('change', () => detectCarrier(true));
    if (activeMailboxes.length > 6 && !draft) {
      const boxFilter = document.createElement('input');
      boxFilter.type = 'search';
      boxFilter.id = 'ms-receive-mailbox-filter';
      boxFilter.className = 'ms-mailbox-filter';
      boxFilter.placeholder = 'Filter by box # or customer name…';
      boxFilter.setAttribute('aria-label', 'Filter mailboxes');
      boxFilter.addEventListener('input', () => {
        const term = boxFilter.value.trim().toLowerCase(),
          current = mailbox.input.value,
          matched = activeMailboxes.filter(([, label]) => !term || label.toLowerCase().includes(term));
        mailbox.input.replaceChildren(
          new Option(matched.length ? 'Choose a mailbox' : 'No matching mailbox', ''),
          ...matched.map(([id, label]) => new Option(label, id))
        );
        if (matched.some(([id]) => id === current)) mailbox.input.value = current;
        else if (term && matched.length === 1) {
          mailbox.input.value = matched[0][0];
          mailbox.input.dispatchEvent(new Event('change', { bubbles: true }));
        }
      });
      mailbox.input.before(boxFilter);
    }
    if (draft)
      for (const [item, key] of [
        [carrier, 'carrier'],
        [customer, 'customerName'],
        [phone, 'customerPhone'],
        [email, 'customerEmail'],
        [shelf, 'shelf'],
        [kind, 'kind'],
        [mailbox, 'mailboxId'],
      ])
        item.input.value = draft[key] || '';
    if (draft) authorized.input.value = names(draft.authorizedPickup).join('\n');
    const grid = node('div', undefined, 'ms-grid');
    grid.append(
      tracking.wrapper,
      carrier.wrapper,
      customer.wrapper,
      phone.wrapper,
      email.wrapper,
      shelf.wrapper,
      kind.wrapper,
      mailbox.wrapper
    );
    const save = button('Save received package', null, 'ms-button ms-primary'),
      saveNext = button('Save & add another for this customer', null, 'ms-button'),
      pickupApproval = check(
        'I confirmed the customer authorized every other pickup person listed.',
        'receive-pickup-approval'
      );
    save.type = saveNext.type = 'submit';
    saveNext.id = 'ms-receive-save-next';
    const actions = node('div', undefined, 'ms-actions');
    actions.append(save, saveNext);
    const otherPeople = node('details', undefined, 'ms-rental-extras');
    otherPeople.append(
      node('summary', 'Other pickup people — optional'),
      authorized.wrapper,
      pickupApproval.wrapper
    );
    otherPeople.open = !!nameLines(authorized.input.value).length;
    entry.append(
      grid,
      otherPeople,
      actions,
      node(
        'p',
        'Adding another keeps this customer, carrier and shelf. Enter a new tracking number for every package.',
        'ms-help'
      )
    );
    const request = requestFor();
    if (draft) {
      grid.classList.add('ms-repeat-fields');
      grid.replaceChildren(tracking.wrapper, carrier.wrapper, shelf.wrapper);
      const known = node('details', undefined, 'ms-rental-extras'),
        knownGrid = node('div', undefined, 'ms-grid');
      known.id = 'ms-receive-known';
      known.append(node('summary', 'Customer details & other pickup people'));
      knownGrid.append(customer.wrapper, phone.wrapper, email.wrapper, kind.wrapper, mailbox.wrapper);
      entry.insertBefore(known, otherPeople);
      known.append(knownGrid, otherPeople);
      known.open = !!nameLines(authorized.input.value).length;
      kind.input.disabled = true;
    }
    if (saved) {
      const notice = node('section', undefined, 'ms-receive-next');
      notice.id = 'ms-receive-next';
      notice.setAttribute('role', 'status');
      notice.append(
        node('strong', 'Package saved: ' + saved.trackingNumber),
        node('p', recordSaved('Package', getContext()?.state)),
        node('p', 'Next package for the same customer: ' + (draft.customerName || 'Mailbox customer'))
      );
      const choices = node('div', undefined, 'ms-actions');
      choices.append(
        button('Change customer', () => leave(() => receiveForm())),
        button('Open saved package', () => leave(() => run(() => showPackage(saved.id))))
      );
      notice.append(choices);
      section.append(notice);
    }
    const useMailbox = () => {
      const isMailbox = kind.input.value === 'mailbox',
        lease = (state?.leases || []).find(
          (item) => item.mailboxId === mailbox.input.value && item.status === 'active'
        );
      mailbox.wrapper.hidden = !isMailbox;
      mailbox.input.dataset.leaseId = isMailbox && lease ? lease.id : '';
      mailbox.input.disabled = !isMailbox || !!draft;
      mailbox.input.required = isMailbox;
      otherPeople.hidden = isMailbox;
      pickupApproval.wrapper.hidden = isMailbox || !nameLines(authorized.input.value).length;
      if (isMailbox) {
        authorized.input.value = '';
        pickupApproval.input.checked = false;
        for (const [item, key] of [
          [customer, 'name'],
          [phone, 'phone'],
          [email, 'email'],
        ])
          item.input.value = lease?.customer?.[key] || '';
      }
      for (const item of [customer, phone, email]) item.input.readOnly = !!draft || (isMailbox && !!lease);
    };
    kind.input.addEventListener('change', useMailbox);
    mailbox.input.addEventListener('change', useMailbox);
    authorized.input.addEventListener('input', () => {
      pickupApproval.wrapper.hidden =
        kind.input.value === 'mailbox' || !nameLines(authorized.input.value).length;
      pickupApproval.input.checked = false;
    });
    customer.input.addEventListener('input', () => { pickupApproval.input.checked = false; });
    useMailbox();
    entry.addEventListener('submit', (event) => {
      event.preventDefault();
      const another = event.submitter === saveNext;
      run(
        async () => {
          if (kind.input.value === 'mailbox' && (!mailbox.input.value || !mailbox.input.dataset.leaseId))
            throw Object.assign(new Error('Choose the customer’s mailbox.'), { focusId: mailbox.input.id });
          const authorizedNames = nameLines(authorized.input.value);
          if (authorizedNames.length && !pickupApproval.input.checked)
            throw Object.assign(
              new Error('Confirm the customer authorized the extra pickup names, or remove those names.'),
              { focusId: pickupApproval.input.id }
            );
          const payload = {
            trackingNumber: tracking.input.value.trim(),
            carrier: carrier.input.value,
            customerName: customer.input.value.trim(),
            customerPhone: phone.input.value.trim(),
            customerEmail: email.input.value.trim(),
            shelf: shelf.input.value.trim(),
            ...(kind.input.value === 'mailbox' && mailbox.input.value
              ? { mailboxId: mailbox.input.value, expectedLeaseId: mailbox.input.dataset.leaseId }
              : {}),
            kind: kind.input.value,
            authorizedPickup: authorizedNames,
            authorizationConfirmed: pickupApproval.input.checked,
            staff: actor(),
          };
          const isCurrent = currentIntake();
          let result;
          try {
            result = await call('/packages', request(payload));
          } catch (error) {
            if (error.code !== 'MAILBOX_RENTAL_CHANGED' || !isCurrent()) throw error;
            const saved = captureTask();
            if (await load({ isCurrent })) await resumeTask(saved);
            return;
          }
          const id = result.package?.id || result.record?.id || result.id;
          if (!id)
            throw new Error(
              'The package reference could not be confirmed. Check received packages before saving it again.'
            );
          if (!isCurrent()) return;
          await showSavedPackage(id, payload.trackingNumber, { next: another ? payload : null });
        },
        { sourceForm: entry }
      );
    });
    section.append(entry);
    addBack('Back to received packages', () => latestList('packages'));
    content.append(section);
    tracking.input.focus({ preventScroll: !!saved });
    if (saved) document.getElementById('ms-receive-next')?.scrollIntoView({ block: 'start' });
  }
  function feeTable(fees) {
    const section = panel('Storage charges');
    if (!fees?.configured) {
      section.append(
        node(
          'p',
          'Storage prices have not been set. A manager must enter the prices, including an explicit 0 for a free service.',
          'ms-notice'
        )
      );
      return section;
    }
    metadata(section, [
      ['Initial fee', money(fees.initialCents)],
      ['Free storage period', `${fees.freeDays ?? 0} days`],
      ['Storage charged', `${fees.billableDays ?? 0} days at ${money(fees.dailyCents)} per day`],
      ['Total storage charges', money(fees.totalCents)],
      ['Paid in register', money(fees.paidCents)],
      ['Manager waived', money(fees.waivedCents)],
      ['Remaining to pay', money(fees.remainingCents)],
    ]);
    return section;
  }
  function renderCharges(parent, charges, { reload, compact = false, blockPayment = false } = {}) {
    const section = panel('Payment'),
      history = node('details', undefined, 'ms-payment-history');
    history.append(node('summary', 'Previous charges & receipts'));
    if (!(charges || []).length) empty(section, 'No charge has been prepared yet.');
    for (const charge of charges || []) {
      const row = node('article', undefined, 'ms-charge'),
        top = node('div', undefined, 'ms-charge-heading');
      top.append(
        node('strong', charge.label || 'Mail service charge'),
        node('b', money(charge.amountCents)),
        badge(CHARGE_STATUS[charge.status] || charge.status, charge.status === 'pending')
      );
      row.dataset.chargeId = charge.id;
      row.append(top, node('p', 'Charge reference: ' + valueText(charge.id), 'ms-help'));
      if (['pending', 'superseded', 'payment_reversed'].includes(charge.status))
        row.append(originalPayments.create(charge));
      if (
        charge.status === 'pending' &&
        Number.isSafeInteger(charge.amountCents) &&
        charge.amountCents > 0 &&
        !blockPayment
      ) {
        row.append(
          button(
            'Pay in register',
            () =>
              run(async () => {
                actor();
                if (typeof openRegister !== 'function')
                  throw new Error('The register is not available here. Open the installed counter.');
                await openRegister({
                  sourceType: 'mail-services',
                  sourceId: charge.id,
                  returnLabel:
                    charge.kind === 'storage' ? 'Return to this package' : 'Return to this mailbox',
                  onPaid: async (sale) => {
                    const wasBusy = busy;
                    if (!wasBusy) lock(true);
                    try {
                      if (!sale?.id) throw new Error('The paid register sale did not return a reference.');
                      await call('/charges/' + encodeURIComponent(charge.id) + '/confirm-payment', {
                        saleId: sale.id,
                        staff: actor(),
                      });
                      if (dialog.open) {
                        await load();
                        await reload?.();
                      }
                    } catch (error) {
                      showError(
                        new Error(
                          'Payment was recorded in the register, but this charge could not be linked. Do not collect payment again. ' +
                            (error?.message || 'Check the saved sale reference.')
                        )
                      );
                      throw error;
                    } finally {
                      if (!wasBusy) lock(false);
                    }
                  },
                });
              }),
            'ms-button ms-primary'
          )
        );
        const confirmation = node('details', undefined, 'ms-payment-check');
        confirmation.append(node('summary', 'Already paid? Match the receipt'));
        const match = form(),
          sale = field('Printed receipt number', 'sale-' + charge.id, {
            required: true,
            maxLength: 100,
            help: 'Enter the full number printed on the ToughShip receipt. The service checks the saved payment, amount and linked charge; typing a number cannot mark an unpaid sale as paid.',
          }),
          verify = button('Find and link paid receipt');
        verify.type = 'submit';
        match.append(sale.wrapper, verify);
        match.addEventListener('submit', (event) => {
          event.preventDefault();
          run(
            async () => {
              const term = sale.input.value.trim(),
                staff = actor(),
                result = await api('/api/register/sales?query=' + encodeURIComponent(term), undefined, 'GET'),
                exact = (result.sales || []).filter((saved) =>
                  [saved.receiptNumber, saved.id].some(
                    (value) => typeof value === 'string' && value.toLowerCase() === term.toLowerCase()
                  )
                );
              if (exact.length !== 1)
                throw Object.assign(
                  new Error(
                    exact.length
                      ? 'More than one saved receipt matched. Ask the manager to check the original sale before taking payment again.'
                      : 'No exact receipt matched. Enter the full printed receipt number and try again. Do not take payment again until the original sale has been checked.'
                  ),
                  { focusId: sale.input.id }
                );
              await call('/charges/' + encodeURIComponent(charge.id) + '/confirm-payment', {
                saleId: exact[0].id,
                staff,
              });
              await load();
              await reload?.();
            },
            { sourceForm: match }
          );
        });
        confirmation.append(match);
        row.append(confirmation);
        if (manager()) {
          const waiver = node('details');
          waiver.append(node('summary', 'Manager: waive this charge'));
          const waiverForm = form(),
            reason = field('Reason for the waiver', 'waive-' + charge.id, { required: true, maxLength: 500 }),
            waive = button('Waive charge');
          waive.type = 'submit';
          waiverForm.append(reason.wrapper, waive);
          waiverForm.addEventListener('submit', (event) => {
            event.preventDefault();
            run(
              async () => {
                await call('/charges/' + encodeURIComponent(charge.id) + '/waive', {
                  staff: actor(),
                  reason: reason.input.value.trim(),
                });
                await load();
                await reload?.();
              },
              { sourceForm: waiverForm }
            );
          });
          waiver.append(waiverForm);
          row.append(waiver);
        }
      } else if (charge.status === 'pending' && blockPayment)
        row.append(
          node(
            'p',
            'The earlier rental payment needs owner review before this charge can be paid. Check the original receipt; do not collect the money again.',
            'ms-help'
          )
        );
      else if (charge.status === 'no_charge')
        row.append(node('p', 'Explicit zero-price service. No payment was taken.', 'ms-help'));
      (compact && !['pending', 'payment_reversed'].includes(charge.status) ? history : section).append(row);
    }
    if (compact && history.children.length > 1) section.append(history);
    if (reload)
      section.append(
        button('Check latest payment status', () =>
          run(async () => {
            await load();
            await reload();
          })
        )
      );
    parent.append(section);
  }
  // Once the write is confirmed, remove the submitted form before any read.
  // Refreshing this screen can never receive or release another package.
  async function showSavedPackage(id, trackingNumber, { next = null, pickedUp = false } = {}) {
    const view = beginView('saved-package'), clerk = clerkIdentity();
    const isCurrent = () => dialog.open && generation === view && (!clerk || clerkAccess(clerk));
    const outcome = pickedUp ? 'Pickup saved' : 'Package saved';
    const saved = panel(outcome, trackingNumber);
    saved.id = 'ms-saved-package';
    saved.setAttribute('role', 'status');
    saved.append(node('p', 'Refreshing only looks up this record. It won’t save it again.', 'ms-help'));
    const retry = button('Refresh saved package', () => run(refresh), 'ms-button ms-primary');
    retry.hidden = true;
    saved.append(retry);
    addBack('Back to received packages', () => latestList('packages'));
    content.append(saved);
    async function refresh() {
      try {
        if (!(await load({ isCurrent }))) return;
        if (!next) return await showPackage(id, { isCurrent });
        if (next.expectedLeaseId && !sameRental(next.mailboxId, next.expectedLeaseId)) {
          receiveForm();
          content.prepend(node('p', 'Package saved. The rental changed. Choose the next customer again.', 'ms-notice'));
        } else receiveForm({ draft: next, saved: { id, trackingNumber } });
      } catch (error) {
        if (isCurrent()) {
          throw new Error(outcome + '. The latest details could not load. Choose “Refresh saved package” to try again.', {cause:error});
        }
      } finally {
        if (isCurrent()) retry.hidden = false;
      }
    }
    await refresh();
  }
  async function showPackage(id, { isCurrent } = {}) {
    if (!id)
      throw new Error('No package reference was returned. Check the package list before saving again.');
    const view = generation,
      result = await call('/packages/' + encodeURIComponent(id), undefined, 'GET');
    if (view !== generation || !dialog.open || (isCurrent && !isCurrent())) return;
    beginView('package');
    currentId = id;
    const record = result.package;
    addBack('Back to received packages', () => latestList('packages'));
    const header = panel(record.customerName || 'Incoming package');
    header.append(badge(PACKAGE_STATUS[record.status] || record.status));
    metadata(header, [
      ['Tracking', record.trackingNumber],
      ['Carrier', CARRIERS[record.carrier] || record.carrier],
      ['Phone', record.customerPhone],
      ['Email', record.customerEmail],
      ['Shelf / storage location', record.shelf],
      ['Received', dateTime(record.receivedAt)],
      [
        'Mailbox',
        record.mailboxNumber || (state?.mailboxes || []).find((item) => item.id === record.mailboxId)?.number,
      ],
    ]);
    const actions = node('div', undefined, 'ms-actions');
    if (typeof openShelfLabel === 'function' && record.status === 'received')
      actions.append(
        button(
          'Make shelf label',
          () => leave(() => {
            dialog.close();
            openShelfLabel(record.id);
          }),
          'ms-button ms-primary'
        )
      );
    actions.append(
      button('Print shelf card', () => printCustody(record, result.fees, 'shelf')),
      button('Print custody receipt', () => printCustody(record, result.fees, 'receipt'))
    );
    header.append(actions);
    content.append(header, feeTable(result.fees));
    renderCharges(content, result.charges, { reload: () => showPackage(id) });
    if (typeof openExtras === 'function' && record.leaseId && record.status === 'received')
      actions.append(
        button(
          'Forward this package',
          () => leave(() => {
            dialog.close();
            openExtras({ tab: 'forwarding', leaseId: record.leaseId, packageId: record.id });
          }),
          'ms-button ms-primary'
        )
      );
    if (record.forwarding) {
      const forwarded = panel('Outgoing handoff recorded by staff');
      metadata(forwarded, [
        ['Paid receipt', record.forwarding.receiptNumber],
        ['Outgoing boxes', record.forwarding.packageCount],
        ['Outgoing tracking', record.forwarding.trackingNumbers.join(', ')],
        ['Recorded by', record.forwarding.staff],
        ['Handoff time', dateTime(record.forwarding.at)],
      ]);
      forwarded.append(
        node('p', 'This is a local staff custody record, not a carrier acceptance scan.', 'ms-help')
      );
      content.append(forwarded);
    }
    if (record.status === 'received') {
      const pending = (result.charges || []).some(
        (charge) => charge.status === 'pending' && charge.amountCents === result.fees?.remainingCents
      );
      if (result.fees?.configured && result.fees.remainingCents > 0 && !pending) {
        const prepare = panel(
          'Prepare storage payment',
          'Review the current storage amount, then collect the saved charge in the Register.'
        );
        prepare.append(
          button(
            'Prepare storage payment',
            () =>
              run(async () => {
                await call('/packages/' + encodeURIComponent(id) + '/prepare-pickup', { staff: actor() });
                await load();
                await showPackage(id);
              }),
            'ms-button ms-primary'
          )
        );
        content.append(prepare);
      }
      pickupForm(record, result);
    } else if (record.pickup) {
      const picked = panel('Pickup recorded');
      metadata(picked, [
        ['Collected by', record.pickup.pickedUpBy],
        ['Recorded by', record.pickup.staff],
        ['Pickup time', dateTime(record.pickup.at || record.pickup.pickedUpAt)],
        ['Identity check', record.pickup.identityChecked ? 'Recorded by staff' : 'Not recorded'],
        [
          'Signature',
          record.pickup.signatureCaptured || record.pickup.signature
            ? record.pickup.signatureMethod === 'typed'
              ? 'Typed name saved with consent'
              : 'Drawing saved with consent'
            : 'Not recorded',
        ],
      ]);
      if (record.pickup.bundleId)
        picked.append(
          button(
            'Open group pickup receipt',
            () =>
              leave(() => {
                dialog.close();
                pickupGroups.openReceipt(record.pickup.requestId);
              }),
            'ms-button ms-primary'
          )
        );
      content.append(picked);
    }
    if (manager() && record.status === 'received') {
      correctionForm(record);
      if (result.fees?.configured === false) {
        const shortcut = button(
          'Set prices for this package',
          () => {
            const target = document.getElementById('ms-package-correction'),
              enable = document.getElementById('ms-correct-pricing-enabled');
            if (target && enable) {
              target.open = true;
              if (!enable.checked) {
                enable.checked = true;
                enable.dispatchEvent(new Event('change', { bubbles: true }));
              }
              document.getElementById('ms-correct-initial')?.focus();
            }
          },
          'ms-button ms-primary'
        );
        const warning = [...content.querySelectorAll('.ms-panel')].find(
          (section) => section.querySelector('h3')?.textContent === 'Storage charges'
        );
        warning?.append(shortcut);
      }
    }
    events(content, record.events);
    return true;
  }
  function signaturePad(parent) {
    const wrapper = node('section', undefined, 'ms-signature'),
      method = field('How will they sign?', 'pickup-signature-method', {
        options: [
          ['drawn', 'Draw on the screen'],
          ...(state?.settings?.typedSignatureAllowed === true ? [['typed', 'Type their name instead']] : []),
        ],
        value: 'drawn',
      }),
      drawn = node('div'),
      typed = field('Type the name of the person collecting the package', 'pickup-signature-name', {
        maxLength: 100,
      }),
      canvas = node('canvas');
    canvas.width = 640;
    canvas.height = 170;
    canvas.id = 'ms-pickup-signature';
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', 'Pickup signature drawing area');
    drawn.append(
      canvas,
      node(
        'p',
        state?.settings?.typedSignatureAllowed === true
          ? 'Ask the person to draw their signature, or choose “Type their name instead” above.'
          : 'Ask the person to draw their signature. The owner can allow typed-name signatures in package storage settings.',
        'ms-help'
      )
    );
    typed.input.autocomplete = 'off';
    typed.wrapper.hidden = true;
    wrapper.append(node('p', 'Pickup signature', 'ms-label'), method.wrapper, drawn, typed.wrapper);
    const consent = check(
        recordConsent('this pickup signature', getContext()?.state, 'The pickup person'),
        'signature-consent'
      ),
      strokes = [],
      context = canvas.getContext('2d');
    let current = null;
    function clearSignature() {
      current = null;
      strokes.length = 0;
      typed.input.value = '';
      context.clearRect(0, 0, canvas.width, canvas.height);
      consent.input.checked = false;
      dirty = true;
    }
    const clear = button('Clear signature', clearSignature);
    wrapper.append(consent.wrapper, clear);
    parent.append(wrapper);
    context.strokeStyle = '#163e48';
    context.lineWidth = 2.5;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    const showMethod = () => {
      const typing = method.input.value === 'typed';
      drawn.hidden = typing;
      typed.wrapper.hidden = !typing;
      typed.input.required = typing && state?.settings?.signatureRequired === true;
    };
    method.input.addEventListener('change', () => {
      showMethod();
      consent.input.checked = false;
      dirty = true;
      if (method.input.value === 'typed') typed.input.focus();
    });
    typed.input.addEventListener('input', () => {
      dirty = true;
      lastEdited = typed.input;
      consent.input.checked = false;
    });
    const point = (event) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
        y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
      };
    };
    canvas.addEventListener('pointerdown', (event) => {
      if (
        busy ||
        event.button !== 0 ||
        strokes.length >= 30 ||
        strokes.reduce((sum, stroke) => sum + stroke.length, 0) >= 2000
      )
        return;
      event.preventDefault();
      current = [point(event)];
      strokes.push(current);
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!current || busy || strokes.reduce((sum, stroke) => sum + stroke.length, 0) >= 2000) return;
      event.preventDefault();
      const previous = current.at(-1),
        next = point(event);
      current.push(next);
      dirty = true;
      lastEdited = canvas;
      context.beginPath();
      context.moveTo(previous.x * canvas.width, previous.y * canvas.height);
      context.lineTo(next.x * canvas.width, next.y * canvas.height);
      context.stroke();
    });
    const finish = () => {
      if (current?.length === 1) strokes.pop();
      current = null;
    };
    canvas.addEventListener('pointerup', finish);
    canvas.addEventListener('pointercancel', finish);
    currentSignature = {
      clear: clearSignature,
      value: () =>
        method.input.value === 'typed'
          ? typed.input.value.trim()
            ? { kind: 'typed', name: typed.input.value.trim() }
            : null
          : strokes.length
            ? { strokes: structuredClone(strokes) }
            : null,
      consented: () => consent.input.checked,
      restore(saved) {
        strokes.length = 0;
        context.clearRect(0, 0, canvas.width, canvas.height);
        method.input.value =
          saved?.kind === 'typed' && state?.settings?.typedSignatureAllowed === true ? 'typed' : 'drawn';
        typed.input.value = saved?.kind === 'typed' ? saved.name : '';
        showMethod();
        for (const stroke of saved?.strokes || []) {
          strokes.push(structuredClone(stroke));
          context.beginPath();
          for (const [at, p] of stroke.entries())
            context[at ? 'lineTo' : 'moveTo'](p.x * canvas.width, p.y * canvas.height);
          context.stroke();
        }
      },
    };
    return currentSignature;
  }
  function pickupForm(record, result) {
    const section = panel('Release to the authorized person'),
      remaining = result.fees?.remainingCents,
      configured = result.fees?.configured === true,
      allowed = names(result.allowedPickup);
    if (!configured || !Number.isSafeInteger(remaining) || remaining > 0) {
      section.append(
        node(
          'p',
          !configured
            ? 'A manager must set storage prices before pickup can be completed.'
            : 'Keep the package at the store until payment is recorded or the owner waives the charge.',
          'ms-notice'
        )
      );
      content.append(section);
      return;
    }
    const entry = form(),
      person = field('Person collecting the package', 'pickup-person', {
        required: true,
        value: allowed.length === 1 ? allowed[0] : '',
        options: [['', 'Choose an authorized person'], ...allowed.map((name) => [name, name])],
      }),
      identityCheck = check(
        'I checked this person’s identity against the authorized pickup list.',
        'pickup-identity',
        { required: true }
      );
    entry.append(person.wrapper, identityCheck.wrapper);
    if (!allowed.length)
      entry.append(
        node(
          'p',
          'No approved pickup name is saved. Ask the owner to add one before releasing the package.',
          'ms-notice'
        )
      );
    const signature = signaturePad(entry);
    const resetNotice = node('p', 'The pickup person changed. Check their identity and collect their own signature if needed.', 'ms-notice');
    resetNotice.setAttribute('role', 'status');
    resetNotice.hidden = true;
    identityCheck.wrapper.before(resetNotice);
    let collector = person.input.value;
    person.input.addEventListener('change', () => {
      if (collector === person.input.value) return;
      collector = person.input.value;
      resetNotice.hidden = !(identityCheck.input.checked || signature.value() || signature.consented());
      identityCheck.input.checked = false;
      signature.clear();
    });
    if (state?.settings?.signatureRequired)
      entry.append(node('p', 'A signature is required by this store’s pickup settings.', 'ms-help'));
    const submit = button('Record completed pickup', null, 'ms-button ms-primary');
    submit.type = 'submit';
    submit.disabled = !allowed.length;
    entry.append(submit);
    const request = requestFor();
    entry.addEventListener('submit', (event) => {
      event.preventDefault();
      run(
        async () => {
          const signed = signature.value();
          if (state?.settings?.signatureRequired && !signed)
            throw Object.assign(
              new Error(
                state?.settings?.typedSignatureAllowed === true
                  ? 'Ask the pickup person to draw their signature or type their name before releasing the package.'
                  : 'Ask the pickup person to draw their signature before releasing the package. The owner can allow typed-name signatures in package storage settings.'
              ),
              {
                focusId:
                  state?.settings?.typedSignatureAllowed === true
                    ? 'ms-pickup-signature-method'
                    : 'ms-pickup-signature',
              }
            );
          if (signed && !signature.consented())
            throw Object.assign(new Error('Confirm permission to store the pickup signature, or clear it.'), {
              focusId: 'ms-signature-consent',
            });
          const view = generation, clerk = clerkIdentity();
          await call(
            '/packages/' + encodeURIComponent(record.id) + '/pickup',
            request({
              staff: actor(),
              pickedUpBy: person.input.value,
              identityChecked: identityCheck.input.checked,
              ...(signed ? { signature: signed, signatureConsent: true } : {}),
            })
          );
          if (!dialog.open || generation !== view || (clerk && !clerkAccess(clerk))) return;
          await showSavedPackage(record.id, record.trackingNumber, { pickedUp: true });
        },
        { sourceForm: entry }
      );
    });
    section.append(entry);
    content.append(section);
  }
  function correctionForm(record) {
    const details = node('details', undefined, 'ms-panel');
    details.id = 'ms-package-correction';
    details.append(node('summary', 'Manager: correct storage details'));
    const entry = form(),
      shelf = field('Shelf / storage location', 'correct-shelf', {
        required: true,
        value: record.shelf,
        maxLength: 80,
      }),
      tracking = field('Tracking number', 'correct-tracking', {
        value: record.trackingNumber,
        required: true,
        maxLength: 100,
      }),
      allowed = field('Other authorized pickup names (one per line)', 'correct-authorized', {
        type: 'textarea',
        value: names(record.authorizedPickup).join('\n'),
        maxLength: 1500,
      }),
      reason = field('Reason for this correction', 'correct-reason', { required: true, maxLength: 500 }),
      save = button('Save correction');
    save.type = 'submit';
    entry.append(shelf.wrapper, tracking.wrapper, allowed.wrapper, reason.wrapper, save);
    let pricing;
    if (record.fees?.configured === false) {
      const recovery = node('fieldset', undefined, 'ms-price-recovery'),
        enabled = check(
          'Set storage prices for this package (its prices were not configured).',
          'correct-pricing-enabled'
        ),
        initial = field('Initial fee for this package ($)', 'correct-initial', {
          placeholder: 'Enter 0 if free',
        }),
        daily = field('Daily storage fee for this package ($)', 'correct-daily', {
          placeholder: 'Enter 0 if free',
        }),
        free = field('Free storage days for this package', 'correct-free-days', { type: 'number' });
      recovery.append(
        node('legend', 'Enter missing storage prices'),
        node(
          'p',
          'Store-wide price changes do not change this package’s saved prices. Enter each amount here before allowing pickup.',
          'ms-help'
        ),
        enabled.wrapper,
        initial.wrapper,
        daily.wrapper,
        free.wrapper
      );
      for (const item of [initial, daily, free]) item.input.disabled = true;
      for (const item of [initial, daily]) item.input.inputMode = 'decimal';
      free.input.min = '0';
      free.input.step = '1';
      enabled.input.addEventListener('change', () => {
        for (const item of [initial, daily, free]) {
          item.input.disabled = !enabled.input.checked;
          item.input.required = enabled.input.checked;
        }
      });
      entry.insertBefore(recovery, reason.wrapper);
      pricing = { enabled, initial, daily, free };
    }
    entry.addEventListener('submit', (event) => {
      event.preventDefault();
      run(
        async () => {
          await call('/packages/' + encodeURIComponent(record.id) + '/correct', {
            staff: actor(),
            reason: reason.input.value.trim(),
            shelf: shelf.input.value.trim(),
            trackingNumber: tracking.input.value.trim(),
            authorizedPickup: nameLines(allowed.input.value),
            ...(pricing?.enabled.input.checked
              ? {
                  pricing: {
                    initialCents: cents(pricing.initial.input.value, pricing.initial.input.id),
                    dailyCents: cents(pricing.daily.input.value, pricing.daily.input.id),
                    freeDays: integer(pricing.free.input.value, pricing.free.input.id),
                  },
                }
              : {}),
          });
          await load();
          await showPackage(record.id);
        },
        { sourceForm: entry }
      );
    });
    details.append(entry);
    content.append(details);
  }
  function printCustody(record, fees, kind) {
    clearError();
    printSheet.replaceChildren(
      node('p', 'STORE CUSTODY RECORD — NOT POSTAGE', 'ms-print-warning'),
      node('h2', kind === 'shelf' ? 'Package shelf card' : 'Store package custody receipt')
    );
    const business = getContext()?.state?.settings?.businessName;
    if (business) printSheet.append(node('p', business));
    metadata(printSheet, [
      ['Customer', record.customerName],
      ['Tracking', record.trackingNumber],
      ['Carrier', CARRIERS[record.carrier] || record.carrier],
      ['Shelf', record.shelf],
      ['Received', dateTime(record.receivedAt)],
      ['Current custody', PACKAGE_STATUS[record.status] || record.status],
      ['Package reference', record.id],
    ]);
    if (record.pickup)
      metadata(printSheet, [
        ['Picked up by', record.pickup.pickedUpBy],
        ['Pickup recorded', dateTime(record.pickup.at || record.pickup.pickedUpAt)],
      ]);
    if (kind === 'receipt' && fees?.configured)
      metadata(printSheet, [
        ['Storage fees currently recorded', money(fees.totalCents)],
        ['Remaining charge', money(fees.remainingCents)],
      ]);
    printSheet.append(
      node(
        'p',
        'This is the store’s custody record. It is not a carrier shipping label, postage purchase, delivery guarantee or carrier acceptance receipt.'
      )
    );
    printSheet.hidden = false;
    document.body.classList.add('ms-printing');
    try {
      window.print();
    } finally {
      document.body.classList.remove('ms-printing');
      printSheet.hidden = true;
    }
  }
  function mailboxViewSwitch() {
    const views = node('div', undefined, 'ms-mailbox-views');
    views.setAttribute('role', 'group');
    views.setAttribute('aria-label', 'Mailbox view');
    for (const [value, label] of [
      ['wall', 'Mailbox wall'],
      ['list', 'List'],
    ]) {
      const choice = button(
        label,
        () => {
          if (mailboxView === value) return;
          leave(() => run(async () => {
            rememberMailboxPosition();
            const previous = mailboxPosition;
            mailboxView = value;
            // Only these filters describe the same records in both views.
            const filter = ['rented', 'available'].includes(previous?.filter) ? previous.filter : 'all';
            await showMailboxes(previous && {
              identity: previous.identity, query: previous.query, view: value, filter, top: 0,
            });
          }));
        },
        'ms-button ms-filter'
      );
      choice.id = 'ms-mailbox-view-' + value;
      choice.setAttribute('aria-pressed', String(mailboxView === value));
      views.append(choice);
    }
    return views;
  }
  function rentalPlansFor(box) {
    return box ? (state?.ratePlans || []).filter((plan) => plan.enabled && plan.size === box.size) : [];
  }
  function openAvailableMailbox(box) {
    leave(() => {
      if (rentalPlansFor(box).length) leaseForm({ mailboxId: box.id });
      else if (manager()) showMailboxSetup();
      else
        showError(
          new Error(
            'The owner needs to set a rental price for ' +
              box.size +
              ' mailboxes before this box can be rented.'
          )
        );
    });
  }
  // Keep navigation within this dialog only. Never carry the query across
  // sign-ins or focus a new renter just because the mailbox number is the same.
  function rememberMailboxPosition({ mailboxId, leaseId } = {}) {
    if (currentView !== 'mailboxes') return;
    const wall = content.querySelector('#mw-wall');
    const search = content.querySelector(wall ? '#mw-search' : '#ms-mailbox-search');
    if (!search) return;
    mailboxPosition = {
      identity: privateViewIdentity(getContext()?.state),
      view: mailboxView,
      query: search.value,
      filter: wall
        ? wall.querySelector('#mw-status-filter')?.value
        : content.querySelector('.ms-mailbox-filters [aria-pressed=true]')?.dataset.filter,
      closed: !!content.querySelector('#ms-mailbox-include-closed')?.checked,
      top: dialog.scrollTop,
      left: wall?.querySelector('.mw-wall-scroll')?.scrollLeft,
      mailboxId,
      leaseId,
    };
  }
  function restoreMailboxFocus(position) {
    const scroll = content.querySelector('.mw-wall-scroll');
    if (scroll) scroll.scrollLeft = position.left || 0;
    dialog.scrollTop = position.top;
    const match = [...content.querySelectorAll('.mw-door:not(:disabled):not(.mw-muted), #ms-mailbox-list article')].find(
      ({ dataset }) => position.leaseId
        ? dataset.leaseId === position.leaseId
        : position.mailboxId && !dataset.leaseId && dataset.mailboxId === position.mailboxId
    );
    const target = (match?.matches('button') ? match : match?.querySelector('button')) ||
      content.querySelector('#mw-search, #ms-mailbox-search');
    if (!target) return;
    target.focus({ preventScroll: true });
    const rect = target.getBoundingClientRect();
    if (rect.top < heading.getBoundingClientRect().bottom || rect.bottom > dialog.getBoundingClientRect().bottom)
      target.scrollIntoView({ block: 'center', inline: 'nearest' });
  }
  async function showMailboxes(position) {
    const restore = position?.view === mailboxView &&
      privateViewCurrent(getContext()?.state, position.identity, { capability: 'counter' }) ? position : null;
    if (mailboxView === 'list') return showMailboxesList(restore?.query, restore);
    const view = beginView('mailboxes', 'mailboxes');
    if (!local()) {
      localOnly();
      return;
    }
    const views = mailboxViewSwitch();
    content.append(views);
    const loading = node('p', 'Opening your mailbox wall…', 'ms-notice');
    loading.setAttribute('role', 'status');
    content.append(loading);
    let wall;
    try {
      wall = await call('/mailbox-wall', undefined, 'GET');
    } catch (error) {
      if (view !== generation || !dialog.open) return;
      loading.textContent = 'The mailbox wall could not load. Retry or choose List to find a rental.';
      loading.append(button('Retry opening mailbox wall', () => run(() => showMailboxes(restore))));
      throw error;
    }
    if (view !== generation || !dialog.open || getContext()?.state?.staff?.signInRequired) return;
    loading.remove();
    const rent = button('+ Rent a mailbox', () => leave(() => leaseForm()), 'ms-button ms-primary');
    rent.id = 'ms-new-lease';
    rent.disabled = !(wall.mailboxes || []).some(
      (box) => box.active && box.status === 'available' && rentalPlansFor(box).length
    );
    views.append(rent);
    const readiness = mailboxSetupState(state);
    if (readiness.boxCount && readiness.missingSizes.length) {
      const setup = panel(
        'Set rental prices before renting',
        'Your mailbox numbers are saved. Prices are still needed for: ' +
          readiness.missingSizes.join(', ') +
          '.'
      );
      setup.id = 'ms-wall-prices-needed';
      if (manager())
        setup.append(
          button('Set rental prices', () => leave(() => showMailboxSetup()), 'ms-button ms-primary')
        );
      else
        setup.append(
          node('p', 'Ask the owner to open Mailbox setup and finish the rental prices.', 'ms-help')
        );
      content.append(setup);
    }
    mailboxWall = createMailboxWall({
      api,
      getContext,
      initialSearch: restore,
      getStaff: () => actor(),
      onOpenBox: openAvailableMailbox,
      onOpenLease: (id) => leave(() => run(() => showLease(id))),
      onSetup: () => leave(() => showMailboxSetup()),
      onDirty: (value) => {
        dirty = value;
      },
      onSaved: async () => {
        clearDraft();
        await load();
      },
      onRefresh: async () => {
        await run(async () => {
          clearDraft();
          if (await load()) await showMailboxes();
        });
      },
      onError: showError,
      onBusy: (value) => lock(value),
    });
    content.append(mailboxWall.element);
    mailboxWall.update(wall);
    if (restore) restoreMailboxFocus(restore);
  }
  async function showMailboxesList(initialQuery = '', restore = null) {
    const view = beginView('mailboxes', 'mailboxes');
    if (!local()) {
      localOnly();
      return;
    }
    const ready = mailboxSetupState(state),
      canRent = (state?.mailboxes || []).some(
        (box) => box.active && box.occupancy === 'available' && rentalPlansFor(box).length
      ),
      toolbar = node('div', undefined, 'ms-toolbar'),
      rent = button('+ Rent a mailbox', () => leaseForm(), 'ms-button ms-primary');
    rent.id = 'ms-new-lease';
    rent.disabled = !canRent;
    toolbar.append(node('h3', 'Mailbox rentals'), rent);
    content.append(
      toolbar,
      node(
        'p',
        'Rental plans repeat by month or year. Use the Register for manual payments. An owner can link a rental already billed through Square.',
        'ms-connection-note'
      )
    );
    if (!ready.ready) {
      const setup = panel(
        'Finish mailbox setup',
        !ready.boxCount
          ? 'Add your physical mailbox numbers first. Then enter rental prices for each size.'
          : 'Add rental prices for: ' + ready.missingSizes.join(', ') + '.'
      );
      if (manager())
        setup.append(button('Set up mailboxes', () => showMailboxSetup(), 'ms-button ms-primary'));
      else
        setup.append(
          node('p', 'The owner can unlock Store settings and choose Mailboxes to finish setup.', 'ms-help')
        );
      content.append(setup);
    }
    content.append(mailboxViewSwitch());
    const search = form(),
      query = field('Find a mailbox or customer', 'mailbox-search', {
        value: initialQuery,
        maxLength: 120,
        placeholder: 'Mailbox number, name, phone or email',
      }),
      closed = check('Include closed rentals', 'mailbox-include-closed'),
      submit = button('Find mailboxes');
    closed.input.checked = !!restore?.closed;
    submit.type = 'submit';
    search.classList.add('ms-search');
    search.append(query.wrapper, closed.wrapper, submit);
    const filters = node('div', undefined, 'ms-mailbox-filters'),
      list = node('div', undefined, 'ms-record-list');
    list.id = 'ms-mailbox-list';
    const historyStatus = node('p', undefined, 'ms-help');
    historyStatus.id = 'ms-mailbox-search-status';
    historyStatus.setAttribute('role', 'status');
    content.append(filters, search, historyStatus, list);
    let records = state?.mailboxes || [],
      selectedFilter = restore?.filter || 'all',
      historySequence = 0,
      historyTimer;
    const activeLeases = new Map((state?.leases || []).filter((lease) => lease.status !== 'closed')
      .map((lease) => [lease.mailboxId, lease]));
    function renderList() {
      list.replaceChildren();
      const term = query.input.value.trim().toLowerCase();
      const date = today();
      const counts = { all: 0, available: 0, payment: 0, due: 0, rented: 0 };
      for (const record of records) {
        const lease = record.customer ? record : activeLeases.get(record.id),
          number =
            record.number ||
            record.mailboxNumber ||
            (state?.mailboxes || []).find((box) => box.id === record.mailboxId)?.number,
          haystack = [
            number,
            record.size,
            record.customerName,
            lease?.customer?.name,
            lease?.customer?.phone,
            lease?.customer?.email,
          ]
            .join(' ')
            .toLowerCase();
        if (term && !haystack.includes(term)) continue;
        const matches = {
          all: true,
          available: record.active !== false && record.occupancy === 'available',
          payment: record.occupancy === 'reserved' || lease?.paymentReviewRequired,
          due: lease && rentalStatus(lease, date).due,
          rented: lease && lease.status !== 'closed',
        };
        for (const key of Object.keys(matches)) if (matches[key]) counts[key]++;
        if (matches[selectedFilter])
          list.append(record.mailboxId && record.customer ? leaseCard(record) : mailboxCard(record));
      }
      if (!list.children.length)
        empty(
          list,
          records.length
            ? 'No matching mailbox. Try another filter or name.'
            : 'No mailboxes yet. Start with mailbox setup.'
        );
      for (const b of filters.children) {
        const active = b.dataset.filter === selectedFilter;
        b.textContent = b.dataset.label + ' · ' + counts[b.dataset.filter];
        b.setAttribute('aria-pressed', String(active));
      }
    }
    for (const [key, label] of [
      ['all', 'All mailboxes'],
      ['rented', 'Rented'],
      ['payment', 'Payment needed'],
      ['due', 'Renewals due'],
      ['available', 'Available'],
    ]) {
      const b = button(
        label,
        () => {
          selectedFilter = key;
          renderList();
        },
        'ms-button ms-filter'
      );
      b.dataset.filter = key;
      b.dataset.label = label;
      filters.append(b);
    }
    async function searchRecords({ debounce = false } = {}) {
      clearTimeout(historyTimer);
      const sequence = ++historySequence, term = query.input.value.trim();
      const current = () => dialog.open && generation === view && sequence === historySequence &&
        query.input.isConnected && query.input.value.trim() === term && closed.input.checked;
      // A different query must never expose the previous tenant's history.
      records = state?.mailboxes || [];
      renderList();
      historyStatus.hidden = !closed.input.checked;
      historyStatus.className = 'ms-help';
      historyStatus.textContent = closed.input.checked ? 'Checking closed rentals…' : '';
      list.setAttribute('aria-busy', String(closed.input.checked));
      if (!closed.input.checked) return;
      async function loadHistory() {
        if (!current()) return;
        try {
          const result = await call('/search', { query: term, view: 'mailboxes', includeClosed: true });
          if (!current()) return;
          const past = (result.records || []).filter((record) => record.mailboxId && record.customer);
          records = [...(state?.mailboxes || []), ...past];
          renderList();
          historyStatus.textContent = past.length === 200
            ? 'Showing the latest 200 closed rentals. Narrow the search to find older records.'
            : 'Closed rentals included. Choose All mailboxes to see former tenants.';
        } catch {
          if (!current()) return;
          historyStatus.className = 'ms-notice';
          historyStatus.textContent = 'Closed rentals could not load. Only current mailbox records are shown. Choose Find mailboxes to retry.';
        } finally {
          if (current()) list.setAttribute('aria-busy', 'false');
        }
      }
      if (debounce) historyTimer = setTimeout(loadHistory, 250);
      else await loadHistory();
    }
    query.input.addEventListener('input', () => searchRecords({ debounce: true }));
    search.addEventListener('submit', (event) => {
      event.preventDefault();
      query.input.focus();
      searchRecords();
    });
    closed.input.addEventListener('change', () => searchRecords());
    if (manager()) {
      const actions = node('div', undefined, 'ms-actions');
      actions.append(button('Mailbox numbers & rental prices', () => showMailboxSetup()));
      content.append(actions);
    }
    await searchRecords();
    if (restore && generation === view && dialog.open && historySequence === 1) restoreMailboxFocus(restore);
  }
  function mailboxCard(record) {
    const article = node('article', undefined, 'ms-record'),
      info = node('div');
    article.dataset.mailboxId = record.id;
    info.append(
      node('h4', 'Mailbox ' + valueText(record.number)),
      node('p', record.size || 'Size not recorded'),
      badge(
        record.active === false
          ? 'Unavailable'
          : { available: 'Available', reserved: 'Reserved — payment pending', occupied: 'Rented' }[
              record.occupancy
            ] ||
              record.occupancy ||
              'Available',
        record.occupancy === 'reserved'
      )
    );
    if (record.customerName) info.append(node('p', record.customerName));
    const savedLease = (state?.leases || []).find(
      (lease) => lease.id === record.leaseId || (lease.mailboxId === record.id && lease.status !== 'closed')
    );
    if (savedLease) {
      const status = rentalStatus(savedLease, today());
      if (savedLease.paymentReviewRequired) info.append(badge(status.label, true));
      if (savedLease.squareBillingLinked) info.append(badge('Square billing linked'));
      if (savedLease.endDate)
        info.append(badge((status.due ? status.label : status.dateLabel) + ' · ' + savedLease.endDate, status.due));
    }
    if (manager() && savedLease)
      info.append(
        badge(
          paperworkComplete(savedLease, today()) ? 'Paperwork review recorded' : 'Paperwork review needed',
          !paperworkComplete(savedLease, today())
        )
      );
    const leaseId = savedLease?.id || record.leaseId;
    if (leaseId) article.dataset.leaseId = leaseId;
    article.append(info);
    if (leaseId)
      article.append(button('Open rental', () => run(() => showLease(leaseId)), 'ms-button ms-primary'));
    else if (record.active !== false) {
      if (rentalPlansFor(record).length)
        article.append(button('Rent this mailbox', () => openAvailableMailbox(record)));
      else {
        info.append(badge('Rental price needed', true));
        if (manager()) article.append(button('Set rental prices', () => showMailboxSetup()));
      }
    }
    if (manager()) article.append(button('Edit mailbox', () => mailboxEditor(record), 'ms-button ms-small'));
    return article;
  }
  function leaseCard(record) {
    const article = node('article', undefined, 'ms-record'),
      info = node('div'),
      status = rentalStatus(record, today());
    article.dataset.leaseId = record.id;
    info.append(
      node('h4', record.customer?.name || 'Mailbox rental'),
      node(
        'p',
        'Mailbox ' +
          ((state?.mailboxes || []).find((box) => box.id === record.mailboxId)?.number ||
            record.mailboxNumber ||
            '')
      ),
      badge(status.label, status.attention)
    );
    article.append(
      info,
      button('Open rental', () => run(() => showLease(record.id)), 'ms-button ms-primary')
    );
    return article;
  }
  function leaseForm({ mailboxId = '', lease = null } = {}) {
    if (!lease) rememberMailboxPosition({ mailboxId });
    beginView(lease ? 'renew' : 'lease', 'mailboxes');
    currentId = lease?.id || null;
    const section = panel(
        lease ? 'Renew this mailbox' : 'Rent a mailbox',
        lease
          ? 'Check the next rental period and continue to payment.'
          : 'Choose a rental period and enter the customer’s details. Collect payment in the register after saving.'
      ),
      entry = form();
    const boxes = (state?.mailboxes || []).filter((box) =>
      lease
        ? box.id === lease.mailboxId
        : box.active && box.occupancy === 'available' && rentalPlansFor(box).length
    );
    if (!boxes.length || (lease && !rentalPlansFor(boxes[0]).length)) {
      addBack('Back to mailboxes', () => latestList('mailboxes'));
      const notice = panel(
        'Rental price needed',
        lease
          ? 'This mailbox size needs an active rental price before you can renew.'
          : 'Choose a mailbox with an active rental price.'
      );
      if (manager())
        notice.append(button('Set rental prices', () => showMailboxSetup(), 'ms-button ms-primary'));
      else notice.append(node('p', 'Ask the owner to set a rental price in Mailbox setup.', 'ms-help'));
      content.append(notice);
      return;
    }
    const mailbox = field('Mailbox', 'lease-mailbox', {
        value: lease?.mailboxId || mailboxId,
        required: true,
        options: [
          ['', 'Choose an available mailbox'],
          ...boxes.map((box) => [
            box.id,
            'Mailbox ' + box.number + ' · ' + (box.size || 'Size not recorded'),
          ]),
        ],
      }),
      plan = field('Rental plan & price', 'lease-plan', { required: true, options: [] }),
      start = field(lease ? 'New period starts (optional)' : 'Rental starts', 'lease-start', {
        type: 'date',
        required: !lease,
        value: lease?.endDate || today(),
      }),
      prorate = field('Short first period ends (optional)', 'lease-prorate', {
        type: 'date',
        help: 'Leave blank for the full plan period. The service calculates any prorated amount.',
      }),
      customer = field('Customer’s full name', 'lease-name', {
        value: lease?.customer?.name || '',
        required: true,
        maxLength: 100,
      }),
      phone = field('Phone', 'lease-phone', {
        value: lease?.customer?.phone || '',
        type: 'tel',
        maxLength: 30,
      }),
      email = field('Email', 'lease-email', {
        value: lease?.customer?.email || '',
        type: 'email',
        maxLength: 150,
      }),
      address = field('Customer’s home / business address', 'lease-address', {
        value: lease?.customer?.address || '',
        required: true,
        maxLength: 350,
      }),
      occupants = field('People receiving mail here (one name per line)', 'lease-occupants', {
        type: 'textarea',
        value: names(lease?.occupants).join('\n'),
        maxLength: 2000,
      }),
      authorized = field('Other authorized pickup people (one name per line)', 'lease-authorized', {
        type: 'textarea',
        value: names(lease?.authorizedPickup).join('\n'),
        maxLength: 2000,
      }),
      authorization = check(
        'I checked that this customer may rent the mailbox and authorized the people listed.',
        'lease-authorization',
        { required: true }
      );
    const grid = node('div', undefined, 'ms-grid');
    grid.append(mailbox.wrapper, plan.wrapper, start.wrapper);
    entry.append(node('h4', '1. Mailbox & rental period'), grid);
    const extras = node('details', undefined, 'ms-rental-extras');
    extras.append(
      node('summary', 'Additional people or a shorter first period — optional'),
      prorate.wrapper,
      occupants.wrapper,
      authorized.wrapper
    );
    if (!lease) {
      const contacts = node('div', undefined, 'ms-grid');
      for (const field of [mailbox, customer, occupants, authorized]) {
        field.input.addEventListener('input', () => { authorization.input.checked = false; });
      }
      contacts.append(customer.wrapper, phone.wrapper, email.wrapper, address.wrapper);
      entry.append(node('h4', '2. Customer details'), contacts, extras, authorization.wrapper);
    } else {
      mailbox.input.disabled = true;
      const advance = node('details', undefined, 'ms-rental-extras');
      advance.append(node('summary', 'Shorter renewal period — optional'), prorate.wrapper);
      entry.append(node('p', lease.customer?.name || 'Current customer', 'ms-panel-copy'), advance);
    }
    const pricePreview = node('p', undefined, 'ms-rental-price');
    pricePreview.id = 'ms-lease-price';
    pricePreview.setAttribute('role', 'status');
    grid.after(pricePreview);
    let expectedPeriod = null;
    const updatePrice = () => {
      const selected = (state?.ratePlans || []).find((p) => p.id === plan.input.value);
      expectedPeriod = null;
      if (!selected) {
        pricePreview.textContent = 'Choose a mailbox and a rental plan to see the price.';
        return;
      }
      try {
        const period = rentalPeriod(selected, start.input.value || lease?.endDate || '', prorate.input.value);
        if (lease && period.startDate < lease.endDate)
          throw new RangeError('A renewal cannot overlap the existing paid rental period.');
        expectedPeriod = rentalReview(selected, period);
        pricePreview.textContent = money(period.amountCents) + ' before register tax · ' +
          (period.prorated ? period.billedDays + ' of ' + period.fullDays + ' days' : rentalPeriodLabel(selected)) +
          ' · Starts ' + period.startDate + ' · Ends before ' + period.endDate;
      } catch (error) {
        pricePreview.textContent = error.message;
      }
    };
    plan.input.addEventListener('change', updatePrice);
    for (const item of [start, prorate]) {
      item.input.addEventListener('input', updatePrice);
      item.input.addEventListener('change', updatePrice);
    }
    const updatePlans = () => {
      const selected = plan.input.value,
        box = (state?.mailboxes || []).find((item) => item.id === mailbox.input.value);
      plan.input.replaceChildren(new Option(box ? 'Choose a price plan' : 'Choose a mailbox first', ''));
      for (const item of rentalPlansFor(box))
        plan.input.append(
          new Option(
            `${item.name} · ${money(item.amountCents)} / ${item.periodCount} ${item.periodUnit}`,
            item.id
          )
        );
      plan.input.value = [...plan.input.options].some((option) => option.value === selected) ? selected : '';
      plan.input.disabled = !box;
      if (!plan.input.value && plan.input.options.length === 2) plan.input.selectedIndex = 1;
      updatePrice();
    };
    mailbox.input.addEventListener('change', updatePlans);
    updatePlans();
    if (lease?.ratePlanId && [...plan.input.options].some((option) => option.value === lease.ratePlanId)) {
      plan.input.value = lease.ratePlanId;
      updatePrice();
    }
    const save = button(
      lease ? 'Prepare renewal payment' : 'Save rental & show payment',
      null,
      'ms-button ms-primary'
    );
    save.type = 'submit';
    entry.append(save);
    const request = requestFor();
    entry.addEventListener('submit', (event) => {
      event.preventDefault();
      run(
        async () => {
          if (!expectedPeriod)
            throw Object.assign(new Error(pricePreview.textContent), {
              focusId: prorate.input.value ? prorate.input.id : start.input.id,
            });
          const shared = {
            staff: actor(),
            ratePlanId: plan.input.value,
            expectedPeriod,
            ...(start.input.value ? { startDate: start.input.value } : {}),
            ...(prorate.input.value ? { prorateUntilDate: prorate.input.value } : {}),
          };
          const payload = lease
            ? shared
            : {
                ...shared,
                mailboxId: mailbox.input.value,
                customer: {
                  name: customer.input.value.trim(),
                  phone: phone.input.value.trim(),
                  email: email.input.value.trim(),
                  address: address.input.value.trim(),
                },
                occupants: nameLines(occupants.input.value),
                authorizedPickup: nameLines(authorized.input.value),
                authorizationConfirmed: authorization.input.checked,
              };
          const isCurrent = currentIntake();
          let result;
          try {
            result = await call(
              lease ? '/leases/' + encodeURIComponent(lease.id) + '/renew' : '/leases',
              request(payload)
            );
          } catch (error) {
            if (!['RENTAL_PRICE_CHANGED', 'RENTAL_RATE_MISMATCH'].includes(error.code) || !isCurrent()) throw error;
            const saved = captureTask();
            if (await load({ isCurrent })) {
              await resumeTask(saved);
              showError(error);
            }
            return;
          }
          if (!(await load({ isCurrent }))) return;
          await showLease(result.lease?.id || lease?.id);
        },
        { sourceForm: entry }
      );
    });
    section.append(entry);
    addBack('Back to mailboxes', () => latestList('mailboxes'));
    content.append(section);
  }
  async function showLease(id) {
    if (!id)
      throw new Error('No rental reference was returned. Check mailboxes before creating another rental.');
    const fromDirectory = currentView === 'mailboxes' && content.querySelector('#mw-wall, #ms-mailbox-list');
    const view = fromDirectory ? generation : beginView('lease-detail', 'mailboxes');
    let result = await call('/leases/' + encodeURIComponent(id), undefined, 'GET');
    if (view !== generation || !dialog.open) return;
    if (await linkCurrentRentalPayments(api, result, actor))
      result = await call('/leases/' + encodeURIComponent(id), undefined, 'GET');
    if (view !== generation || !dialog.open) return;
    if (fromDirectory) {
      rememberMailboxPosition({ leaseId: id });
      beginView('lease-detail', 'mailboxes');
    }
    currentId = id;
    const lease = result.lease;
    if (state) state.leases = (state.leases || []).map((saved) => (saved.id === id ? lease : saved));
    const box = (state?.mailboxes || []).find((item) => item.id === lease.mailboxId);
    addBack('Back to mailboxes', () => latestList('mailboxes'));
    const section = panel(
      'Mailbox ' + valueText(box?.number || lease.mailboxNumber) + ' · ' + valueText(lease.customer?.name)
    );
    const status = rentalStatus(lease, today());
    section.append(badge(status.label, status.attention));
    const customerDetails = node('details', undefined, 'ms-panel ms-rental-contact');
    customerDetails.append(node('summary', 'Customer, address & authorized people'));
    metadata(customerDetails, [
      ['Customer', lease.customer?.name],
      ['Phone', lease.customer?.phone],
      ['Email', lease.customer?.email],
      ['Customer address', lease.customer?.address],
      ['Rental starts', lease.startDate],
      [status.dateLabel, lease.endDate],
      ['People receiving mail', names(lease.occupants).join(', ')],
      ['Authorized pickup people', names(lease.authorizedPickup).join(', ')],
    ]);
    section.append(node('p', status.dateLabel + ' · ' + lease.endDate, 'ms-panel-copy'));
    if (status.localRenewal) section.append(
      node(
        'p',
        'The renewal due date starts the next period; it is not an extra included rental day.',
        'ms-help'
      )
    );
    if (status.localRenewal && !result.charges.some((c) => c.status === 'pending')) {
      if (rentalPlansFor(box).length)
        section.append(button('Renew rental', () => leaseForm({ lease }), 'ms-button ms-primary'));
      else {
        section.append(badge('Rental price needed to renew', true));
        if (manager()) section.append(button('Set rental prices', () => showMailboxSetup()));
        else
          section.append(node('p', 'Ask the owner to set a rental price for this mailbox size.', 'ms-help'));
      }
    }
    const next = node('div', undefined, 'ms-rental-next');
    next.id = 'ms-rental-next';
    const plan = rentalPlansFor(box).find((p) => p.id === lease.ratePlanId);
    if (plan && !lease.squareBillingLinked && lease.status !== 'closed')
      next.append(
        node('strong', 'Future renewal plan: ' + money(plan.amountCents) + ' · ' + rentalPeriodLabel(plan))
      );
    const pendingCharge = result.charges.find((c) => c.status === 'pending');
    next.append(
      node(
        'p',
        lease.paymentReviewRequired
          ? 'The saved payment needs owner review. Check the original receipt before taking more money.'
          : lease.squareBillingLinked
            ? 'Square handles this renewal. Ask the owner to check Square before collecting payment.'
            : lease.status === 'closed'
              ? 'This rental is closed.'
            : pendingCharge
              ? lease.status === 'pending_payment'
                ? 'Next: collect the rental payment below. The mailbox stays reserved until payment is linked.'
                : 'Next: collect the renewal payment below. The paid end date changes only after payment.'
              : manager() && !paperworkComplete(lease, today())
                ? 'Next: finish the agreement and identity paperwork review.'
                : 'Next renewal due: ' + lease.endDate
      )
    );
    if (manager() && !paperworkComplete(lease, today()) && lease.status !== 'closed')
      next.append(
        button('Review paperwork', () => {
          const target = document.getElementById('ms-paperwork-review');
          if (target) {
            target.open = true;
            target.scrollIntoView({ block: 'start' });
            target.querySelector('input')?.focus();
          }
        })
      );
    section.insertBefore(next, section.children[1] || null);
    content.append(section);
    renderCharges(content, result.charges, {
      reload: () => showLease(id),
      compact: true,
      blockPayment: lease.paymentReviewRequired === true || lease.squareBillingLinked === true,
    });
    if (pendingCharge) {
      const pay = content.querySelector('[data-charge-id=\"' + pendingCharge.id + '\"] .ms-primary');
      if (pay) {
        const payLine = node('div', undefined, 'ms-rental-pay-action');
        payLine.append(
          node('strong', 'Current charge: ' + money(pendingCharge.amountCents) + ' before register tax'),
          pay
        );
        next.append(payLine);
      }
    }
    content.append(customerDetails);
    if (typeof openExtras === 'function' && lease.status === 'active')
      section.append(
        button('Forward mail / packages', () => {
          dialog.close();
          openExtras({ tab: 'forwarding', leaseId: lease.id });
        })
      );
    if (manager()) {
      if (lease.status === 'active') squareBillingPanel(lease, view);
      complianceForm(lease);
      if (lease.status !== 'closed' && !lease.squareBillingLinked) closeLeaseForm(lease);
    } else
      content.append(
        node(
          'p',
          'A manager reviews the signed agreement and required identity / PS Form 1583 references. No identity images are collected here.',
          'ms-notice'
        )
      );
    events(content, lease.events);
  }
  function squareBillingPanel(lease, view) {
    const panel = node('details', undefined, 'ms-panel');
    panel.dataset.ownerActivity = 'true';
    const path = '/leases/' + encodeURIComponent(lease.id) + '/square-billing',
      status = node('p', undefined, 'ms-panel-copy');
    status.setAttribute('role', 'status');
    const report = node('div', undefined, 'ms-grid');
    panel.append(
      node(
        'summary',
        lease.squareBillingLinked ? 'Square billing linked' : 'Link an existing Square subscription'
      ),
      node(
        'p',
        'Square manages the charges. This link lets the owner check invoices here. A Square invoice does not change the paid-through date in ToughShip.',
        'ms-help'
      ),
      status,
      report
    );
    const current = () => view === generation && dialog.open && manager();
    if (lease.squareBillingLinked) {
      const requestId = crypto.randomUUID();
      panel.append(
        button('Check Square billing', () =>
          run(async () => {
            const result = await call(path + '-check', {});
            if (!current()) return;
            report.replaceChildren();
            const checked = result.status,
              label = checked.status.toLowerCase().replaceAll('_', ' ');
            status.textContent =
              'Square subscription is ' +
              label +
              (checked.canceledDate ? ' · Cancellation date ' + checked.canceledDate : '') +
              '.';
            if (checked.termsChanged)
              report.append(
                node(
                  'p',
                  'The saved billing terms differ from the current Square plan or store tax settings. Review the amount and schedule in Square Dashboard.',
                  'ms-help'
                )
              );
            for (const invoice of checked.invoices) {
              const paymentLabel = ['UNPAID', 'FAILED', 'PARTIALLY_PAID', 'PAYMENT_PENDING'].includes(
                invoice.status
              )
                ? 'Needs payment review'
                : invoice.status.toLowerCase().replaceAll('_', ' ');
              report.append(
                node('p', (invoice.dueDate || 'Recent Square invoice') + ' · ' + paymentLabel, 'ms-help')
              );
            }
            if (!checked.invoices.length)
              report.append(node('p', 'Square shows no invoices yet.', 'ms-help'));
            if (!checked.stopped) {
              report.append(
                node(
                  'p',
                  checked.status === 'DEACTIVATED'
                    ? 'Square has deactivated this subscription. It may still be resumed in Square. Confirm cancellation there before removing the local link.'
                    : 'Manage or cancel billing in Square Dashboard before removing this link.',
                  'ms-help'
                )
              );
              return;
            }
            const reviewed = check(
              'I checked all invoices for this subscription in Square Dashboard. I resolved open invoices and verified which rental periods are already paid.',
              'ms-square-invoice-review'
            );
            const unlink = button('Remove link from ToughShip', () =>
              run(async () => {
                await call(path + '-unlink', { requestId, invoicesReviewed: reviewed.input.checked });
                if (current()) await showLease(lease.id);
              })
            );
            unlink.disabled = true;
            reviewed.input.addEventListener('change', () => {
              unlink.disabled = !reviewed.input.checked;
            });
            report.append(reviewed.wrapper, unlink);
          })
        )
      );
    } else {
      const subscription = field('Subscription ID from Square Dashboard', 'ms-square-subscription', {
        required: true,
        maxLength: 255,
      });
      let requestId = crypto.randomUUID();
      subscription.input.addEventListener('input', () => {
        requestId = crypto.randomUUID();
        status.textContent = '';
        report.replaceChildren();
      });
      panel.append(
        subscription.wrapper,
        button('Review Square subscription', () =>
          run(async () => {
            if (!subscription.input.reportValidity()) return;
            const subscriptionId = subscription.input.value.trim(),
              { review } = await call(path + '-review', { subscriptionId });
            if (!current() || subscription.input.value.trim() !== subscriptionId) return;
            status.textContent = 'Square customer, store location and rental terms match.';
            const { terms } = review,
              cadence = {
                MONTHLY: 'month',
                QUARTERLY: '3 months',
                EVERY_SIX_MONTHS: '6 months',
                ANNUAL: 'year',
              }[terms.cadence];
            const reference = field(
              'Where the signed billing permission is kept',
              'ms-square-consent-reference',
              { required: true, maxLength: 200 }
            );
            const consent = check(
              'The customer signed permission for this amount, schedule and start date.',
              'ms-square-consent'
            );
            const save = button(
              'Save Square billing link',
              () =>
                run(async () => {
                  if (!reference.input.reportValidity()) return;
                  await call(path + '-link', {
                    subscriptionId,
                    requestId,
                    reviewHash: review.reviewHash,
                    consentReference: reference.input.value.trim(),
                    customerConsented: consent.input.checked,
                  });
                  if (current()) await showLease(lease.id);
                }),
              'ms-button ms-primary'
            );
            save.disabled = true;
            consent.input.addEventListener('change', () => {
              save.disabled = !consent.input.checked;
            });
            report.replaceChildren(
              node(
                'p',
                money(terms.totalCents) +
                  ' per ' +
                  cadence +
                  ' · First Square billing date ' +
                  terms.startDate,
                'ms-panel-copy'
              ),
              reference.wrapper,
              consent.wrapper,
              save
            );
          })
        )
      );
    }
    content.append(panel);
  }
  function complianceForm(lease) {
    const details = node('details', undefined, 'ms-panel');
    details.id = 'ms-paperwork-review';
    details.append(
      node('summary', 'Review agreement & identity paperwork'),
      node(
        'p',
        'Record references to the documents actually reviewed. This checklist does not establish legal or postal compliance. Do not type identity document numbers or upload ID images.',
        'ms-panel-copy'
      )
    );
    const links = node('p', undefined, 'ms-links');
    for (const [label, url] of [
      ['USPS PS Form 1583', 'https://about.usps.com/forms/ps1583.pdf'],
      ['USPS mail receiving agency rules', 'https://pe.usps.com/text/dmm300/508.htm'],
    ]) {
      const link = node('a', label);
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      links.append(link);
    }
    details.append(links);
    const entry = form(),
      agreement = check('I reviewed the signed mailbox agreement.', 'agreement-acknowledged', {
        checked: lease.agreement?.acknowledged,
      }),
      reference = field('Agreement storage reference', 'agreement-reference', {
        value: lease.agreement?.reference || '',
        maxLength: 200,
        placeholder: 'Signed agreement file reference',
      }),
      agreementDate = field('Agreement date', 'agreement-date', {
        type: 'date',
        value: lease.agreement?.date || '',
      }),
      formReference = field('PS Form 1583 storage reference', 'identity-reference', {
        value: lease.identity?.form1583Reference || '',
        maxLength: 200,
        placeholder: 'Protected document reference, not an ID number',
      }),
      formDate = field('PS Form 1583 review date', 'identity-date', {
        type: 'date',
        value: lease.identity?.form1583Date || '',
      }),
      primary = field('Primary ID expiry', 'identity-primary-expiry', {
        type: 'date',
        value: lease.identity?.primaryExpiry || '',
      }),
      secondary = field('Secondary ID expiry', 'identity-secondary-expiry', {
        type: 'date',
        value: lease.identity?.secondaryExpiry || '',
      }),
      primaryNoExpiry = check('Primary ID has no expiration date.', 'identity-primary-no-expiry', {
        checked: lease.identity?.primaryNoExpiry,
      }),
      secondaryNoExpiry = check('Secondary ID has no expiration date.', 'identity-secondary-no-expiry', {
        checked: lease.identity?.secondaryNoExpiry,
      }),
      review = check(
        'I checked the current requirements and reviewed the required identity and authorization documents.',
        'identity-reviewed',
        { checked: lease.identity?.reviewConfirmed }
      ),
      reason = field('Review / change note', 'compliance-reason', { required: true, maxLength: 500 }),
      save = button('Save document review');
    save.type = 'submit';
    const toggleExpiry = (checkbox, input) => {
      input.disabled = checkbox.checked;
      if (checkbox.checked) input.value = '';
    };
    primaryNoExpiry.input.addEventListener('change', () =>
      toggleExpiry(primaryNoExpiry.input, primary.input)
    );
    secondaryNoExpiry.input.addEventListener('change', () =>
      toggleExpiry(secondaryNoExpiry.input, secondary.input)
    );
    toggleExpiry(primaryNoExpiry.input, primary.input);
    toggleExpiry(secondaryNoExpiry.input, secondary.input);
    const grid = node('div', undefined, 'ms-grid');
    grid.append(
      reference.wrapper,
      agreementDate.wrapper,
      formReference.wrapper,
      formDate.wrapper,
      primary.wrapper,
      secondary.wrapper,
      primaryNoExpiry.wrapper,
      secondaryNoExpiry.wrapper
    );
    entry.append(agreement.wrapper, grid, review.wrapper, reason.wrapper, save);
    entry.addEventListener('submit', (event) => {
      event.preventDefault();
      run(
        async () => {
          await call('/leases/' + encodeURIComponent(lease.id) + '/compliance', {
            staff: actor(),
            reason: reason.input.value.trim(),
            agreement: {
              acknowledged: agreement.input.checked,
              reference: reference.input.value.trim(),
              date: agreementDate.input.value,
            },
            identity: {
              form1583Reference: formReference.input.value.trim(),
              form1583Date: formDate.input.value,
              primaryExpiry: primary.input.value,
              secondaryExpiry: secondary.input.value,
              primaryNoExpiry: primaryNoExpiry.input.checked,
              secondaryNoExpiry: secondaryNoExpiry.input.checked,
              reviewConfirmed: review.input.checked,
            },
          });
          await load();
          await showLease(lease.id);
        },
        { sourceForm: entry }
      );
    });
    details.append(entry);
    content.append(details);
  }
  function closeLeaseForm(lease) {
    const details = node('details', undefined, 'ms-panel');
    details.dataset.ownerActivity = 'true';
    details.append(node('summary', 'Manager: close this rental'));
    const entry = form(),
      reason = field('Reason for closing', 'close-lease-reason', { required: true, maxLength: 500 }),
      save = button('Close rental', null, 'ms-button ms-danger');
    save.type = 'submit';
    entry.append(
      node(
        'p',
        'Check outstanding charges, customer belongings and forwarding arrangements first. Closing a local record does not refund payments or forward mail.',
        'ms-help'
      ),
      reason.wrapper,
      save
    );
    entry.addEventListener('submit', (event) => {
      event.preventDefault();
      run(
        async () => {
          await call('/leases/' + encodeURIComponent(lease.id) + '/close', {
            staff: actor(),
            reason: reason.input.value.trim(),
          });
          await load();
          await showLease(lease.id);
        },
        { sourceForm: entry }
      );
    });
    details.append(entry);
    content.append(details);
  }
  function showMailboxSetup() {
    beginView('mailbox-setup', 'setup');
    if (!manager()) {
      content.append(
        node(
          'p',
          'Unlock owner access in Store settings to add mailbox numbers or set rental prices.',
          'ms-notice'
        )
      );
      return;
    }
    const ready = mailboxSetupState(state),
      checklist = node('div', undefined, 'ms-setup-cards');
    checklist.id = 'ms-manager-setup';
    const numbers = panel(
        '1. Add mailbox numbers',
        ready.boxCount
          ? ready.boxCount + ' active mailboxes saved. Add another number or a whole range.'
          : 'Enter the numbers printed on your physical mailboxes.'
      ),
      prices = panel(
        '2. Set rental prices',
        ready.ready
          ? 'Every active mailbox size has a rental price.'
          : ready.missingSizes.length
            ? 'Prices still needed for: ' + ready.missingSizes.join(', ') + '.'
            : 'Choose a price for each mailbox size.'
      );
    numbers.append(button('Add mailbox numbers', () => mailboxBatchForm(), 'ms-button ms-primary'));
    prices.append(button('Add a rental price', () => planEditor(), 'ms-button ms-primary'));
    checklist.append(numbers, prices);
    content.append(checklist);
    const plans = panel(
      'Rental plans & prices',
      'Each price covers the full selected period. Changing a plan applies to future charges; saved receipts keep their original price.'
    );
    for (const plan of state?.ratePlans || []) {
      const row = node('div', undefined, 'ms-plan'),
        copy = node('div');
      copy.append(
        node('strong', plan.name),
        node(
          'p',
          `${plan.size} · ${money(plan.amountCents)} · ${rentalPeriodLabel(plan)}${plan.enabled ? '' : ' · Stopped'}`
        )
      );
      row.append(
        copy,
        button('Edit price', () => planEditor(plan), 'ms-button ms-small')
      );
      plans.append(row);
    }
    if (!(state?.ratePlans || []).length) empty(plans, 'No rental prices yet. Add your first price above.');
    content.append(plans);
    const finish = panel(
      '3. Rent the mailbox',
      'Choose a mailbox, enter the customer and collect the rental payment. Review the signed agreement and identity paperwork separately.'
    );
    const rent = button('Open mailbox rentals', () => showMailboxes(), 'ms-button ms-primary');
    finish.append(
      rent,
      node('p', 'These are manually renewed rentals. No automatic card payments are set up.', 'ms-help')
    );
    content.append(finish);
    const storage = node('details', undefined, 'ms-panel');
    storage.append(
      node('summary', 'Incoming package storage fees — separate from mailbox rent'),
      node(
        'p',
        'These prices are for receiving and storing packages. They do not change mailbox rental plans.',
        'ms-help'
      ),
      button('Set package storage fees', () => settingsEditor())
    );
    content.append(storage);
    addBack('Back to mailboxes', () => latestList('mailboxes'));
  }
  function mailboxBatchForm() {
    beginView('mailbox-batch', 'setup');
    if (!manager()) {
      showError(new Error('Unlock owner access before adding mailbox numbers.'));
      return;
    }
    const section = panel(
        'Add mailbox numbers',
        'Add one number, a range such as 101-110, or a list separated by commas. Add different mailbox sizes separately.'
      ),
      entry = form(),
      numbers = field('Mailbox numbers', 'batch-numbers', {
        required: true,
        type: 'textarea',
        maxLength: 5000,
        placeholder: '101-110, 201, 202',
      }),
      size = field('Mailbox size', 'batch-size', {
        required: true,
        maxLength: 40,
        placeholder: 'Small, Medium or Large',
      }),
      preview = node('p', undefined, 'ms-notice'),
      review = check('These are the correct physical mailbox numbers and size.', 'batch-reviewed', {
        required: true,
      }),
      save = button('Save mailbox numbers', null, 'ms-button ms-primary'),
      request = requestFor();
    save.id = 'ms-save-mailbox-numbers';
    save.type = 'submit';
    save.disabled = true;
    preview.id = 'ms-batch-preview';
    const sizes = [...new Set((state?.mailboxes || []).map((b) => b.size))],
      choices = node('datalist');
    choices.id = 'ms-mailbox-sizes';
    for (const name of sizes) choices.append(new Option(name, name));
    size.input.setAttribute('list', choices.id);
    const update = () => {
      review.input.checked = false;
      try {
        const values = parseMailboxNumbers(numbers.input.value),
          existing = new Set((state?.mailboxes || []).map((b) => b.number.toLocaleLowerCase('en-US'))),
          duplicates = values.filter((n) => existing.has(n.toLocaleLowerCase('en-US')));
        if (duplicates.length)
          throw Error(
            'Already saved: ' + duplicates.slice(0, 5).join(', ') + '. Remove these numbers first.'
          );
        preview.textContent =
          values.length +
          ' new ' +
          (values.length === 1 ? 'mailbox' : 'mailboxes') +
          ': ' +
          values.join(', ');
        save.disabled = !size.input.value.trim();
      } catch (error) {
        preview.textContent = error.message;
        save.disabled = true;
      }
    };
    numbers.input.addEventListener('input', update);
    size.input.addEventListener('input', update);
    entry.append(numbers.wrapper, size.wrapper, choices, preview, review.wrapper, save);
    entry.addEventListener('submit', (event) => {
      event.preventDefault();
      run(
        async () => {
          if (!review.input.checked) throw Error('Check the mailbox numbers and size before saving.');
          await call(
            '/mailboxes/batch',
            request({
              numberList: numbers.input.value,
              size: size.input.value.trim(),
              reviewConfirmed: true,
              staff: actor(),
            })
          );
          await load();
          showMailboxSetup();
        },
        { sourceForm: entry }
      );
    });
    section.append(entry);
    addBack('Back to mailbox setup', () => showMailboxSetup());
    content.append(section);
    numbers.input.focus();
  }
  function mailboxEditor(record = {}) {
    beginView('mailbox-editor', 'mailboxes');
    if (!manager()) {
      showError(new Error('Manager access is required to edit mailbox inventory.'));
      return;
    }
    addBack('Back to mailboxes', () => latestList('mailboxes'));
    const section = panel(
        record.id ? 'Change mailbox number or size' : 'Add a mailbox',
        record.leaseId
          ? `${record.customerName} keeps this mailbox rental and the current paid end date (${record.endDate}). A new-size price applies only to future renewals.`
          : undefined
      ),
      entry = form(),
      number = field('Mailbox number', 'box-number', {
        required: true,
        value: record.number || '',
        maxLength: 40,
      }),
      size = field('Size / description', 'box-size', {
        required: true,
        value: record.size || '',
        maxLength: 40,
        placeholder: 'e.g. Small',
      }),
      active = check('Available for rental', 'box-active', { checked: record.active !== false }),
      save = button(
        record.id ? 'Save reviewed mailbox change' : 'Save new mailbox',
        null,
        'ms-button ms-primary'
      );
    save.type = 'submit';
    entry.append(number.wrapper, size.wrapper, active.wrapper);
    const plan = field('Price plan for future renewals', 'box-future-plan', {
        options: [['', 'Choose a plan for the new size']],
        help: 'The customer’s current paid period and past receipts keep their original amounts.',
      }),
      reason = field('Why is this mailbox changing?', 'box-reason', {
        required: !!record.id,
        maxLength: 200,
      }),
      review = check(
        'I reviewed this change. Keep the same customer and current paid rental period.',
        'box-review',
        { required: !!record.id }
      );
    if (record.id) {
      entry.append(plan.wrapper, reason.wrapper, review.wrapper);
      const updatePlan = () => {
        const selected = plan.input.value,
          required = !!record.leaseId && size.input.value.trim() !== record.size;
        plan.wrapper.hidden = !required;
        plan.input.required = required;
        plan.input.replaceChildren(new Option('Choose a plan for the new size', ''));
        for (const item of (state?.ratePlans || []).filter(
          (row) => row.enabled && row.size === size.input.value.trim()
        ))
          plan.input.append(
            new Option(
              `${item.name} · ${money(item.amountCents)} / ${item.periodCount} ${item.periodUnit}`,
              item.id
            )
          );
        plan.input.value = [...plan.input.options].some((option) => option.value === selected)
          ? selected
          : '';
      };
      size.input.addEventListener('input', updatePlan);
      updatePlan();
      if (record.leaseId) {
        active.input.checked = true;
        active.input.disabled = true;
      }
    }
    entry.append(save);
    const request = requestFor();
    entry.addEventListener('submit', (event) => {
      event.preventDefault();
      run(
        async () => {
          const shared = {
            staff: actor(),
            ...(record.id ? { id: record.id } : {}),
            number: number.input.value.trim(),
            size: size.input.value.trim(),
            active: active.input.checked,
          };
          await call(
            record.id ? '/mailboxes/change' : '/mailboxes',
            record.id
              ? request({
                  ...shared,
                  expectedEventId: record.events?.at(-1)?.id,
                  expectedLeaseId: record.leaseId || null,
                  expectedLeaseEventId: record.leaseEventId || null,
                  reason: reason.input.value.trim(),
                  reviewConfirmed: review.input.checked,
                  ...(!plan.wrapper.hidden ? { ratePlanId: plan.input.value } : {}),
                })
              : shared
          );
          await load();
          await showMailboxes();
        },
        { sourceForm: entry }
      );
    });
    section.append(entry);
    content.append(section);
  }
  function planEditor(record = {}) {
    const returnToSetup = currentView === 'mailbox-setup';
    beginView('plan-editor', 'mailboxes');
    if (!manager()) {
      showError(new Error('Manager access is required to edit rental prices.'));
      return;
    }
    addBack(returnToSetup ? 'Back to mailbox setup' : 'Back to mailboxes', () =>
      returnToSetup ? showMailboxSetup() : latestList('mailboxes')
    );
    const section = panel(
        record.id ? 'Edit rental price plan' : 'Add a rental price plan',
        'Choose a price for this exact period. Existing charges keep their original amounts.'
      ),
      entry = form(),
      name = field('Plan name', 'plan-name', { required: true, value: record.name || '', maxLength: 100 }),
      size = field('Mailbox size this plan is for', 'plan-size', {
        required: true,
        value: record.size || '',
        maxLength: 80,
      }),
      period = field('Period length', 'plan-count', {
        required: true,
        type: 'number',
        value: record.periodCount ?? '',
      }),
      unit = field('Period unit', 'plan-unit', {
        options: [
          ['months', 'Months'],
          ['days', 'Days'],
        ],
        value: record.periodUnit || 'months',
      }),
      amount = field('Customer price for this period ($)', 'plan-amount', {
        required: true,
        value: dollars(record.amountCents),
        placeholder: 'Enter the store’s actual price',
      }),
      enabled = check('Allow staff to select this plan', 'plan-enabled', {
        checked: record.enabled !== false,
      }),
      save = button('Save price plan', null, 'ms-button ms-primary');
    period.input.min = '1';
    period.input.max = '3650';
    period.input.step = '1';
    amount.input.inputMode = 'decimal';
    save.type = 'submit';
    const grid = node('div', undefined, 'ms-grid');
    grid.append(name.wrapper, size.wrapper, period.wrapper, unit.wrapper, amount.wrapper);
    entry.append(grid, enabled.wrapper, save);
    const preset = field('Rental period', 'plan-period', {
        options: [
          ['1', 'Every month'],
          ['3', 'Every 3 months'],
          ['6', 'Every 6 months'],
          ['12', 'Every year'],
          ['custom', 'Other period'],
        ],
        value:
          record.periodUnit === 'days' || (record.id && ![1, 3, 6, 12].includes(record.periodCount))
            ? 'custom'
            : String(record.periodCount || 1),
      }),
      custom = node('div', undefined, 'ms-grid');
    custom.append(period.wrapper, unit.wrapper);
    grid.insertBefore(preset.wrapper, amount.wrapper);
    entry.insertBefore(custom, enabled.wrapper);
    let manualName = !!record.id;
    name.input.addEventListener('input', () => (manualName = true));
    const sizeChoices = node('datalist');
    sizeChoices.id = 'ms-plan-size-choices';
    const knownSizes = [...new Set((state?.mailboxes || []).filter((b) => b.active).map((b) => b.size))];
    for (const value of knownSizes) sizeChoices.append(new Option(value, value));
    size.input.setAttribute('list', sizeChoices.id);
    entry.append(sizeChoices);
    if (!record.id && knownSizes.length === 1) size.input.value = knownSizes[0];
    const updatePeriod = () => {
      period.input.max = unit.input.value === 'months' ? '120' : '3660';
      custom.hidden = preset.input.value !== 'custom';
      if (!custom.hidden) {
        period.input.required = true;
        unit.input.required = true;
      } else {
        period.input.value = preset.input.value;
        unit.input.value = 'months';
        period.input.required = false;
        unit.input.required = false;
      }
      if (!manualName)
        name.input.value = [
          size.input.value.trim(),
          rentalPeriodLabel({ periodUnit: unit.input.value, periodCount: Number(period.input.value) }),
        ]
          .filter(Boolean)
          .join(' · ');
    };
    preset.input.addEventListener('change', updatePeriod);
    size.input.addEventListener('input', updatePeriod);
    period.input.addEventListener('input', () => {
      if (!manualName) updatePeriod();
    });
    unit.input.addEventListener('change', updatePeriod);
    updatePeriod();
    const planRequest = requestFor();
    entry.addEventListener('submit', (event) => {
      event.preventDefault();
      run(
        async () => {
          await call(
            '/rate-plans',
            planRequest({
              staff: actor(),
              ...(record.id ? { id: record.id } : {}),
              name: name.input.value.trim(),
              size: size.input.value.trim(),
              periodUnit: unit.input.value,
              periodCount: integer(period.input.value, period.input.id, {
                min: 1,
                max: unit.input.value === 'months' ? 120 : 3660,
              }),
              amountCents: cents(amount.input.value, amount.input.id),
              enabled: enabled.input.checked,
            })
          );
          await load();
          if (returnToSetup) showMailboxSetup();
          else await showMailboxes();
        },
        { sourceForm: entry }
      );
    });
    section.append(entry);
    content.append(section);
  }
  function settingsEditor() {
    beginView('settings', 'mailboxes');
    if (!manager()) {
      showError(new Error('Manager access is required to edit storage fees.'));
      return;
    }
    addBack('Back to mailboxes', () => latestList('mailboxes'));
    const current = state?.settings?.storage || {},
      section = panel(
        'Package storage prices',
        'Enter every amount explicitly. Use 0 for a free service. Blank amounts do not mean free.'
      ),
      entry = form(),
      initial = field('Initial fee ($)', 'storage-initial', {
        required: true,
        value: current.configured ? dollars(current.initialCents) : '',
      }),
      daily = field('Storage fee per billable day ($)', 'storage-daily', {
        required: true,
        value: current.configured ? dollars(current.dailyCents) : '',
      }),
      free = field('Free storage days', 'storage-free-days', {
        type: 'number',
        required: true,
        value: current.configured ? current.freeDays : '',
      }),
      signature = check('Require a saved pickup signature with consent', 'storage-signature', {
        checked: state?.settings?.signatureRequired,
      }),
      typed = check('Allow typed-name pickup signatures with consent', 'storage-typed-signature', {
        checked: state?.settings?.typedSignatureAllowed === true,
      }),
      save = button('Save storage settings', null, 'ms-button ms-primary');
    for (const input of [initial.input, daily.input]) input.inputMode = 'decimal';
    free.input.min = '0';
    free.input.step = '1';
    save.type = 'submit';
    entry.append(initial.wrapper, daily.wrapper, free.wrapper, signature.wrapper, typed.wrapper, save);
    entry.addEventListener('submit', (event) => {
      event.preventDefault();
      run(
        async () => {
          await call('/settings', {
            staff: actor(),
            storage: {
              initialCents: cents(initial.input.value, initial.input.id),
              dailyCents: cents(daily.input.value, daily.input.id),
              freeDays: integer(free.input.value, free.input.id),
            },
            signatureRequired: signature.input.checked,
            typedSignatureAllowed: typed.input.checked,
          });
          await load();
          await showMailboxes();
        },
        { sourceForm: entry }
      );
    });
    section.append(entry);
    content.append(section);
  }
  async function refresh() {
    if (!dialog.open || busy || dirty) return;
    if (!local()) {
      localOnly();
      return;
    }
    const view = currentView,
      id = currentId;
    await run(async () => {
      await load();
      if (view === 'package' && id) await showPackage(id);
      else if (view === 'lease-detail' && id) await showLease(id);
      else if (view === 'mailbox-setup') showMailboxSetup();
      else if (
        view === 'mailboxes' ||
        (!manager() && ['mailbox-editor', 'mailbox-batch', 'plan-editor', 'settings'].includes(view))
      )
        await showMailboxes();
      else if (view === 'packages') await showPackages();
    });
  }
  function clearClosedView() {
    mailboxPosition = null;
    currentSignature = null;
    intakeIdentity = null;
    intakeEmployee = null;
    pendingIntake = null;
    sharedNotice.hidden = true;
    generation++;
    loadSequence++;
    clearTimeout(managerTimer);
    clearMailboxWall();
    clearDraft();
    state = null;
    content.replaceChildren();
    summary.replaceChildren();
    notifications.textContent = '';
    printSheet.replaceChildren();
    printSheet.hidden = true;
    clearError();
  }
  async function open({ leaseId, packageId, mailboxId, boxNumber, tab, resume, entry, isCurrent } = {}) {
    if (isCurrent && !isCurrent()) return;
    if (busy) return;
    mailboxPosition = null;
    if (!dialog.open) clearClosedView();
    if (!resume) suspendedTask = null;
    if (dialog.open) {
      promotingDialog = true;
      dialog.close();
    }
    dialog.showModal();
    const person = getContext()?.state?.staff?.current?.name;
    signedIn.textContent = person ? 'Signed in: ' + person : '';
    signedIn.hidden = !person;
    identity.hidden = staffInput.readOnly && !!staffInput.value;
    nav.hidden = false;
    clearError();
    title.focus();
    if (!local()) {
      localOnly();
      return;
    }
    await run(async () => {
      if (resume?.fields.length) return reopenEntry(resume);
      if (!(await load({ isCurrent }))) return;
      if (resume) await resumeTask(resume);
      else if (leaseId) await showLease(leaseId);
      else if (packageId) await showPackage(packageId);
      else if (mailboxId || boxNumber) {
        const record = (state.mailboxes || []).find((row) => mailboxId ? row.id === mailboxId :
          String(row.number).toUpperCase() === boxNumber.toUpperCase());
        if (!record && boxNumber) {
          await showMailboxesList(boxNumber);
          const search = document.getElementById('ms-mailbox-search');
          search?.select();
          return;
        }
        if (!record) throw Error('This mailbox is no longer available. Find it again from Mailboxes.');
        beginView('mailboxes', 'mailboxes');
        addBack('Back to mailboxes', () => showMailboxes());
        const card = mailboxCard(record);
        content.append(card);
        if (boxNumber) {
          card.tabIndex = -1;
          card.focus();
        }
      } else if (tab === 'setup') showMailboxSetup();
      else if (entry === 'receive') receiveForm();
      else if (entry === 'renew') {
        mailboxView = 'list';
        await showMailboxes();
        if (isCurrent && !isCurrent()) return;
        const hint = node(
          'p',
          'Find the customer’s mailbox, open it, then choose Renew rental. No rental or charge is created by opening this list.',
          'ms-notice'
        );
        content.prepend(hint);
      } else if (tab === 'mailboxes') await showMailboxes();
      else await showPackages();
    });
  }
  function navigate({ entry } = {}) {
    if (!['receive', 'collect', 'renew'].includes(entry) || busy) return false;
    const identity = privateViewIdentity(getContext()?.state),
      isCurrent = () =>
        privateViewCurrent(getContext()?.state, identity, { capability: 'counter' }) &&
        document.body.dataset.staffEntryRequired !== 'true' &&
        document.body.dataset.hubOffline !== 'true';
    if (!isCurrent()) return false;
    const action = () => {
      if (isCurrent()) return open({ entry, isCurrent });
    };
    if (dialog.open) leave(action);
    else Promise.resolve(action()).catch(showError);
    return true;
  }
  close.addEventListener('click', () => leave(() => dialog.close()));
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    if (busy) showError(new Error('Wait for the current action to finish before closing this window.'));
    else leave(() => dialog.close());
  });
  dialog.addEventListener('input', (event) => {
    event.target.removeAttribute?.('aria-invalid');
    if (
      !busy &&
      content.contains(event.target) &&
      event.target.closest('form') &&
      !['packages', 'mailboxes'].includes(currentView)
    ) {
      dirty = true;
      lastEdited = event.target;
    }
  });
  dialog.addEventListener('change', (event) => {
    if (
      !busy &&
      content.contains(event.target) &&
      event.target.closest('form') &&
      !['packages', 'mailboxes'].includes(currentView)
    ) {
      dirty = true;
      lastEdited = event.target;
    }
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) {
      promotingDialog = false;
      return;
    }
    promotingDialog = false;
    clearClosedView();
  });
  document.addEventListener('shipsimple:owner-activity', () => {
    if (dialog.open && managerSession()) scheduleOwner();
  });
  for (const event of ['shipsimple:manager', 'shipsimple:state'])
    document.addEventListener(event, () => {
      if (!dialog.open) return;
      if (!managerSession()) {
        if (state?.manager) hideManagerData();
        else if (pendingIntake) restoreIntake();
        return;
      }
      if (!busy) refresh().catch(showError);
    });
  document.addEventListener('shipsimple:shared-update', (event) => {
    if (dialog.open && (event.detail?.domains || []).some((d) => d === 'all' || d === 'notifications'))
      loadEmailStatus();
  });
  document.addEventListener('shipsimple:suspend-task', (event) => {
    if (event.detail?.dialogId === dialog.id) suspendTask();
  });
  document.addEventListener('shipsimple:resume-task', (event) => {
    if (
      event.detail?.dialogId !== dialog.id ||
      !suspendedTask ||
      !getContext()?.state?.staff?.current ||
      getContext()?.state?.staff?.signInRequired
    )
      return;
    const saved = suspendedTask;
    suspendedTask = null;
    if (saved.intakeEmployee && saved.intakeEmployee !== getContext()?.state?.staff?.current?.id) return;
    open({ resume: saved }).catch(showError);
  });
  window.addEventListener('afterprint', () => {
    document.body.classList.remove('ms-printing');
    printSheet.hidden = true;
  });
  watchSharedList({
    dialog,
    content,
    domains: ['mail-services', 'register'],
    isSafe: () => !busy && !dirty && ['packages', 'mailboxes'].includes(currentView),
    refresh,
    onDeferred: sharedChanged,
  });
  return { open, refresh, navigate };
}
