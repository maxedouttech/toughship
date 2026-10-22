# ShipSimple 1.5 / 1.5.3 validation - October 21, 2026

Ready for owner review on Windows 11. The store keeps using its existing carrier website logins. These additions require no carrier API account. No real carrier purchase, Silver payment/refund, physical print, customer notification or change to production customer records occurred during QA.

## Packing management and beginner controls (1.5.3)

Packing management is in Store setup and next to the customer packing list. Manager rows have explicit Remove item and Undo actions; Add item stays above the list and Cancel / Save changes stay visible below. Removal is staged until save and can be cancelled. More options contains private cost and temporary visibility. Counter controls use the words Add, Remove and Quantity, with a whole-shipment hint. Saved history retains original items, and removal blocks stale prepared purchases. Rows are inert during a slow save so late edits cannot be mistaken for saved changes.

The existing 33 packing browser checks and 26 new management checks passed, including empty catalogs, invalid-draft removal, Undo, Cancel, locking privacy, slow saves and visible actions at 320/390/768/1440 px. Two new backend removal regressions bring the automated suite to 313 passing tests.

## Direct website quote entry (1.5.2)

All four carrier service/price fields are immediately editable. Staff can fill the package, enter a fresh carrier total and select it without clicking Compare. Selection still requires the complete current package, international customs confirmation, an unexpired positive USD quote and explicit all-box coverage for groups. Package changes clear old quotes; editing a service cannot revive an expired price. The optional Compare button still validates details and scrolls to the carrier section. Helper preparation and its fingerprint checks are retained.

The 24-check isolated direct-entry browser flow passed at 320, 390, 768 and 1440 px, including zero package-form submissions. The full 311 automated tests were rerun.

## UI consistency update (1.5.1)

Rate mode no longer changes page or dialog typography. Shared screen styles set 13 px action buttons, 14 px field text and 12 px labels/supporting text, with 44 px standard action heights. Titles, prices, compact icon controls and printed receipts retain their intentional sizes. Computed styles for 21 elements match across both modes at 320, 390, 768 and 1440 px, with no horizontal page overflow. Manual and automatic rate-selection controls match in font, minimum height, padding and radius. Desktop/mobile screenshots were reviewed; the existing 25-check shipping browser flow passed. The shared stylesheet applies to screen media only. The following feature/browser evidence is the 1.5 baseline; the 311 automated tests were also rerun for 1.5.1.

## Delivered

- Optional packing supplies and labor with quantities, manager-set retail prices and optional private costs. Starter prices are unset. Postage receives the saved markup/handling once; packing is added separately. Catalog changes invalidate stale retail selections without another carrier rate request.
- Saved customer shipment receipts with recipient, Silver ticket, itemized retail packing and each box's tracking number. Store wholesale costs and markup are excluded. Letter/PDF and 4 x 6 layouts use explicit browser printing. Silver remains the official tax/payment record.
- Manager-only encrypted portable backups, daily automatic backups after setup while the local service runs, successful-backup status, encrypted downloads, passphrase-based inspection, staged recovery and preserved previous data. Recovery requires restarting Windows and the manager PIN from the backup. Purchases/printer approval stay disabled until reviewed.
- Optional customer intake, today's open work, search by customer/ticket/tracking, staff references, multi-box linking and complete physical handoff confirmation. API purchase success alone does not establish physical label readiness.
- Prepaid drop-off receiving with unique tracking per box and a store custody receipt. Handoff/custody are staff statements, not independently verified carrier acceptance.
- Local claims/problem notes, case reference, follow-up queue and consented JPEG/PNG evidence; manager-only photo viewing and invoice/refund reconciliation. Entries do not file claims, fetch invoices or issue refunds in Silver/carrier systems.
- Manual stock counts/reorder points, staff display names and reviewed typed/keyboard scale readings for Box 1. Stock is not automatically decremented; initials are not separate authentication; arbitrary scale drivers are not included.

## Verification

**311 automated tests passed**, with zero failed, cancelled or skipped tests. This retains the existing shipping, exact-cent money, credentials, durable storage, purchase/print recovery, reports and multi-box helper suites, and adds packing, customer receipt privacy, portable backup/recovery and strict nested operations snapshot checks.

**171 browser checks passed in this release:** 33 packing, 26 backups, 38 operations, 21 full counter integration and 53 existing shipping/connected/stale-response regression checks. All use isolated memory stores or explicit route fixtures; carrier/printer dependencies cannot buy real postage or print to Windows. Checks cover manager lock/expiry and late responses, catalog concurrency, zero-API website mode, multi-box totals, the saved Silver reference, receipts, handoff, prepaid scanning, claims, stock and next-customer reset. Layout checks cover 320, 390, 768 and 1440 pixels.

The full integration checks two unequal boxes: $30.00 carrier cost plus 20% markup makes $36.00 shipping; a $3.50 box and two $2.00 padding charges produce a final $43.50 before POS tax. One website completion creates one saved job and links the selected intake. Each box keeps its own tracking. Receipt output omits $30.00 carrier cost and $1.20 internal box cost. Starting the next customer clears the previous packing, intake and Silver ticket.

Customer shipment and prepaid custody receipts were rendered as PDFs and inspected as images. Both letter (612 x 792 points) and 4 x 6 (288 x 432 points) render correctly without a modal backdrop or clipped amounts. The two-box examples fit one page. Large receipts may continue onto additional pages. This verifies software layout, not physical Zebra output.

An isolated Windows DPAPI smoke test created, downloaded, inspected, staged and applied an encrypted backup using temporary folders. The previous directory was preserved and the restored purchase-review gate remained set. Temporary QA data was removed; no real store backup settings or recovery phrase were created. Wrong phrases, tampering, unsafe paths, incomplete journals, corrupt configuration, staged-file changes, purchase races and interrupted directory swaps are covered by software tests.

## Reproduction and evidence

Run `npm test`. Evidence: `output/ops-final-node-tests.log`, `output/playwright/{packing,backups,operations,counter-ops}-*`, receipt PDFs and their rendered PNGs. `tests/counter-ops-browser-server.mjs` starts the zero-credential memory fixture on port 4196 for `tests/counter-ops-browser.js`; `receipt-print-browser.js` reuses that synthetic saved record and intercepts `window.print`. Other browser files document their isolated fixture ports. QA fixtures, customer journals, source-repository credentials and browser profiles are excluded from the Windows ZIP.

The Windows package includes the official signed Node runtime, production app/helper files, SHA-256 file manifest, quick start and counter operations guide. A fresh permanent extraction is checked before launcher reuse and local health verification.

## Remaining store acceptance

The owner deferred the signed-in USPS helper trial. Current signed-in pages on each carrier account and live account-price parity still need store acceptance. The helper supports only visible, unambiguous forms/prices; staff submit quotes, review the final all-box cost, then buy and print through the carrier site after confirming Silver payment. No website credentials are stored by ShipSimple.

Physical Zebra ZD421 USB/Bluetooth output, printer queue behavior and any specific scale model remain unverified. Backups need the manager's chosen recovery phrase/folder and an off-PC copy; no automatic backup runs before setup or while the local service/PC is off. A same-PC backup does not protect against losing the PC. Keep the recovery phrase separately and perform a replacement-PC recovery acceptance test before relying on it operationally.
