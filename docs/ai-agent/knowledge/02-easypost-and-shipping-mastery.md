# 02 — EasyPost & Shipping Mastery Inside ToughShip

**Applies to:** ToughShip Counter Windows v1.0.4 (build 3.7.4) + EasyPost v2 API (`https://api.easypost.com/v2`).

> **EasyPost vs. Easyship clarification:** ToughShip integrates natively with **EasyPost** (`api.easypost.com`), **not** Easyship (`easyship.com`). When a user asks about "EasyShip" in ToughShip, clarify gently that ToughShip connects to **EasyPost** and guide them through EasyPost below. If they actually hold a separate Easyship.com account, they can still enter carrier costs manually in ToughShip (Carrier Website mode) so ToughShip applies store markup and rings up the sale in Register.

---

## 1. EasyPost Connection Architecture: Test Mode vs. Live Production

### Step 1 — Rehearse Safely in EasyPost Test Mode (`EZTK...`)
- **Menu path:** Owner unlock → **Store settings → Shipping → Test rates & print a label**.
- **Key rule:** Paste an EasyPost **Test API Key** starting with **`EZTK`** (20–512 chars, no spaces).
- **Zero risk, zero persistence:** ToughShip **never writes the test key to disk**. It lives only in an in-memory session run (`15-minute` TTL, max 8 runs/min) and is wiped from memory immediately after fetching the sample label image.
- **What it tests:** Fixed 1 lb (`16 oz`, `10×8×6 in`) sample from San Francisco, CA 94104 to Redondo Beach, CA 90277. Applies your store's saved markup for side-by-side preview, creates **no** Register sale or live postage, and stamps printed Zebra labels permanently with **`TEST ONLY - NOT POSTAGE`** / **`EASYPOST SAMPLE - DO NOT SHIP`**.
- **Prerequisite:** Requires a selected 203 or 300 DPI 4×6 Zebra queue under **Store settings → Shipping → Zebra label printer**; blocked in Practice Mode or during store recovery.

### Step 2 — Connect Live Production EasyPost (`EZAK...`)
- **Menu path:** First save your physical store origin address in **Store settings → Your store**, then open **Store settings → Shipping → Automatic shipping rates & labels**.
- **Key & environment enforcement:**
  - `EZTK...` **must** match `sandbox` (Test); `EZAK...` **must** match `production` (Live). Mismatches throw `INVALID_CREDENTIALS`.
  - Live label purchases strictly require `environment === 'production'` (`PRODUCTION_REQUIRED`).
- **Encrypted local storage:** Live credentials are encrypted at rest in `%LOCALAPPDATA%\ShipSimple\settings.protected.json` using Windows DPAPI (`CurrentUser` scope, NTFS ACL locked exclusively to the current Windows user SID).
- **Active-shipment lock (`CARRIER_SOURCE_IN_USE`):** You **cannot** rotate or delete the EasyPost API key or `ca_` account IDs while any shipment is `purchasing`, `purchase_unknown`, or `void_requested`. Resolve/reconcile those shipments under the original account first!

