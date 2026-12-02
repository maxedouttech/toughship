# ShipSimple 3.6.0 Validation Report

## Automated Test Verification
- **EasyPost Services + Full 3.x + Print/Icons + UI + Security + DPAPI Suite (`50/50` passed, `0` failures):**
  - `tests/easypost-services.test.mjs` (3/3 — hiding carriers, hiding specific services by label or EasyPost code, custom & live-discovered services, atomic disk persistence & reload, balanced/offline/print-safe CSS)
  - `tests/shipsimple-350.test.mjs`
  - `tests/catalog-visuals.test.mjs`
  - `tests/shipsimple-330.test.mjs`
  - `tests/shipsimple-320.test.mjs`
  - `tests/shipsimple-310.test.mjs`
  - `tests/shipsimple-300.test.mjs`
  - `tests/print-and-icons-254.test.mjs`
  - `tests/ui-design-pass.test.mjs`
  - `tests/security.test.mjs`
  - `tests/dpapi-session.test.mjs`

## Live API & Persistence Verification
- Verified `GET /api/easypost-services` returns defaults for signed-in staff, `POST /api/easypost-services` rejects locked staff (`401`/`403`), and succeeds after Owner PIN unlock (`482691`) with atomic persistence across reload.
