# Zebra ZD421 setup and safe label printing

ShipSimple sends saved, original carrier ZPL labels to an **installed Windows Zebra ZD421 ZPL queue**. The direct-print path uses **4 × 6 inch stock** and the printer's actual **203 or 300 dpi** resolution. Confirm the roll size and printer configuration before enabling it. The ZD421 is sold with either resolution; they are distinct hardware configurations. [Zebra ZD421 specifications](https://www.zebra.com/us/en/products/printers/desktop/zd400-series/zd421.html).

No physical printer, shipping-label scan or real carrier purchase was exercised during development. These steps are store acceptance checks, not a claim that its printer has already passed.

## Connect and select the printer

Use **USB** for the initial setup. Have the setup person install the official Zebra Windows driver appropriate to the ZD421 and choose its **ZPL** queue. The app needs no administrator access, but installing a printer driver may require the store's IT permissions. Follow Zebra's driver and media setup instructions. [Official ZD421 support and downloads](https://www.zebra.com/us/en/support-downloads/printers/desktop/zd421.html).

In local **Store setup**, refresh the installed printer list and select the ZD421 queue. ShipSimple checks the model, ZPL driver and explicitly reported resolution. An unknown or conflicting resolution is blocked; choose the correct ZDesigner ZPL driver and verify the physical printer rather than guessing. A PDF, OneNote, office printer or generic text queue cannot receive a carrier ZPL job through this path.

Bluetooth is usable only if the actual model has printing-capable Bluetooth and Windows exposes an installed, working ZPL printer queue. **Bluetooth Low Energy visibility alone is not proof of print connectivity.** Zebra uses BLE for mobile setup features, and full wireless connectivity depends on the printer's configuration. ShipSimple does not pair devices or send labels directly to a Bluetooth address. [Zebra connectivity features](https://docs.zebra.com/us/en/printers/desktop/zd421-and-zd621-desktop-printers-user-guide/introduction/common-desktop-printer-features.html), [Zebra Bluetooth setup](https://docs.zebra.com/us/en/printers/desktop/zd421-and-zd621-desktop-printers-user-guide/setup-for-windows/configuring-the-printer-using-bluetooth.html).

## Inspect one non-postage test label

Load and calibrate the actual **4 × 6 inch** stock according to the printer guide. In manager printer setup, explicitly request one test label. It says **TEST ONLY - NOT POSTAGE** and does not create a carrier shipment or charge.

Check the physical output: one correctly sized label, a complete border, readable text, correct orientation, and no clipping, blank feed or drift. The application reports only that Windows accepted a job; it cannot inspect the paper. Confirm the latest test only after checking it at the printer. A manager can then enable the carriers whose shipping accounts and label output have also passed acceptance.

If the printer or resolution changes, repeat the test. Do not scale or edit the carrier barcode to compensate for the wrong resolution. Actual carrier labels also need their complete contents and barcodes inspected and scanned before the connection is approved for counter use. The test pattern is not carrier label certification.

## Carrier-specific gates

- **FedEx:** the adapter requests original 4 × 6 ZPL at the configured 203 or 300 dpi. The merchant must have approved Ship API access and complete any applicable carrier label approval.
- **UPS:** this integration enables direct ZPL purchases at **203 dpi only**. It blocks 300 dpi rather than resizing the label. Use the carrier's approved workflow for a 300 dpi printer until an appropriate integration is validated.
- **USPS:** the adapter selects the corresponding ZPL203DPI or ZPL300DPI format with 4 × 6 stock. Approved Labels and Payments access and the correct EPS/business identifiers are required in addition to rate access.
- **DHL Express:** its compact template is **A6, approximately 105 × 148 mm**, which differs from 4 × 6 inches. Original ZPL remains unchanged. A separate manager gate must remain disabled until DHL's accepted output has been physically validated on the actual stock/printer, including every barcode and edge. A software test cannot establish fit; use MyDHL's approved label workflow if it does not fit.

See [FedEx/UPS shipping notes](fedex-ups-shipping.md) and [DHL/USPS shipping notes](dhl-usps-shipping.md) for adapter details and carrier specifications.

## Paid order and printing workflow

Prepare the shipment from a fresh automatic quote. Review the full recipient address/contact, selected service and any itemized customs declaration before payment. Copy the displayed price to the store's shipping item in Silver and collect payment there. ShipSimple cannot verify Silver's sale; staff must explicitly confirm the exact paid amount and can record its receipt/reference.

Only that confirmation enables the carrier purchase. A successful carrier response is saved to the encrypted shipment journal before the original ZPL is sent to Windows. Carrier billing is a real, separate account transaction. A manager must enable the production shipping connection first; sandbox rates cannot be sold.

**Queued means accepted by the Windows spooler, not physically printed.** Check the physical label before attaching it to the package. Print and inspect all required customs/invoice PDFs separately using a suitable paper printer, then confirm the label and documents in the app. Save any downloaded PDFs privately; browser downloads and Windows spool files have their own Windows access controls.

The local helper uses the documented Windows RAW printing sequence, including Unicode printer names, pointer-sized handles, `StartDocPrinter`, `WritePrinter`, and completion calls. Carrier bytes are passed through a bounded private pipe; the app does not rewrite barcode data or send arbitrary browser-provided printer commands. [Microsoft's RAW printing sequence](https://learn.microsoft.com/en-us/windows/win32/printdocs/sending-data-directly-to-a-printer).

## If paper does not come out

Open the saved shipment from history. Check its tracking number, the physical printer and **Windows Settings → Bluetooth & devices → Printers & scanners → the selected ZD421 → print queue**. Check for a paused/offline queue, missing media, ribbon requirements for the actual model, or an existing pending job. Resolve the printer problem before requesting another copy.

Use the saved shipment's **Reprint** action only after confirming that you checked the queue and label. If the original job is still pending, let it finish or cancel that pending job first; do not queue a second copy while it may still print. A reprint sends the already saved carrier label; it does **not** buy postage again. If part of a multi-segment carrier label printed, inspect the whole output before deciding what needs another copy.

A timeout, interrupted helper or crash after printing began can leave the outcome uncertain. ShipSimple does not automatically retry. Printing an extra copy of the same tracking label does not authorize using that tracking number on another parcel.

If **purchase** status is uncertain, stop and ask the manager to check the carrier account by saved job reference/tracking before creating anything else. A payment or label may already exist. Do not create a new shipment to solve a printer problem. Manager void/refund requests are separate and do not guarantee a refund; DHL cancellation may require MyDHL or carrier support.

## Saved records

Prepared jobs, purchase recovery information, tracking, original labels and documents are encrypted for the current Windows user under `%LOCALAPPDATA%\ShipSimple\shipments`. History summaries omit recipient addresses and label payloads. There is no automatic record deletion. Keep the encrypted index and record files together when backing them up; deleting an unresolved record is not recovery.

A quote is durably reserved before its job is written. Purchasing/printing states are saved before external actions. Corrupt or interrupted records fail closed and require review instead of enabling a repeat purchase. Each encrypted record and the index are bounded to 8 MiB; unexpectedly large carrier artifacts may require carrier-account reconciliation and an IT review. Do not discard originals or assume that a save error means no carrier charge occurred.
