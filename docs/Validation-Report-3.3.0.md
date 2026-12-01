# ShipSimple 3.3.0 — Validation Report

- **Release:** `3.3.0`
- **Build type:** Local Windows release build (`windows/ShipSimple.exe` compiled for `3.3.0`)
- **Runtime:** Bundled OpenJS Foundation signed `runtime/node.exe` (`v24.22.1`), zero external npm dependencies

## Automated Verification Summary
- **ShipSimple 3.3.0 Usability Suite (`tests/shipsimple-330.test.mjs`):** 2/2 passed
  - Verified Live Next-Step Counter Coach progression across Steps 1–4 (Address → Weight/Size → Prices → Register)
  - Verified all 6 Plain-English How-Do-I scenarios use valid exported counter icons and Easy Mode CSS stays brace-balanced, offline CSP safe, and hidden in `@media print`
- **Cumulative 3.0–3.2, Icon Integrity, Print Isolation, DPAPI & Security Suites:** 36/36 passed (**38/38 total**)
- **Deployment Preflight (`scripts/release/preflight-check.mjs`):** Verified `3.3.0` version alignment, OpenJS `runtime/node.exe` signature, release-content policy, full production `.mjs` syntax check, and packaged `SHA256SUMS.txt` integrity.
