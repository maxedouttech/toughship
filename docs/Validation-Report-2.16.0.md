# ShipSimple 2.16.0 validation report

The final combined suite passed **1632/1632 Node tests** and **2499/2499 browser assertions**. Browser counts comprise 2479 actual app assertions and 20 explicitly controlled assertions. No earlier release counts are carried forward. Repeated gate checks in the additional 620px run are excluded from the combined count; only its four additional layout matrices are counted.

## Employee PINs and saved work

The actual Windows app modules run against disposable memory profiles with the same required-identity policy used by protected Windows stores. Tests enter a real sample PIN through the UI, reject a wrong PIN, switch people, lock, reload and allow the idle deadline to expire. The PIN dialog is visible, keyboard reachable and cannot be dismissed to reach counter work. The employee name remains visible at the top at standard, large and narrow sizes. Sign-in, switch and lock create no time-clock shift or clock action.

A tracked one-dollar cart is created by employee A, preserved through lock and sign-in, then paid through the actual Register UI after switching to B. The same cart produces one paid receipt with B's stable ID and visible name. Stock falls from five to four once. Reopening the paid receipt cannot collect a second payment or deduct more stock. Shipping fields and the unrelated saved Subscription draft remain intact.

Strict initial-setup tests reject anonymous counter writes before employee setup, including after an owner unlock. Owner staff setup remains available. Enabling staff sign-in still requires a named PIN before business work. The policy defaults on for protected stores without changing saved settings, inventing a person or assigning a PIN. Two older protected-data fixtures explicitly opt out of the new policy to continue testing their legacy recovery scenarios; dedicated strict-policy HTTP cases test the production default directly.

Twenty-two new attribution tests cover request-body delays, queued writes, locks, expiry, same-person re-login in the same millisecond, replaced session hooks, source lookup, protected encryption, refunds and portable restore. The final write boundary rechecks the same authenticated identity. Rejected requests leave unpaid carts and stock unchanged. Four new HTTP policy tests verify the protected default and owner setup boundary. Authentication-generation values remain server-only and never enter public staff state or saved receipts.

Returns preserve the original authenticated receiver's ID and name. Later edits and carrier handoff events retain their own identities. Client-entered names cannot impersonate the receiver. The UI, saved record and printed receipt show the employee name. Historical records remain readable without inventing an employee for older manual entries.

## Theme and navigation

The final browser matrix checks 34 tool and settings surfaces across 1366px, 620px and 550px windows in light/dark and standard/large text modes. The PIN and main counter also receive 320px checks. It verifies visible control geometry, accessible names, text contrast, icons, focus and modal navigation. The negative-control checks deliberately inject unreadable text, an unnamed file field, overflow and icon overlap to demonstrate that the checker detects those failures.

More tools uses its original action nodes, two clear task groups and consistent icon/surface styling. Keyboard Escape and outside clicks close it. Closing a menu-launched tool returns focus to the visible menu. Small-screen headings, Close buttons and customer tabs fit. Incoming-package dark surfaces remain readable. The contact CSV field has an accessible label. Keyboard focus keeps the last setup-guide step fully visible inside its scrollable step list.

The ordinary shipping/Register/layout regression retains its original 107 assertions: 104 actual app assertions plus three controlled clipboard/receipt-print boundaries. All five sample paid receipts identify the seeded employee. No old assertion was removed to accommodate the PIN screen. The owner/employee proof adds 36 actual assertions and 11 assertions across two explicitly controlled interrupted/pending-lock scenarios. The full theme/entry and strict-setup summaries retain exact assertion labels and before/after source hashes.

## Labels and named receipts

The refreshed independent label proof uses required staff sign-in and enters a sample PIN through the actual UI. Its 19 app assertions and one controlled browser print boundary cover the existing importer, two ordered label pages and named receiving receipts. The independent zxing-cpp decoder reads both actual imported Code 128 rasters at 812 × 1218 pixels. No physical printer or scanner is used.

Adding the employee name initially pushed a twenty-box 4 × 6 custody receipt onto an orphan third page. The final fix reduces only tracking-row whitespace, retaining the nine-point print font. Fresh PDF checks and visual review verify all six pages: Letter two pages, 4 × 6 two pages and cancelled Letter two pages. Every tracking number appears exactly once; continuation pages repeat store/reference, cancellation marks remain, and the disclaimers fit. Evidence: output/returns-label-proof-pdf-summary.json, output/returns-label-proof-barcode-summary.json and output/playwright/receipt216-*.png.

## Release evidence

Current software evidence: output/release-2.16.0-counts.json, output/validation-2.16.0-software.json and output/final-2.16.0-node-tests-bundled.log. Browser evidence: output/playwright/theme216-final-proof.json, theme216-summary.json, theme216-620-summary.json, theme216-setup-summary.json, staff-entry-final-proof.json, daily-current-summary.json and output/returns-label-proof-browser-summary.json. Final source hashes are compared with current source again before packaging. All owned temporary servers, browser sessions and ports close after testing.

The independent Windows archive audit verifies 620 production files plus the checksum manifest, exact source parity, safe unique paths, no private/test data and the signed OpenJS Node v24.22.1 runtime. The actual extracted runtime runs 76 memory-only checks; 336 tests import the extracted production modules. Definitive results: output/windows-package-2.16.0-independent-audit.json, output/windows-package-2.16.0-memory-smoke.json and output/windows-package-2.16.0-station-tests.json.

The updater verifies the old idle store, preserves its release and protected files, installs only the audited archive and compares every protected byte again. The new business APIs intentionally stay PIN-locked; post-update preservation is verified through exact protected bytes and fresh public metadata instead of bypassing employee access. Installation proof is output/installed-2.16.0-parity.json. Final source/installed parity, clean commit, local health and successful private publication are recorded in output/release-2.16.0-final.json.

## Verification limits

Tests use sample payments, labels, accounts and simulated print boundaries. No live carrier purchase, real customer payment, customer email or physical print occurs during QA. Actual multi-PC Wi-Fi, printers, scanners and card terminals remain store acceptance checks. The usability work is a careful design and browser review, not a timed study with a first-time human operator.
