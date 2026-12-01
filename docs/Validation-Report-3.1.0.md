# ShipSimple 3.1.0 — Validation Report

- **Release:** `3.1.0`
- **Build type:** Local Windows release build (`windows/ShipSimple.exe` compiled for `3.1.0`)
- **Runtime:** Bundled OpenJS Foundation signed `runtime/node.exe` (`v24.22.1`), zero external npm dependencies

## Automated Verification Summary
- **ShipSimple 3.1.0 Suite (`tests/shipsimple-310.test.mjs`):** 5/5 passed
  - 2D PDF417 UPS/FedEx label parsing
  - Carrier Invoice Audit DIM/Residential/AHS/Loss matching + formula-safe CSV
  - Isolated LAN Kiosk HTTP server serving `/kiosk.html` + `/api/kiosk/submit` while strictly returning 404 on store/admin routes
  - Authoritative `POST /api/printer-routing/print-sale` 80mm ESC/POS + RJ-11 drawer kick pulse
  - Split-Tender integer-cent calculation + CSS brace/print checks
- **ShipSimple 3.0.0, Icon Integrity, Print Isolation, DPAPI & Security Suites:** 28/28 passed (**33/33 total**)
- **Deployment Preflight (`scripts/release/preflight-check.mjs`):** Verified `3.1.0` version alignment, OpenJS `runtime/node.exe` signature, release-content policy, production syntax check, and archive `SHA256SUMS.txt` integrity.
