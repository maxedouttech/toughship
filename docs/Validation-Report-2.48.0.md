# ShipSimple 2.48.0 — Validation Report

- **Version:** `2.48.0`
- **Build Type:** Local Windows release candidate (Shipment Hub unified command center)
- **Bundled Runtime:** `runtime/node.exe` `v24.22.1` (Valid OpenJS Foundation Authenticode signature)

## Automated Checks Passed

- `runtime/node.exe scripts/release/preflight-check.mjs`: **PASS** (version & docs sync, runtime signature, release file policy, all production `.mjs` syntax checks).
- `tests/shipment-hub.test.mjs`: **3/3 PASS** (multi-source aggregation across intakes, saved shipments, mail holds, and unpaid shipping carts; priority sorting; KPI breakdowns; carrier/search/stage filtering; formula-safe CSV export; CSS print & offline CSP verification).
- `tests/ui-design-pass.test.mjs` & `tests/phase4-features.test.mjs`: **PASS**.
- Release packaging & SHA-256 verification (`scripts/release/build-local-release.ps1`): verified via `SHA256SUMS.txt`.
