// One handoff per open calculator. A lost reply can be replayed against the
// same cart and revision using the two original Register request IDs.
export function createServiceHandoff({api, getActiveCartId, current = () => true}) {
  let pending = null;
  let busy = false;

  function assertCurrent() {
    if (!current()) throw Error('Reopen the service after signing in.');
  }

  return async function addService({name, amountCents}) {
    assertCurrent();
    if (busy) throw Error('Wait for the current service to finish.');
    const cleanName = String(name ?? '').trim().slice(0, 100);
    if (!cleanName || !Number.isSafeInteger(amountCents) || amountCents <= 0)
      throw Error('Enter a service name and a price greater than $0.00.');
    const active = getActiveCartId?.() || null;
    if (pending && (pending.active !== active || pending.line.name !== cleanName || pending.line.amountCents !== amountCents)) {
      throw Error('Check the previous charge in Register before adding a different service. Reopen this tool when ready.');
    }
    busy = true;
    try {
      if (!pending) {
        pending = {
          active, createId: crypto.randomUUID(),
          line: {requestId: crypto.randomUUID(), name: cleanName, amountCents, taxCategory: 'services'},
        };
      }
      if (!pending.cartId) {
        const reply = active
          ? await api('/api/register/carts/' + encodeURIComponent(active), undefined, 'GET')
          : await api('/api/register/carts', {requestId: pending.createId});
        assertCurrent();
        const cart = reply?.cart || reply;
        if (!cart?.id || !Number.isSafeInteger(cart.revision) || !['open', 'draft'].includes(cart.status) ||
            (active && cart.id !== active) || (getActiveCartId?.() || null) !== active) {
          pending = null;
          throw Error('The current sale changed. Check the open sale in Register first.');
        }
        pending.cartId = cart.id;
        pending.line.expectedRevision = cart.revision;
      }
      const reply = await api('/api/register/carts/' + encodeURIComponent(pending.cartId) + '/service', pending.line);
      assertCurrent();
      const updated = reply?.cart || reply;
      if (updated?.id !== pending.cartId) throw Error('Register did not confirm the charge. Check the sale before retrying.');
      pending = null;
      return updated;
    } catch (error) {
      // A rejected read or a definite validation error can be corrected freely.
      if ((active && !pending?.cartId) || (!error.ambiguous && error.status >= 400 && error.status < 500)) pending = null;
      throw error;
    } finally {
      busy = false;
    }
  };
}

export function addServiceToRegisterCart({api, getActiveCartId, name, amountCents} = {}) {
  return createServiceHandoff({api, getActiveCartId})({name, amountCents});
}
