# ShipSimple 1.1 validation — October 21, 2026

The Windows software is ready for owner review. **Live carrier-account acceptance and physical Zebra acceptance are still required before customer use.** No real carrier credentials, carrier purchase, customer payment, Windows print job or physical label was used in development verification.

## Verified software behavior

- **142 automated tests passed**, with no skipped tests. These cover exact-cent markup, carrier rate/shipping payloads, production/sandbox separation, secret redaction, local request protection, manager access, fresh quote ownership, payment attestation, encrypted settings and shipment storage, and Windows launch behavior.
- **76 browser checks exercised** the connected/manual counter, race handling, payment gate, domestic purchase, saved-label reprint, page reload/history, itemized international goods, original customs PDF retrieval, physical-output attestation, manager actions, printer setup, and uncertain purchase/print recovery. Layout checks included widths of 320, 390, 768 and 1440 pixels. Test carrier and printer dependencies were isolated, memory-only fakes.
- Windows DPAPI roundtrips passed, including an encrypted shipment record larger than 1 MB. The RAW print interop compiled without invoking its print operation. Actual printer inventory was read without printing; no matching store ZD421 was connected to this development PC.
- The Windows ZIP was extracted to a path containing spaces and an accented character. Its included runtime launched version 1.1.0 successfully; reopening reused the healthy instance. The local release opened with zero carrier connections and purchases disabled. Release file hashes matched the package manifest, QA fixtures were excluded, and the bundled Node executable's Authenticode signature was valid.

## Financial and print recovery checks

Repeated purchase requests cannot buy or print the same saved job again. A purchase is journaled before the carrier request; an uncertain response keeps a durable store-wide purchase hold and exposes the exact carrier reference for account reconciliation. A manager's account check can recover a residual hold while preserving any purchased label.

Purchased labels are saved before printing. A reprint uses the original tracking number and bytes. Queue acceptance is not presented as physical print completion. Partial printing, helper interruption, a crash after printing began, and even two journal failures after queue acceptance require a physical printer/queue check before another copy.

Carrier, store and printer configuration changes are checked again when the purchase hold is committed. Printer acceptance cannot be carried over to a different queue or resurrected by an older settings write. An unsupported DHL void keeps the existing label available and directs staff to the carrier.

## Go-live checks not performed

The business must provide approved production rate and shipping accounts, confirm its pack-and-ship use is permitted, compare actual account prices, and complete any carrier label approval. Silver entry and payment remain manual staff actions; there is no POS payment verification or automatic sale/refund integration.

The manager must confirm the actual stock is **4 × 6 inches**, the ZD421's 203/300 dpi model and Windows ZPL queue, and a successful physical test. Inspect and scan actual carrier labels and print all required customs documents. USB is the initial connection; Bluetooth requires an installed printing-capable Windows queue.

This version supports one ordinary parcel in customer packaging. UPS direct ZPL is limited to 203 dpi and excludes high-value shipments requiring unsupported reports. DHL's A6 template requires separate physical fit acceptance. USPS direct purchases require a matching CONTRACT quote and approved EPS rate-holder authorization; retail/commercial quotes use the carrier website. Zero-value USPS international document shipments and other unsupported options use the official carrier workflow. See the carrier shipping notes for full scope.

## Evidence and reproduction

Run `npm test` for automated checks. Isolated browser fixtures and scripts live under `tests/` and are intentionally excluded from the Windows distribution. Screenshots are in `output/playwright/labels-*.png`. The Windows ZIP includes a staff quick start, carrier notes, Zebra setup guide, this report and a per-file SHA-256 manifest; the accompanying `.sha256` file identifies the ZIP itself.
