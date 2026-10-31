# ShipSimple 2.21.0 validation

The final combined suite passed **1694/1694 Node tests** and **488/488 browser assertions**, with no failed or skipped Node tests. Browser evidence separates **473 actual workflow assertions** and **15 controlled boundary assertions**. Captured relevant source hashes match the final production files.

This release adds linked packing stock, checked extra backup copies, an isolated recovery test and shared receipt-paper formats. Final evidence is recorded in `output/release-2.21.0-final.json`; the staff package contains production files and guides rather than private test fixtures or store data.

## Stock and payment integrity

Tests exercise actual automatic and website shipping payment paths with two boxes, shared item counts, repeated payments and label completion, competing last-stock payments, combined retail and packing usage, failed journal writes, reopened history, inactive/untracked links and owner access ending during a queued save. Original linked supplies are used for explicit refund restocking after setup is changed. Existing unlinked fingerprints and receipts remain compatible. Per-item reports include packing usage without counting the same sale twice in overall totals.

Seventeen new stock tests include moving a two-box sale from one register and employee to another, with separate drawers and one deduction. A real HTTP test confirms that successful packing-price changes publish shared updates and rejected stale saves do not. Two readiness tests distinguish a good main backup from failed extra-copy or recovery attempts without exposing paths or raw errors. Packing setup and counter checks passed 40 actual assertions plus one explicitly controlled second-register price change, including 12 display combinations. Prices load after employee sign-in, refresh for the same employee, and changed selections produce a clear review message.

## Backup and recovery

Disposable encrypted disk stores exercise main backup creation, identical second copies, a disconnected destination, automatic retry, conflicting files, protected paths, owner permission checks and a safe recovery rehearsal. Recovery uses the existing staged restore/apply code inside its own temporary workspace and preserves the active protected files. A successful rehearsal verifies this Windows-account path; it does not prove replacement-PC recovery, a physical USB drive or unattended backups while the app is closed.

Twelve new backup tests and 28 actual browser checks cover these paths, owner access ending during queued/encryption work, drive-root rejection before permission changes, unrelated nonempty folders and readable dark/large layouts. A disconnected extra drive on restart leaves main backups available. Safe recovery removes its own temporary folders and preserves active protected bytes.

## Receipt paper and interface

Receipt renderers and UI support letter, 4 × 6, 80 mm and 58 mm formats. Paper settings are scoped to the local register. Browser checks cover clear setup labels, optional stock links, untouched unpaid carts, reachable Save/Cancel, narrow layouts and printer-test confirmation. Digital PDF/layout checks verify the narrow receipt formats; physical paper, printer margins and Windows driver choices still require a store test. Carrier labels remain separate from receipt formats.

Seven new receipt/scale tests verify format validation, per-register preferences, exact money and strict complete weight parsing. The focused browser cohort passed 60 actual plus seven controlled checks and produced 12 PDF proofs; the 58 mm PDF was visually inspected. The existing guided-equipment regression passed 139 actual plus four controlled checks, including 60 screen states. Scale Enter prepares a review instead of changing a shipment; applying a reading uses the chosen current box and rejects stale removed boxes. No physical device commands were sent.

The broad tools sweep passed 102 actual checks across 18 workspaces. The daily shipping, Register and layout regression passed 104 actual plus three controlled checks; all five saved paid receipts name the authenticated employee. Fixtures closed their own browsers, processes and ephemeral ports. Live accounts, external email and physical devices were excluded or explicitly simulated.

## Release and remaining acceptance

The Windows release is independently checked for exact production contents, checksums, source parity and its signed Node runtime. The guarded installation preserves the current encrypted store bytes, saved carts, required employee sign-in and open drawer shift. Live accounts, card terminals, scales, physical drawers/printers and multiple physical Wi-Fi PCs are not represented as tested by software fixtures. See the [feature guide](Counter-Features-2.21.0.md) for the remaining connection requirements.

Release gates require 633 production files plus the checksum manifest, the valid OpenJS Node v24.22.1 signature, 76 extracted-runtime smoke checks and 403 extracted-module tests. Extracted tests load the actual packaged runtime and production modules, including all new stock, backup, receipt, scale, readiness and shared-price tests. Credentials, store records, browser profiles and test fixtures are excluded from the staff archive. Installer verification uses fresh public metadata and exact encrypted-byte comparisons; it does not bypass employee PINs or read private business APIs.
