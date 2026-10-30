# ShipSimple 2.14.1 validation report

The final combined suite passed **1581/1581 Node tests** and **374/374 browser assertions**. Browser checks comprise 364 actual app assertions and 10 explicitly controlled browser clipboard/receipt-print assertions. No earlier release counts are carried forward.

Current browser cohorts: illustrated setup 88; returns 134 plus 6 controlled; focused returns entry/correction review 22; shipping/register/layout 104 plus 3 controlled; independent labels/receipts 16 plus 1 controlled. Source hashes remained unchanged during each final cohort, and were compared again with the release source.

Evidence: `output/final-2.14.1-node-tests-bundled.log`, `output/playwright/setup-guide-browser-summary.json`, `output/playwright/returns-browser-summary.json`, `output/playwright/returns-review-browser-summary.json`, `output/playwright/daily-current-summary.json` and `output/returns-label-proof-browser-summary.json`. Digital label/receipt proof is in `output/returns-label-proof-barcode-summary.json` and `output/returns-label-proof-pdf-summary.json`. A separate 20-test retail-report run verifies the corrected structured privacy assertions.

## Full returns journey

Disposable memory profiles exercise the actual Windows app modules and API with two canonical register identities. The workflow imports a two-page sample PDF and a sample PNG, reviews the rendered pages, explicitly queues them to each register's simulated Zebra, returns to the preserved parcel list, receives multiple boxes, prints a custody receipt, searches shared history and records the exact counted carrier handoff. Staff initials and notes remain available. Cancellation requires an explicit check and creates no postage cancellation or retailer refund.

The tests cover unsupported QR data, ambiguous carrier formats, duplicate boxes within a group and across registers, incorrect pickup counts, retries after a saved reply was lost, safe editing, PIN/staff restrictions, recovery holds and late responses after sign-out. QR instruction pages create no intake or label. A simple-field review checks adjacent errors, accessibility links, visible focus below the sticky header, exact draft focus restoration and stable Add box geometry.

## Label and receipt proof

Three additional station-print tests use the real shared print queue and paired print agent with simulated native printers. Two pages stay in order and route only to the selected register. Lost acknowledgments do not spool duplicates. An uncertain second page cannot automatically retry. Reprints keep the explicit queue-review requirement.

Two original sample labels contain Code 128 tracking barcodes and a prominent sample/not-valid-for-shipping notice. The actual browser importer renders them at 812 × 1218 pixels for 203 dpi, 4 × 6 output. The independent zxing-cpp decoder reads both rendered raster barcodes in their original order. This is digital raster verification; it does not establish physical scanner or printer acceptance.

Actual browser PDF output checks a 20-box return on Letter and 4 × 6 paper. Every tracking number appears exactly once. Continuation tracking pages repeat the store and reference; cancelled copies repeat their cancellation mark. The sample customer, long store name and disclaimers stay inside the page. Print views are checked from dark/large-text counter mode. Controlled browser print boundaries are counted separately from app assertions.

## Regression and release gates

The current setup-guide and daily shipping/register/layout cohorts are rerun against this source. Financial-report privacy assertions were corrected to inspect cost fields directly, avoiding a false failure when a random record ID happened to contain the digits of a sample cost. No financial-report product behavior was changed.

The release process independently audits 604 production files plus the checksum manifest, source byte parity, archive paths, absence of private/development data and the signed OpenJS Node v24.22.1 runtime. It runs 76 extracted-runtime checks and 285 tests against actual extracted production modules. Synthetic test helper imports are also rebound to the extraction.

The definitive archive and extracted results are recorded in `output/windows-package-2.14.1-independent-audit.json`, `output/windows-package-2.14.1-memory-smoke.json` and `output/windows-package-2.14.1-station-tests.json`. The guarded updater preserves the previous release and refuses changed active work. Its protected-record and saved-cart comparison is in `output/installed-2.14.1-parity.json`. `output/release-2.14.1-final.json` is produced only after final local health, source parity, clean commit and private publication checks pass.

## Limits

No live carrier or retailer account, partner QR redemption, postage purchase, customer email, physical print or real register payment is used during QA. Temporary servers, browser sessions and sample records are isolated from the actual store. The current store's records are checked by the guarded installer; test cases do not write to them. Physical hardware, card terminals and actual multi-PC Wi-Fi acceptance remain separate store checks.
