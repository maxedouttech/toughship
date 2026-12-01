# ShipSimple 3.0.0 — Validation Report

- **Release:** `3.0.0`
- **Build type:** Local Windows flagship release build (`windows/ShipSimple.exe` compiled for `3.0.0`)
- **Runtime:** Bundled OpenJS Foundation signed `runtime/node.exe` (`v24.22.1`), zero external npm dependencies, native `node:sqlite` WAL support

## Automated Verification Summary
- **ShipSimple 3.0.0 Flagship Suite (`tests/shipsimple-300.test.mjs`):** 5/5 passed
  - Verified Global Scan-Anything barcode classification across UPS, USPS GS1-128, FedEx, DHL, Mailboxes, Receipts, and GS1 UPC/EAN check digits
  - Verified 3.0 Full-Frame Counter Shell workspace mapping and offline/print CSS isolation
  - Verified 3-Printer Auto-Routing normalization, ESC/POS 80mm receipt generation, and RJ-11 Pin 2 / Pin 5 cash drawer kick bytes
  - Verified Pure Offline SVG QR generator and Counter Kiosk Walk-In Queue submit/claim/dismiss lifecycle
  - Verified built-in `node:sqlite` WAL index rebuild, ranked lookups across 5 record kinds, and atomic `VACUUM INTO` snapshot
- **Security, DPAPI, Icon Integrity & Print Regression Suites:** 40/40 passed (**45/45 total**)
- **Deployment Preflight (`scripts/release/preflight-check.mjs`):** Verified `3.0.0` version alignment, OpenJS `runtime/node.exe` Authenticode signature, release-content policy, full production `.mjs` syntax check, and packaged `SHA256SUMS.txt` integrity.
