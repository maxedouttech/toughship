# ShipSimple 2.46.0 Windows release

ShipSimple 2.46.0 adds counter productivity features, back-office compliance tools, and a deployment-readiness pack:

- **Multi-carrier batch drop-off intake:** Under **Returns & drop-offs → Batch drop-off (mixed carriers)**, rapidly scan up to 25 prepaid UPS, FedEx, USPS, and DHL parcels in one pass, save canonical per-carrier custody records, and print one consolidated 80mm thermal or letter customer drop-off receipt.
- **Persistent QuickBooks & Xero account mappings:** Under **Bookkeeper export → QuickBooks & Xero daily journal entries**, customize and save your store's exact QuickBooks account names and Xero account codes once for all future exports.
- **Packing-bench work slip:** Under **Boxes**, click **Print packing slip** to print a 4 × 6 bench ticket showing box dimensions, live DIM weight and oversize warnings, selected packing materials, destination city/ZIP, and a packing checklist.
- **USPS CMRA quarterly compliance roster:** Under **Mailbox ID review dates**, click **Save USPS CMRA quarterly roster (.csv)** to export Form 1583 references, dual-ID expiries, and compliance readiness counts.
- **Customer A/R overdue reminder letters:** Open any unpaid invoice under **Customers & invoices** to copy or print a tiered payment reminder (Upcoming, Friendly 1–30d, Second 31–60d, or Final 61+d notice).
- **Live counter shift KPI bar:** Displays real-time paid sales, open carts, labels awaiting print, open A/R balance, and drawer status with one-click shortcuts.
- **Deployment readiness & commissioning pack:** Includes `scripts/release/preflight-check.mjs`, `scripts/release/build-local-release.ps1`, and `docs/Deployment-Readiness-Checklist.md`.

See the [2.46.0 validation report](Validation-Report-2.46.0.md).
