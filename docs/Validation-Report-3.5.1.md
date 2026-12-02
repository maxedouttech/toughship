# ShipSimple 3.5.1 Validation Report

## Automated Test Verification
- **Notary, Quick Services, Visual Catalog, 3.x, Icons, Print, UI & Register Suite (`58/58` passed, `0` failures):**
  - `tests/shipsimple-350.test.mjs` (including `addServiceToRegisterCart` canonical `/api/register/carts/:id/service` verification with `expectedRevision` & `requestId`)
  - `tests/shipsimple-330.test.mjs`
  - `tests/shipsimple-320.test.mjs`
  - `tests/catalog-visuals.test.mjs`
  - `tests/print-and-icons-254.test.mjs`
  - `tests/ui-design-pass.test.mjs`
  - `tests/register.test.mjs`

## Live End-to-End Verification (`1366×768`)
- Verified 1-tap **Notary Public (\$15.00)** inside Register adds directly into `"This sale"` and updates the customer total immediately.
- Verified **Notary, Shredding & Quick Services** (`2 signatures = \$30.00` via big `+` stepper and Shredding by weight) posts cleanly to `/api/register/carts/:id/service`, opens Register onto that exact cart, and shows both lines ready for Cash or Card checkout with **0** console/network errors.
