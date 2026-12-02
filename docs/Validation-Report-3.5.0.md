# ShipSimple 3.5.0 Validation Report

## Automated Test Verification
- **Full 3.x + UI + Security + Register Suite (`81/81` passed, `0` failures):**
  - `tests/shipsimple-350.test.mjs` (3/3 — 5-step closing checklist evaluation, Repeat Shipment cloning with tracking/payment stripping, held draft naming, balanced/offline/print-safe CSS & Monitor 2 hazmat/terms markup)
  - `tests/catalog-visuals.test.mjs`
  - `tests/shipsimple-330.test.mjs`
  - `tests/shipsimple-320.test.mjs`
  - `tests/shipsimple-310.test.mjs`
  - `tests/shipsimple-300.test.mjs`
  - `tests/print-and-icons-254.test.mjs`
  - `tests/ui-design-pass.test.mjs`
  - `tests/security.test.mjs`
  - `tests/dpapi-session.test.mjs`
  - `tests/register.test.mjs`

## Operational & Print Safety Checks
- End-of-Day Closing Sign-Off sheet prints pure white with clerk/manager sign-off lines (`@media print` hides interactive controls and dialog backdrop).
- Repeat Shipment strictly strips all prior tracking numbers, label assets, manual quotes, and paid receipt references.
- Monitor 2 Customer Display keeps strict `connect-src 'none'` offline CSP and enforces both hazmat and shipping-terms checkboxes before customer approval.
