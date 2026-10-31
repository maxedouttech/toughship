# UPS labels on a 300 DPI Zebra ZD421

Choose the installed ZD421 **ZPL** queue and its actual **300 DPI** resolution. Load 4 × 6 stock, save printer setup, and complete the normal physical printer test. UPS can remain enabled. Each register retains its own printer selection and test approval.

ShipSimple keeps the UPS carrier original and prepares a checked 1200 × 1800-dot black-and-white print image for the 300 DPI queue. It does not relabel 203 DPI ZPL as 300 DPI, inject a fictional UPS resolution option, change the printer's firmware/resolution, redraw the tracking barcode, or purchase replacement postage just to print another copy.

## How each connection works

- Direct UPS Shipping API: the 203 DPI path keeps the original carrier ZPL. The 300 DPI path requests UPS's documented GIF image format and converts the checked image locally to native 300 DPI Zebra graphics.
- EasyPost with the store's own UPS account: the 203 DPI path remains ZPL/4 × 6. For 300 DPI, the requested PNG/4 × 7 format is bound to the quote before rating. The print conversion uses the returned original image; it does not require an account support toggle for 4 × 6 PNG.

The converter accepts only bounded, static, pure black-and-white originals with checked 200, 203 or 300 DPI geometry. Landscape images rotate rigidly. A seventh inch can be omitted only when every pixel in that optional tail is white. Ink in that area, unexpected dimensions, animation, invalid compression, altered originals or conflicting resolution metadata stop automatic printing. No carrier content is silently cropped or stretched to fit an unexpected page shape.

The unchanged original image, its checksum, the derived print checksum and geometry are saved with each box. Reopening records, backup validation and reprints verify this proof. A reprint uses the same saved postage, subject to the existing queue check and confirmation. An old 203 DPI saved label still requires its original tested resolution; choosing 300 DPI does not silently resize old purchased ZPL.

If a provider returns an unsupported image, ShipSimple retains the uncertain purchase hold and available tracking/account reference. Check that original shipment in the carrier account and use its original label download. Do not buy another label to resolve a print-format problem. An unsupported original is not promised as a printable ShipSimple download in this version.

Automatic 300 DPI support in this change applies to UPS. Other EasyPost carrier formats retain their existing 203 DPI requirements. Direct FedEx and other direct integrations keep their own existing supported resolutions and approvals.

## Verification and physical acceptance

Synthetic GIF/PNG fixtures test dimensions, rotation, a completely white optional tail, compressed GIF dictionaries/interlace, PNG checksums, corruption/animation/size rejection, altered print proof, disk reopening and authenticated backup tampering. A two-box counter test uses a real saved local cash receipt and a controlled provider/printer to verify payment-before-buy, one 20% markup, one grouped purchase and two distinct labels. Independent ZXing-C++ decoding reads the same synthetic Code 128 value from both carrier-image fixtures and both derived 300 DPI print bitmaps.

These are digital checks. Print a real UPS sample on the store's Zebra, inspect the entire label and scan its barcode before handing over a package. A Windows queue result does not prove physical output, barcode quality or UPS acceptance.

## Primary references

- [UPS Shipping API schema](https://github.com/UPS-API/api-documentation/blob/main/Shipping.yaml): documented GIF and thermal formats and thermal-stock-size fields; no invented DPI parameter is used.
- [EasyPost label sizes](https://support.easypost.com/hc/en-us/articles/360044915671-Shipping-Label-Sizes): UPS PNG/4 × 7 behavior and the separate support requirement for 4 × 6 PNG.
- [EasyPost shipment options](https://docs.easypost.com/docs/shipments/options): documented label format and size options.
- [Zebra format conversion](https://support.zebra.com/article/000015545): supported resolution-conversion factors do not provide a general 203-to-300 raw-ZPL conversion.
- [GIF89a format specification](https://www.w3.org/Graphics/GIF/spec-gif89a.txt): the local bounded static-image decoder follows this format. GIF is the Graphics Interchange Format service mark of CompuServe Incorporated.
