# ShipSimple Counter 3.5.1 — Grandpa-Simple 1-Tap Notary & Quick Services

ShipSimple **3.5.1** fixes adding Notary, Shredding, Passport Photos, Fax, Scan, and Copies to the Register and makes ringing up everyday counter services genuinely 1-tap simple for anyone at the counter.

## What Changed

1. **Fixed Adding Notary & Shredding to Register (`dist/shredding-scale-ui.mjs`, `dist/counter-utilities-ui.mjs`)**
   - Switched service-charge posting to the canonical `POST /api/register/carts/:id/service` endpoint with fresh `expectedRevision`, `requestId`, and `taxCategory: 'services'`.
   - Automatically opens the Register directly to the updated cart so the added Notary or Shredding line is immediately visible in `"This sale"`, ready for Cash or Card checkout.
   - Upgraded the Notary Logbook & Counter Utilities calculators so clicking **Add Notary to Register** actually adds the charge into the Register cart instead of only copying text.
2. **Big 1-Tap Service Buttons Right Inside Register (`dist/register-ui.mjs`, `dist/catalog-visuals-ui.css`)**
   - Placed 6 unmistakable color-coded quick-service tiles directly inside the Register (**Notary Public \$15.00**, **Passport Photo \$16.99**, **Fax \$2.00**, **Scan to Email \$1.00**, **Copy / Print \$0.25**, and **Shredding / More…**) — always visible without expanding hidden dropdowns.
3. **Redesigned `Notary, Shredding & Quick Services` (`dist/shredding-scale-ui.*`)**
   - Replaced the small dropdown with big 1-tap visual service cards at the top, oversized `−` / `+` quantity buttons for multiple notary signatures, plain-English labels (`Weight (lb)`, `Empty bin weight`), and an impossible-to-miss green **`Add Notary Public ($15.00) to Sale →`** button.
