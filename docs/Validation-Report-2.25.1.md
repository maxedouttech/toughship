# ShipSimple 2.25.1 validation

The targeted patch checks passed **69/69 Node tests** and **20/20 browser assertions** with no failures. Browser evidence separates **18 actual application checks** from **2 controlled delayed-response checks**. This patch uses the signed bundled Windows Node v24.22.1 runtime.

The full application was tested with required employee PINs and a disposable memory store. It verifies one visible checkbox, no dropdown or separate Save button, no save from typing, one deliberate save with exact recipient details and consent, checked success confirmation, safe unchecking, missing-address errors, editing the recipient or apartment, selecting a saved recipient, and starting a new shipment. Desktop and narrow layouts were inspected. Delayed actual API responses were held to verify that edited fields or a different employee do not inherit the previous save indication.

Sales, inventory, drawers, saved work, settings and shipments stayed unchanged. The tested source hashes remained stable; the owned browser and fixture server closed. Evidence: output/playwright/recipient251-summary.json and recipient251-checkbox.png. Targeted Node regressions cover contact storage, counter APIs, address assistance/paste, authorization, HTTP security and Windows runtime/launcher behavior. Evidence: output/recipient251-focused-node.log.

This small patch does not repeat the full 2.25.0 workflow suite; its results remain historical in that version's report. No live carrier account, purchase, email or physical printer was used. Independent archive/source/runtime checks and installed-store preservation are recorded separately in output/release-2.25.1-final.json after completion.
