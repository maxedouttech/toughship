import { initCommandPalette } from './command-palette-ui.mjs';
import { initDialogHistory } from './dialog-history-ui.mjs';
import { initCounterShell300 } from './counter-shell-300.mjs';
import { initScanRouter } from './scan-router-ui.mjs';
import { initEasyModeUI } from './easy-mode-ui.mjs';
import { staffNavigationAllows } from './staff-policy-core.mjs';

// Back must use the same entry points as the dock and Quick Jump. Some older
// windows have two IDs in saved navigation trails.
export function counterDialogOpeners(actions) {
  return {
    'register-dialog': actions.openRegister,
    'shipment-hub-dialog': actions.openShipmentHub,
    'returns-dialog': actions.openReturns,
    'operations-dialog': actions.openOperations,
    'package-board-dialog': actions.openPackageBoard,
    'ms-dialog': actions.openMailboxes,
    'me-dialog': actions.openMailExtras,
    'mail-services-extras-dialog': actions.openMailExtras,
    'ca-dialog': actions.openCustomers,
    'notifications-dialog': actions.openCustomerMessages,
    'cu-dialog': actions.openUtilities,
    'retail-inventory-dialog': actions.openInventory,
    'stocktake-dialog': actions.openStocktake,
    'ip-dialog': actions.openPurchasing,
    'ld-dialog': actions.openLabelDesigner,
    'il-dialog': actions.openImportedLabels,
    'imported-labels-dialog': actions.openImportedLabels,
    'pb-dialog': actions.openPostageBalance,
    'postage-balance-dialog': actions.openPostageBalance,
    'postage-prices-dialog': actions.openPostagePrices,
    'history-dialog': actions.openHistory,
    'manager-dialog': actions.openOwnerSettings,
    'reports-hub-dialog': actions.openReports,
    'reports-dialog': actions.openShipmentReports,
    'store-analytics-dialog': actions.openAnalytics,
    'shipping-overview-dialog': actions.openShippingOverview,
    'store-day-closeout-dialog': actions.openStoreDayCloseout,
    'accounting-export-dialog': actions.openBookkeeper,
    'closing-checklist-dialog': actions.openClosingChecklist,
    'shredding-scale-dialog': actions.openShreddingScale,
    'z-report-dialog': actions.openZReport,
    'kiosk-queue-dialog': actions.openKioskQueue,
    'claims-dialog': actions.openClaims,
    'printer-routing-dialog': actions.openPrinterRouting,
    'device-check-dialog': actions.openDevices,
    'carrier-audit-dialog': actions.openCarrierAudit,
    'carrier-billing-dialog': actions.openCarrierBilling,
    'carrier-closeout-dialog': actions.openCarrierPaperwork,
    'cmra-renewal-dialog': actions.openCmraRenewal,
    'mf-dialog': actions.openMailboxForms,
    'mi-dialog': actions.openMailboxIdReport,
    'ci-dialog': actions.openCustomerImport,
    'customer-import-dialog': actions.openCustomerImport,
    'easypost-services-dialog': actions.openEasyPostServices,
    'pickup-alerts-dialog': actions.openPickupAlerts,
    'box-fitter-dialog': actions.openBoxFitter,
    'quote-sheet-dialog': actions.openQuoteSheet,
    'customs-invoice-dialog': actions.openCustomsInvoice,
    'freight-crating-dialog': actions.openFreightCrating,
    'backup-dialog': actions.openBackups,
    'staff-dialog': actions.openStaffClock,
    'store-network-dialog': actions.openStoreNetwork,
    'continuity-dialog': actions.openContinuity,
    'owner-health-dialog': actions.openOwnerHealth,
    'readiness-dialog': actions.openReadiness,
    'setup-guide-dialog': actions.openSetupGuide,
    'history-care-dialog': actions.openHistoryCare,
    'daily-workspaces-dialog': actions.openCounterWorkspace,
    'store-trial-dialog': actions.openStoreTrial,
    'ss3-how-do-i-dialog': actions.openHowDoI,
    'help-dialog': () => document.getElementById('help-button')?.click(),
    'browser-helper-dialog': () => document.getElementById('browser-helper-button')?.click(),
  };
}

export function counterModeActions({ kiosk, easyMode, shell }) {
  return {
    openKioskQueue: () => kiosk?.open(),
    openKioskTablet: () => kiosk?.openTablet(),
    toggleKioskLan: () => kiosk?.toggleLan(),
    printKioskQrSign: () => kiosk?.printQrSign(),
    isKioskLanEnabled: () => kiosk?.isLanEnabled?.() === true,
    openHowDoI: () => easyMode?.openHowDoI(),
    toggleEasyMode: () => easyMode?.toggleEasyMode(),
    isEasyMode: () => easyMode?.isEasyMode?.() === true,
    toggleFullFrame: () => shell?.toggleFullFrame(),
    isFullFrame: () => shell?.isFullFrame?.() === true,
  };
}

export function initCounterNavigation({
  shipmentGuide,
  api,
  getContext,
  announce,
  actions,
  kiosk,
  applyBoxPreset,
  startStoreTrial,
}) {
  const openDropoffs = () => {
    const target = document.getElementById('station-returns') || document.getElementById('station-dropoffs');
    if (!staffNavigationAllows(getContext()?.state?.staff, 'counter') ||
        !target || target.disabled || target.dataset.staffHidden === 'true') return false;
    target.click();
    return true;
  };
  const { openRegister, openShipmentHub, openMailboxes, openShreddingScale, openClosingChecklist } = actions;
  const scanner = initScanRouter({
    api,
    getContext,
    openShipmentHub,
    openRegister,
    openMailboxes,
    openDropoffs,
    applyBoxPreset,
    announce,
  });
  const easyMode = initEasyModeUI({
    shipmentGuide,
    openDropoffs,
    openRegister,
    openMailboxes,
    openShredding: openShreddingScale,
    openClosing: openClosingChecklist,
    openReset: () => document.getElementById('new-package')?.click(),
    announce,
  });
  const openScanBar = () => scanner?.openBar();
  const shell = initCounterShell300({
    ...actions,
    getContext,
    openDropoffs,
    openScanBar,
    openKioskQueue: () => kiosk?.open(),
    openHelpGuide: () => easyMode?.openHowDoI(),
    onShip: () => easyMode?.focusShipment(),
    announce,
  });
  const storeTrial = startStoreTrial();
  const commands = {
    ...actions,
    ...counterModeActions({ kiosk, easyMode, shell }),
    openDropoffs,
    openScanBar,
    openStoreTrial: () => storeTrial?.open(),
  };
  initCommandPalette({ getContext, ...commands, announce });
  initDialogHistory({ openers: counterDialogOpeners(commands), announce });
  return storeTrial;
}
