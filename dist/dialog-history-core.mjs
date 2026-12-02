// Pure screen-to-screen navigation history stack for ShipSimple counter dialogs.

export const DEFAULT_IGNORED_DIALOG_IDS = Object.freeze([
  'staff-entry-dialog',
  'action-approval-dialog',
  'owner-access-dialog',
  'command-palette-dialog',
  'find-anything-dialog',
  'copy-dialog',
  'reset-dialog',
  'checkout-dialog',
  'manual-completion-dialog',
  'practice-dialog',
  'nx-manifest-dialog',
  'customer-receipt-dialog',
  'network-renewal-dialog',
  'work-draft-care-dialog',
  'usb-scale-test-dialog',
  'fast-address-dialog',
  'catalog-identifiers-dialog',
  'return-charge-settings-dialog',
]);

export const HOME_SCREEN = Object.freeze({ id: 'home', label: 'Ship Counter' });

export function createNavigationHistory({ maxDepth = 12, ignoredIds = DEFAULT_IGNORED_DIALOG_IDS } = {}) {
  const ignored = new Set(ignoredIds);
  let stack = [];
  let current = { ...HOME_SCREEN };
  let lastClosed = null;

  function isIgnored(id) {
    return !id || ignored.has(id);
  }

  function pushUnique(entry) {
    if (!entry || !entry.id) return;
    if (stack.length && stack[stack.length - 1].id === entry.id) return;
    stack.push({ id: entry.id, label: entry.label || entry.id });
    if (stack.length > maxDepth) {
      stack = stack.slice(stack.length - maxDepth);
    }
  }

  function recordOpen(id, label, { fromBack = false } = {}) {
    if (isIgnored(id)) return false;
    const next = { id, label: (label || id).trim() };

    if (fromBack) {
      current = next;
      lastClosed = null;
      return true;
    }

    if (current.id === id) {
      current = next;
      return true;
    }

    // If jumping from another dialog (either still open or just closed before this opened),
    // make sure that previous screen is on top of the stack.
    if (current.id !== 'home') {
      pushUnique(current);
    } else if (lastClosed && lastClosed.id !== id) {
      pushUnique(lastClosed);
    } else {
      pushUnique(HOME_SCREEN);
    }

    // Remove accidental self-reference directly at top
    if (stack.length && stack[stack.length - 1].id === id) {
      stack.pop();
    }

    current = next;
    lastClosed = null;
    return true;
  }

  function recordClose(id, { remainingOpenId = null, remainingOpenLabel = '' } = {}) {
    if (isIgnored(id)) return;
    if (current.id === id) {
      lastClosed = { ...current };
      if (remainingOpenId && !isIgnored(remainingOpenId)) {
        current = { id: remainingOpenId, label: remainingOpenLabel || remainingOpenId };
        // If we returned to the dialog sitting right on top of the stack, pop it so Back points to ITS parent
        if (stack.length && stack[stack.length - 1].id === remainingOpenId) {
          stack.pop();
        }
      } else {
        current = { ...HOME_SCREEN };
      }
    }
  }

  function returnToHome() {
    current = { ...HOME_SCREEN };
    lastClosed = null;
    stack = [];
  }

  function previous() {
    if (current.id === 'home') return null;
    if (stack.length) return { ...stack[stack.length - 1] };
    return { ...HOME_SCREEN };
  }

  function popForBack() {
    if (current.id === 'home') return null;
    const target = stack.length ? stack.pop() : { ...HOME_SCREEN };
    current = { ...HOME_SCREEN };
    lastClosed = null;
    return target;
  }

  function trail(limit = 3) {
    if (!stack.length) return [];
    return stack.slice(-Math.max(1, limit)).map(item => ({ ...item }));
  }

  function clear() {
    stack = [];
    current = { ...HOME_SCREEN };
    lastClosed = null;
  }

  return {
    isIgnored,
    recordOpen,
    recordClose,
    returnToHome,
    previous,
    popForBack,
    trail,
    clear,
    current: () => ({ ...current }),
    depth: () => stack.length,
  };
}
