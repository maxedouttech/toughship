# 04 — Hardware, Thermal Printing, Cash Drawers, Scales & Card Terminals

**Applies to:** ToughShip Counter Windows v1.0.3 (build 3.7.3).
**Golden rule of multi-register equipment:** Printers, cash drawers, USB scales, barcode scanners, and card readers belong strictly to the **local register PC** where they are physically connected. Register 2 never prints to Register 1's printer or pops Register 1's cash drawer.

---

## 1. Label & Receipt Printers (Windows Queue Architecture)

### Critical Connection Fact
- ToughShip **does NOT print over raw TCP port 9100 sockets**. Every printer (USB, Ethernet/LAN, Wi-Fi, Bluetooth) **must be installed as a local Windows 11 print queue** under **Windows Settings → Bluetooth & devices → Printers & scanners**.
- **Blocked virtual queues:** ToughShip rejects Microsoft Print to PDF, XPS, OneNote, Fax, Adobe/Foxit/CutePDF/PDFCreator/Bullzip/PrimoPDF/doPDF/novaPDF/Snagit/Webex, ports `PORTPROMPT:`, `NUL:`, `SHRFAX:`, `FILE:`, and `Generic / Text Only` drivers for label/receipt printing.

### Recognized Shipping / Merchandise Label Printers
| Family | Recognized Models | Typical Protocol / Notes |
| --- | --- | --- |
| **Zebra Desktop** | ZD220, ZD230, ZD410/411 (2" tag only), ZD420, **ZD421** (primary target), ZD500, ZD611 (2"), ZD620, ZD621, GK420d/t, GX420d/t, GX430t, ZP450, ZP500, ZP505, LP/TLP2844, 2844-Z | **ZPL Direct (`zpl`)** via raw Win32 spooler. **Rejects EPL-only drivers**—install Zebra's ZPL driver or a non-EPL Windows driver! |
| **Zebra Industrial / Mobile** | ZT111, ZT220/230/231, ZT410/411/420/421, ZT510, ZT610/620, ZM400, S4M; ZQ320/510/520/521/610/620/630 | `zpl` |
| **Rollo & DYMO** | Rollo X1038, X1040; DYMO LabelWriter 4XL, 5XL (4×6), 450/550 (narrow) | `windows-gdi` (carrier-native 4×6 PNG; DYMO defaults 300 DPI effective) |
| **Brother** | QL series, TD-4 series, RJ mobile, PT series | `windows-gdi` (300 DPI effective except `TD-4410`) |
| **Epson & Star Labels** | Epson ColorWorks (`CW-C*`, `TM-C*`), LabelWorks (`LW-PX*`, `LW-Z*`), hybrid `TM-L90`/`TM-L100`; Star `mC-Label2/3`, `TSP700/743`, `TSP800/847`, `SM-L300` | `windows-gdi`, `star-raster`, or `escpos-raster` *(note: `mC-Label2/3` & `TSP743II` are too narrow for 4×6; `TSP847II` takes up to 112 mm)* |
| **TSC, BIXOLON, Citizen, Honeywell, SATO, MUNBYN & Others** | TSC `DA210/220`, `TE200`, `TC200`, `TDP-247`, Printronix (`tspl` or `windows-gdi`); BIXOLON `XD3/XD5/SLP/SPP-L`; Citizen `CL-S/CL-E`; Honeywell `PC42/43/PM42`; SATO `WS4/CT4-LX/CL4NX`; MUNBYN `ITPP941/130/RW402`; Seiko `MP-B20/21L/30/30L`; JADENS, Nelko, POLONO, Phomemo, Arkscan, iDPRT, HPRT, VEVOR, GoDEX, Argox, NIIMBOT, Logia, Beeprt, 4Barcode | `windows-gdi` (or `tspl` for TSC). *Note:* Seiko `MP-B*` is recognized ahead of Star; pick `Windows Driver` if ever misclassified. |

