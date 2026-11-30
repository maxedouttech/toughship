# ShipSimple 2.52.0 — Validation Report

- **Release:** `2.52.0`
- **Build type:** Preliminary local Windows release build (`windows/ShipSimple.exe` recompiled for `2.52.0`)
- **Runtime:** Bundled OpenJS Foundation signed `runtime/node.exe` (`v24.22.1`), zero external npm dependencies

## Automated Verification Summary
- **Analytics, Customs & Alerts 2.52.0 Suite (`tests/analytics-customs-252.test.mjs`):** 3/3 passed
  - Offline HS tariff code lookup, lithium-battery caution detection, and country de minimis duty summaries
  - Store Analytics net revenue, refunds, average ticket, carrier share percentages, hourly peak tracking, category ranking, and CSV export
  - Age-aware Customer Pickup Alert templates, batch daily hold digest, and balanced/offline-safe/print-isolated CSS checks
- **Regression Suites (`retail-power-251.test.mjs`, `production-readiness-250.test.mjs`, `shipment-hub.test.mjs`, `ui-design-pass.test.mjs`, `practice.test.mjs`, `phase4-features.test.mjs`):** 26/26 passed
- **Deployment Preflight (`scripts/release/preflight-check.mjs`):** Verified version alignment, OpenJS `runtime/node.exe` Authenticode signature, release-content policy, full production `.mjs` syntax check, and packaged `SHA256SUMS.txt` integrity.
