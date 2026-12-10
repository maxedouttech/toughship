import { icon } from './counter-icons.mjs';
import { action, el, empty, itemName, money } from './register-controls-ui.mjs';

function cartListAnchor(list) {
  const box = list.getBoundingClientRect(),
    row = [...list.querySelectorAll('[data-cart-line-id]')].find(
      node => node.getBoundingClientRect().bottom > box.top + 1
    );
  return row ? { id: row.dataset.cartLineId, offset: row.getBoundingClientRect().top - box.top } : null;
}

// Each cart keeps its own scroll anchor. Only the mounted list may write to that anchor.
export function createSaleLines({ isOpen, setQuantity, removeShipping, isDiscountableLine, openDiscount }) {
  const cartListViews = new Map();

  function remember(content) {
    const list = content?.querySelector('.register-lines[data-cart-id]');
    if (!list || !list.getClientRects().length) return;
    const id = list.dataset.cartId,
      previous = cartListViews.get(id);
    if (previous) {
      previous.scroll = list.scrollTop;
      previous.anchor = cartListAnchor(list);
      cartListViews.delete(id);
      cartListViews.set(id, previous);
    }
    while (cartListViews.size > 40) cartListViews.delete(cartListViews.keys().next().value);
  }

  function appendLinkedCharge(details, line) {
    details.append(
      el('small', line.kind === 'source' ? 'Linked service charge' : 'Linked shipment charge')
    );
    if (line.kind === 'shipping')
      details.append(
        action(
          'Remove shipping from this sale',
          () => removeShipping(line.shipping?.shipmentId),
          'text-button register-remove'
        )
      );
    if (line.kind === 'source')
      details.append(
        action(
          'Remove this service charge',
          () => setQuantity(line.id, 0),
          'text-button register-remove'
        )
      );
  }

  function appendQuantityControls(details, line) {
    const qty = el('div', undefined, 'register-line-tools');
    const qtyInput = document.createElement('input');
    qtyInput.type = 'text';
    qtyInput.inputMode = 'decimal';
    qtyInput.className = 'register-qty-input';
    qtyInput.value = String(line.quantity);
    qtyInput.setAttribute('aria-label', 'Quantity for ' + itemName(line));
    qtyInput.dataset.registerFocus = 'line:' + line.id + ':qty';
    const commitQty = () => {
      const parsed = Number(qtyInput.value.trim());
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1000000) {
        qtyInput.value = String(line.quantity);
        return;
      }
      const rounded = Math.round(parsed * 1000) / 1000;
      if (rounded === line.quantity) {
        qtyInput.value = String(line.quantity);
        return;
      }
      setQuantity(line.id, rounded);
    };
    qtyInput.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        commitQty();
      } else if (event.key === 'Escape') {
        qtyInput.value = String(line.quantity);
        qtyInput.blur();
      }
    });
    qtyInput.addEventListener('change', commitQty);
    qty.append(
      action(
        '−',
        () => setQuantity(line.id, Math.max(0, line.quantity - 1)),
        'register-quantity',
        'Decrease quantity for ' + itemName(line),
        'line:' + line.id + ':less'
      ),
      qtyInput,
      action(
        '+',
        () => setQuantity(line.id, line.quantity + 1),
        'register-quantity',
        'Increase quantity for ' + itemName(line),
        'line:' + line.id + ':more'
      ),
      action(
        'Remove',
        () => setQuantity(line.id, 0),
        'register-remove',
        'Remove ' + itemName(line),
        'line:' + line.id + ':remove'
      )
    );
    const removeItem = qty.querySelector('.register-remove');
    removeItem.textContent = '';
    removeItem.append(icon('trash', 19));
    removeItem.title = 'Remove ' + itemName(line);
    details.append(qty);
    if (line.unitDiscountCents)
      details.append(
        el(
          'small',
          `Discount: ${money(line.unitDiscountCents)} off each item · ${line.discount?.reason || ''}`,
          'register-discount-note'
        )
      );
    if (isDiscountableLine(line)) {
      const discount = action(
        line.unitDiscountCents ? 'Change discount' : 'Discount',
        () => openDiscount(line.id),
        'text-button register-line-discount',
        'Discount ' + itemName(line),
        'line:' + line.id + ':discount'
      );
      discount.dataset.discountLine = line.id;
      discount.textContent = '';
      discount.append(icon('edit', 19));
      discount.title = (line.unitDiscountCents ? 'Change discount for ' : 'Discount ') + itemName(line);
      qty.append(discount);
    }
  }

  function saleRow(line) {
    const row = el('div', undefined, 'register-line'),
      details = el('div');
    details.append(
      el('strong', itemName(line)),
      el('small', `${line.quantity} × ${money(line.unitPriceCents)}`)
    );
    row.append(details, el('span', money(line.subtotalCents), 'register-line-total'));
    if (['shipping', 'packing', 'source'].includes(line.kind)) appendLinkedCharge(details, line);
    else appendQuantityControls(details, line);
    row.dataset.cartLineId = line.id;
    return row;
  }

  function append(saleItems, cart) {
    if (cart.status && cart.status !== 'open' && cart.status !== 'draft')
      saleItems.append(el('p', `Sale status: ${cart.status}`, 'register-status-pill'));
    const lines = el('div', undefined, 'register-lines'),
      listHelp = el('p', 'Items in this sale', 'register-list-help');
    listHelp.id = 'register-list-help';
    lines.dataset.cartId = cart.id;
    lines.setAttribute('aria-describedby', listHelp.id);
    lines.tabIndex = 0;
    lines.setAttribute('role', 'region');
    lines.setAttribute('aria-label', 'Items in this sale');
    if (!cart.lines?.length) {
      const noItems = el('div', undefined, 'register-cart-empty');
      noItems.append(
        icon('register', 42),
        el('strong', 'Ready for the next customer'),
        empty('Scan or choose an item to start. Shipping and packing are added from the shipment screen.')
      );
      lines.append(noItems);
    }
    for (const line of cart.lines || []) lines.append(saleRow(line));

    const earlierList = cartListViews.get(cart.id),
      lineIds = (cart.lines || []).map(line => line.id),
      addedLine = earlierList && lineIds.some(id => !earlierList.lineIds.includes(id)),
      listRestore = {
        scroll: earlierList?.scroll || 0,
        anchor: earlierList?.anchor ? { ...earlierList.anchor } : null,
      },
      listView = { ...listRestore, lineIds };
    cartListViews.set(cart.id, listView);
    lines.addEventListener(
      'scroll',
      () => {
        if (
          lines.isConnected &&
          lines.getClientRects().length &&
          cartListViews.get(lines.dataset.cartId) === listView
        ) {
          listView.scroll = lines.scrollTop;
          listView.anchor = cartListAnchor(lines);
        }
      },
      { passive: true }
    );
    saleItems.append(listHelp, lines);

    // Queue restoration after the caller has attached the new sale to the document.
    const refreshListHelp = () => {
      const overflow = lines.scrollHeight > lines.clientHeight + 2;
      listHelp.textContent = overflow ? 'Scroll for more items.' : 'All items shown.';
      listHelp.hidden = !lineIds.length;
    };
    return () => {
      if (
        !isOpen() ||
        !lines.isConnected ||
        !lines.getClientRects().length ||
        cartListViews.get(lines.dataset.cartId) !== listView
      )
        return;
      lines.scrollTop = addedLine ? lines.scrollHeight : listRestore.scroll;
      if (!addedLine && listRestore.anchor) {
        const anchor = [...lines.querySelectorAll('[data-cart-line-id]')].find(
          row => row.dataset.cartLineId === listRestore.anchor.id
        );
        if (anchor)
          lines.scrollTop +=
            anchor.getBoundingClientRect().top - lines.getBoundingClientRect().top - listRestore.anchor.offset;
      }
      listView.scroll = lines.scrollTop;
      listView.anchor = cartListAnchor(lines);
      refreshListHelp();
    };
  }

  return { append, remember };
}
