# ShipSimple Counter 3.6.0 — Add & Remove EasyPost Shipping Services on Prices & Payment

ShipSimple **3.6.0** lets store owners add, hide, or remove EasyPost carrier shipping services directly from the **Prices & Payment** screen so clerks only ever see the exact shipping options the store offers.

## Highlights

1. **Add / Remove Services Directly on the Prices & Payment Screen (`dist/easypost-services-ui.*`, `dist/easypost-services-core.mjs`)**
   - Available in both Automatic EasyPost mode and Carrier Website mode via the **Add / Remove Services** button in the Prices & Payment header.
   - Pre-populated with 28 built-in EasyPost services across **UPS**, **FedEx**, **USPS**, and **DHL Express**, each with a big 1-tap green/gray ON/OFF toggle plus per-carrier **Hide Carrier / Turn Carrier ON** switches.
2. **Add Custom EasyPost Services & Auto-Discover New Services**
   - Add any additional EasyPost service code or name (e.g., `UPS SurePost`, `FedEx Ground Economy`, `USPS Priority Mail Cubic`) with one-click remove, and automatically discover new services returned by live EasyPost quotes so they can be toggled ON or OFF anytime.
3. **Instant Live Quote Filtering & Service Suggestions (`dist/connected.mjs`, `lib/easypost-services.mjs`)**
   - Live EasyPost quotes immediately re-filter when you save changes (and transparently note how many returned rates are hidden by store rules).
   - Manual carrier cards automatically hide disabled carriers and provide enabled EasyPost service suggestions via `<datalist>` dropdowns.
   - Persists atomically in `<dataDir>-Visuals/easypost-services.json` (`GET /api/easypost-services` readable by counter staff; `POST /api/easypost-services` Owner PIN + CSRF protected, with seamless auto-return unlock).
