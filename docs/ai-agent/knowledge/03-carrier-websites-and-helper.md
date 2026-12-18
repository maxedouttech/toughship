# 03 — Carrier Websites, Direct APIs, Browser Helper & Packaging Catalog

**Applies to:** ToughShip Counter Windows v1.0.3 (build 3.7.3) and **ToughShip Carrier Helper** Chrome/Edge extension (v0.9.1).

---

## 1. Choosing Between EasyPost, Direct Carrier APIs & Carrier Websites

ToughShip supports three shipping modes. Knowing when to use each saves hours at the counter:

1. **EasyPost (Primary Automatic Path):** One connection for FedEx, UPS, plus opt-in USPS (domestic single-box) and DHL Express. Best for fast rate comparison and ZPL/PNG printing when you have store-owned BYOCA carrier accounts and don't need extra declared value. *(When EasyPost is configured, ToughShip queries EasyPost first.)*
2. **Direct Carrier APIs (Optional fallback when EasyPost is not configured):**
   - **FedEx Direct (`apis.fedex.com`):** OAuth `client_credentials`, `ACCOUNT` USD net rates, synchronous 203 or 300 DPI `ZPLII` (`STOCK_4X6`), upward whole-inch dimension rounding, up to 20 boxes, inline commercial invoice PDF, cancel via `DELETE_ALL_PACKAGES`, declared value up to `$100,000/box`.
   - **UPS Direct (`onlinetools.ups.com`, API `v2409`):** OAuth `client_credentials`, `NegotiatedRateCharges` USD, 203 DPI ZPL / 300 DPI GIF→ZPL / Windows GIF, up to 20 boxes, void via `v2409/void/cancel`. **Routes declared value `>= $999` or AES ITN shipments to UPS website** (high-value control report compliance).
   - **USPS Direct (`apis.usps.com`, v3):** OAuth v3; Prices 3.0 (Ground Advantage, Priority, Express, FCPIS, PMI, PMEI; no GXG/Media/cubic/presort); automatic label purchase requires `CONTRACT` pricing + EPS `accountNumber`, `crid`, `mid`, `manifestMid` (Payments 3.0), 203/300 DPI ZPL. **Not idempotent** (never retry blindly!). Multi-box USPS purchases route to the USPS website; cancel returns `CANCELED` (`voided`) or `DISPUTED` (`refund_pending`).
   - **DHL Express Direct (`express.api.dhl.com/mydhlapi`):** Basic Auth + 9-digit account, `BILLC` USD only, up to 10 days ahead, street line `<= 45` chars, goods protection `II` (no document insurance or explicit signature), ZPL 200/300 DPI uses compact **A6 (`ECOM26_A6_002`, 105×148 mm — NOT exact 4×6")** requiring owner `dhl4x6Validated` confirmation. **NO cancellation API (`VOID_UNSUPPORTED`)** — void directly in MyDHL!
3. **Carrier Websites (Zero API needed, always available):**
   - Required whenever you need: **declared value/extra insurance on EasyPost**, **FASCnet** logins, **multi-box or international USPS**, **APO/FPO/DPO/US territories**, **UPS `>= $999` declared value**, **DHL signatures/additional handling**, or carrier-specific promotions.
   - Store's website logins stay strictly on the carrier websites—ToughShip never asks for or stores carrier website passwords.

### Default Carrier Website Portals
- **FedEx:** `https://www.fascnet.com/index.php` (default; **not readable by Browser Helper** — type carrier cost manually) or `https://www.fedex.com/en-us/online/rating.html` (supported by Browser Helper).
- **UPS:** `https://www.ups.com/us/en/shipping/quote` / `https://wwwapps.ups.com/*` (supported by Browser Helper; primary Guided Buy & Print carrier).
- **USPS:** `https://cns.usps.com/` / `https://cnsb.usps.com/*` (Click-N-Ship, opt-in; supported by Browser Helper).
- **DHL Express:** `https://mydhl.express.dhl/us/en/shipment.html#/rate-and-quote` (opt-in; supported by Browser Helper).

---

## 2. ToughShip Carrier Helper (Chrome / Edge Extension)

### What It Does — And Its Strict Safety Boundaries
- **Manifest V3 (`ToughShip Carrier Helper` v0.9.1):** Copies box dimensions/weight into one open signed-in carrier quote tab and reads back visible USD prices (and purchased tracking confirmations during Guided Buy & Print).
- **Important v1.0.3 Scope Note:** Multi-tab automatic quoting (`COUNTER_PROFILE.automaticQuotes`) is **OFF in v1.0.3**. Use the helper **one recognized carrier tab at a time** (legacy multi-tab controls are tucked under *Older counter connections*).
- **Strict Privacy & Financial Guardrails:**
  - Only accesses `http://127.0.0.1:4173/*` plus opt-in carrier hostnames (`www.fedex.com`, `www.ups.com`, `wwwapps.ups.com`, `cns.usps.com`, `cnsb.usps.com`, `mydhl.express.dhl`). Never requests `<all_urls>`, cookies, passwords, or printers.
  - **Cannot pair** with the demo server (`port 4215`).
  - Quote snapshots **never send customer names, phone numbers, or return-address contact details** to the extension (`10-minute` TTL).
  - Automatically aborts on login, checkout, billing, payment, or purchase URLs or whenever password/credit-card/CVV/OTP inputs are visible.
  - **Never clicks "Buy" or "Purchase"** on a carrier website—staff always confirm and submit purchases once manually.

### Installation & Updates
1. Open Chrome (`chrome://extensions`) or Edge (`edge://extensions`).
2. Turn ON **Developer mode**.
3. Click **Load unpacked** and select the installed `browser-helper` folder (the folder containing `manifest.json`). **Keep that folder in place**—do not delete or move it.
4. Must run in the **exact same Chrome/Edge browser profile** where you open `http://127.0.0.1:4173` and your signed-in carrier tabs.
5. **After any ToughShip update:** Click **Reload** on the ToughShip Carrier Helper card in `chrome://extensions` / `edge://extensions`, then reload the ToughShip counter tab.

### Step-by-Step: One-Tab Quote Helper ("Enter-Once")
1. In ToughShip **Ship**, enter addresses and boxes, then click **Prepare this shipment** (creates a 10-minute snapshot).
   - *Note:* Branded carrier `packagingDetails` are rejected by the helper (`HELPER_PACKAGING_UNSUPPORTED`)—enter those quotes manually.
2. Switch to your signed-in carrier quote tab (`ups.com`, `fedex.com`, `cns.usps.com`, or `mydhl.express.dhl`).
3. Click the **ToughShip Carrier Helper** toolbar icon → **Fill package details**. Verify every filled box field, then click the carrier site's own Quote/Calculate button.
4. Click **Read visible USD prices** in the extension popup.
   - **Strict parser:** Only imports unambiguous USD totals (rejects non-USD currencies, `+$5.00` surcharges, and multi-price ambiguous cards). For multi-box shipment scope, requires explicit whole-shipment wording AND matching box count—never silently pulls Box 1's price.
   - **Multi-box on single-box carrier forms:** Quote Box 1, Box 2, … individually (`box` scope), review matching service & `pricingBasis` (`account` vs. `retail`) in ToughShip, and accept the exact summed total.
5. Return to ToughShip, review the marked-up customer total, and collect payment in **Register**.

### Step-by-Step: Guided Buy & Print (After Register Payment)
1. Customer pays the linked sale in **Register**.
2. On the paid receipt, click the website continuation button (e.g., **Continue UPS website labels**). This creates a durable `website_in_progress` job.
3. Review cost/details and choose shipping mode: **Together** or **Separate** (*USPS multi-box MUST be Separate*).
4. On the carrier's shipping tab, use the helper to fill boxes and **only explicitly labeled** `recipient`, `ship from`/`physical origin`, and `return address` fields (ambiguous bare `"sender"` fields are intentionally left manual so clerk verifies them).
5. Staff submit the purchase **once** on the carrier website.
6. Click **Read purchased label tracking** in the helper (validates completed-purchase wording, rejects voided/cancelled pages, validates carrier tracking regexes: UPS `1Z` + 16 chars, FedEx 12/15/20/22 digits, USPS 20–22/26 digits or `XX999999999XX`, DHL 10 digits) and confirm in ToughShip.
   - **If purchase outcome is uncertain:** Mark uncertain (`purchase_unknown` + `shippingHold`), verify on the carrier site, and resolve—never buy twice!
7. Print carrier labels (and any international customs docs), confirm printed in ToughShip, and click **Finish** (`external_completed`).
   - *Note:* Cancelling a website workflow in ToughShip requires Owner check + note and does **not** void the carrier label or refund the Register sale.

### Browser Helper Troubleshooting
| Symptom | Cause | Exact Fix |
| --- | --- | --- |
| *"Cannot connect to ToughShip counter"* | Zero or >1 counter tabs open, wrong profile, or wrong port | Keep **exactly one** `http://127.0.0.1:4173` counter tab open in the **same Chrome/Edge profile** (kiosk/Monitor 2 tabs are fine; demo port `4215` won't pair). |
| Won't read FASCnet | FASCnet (`fascnet.com`) is unsupported by helper | Get total cost on FASCnet and type it into `Carrier cost before markup ($)` in ToughShip. |
| `HELPER_PACKAGE_EXPIRED` / `HELPER_PACKAGE_CHANGED` | Snapshot expired (`> 10 min`) or boxes edited | Click **Prepare this shipment** again in ToughShip. |
| **Read** button is grayed out | Tab wasn't filled for the current box/shipment first | Click **Fill** in that same carrier tab first, generate quotes, then click **Read**. |
| Stopped working after update | Extension cached old protocol | Click **Reload** on extension in `chrome://extensions` / `edge://extensions`, then refresh `127.0.0.1:4173`. |

---

## 3. Standard Packaging Catalog (100 Published Packages)

ToughShip includes a built-in **Standard Packaging Catalog** (100 US packaging references, immediately available per box without creating presets):
- **Ordinary Store Stock (non-proprietary):** 21 UPS Store standard box sizes, 17 FedEx Office standard sizes + 8 specialty cartons (golf, bike, guitar, TV, laptop), USPS ReadyPost medium carton + small/large bubble mailers. *(Buying a plain box at a UPS/FedEx/USPS retail counter does NOT make it carrier-branded flat-rate packaging!)*
- **Carrier-Supplied Branded Packaging:**
  - **USPS Flat Rate:** Priority Mail & Priority Mail Express Flat Rate envelopes + small, medium (both shapes), and large boxes. Must close within normal folds; plain look-alike boxes do NOT qualify.
  - **USPS Measured Priority/Express Boxes (`PriorityMailBox` / `ExpressMailBox`):** Small/Medium Cube/Large/Side-Loading/Shoe/Dual-Use Tube boxes — **not** Flat Rate! ToughShip sends actual measured outside dimensions & weight and restricts rates strictly to domestic Priority or Express (never Ground Advantage).
  - **FedEx & UPS Carrier Packaging:** FedEx envelopes/boxes/paks/tube (`exclude_fedex_one_rate: true` automatically applied—ToughShip does not infer FedEx One Rate); UPS Express boxes/letter/pak/tube/10 kg/25 kg (never offered for Ground or inferred UPS Simple Rate).
- **Safety behaviors:**
  - Published **inside** dimensions are never used as outside shipping dimensions; envelopes prefill Length & Width and clear Height (placing cursor on Height for packed thickness).
  - Choosing a package **never supplies or overwrites packed weight or contents value**, invalidates previous quotes, and resets prior branded classifications.
  - Adding a new same-size box copies dimensions only—starts as own box with blank weight.

---

## 4. Barcode Formats & Partner QR Code Realities

- **Prepaid Drop-Off Barcode Normalization:** ToughShip strips Code 128 AIM prefixes (`]C0`, `]C1`) and trailing newlines, and automatically extracts the 12-digit FedEx tracking number from 34-digit numeric FDX1D barcodes (`100` prefix, `00` at positions 21–22, tracking at 23–34).
- **Rejected codes (no guesswork fallback):** QR codes, PDF417, retailer URLs, and unrecognized GS1 strings are rejected in the tracking field—use the printed tracking number underneath the barcode or the **A QR code or return code** workflow.
- **Partner-network QR codes (Amazon Hub / UPS / FedEx / Happy Returns / USPS Label Broker):** ToughShip displays guidance for the customer's named network, but **cannot redeem partner-only QR codes** directly—an authorized participating store must scan and process them in that partner's approved terminal/portal, then optionally ring up printing/packing fees in ToughShip Register.
