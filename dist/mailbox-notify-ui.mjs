import {icon} from './counter-icons.mjs';
import {buildBatchHoldDigest, buildPickupAlertMessage} from './mailbox-notify-core.mjs';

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
  titleBox.append(el('p', 'MAILBOX & SHELF FOLLOW-UP', 'eyebrow'), title);
  const closeBtn = el('button', '×', 'close-button');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', 'Close pickup alerts');
  closeBtn.addEventListener('click', () => dialog.close());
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

  const digestBtn = el('button', 'Copy daily hold digest', 'secondary-button');
  digestBtn.type = 'button';
  digestBtn.id = 'pa-copy-digest';
  const smtpBtn = el('button', 'Store Email (SMTP)', 'secondary-button');
  smtpBtn.type = 'button';
  smtpBtn.id = 'pa-open-smtp';
  smtpBtn.title = 'Open the store’s encrypted SMTP Email Center to send automated pickup emails';
  smtpBtn.addEventListener('click', () => {
    dialog.close();
    const trigger = document.getElementById('ca-notifications') || document.getElementById('manager-notifications');
    if (trigger) trigger.click();
    else document.dispatchEvent(new CustomEvent('shipsimple:notifications-open', {detail: {kind: 'package'}}));
  });
  controls.append(tmplWrap, digestBtn, smtpBtn);

  const statusLine = el('p', '', 'bf-req-line');
  const listWrap = el('div', undefined, 'bf-results');

  dialog.append(head, controls, statusLine, listWrap);
  document.body.append(dialog);

  let records = [];
  let smtpConnected = false;

  function storeInfo() {
    const settings = getContext()?.state?.settings || {};
    return {
      storeName: settings.businessName || settings.origin?.company || 'our store',
      storePhone: settings.origin?.contact?.phone || ''
    };
  }

  function render() {
    listWrap.replaceChildren();
    const agedCount = records.filter(r => (Number(r.ageDays) || 0) >= 7).length;
    statusLine.textContent = records.length
      ? `${records.length} customer hold${records.length === 1 ? '' : 's'} waiting on shelf · ${agedCount} waiting 7+ days`
      : 'No customer packages are waiting for pickup right now.';

    const info = storeInfo();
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
        row.ageDays === 0 ? 'Arrived today' : row.ageDays ? `Waiting ${row.ageDays} days` : ''
      ].filter(Boolean).join(' · ');
      left.append(el('strong', row.customerName || 'Customer'), el('small', metaParts, 'bf-sub'));

      const btns = el('div', undefined, 'bf-badges');
      const copySms = el('button', 'Copy SMS', 'primary-button bf-use-btn');
      copySms.type = 'button';
      copySms.addEventListener('click', () => {
        navigator.clipboard?.writeText(msg.smsText).then(() => {
          copySms.textContent = 'Copied!';
          setTimeout(() => { copySms.textContent = 'Copy SMS'; }, 1600);
          announce?.(`Copied pickup SMS for ${row.customerName}.`);
        }, () => {});
      });

      const mailLink = el('a', 'Email draft', 'secondary-button bf-use-btn');
      mailLink.href = `mailto:?subject=${encodeURIComponent(msg.subject)}&body=${encodeURIComponent(msg.emailBody)}`;
      const sendSmtpBtn = el('button', smtpConnected ? 'Send via SMTP' : 'Queue SMTP', 'secondary-button bf-use-btn');
      sendSmtpBtn.type = 'button';
      sendSmtpBtn.addEventListener('click', () => {
        dialog.close();
        document.dispatchEvent(new CustomEvent('shipsimple:notifications-open', {detail: {kind: 'package', query: row.customerName || ''}}));
        const fallback = document.getElementById('ca-notifications') || document.getElementById('manager-notifications');
        if (fallback && !document.getElementById('notifications-dialog')?.open) fallback.click();
      });
      btns.append(copySms, sendSmtpBtn, mailLink);
      top.append(left, btns);

      const preview = el('p', msg.smsText, 'bf-sub');
      card.append(top, preview);
      listWrap.append(card);
    }
  }

  tmplSel.addEventListener('change', render);
  digestBtn.addEventListener('click', () => {
    const info = storeInfo();
    const digest = buildBatchHoldDigest({ records, ...info });
    navigator.clipboard?.writeText(digest).then(() => {
      digestBtn.textContent = 'Digest copied!';
      setTimeout(() => { digestBtn.textContent = 'Copy daily hold digest'; }, 1800);
      announce?.('Copied daily customer hold digest.');
    }, () => {});
  });

  async function open() {
    if (!dialog.open) dialog.showModal();
    statusLine.textContent = 'Checking waiting customer holds…';
    try {
      const [data, notifRes] = await Promise.all([
        api('/api/operations/shipment-hub?stageGroup=customer_pickup&limit=100', undefined, 'GET'),
        api('/api/notifications/dashboard', undefined, 'GET').catch(() => null),
      ]);
      smtpConnected = Boolean(notifRes?.settings?.connected && notifRes?.settings?.sendingEnabled);
      smtpBtn.textContent = smtpConnected ? 'Store Email: Connected' : 'Configure Store Email (SMTP)';
      records = Array.isArray(data?.records) ? data.records : [];
      render();
    } catch (error) {
      statusLine.textContent = error.message || 'Could not load customer holds right now.';
    }
    return true;
  }

  instance = { open, close: () => dialog.close(), dialog };
  return instance;
}
