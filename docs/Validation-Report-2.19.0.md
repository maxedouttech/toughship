# ShipSimple 2.19.0 validation

The final combined suite passed **1653/1653 Node tests** and **407/407 browser assertions**, with no skipped Node tests. Browser evidence separates **397 actual workflow assertions** from **10 controlled boundary assertions**. Counts and captured source hashes come from fresh 2.19 runs.

## Walkthrough scope

The ease-of-use review covers shipping, prepaid drop-offs, returns, retail inventory and sales, mailbox setup, reports, settings, navigation, Help and the time clock. A separate sweep visits 18 tool workspaces on desktop and in dark, large-text narrow layouts. All records, carrier replies, printers and cash drawers used for QA are disposable or simulated. Browser station identities are trusted fixture inputs; actual store Wi-Fi and physical devices are not accepted by these tests.

- **Counter navigation, Help and time clock: 26 assertions.** The top cart opens the exact saved sale in one click without adding a charge. More tools supports keyboard exit and named actions. Time clock opens the signed-in employee and records an explicit shift and break; sign-in remains separate. All four Help cards retain their working task buttons. Twelve width/theme/text-size combinations check page fit, menu fit and header-button overlap.
- **Shipping and prepaid receiving usability: 30 workflow and 2 controlled assertions.** Matching optional address searches, two boxes, actual printer-setup states, all four Help actions, paid-label history and website-priced sales are checked. The existing prepaid drop-off screen is reachable through More tools, uses the current employee, starts at one box and puts required scans first. Incomplete and duplicate labels are refused, both accepted tracking numbers and optional fields remain on the saved record, and the custody receipt is checked through an intercepted browser print. Dark-mode enabled actions have measured 8.66:1 contrast after actual details are opened. The controlled assertions identify presentation/printing boundaries rather than physical acceptance.
- **Multi-register shipping: 17 workflow and 2 controlled assertions.** Two unequal boxes, one markup, employee changes, locks, exact cash-entry restoration, destination ownership, one simulated grouped purchase and two destination Zebra jobs remain correct. The completing employee is recorded, each drawer stays independent, and controlled expiry requires personal PIN entry without automatic purchase.
- **Returns and inventory: 46 workflow and 1 controlled assertion.** QR guidance, two-page label preview, two-box receipt/history/pickup and accessible receipt actions are checked. Inventory template download, item/category creation, barcode generation, sticker preview/quantity, CSV import and correction, invalid price focus, owner access and discard prompts are exercised through the actual UI. Returns and the inventory editor each pass twelve width/theme/text combinations. A generated long barcode uses its supported wider sticker; narrow numeric-code cases remain covered by the Node suite. The receipt print surface is intercepted, with no physical print.
- **Settings, mailboxes and reports: 45 assertions.** Six settings groups and search, mailbox number previews, pricing Save/Back context, the visual wall and arrangement, report types, exact barcode and unique-name lookup, ambiguous-name refusal, date/export guards and CSV download are checked. Twelve display combinations fit. Report/navigation actions preserve the register, stock and drawer records.
- **Whole-tools sweep: 102 assertions.** The two 51-check sweeps cover customers and invoices, imports, email templates, device checks, staff, register connections, reports, bookkeeping, shipping reports, labels, carrier paperwork, backups, setup guide and Help/practice explanations. Buttons have names, exit controls remain reachable and tool dialogs have no observed horizontal overflow or contrast findings. Setup-guide Finish later is tested while owner access is locked without setup writes. Practice and hardware setup are explanations/views only; no native service or device is launched.
- **Retail handoff regression: 27 workflow and 2 controlled assertions.** Scans, incorrect PIN, switching and locking, saved fields, moving the exact sale, destination-only cash, actor attribution and stock remain correct. Lost payment replies recover one saved sale; competing last-item purchases complete once. Controlled expiry during submit preserves the unpaid entry and requires a new PIN.
- **Daily regression: 104 workflow and 3 controlled assertions.** Existing shipping, Register and layout assertions pass. All five paid receipts name the authenticated employee. Clipboard integration and a browser print surface are explicitly controlled checks.

## Functional fixes and authorization

The review found legacy modules replacing the daily Help guide with shipping-only copy, an unreachable prepaid drop-off entry, an unnecessary printer-setup prompt on an empty shipment, a mailbox-price Save jumping away from setup, and an overly strict report item input. These are corrected without adding new financial actions.

A required employee sign-in exposed an existing mismatch between the inventory route's captured staff permission and its subsequent owner check. Inventory POST routes now use the existing owner permission from the start. Three new regressions verify that a named clerk with current owner unlock can create barcodes, save/edit items and categories, and import inventory; locked or expired owner access refuses mutations; and an owner lock while a save is queued prevents commit. Cash-sale and return identity rules are unchanged. Three further tests verify complete barcode/unique-name report matching and refusal of ambiguous input.

The final Node suite includes the existing paired, pinned TLS/API integration, employee attribution, stock, independent drawer and station-print queue checks. Real-label purchases still require exact saved paid-source proof. Moving a sale never moves a physical drawer or overrides printer approval.

## Evidence and release gates

Evidence is retained under `output/` and `output/playwright/`, including:

- `final-2.19.0-node-tests-bundled.log`
- `ui-ease219-counter-final-summary.json`
- `register219-shipping-usability-frozen-summary.json`
- `register219-shipping-handoff-frozen-summary.json`
- `register219-returns-inventory-final-summary.json`
- `register219-manager-summary.json`
- `register219-tools-summary.json`
- `register219-retail-regression-summary.json`
- `release-2.19.0-daily-summary.json`
- `release-2.19.0-counts.json` and separately labelled assertion evidence

Each fixture closed its own browser, process and ephemeral ports. Captured relevant source hashes match the final source. Outside requests, real email, native networking and physical printing remain blocked in these fixtures. Unrelated drafts and business records are compared where applicable; setup and inventory changes are confined to synthetic stores.

The Windows release gates require **626 production files plus its checksum manifest**, the valid signed OpenJS Node v24.22.1 runtime, exact archive hash/bytes, independent path and payload allowlists, and source parity. The extracted archive must pass **76 runtime smoke assertions** and **357 extracted-module tests**, including the six new report and inventory authorization regressions. No development tests, browser profiles, credentials, protected records or private output belong in the staff ZIP.

The local updater preserves the existing protected store through a private owner-only snapshot, fresh public metadata checks and exact encrypted-file byte comparisons. It does not bypass staff PINs or close a financial shift. Current saved carts, staff setup and the recorded drawer shift remain unchanged. Active shared-hub, purchase/recovery holds and unfinished paid shipping require their existing review rather than an automatic update.

Live carrier accounts, retailer QR redemption, payment processors, store Wi-Fi, scanners, physical drawers, receipt paper and actual Zebra output remain store acceptance checks. No live carrier purchase, external email or physical printing was performed during this QA pass.
