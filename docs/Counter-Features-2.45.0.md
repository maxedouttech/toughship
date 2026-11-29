# ShipSimple 2.45.0 Windows release

ShipSimple 2.45.0 delivers reliability & security hardening plus major pack-and-ship counter and back-office upgrades:

- **Multi-shipment checkout cart:** Combine up to 20 prepared or carrier-website shipments on a single customer receipt via **Add to current open sale (combine shipments)**, with per-shipment removal and independent fulfillment records.
- **QuickBooks & Xero daily journal exports:** Under **Bookkeeper export**, download balanced double-entry journals (Debits = Credits) in **QuickBooks Online (`.csv`)**, **QuickBooks Desktop (`.iif`)**, and **Xero Manual Journal (`.csv`)** formats matching the reviewed snapshot, with optional recorded-cost COGS entries.
- **Encrypted Electronic Notary Public Logbook:** Under **Labels & tools → Shred, notary & pack**, record sequentially numbered, SHA-256 hash-chained notary entries stored with Windows DPAPI encryption (last-4 ID privacy enforcement) with live search and CSV export.
- **Owner Recorded-Cost Gross Margin (COGS) report:** Under **Reports → Other business reports → Gross margin & COGS (owner)**, view recorded-cost gross profit and margin % by item with restocked vs. damaged refund cost handling and CSV export.
- **Customer House-Account A/R Aging:** Under **Customers & invoices → Invoices & balances**, view Current, 1–30, 31–60, 61–90, and 90+ day open receivables.
- **Counter UX & productivity:** Live UPS/FedEx/USPS DIM weight & oversize/freight surcharge warnings in **Boxes**, Quick Cash bill buttons (`$5`–`$100`) and inline cart quantity editing in **Register**, Shredding/Notary/Custom Packing calculators, live mailbox search & carrier barcode auto-detection in **Packages & mailboxes**, Customer Display dark mode & sticky totals, compact 1366×768 header, and ≥44px touch targets.
- **Reliability & security fixes:** Bounded DPAPI decryption queues for >40 shipments, oldest-first quote cache eviction, OAuth2 carrier token caching, Square-linked mailbox billing/forwarding deadlock fix, `MAX_OPERATIONS_BYTES` raised to 16 MiB for claim photos, approval/unlock rate limits, unauthenticated session LRU eviction, and zero-clone register read projections.

See the [2.45.0 validation report](Validation-Report-2.45.0.md).
