# ShipSimple 2.47.0 — Validation Report

- **Version:** `2.47.0`
- **Build Type:** Local Windows release candidate (Modern UI/UX design pass)
- **Bundled Runtime:** `runtime/node.exe` `v24.22.1` (Valid OpenJS Foundation Authenticode signature)

## Automated Checks Passed

- `runtime/node.exe scripts/release/preflight-check.mjs`: **PASS** (version & docs sync, runtime signature, release file policy, `531/531` production `.mjs` syntax checks).
- `tests/ui-design-pass.test.mjs`: **4/4 PASS** (all 62 geometric icon names verified for exact parity with `HEAD`, offline CSP & `@media print` isolation verified, balanced CSS braces verified, and WCAG contrast >= 7.0:1 text / >= 4.5:1 muted & primary buttons mathematically verified across all 5 store accents in both light and dark modes).
- Regression suites (`tests/phase4-features.test.mjs`, `tests/phase3-features.test.mjs`, `tests/audit-fixes-and-features.test.mjs`, `tests/setup-guide.test.mjs`, `tests/guidance232.test.mjs`): **52/52 PASS**.
- Release packaging & SHA-256 verification (`scripts/release/build-local-release.ps1`): verified via `SHA256SUMS.txt`.
