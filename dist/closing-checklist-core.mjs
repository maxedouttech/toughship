// ToughShip 3.5 Guided End-of-Day Closing Checklist — Pure Evaluation Core
// Evaluates live store state across 5 everyday closing duties with zero guesswork.

export function isSameLocalDay(timestampMs, nowMs = Date.now()) {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return false;
  const a = new Date(timestampMs);
  const b = new Date(nowMs);
  return a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
}

/**
 * Evaluates the 5 End-of-Day closing steps from live counter snapshots.
 * Returns normalized status cards: 'ready' | 'attention' | 'manual'
 */
export function evaluateClosingChecklist({
  nowMs = Date.now(),
  openCartsCount = 0,
  tillOpen = null,
  shipmentsWaitingCount = 0,
  dropoffsWaitingCount = 0,
  lastBackupAt = null,
  backupConfigured = false,
  checkedManualIds = [],
} = {}) {
  const checkedSet = new Set(Array.isArray(checkedManualIds) ? checkedManualIds : []);
  const handoffTotal = Math.max(0, Number(shipmentsWaitingCount) || 0) + Math.max(0, Number(dropoffsWaitingCount) || 0);
  const openCarts = Math.max(0, Number(openCartsCount) || 0);
  const backedUpToday = isSameLocalDay(lastBackupAt, nowMs);

  const steps = [
    {
      id: 'carrier_handoff',
      stepNumber: 1,
      title: 'Carrier Pickup & End-of-Day Paperwork',
      iconName: 'truck',
      status: checkedSet.has('carrier_handoff')
        ? 'ready'
        : handoffTotal === 0
          ? 'ready'
          : 'attention',
      badge: checkedSet.has('carrier_handoff')
        ? 'Checked off'
        : handoffTotal === 0
          ? 'No pending packages'
          : `${handoffTotal} waiting for carrier`,
      detail: handoffTotal === 0
        ? 'No unhanded shipments or drop-offs found today. Verify your USPS/UPS/FedEx drivers picked up everything.'
        : `${shipmentsWaitingCount} shipment${shipmentsWaitingCount === 1 ? '' : 's'} and ${dropoffsWaitingCount} drop-off${dropoffsWaitingCount === 1 ? '' : 's'} awaiting carrier handoff or SCAN manifest.`,
      actionLabel: 'Open Carrier Paperwork',
      actionId: 'open-closeout',
      allowManualCheck: true,
    },
    {
      id: 'unfinished_sales',
      stepNumber: 2,
      title: 'Unfinished / Parked Register Sales',
      iconName: 'register',
      status: openCarts === 0 ? 'ready' : 'attention',
      badge: openCarts === 0 ? 'All clear (0 open)' : `${openCarts} unpaid ${openCarts === 1 ? 'cart' : 'carts'}`,
      detail: openCarts === 0
        ? 'No unpaid customer carts left open in the Register.'
        : `Review or discard ${openCarts} parked unpaid cart${openCarts === 1 ? '' : 's'} so tonight’s totals are accurate.`,
      actionLabel: 'Review Unfinished Sales',
      actionId: 'open-drafts',
      allowManualCheck: false,
    },
    {
      id: 'cash_drawer',
      stepNumber: 3,
      title: 'Count & Close Cash Drawer Shift',
      iconName: 'cash',
      status: tillOpen === false ? 'ready' : tillOpen === true ? 'attention' : (checkedSet.has('cash_drawer') ? 'ready' : 'manual'),
      badge: tillOpen === false ? 'No open shift' : tillOpen === true ? 'Drawer still open' : 'Check drawer',
      detail: tillOpen === false
        ? 'There is no cash drawer shift to close on this register.'
        : tillOpen === true
          ? 'Cash drawer shift is still open. Count bills & coins and record the closing count before locking up.'
          : 'Open the Cash Drawer screen to verify whether a shift count is needed tonight.',
      actionLabel: tillOpen === false ? 'View Cash Drawer' : 'Count & Close Cash Drawer',
      actionId: 'open-till',
      allowManualCheck: tillOpen === null,
    },
    {
      id: 'z_report',
      stepNumber: 4,
      title: 'Daily Z-Report & Sales Totals',
      iconName: 'chart',
      status: checkedSet.has('z_report') ? 'ready' : 'manual',
      badge: checkedSet.has('z_report') ? 'Reviewed / Printed' : 'Review & print',
      detail: 'Print or save today’s Z-Report so cash, card, check, and tax totals are archived for bookkeeping.',
      actionLabel: 'Open Daily Z-Report',
      actionId: 'open-zreport',
      allowManualCheck: true,
    },
    {
      id: 'daily_backup',
      stepNumber: 5,
      title: 'Daily Encrypted Store Backup',
      iconName: 'backup',
      status: backedUpToday ? 'ready' : (checkedSet.has('daily_backup') ? 'ready' : 'attention'),
      badge: backedUpToday
        ? 'Backed up today'
        : backupConfigured
          ? 'No backup yet today'
          : 'Backup check needed',
      detail: backedUpToday
        ? `Latest encrypted backup verified at ${new Date(lastBackupAt).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'})}.`
        : 'Run a fresh encrypted backup before turning off the counter PC (Owner PIN required).',
      actionLabel: 'Open Backups',
      actionId: 'open-backups',
      allowManualCheck: !backedUpToday,
    },
  ];

  const readyCount = steps.filter(s => s.status === 'ready').length;
  const attentionCount = steps.filter(s => s.status === 'attention').length;
  const allReady = readyCount === steps.length;

  return {
    steps,
    readyCount,
    totalCount: steps.length,
    attentionCount,
    allReady,
    summaryText: allReady
      ? 'All 5 end-of-day closing checks are complete. Ready to print sign-off and lock up!'
      : `${readyCount} of ${steps.length} closing checks ready — finish the remaining items below before closing.`,
  };
}