### Recognized Thermal Receipt Printers
- **Epson (`escpos`):** `TM-T88`, `TM-T20`, `TM-T70`, `TM-T90`, `TM-m10` (58 mm), `TM-m30`, `TM-m50`, `TM-U220`, `TM-U295`, `TM-H6000`, `TM-P20` (58 mm), `TM-P80`, `TM-L90/100`, `BA-T500`.
- **Star Micronics:** `TSP100` / `TSP143 futurePRNT` (defaults to `star-graphic` 203 DPI raster); `TSP143IV`, `TSP650/654`, `TSP700/743`, `TSP800/847`, `mC-Print2` (58 mm), `mC-Print3`, `mC-Label2/3`, `mPOP` (58 mm), `SP700`, `SM-L/S/T` (`star-line`); `BSC10` (`escpos`).
- **BIXOLON (`escpos`):** `SRP` series (e.g., `SRP-350plusV`), `SPP-R` mobile.
- **Other POS thermal printers:** Citizen `CT-S`, MUNBYN `ITPP047`/`P068`, Posiflex, SNBC/`BTP-R/S`, Rongta, Xprinter, Zywell, NETUM, Sewoo, Custom `VKP`/`TG`/`K3`, `POS-58`/`POS-80`.
- **Receipt widths:** `80mm` (42 ASCII cols / 576 px / 3.15 in) or `58mm` (32 ASCII cols / 384 px / 2.28 in).
- **Office Letter Printer:** Any Windows laser/inkjet assigned to `letterLaser` for 8.5×11" receipts, customs commercial invoices, EOD sign-off sheets, and Form 1583 drafts.

### Two-Step Printer Approval (Don't Miss Step 2!)
1. **Everyday routing (all receipts, drawers, retail stickers, GDI/raster labels):** Open **More → Printers & Cash Drawer** (`Ctrl+K` → `printer routing`), assign Label, Receipt (and roll width), and Letter printers, save, then click **Print Test 4×6 Label** and **Print Test Receipt** and physically inspect + scan the barcode.
2. **Automatic carrier Zebra labels (mandatory second approval):** General printer tests do **NOT** authorize automatic carrier labels! Owner must ALSO open **Store settings → Shipping → Zebra label printer**, pick the local Windows queue and match its exact **203 or 300 DPI** printhead, print the physical 4×6 test label, inspect it, and click **Confirm**. ToughShip binds `verifiedAt` to a SHA-256 `printerFingerprint` (`name`, `driverName`, `portName`, `dpi`, `model`, `labelProtocol`)—renaming the queue or changing the driver requires re-confirmation.

### Spooler Safety & `PRINT_UNCONFIRMED`
- ToughShip only marks a label `queued` when Windows returns a positive `windowsJobId` and `EndDoc` succeeds.
- If a failure or timeout occurs *after* spooling began, ToughShip throws `PRINT_UNCONFIRMED` (`needsManualCheck: true`) and **never auto-reprints**. Always check the physical printer and Windows print queue before reprinting!
- **ZPL safety filter:** Shipping ZPL enforces single-copy (`^PQ1`), balanced `^XA`/`^XZ`, and rejects dangerous firmware/network/flash-write/SGD commands (`! U1`, `^JU`, `^KN`, `E:`/`B:` writes).

---

## 2. UPS 300 DPI Zebra Label Pipeline

Many pack-and-ship stores own a **300 DPI Zebra ZD421** (great for crisp small text and retail tags), which creates a famous carrier gotcha:
- **EasyPost ZPL limitation:** In ZPL mode, ToughShip's EasyPost adapter supports **UPS at 203 or 300 DPI**, while **FedEx, USPS, and DHL EasyPost ZPL require 203 DPI**.
  - *Workaround if you only have a 300 DPI Zebra and ship FedEx/USPS/DHL via EasyPost:* Switch the label printer protocol to **Windows Driver (`windows-gdi`)** so EasyPost requests carrier-native PNG instead of 203 DPI ZPL (or use a 203 DPI Zebra for ZPL).
- **How ToughShip's UPS 300 DPI conversion works (`ups_original_image_300_v1`):**
  - On EasyPost, ToughShip binds `label_format: 'PNG'` and `label_size: '4x7'` **before rating** (avoids needing a special EasyPost support flag for 4×6 PNG). On Direct UPS API, it requests `GIF`.
  - Validates pure black-and-white (`#000000` / `#FFFFFF` only—zero gray/anti-aliasing), exact `200`/`203`/`300` DPI geometry (`4×6"` or `4×7"`, auto-rotates landscape 90°), and checks `pHYs` metadata within ±0.6 DPI.
  - **Strict 7th-inch rule:** Every single pixel past 6 inches on a 4×7 PNG must be pure white. If **any ink appears in the 7th inch**, ToughShip aborts automatic printing with **`UPS_LABEL_IMAGE_INVALID`** and keeps the purchase hold so nothing gets clipped! Download/print the original label from EasyPost/UPS instead of re-buying.
  - Nearest-neighbor scales (zero smoothing/blurring of barcodes) to exact `1200×1800` dots (`^PW1200 ^LL1800`) in 3 ASCII-RLE `^GFA` bands and saves both original image + SHA-256 proofs for verified reprints.

