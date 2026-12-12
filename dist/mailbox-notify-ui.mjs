import {icon} from './counter-icons.mjs';
import {buildBatchHoldDigest, buildPickupAlertMessage} from './mailbox-notify-core.mjs';
import {privateViewAllowed, privateViewCurrent, privateViewIdentity} from './private-view-scope.mjs';

const PAGE_SIZE = 100;
const access = {capability: 'counter'};

export function pickupEmailStatus(dashboard) {
  const settings = dashboard?.settings;
  if (typeof settings?.connected !== 'boolean' || typeof settings.sendingEnabled !== 'boolean') {
    return 'Email status unavailable';
  }
  if (!settings.connected) return 'Email not connected';
  if (!settings.sendingEnabled) return 'Email sending paused';
  return dashboard.testOnly || settings.testOnly ? 'Email in test mode' : 'Email connected';
}

export async function pickupAlertPage(api, offset = 0) {
  const [data, email] = await Promise.all([
    api('/api/operations/shipment-hub?stageGroup=customer_pickup&limit=' + PAGE_SIZE + '&offset=' + offset, undefined, 'GET'),
    api('/api/notifications', undefined, 'GET').catch(() => null),
  ]);
  if (data?.stageGroup !== 'customer_pickup' || !Array.isArray(data.records) ||
      data.offset !== offset || !Number.isSafeInteger(data.total) || data.total < 0 ||
      data.records.some(row => row?.stageGroup !== 'customer_pickup' || !row.inStore)) {
    throw Error('Could not verify the waiting packages.');
  }
  return {
    records: data.records, offset, total: data.total, hasMore: data.hasMore, email: pickupEmailStatus(email),
    ...(data.incompleteCustomerPickup ? {incomplete: true} : {})
  };
}

const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
};

let instance;
export const openPickupAlerts = () => instance?.open();

