import {icon} from './counter-icons.mjs';
import {privateViewAllowed, privateViewCurrent, privateViewIdentity} from './private-view-scope.mjs';
import {hasDelegatedPermission} from './staff-policy-core.mjs';
import {formatMoney} from './quote-core.mjs';

const el = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = String(text);
  if (className) node.className = className;
  return node;
};
const money = value => Number.isSafeInteger(value) ? formatMoney(value) : 'Not recorded';
const statuses = {matched: 'Matched to a paid Square deposit', sent: 'Square sent the deposit', review: 'Check in Square', not_seen: 'Not seen in checked deposits', other_location: 'Different Square location'};
const payoutStatuses = {PAID: 'Paid by Square', SENT: 'Sent by Square', FAILED: 'Failed in Square'};
const ownerOptions = {owner: true, capability: 'cost_view'};

function button(label, onClick, primary = false) {
  const result = el('button', label, primary ? 'primary-button' : 'secondary-button');
  result.type = 'button';
  result.addEventListener('click', onClick);
  return result;
}

function card(title, picture, text) {
  const result = el('section', undefined, 'sdc-card');
  const heading = el('h3', title);
  const pictureNode = icon(picture, 20);
  pictureNode.classList.add('sdc-icon');
  heading.prepend(pictureNode);
  result.append(heading, el('p', text, 'sdc-copy'));
  return result;
}

function amounts(values) {
  const result = el('dl', undefined, 'sdc-amounts');
  for (const [label, amount] of values) result.append(el('dt', label), el('dd', money(amount)));
  return result;
}

function details(title, rows) {
  const result = el('details'), list = el('ul', undefined, 'sdc-lines');
  result.append(el('summary', title), list);
  for (const row of rows) list.append(el('li', row));
  return result;
}

