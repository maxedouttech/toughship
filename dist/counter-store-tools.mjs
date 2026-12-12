import { createLazyWorkspace } from './lazy-workspace.mjs';
import { initShreddingScaleUI } from './shredding-scale-ui.mjs';
import { initCustomerDisplayRates } from './customer-display-rates.mjs';
import { initEasyPostServicesUI } from './easypost-services-ui.mjs';

// Settings and closeout dialogs need a controller only when a clerk opens them.
// Reserve their stylesheet positions now so opening them in any order preserves the theme.
export function initCounterStoreTools({
  api,
  getContext,
  getCustomerRates,
  openManager,
  announce,
  getActiveCartId,
  openRegister,
  openCarrierPickup,
  openCarrierCloseout,
  openZReport,
  openBackups,
}) {
  const settings = { api, getContext, openManager, announce };
  function deferredTool(id, name, initialize) {
    return createLazyWorkspace({
      name,
      module: './' + id + '-ui.mjs',
      dialogId: id + '-dialog',
      styles: ['./' + id + '-ui.css'],
      reserveStyleOrder: true,
      getContext,
      announce,
      initialize,
    });
  }

  const printers = deferredTool('printer-routing', 'Printers & Cash Drawer', ({ initPrinterRoutingUI }) =>
    initPrinterRoutingUI(settings)
  );
  const bills = deferredTool('carrier-audit', 'Check Carrier Bills', ({ initCarrierAuditUI }) =>
    initCarrierAuditUI(settings)
  );
  const renewals = deferredTool('cmra-renewal', 'Mailbox IDs & Renewals', ({ initCmraRenewalUI }) =>
    initCmraRenewalUI(settings)
  );

  // Quick Services listens for scale readings even while its dialog is closed.
  const services = initShreddingScaleUI({ api, getContext, getActiveCartId, openRegister, announce });
  document.addEventListener('shipsimple:open-shredding-scale', event => services?.open(event.detail || {}));
  const checklist = deferredTool('closing-checklist', 'Close the Store', ({ initClosingChecklistUI }) =>
    initClosingChecklistUI({
      api,
      getContext,
      openCarrierPickup,
      openCarrierCloseout,
      openZReport,
      openBackups,
      announce,
      openRegisterDrafts: () => openRegister({ drafts: true }),
      openRegisterTill: () => openRegister({ till: true }),
    })
  );

  // Both keep shipping quotes in sync on the main screen.
  initCustomerDisplayRates({ getContext, getCustomerRates, announce });
  const easyPost = initEasyPostServicesUI(settings);
  return {
    openPrinterRouting: () => printers.open(),
    openCarrierAudit: () => bills.open(),
    openCmraRenewal: () => renewals.open(),
    openShreddingScale: () => services?.open(),
    openClosingChecklist: () => checklist.open(),
    openEasyPostServices: () => easyPost?.open(),
  };
}
