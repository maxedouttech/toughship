# ShipSimple 2.14.0 validation report

The final combined suite passed **1575/1575 Node tests** and **294/294 browser assertions**: 288 actual app assertions and 6 explicitly controlled clipboard/receipt-print surface assertions. No prior release's browser counts are included.

## Software evidence

| Check | Current source result |
| --- | --- |
| Illustrated setup guide | 88 passed, zero failures |
| Returns workflow | 96 app checks plus 3 controlled receipt-print checks passed |
| Shipping, register and layout regression | 104 app checks plus 3 controlled clipboard/receipt checks passed |
| Full bundled-runtime Node suite | 1,575 passed, zero failures or skipped tests; concurrency 4 |
| Browser source stability | All three current cohorts recorded unchanged source hashes |
| Browser fixture cleanup | Owned browsers and temporary listeners closed |

The source reports are `output/playwright/setup-guide-browser-summary.json`, `output/playwright/returns-browser-summary.json` and `output/playwright/daily-current-summary.json`. The Node evidence is `output/final-2.14.0-node-tests-bundled.log`. Browser runners record their source hashes and verify that they stayed unchanged during each run.

## Windows release gates

The release process independently audits the archive's 602 production files plus checksum manifest, signed OpenJS Node v24.22.1 runtime, source bytes, allowed paths and absence of private/development data. It runs 76 extracted-runtime checks and 279 tests against the actual extracted modules. The definitive gate results and archive identity are recorded in `output/windows-package-2.14.0-independent-audit.json`, `output/windows-package-2.14.0-memory-smoke.json` and `output/windows-package-2.14.0-station-tests.json`.

The guarded updater refuses changed active work, preserves the prior release and compares protected store files and saved carts before and after restarting. Its definitive result is `output/installed-2.14.0-parity.json`. `output/release-2.14.0-final.json` is produced only after the final installed-source comparison, current local health, clean source commit and private publication checks succeed. These gates do not represent physical hardware or live account acceptance.

## Illustrated setup guide

The current 88 browser checks cover the full guide, safe opening behavior, alternate setup branches, layouts and owner access. They exercise a new blank main PC, an existing store with an unpaid five-dollar Subscription cart, a companion register, blocked recovery, another-PC connection choices, a dropped successful setup response and a partial setup with an existing owner PIN.

The guide opens the actual local settings tasks. Checks verify saved store details and approved tax choices, the existing-websites selection, pending backup readiness, saving for later and resuming protected progress. PIN mismatch, unsaved drafts, stale revisions and owner-access expiry have explicit checks. The interrupted first save is recovered from the actual saved state without creating a second PIN.

Layout checks cover a 1366 × 900 counter window, a 620-pixel dark/large-text view and a 683 × 450 zoom-equivalent view. Eight local SVG illustrations load without remote assets or scripts. Explicit geometry checks cover the navigation heading, content gutter, inherited dialog padding and sticky footer spacing. Screenshots are retained under `output/playwright/`.

All seven browser profiles use disposable in-memory business data. The evidence records zero sales, refunds, till shifts, carrier requests, physical printer operations, network configuration writes and backup actions. The fixture's canonical legacy cart and register hashes remain unchanged. Its temporary browser and seven listeners are closed at completion.

## Returns workflow verification

The returns workspace was tested through physical-label entry, multiple boxes, duplicate and unsupported scans, carrier mismatch, explicit label confirmation, saved custody records, history, handoff continuation and receipt surfaces. Interrupted saves recover the original request. Editing does not carry its existing record ID into a new return. Staff access ending during an in-flight save clears private form details and prevents a late reply from restoring them.

QR instruction screens create no intake, postage purchase, shipping label or refund. Official external links do not establish partner enrollment or account access. FASCnet and RetailShip are not assumed to be interchangeable. The six controlled browser assertions are counted separately from app checks and do not test actual hardware.

## Release and real-world limits

Final software evidence identifies the bundled Windows runtime, current source hashes, archive hash and extracted-package results. The guarded updater must preserve the prior release, refuse changed active work and compare protected records after restart. Do not install against a newly changed sale by bypassing the guard.

No live carrier login, retailer account, partner QR redemption, postage purchase or retailer refund is part of this validation. Customer email delivery, card terminals, actual multi-PC Wi-Fi operation and physical scanner, Zebra and cash-drawer acceptance remain separate store checks. A queued Windows print job is not proof that a readable physical label or receipt printed.
