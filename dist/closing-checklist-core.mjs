// ToughShip 3.5 Guided End-of-Day Closing Checklist — Pure Evaluation Core
// Missing data must stay distinct from a confirmed zero.

const countAvailable = n => Number.isSafeInteger(n) && n >= 0;

function carrierCheck(summary, incomplete) {
  const {readyForCarrierBoxes: ready, needsWorkBoxes: work, unconfirmedLabelGroups: unconfirmed} = summary ?? {};
  if (![ready, work, unconfirmed].every(countAvailable)) {
    return {
      status: 'attention',
      badge: 'Count unavailable',
      detail: 'Refresh Status or open Carrier Pickup to check the packages still here.',
      actionLabel: 'Open Carrier Pickup',
      actionId: 'open-pickups',
    };
  }

  // The board already deduplicates linked shipments and counts physical boxes across days.
  // Unconfirmed labels describe groups, not additional boxes in the store.
  const pending = ready + work;
  const checkLabels = unconfirmed > 0 || incomplete;
  const details = [];
  if (ready) details.push(`${ready} ${ready === 1 ? 'box is' : 'boxes are'} ready for pickup.`);
  if (work) details.push(`${work} ${work === 1 ? 'box needs' : 'boxes need'} a check before pickup.`);
  if (unconfirmed) details.push(`Check whether ${unconfirmed} labeled ${unconfirmed === 1 ? 'shipment is' : 'shipments are'} here.`);
  if (incomplete) details.push('Some shipment history is unavailable. Check the remaining labels before closing.');
  if (!details.length) details.push('No checked-in boxes are waiting for a carrier.');
  return {
    status: pending || checkLabels ? 'attention' : 'ready',
    badge: pending ? `${pending} waiting for carrier` : checkLabels ? 'Check labels' : 'No pending packages',
    detail: details.join(' '),
    actionLabel: pending || !checkLabels ? 'Open Carrier Pickup' : 'Review Saved Labels',
    actionId: pending || !checkLabels ? 'open-pickups' : 'open-labels',
  };
}

function unfinishedSales(count) {
  if (!countAvailable(count)) {
    return {
      status: 'attention',
      badge: 'Sales unavailable',
      detail: 'Refresh Status or open Unfinished Sales to check this register.',
    };
  }
  return {
    status: count ? 'attention' : 'ready',
    badge: count ? `${count} unpaid ${count === 1 ? 'sale' : 'sales'}` : 'No unpaid sales',
    detail: count ? 'Review the unpaid sales on this register before closing.' : 'No unpaid sales remain on this register.',
  };
}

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
  openCartsCount = null,
  tillOpen = null,
  packageSummary = null,
  incompleteShipmentHistory = false,
  lastBackupAt = null,
  backupConfigured = false,
  checkedManualIds = [],
} = {}) {
  const checkedSet = new Set(Array.isArray(checkedManualIds) ? checkedManualIds : []);
  const backedUpToday = isSameLocalDay(lastBackupAt, nowMs);

  const steps = [
    {
      id: 'carrier_handoff',
      stepNumber: 1,
      title: 'Carrier Pickup & End-of-Day Paperwork',
      iconName: 'truck',
      ...carrierCheck(packageSummary, incompleteShipmentHistory),
      allowManualCheck: false,
    },
    {
      id: 'unfinished_sales',
      stepNumber: 2,
      title: 'Unfinished Sales on This Register',
      iconName: 'register',
      ...unfinishedSales(openCartsCount),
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