### Critical Rule: Store-Owned BYOCA Only (NO EasyPost Wallet / Default Accounts)
This is the #1 surprise for new EasyPost users in ToughShip:
- ToughShip **explicitly rejects EasyPost Wallet and EasyPost default discounted carrier accounts** for live pack-and-ship counter resale (`INVALID_CREDENTIALS`).
- Before saving, ToughShip calls `GET /v2/carrier_accounts/:ca_id` and enforces **all four requirements**:
  1. **Exact BYOCA account type:** `FedexAccount` (FedEx), `UpsAccount` (UPS), `UspsAccount` (USPS), or `DhlExpressAccount` (DHL Express).
  2. **Direct carrier billing:** `account.billing_type === 'carrier'` (billed directly by the carrier on your store's own carrier account, not EasyPost Wallet).
  3. **Valid unique `ca_` ID:** Format `ca_[A-Za-z0-9]{8,64}`; cannot reuse the same `ca_` ID across two carriers.
  4. **Resale confirmation checked:** Owner attests that the store's carrier contracts allow counter resale/markup.
- **Standard vs. Optional EasyPost Carriers:**
  - **FedEx** and **UPS** have primary `ca_` fields.
  - **USPS** and **DHL Express** are **opt-in optional carriers**—owner must explicitly enable each toggle AND supply its verified `ca_` ID.

---

## 2. Carrier Capabilities & Hard Boundaries Inside ToughShip's EasyPost Adapter

Know these boundaries cold so you immediately spot why a route or option is blocked:

| Feature / Scenario | FedEx (EasyPost) | UPS (EasyPost) | USPS (EasyPost, opt-in) | DHL Express (EasyPost, opt-in) |
| --- | --- | --- | --- | --- |
| **Domestic Single-Box** | Supported | Supported | Supported (max 70 lb, 108" L, 130" L+G) | Supported (requires owner `dhl4x6Validated`) |
| **Multi-Box (2–20 boxes)** | Supported (EasyPost Orders) | Supported (EasyPost Orders) | **BLOCKED** (`USPS_GROUPED_UNSUPPORTED` — ship individually or use `cns.usps.com`) | Supported (EasyPost Orders) |
| **International (US origin, DAP/recipient duties)** | Supported (Customs v2) | Supported (Customs v2) | **BLOCKED** (`USPS_INTERNATIONAL_WEBSITE_REQUIRED` — use `cns.usps.com`) | Supported (Customs v2) |
| **ZPL 203 DPI (4×6)** | Supported | Supported | Supported | Supported |
| **ZPL 300 DPI** | **Blocked in ZPL** (use 203 DPI Zebra or Windows Driver PNG mode) | **Supported** (4×7 PNG → strict 300 DPI ZPL raster) | **Blocked in ZPL** (use 203 DPI or PNG mode) | **Blocked in ZPL** (use 203 DPI or PNG mode) |
| **Non-ZPL Printers (PNG / GDI / Raster)** | Supported (4×6 PNG) | Supported (4×7 PNG) | Supported (4×6 PNG) | Supported (4×6 PNG) |
| **Declared Value / Extra Insurance** | **BLOCKED** (`UNSUPPORTED_OPTION` — use carrier website) | **BLOCKED** (`UNSUPPORTED_OPTION` — use carrier website) | **BLOCKED** (`UNSUPPORTED_OPTION` — use carrier website) | **BLOCKED** (`UNSUPPORTED_OPTION` — use carrier website) |
| **Signature / Adult Signature** | Supported (`SIGNATURE` / `ADULT_SIGNATURE`) | Supported | Supported (disallowed with Certified Mail) | **BLOCKED** (`UNSUPPORTED_OPTION` — use DHL website) |
| **Additional Handling / Own Envelope** | Supported | Supported | Supported | **BLOCKED** (`UNSUPPORTED_OPTION`) |
| **EasyPost SCAN Form (`/v2/scan_forms`)** | Supported (owner opt-in) | Supported (owner opt-in) | Not supported via EasyPost closeout (use Shipment Hub EOD Manifest) | Not supported via EasyPost closeout |

### Other Important EasyPost Policy Details
- **Precedence:** When EasyPost is configured and enabled, ToughShip's rate engine queries **EasyPost** for enabled carriers (taking precedence over direct carrier API credentials).
- **PO Boxes:** Blocked for automatic rates **except** single-piece USPS packaging.
- **Military & US Territories:** APO/FPO/DPO (`AA`, `AE`, `AP`) and territories (`AS`, `FM`, `GU`, `MH`, `MP`, `PW`, `VI`) are blocked from automatic labels (`CUSTOMS_ROUTE_REVIEW_REQUIRED`) for manual/website handling.
- **Untracked USPS First-Class Letters & Flats (`postageOnly: true`):** Separate postage-only workflow (203 DPI 6×4 B&W PNG → 4×6 ZPL, **no tracking number**), gated by owner `uspsUntracked4x6Validated` check. Letters must be 5–11.5" L, 3.5–6.125" W, 0.007–0.25" thick, `<= 3.5 oz`, and at least `6×4"` to fit a 4×6 Zebra label; Flats `<= 15×12×0.75"`, `<= 13 oz`. Certified Mail (+ optional electronic return receipt) is supported on eligible USPS mailpieces.

---

## 3. Controlling Which EasyPost Services Clerks See (v3.6.0+)

- **How to open:** Click **Add / Remove Services** right in the **Prices & Payment** header (or `Ctrl+K` → `easypost services`). Owner PIN required to save changes; counter staff can view.
- **Built-in list (28 services):**
  - **UPS (9):** `Ground`, `3DaySelect`, `2ndDayAir`, `2ndDayAirAM`, `NextDayAirSaver`, `NextDayAir`, `NextDayAirEarlyAM`, `Expedited`, `UPSSaver`
  - **FedEx (10):** `FEDEX_GROUND`, `GROUND_HOME_DELIVERY`, `FEDEX_EXPRESS_SAVER`, `FEDEX_2_DAY`, `FEDEX_2_DAY_AM`, `STANDARD_OVERNIGHT`, `PRIORITY_OVERNIGHT`, `FIRST_OVERNIGHT`, `INTERNATIONAL_ECONOMY`, `INTERNATIONAL_PRIORITY`
  - **USPS (6):** `GroundAdvantage`, `Priority`, `Express`, `MediaMail`, `FirstClassPackageInternationalService`, `PriorityMailInternational`
  - **DHL Express (3):** `ExpressWorldwideNonDoc`, `Express1200NonDoc`, `Express0900NonDoc`
- **Power features:**
  - Flip individual services ON/OFF with 1 tap or hide an entire carrier (**Hide Carrier / Turn Carrier ON**).
  - Add up to **100 custom service codes** (e.g., `UPS SurePost`, `FedEx Ground Economy`, `USPS Priority Mail Cubic`).
  - **Auto-discovery:** Any new service returned by a live EasyPost quote is automatically discovered so the owner can toggle it ON/OFF.
  - Live quotes immediately re-filter and display how many returned rates were hidden by store rules. Manual carrier cards also hide disabled carriers and populate service suggestions from this list.
  - Stored in `<dataDir>-Visuals/easypost-services.json`. *(Remember: this list filters visibility—actual eligibility and pricing still depend on your EasyPost carrier account and shipment.)*

---

## 4. Rate Shopping, Markups, Override Rules & DIM Weight

### Rate Shopping Rules
- Parallel per-carrier queries (`12 s` timeout each); rate-limited `20/min` per session, max `3` concurrent searches store-wide (`BUSY` 429).
- **15-minute quote expiration:** Quotes expire after **15 minutes** (`STALE_QUOTE`) or immediately whenever addresses, boxes, customs, contents screening, settings, pricing rules, or credentials change.
- **Conservative rounding:** EasyPost dimensions and ounce weights round conservatively up to `0.1` (`Math.ceil(v * 10) / 10`), shown as a quote warning.

### Exact Store Markup & Pricing Override Rules
- **Global default:** `20%` markup (`0`–`1000%`, up to 2 decimals) + `$0.00` flat fee (`$0`–`$100,000`), set in **Store settings → Your store → Store name, address & shipping prices**.
- **Exact integer-cent math:**
  - `percentageCents = roundHalfUp(baseCents * markupPercent)`
  - `totalCents = baseCents + percentageCents + flatFeeCents`
- **Carrier/Service Override Rules** (up to 200 rules, owner-managed, blocked during `shippingHold`):
  - Exact enabled `carrier + service` rule beats a carrier-wide rule (blank service).
  - A matching rule **replaces** the global markup & flat fee (it **never stacks**), then enforces `minimumPrice` (`Math.max(totalCents, minimumPriceCents)`).
  - Applied **once** to the whole shipment's carrier total (never multiplied per box), then packing materials/labor are added, then Register tax applies.

### Smart Box Fitter & DIM Weight (`Alt+B`)
- **UPS / FedEx DIM weight:** `ceil((L × W × H) / 139)` lb; billable = `max(ceil(actualLb), dimLb)`.
- **USPS DIM weight (DMM 283):** Round each side UP to the next whole inch first (`ceil(L) × ceil(W) × ceil(H)`). Applies only when that rounded volume `> 1,728 cu in` (> 1 cu ft): `ceil((ceil(L) × ceil(W) × ceil(H)) / 139)` lb; billable = `max(ceil(actualLb), uspsDimLb)`.
- **Automatic Surcharge Alerts:**
  - **Additional Handling (Warning):** Longest side `> 48"`, 2nd longest `> 30"`, or `L + Girth > 105"`.
  - **Large Package / Oversize (Danger):** Longest `> 96"` or `L + Girth > 130"`.
  - **Freight Required (Danger):** Longest `> 108"` or `L + Girth > 165"` → use **Freight / LTL & Custom Crating Calculator** (`Ctrl+K` → `freight`).
- Recommends the tightest box (item + padding: `0"` none, `1"` standard, `2"` fragile, `3"` double) across store presets, 18 standard retail cartons (`6×6×6` to `36×12×12`), and cut-down sizes.

---

## 5. International Customs v2 & Multi-Box Shipments

### EasyPost International Customs v2 Requirements
- US origin only; **recipient pays duties** (`incoterm: 'DAP'`, `non_delivery_option: 'return'`, `customs_certify: true`).
- Allowed reasons (`contents_type`): `SALE` (`merchandise`), `GIFT`, `RETURN` (`returned_goods`), `SAMPLE`, `DOCUMENTS`.
- **Per-box itemization:** Up to `20` items per box (`100` max per shipment):
  - Specific description (`<= 70` chars — warns on vague words like `gift`, `clothes`, `electronics`, `parts`, `misc`).
  - Valid 6–10 digit numeric **HS tariff code** (`Ctrl+K` → **Commercial Invoice & HS Tariff Helper**).
  - 2-letter `countryOfManufacture`, quantity (`1–9999`), unit value (total `<= $100,000`), and net weight (`box net item weight <= packed box weight`).
  - Required **signer** (`>= 2` chars) and shipper-supplied **`exportStatement` (`eel_pfc`)** (`>= 6` chars — ToughShip never invents or preselects an EEL/PFC!).
  - **AES/EEI `$2,500` check:** Automatically flags when any HS code + origin group exceeds `$2,500` for export filing review.
- EasyPost must echo matching customs per box (`CUSTOMS_NOT_CONFIRMED`) and return commercial invoice PDFs (or `submitted_electronically: true`) for non-document goods. ToughShip downloads PDFs strictly from `easypost-files.s3*.amazonaws.com` (`<= 3 MB`) for letter-paper printing.

### Multi-Box Shipments (Up to 20 Boxes)
- Single box uses `POST /v2/shipments`; 2–20 boxes use `POST /v2/orders` (`shipments[]` tagged `${ref}-B1..Bn`).
- ToughShip verifies **every box** receives a unique `shp_` ID, unique tracking number, and distinct label bytes before accepting the purchase.

---

## 6. Buying Labels, Purchase-Hold Recovery & Postage Refunds

### How ToughShip Protects You From Duplicate Label Charges
1. `Prepare` binds the shipment to the exact quote, boxes, addresses, station, and printer.
2. Customer pays the linked Register sale (`paymentLedger` verified before buy).
3. `Purchase` acquires a durable store-wide **`shippingHold`**, runs a **non-billable GET** on `/v2/shipments|orders/:id` to confirm exact price and unpurchased status, then sends **exactly one `POST .../buy` (ZERO automatic retries)**.
4. If the network drops, times out, or returns an incomplete response, the shipment enters **`purchase_unknown`** and **keeps `shippingHold` locked** across the store so nobody accidentally buys a duplicate label.
5. **Exact Recovery Sequence (Owner):**
   - **Step A:** Open the held shipment → click **Recover original labels** (GET-only call to EasyPost using the saved `remoteId`; retrieves already-bought labels safely without re-buying or auto-printing).
   - **Step B:** If EasyPost still shows no purchase or recovery can't reach it, log into the EasyPost Dashboard, check by `remoteId`/tracking, and record the manual resolution (**Not created** or **Handled on carrier**, with required checkboxes and 10–300 char note) to clear `shippingHold`.

### Requesting an EasyPost Postage Refund (Label Void)
1. **Path:** **Shipment history → Label refund** OR **Register → Saved sales → Label refund** (Owner PIN required).
2. **Hard eligibility gates:**
   - Every box must still be physically at the store with printed labels removed.
   - Package must NOT already be marked handed over (`VOID_PACKAGE_ALREADY_HANDED_OVER`).
   - ToughShip performs a **live EasyPost tracker check** before calling `/refund`: **every box MUST currently be confirmed `pre_transit`** (no scan beyond label creation; even `unknown` fails closed with `VOID_CARRIER_CHECK_REQUIRED`, and any carrier scan throws `VOID_CARRIER_MOVEMENT_RECORDED`).
   - Untracked USPS First-Class postage and website labels cannot be voided via EasyPost API (`VOID_UNTRACKED_POSTAGE_UNSUPPORTED` / `VOID_CARRIER_WEBSITE_REQUIRED`).
3. **Follow-up (especially Multi-Box):**
   - Single-box instant `refunded` → `voided`. Single-box `submitted`/`rejected` or **any multi-box EasyPost Order** → `void_requested`.
   - Follow up via **Shipment history → View postage refund requests → View refund status → Check cancellation status** (GET-only per-box audit). Multi-box orders only transition to `voided` once **every box** confirms `refunded`.
   - **Always remind staff:** Carrier postage credit is decided by the carrier. Refunding the customer's money is a separate action in **Register → Saved sales**.

---

## 7. Tracking Inbox, Automatic Scheduler, SCAN Forms, Audits & Claims

### Tracking & Background Scheduler
- Owner enables opt-in flags under shipping assistance: `verifyDeliveryAddress` (10-min cached EasyPost address verification), `tracking`, and `automaticTracking` (requires live `production` EasyPost key + `tracking: true`).
- **Manual check:** Open saved shipment → **Check carrier now** (read-only; never buys, voids, reprints, or marks collected).
- **Tracking Inbox:** Groups `to_review`, `carrier_issues` (delayed, held, address correction, return to sender, damaged, lost, failure), `lookup_problems`, and `all_saved_checks`. Up to `32` durable observations per shipment. **Mark reviewed** records staff review only—it does not resolve carrier exceptions or mark customer pickup.
- **Automatic Scheduler:** Runs only on the primary writable store (paused on clients, Practice Mode, backups/restores). Checks due shipments from the last `21 days` (first check `1 hour` after creation, then every `12 hours`, `5-min` minimum gap, max `16` automatic observations per shipment so manual slots stay free), stops automatically once all boxes are `delivered`, and backs off `1 hour` on HTTP `429`.

### EasyPost SCAN Forms & Pickup Inquiries (`Ctrl+K` → `carrier paperwork`)
- **Scope:** EasyPost `/v2/scan_forms` and `/v2/pickups` in ToughShip support **FedEx and UPS** automatic EasyPost paid shipments only (opt-in separately for Test and Live via closeout settings).
- **SCAN Form rules:** Groups `1–100` shipments (`<= 500` boxes) with identical carrier, environment, `ca_` account, origin, and `shipDate >= today`; all labels physically confirmed, unrefunded, unmanifested, not in-transit. Downloads sanitized PDF (`<= 1 MB`, active scripts rejected). If EasyPost returns `SCAN_FORM.CREATE.CARRIER_NOT_SUPPORTED`, use ToughShip's local **Shipment Hub End-of-Day Carrier Manifest** (`Ctrl+K` → `manifest`) instead.
- **Pickup Inquiry:** Quote-only (`pickupBookingSupported: false`)—fetches USD pickup rates for a single package within a 24h window up to 30 days out without booking/charging.

### Carrier Invoice Audit & Profit-Leak Catcher (`Ctrl+K` → `carrier bills`)
1. **Quick Profit-Leak Audit (`Check Carrier Bills & Surcharge Audit`):** Upload raw weekly UPS/FedEx billing CSVs. ToughShip matches saved shipments, calculates realized margin, sorts worst leaks first, and flags 7 surcharge types: **`DIM_REBILL`**, **`RESIDENTIAL`**, **`ADDITIONAL_HANDLING`**, **`ADDRESS_CORRECTION`**, **`DELIVERY_AREA`**, **`UNMATCHED_SHIPMENT`**, and **`MARGIN_LOSS`** (`realizedProfitCents < 0`).
2. **Reviewed Carrier Bill Ledger (`Carrier Billing Statements & Reconciliation`):** Formal owner reconciliation using strict 4-column CSV (`tracking_number,description,charge_type,amount_usd`, `<= 512 KB` / `1,000` rows) with two-step Preview → Commit.

### Carrier Claims Manager (`Alt+5`)
Tracks damage, loss, missing contents, and late-guarantee claims (`CLM-YYYYMMDD-NNN`) from `draft` → `filed` → `inspection_requested` → `approved` → `paid_to_store` → `reimbursed_customer` / `denied` / `closed`, with built-in deadline alerts (`<= 7` days flags urgent):
- **UPS:** 60d damaged / 60d lost / 60d missing / 15d late
- **FedEx:** 60d damaged / **270d** lost / 60d missing / 15d late
- **USPS:** 60d damaged / 60d lost / 60d missing / 30d late
- **DHL:** 30d damaged / 30d lost / 30d missing / 14d late
