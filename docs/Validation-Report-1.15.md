# ShipSimple 1.15 validation

The daily counter now shows **FedEx through the FASCnet portal and UPS**. DHL and USPS remain available internally for historical records and retained prototype features, but are hidden from this store's launch view. The original carrier list is the basis for retaining UPS while the store confirms its exact workflow.

## Current scope

- Direct portal buttons, a service field, and the carrier cost before store markup are the primary price-entry controls.
- The hosted preview and Windows counter share the focused presentation. Hosted intake uses DOM-only fields and does not invoke the local address book, saved-record or backup APIs.
- Automatic quote collection is **off** in the launch profile. Both quote entry and the legacy automatic-copy component must return before installing listeners, timers or workers for this profile. Hiding an unused carrier is not treated as an execution guard.
- FASCnet is linked as the store's FedEx portal. Its actual signed-in shipping screen has not been identified. No FASCnet parser, autofill, rate import, label purchase or broader browser permission was added.
- FedEx guided label starts are hidden for this profile until its real shipping screen is known. Recording an already finished shipment remains available in the Windows app. The existing UPS payment and guide protections remain in place.
- The 20% markup applies once to actual pre-markup carrier cost, then packing applies once. An already marked-up customer price must not receive another 20%. Amounts use integer cents.

FedEx describes FASCnet as a ShipCenter resource portal. Its approved systems include RetailShip, which can provide rates, labels and markup. These public pages do not establish which system this store uses: [FASCnet support](https://www.fascnet.com/application/about_fasc/fascnet_support.php), [approved shipping systems](https://fascnet.com/application/about_fasc/shipping_automations.php).

## Current checks

Final automated evidence is complete: **546/546 Node tests** and **45/45 application browser assertions** passed. The current browser run checks both hosted and local presentation using an isolated memory-only server. It made no request to the installed counter, real carrier accounts, Silver or a printer. No browser exceptions occurred. Evidence and screenshots are listed in `output/launch-profile-qa-result.json` and `output/playwright/launch-profile-*`; release archive identity and installed parity are recorded separately in `output/windows-package-1.15.0-independent-audit.json` and `output/installed-1.15.0-parity.json` when finalized.

The complete Node suite passed **546/546 Node tests** with no failures, skips or cancellations. Evidence: `output/launch-1.15-node-tests.log`. Historical four-carrier browser and public DHL evidence remains in the earlier reports and is not represented as new FASCnet acceptance.

The targeted browser checks covered the fake hosted origin and an intercepted local origin using a separate memory-only fixture: two visible carrier cards and exact portal links; visible pre-markup cost entry; 100.00 carrier cost becoming 120.00 with 20%; packing once; no inactive quote affecting the customer minimum; no automatic quote/helper or purchase calls; no hosted local-record API requests; preserved payment protection; and readable desktop/mobile layouts. Fixture screenshots are identified as invented prices.

## Release and data

The Windows package is prepared from an explicit production allowlist with a signed bundled Node runtime, normalized Windows launcher files and SHA-256 manifest. Final archive identity and installed-file parity are recorded externally under `output/` after packaging. No credential, browser profile, private customer record or test log belongs in the release payload. Historical releases and reports are preserved.

No FedEx/FASCnet or UPS business login was used for this update. No real shipping quote, Silver transaction, label purchase, void or physical Zebra output was performed. The actual FedEx shipping application, price basis and label workflow remain the next store-specific facts to identify. This update simplifies the counter; it does not establish an automatic FASCnet shipping integration.