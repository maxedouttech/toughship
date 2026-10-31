# ShipSimple 2.20.0 validation

The final combined suite passed **1655/1655 Node tests** and **492/492 browser assertions**, with no skipped Node tests. Browser evidence separates **482 actual workflow assertions** and **10 controlled boundary assertions**. Relevant captured source hashes match the final 2.20 source.

## Equipment wording and guided checks

The redesigned **Printers & equipment** flow passed **139 actual assertions plus 4 controlled checks**, covering **60 screen states** across three widths, light/dark themes and standard/large text. It presents four clear choices and one focused check at a time rather than a technical checklist.

The scanner preserves leading zeros, handles Enter without adding a sale item, enables confirmation only after input, and clears a failed attempt. Receipt confirmation is disabled before a print attempt and again after No receipt came out. Staff must confirm actual paper; cancelling a print window never records success automatically. Drawer instructions remain manual and do not submit an opening cash count. Cashier versus supervisor/owner links reflect their permissions. Zebra choice and setup belong to the current register.

The four controlled checks identify an intercepted print window, actual print-media CSS isolation, a synthetic station-identity switch and a controlled sign-out. These do not claim physical printer, cable, scanner or drawer acceptance. Normal equipment navigation never contacts a carrier or operates a device. The exact unrelated $5 saved cart, store and financial records remained unchanged. All 60 screen states had no observed clipping or contrast findings; Back to counter stayed reachable.

## Feature and draft gaps

- **Customers and invoices: 38 actual browser assertions.** Changed customer, invoice and service-calculator forms prompt before leaving. Keep editing preserves fields; explicit discard leaves without saving. Lock/switch uses the personal PIN gate, restores ordinary fields with fresh pricing and excludes owner price forms. A nested customer-service checkout resumes Register alone after a switch, then Back to customer account restores the original saved pending service. One explicitly requested $1 unpaid cart is created in the test; all original carts and committed sales, stock and cash stay unchanged. Twelve layout combinations pass.
- **Prepaid drop-offs: 30 actual assertions plus 1 controlled held-save boundary.** Close, Escape and Cancel guard unsaved intake fields. Switching and locking preserve the exact two-box draft. Save marks the dialog busy and blocks manual employee changes while that action finishes. Receiver/editor attribution remains correct. An explicit discard does not save anything, and resume never replays a save. Twelve display combinations pass, including narrow header word fit. The obsolete free-text initials editor is hidden when real employee PINs are enabled; older history remains intact.
- **Practice: 16 actual browser assertions and 7 Node tests.** Practice now has one isolated Practice employee and public practice PIN. The browser uses the real required sign-in screen, rejects an incorrect PIN, then completes a sample two-box quote, pretend cash receipt with the correct employee and both sample PDF labels. Lock/unlock and Close practice work. The original store remains unchanged and both main test/practice ports close. Five existing tests were retained with legitimate sample sign-in, and two new tests verify identity, isolated reset and owner-PIN non-bypass. No real carrier, email or printer is connected.

Register return navigation is limited to the matching source context. It resumes a retained Returns, Customers or Mailboxes task only after authentication, when the same context still applies and no other dialog is open. It does not collect payment, alter an invoice or purchase a label.

## Whole-app regression

The current broad tools sweep passed **102 actual assertions** across 18 tool workspaces in desktop and dark, large-text narrow layouts. All settings groups, owner search and the renamed equipment task remain reachable, including the familiar search word devices. Customer tools, reports, labels, device/setup views, staff, backups, bookkeeping and Help/practice explanation paths have labelled controls, reachable exits and no observed contrast or horizontal-overflow findings. Financial/business hashes remain unchanged.

The daily shipping/Register/layout regression passed **104 actual plus 3 controlled assertions**, with all five paid receipts naming the authenticated employee. Retail handoff passed **27 actual plus 2 controlled assertions**, including incorrect PIN, lock/switch, exact cart movement, independent drawers, one stock deduction, lost payment reply and competing last-item purchases. Counter navigation, Help and explicit time-clock actions passed **26 actual assertions**. These checks retain the existing payment, price, tax, stock, carrier and printer guards.

## Remaining gaps are explicit

Card processing, automatic drawer opening, automatic scale readings, live carrier/account acceptance and retailer QR-network approval are not represented as completed integrations. Receipts still use the normal print window. Backup scheduling requires the app running and a separate-drive/recovery procedure. The older manual Packing stock shelf ledger is not automatically reduced by packing fees. Unsubmitted form entries remain in their current browser window; only saved unpaid register sales move through the shared store.

These distinctions are documented in the feature guide and the relevant screens. No physical equipment or live-account acceptance was performed in this pass.

## Evidence and Windows release gates

Final evidence includes `output/final-2.20.0-node-tests-bundled.log` and these files under `output/playwright/`:

- `device220-equipment-frozen-summary.json`
- `device220-owner-release-summary.json`
- `device220-daily-final-summary.json`
- `device220-retail-mail-final-summary.json`
- `release-2.20.0-tools-summary.json`
- `release-2.20.0-daily-summary.json`
- `device220-retail-regression-summary.json`
- `device220-counter-regression-summary.json`

`output/release-2.20.0-counts.json` and individual labelled assertion files retain the exact totals. Every fixture closed only its owned browser, process and ephemeral ports. External requests, real email, native networking and physical printing were blocked or explicitly simulated.

The Windows gates require **628 production files plus its checksum manifest**, exact archive SHA-256/bytes, independent path/payload allowlists, source parity and a valid signed OpenJS Node v24.22.1 runtime. The extracted release must pass **76 runtime smoke assertions** and **364 extracted-module tests**. The latter include all seven Practice tests; a runtime preloader verifies actual extracted Node, Practice exports and package-relative server/API imports. No tests, credentials, browser profiles, protected store records or private output belong in the staff ZIP.

The guarded updater preserves the current store through fresh public metadata, a private owner-only snapshot and exact encrypted-file byte comparisons. It never bypasses employee PINs or closes a financial shift. Existing saved carts, employee setup and the drawer shift stay unchanged. Purchase/recovery holds, unfinished paid shipping and active shared-hub updates keep their existing review requirements. Previous installed releases remain available.
