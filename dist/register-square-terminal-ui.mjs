import { formatMoney } from './quote-core.mjs';
import { icon } from './counter-icons.mjs';
import {
  activeCardPayment,
  CARD_TERMINALS,
  cardPaymentCanceled,
  cardPaymentWaiting,
} from './register-card-payments.mjs';

// Preserve the original helper imports for callers of the terminal panel.
export {
  activeCardPayment,
  CARD_TERMINALS,
  cardPaymentCanceled,
  cardPaymentWaiting,
  readCardStart,
  saveCardStart,
} from './register-card-payments.mjs';

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(id, text, action, className, focus = id) {
  const control = el('button', text, className);
  control.id = id;
  control.type = 'button';
  control.dataset.registerFocus = focus;
  control.addEventListener('click', action);
  return control;
}

function renderUnavailableCard(store, register) {
  const practice = !!store?.practice;
  const recovery = !!(store?.restoreReviewRequired || store?.rescueReviewRequired || store?.restorePending);
  const testOnly = register.stripeTerminal?.testOnly === true;
  const held = register.cardPaymentInProgress === true;
  const box = el('section', undefined, 'register-square-terminal register-card-missing');
  const heading = el('h4', 'Card payment');
  box.id = 'register-card-payment';
  heading.id = 'register-card-title';
  box.setAttribute('aria-labelledby', heading.id);
  heading.prepend(icon('card', 22));
  const text = held
    ? 'Check the original payment in Unfinished sales'
    : practice
      ? 'Unavailable in Practice'
      : recovery
        ? 'Store recovery in progress'
        : testOnly
          ? 'Stripe test mode'
          : 'No reader';
  const copy = el('div', undefined, 'register-card-copy');
  copy.append(heading, el('p', text, 'register-card-unavailable'));
  box.append(copy);
  if (!held && !practice && !recovery) {
    const openSetup = () =>
      document.dispatchEvent(
        new CustomEvent('shipsimple:register-card-setup', { detail: { stripeTest: testOnly } })
      );
    const setup = button(
      'register-card-setup',
      testOnly ? 'Test' : 'Set up',
      openSetup,
      'secondary-button',
      'card:setup'
    );
    setup.setAttribute('aria-label', testOnly ? 'Open Stripe test setup' : 'Set up a card reader');
    box.append(setup);
  }
  return box;
}

export function appendCardOptions(checkout, { cart, register, store, view, run, onRecover, cashPending }) {
  const active = activeCardPayment(cart);
  const choices = Object.keys(CARD_TERMINALS).filter(
    provider =>
      !register.cardPaymentInProgress && register[CARD_TERMINALS[provider].state]?.available === true
  );
  const hasItems = !!cart.lines?.length;
  function panel(provider) {
    const terminal = register[CARD_TERMINALS[provider].state];
    return renderCardTerminal({
      provider,
      payment: active?.payment,
      uncertain: !!view.provider && !active,
      amountCents: cart.totalCents,
      deviceName: terminal?.deviceName,
      demo: terminal?.mode === 'demo',
      showProvider: choices.length > 1,
      hasItems,
      canStart: hasItems && !cashPending && cart.status === 'open' && cart.totalCents > 0 && view.current(),
      onStart: () => run(() => view.start(provider)),
      onCheck: () => run(view.check),
      onCancel: () => run(view.cancel),
      onRecover: paymentId => run(() => onRecover(view, paymentId)),
      onHoldSale: () => run(view.hold),
    });
  }
  if (view.provider) {
    checkout.append(panel(view.provider));
    return;
  }

  const canceled = Object.values(CARD_TERMINALS).find(({ field }) => cardPaymentCanceled(cart[field]));
  if (canceled) {
    checkout.append(
      el(
        'p',
        canceled.brand + ' confirmed the card request was canceled. Choose a payment method when ready.',
        'register-message'
      )
    );
  }
  if (!choices.length) {
    checkout.append(renderUnavailableCard(store, register));
    return;
  }
  const cardOptions = el('div');
  cardOptions.id = 'register-card-payment';
  for (const provider of choices) cardOptions.append(panel(provider));
  checkout.append(cardOptions);
}

export function showCardSending(provider) {
  const status = document.getElementById('register-' + provider + '-status');
  if (status) status.textContent = 'Sending payment to ' + CARD_TERMINALS[provider].brand;
}