---

## 3. Cash Drawers & Exact Kick Rules

- **Supported connection:** **ONLY** RJ-11 / RJ-12 drawer-kick cable plugged into the DK port on an installed thermal receipt printer. **Direct USB, serial (RS-232), and Ethernet cash drawers are NOT supported.**
- **Kick protocols:**
  - **ESC/POS** (Epson, BIXOLON, etc.): `0x1B 0x70 [0x00|0x01] 0x19 0xFA` (Pin 2 default = `0x00`, Pin 5 = `0x01`).
  - **Star Micronics** (`star-line` / `star-graphic`): `0x07` (`BEL`, Drawer 1 / Pin 2) or `0x1A` (`SUB`, Drawer 2 / Pin 5).
  - **Windows GDI receipt printers:** Prints receipt first, then attempts raw kick bytes (if your driver pops the drawer natively, configure drawer kick in Windows Printer Preferences instead).
- **When auto-kick fires:** ONLY when **all four** are true: (1) initial checkout (NOT a reprint!), (2) sale includes a **cash** tender, (3) **Auto-open cash drawer on cash sales** is enabled in **More → Printers & Cash Drawer**, and (4) the sale belongs to **this** register station.
- **Troubleshooting a drawer that won't pop:**
  1. Check key lock on the front of the cash drawer (must be unlocked/electronic position, not manually locked).
  2. Check RJ-11/RJ-12 cable is plugged into the receipt printer's **DK** port (not the phone/network port!) and uses the matching printer-brand pinout (Star vs. Epson cables can differ!).
  3. Toggle **Cash Drawer Pin** between **Pin 2** and **Pin 5** in **More → Printers & Cash Drawer**, save, and click **Test Open Cash Drawer** (rate-limited 20/min).

---

## 4. Mettler Toledo USB Package Scale & Barcode Scanners

