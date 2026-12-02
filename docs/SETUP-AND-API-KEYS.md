# ToughShip Counter — Store Setup, API Keys & Hardware Commissioning Guide (`v3.7.0`)

This guide walks store owners step-by-step through configuring **Store Settings**, connecting **API keys** (**EasyPost**, **Stripe Terminal**, **Square Terminal**, and **SMTP Email**), routing **printers & cash drawers**, and setting up **encrypted backups** before taking your first live customer.

> **How ToughShip protects your keys:** Every saved API key, access token, and SMTP password is encrypted locally on your Windows PC using **Windows DPAPI** under `%LOCALAPPDATA%\ShipSimple`. Keys are never written to browser `localStorage`, never exposed in session responses, and never sent to any ToughShip cloud server.

---

## Table of Contents

1. [Unlocking Store Settings (Owner PIN)](#1-unlocking-store-settings-owner-pin)
2. [Core Store Info, Tax Rules, Markup & Staff PINs](#2-core-store-info-tax-rules-markup--staff-pins)
3. [EasyPost API Key & Carrier Accounts (Automatic Shipping)](#3-easypost-api-key--carrier-accounts-automatic-shipping)
4. [Stripe Terminal API Key & Card Reader Setup](#4-stripe-terminal-api-key--card-reader-setup)
5. [Square Terminal Access Token & Device Pairing](#5-square-terminal-access-token--device-pairing)
6. [Customer Email (SMTP) Setup](#6-customer-email-smtp-setup)
7. [Printers, Cash Drawer & USB Scale Setup](#7-printers-cash-drawer--usb-scale-setup)
8. [Automated Encrypted Backups & Second Register Setup](#8-automated-encrypted-backups--second-register-setup)
9. [Closing ToughShip Cleanly & One-Click Updates (OTA)](#9-closing-toughship-cleanly--one-click-updates-ota)
10. [Pre-Launch Owner Commissioning Checklist](#10-pre-launch-owner-commissioning-checklist)

---

## 1. Unlocking Store Settings (Owner PIN)

All API keys, pricing rules, staff permissions, and hardware connections live inside **Store settings**:

1. Click **Tools & setup → Store settings** (or press **`Ctrl+K`** and type `settings`).
2. Enter your **Owner PIN** (set during the initial Setup Guide).
3. Use the **Find a setting** search bar at the top (e.g., type `easypost`, `stripe`, `square`, `printer`, `email`, or `backup`) or click one of the 6 topic cards below.

![Store Settings Hub Overview](images/17-store-settings-hub.png)

> **Security tip:** Owner access locks automatically when you close Store settings or after the inactivity timer expires, so clerks can never accidentally change API keys or markups.

---

## 2. Core Store Info, Tax Rules, Markup & Staff PINs

Before plugging in API keys, confirm these four foundational store settings:

1. **Store name, address & shipping prices** (*Your store → Store name, address & shipping prices*):
   - Enter your store's real business name, street address, ZIP, phone, email, and time zone (used as the shipping origin).
   - Set your default **shipping markup %** (default `20%`) and optional flat handling fee.
2. **Register tax & payments** (*Items & payments → Register tax & payments*):
   - Enter your state/local sales tax percentage for **Products** and **Packing**.
   - Mark **Postage** and **Services** exempt (or set per your local tax rules).
   - Choose whether to accept checks and customize your receipt footer wording.
3. **Packing & retail items** (*Items & payments → Items & stock* & *Packing materials & labor prices*):
   - Add your boxes, tape, bubble wrap, and retail items — and optionally upload item photos or assign icons & colors.
4. **Staff PINs & permissions** (*Staff & equipment → Staff PINs & permissions*):
   - Add each employee's name, personal PIN, and role (*Counter* vs. *Supervisor*), then turn on **Require staff sign-in**.

---

## 3. EasyPost API Key & Carrier Accounts (Automatic Shipping)

Connecting **EasyPost** lets ToughShip pull live multi-carrier rates and print 4×6 thermal labels directly at the counter using **your store's own carrier accounts** (UPS, FedEx, USPS, DHL).

> **No EasyPost yet?** You can run ToughShip without EasyPost — clerks simply enter the carrier cost from your existing FedEx/UPS website on the **Prices & Payment** screen, and ToughShip automatically applies your markup, packing fees, and register receipt.

![EasyPost Automatic Shipping Setup](images/18-easypost-api-setup.png)

### Step A: Try Safe Test Mode First (Recommended)
1. In your [EasyPost Dashboard](https://www.easypost.com/), go to **Account Settings → API Keys** and copy your **Test API Key** (`EZTK...`).
2. In ToughShip, go to **Store settings → Shipping → Automatic shipping rates & labels** and click **Open Test mode** (or search `test rates` in Store settings).
3. Paste your **Test API Key** and click **Get test rates**.
   - ToughShip quotes a sample 1 lb box and shows carrier cost, store markup, and customer total.
4. Pick a service, load **4 × 6 inch** thermal stock in your label printer (Zebra, Star, Epson, Rollo, DYMO, Brother, or any Windows label printer), and click **Print one test label**.
   - Confirm the physical label prints cleanly and reads **`TEST ONLY – NOT POSTAGE`**. No real postage is purchased and no money moves.

### Step B: Connect Your Live EasyPost Production Key
1. In your EasyPost Dashboard:
   - Go to **Carrier Accounts** and link your store-owned **FedEx** and **UPS** accounts (plus **USPS** or **DHL Express** if approved for resale). Copy each account's **Carrier Account ID** (starts with `ca_...`).
   - Go to **Account Settings → API Keys** and copy your **Production API Key** (`EZAK...`). Keep this key strictly private.
2. In ToughShip, open **Store settings → Shipping → Automatic shipping rates & labels**:
   - Paste your **EasyPost Live API Key** (`EZAK...`).
   - Enter your store's linked **FedEx** and/or **UPS** Carrier Account IDs (`ca_...`). Leave unused carriers blank.
   - *(Optional)* Expand **More carriers — optional** to explicitly enable **USPS** or **DHL Express** using their store-owned `ca_...` IDs.
   - Click **Save live shipping connection**.

### Step C: Choose Which Shipping Services Show at the Counter
Once connected, you can hide rarely used services (such as DHL or USPS Media Mail) or add custom EasyPost services directly on the **Prices & Payment** screen by clicking **Add / Remove Services**.

![Add / Remove EasyPost Shipping Services](images/06-easypost-services.png)

*Additional carrier reference:* [EasyPost-Setup.md](EasyPost-Setup.md) · [UPS-300-DPI.md](UPS-300-DPI.md) · [multi-box-carriers.md](multi-box-carriers.md)

---

## 4. Stripe Terminal API Key & Card Reader Setup

Use **Stripe Terminal** to accept chip, tap (Apple Pay / Google Pay), and swipe payments directly from Register using a supported Stripe smart reader (**Stripe S700/S710**, **T600**, or **BBPOS WisePOS E**).

> **Note:** Bluetooth mobile readers (such as Stripe Reader M2) require a mobile SDK and are not supported on Windows desktop; use an internet-connected smart reader.

![Stripe Terminal Setup Screen](images/19-stripe-terminal-setup.png)

### Step A: Run a Simulated $1.00 Test Payment First
1. In your [Stripe Dashboard](https://dashboard.stripe.com/), toggle **Test mode** ON and go to **Developers → API keys**.
2. Copy your **Test Secret Key** (`sk_test_...`).
3. In ToughShip, open **Store settings → Items & payments → Stripe Terminal** and click **Try a test payment**.
4. Paste your `sk_test_...` key, choose a US Terminal Location, and run the simulated `$1.00` test payment (no real card or physical reader required).

### Step B: Connect Your Live Stripe Account & Physical Reader
1. In your Stripe Dashboard (Test mode **OFF**):
   - Go to **Terminal → Locations** and create your store's US location.
   - Power on your **S700 / S710 / T600 / WisePOS E** reader, connect it to store Wi-Fi/Ethernet, and register it under that Location in Stripe Dashboard.
   - Go to **Developers → API keys** and copy your **Live Secret Key** (`sk_live_...` — or create a restricted key with Terminal permissions).
2. On the register PC sitting beside that reader, open **Store settings → Items & payments → Stripe Terminal**:
   - Select **Live**, paste your Stripe key, choose your store's Location, and select the physical reader assigned to this register.
   - Click **Save**. Register will now offer **Pay with Stripe Terminal** on every sale.

---

## 5. Square Terminal Access Token & Device Pairing

Prefer **Square**? ToughShip pairs directly with your countertop **Square Terminal** over Wi-Fi.

![Square Terminal Setup Screen](images/20-square-terminal-setup.png)

### Step A: Try a Sandbox Test Payment (Optional)
1. In the [Square Developer Console](https://developer.squareup.com/), open your application, switch to **Sandbox**, and copy your **Sandbox Access Token**.
2. In ToughShip, go to **Store settings → Items & payments → Square Terminal**, click **Try a test payment**, paste the Sandbox token, choose a Sandbox location, and run a simulated `$1.00` test payment.

### Step B: Connect Production Square & Pair Your Terminal
1. In the Square Developer Console, switch to **Production → Credentials** and copy your **Production Access Token**. Keep this token private.
2. On the register PC beside your Square Terminal, open **Store settings → Items & payments → Square Terminal**:
   - Click **Connect Square**, paste your Production Access Token, and click **Find Square locations**.
   - Select your store location and save it.
3. Connect your physical **Square Terminal** to Wi-Fi and open its sign-in screen (if previously signed in, tap *Settings → Sign Out* on the Terminal).
4. In ToughShip, click **Get pairing code**.
5. On the Square Terminal, tap **Use a device code** and enter the code shown in ToughShip before it expires.
6. Click **Check pairing** in ToughShip to confirm the Terminal is paired to this register.

*Full Square refund & mailbox subscription details:* [Square-Terminal.md](Square-Terminal.md)

---

## 6. Customer Email (SMTP) Setup

ToughShip can email receipts, invoices, tracking numbers, and package arrival alerts using **your store's own email account** (no third-party ToughShip mail relay).

1. Open **Store settings → Mailboxes & customers → Customer email** (requires Owner PIN).
2. Click **Owner email setup** and enter your mail provider's SMTP settings:

| Provider | SMTP Host | Port | Security | Password Type |
| --- | --- | --- | --- | --- |
| **Google Workspace / Gmail** | `smtp.gmail.com` | `587` (or `465`) | STARTTLS / TLS | **App Password** (requires 2-Step Verification) |
| **Microsoft 365 / Outlook** | `smtp.office365.com` | `587` | STARTTLS | App Password / SMTP AUTH enabled |
| **Zoho Mail** | `smtp.zoho.com` | `587` (or `465`) | STARTTLS / TLS | App-Specific Password |
| **Custom Domain / Hosting** | Check your mail host | `587` or `465` | STARTTLS / TLS | Mailbox SMTP password |

3. Enter your store's **From email address** (e.g., `counter@yourstore.com`) and save.
4. Send a test email to yourself to confirm delivery, then review and approve your wording under **Ready-made templates** before enabling automatic notifications.

---

## 7. Printers, Cash Drawer & USB Scale Setup

ToughShip auto-detects and supports **Zebra**, **Star Micronics**, **Epson**, **Rollo**, **DYMO**, **Brother**, **MUNBYN**, **Bixolon**, **TSC**, **Honeywell**, and any standard physical Windows printer.

Open **More ▾ → Printers & Cash Drawer** to assign each physical printer connected to this Windows PC:

![Printers & Cash Drawer Routing](images/21-printer-routing.png)

1. **Label Printer (4×6 / Stickers):** Select your physical thermal or color label printer:
   - **Zebra (ZPL):** ZD421, ZD621, ZD220, ZD420, GK420, GX420, ZP450, ZT series — auto-uses **ZPL Direct** (unchanged carrier ZPL at 203 or 300 DPI).
   - **Star Micronics:** TSP800II / TSP847II (4×6 shipping), TSP700II, mC-Label3, mC-Label2 — auto-uses **Windows Driver** (carrier-native 4×6 PNGs) with optional **Star Raster** RAW mode.
   - **Epson:** ColorWorks (CW-C4000 / C6000 / C6500 / C8000 / TM-C3500 / TM-C7500 — Windows Driver or ZPL II emulation), TM-L90 / TM-L100 (Windows Driver or **ESC/POS Raster** die-cut/black-mark feed), LabelWorks.
   - **Other 4×6 & Barcode Printers:** Rollo (X1038 / X1040), DYMO LabelWriter 4XL / 5XL, Brother QL-1100 / QL-1110NWB / TD-4D, MUNBYN, JADENS, Bixolon, TSC, Honeywell, SATO, Citizen, or any physical Windows printer — auto-uses **Windows Driver** (with optional **ZPL** or **TSPL** RAW modes).
   - Click **Print Test 4×6 Label** right from **Printers & Cash Drawer**, and confirm physical test acceptance in **Store settings → Shipping → Automatic label printing**.
2. **Receipt Printer (80mm / 58mm Roll):** Select your thermal or impact receipt printer:
   - **Epson:** TM-T88 (V/VI/VII), TM-T20 (II/III), TM-m30 (II/III), TM-m10 (58mm), TM-U220, TM-L90, TM-L100 — auto-uses **ESC/POS** with automatic paper width detection.
   - **Star Micronics:**
     - **TSP100 / TSP143 / TSP143III (futurePRNT):** auto-uses **Star Graphic Mode** (native raster receipts with auto-cut and drawer kick — no DIP switches needed).
     - **TSP143IV, TSP650II, TSP700II, TSP800II, mC-Print2 (58mm), mC-Print3 (80mm), mPOP (58mm + built-in drawer), SP700:** auto-uses **Star Line / StarPRNT**.
     - **BSC10** or Star printers switched to ESC/POS emulation: select **ESC/POS** (or auto-detected for BSC10).
   - **Any Other Printer:** Bixolon, Citizen, Posiflex, SNBC, MUNBYN, Rongta, Xprinter auto-use **ESC/POS**; any standard Windows printer can use **Windows Driver (Universal)**.
   - Check **Automatically open the cash drawer after every Cash sale** if your cash drawer plugs into the receipt printer's RJ-11/RJ-12 port. ToughShip automatically sends the right vendor drawer pulse (**ESC/POS `ESC p`** for Epson/standard or **Star `BEL`/`SUB`** for Star Micronics) with manual Pin 2 / Pin 5 and protocol overrides available. Click **Open Cash Drawer Now** + **Print Test Receipt** to verify.
3. **Regular Paper Printer (Letter):** Select your standard laser/inkjet printer for end-of-day carrier manifests, customer quote sheets, commercial invoices, Form 1583 drafts, and Z-Reports.
4. Click **Save Printer Choices**.
5. **USB Scale & Barcode Scanner:** Open **Tools & setup → Printers & equipment** to test live readings from a compatible USB HIDPOS scale (Mettler Toledo, Fairbanks, DYMO/Brecknell) and confirm barcode scanner input.

*Detailed hardware guides:* [zebra-printing.md](zebra-printing.md) · [UPS-300-DPI.md](UPS-300-DPI.md) · [Mettler-USB-Scale.md](Mettler-USB-Scale.md)

---

## 8. Automated Encrypted Backups & Second Register Setup

### Encrypted Backups (USB Drive & Cloud Folder)
Open **Quick Jump (`Ctrl+K`) → Back up store records** (or **Store settings → Reports & backups → Backups & restore**) and enter your Owner PIN.

![Encrypted Backups & Restore](images/22-backups-setup.png)

1. Choose a strong **backup passphrase** and store it safely offline (a password manager or locked store binder — ToughShip cannot recover lost backup passphrases).
2. Click one of the auto-discovered **USB drive** or **OneDrive / Google Drive / Dropbox** destination chips to save an encrypted backup + `.sha256` integrity sidecar.
3. Set your retention preference (*Keep latest 14 / 30 / 60 / 90 copies*) and run a backup every evening as Step 5 of **Close the Store**.

### Connecting Additional Registers (Up to 16 PCs)
1. On your **Main Register PC**, open **Store settings → Staff & equipment → Add or rename registers**.
2. Click **Create connection file** and copy the small connection file onto a USB drive.
3. On **Register 2**, install ToughShip, choose **This PC joins an existing store** during setup, and open the connection file.
   - Inventory, customers, mailboxes, and reports stay synced automatically while each register keeps its own cash drawer, label/receipt printers, and card terminal.

*Full network & failover docs:* [Two-Register-Plan.md](Two-Register-Plan.md) · [Automatic-Store-Backup.md](Automatic-Store-Backup.md)

---

## 9. Closing ToughShip Cleanly & One-Click Updates (OTA)

- **Closing ToughShip:** When you close the last ToughShip window (`×`), both the window and its local background server shut down cleanly within a few seconds — nothing is left running in the background. If you prefer ToughShip to stay ready in the Windows System Tray (or launch on Windows boot), right-click the ToughShip tray icon and enable **Keep running in tray when window closes** or **Start with Windows**. Multi-register host PCs automatically stay active in the tray while serving other registers.
- **One-Click Software Updates:** ToughShip checks [GitHub Releases](https://github.com/maxedouttech/toughship/releases) automatically and shows an **`↑ Update vX.Y.Z`** pill at the top whenever a new release is ready (you can also check manually under **More tools → Check for updates**, **Store settings → Software updates (OTA)**, or **Tray icon → Check for Updates…**). Clicking **Download & Install** verifies the SHA-256 checksum, closes ToughShip cleanly, updates the app in place without touching `%LOCALAPPDATA%\ShipSimple`, and reopens automatically.

*Full update details:* [App-Updates.md](App-Updates.md)

---

## 10. Pre-Launch Owner Commissioning Checklist

Before serving your first paying customer, verify each item on your actual counter PC:

- [ ] Store name, origin address, tax rules, shipping markup, and receipt logo saved.
- [ ] Owner PIN and individual employee PINs configured and tested.
- [ ] EasyPost Test label printed cleanly on 4×6 stock (`TEST ONLY – NOT POSTAGE`), then Live Production API key + `ca_...` carrier accounts saved and verified with 1 real label (voided after inspection).
- [ ] Active EasyPost shipping services reviewed via **Add / Remove Services** on Prices & Payment.
- [ ] Stripe Terminal or Square Terminal connected and verified with a live $1.00 test (and refunded).
- [ ] Thermal receipt printer (`80mm` or `58mm` — Epson, Star, ESC/POS, or Windows Driver) prints cleanly and RJ-11 cash drawer kicks open on cash sale.
- [ ] USB scale and barcode scanner verified in **Printers & equipment**.
- [ ] *(Optional)* SMTP email tested and customer notification templates reviewed.
- [ ] *(Optional)* Monitor 2 Customer Display and Walk-In Kiosk QR tent card checked.
- [ ] First encrypted backup saved to an external USB drive or cloud-synced folder and passphrase stored safely offsite.
- [ ] Closing ToughShip (`×`) verified clean and **Software updates (OTA)** check confirmed working.
