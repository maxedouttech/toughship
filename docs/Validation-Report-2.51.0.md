# ShipSimple 2.51.0 — Validation Report

- **Release:** `2.51.0`
- **Build type:** Preliminary local Windows release build (native Windows tray launcher `windows/ShipSimple.exe` recompiled for `2.51.0`)
- **Runtime:** Bundled OpenJS Foundation signed `runtime/node.exe` (`v24.22.1`), zero external npm dependencies

## Automated Verification Summary
- **Retail Power Tools 2.51.0 Suite (`tests/retail-power-251.test.mjs`):** 3/3 passed
  - Carrier Claims Manager deadline math, Windows DPAPI encrypted disk persistence, idempotent `requestId`, payout & customer reimbursement KPIs, and formula-safe CSV export
  - Smart Box Fitter UPS/FedEx (`/139`) & USPS (`/166` > 1 cu ft) DIM calculations, Additional Handling surcharge warnings, 3D orientation fitting, and store box preset ranking
  - Customer Quote Sheet customer-only pricing guarantee + balanced, offline-safe, print-isolated CSS checks
- **Regression Suites (`production-readiness-250.test.mjs`, `shipment-hub.test.mjs`, `ui-design-pass.test.mjs`, `practice.test.mjs`, `phase4-features.test.mjs`):** 23/23 passed
- **Deployment Preflight (`scripts/release/preflight-check.mjs`):** Verified version alignment, OpenJS `runtime/node.exe` Authenticode signature, release-content policy, full production `.mjs` syntax check, and packaged `SHA256SUMS.txt` integrity.
