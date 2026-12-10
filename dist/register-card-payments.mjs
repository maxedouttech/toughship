export const CARD_TERMINALS = Object.freeze({
  square: {
    name: 'Square Terminal',
    brand: 'Square',
    field: 'squarePayment',
    state: 'squareTerminal',
    key: 'shipsimple-square-start-v1',
  },
  stripe: {
    name: 'Stripe Terminal',
    brand: 'Stripe',
    field: 'stripePayment',
    state: 'stripeTerminal',
    key: 'shipsimple-stripe-start-v1',
  },
});
const UUID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const CLOSED = new Set(['canceled', 'cancelled']);
const WAITING = new Set(['starting', 'pending', 'in_progress', 'cancel_requested']);

export function readCardStart() {
  for (const [provider, terminal] of Object.entries(CARD_TERMINALS)) {
    try {
      const value = JSON.parse(sessionStorage.getItem(terminal.key) || 'null');
      if (
        UUID.test(value?.cartId || '') &&
        UUID.test(value?.requestId || '') &&
        Number.isSafeInteger(value?.expectedRevision) &&
        value.expectedRevision >= 0
      )
        return { ...value, provider };
    } catch {}
  }
  return null;
}

export function saveCardStart(value, provider) {
  const key = CARD_TERMINALS[provider].key;
  try {
    if (value) sessionStorage.setItem(key, JSON.stringify(value));
    else sessionStorage.removeItem(key);
  } catch {}
}

export function activeCardPayment(cart) {
  if (cart?.status !== 'open') return null;
  for (const [provider, { field }] of Object.entries(CARD_TERMINALS)) {
    const payment = cart[field];
    if (payment?.id && !CLOSED.has(payment.status)) return { provider, payment };
  }
  return null;
}

export const cardPaymentWaiting = payment => WAITING.has(payment?.status);
export const cardPaymentCanceled = payment => CLOSED.has(payment?.status);

const CHECK_INTERVAL_MS = 2500;
const AUTO_CHECK_WINDOW_MS = 120000;

function paymentKey(record) {
  return Object.values(CARD_TERMINALS)
    .map(({ field }) => {
      const payment = record?.[field];
      return payment ? [payment.id, payment.status, payment.reviewReason].join(':') : '';
    })
    .join('|');
}

