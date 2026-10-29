# ShipSimple 2.9.4 validation

The final combined suite passed **1434/1434 Node tests** on the signed bundled Node v24.22.1 runtime. Current browser verification is **42/42 browser assertions**. These are current release checks; earlier release totals are not added. No actual customer logo, receipt-printer output, carrier purchase, card payment or cash-drawer opening was used or performed during the isolated checks.

## Optional receipt branding

The owner can choose a PNG or JPG file, check a local preview and explicitly save or remove the receipt logo. File selection does not save or print automatically. The browser normalizes the image into a bounded PNG; the server independently validates the accepted image format, dimensions and payload. Arbitrary image URLs, SVG content and raw markup are not accepted as receipt logos.

The saved branding is part of the protected shared store and encrypted backup/restore path. Both registers obtain the same saved logo from the main store. Changes require owner authorization and a current revision, including a final check within the serialized write. Failed, stale or unauthorized saves must preserve the existing logo.

Register receipt HTML and customer shipment summaries use a strict logo projection. The logo sits above the store name in the supported Letter/PDF and 4 × 6 receipt layouts. It is local image data rather than a remote image request. Receipt rendering does not change committed sale lines, totals, payments, tax, refunds or shipment values. Removing the logo returns to a usable text receipt; existing records do not require a logo.

Carrier shipping labels, retail barcode sticker formats, each register's Zebra selection and counted cash drawers retain their existing behavior. Receipt branding does not trigger a print, purchase, payment, customer contact or inventory change.

## Evidence and physical acceptance

Final machine-readable cohorts, source hashes, Windows archive identity, extracted-package checks and protected-store installation parity are recorded separately under output/. Browser fixtures use invented raster images and isolated memory records on disposable loopback origins. Browser print rendering can be checked without invoking the operating system's print dialog or a physical device.

Before customer use, save the store's real logo, open a receipt and print a sample on the actual receipt printer. Check logo size, centering, contrast, paper margins, complete charge lines and readable totals. Confirm both register print dialogs target the intended local printer. Test any actual narrow receipt stock separately; the current supported receipt layouts are Letter/PDF and 4 × 6 inches. The store's receipt-printer model, automatic drawer control and physical output remain unaccepted until the hardware is identified and tested.

Register print styles explicitly show the paid receipt instead of inheriting the generic hidden-dialog print rule. Print layouts are checked for visible logo and financial details in both supported paper sizes.
