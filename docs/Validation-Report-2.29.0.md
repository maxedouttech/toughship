# ShipSimple 2.29.0 validation

This release adds on-screen editing and removal of uploaded inventory rows, an immediate Just imported view, and safe removal/restoration of saved imported products. Saved-item removal stops new sales while retaining receipts, stock history, barcode identity and stock quantities.

The UI release checks passed: **2033/2033 Node tests** and **123/123 browser assertions**. The browser total contains 120 ordinary application checks and three controlled failure/conflict/review-token checks, each counted once. The 44 import-specific assertions cover the complete upload, correction, removal, undo and save flow; 79 assertions cover the existing inventory and daily tools. Earlier exploratory runs and replays are excluded.

The browser walkthrough verified that the imported batch’s Edit and Remove actions are visible without scrolling at a typical desktop size, and that editing one product keeps the rest of the batch ready. Six combinations of window width, theme and text size were checked. Two new tests also exercised a 500-row amendment over actual HTTP and a paired register connection, with oversized requests rejected before forwarding.

Software verification uses disposable local stores and synthetic inventory, employees, sales, carts and mailbox records. It covers invalid-row correction, repeated edits, leading-zero barcodes, existing barcode identity, row removal/undo, renewed approval after editing, post-save changes, interrupted replies, stock/catalog conflicts, owner locking and employee switching. Layout checks include light/dark themes, larger text and narrow windows. No live store records, carrier accounts, payments or physical devices are used as test data.

The edited CSV is revalidated on the server against the original uploaded file and inventory snapshot. Review tokens belong to the signed-in session and rotate after changes. The final save retains the existing owner, CSRF, serialized stock, catalog fingerprint and request replay checks. Local and shared-register routes apply bounded upload sizes.

The Windows package is independently checked against a production file allowlist, source bytes and checksums, Windows paths and batch formatting, the signed bundled runtime, and vendor licenses. Installation preserves the existing protected store and unfinished work. Hardware and live carrier behavior are unchanged by this feature release.