// One controller per register window. Only the uncertain start survives a reload.
// A retry must use that request's ID, cart revision, provider and expected total.
export function createRegisterCardPayments({
  api,
  getSale,
  canStart,
  isManager,
  onCart,
  onPaid,
  onHold,
  onSending,
  onPollError,
}) {
  let pending = readCardStart();
  let checking = null;
  let checkTimer = null;
  let poll = null;

  function remember(request) {
    const provider = request?.provider || pending?.provider;
    if (provider) saveCardStart(request, provider);
    pending = request;
  }

  function reconcile(cart) {
    if (!pending || cart?.id !== pending.cartId) return;
    const { field } = CARD_TERMINALS[pending.provider];
    if (cart.status === 'paid' || cart[field]?.requestId === pending.requestId || activeCardPayment(cart)) {
      remember(null);
    }
  }

  function receiptOpened(receipt) {
    if (pending && receipt.payment?.status === 'paid' && receipt.cartId === pending.cartId) remember(null);
  }

  function locked(cart) {
    return !!activeCardPayment(cart) || (!!cart?.id && pending?.cartId === cart.id);
  }

  // The owner PIN changes the session itself on a register with staff sign-in off.
  // This exception is limited to resuming the prompt, never an in-flight request.
  function captureOwnerReview() {
    const { binding, register, screen, cart } = getSale();
    const stationId = register.station?.id;
    const cartId = cart?.id;
    const attemptId = activeCardPayment(cart)?.payment.id;
    return () => {
      const next = getSale();
      if (!binding || !next.binding || next.screen !== screen || next.register?.station?.id !== stationId)
        return false;
      if (
        screen === 'sale' &&
        (next.cart?.id !== cartId || activeCardPayment(next.cart)?.payment.id !== attemptId)
      )
        return false;
      return (
        binding === next.binding ||
        (binding === 'staff-off' && next.binding === 'owner' && next.staffEnabled === false && isManager())
      );
    };
  }

  // Every callback belongs to the staff session, station and cart that created it.
  function capture() {
    const { cart, register, binding } = getSale();
    const id = cart.id;
    const stationId = register.station?.id;
    const current = () => {
      const sale = getSale();
      return (
        binding !== null &&
        sale.binding === binding &&
        sale.screen === 'sale' &&
        sale.cart?.id === id &&
        sale.register?.station?.id === stationId
      );
    };
    const view = { id, binding, current, path: '/api/register/carts/' + encodeURIComponent(id) };
    const active = activeCardPayment(cart);
    return {
      current,
      provider: active?.provider || (pending?.cartId === id ? pending.provider : null),
      start: provider => start(view, provider),
      check: () => check(view),
      cancel: () => cancel(view),
      recover: paymentId => recoverSquare(view, paymentId),
      hold: () => hold(view),
      refresh(fresh) {
        if (paymentKey(getSale().cart) !== paymentKey(fresh)) return applyResult({ cart: fresh }, view);
      },
    };
  }

  async function applyResult(result, view) {
    const fresh = result.cart;
    if (fresh?.id !== view.id) throw Error('The card payment needs a saved-sale check.');
    if (!view.current()) return;
    const { cart, register } = getSale();
    if (fresh.revision < cart.revision) return;
    reconcile(fresh);
    if (activeCardPayment(cart) || activeCardPayment(fresh)) {
      register.cardPaymentInProgress = !!activeCardPayment(fresh);
    }
    if (fresh.status === 'paid' && fresh.saleId) {
      const value =
        result.receipt ||
        fresh.receipt ||
        (await api('/api/register/sales/' + encodeURIComponent(fresh.saleId) + '/receipt', undefined, 'GET'));
      const saved = value.receipt || value;
      if (saved.cartId !== view.id || saved.payment?.status !== 'paid') {
        throw Error('The card payment needs a saved receipt check.');
      }
      if (view.current()) await onPaid(saved, view.binding);
      return;
    }
    const changed = cart.revision !== fresh.revision || paymentKey(cart) !== paymentKey(fresh);
    onCart(fresh, changed);
  }

  async function hold(view) {
    if (!view.current() || getSale().cashPending) return;
    const fresh = await api(view.path, undefined, 'GET');
    if (!view.current()) return;
    await applyResult({ cart: fresh }, view);
    if (view.current() && activeCardPayment(getSale().cart) && !pending) await onHold(view.current);
  }

  async function recover(cartId, active, paymentId) {
    const { provider, payment } = active;
    return api('/api/' + provider + '-terminal/recover', {
      cartId,
      attemptId: payment.id,
      ...(paymentId ? { paymentId } : {}),
    });
  }

  async function recoverSquare(view, paymentId) {
    if (!view.current() || !isManager()) return;
    const active = activeCardPayment(getSale().cart);
    if (active?.provider !== 'square' || active.payment.status !== 'review') return;
    const result = await recover(view.id, active, paymentId);
    await applyResult(result, view);
    if (view.current()) return result.message;
  }

  async function recoverHeld(draft) {
    const active = activeCardPayment(draft);
    if (!active || !isManager()) return;
    const result = await recover(draft.id, active);
    if (result.receipt) return { receipt: result.receipt };
    const { field, brand } = CARD_TERMINALS[active.provider];
    const updated = result[field] || result.cart?.[field];
    return {
      message:
        result.message ||
        (cardPaymentCanceled(updated)
          ? 'Card payment canceled. You can continue this sale.'
          : brand + ' is still checking the original payment.'),
    };
  }

  async function start(view, provider) {
    if (!view.current() || getSale().cashPending || !canStart()) return;
    if (pending && (pending.cartId !== view.id || pending.provider !== provider)) {
      throw Error('Check the earlier card request in Unfinished sales first.');
    }
    const terminal = CARD_TERMINALS[provider];
    const { cart, register } = getSale();
    if (!pending) {
      if (
        register[terminal.state]?.available !== true ||
        locked(cart) ||
        cart.status !== 'open' ||
        cart.needsReview ||
        cart.reviewRequired ||
        cart.totalCents <= 0
      )
        return;
      remember({
        provider,
        cartId: view.id,
        requestId: crypto.randomUUID(),
        expectedRevision: cart.revision,
        expectedTotalCents: cart.totalCents,
      });
      onSending(provider);
    }
    const request = pending;
    const { expectedRevision, requestId } = request;
    const expectedTotalCents =
      request.expectedTotalCents ?? (cart.revision === expectedRevision ? cart.totalCents : undefined);
    try {
      const result = await api(view.path + '/' + provider + '/start', {
        expectedRevision,
        expectedTotalCents,
        requestId,
      });
      await applyResult(result, view);
    } catch (error) {
      // The reader may already be waiting for a customer even if the reply was lost.
      // Check the stored cart before deciding whether to clear the retry information.
      if (!view.current()) return;
      try {
        const fresh = await api(view.path, undefined, 'GET');
        await applyResult({ cart: fresh }, view);
        if (!view.current() || fresh[terminal.field]?.requestId === requestId || fresh.status === 'paid')
          return;
        if (
          pending === request &&
          error.status >= 400 &&
          error.status < 500 &&
          ![408, 425, 429].includes(error.status)
        ) {
          remember(null);
        }
      } catch (recoveryError) {
        if (!view.current()) return;
        if (
          pending === request &&
          (recoveryError.code === 'REGISTER_CART_OTHER_STATION' || recoveryError.status === 404)
        ) {
          remember(null);
        }
      }
      if (!view.current()) return;
      onCart(getSale().cart, true);
      throw error;
    }
  }

  async function check(view) {
    if (!view.current()) return;
    const active = activeCardPayment(getSale().cart);
    if (!active) {
      if (pending?.cartId === view.id) return start(view, pending.provider);
      return;
    }
    const { provider, payment } = active;
    if (checking?.id === payment.id) return checking.promise;
    const flight = { id: payment.id };
    checking = flight;
    flight.promise = (async () => {
      try {
        const result = await api(view.path + '/' + provider + '/status', { attemptId: payment.id });
        await applyResult(result, view);
      } finally {
        if (checking === flight) checking = null;
      }
    })();
    return flight.promise;
  }

  async function cancel(view) {
    const active = activeCardPayment(getSale().cart);
    if (!active || !view.current()) return;
    const { provider, payment } = active;
    // A status check that confirms payment wins over an overlapping cancellation.
    if (checking?.id === payment.id) await checking.promise.catch(() => {});
    if (!view.current() || activeCardPayment(getSale().cart)?.payment.id !== payment.id) return;
    const result = await api(view.path + '/' + provider + '/cancel', { attemptId: payment.id });
    await applyResult(result, view);
  }

  function pause() {
    clearTimeout(checkTimer);
  }

  function schedule() {
    pause();
    const { cart, binding, hidden, screen } = getSale();
    const payment = activeCardPayment(cart)?.payment;
    if (binding === null || screen !== 'sale' || hidden || !cardPaymentWaiting(payment)) return;
    const view = capture();
    if (poll?.id !== payment.id) poll = { id: payment.id, until: Date.now() + AUTO_CHECK_WINDOW_MS };
    if (poll.until <= Date.now()) return;
    checkTimer = setTimeout(async () => {
      const sale = getSale();
      if (!view.current() || sale.hidden || activeCardPayment(sale.cart)?.payment.id !== payment.id) return;
      try {
        if (!sale.busy) await view.check();
      } catch (error) {
        if (view.current()) onPollError(error);
      } finally {
        if (view.current()) schedule();
      }
    }, CHECK_INTERVAL_MS);
  }

  return {
    get pendingCartId() {
      return pending?.cartId;
    },
    locked,
    reconcile,
    receiptOpened,
    capture,
    captureOwnerReview,
    recoverHeld,
    pause,
    schedule,
  };
}
