# ShipSimple 2.53.0 — Validation Report

- **Release:** `2.53.0`
- **Build type:** Preliminary local Windows release build (`windows/ShipSimple.exe` recompiled for `2.53.0`)
- **Runtime:** Bundled OpenJS Foundation signed `runtime/node.exe` (`v24.22.1`), zero external npm dependencies

## Automated Verification Summary
- **Capstone 2.53.0 Suite (`tests/capstone-253.test.mjs`):** 3/3 passed
  - NMFC density freight class lookup across tiers (`Class 50–400`), ISPM-15 export crate material/labor/accessorial/markup pricing, and oversize/overweight warnings
  - Exact integer-cent cash drawer denomination counter (`$100`–`1¢`), balanced/over/short variance checks, and net safe-deposit calculation
  - Balanced, offline-CSP-safe, and print-isolated CSS verification for Freight/Crating and Z-Report dialogs
- **Full Cumulative Feature Regression Suites (`2.46.0` through `2.52.0`):** 29/29 passed (**32/32 total**)
- **Deployment Preflight (`scripts/release/preflight-check.mjs`):** Verified version alignment, OpenJS `runtime/node.exe` Authenticode signature, release-content policy, full production `.mjs` syntax check, and packaged `SHA256SUMS.txt` integrity.