### Mettler Toledo USB Scale (WebHID)
- **Target model:** **Mettler Toledo BCA-222-60U-1101-110** (BC series) plugged via USB-B → USB-A directly into the register PC in **HIDPOS** weighing mode.
- **Exact browser & device requirements:**
  - Requires **Google Chrome** or **Microsoft Edge** (`navigator.hid` WebHID API — Firefox/Safari won't work).
  - Strict WebHID filter: **Vendor ID `0x0EB8`** (Mettler Toledo), Usage Page `0x8D` (HID POS Weighing), Usage `0x01`.
  - Supported units: `lb`, `oz`, `kg`, `g`, `mg` (max usable `10,000 lb`, positive non-zero only).
- **Operation & Safety:**
  - Open **Tools & setup → Printers & equipment**, click connect, and approve the browser's USB permission prompt.
  - **Read-only:** ToughShip never modifies zero/tare/calibration on the scale.
  - **Stability & freshness:** Only accepts **stable** readings (`status 0x74`; rejects moving `0x73`, zero `0x72`, under-zero `0x75`, overload `0x76`, fault `0x71`, calibration/zero required `0x77`/`0x78`). Readings expire after **6 seconds (`6000 ms`)** so stale weights aren't accidentally used.
  - Auto-reconnects a single previously granted scale on sign-in and releases it when the register is locked.
  - **Troubleshooting:** Confirm scale is in **HIDPOS** mode (not virtual COM/serial keyboard mode), close any other app/tab holding the USB HID handle (like UPS WorldShip/FedEx Ship Manager/Stamps.com), check Device Manager for `VID_0EB8`, or click **Copy scale connection details** (safe—contains no PII or serial numbers). Fallback: read display and type checked manual weight.

### Barcode & QR Scanners
- Any USB or Bluetooth **keyboard-wedge** scanner configured to send a trailing **`Enter`** (`CR`/`LF`) suffix. Use a **2D imager** if scanning QR codes or mobile phone screens.
- Wait for queued scans to finish before moving a sale or clicking Pay (`Check saved scans` if any scan is pending).

---

## 5. Stripe Terminal & Square Terminal Card Readers

**Setup menu:** **Store settings → Items & payments** (or **Tools & setup → Printers & equipment**). One physical reader is assigned uniquely to **one** register (`stationId`). Never use simulated test flows as proof of physical reader readiness—always confirm a live physical terminal before serving customers.

### Stripe Terminal
- **Supported readers ONLY (server-driven internet smart readers):** **BBPOS WisePOS E**, **Stripe Reader S700**, **S710**, **T600**, **Verifone M425**, **P630**, **UX700**, **V660p** registered to a US Stripe Terminal location (`tml_`). *(Bluetooth/mobile-SDK readers like Stripe Reader M2 or WisePad 3 are NOT supported.)*
- **Test Mode (`Try a test payment`):** Enter Stripe test key (`sk_test_`/`rk_test_`) → **Find Stripe locations** → pick US test location → **Run $1.00 test payment** (uses Stripe's `simulated-wpe` reader; creates no ToughShip sale).
- **Live Setup (`Connect Stripe`):**
  1. Register your physical smart reader to your store's US location inside the Stripe Dashboard and connect it to the store network.
  2. In ToughShip: enter live key (`sk_live_`/`rk_live_`) → **Find Stripe locations** → **Save Stripe location** → **Find Stripe readers** → pick the reader beside this register → **Use this reader** (setup sessions expire in 10 min).
- **Checkout & Refunds:** Accepts `$0.50`–`$999,999.99` USD (`card_present`, tipping skipped, customer cancel enabled). Idempotent intent/process/refund keys prevent duplicate charges. If a reader returns `terminal_reader_busy`, `offline`, or `timeout`, or an ambiguous error puts the cart into **`review` hold**, NEVER re-charge—Owner checks **Unfinished sales → Check card payment** and resolves via Stripe recovery/Dashboard. External refunds issued directly in Stripe Dashboard are detected before allowing a second refund.

### Square Terminal
- **Supported device ONLY:** **Square Terminal** in **connected-terminal (Terminal API)** mode. *(Square Reader, Square Stand, and Square Register are NOT supported.)*
- **Test Mode (`Try a test payment`):** Enter Square Sandbox token → **Find Square locations** → select Sandbox location → **Run $1.00 test payment** (uses Square's fixed sandbox device ID; `$25` sandbox cap; creates no store sale).
- **Live Setup (`Connect Square`):**
  1. On the Square Terminal hardware, if previously signed in normally, go to **Settings → Sign Out** so it shows the **Sign in with a device code** prompt.
  2. In ToughShip: enter Square **Production access token** → **Find Square locations** (must be `ACTIVE`, `US`, `USD`, `CREDIT_CARD_PROCESSING`) → **Save Square location** → **Get pairing code**.
  3. Type the device code on the Square Terminal → back in ToughShip click **Check pairing** (10-min TTL) and verify the paired terminal binds to this register.
- **Timeout & Recovery Rules (CRITICAL!):**
  - Checkout sends `CARD_PRESENT`, `autocomplete: true`, `allow_tipping: false`, `allow_auto_card_surcharge: false`, `skip_receipt_screen: true`.
  - **If a Square payment times out (`TIMED_OUT`):** Do **NOT** charge the customer again immediately! ToughShip enforces a mandatory **2-minute (`120,000 ms`) stabilization window** after checkout `updated_at` PLUS positive `FAILED`/`CANCELED` payment proof across Square's payment APIs before releasing the hold. If Square shows `COMPLETED`, ToughShip saves the original sale automatically; Owner can also link a Square Dashboard `paymentId` via recovery.
  - **Refunds:** Protected by Square `payment_version_token` optimistic concurrency; blocks if external refunds were already issued in Square Dashboard.
- **Square Recurring Mailbox Subscriptions:** Owner can link an existing fixed-price card-on-file Square subscription (matching customer email, location, price, Services tax, and next period start date) with recorded signed customer consent. Linking pauses local renewal prompts; use **Check Square billing** to view status and up to 3 recent invoices (ToughShip never silently fabricates local receipts from remote invoice status).
