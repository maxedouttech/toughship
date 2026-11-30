# ShipSimple 2.49.0 — Validation Report

- **Version:** `2.49.0`
- **Build Type:** Local Windows release candidate (Interactive Practice Mode & Tooltip Coach)
- **Bundled Runtime:** `runtime/node.exe` `v24.22.1` (Valid OpenJS Foundation Authenticode signature)

## Automated Checks Passed

- `runtime/node.exe scripts/release/preflight-check.mjs`: **PASS** (version & docs sync, runtime signature, release file policy, all production `.mjs` syntax checks).
- `tests/practice.test.mjs`, `tests/practice-lessons-e15.test.mjs`, `tests/practice-paired-e15.test.mjs`, `tests/ui-design-pass.test.mjs`, `tests/shipment-hub.test.mjs`: **28/28 PASS** (canonical practice isolation, lesson state transitions, paired TLS practice launches, non-blocking coach CSS verification, Shipment Hub, and WCAG 5-accent contrast checks).
- Release packaging & SHA-256 verification (`scripts/release/build-local-release.ps1`): verified via `SHA256SUMS.txt`.
