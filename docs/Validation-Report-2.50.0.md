# ShipSimple 2.50.0 — Validation Report

- **Release:** `2.50.0`
- **Build type:** Preliminary local Windows release build (native tray launcher compiled locally; code-signing & Inno Setup packaging scripts included and ready for production certificate)
- **Runtime:** Bundled OpenJS Foundation signed `runtime/node.exe` (`v24.22.1`), zero external npm dependencies

## Automated Verification Summary
- **Production-Readiness 2.50.0 Suite (`tests/production-readiness-250.test.mjs`):** 5/5 passed
  - Native Windows tray binary (`windows/ShipSimple.exe`) compiled PE verification + `--check` smoke test, `ShipSimple.iss`, and `sign-windows-release.ps1` validation
  - USB & cloud backup target discovery, dedicated entry matching, and safe retention pruning preserving protected & unrelated files
  - Shipment Hub live tracking summaries, exception filtering, and End-of-Day Carrier Handover Manifest grouping
  - Drop-Off Commission Reconciliation calculations, custom per-package payout rates, and formula-safe CSV export
  - Customer Address Confirmation & Signature Display strict `connect-src 'none'` CSP and balanced CSS verification
- **Encrypted Backup Security Suite (`tests/backups.test.mjs`):** 18/18 passed (AES-256-GCM encryption, tamper rejection, directory swap crash recovery, v2 compact seals, secondary copy & dedicated folder invariants)
- **Regression Suites (`shipment-hub.test.mjs`, `ui-design-pass.test.mjs`, `practice.test.mjs`, `phase4-features.test.mjs`):** 18/18 passed
- **Deployment Preflight (`scripts/release/preflight-check.mjs`):** Verified version alignment, OpenJS `runtime/node.exe` Authenticode signature, release-content policy, full production `.mjs` syntax check, and packaged `SHA256SUMS.txt` integrity.

## Remaining Real-Store Acceptance
- Production EV / Microsoft Azure Trusted Signing certificate run (`scripts/release/sign-windows-release.ps1`) and Inno Setup 6 (`iscc`) compilation on release build machine
- Physical counter hardware check (Zebra thermal printer, USB scale, barcode scanner, Stripe/Square Terminal, and secondary customer-facing monitor)
