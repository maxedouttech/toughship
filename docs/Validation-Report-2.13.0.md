# ShipSimple 2.13.0 validation

The final combined suite passed **1531/1531 Node tests** on the signed bundled Node v24.22.1 runtime with concurrency limited to four. The current walkthrough passed **374/374 browser assertions**: 371 actual-app assertions and three explicitly controlled clipboard/print-surface checks. Earlier release counts are not added. Synthetic providers, printers, payments and trusted station identities are used where an operator action requires them.

## Walkthrough scope

The current cohorts walk the actual app in disposable memory stores. They cover shipping and addresses, unequal boxes and quote modes, sample register checkout and recovery, inventory imports and barcode stickers, purchasing, mailboxes and incoming packages, settings navigation, customer/invoice forms, reports, time clock, local device setup, label tools, readiness and backups. Large-text, narrow-window and dark-theme views receive focused layout checks. The register handoff cohort uses three synthetic trusted origins sharing one canonical ledger; it does not establish physical LAN/TLS acceptance.

Coverage is recorded by screen and action in the current output/ evidence. This is a representative operator and owner walkthrough, not a claim that every possible data combination, external carrier page or physical device was exercised. Real carrier accounts, SMTP, card terminals, printers, scanners, drawers and live network setup are not used.

| Current browser cohort | Passing checks |
| --- | ---: |
| Addresses, multi-box shipping, rate modes and payment continuation | 45 |
| Register cash/check entry, fields, receipts and drawer entry | 37 |
| Shipping layout, scroll, fonts, box controls and zoom-equivalent viewport | 25 |
| Three trusted sample registers, unpaid-sale moves and separate drawers | 35 |
| Inventory imports, barcodes and retail stickers | 22 |
| Suppliers, orders and partial delivery counts | 18 |
| Mailbox rent/payment return, receiving, pickup and paperwork | 32 |
| Long purchasing and paperwork forms | 4 |
| Six settings groups and sixteen tools dialogs, desktop and narrow/dark | 90 |
| Customer/invoice, report, label and time-clock actions | 38 |
| Optional hints, dynamic fields, modal placement and geometry | 28 |

The two clipboard-read checks and one receipt print-surface check use explicitly controlled browser APIs. Their exact assertions are separated from the 371 actual-app assertions in the software evidence. Lost-reply/projection tests in the shared-register cohort also identify their injected fault conditions; the canonical transaction service remains real and memory-only.

## Helpful hints and stability

Selected controls receive static accessible descriptions while retaining existing error descriptions. Floating hints are tested for pointer and keyboard use, Escape dismissal, unchanged form geometry, dynamic modal controls, disabled/removed controls, large dark layouts and print exclusion. They perform no payment, stock, carrier or device action and never read input values.

The identified UI fixes retain existing save operations and financial guards. Browser checks cover protected unfinished forms, correct labels after dynamic row changes, stable field focus, narrow tool-tab wrapping and settings search. All synthetic transactions remain in their disposable fixture.

Geometry checks compare font sizes and control heights across rate-source changes and verify that changing source no longer causes the previously observed approximately 243-pixel scroll. Added/copied/removed boxes retain unique error and hint descriptions. A stale retail sticker picture is cleared when a smaller size is rejected. Visual review and a focused contrast scan cover the sixteen tools dialogs in dark mode, including printer notes, preview captions and readiness status text.

## Release and records

Final evidence identifies the signed Windows runtime, source and archive hashes, extracted-package tests and guarded installation. The updater snapshots protected data under a private Windows ACL, preserves the previous release and compares the exact saved carts and all protected bytes after restart. It refuses changed active work. No production store transaction or physical print is part of QA.
