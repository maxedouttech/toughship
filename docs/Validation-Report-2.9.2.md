# ShipSimple 2.9.2 validation

The final combined suite passed **1413/1413 Node tests** on the signed bundled Node v24.22.1 runtime. Current browser verification is **35/35 browser assertions**. These are current release checks; earlier release totals are not added. No actual carrier purchase, card payment, physical sticker, printer calibration or cash-drawer opening was performed.

## Retail sticker sizes

The change adds 2 × 1, 2¼ × 1¼, 3 × 2 and 4 × 6 inch retail templates at 203 or 300 DPI. Size selection is limited to saved retail-item previews. The ordinary handling-label and carrier shipping paths keep their existing 4 × 6 behavior.

The renderer retains the exact saved barcode, including leading zeros. It uses deliberate Code 128 subset selection with fixed minimum bar modules and reserved quiet zones. A barcode that cannot fit fails with a wider-label instruction; it is not shortened or squeezed below the template's minimum module width. The product name comes from the current bound inventory source. Arbitrary raw printer commands remain unsupported.

Each retail print requires explicit matching-stock confirmation. The request fingerprint includes that confirmation. A size change prepares a new preview and clears the checkbox; opening a sticker or changing its size never prints. A stale or changed inventory source remains blocked by the final authorization/source checks. The opaque generated label bytes retain the existing station/printer binding, exact replay identity and uncertain-print recovery.

The UI offers a simple size selector, an approximate size-shaped preview, an explicit one-sticker action and a reminder to reload 4 × 6 stock before shipping. The selected size is remembered in the browser on that PC; it does not change the shared product or shipping configuration. Register printer configuration and counted cash drawers stay separate.

## Evidence and release acceptance

The final machine-readable test cohorts, source hashes, Windows archive identity, extracted-package results and protected-store installation parity are recorded separately under output/. Isolated fixtures use memory records and simulated Windows-shaped printer responses. Browser verification must use a fresh disposable origin or a fully intercepted local fixture, with no installed-store, carrier or physical-printer access.

Before customer use, load the actual small stock at each Zebra, confirm media width and sensor/calibration settings, print one sticker, inspect its full text and barcode and scan it at the register. Verify both 203/300 DPI only when that exact printer is installed, and reload 4 × 6 stock before shipping. Software tests do not establish physical alignment, feeding, scan reliability or USB/Bluetooth acceptance. Existing two-PC network and live carrier acceptance requirements remain in the [two-register guide](Two-Register-Plan.md).
