# ShipSimple 2.45.0 validation report

Targeted automated verification across all modified and new modules using the bundled signed Windows Node 24.22.1 runtime (`runtime/node.exe`):

- **Syntax checks:** All modified and new backend/frontend `.mjs` files passed `runtime/node.exe --check`.
- **New feature & fix tests:** `tests/audit-fixes-and-features.test.mjs` and `tests/phase3-features.test.mjs` — 13/13 passed.
- **Regression suites:**
  - Phases 1–2 affected suites (80 test files across shipping, register, security, staff, mail services, customer accounts, operations, notifications, carriers, store network): 792/792 passed.
  - Phase 3 affected suites (19 test files across accounting export, reader parity, cost evidence, retail reports, counter utilities, staff permissions, register, and customer accounts): 222/222 passed.

Live carrier accounts, physical Zebra printers, scales, and Stripe/Square Terminal hardware require separate store-level acceptance.
