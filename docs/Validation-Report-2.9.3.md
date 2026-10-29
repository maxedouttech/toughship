# ShipSimple 2.9.3 validation

The final combined suite passed **1427/1427 Node tests** on the signed bundled Node v24.22.1 runtime. Current browser verification is **34/34 browser assertions**. These are current release checks; earlier release totals are not added. No actual carrier purchase, card payment, physical sticker batch, printer calibration or cash-drawer opening was performed.

## Retail sticker batches

Saved retail-item previews add a bounded integer quantity from 1 to 100, defaulting to one each time an item is opened. Size preferences remain local to that browser on that PC; a bulk quantity is not persisted. The Print button states the current reviewed quantity. Invalid, fractional and out-of-range quantities must remain blocked.

The server freezes the quantity into the preview's generated ZPL with one `^PQn` batch command. One canonical print request produces one Windows spool action, rather than an API/spool loop for each sticker. Source identity, operator authorization, printer binding, label size, stock confirmation and replay safeguards still apply. A quantity or size change requires a fresh preview and confirmation; it cannot repurpose a consumed preview or alter a saved batch.

The generated sticker retains the exact Code 128 bars and readable barcode number. Leading zeros are preserved. Existing fixed minimum module widths, quiet zones and wider-label fit errors remain in place. The browser preview is approximate and shows the number rather than the actual barcode bars. Raw printer commands are not accepted from the browser.

An uncertain batch result explicitly warns that some or all stickers may already have printed. There is no automatic batch retry. Staff must check the Windows queue and physical output before another deliberate batch. Windows acknowledgement means queued, not proof that all physical copies printed.

Ordinary handling labels remain one copy at 4 × 6 inches. Carrier shipping formats and per-box label behavior remain unchanged. The retail size/quantity path does not modify shipping configuration, sell or deduct stock, take payment or buy postage. Two-register requests continue to use their own approved Zebra and keep counted cash drawers separate.

## Evidence and acceptance

Final machine-readable test cohorts, source hashes, Windows archive identity, extracted-package checks and protected-store installation parity are recorded separately under output/. Isolated fixtures use memory records and simulated Windows-shaped print responses. Browser checks must use disposable origins or a fully intercepted local fixture without access to the installed store, carrier accounts or physical printers.

Before customer use, print and scan a physical sample at each actual Zebra, then verify a deliberately chosen small batch on the actual stock. Check count, feeding, alignment, complete bars and readable number. Test the actual resolution and USB/Bluetooth queue used in the store. Reload 4 × 6 stock before shipping. Automated software checks do not establish physical batch count, barcode readability, printer feeding or live two-PC acceptance. See the [two-register guide](Two-Register-Plan.md) for the remaining store checks.