export function initStoreDayCloseout({api, getContext, openBookkeeping, onUnlock} = {}) {
  const dialog = el('dialog', undefined, 'sdc-dialog');
  dialog.id = 'store-day-closeout-dialog';
  dialog.setAttribute('aria-labelledby', 'sdc-title');
  const heading = el('header', undefined, 'sdc-heading'), title = el('h2', 'Close the day');
  title.id = 'sdc-title';
  title.tabIndex = -1;
  heading.append(title, button('Close', () => { clear(); dialog.close(); }));
  const status = el('p', undefined, 'sdc-status');
  status.setAttribute('role', 'status');
  const main = el('div', undefined, 'sdc-main');
  dialog.append(heading, status, main);
  document.body.append(dialog);

  let request = 0, binding, expiry, staffOverride;
  const state = () => {
    const current = getContext?.()?.state;
    return current && staffOverride ? {...current, staff: staffOverride} : current;
  };
  const owner = () => privateViewAllowed(state(), ownerOptions);
  const reports = () => hasDelegatedPermission(state()?.staff, 'reports');
  const allowed = () => owner() || reports();
  const current = () => allowed() && privateViewCurrent(state(), binding ?? null, owner() ? ownerOptions : {capability: 'reports'});

  function clear() {
    request++;
    binding = null;
    clearTimeout(expiry);
    main.replaceChildren();
    status.textContent = '';
    dialog.removeAttribute('aria-busy');
  }

  function checkAccess() {
    if (!dialog.open) return;
    clearTimeout(expiry);
    if (!current()) {
      clear();
      if (state()?.staff?.signInRequired) {
        status.textContent = 'Sign in as an employee, then open Close the day again.';
      } else if (allowed()) {
        status.textContent = 'Access changed. Open Close the day again to see the saved totals.';
      } else if (state()?.staff?.permissionPolicy) {
        status.textContent = 'Ask the owner to turn on Reports for your employee account.';
      } else {
        status.textContent = 'Unlock as owner, or give an employee Reports access in Staff & time clock.';
        if (onUnlock) main.append(button('Unlock closeout', onUnlock, true));
      }
      return;
    }
    const next = Math.min(state()?.manager?.expiresAt || Infinity, state()?.staff?.current?.expiresAt || Infinity);
    if (Number.isFinite(next) && next > Date.now()) expiry = setTimeout(checkAccess, next - Date.now() + 5);
  }

  function render(data) {
    main.replaceChildren();
    const tools = el('form', undefined, 'sdc-tools'), label = el('label', 'Store date'), input = el('input');
    input.type = 'date';
    input.required = true;
    input.value = data.day;
    input.max = data.today;
    label.append(input);
    const choose = el('button', 'Show this date', 'secondary-button');
    choose.type = 'submit';
    tools.append(label, choose);
    tools.addEventListener('submit', event => { event.preventDefault(); void load(input.value); });

    const drawers = card('Cash drawers', 'register', 'Counts saved on the selected date. Compare the cash counted with what each register expected.');
    if (!data.drawers.length) drawers.append(el('p', 'No drawer closing counts were saved for this date.', 'sdc-empty'));
    for (const row of data.drawers) {
      const part = el('section', undefined, 'sdc-drawer');
      const time = new Intl.DateTimeFormat('en-US', {timeZone: data.timeZone, hour: 'numeric', minute: '2-digit'}).format(row.at);
      part.append(el('h4', row.register + ' · ' + time), amounts([['Expected', row.expectedCents], ['Counted', row.countedCents], ['Difference', row.differenceCents]]));
      if (row.differenceCents) part.append(el('p', 'Check this count with the employee who closed the drawer.', 'sdc-attention'));
      drawers.append(part);
    }
    if (data.cashCounts.length) drawers.append(details('Show separate cash counts', data.cashCounts.map(row =>
      `${row.register} · ${row.from} to ${row.to} · Counted ${money(row.countedCents)} · Expected ${money(row.expectedCents)} · Difference ${money(row.differenceCents)}`)));

    const localOnly = data.square.status === 'local';
    const square = card(localOnly ? 'Square payments' : 'Square payments & deposits', 'register', localOnly ? 'Square payment totals saved in ShipSimple for this date.' : 'Compare this day’s ShipSimple receipts with deposits Square reports for the connected location.');
    square.append(amounts([['Card payments saved', data.card.paymentsCents], ['Card refunds saved', data.card.refundsCents]]));
    if (data.card.pendingPayments || data.card.pendingRefunds) {
      const pending = [];
      if (data.card.pendingPayments) pending.push(`${data.card.pendingPayments} ${data.card.pendingPayments === 1 ? 'payment' : 'payments'} in Unfinished sales`);
      if (data.card.pendingRefunds) pending.push(`${data.card.pendingRefunds} ${data.card.pendingRefunds === 1 ? 'refund' : 'refunds'} in Saved sales`);
      square.append(el('p', `Still to check: ${pending.join(' and ')}.`, 'sdc-attention'));
    }
    if (data.square.status === 'disconnected') square.append(el('p', 'Connect a live Square location in Store settings to check deposits.', 'sdc-empty'));
    else if (!localOnly) square.append(button(data.square.status === 'checked' ? 'Check Square again' : 'Check Square deposits', () => load(data.day, true), true));
    if (data.square.warning) square.append(el('p', data.square.warning, 'sdc-attention'));
    if (data.square.status === 'checked') {
      square.append(el('p', 'Square deposits can include sales from other dates or systems. The check uses up to 15 days of deposit records after the selected day began. Confirm bank clearance separately.', 'sdc-copy'));
      if (!data.square.deposits.length) square.append(el('p', 'No deposit containing a receipt from this date was found in the checked window.', 'sdc-empty'));
      for (const deposit of data.square.deposits) {
        const part = el('section', undefined, 'sdc-drawer');
        const date = new Intl.DateTimeFormat('en-US', {timeZone: data.timeZone, dateStyle: 'medium'}).format(new Date(deposit.createdAt));
        part.append(el('h4', date + ' · ' + payoutStatuses[deposit.status]), amounts([['Square deposit', deposit.amountCents], ['Total of deposit entries', deposit.entryNetCents], ['Difference', deposit.differenceCents]]),
          el('p', deposit.matchedEntries + ' matching entries · ' + deposit.reviewEntries + ' to check · ' + deposit.otherEntries + ' other entries', 'sdc-copy'), el('p', 'Square deposit ID ' + deposit.id, 'sdc-copy'));
        square.append(part);
      }
      if (data.square.outsideRefunds.length) {
        square.append(el('p', 'Square lists refunds for these receipts that were not found among the selected day’s saved refunds. Check the refund date and receipt in Square.', 'sdc-attention'),
          details('Show Square refunds to review', data.square.outsideRefunds.map(row => `${row.receipt} · ${money(Math.abs(row.amountCents))} · ${payoutStatuses[row.payoutStatus]} · Refund ${row.id}`)));
      }
    }
    if (data.square.activity.length) square.append(details('Show saved card receipts', data.square.activity.map(row => {
      const type = row.kind === 'refund' ? 'Refund' : 'Payment';
      const amount = money(Math.abs(row.amountCents));
      const match = statuses[row.status];
      const deposit = row.payout ? ` · Square fee ${money(row.payout.feeCents)} · Net ${money(row.payout.netCents)}` : '';
      return `${row.receipt} · ${type} ${amount}${match ? ' · ' + match : ''}${deposit}`;
    })));

    const grid = el('div', undefined, 'sdc-grid');
    grid.append(drawers, square);
    if (data.stripe?.paymentCount || data.stripe?.pendingPayments || data.stripe?.refundCount || data.stripe?.pendingRefunds) {
      const stripe = card('Stripe payments', 'register', localOnly ? 'Stripe payment and refund totals saved in ShipSimple for this date.' : 'Compare these saved totals and deposits in Stripe Dashboard.');
      stripe.append(amounts([['Recorded Stripe sales', data.stripe.paymentsCents],['Recorded Stripe refunds',data.stripe.refundsCents??0]]));
      if (data.stripe.pendingPayments) {
        const count = data.stripe.pendingPayments;
        stripe.append(el('p', `Still to check in Unfinished sales: ${count} ${count === 1 ? 'payment' : 'payments'}.`, 'sdc-attention'));
      }
      if(data.stripe.pendingRefunds)stripe.append(el('p',`Still to check in Saved sales: ${data.stripe.pendingRefunds} ${data.stripe.pendingRefunds===1?'refund':'refunds'}.`,'sdc-attention'));
      grid.append(stripe);
    }
    if (data.carrier) {
      const carrier = card('Carrier invoices', 'truck', 'Reviewed imports with an invoice date that matches the selected day.');
      if (data.carrier.count) {
        carrier.append(amounts([['Charges', data.carrier.chargeCents], ['Tax', data.carrier.taxCents], ['Credits', data.carrier.creditCents], ['Net billed', data.carrier.netCents]]));
        carrier.append(el('p', data.carrier.count + ' saved invoices · ' + data.carrier.unmatchedLines + ' lines without a shipment match.', 'sdc-copy'));
      } else carrier.append(el('p', 'No reviewed carrier invoices dated this day.', 'sdc-empty'));
      carrier.append(button('Open carrier bills', () => { clear(); dialog.close(); document.dispatchEvent(new CustomEvent('shipsimple:carrier-billing-open')); }));
      grid.append(carrier);
    }
    main.append(tools, grid);
    if (!localOnly && openBookkeeping) main.append(button('Open bookkeeper export', () => { clear(); dialog.close(); openBookkeeping(data.day); }));
  }

  async function load(day, square = false) {
    if (dialog.getAttribute('aria-busy') === 'true') return;
    const token = ++request;
    if (!current()) { checkAccess(); return; }
    dialog.setAttribute('aria-busy', 'true');
    status.textContent = square ? 'Checking Square deposits…' : 'Opening closeout…';
    const params = new URLSearchParams(day ? {day} : {});
    if (square) params.set('square', '1');
    try {
      const data = await api('/api/store-day-closeout?' + params, undefined, 'GET');
      if (dialog.open && request === token && current()) {
        render(data);
        status.textContent = data.day === data.today ? 'Today is still in progress. Review saved amounts as work finishes.' : 'Showing saved amounts for ' + data.day + '.';
      }
    } catch (error) {
      if (dialog.open && request === token && current()) status.textContent = error.message || 'Closeout did not load. Open it again to retry.';
    } finally {
      if (request === token) dialog.removeAttribute('aria-busy');
    }
  }

  dialog.addEventListener('cancel', clear);
  dialog.addEventListener('close', () => { if (!dialog.open) clear(); });
  document.addEventListener('shipsimple:staff', event => { staffOverride = event.detail || null; checkAccess(); });
  for (const name of ['shipsimple:manager', 'shipsimple:state', 'shipsimple:owner-activity']) {
    document.addEventListener(name, () => { staffOverride = null; checkAccess(); });
  }
  return {open() {
    clear();
    binding = privateViewIdentity(state());
    if (!dialog.open) dialog.showModal();
    title.focus();
    if (!allowed()) { checkAccess(); return; }
    checkAccess();
    return load();
  }};
}