export function initPickupAlertsUI({ api, getContext = () => ({}), announce } = {}) {
  if (instance) return instance;
  if (typeof api !== 'function') throw Error('Pickup alerts require API access.');

  const moreContent = document.querySelector('#fast-more-tools .fast-more-content');
  if (moreContent && !document.getElementById('station-pickup-alerts')) {
    const toolBtn = el('button', undefined, 'station-nav-button cs-tool-button');
    toolBtn.type = 'button';
    toolBtn.id = 'station-pickup-alerts';
    toolBtn.title = 'Generate ready-to-send SMS & email pickup alerts for waiting mailbox and customer-hold packages.';
    toolBtn.append(icon('mailbox', 22), el('span', 'Pickup & hold alerts'));
    toolBtn.addEventListener('click', () => {
      document.getElementById('fast-more-tools')?.removeAttribute('open');
      void open();
    });
    moreContent.append(toolBtn);
  }

  const dialog = el('dialog', undefined, 'bf-dialog');
  dialog.id = 'pickup-alerts-dialog';
  dialog.setAttribute('aria-labelledby', 'pa-title');

  const head = el('div', undefined, 'dialog-heading');
  const titleBox = el('div');
  const title = el('h2', 'Customer Pickup & Hold Alerts');
  title.id = 'pa-title';
  title.tabIndex = -1;
  titleBox.append(el('p', 'MAILBOX & SHELF FOLLOW-UP', 'eyebrow'), title);
  const closeBtn = el('button', '×', 'close-button');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', 'Close pickup alerts');
  closeBtn.addEventListener('click', close);
  head.append(titleBox, closeBtn);

  const controls = el('div', undefined, 'pa-controls');
  const tmplWrap = el('label', undefined, 'bf-field');
  const tmplSel = el('select');
  tmplSel.id = 'pa-template';
  for (const [v, l] of [
    ['auto', 'Auto-select tone by hold age (Recommended)'],
    ['arrival', 'New Package Arrival'],
    ['reminder_7d', '7-Day Friendly Reminder'],
    ['final_14d', '14+ Day Final Pickup Notice']
  ]) {
    tmplSel.append(new Option(l, v));
  }
  tmplWrap.append(el('span', 'Message template'), tmplSel);

  const digestBtn = el('button', 'Copy pickup list', 'secondary-button');
  digestBtn.type = 'button';
  digestBtn.id = 'pa-copy-digest';
  const smtpBtn = el('button', 'Open customer email', 'secondary-button');
  smtpBtn.type = 'button';
  smtpBtn.id = 'pa-open-smtp';
  smtpBtn.title = 'Choose a saved package and review the email before sending.';
  smtpBtn.addEventListener('click', () => {
    if (!current(view)) return;
    const trigger = document.getElementById('ca-notifications');
    if (!trigger || trigger.disabled) {
      statusLine.textContent = 'Customer email is unavailable for this sign-in.';
      return;
    }
    close();
    trigger.click();
  });
  const refresh = el('button', 'Refresh holds', 'secondary-button');
  refresh.type = 'button';
  refresh.id = 'pa-refresh';
  refresh.addEventListener('click', () => { if (current(view) && !view.checking) void load(view.page?.offset ?? 0); });
  controls.append(tmplWrap, refresh, digestBtn, smtpBtn);

  const statusLine = el('p', '', 'bf-req-line');
  statusLine.setAttribute('role', 'status');
  statusLine.tabIndex = -1;
  const pages = el('div', undefined, 'pa-controls');
  const listWrap = el('div', undefined, 'bf-results');

  dialog.append(head, controls, statusLine, pages, listWrap);
  document.body.append(dialog);

  let view = null;
  let expiry;
  const state = () => getContext()?.state;
  const current = own => !!own && view === own && dialog.open && document.body.dataset.hubOffline !== 'true' &&
    privateViewCurrent(state(), own.identity, access);

  function clear() {
    clearTimeout(expiry);
    controls.inert = pages.inert = listWrap.inert = false;
    view = null;
    listWrap.replaceChildren();
    pages.replaceChildren();
    statusLine.textContent = '';
    digestBtn.disabled = true;
    tmplSel.disabled = true;
    dialog.removeAttribute('aria-busy');
  }

  function close() {
    clear();
    if (dialog.open) dialog.close();
  }

  function checkSession() {
    if (!view) return;
    if (!current(view)) return close();
    clearTimeout(expiry);
    const until = state()?.staff?.current?.expiresAt;
    if (Number.isFinite(until)) expiry = setTimeout(checkSession, Math.max(1, until - Date.now()));
  }

  async function copy(own, text, success) {
    if (!current(own)) return;
    try {
      await navigator.clipboard.writeText(text);
      if (current(own)) {
        statusLine.textContent = success;
        announce?.(success);
      }
    } catch {
      if (current(own)) statusLine.textContent = 'Unable to copy. Allow clipboard access or select the text and copy it.';
    }
  }

  function storeInfo(session) {
    const settings = session.settings || {};
    return {
      storeName: settings.businessName || settings.origin?.company || 'our store',
      storePhone: settings.origin?.contact?.phone || ''
    };
  }

  async function checkedPage(own, offset) {
    const page = await pickupAlertPage(api, offset);
    if (!current(own)) return;
    const session = await api('/api/session', undefined, 'GET');
    if (!privateViewCurrent(session, own.identity, access)) {
      if (own === view) close();
      return;
    }
    return current(own) ? {...page, info: storeInfo(session)} : undefined;
  }

  const holdKey = row => JSON.stringify([row.source, row.sourceId, row.key, row.custodyFingerprint,
    row.customerName, row.shelf, row.carrier, row.packageCount, row.ageDays, row.pieces?.map(piece => piece.trackingNumber)]);
  const pageKey = page => JSON.stringify([page.total, page.incomplete, page.hasMore, page.records.map(holdKey)]);

  async function verified(own, row, action) {
    if (!current(own) || own.checking || !own.page) return;
    const previous = own.page, source = document.activeElement;
    own.checking = true;
    controls.inert = pages.inert = listWrap.inert = true;
    dialog.setAttribute('aria-busy', 'true');
    statusLine.textContent = 'Checking the current pickup details…';
    try {
      const latest = await checkedPage(own, previous.offset);
      if (!latest || !current(own) || previous !== own.page) return;
      const same = row ? latest.records.some(item => item.sourceId && holdKey(item) === holdKey(row))
        : pageKey(previous) === pageKey(latest);
      if (!same || JSON.stringify(previous.info) !== JSON.stringify(latest.info) || own.template !== tmplSel.value) {
        own.page = latest;
        render();
        statusLine.textContent = 'Pickup details changed. Review the updated list before copying or opening a draft. ' + statusLine.textContent;
        dialog.scrollTop = 0;
        statusLine.focus({preventScroll:true});
        return;
      }
      await action();
    } catch (error) {
      if (!current(own)) return;
      if ([401,403].includes(error.status)) return close();
      own.page = null;
      pages.replaceChildren();
      listWrap.replaceChildren();
      digestBtn.disabled = tmplSel.disabled = true;
      statusLine.textContent = 'Could not confirm current pickup details. Refresh the holds before continuing.';
      pageButton('Try again', previous.offset);
      dialog.scrollTop = 0;
      statusLine.focus({preventScroll:true});
    } finally {
      if (view === own) {
        own.checking = false;
        controls.inert = pages.inert = listWrap.inert = false;
        dialog.removeAttribute('aria-busy');
        if (source?.isConnected && document.activeElement !== statusLine) source.focus({preventScroll:true});
      }
    }
  }

  function render() {
    const own = view;
    if (!current(own) || !own.page) return;
    const {records, total, offset, hasMore, email, incomplete} = own.page;
    listWrap.replaceChildren();
    pages.replaceChildren();
    const range = total > PAGE_SIZE && records.length ? ' · Showing ' + (offset + 1) + '–' + (offset + records.length) : '';
    const count = incomplete ? 'Partial list. Older holds are not shown here. Check Incoming packages.' :
      total ? total + (total === 1 ? ' package waiting' : ' packages waiting') : 'No packages waiting for pickup';
    statusLine.textContent = count + range + ' · ' + email;
    digestBtn.textContent = offset || hasMore || incomplete ? 'Copy this page' : 'Copy pickup list';
    digestBtn.disabled = tmplSel.disabled = !records.length;
    if (offset) pageButton('Previous packages', Math.max(0, offset - PAGE_SIZE));
    if (hasMore) pageButton('Next packages', offset + PAGE_SIZE);

    own.template = tmplSel.value;
    const info = own.page.info;
    if (['reminder_7d', 'final_14d'].includes(tmplSel.value)) {
      statusLine.textContent += ' · Newer arrivals use the message for their actual age.';
    }
    for (const row of records) {
      const msg = buildPickupAlertMessage({
        customerName: row.customerName,
        packageCount: row.packageCount,
        carrier: row.carrier,
        shelf: row.shelf,
        ageDays: row.ageDays,
        storeName: info.storeName,
        storePhone: info.storePhone,
        template: tmplSel.value
      });

      const card = el('div', undefined, 'bf-card' + ((Number(row.ageDays) || 0) >= 7 ? ' is-best' : ''));
      const top = el('div', undefined, 'bf-card-top');
      const left = el('div');
      const metaParts = [
        `${row.packageCount || 1} pkg`,
        row.carrier ? row.carrier.toUpperCase() : '',
        row.shelf ? `Shelf ${row.shelf}` : '',
        row.ageDays === 0 ? 'Arrived today' : row.ageDays === 1 ? 'Waiting 1 day' : row.ageDays ? `Waiting ${row.ageDays} days` : ''
      ].filter(Boolean).join(' · ');
      left.append(el('strong', row.customerName || 'Customer'), el('small', metaParts, 'bf-sub'));

      const btns = el('div', undefined, 'bf-badges');
      const copySms = el('button', 'Copy SMS', 'primary-button bf-use-btn');
      copySms.type = 'button';
      copySms.addEventListener('click', () => copySms.isConnected && verified(own, row, () => copy(own, msg.smsText, 'Pickup message copied.')));

      const mailLink = el('button', 'Email draft', 'secondary-button bf-use-btn');
      mailLink.type = 'button';
      mailLink.addEventListener('click', () => mailLink.isConnected && verified(own, row, () => {
        const link = el('a');
        link.href = `mailto:?subject=${encodeURIComponent(msg.subject)}&body=${encodeURIComponent(msg.emailBody)}`;
        link.click();
        statusLine.textContent = 'Check the recipient and message in your email app. Nothing was sent here.';
      }));
      btns.append(copySms, mailLink);
      top.append(left, btns);

      const preview = el('p', msg.smsText, 'bf-sub');
      card.append(top, preview);
      listWrap.append(card);
    }
  }

  tmplSel.addEventListener('change', render);
  digestBtn.addEventListener('click', () => {
    if (!current(view) || !view.page) return;
    const {records, total, offset, incomplete} = view.page;
    const prefix = (incomplete ? 'Partial list. Older packages omitted.\n' : '') +
      (total > records.length ? 'Page ' + (1 + offset / PAGE_SIZE) + ' of ' + Math.ceil(total / PAGE_SIZE) + '\n' : '');
    const own = view;
    void verified(own, null, () => copy(own, prefix + buildBatchHoldDigest({records, ...own.page.info}), 'Pickup list copied.'));
  });

  function pageButton(label, offset) {
    const button = el('button', label, 'secondary-button');
    button.type = 'button';
    button.addEventListener('click', () => load(offset));
    pages.append(button);
  }

  async function load(offset) {
    if (!privateViewAllowed(state(), access) || document.body.dataset.hubOffline === 'true') {
      close();
      announce?.('Sign in on a connected register to check pickup alerts.');
      return false;
    }
    clear();
    const own = view = {identity: privateViewIdentity(state())};
    if (!dialog.open) dialog.showModal();
    checkSession();
    dialog.scrollTop = 0;
    title.focus({preventScroll:true});
    refresh.disabled = true;
    dialog.setAttribute('aria-busy', 'true');
    statusLine.textContent = 'Checking waiting customer holds…';
    try {
      const page = await checkedPage(own, offset);
      if (!page || !current(own)) return false;
      own.page = page;
      render();
    } catch {
      if (!current(own)) return false;
      statusLine.textContent = 'Could not check waiting packages. Check your register connection and try again.';
      pageButton('Try again', offset);
      if (offset) pageButton('First page', 0);
    } finally {
      if (view === own) {
        refresh.disabled = false;
        dialog.removeAttribute('aria-busy');
      }
    }
    return true;
  }

  function open() {
    tmplSel.value = 'auto';
    return load(0);
  }
  dialog.addEventListener('close', () => { if (!dialog.open) clear(); });
  for (const name of ['shipsimple:state', 'shipsimple:manager']) document.addEventListener(name, checkSession);
  for (const name of ['shipsimple:staff-needed', 'shipsimple:staff-entry']) document.addEventListener(name, close);
  document.addEventListener('shipsimple:staff', event => {
    if (view && event.detail && !privateViewCurrent({...state(), staff: event.detail}, view.identity, access)) close();
    else checkSession();
  });
  instance = {open, close, dialog};
  return instance;
}
