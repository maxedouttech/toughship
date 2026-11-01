# ShipSimple 2.32.0 validation

This release adds local register favorites, unified saved-record search, natural-language settings search, simpler import guidance, employee tips preferences, safe recovery shortcuts and a human-led store-trial guide.

The UI release checks passed: **2065/2065 Node tests** and **684/684 browser assertions** against the final source. The browser cohort contains 670 ordinary application assertions and 14 controlled boundary assertions. It includes favorites and saved-payment recovery (62), the existing register workflow (153), settings search and imports (47), employee guidance (30), Find and the store-trial guide (57), the whole-app menu walkthrough (298), and register discounts/cash regression (37). Counts include each final run once.

The Find workflow opens the exact receipt, second-box shipment/drop-off record, held package, occupied and available mailbox, customer account and saved recipient. It checks partial-source failure and retry, a delayed actual response across employee locking/switching, immediate clearing on a store-connection flag, shared-record changes during recipient details, and five viewport/theme/text variants. The guide opens equipment checks and returns directly to its checklist; owner expiry closes its print action. No trial step is marked complete merely by opening it.

Favorites use current active prices and the whole catalog for barcode lookup. Tests preserve entered cash and the unpaid cart across employee switches and reading unrelated receipts, check a second window finishing that sale, and reconcile an interrupted original payment through reads without a second charge or provider action. Other fixtures retain customer, mailbox, stock, drawer and shipping records. Normal, dark and larger-text screenshots were reviewed.

Unit checks cover the separate search allowance, preserved CSRF/origin checks, formatted phone matching and retained archived accounts, privacy bindings and minimal result projections. The readiness test accepts a physically reviewed 300 DPI UPS-only configuration while retaining the block for unsupported carrier combinations.

Testing uses isolated actual-application fixtures with synthetic staff, customers, stock, receipts, multi-box records, mailboxes and unpaid carts. It distinguishes ordinary application assertions from deliberately controlled failure boundaries. Replayed and exploratory results are not added to final totals.

Checks cover original permission gates, employee switches and locks, stale responses, current catalog values, preserved cash entry, reading the original saved payment, record-opening identity, partial search failure, imports, themes, larger text and narrow windows. Mail searches have a separate read allowance so looking up records cannot exhaust the allowance for receiving or rental actions. Card processing, physical equipment and live carrier accounts are not fabricated by tests.

The Windows download must pass an independent production allowlist, source/checksum comparisons, safe ZIP paths, batch formatting, runtime-signature and vendor-license checks. The exact extracted ZIP is checked with a separate first-launch setup run. Installation preserves encrypted store files, unfinished sales and the drawer state without opening private records or bypassing employee PINs.

The store-trial guide is a worksheet with safe links to existing tools. The release does not claim a completed physical store trial, card-terminal integration, live carrier purchase or customer email. No matching scale, Zebra or Bixolon device names or Windows queues were found during the read-only check on this development PC. Physical checks remain unperformed.
