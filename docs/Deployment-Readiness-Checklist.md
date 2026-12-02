# ToughShip Store Deployment & Hardware Commissioning Checklist

Use this checklist before putting a ToughShip Windows 11 register into live customer service.

---

## 1. Software Build & Integrity Verification
- [ ] Run automated preflight against source and packaged ZIP (when building from source):
  ```powershell
  .\runtime\node.exe scripts\release\preflight-check.mjs
  .\runtime\node.exe scripts\release\preflight-check.mjs --archive "<path>\ShipSimple-Windows-<version>.zip"
  ```
- [ ] Verify the downloaded `ToughShip-Setup-v1.0.0.exe` (or portable `.zip`) SHA-256 checksum matches the `.sha256` sidecar on [GitHub Releases](https://github.com/maxedouttech/toughship/releases) and [toughship.io](https://toughship.io/).
- [ ] Confirm `runtime/node.exe` Authenticode signature is `Valid` (`OpenJS Foundation`).
- [ ] Confirm `package.json`, `lib/app-version.mjs`, and `SHA256SUMS.txt` match the target release version with zero mismatches.
- [ ] For multi-register fleet distribution with offline signed manifests, sign the release manifest using `scripts/release/sign-release.mjs` (Ed25519 key kept offline on the release workstation).

## 2. Windows 11 Workstation Preparation
- [ ] **Dedicated Windows user account:** ToughShip encrypts all local store data, credentials, and the Electronic Notary Logbook with Windows DPAPI bound to the signed-in Windows user account (`%LOCALAPPDATA%\ShipSimple`). Always run ToughShip under the same Windows account on each register.
- [ ] **BitLocker / Device Encryption:** Verify full-disk encryption is active on the POS PC and recovery key is stored offline.
- [ ] **Recommended installation:** Run **`ToughShip-Setup-v1.0.0.exe`** (installs to `%LOCALAPPDATA%\Programs\ToughShip`, creates Desktop & Start Menu icons, supports clean auto-exit and 1-click OTA updates). If using the portable ZIP instead, extract `ToughShip-Windows-v1.0.0.zip` to a permanent non-synced local folder (for example `C:\ToughShip`) and launch `ToughShip.exe` — never run from inside a `.zip` or inside OneDrive/Dropbox.
- [ ] **Windows Firewall (single-register vs multi-register):**
  - Single-register standalone PC: ToughShip binds strictly to `127.0.0.1:4173` (no inbound LAN firewall opening required).
  - Multi-register shared store: Pair additional registers via **Store settings → Staff & equipment → Add or rename registers** (uses mutual-authenticated local TLS). Keep all registers on the exact same ToughShip version.

## 3. Initial Store & Security Configuration
- [ ] Complete **Setup guide**: store legal/DBA name, verified return address, store time zone, markup percentage, and receipt logo.
- [ ] Set a strong 6+ digit **Owner PIN** and add individual employee accounts with personal PINs and least-privilege roles (`counter`, `supervisor`, `bookkeeper`, `receiving`).
- [ ] Configure **Register prices & tax** for all four categories (`products`, `packing`, `postage`, `services`) using the store's approved state/local tax rules.
- [ ] Configure **QuickBooks / Xero GL account mappings** in **Bookkeeper export** with your bookkeeper before the first month-end export.
- [ ] Enable **Require an open, counted till for cash sales** if operating multiple shifts or registers.

## 4. Physical Hardware Commissioning
- [ ] **Thermal / Color Label Printer (4 × 6 shipping & retail sticker rolls):**
  - Install the official Windows driver for your hardware (**Zebra** ZPL 203/300 DPI, **Star Micronics** TSP800II / TSP700II / mC-Label, **Epson** ColorWorks / TM-L90 / TM-L100, **Rollo**, **DYMO 4XL/5XL**, **Brother QL/TD**, **MUNBYN**, or any physical Windows label printer).
  - Open **Store settings → Shipping → Automatic label printing** (or **More ▾ → Printers & Cash Drawer**), select the queue, confirm the auto-detected protocol and resolution, and print a real physical sample label.
  - Physically scan the printed barcode with the counter barcode scanner to confirm clean decode.
- [ ] **Barcode Scanner (USB HID keyboard wedge):**
  - Configure scanner to send a trailing `Enter` (`CR`) suffix.
  - Test scanning a retail UPC in **Register**, a UPS/FedEx/USPS tracking barcode in **Returns & drop-offs → Batch drop-off**, and an incoming parcel barcode in **Packages & mailboxes**.
- [ ] **USB HIDPOS Counter Scale:**
  - Connect scale via USB (HIDPOS mode). Verify live weight reading in **Boxes**.
  - Test with a known calibration weight (e.g., 1 lb and 5 lb) and verify tare/zero accuracy.
- [ ] **Cash Drawer & Receipt Printer (Epson, Star, ESC/POS, or Windows Driver):**
  - Assign the receipt printer in **More ▾ → Printers & Cash Drawer** (auto-detects Epson ESC/POS, Star TSP100 futurePRNT Graphic Mode, Star Line/StarPRNT, `80mm`/`58mm` roll width, or universal Windows Driver).
  - Print a test register receipt and confirm clean alignment and auto-cut.
  - Confirm cash drawer opens cleanly via RJ-11 kick (`ESC p` for Epson/ESC-POS or `BEL`/`SUB` for Star Micronics, Pin 2 or Pin 5) and run an opening/closing till count test.
- [ ] **Card Terminal (Stripe Terminal / Square Terminal):**
  - Pair the live reader in **Store settings → Items & payments**.
  - Run a live **\$1.00 test sale**, verify card-present receipt fields, and process a **full \$1.00 card refund** from Saved sales to confirm both directions work end-to-end.
- [ ] **Customer-Facing Display (optional second monitor):**
  - Open `customer-display.html` on the customer monitor in fullscreen (`F11`) and confirm live cart updates, discounts, tendered/change amounts, and idle reset.

## 5. Carrier & Compliance Verification
- [ ] **Carrier connection (EasyPost or Carrier Websites):**
  - If using EasyPost, connect only resale-approved store carrier accounts and run **Store settings → Shipping → EasyPost test** to verify rates and a test label.
  - Confirm live production rates match expected store markup and DIM-weight alerts fire properly on oversized boxes.
- [ ] **Mailboxes & USPS CMRA Compliance:**
  - Load active mailboxes, rate plans, and Form 1583 + dual-ID review dates.
  - Verify **Mailbox ID review dates → Save USPS CMRA quarterly roster (.csv)** produces clean records for your quarterly USPS review.
- [ ] **Electronic Notary Public Logbook:**
  - Confirm state notary commission rules permit electronic journal supplementation alongside any required paper thumbprint/signature log.
  - Record a test entry, verify `Tamper-evident chain verified`, and test CSV export.

## 6. Backup & Disaster Recovery Fire-Drill (Mandatory Before Go-Live)
- [ ] Connect a dedicated backup USB drive or network share and configure **Store settings → Reports & backups**.
- [ ] Run a manual encrypted backup immediately after initial setup.
- [ ] Verify backup file integrity via **Inspect backup** and schedule automatic backups (`windows\Set up Store Backup Device.cmd`).
- [ ] Document the owner PIN recovery procedure and offline backup drive storage location.

## 7. Clean Exit & Software Updates Verification
- [ ] Close the ToughShip window (`×`) and confirm both `ToughShip.exe` and `runtime\node.exe` exit cleanly within a few seconds (or enable **Keep running in tray when window closes** / **Start with Windows** via the tray menu if this PC stays on all day).
- [ ] Open **More tools → Check for updates** (or **Store settings → Software updates (OTA)**) and verify ToughShip reports the current version cleanly and can reach [GitHub Releases](https://github.com/maxedouttech/toughship/releases) when online.
