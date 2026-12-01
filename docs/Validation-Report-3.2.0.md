# ShipSimple 3.2.0 — Validation Report

- **Release:** `3.2.0`
- **Build type:** Local Windows release build (`windows/ShipSimple.exe` compiled for `3.2.0`)
- **Runtime:** Bundled OpenJS Foundation signed `runtime/node.exe` (`v24.22.1`), zero external npm dependencies

## Automated Verification Summary
- **ShipSimple 3.2.0 Suite (`tests/shipsimple-320.test.mjs`):** 3/3 passed
  - Customer Display Rate Cards (deduplication, Best Value/Fastest badges, strict zero wholesale leakage, CSP & CSS checks)
  - USPS CMRA Form 1583 Radar & Monthly Mailbox Renewal Batch (grace-period late fee calculation, formula-safe CSV, expired ID readiness summary)
  - USB Scale Shredding-by-the-Pound (3 volume tiers, bin tare subtraction, minimum charge, Quick Services, CSS isolation)
- **Cumulative 3.1.0, 3.0.0, Icon Integrity, Print Isolation, DPAPI & Security Suites:** 33/33 passed (**36/36 total**)
- **Deployment Preflight (`scripts/release/preflight-check.mjs`):** Verified `3.2.0` version alignment, OpenJS `runtime/node.exe` signature, release-content policy, production syntax check, and packaged `SHA256SUMS.txt` integrity.
