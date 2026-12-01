# ShipSimple 3.4.0 Validation Report

## Automated Test Verification
- **Catalog Visuals & Full 3.x Launch Suite (`78/78` passed, `0` failures):**
  - `tests/catalog-visuals.test.mjs` (5/5 — icon registry validation, smart defaults, PNG/JPEG/SVG/spoofed-MIME/oversize validation, resolution priority chain, atomic disk persistence & reload, CSS balance/offline/print safety)
  - `tests/shipsimple-330.test.mjs`
  - `tests/shipsimple-320.test.mjs`
  - `tests/shipsimple-310.test.mjs`
  - `tests/shipsimple-300.test.mjs`
  - `tests/print-and-icons-254.test.mjs`
  - `tests/ui-design-pass.test.mjs`
  - `tests/security.test.mjs`
  - `tests/dpapi-session.test.mjs`
  - `tests/register.test.mjs`

## Security & Architecture Checks
- Stored in isolated ancillary sibling `<dataDir>-Visuals/catalog-visuals.json` (zero impact on immutable financial register journal events or strict backup allowlists).
- Strict `GET /api/catalog-visuals` (`counter` read) and `POST /api/catalog-visuals/item` + `/category` (`owner` write + CSRF + rate limit + `256 KiB` body bound).
- Raster-only validation (`image/jpeg`, `image/png`, `image/webp`) with magic-byte verification; blocks SVG/HTML/external URLs; strict `@media screen` CSS isolation keeps all thermal and letter printouts pure white.