export function renderSquareRecovery(onRecover, { idPrefix = 'register-square' } = {}) {
  const details = el('details', null, 'register-square-owner-review');
  details.append(el('summary', 'Owner review'));
  details.append(
    el(
      'p',
      'Verify the original payment in Square. If you have its payment ID, enter it below.',
      'field-hint'
    )
  );
  const label = el('label', 'Square payment ID (optional)'),
    input = el('input');
  input.type = 'text';
  input.id = idPrefix + '-recovery-payment';
  input.maxLength = 192;
  input.autocomplete = 'off';
  input.spellcheck = false;
  label.htmlFor = input.id;
  label.append(input);
  details.append(
    label,
    button(
      idPrefix + '-recover',
      'Verify original payment',
      () => onRecover(input.value.trim() || undefined),
      'secondary-button'
    )
  );
  return details;
}

export function renderCardTerminal({
  provider,
  payment,
  uncertain,
  amountCents,
  deviceName,
  showProvider,
  hasItems,
  canStart,
  onStart,
  onCheck,
  onCancel,
  onRecover,
  onHoldSale,
  demo = false,
}) {
  const { name, brand } = CARD_TERMINALS[provider],
    prefix = 'register-' + provider;
  const box = el('section', null, 'register-square-terminal');
  box.id = prefix + '-terminal';
  box.setAttribute('aria-labelledby', prefix + '-title');
  const title = el(
    'h4',
    payment || uncertain ? name + ' payment' : showProvider ? brand + ' card payment' : 'Card payment'
  );
  title.id = prefix + '-title';
  title.prepend(icon('card', 22));
  box.append(title);
  const terminal = deviceName || 'the ' + name;
  if (!payment && !uncertain) {
    const simulated = provider === 'stripe' && demo === true;
    const stripeAmountAllowed = provider !== 'stripe' || (amountCents >= 50 && amountCents <= 99_999_999);
    const description = !hasItems
      ? 'Add an item to take a card payment.'
      : stripeAmountAllowed
        ? simulated
          ? `Simulate a ${formatMoney(amountCents)} card payment on this demo register.`
          : `Send ${formatMoney(amountCents)} to ${terminal}.`
        : 'Stripe accepts totals from $0.50 to $999,999.99.';
    box.append(el('p', description, 'field-hint'));
    const start = button(
      prefix + '-start',
      simulated ? 'Simulate card payment' : showProvider ? 'Pay with ' + brand : 'Pay by card',
      onStart,
      'secondary-button full-width'
    );
    start.disabled = !canStart || !stripeAmountAllowed;
    box.append(start);
    return box;
  }

  const status = el('p', null, 'register-square-status');
  status.id = prefix + '-status';
  status.setAttribute('role', 'status');
  const detail = el('p', null, 'field-hint');
  if (uncertain && !payment) {
    status.textContent = 'The request needs a check';
    detail.textContent = `Check the original request. If it hasn’t reached ${brand}, this sends the same amount to the reader.`;
  } else if (payment.status === 'cancel_requested') {
    status.textContent = `Waiting for ${brand} to confirm cancellation`;
    detail.textContent = `The sale stays locked until ${brand} confirms the result.`;
  } else if (cardPaymentWaiting(payment)) {
    status.textContent =
      payment.status === 'starting' ? 'Sending payment to ' + brand : 'Waiting for the customer';
    detail.textContent = `Ask the customer to follow the prompts on ${terminal}. The sale stays locked until ${brand} confirms the result.`;
  } else if (payment.reviewReason === 'card_declined') {
    status.textContent = 'Card declined';
    detail.textContent = 'Cancel this card request before trying another card.';
  } else if (payment.reviewReason === 'customer_canceled') {
    status.textContent = 'Customer canceled on the reader';
    detail.textContent = 'Choose Cancel card request to unlock this sale.';
  } else {
    status.textContent = 'The payment needs a check';
    detail.textContent = `This sale stays on hold while ${brand} checks the original payment. Check that result before collecting money again.`;
  }
  box.append(status, detail);
  const controls = el('div', null, 'register-square-actions');
  controls.append(button(prefix + '-check', 'Check payment', onCheck, 'secondary-button', prefix + '-start'));
  if (
    payment &&
    ((cardPaymentWaiting(payment) && payment.status !== 'cancel_requested') ||
      (provider === 'stripe' && ['review', 'cancel_requested'].includes(payment.status)))
  ) {
    const label = payment.status === 'cancel_requested' ? 'Retry cancellation' : 'Cancel card request';
    controls.append(button(prefix + '-cancel', label, onCancel, 'text-button'));
  }
  box.append(controls);
  if (payment?.status === 'review') {
    if (provider === 'square' && onRecover) box.append(renderSquareRecovery(onRecover));
    if (onHoldSale) {
      box.append(
        el(
          'p',
          'This sale stays in Unfinished sales. Start a new sale only for a different customer.',
          'field-hint'
        ),
        button(prefix + '-leave-held', 'Leave on hold and start a new sale', onHoldSale, 'secondary-button')
      );
    }
  }
  return box;
}
