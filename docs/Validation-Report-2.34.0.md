# ShipSimple 2.34.0 validation report

The UI release checks passed: **2115/2115 Node tests** and **1101/1101 browser assertions**. The browser cohort contains **1049 application assertions and 52 controlled boundary assertions**, across 15 actual-application suites. Each final run is counted once; exploratory and superseded runs are excluded.

This is the first group from the [54-item implementation plan](implementation/Implementation-Plan.md): eight items implemented, three partial foundations and 43 queued. [Software verification](implementation/Software-Verification-2.34.0.json) records the cohort identities. Implementation is separate from live acceptance.

## Scope

Scanner payment intent and queued recovery; address-unit association; supported return barcode normalization; contrast and keyboard access; owner-approved typed pickup signatures; employee and catalog capacity handling; shared search/continuity route classification; current staff documentation; and a tracked release-validation foundation.

Automated tests use isolated synthetic stores, fake providers and printer adapters, with owned temporary ports and protected-data preservation checks. No real customer transaction, carrier purchase, card charge, customer message or physical print is authorized by a software test.

## Verified workflows

- Scanner safety and recovery: 46 checks, including 17 controlled cases. A 100-scan burst saves each accepted scan once, exposes overflow, and stops uncertain work. Cash-field Enter cannot finish payment; focused payment-button keyboard activation still works. Employee changes, offline entry, transfer, closed carts and interrupted resume retain the correct ownership. Empty-sale instructions fit at 1366, 1024, 620 and 320 pixels.
- Favorites: 38 shared-register checks and 62 payment/favorites regression checks. Local favorites remain local; shared prices, mandatory review, current receipts, employee identity and each physical drawer remain authoritative.
- Register and whole-app menus: 153 register checks, 298 menu checks and 37 cash/discount checks. Unfinished sales, current employee, money formatting, reachable exits, narrow layouts and roomier surfaces remain usable.
- Address and return entry: 46 new checks and 41 legacy checks. Same-street suites, changed base addresses, conflicting suggestions, unit-before-ZIP entry, saved recipients, employee changes, delayed replies and reloads are covered. Supported full FedEx/AIM scans retain duplicate protection, two-box custody and receipts; unknown formats and QR codes remain rejected.
- Themes and keyboard pickup: 109 checks. The original screen set plus five palettes in light/dark and normal/large text is measured after theme transitions settle. No automated WCAG A/AA findings remain in these 33 measured states. Owner-approved typed pickup retains consent, identity, paid custody, original package and approval metadata. A real screen-reader check remains separate.
- Capacity: 11 actual-app owner-maintenance checks, plus protected Node coverage at 25,000 audits, near the staff byte limit and at 500 catalog records. Original history, bad-PIN lockout, owner export, independent-cipher restoration and old receipt/refund/stock links are retained. No archival lifecycle is claimed.
- Shared-register Find/imports and other guidance: 86 Find, 40 import, 47 settings/import, 30 guidance and 57 Find/store-trial checks. Saved drafts, latest-data review, leading-zero barcodes, original employee identity and exact-request recovery remain protected.

New coordinator regressions show that successful and rejected protected reads create no mutation intents or snapshots. They retain leadership fencing, cannot obtain external-effect permits, and do not weaken durable saves. Expired authority still stops subsequent work.

## Evidence and package boundaries

The complete Node run uses the bundled runtime and hashes executable sources and the entire test tree before and after. Every counted browser suite is a new execution through the tracked wrapper, binding its runtime, runner/flow/fixture test tree, raw summary and log. Strict counts, preserved unrelated records, closed browsers and owned fixture shutdown are required. A legacy disjoint control cohort is explicitly normalized from its original 37 plus four checks; it is not double counted.

The independent Windows audit enumerates source separately from the ZIP manifest, rejects unsafe or linked paths, compares every payload byte, verifies batch formatting, vendors and the signed OpenJS runtime, and binds the curated documentation policy. The separate protected first-launch/setup suite is not added to the 1101 browser cohort. Exact archive identity, extracted setup result and any guarded installation result are recorded in the final machine-generated release proof, avoiding a self-referential ZIP hash in this document.

## Remaining boundaries

Protected history archival and history-safe catalog retirement are not complete. The current capacity change preserves originals, exposes warnings and permits owner maintenance access; exporting does not release capacity.

Application signing, a fully pinned clean-PC toolchain, coordinated cluster upgrades, stale-client protection and automatic rollback remain separate work. The signed Node runtime does not sign ShipSimple. The generic updater refuses a configured shared/continuity store, snapshots protected bytes before stopping a checked idle standalone process, and preserves the previous release. Dry-run tests alone do not establish an actual installation.

Physical Windows scanners, scales, cash drawers, Zebra/Bixolon printers, actual carrier/resale eligibility, card-provider integration, real LAN/Wi-Fi/failover, screen-reader use and novice task timings still require supervised acceptance. Queued scans and unsubmitted import files remain in the originating window's memory; closing it is not durable draft recovery.
