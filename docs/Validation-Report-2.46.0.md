# ShipSimple 2.46.0 validation report

Automated verification using the bundled signed Windows Node 24.22.1 runtime (`runtime/node.exe`):

- **Deployment preflight (`scripts/release/preflight-check.mjs`):** Verifies version/doc alignment, zero external dependencies, bundled runtime Authenticode signature (`OpenJS Foundation`), `release-content.json` completeness, syntax checks across all production `.mjs` files, and full `SHA256SUMS.txt` verification on the packaged Windows archive.
- **Targeted Node test suites:** Verified all Phase 1–4 new feature/fix tests (`audit-fixes-and-features.test.mjs`, `phase3-features.test.mjs`, `phase4-features.test.mjs`) and affected regression suites (mailbox ID reports, returns/operations, accounting export & reader parity, customer accounts, register).

Physical Zebra printers, USB scales, card terminals, and live carrier accounts require store-level commissioning per `docs/Deployment-Readiness-Checklist.md`.
