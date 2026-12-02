# ToughShip Counter — Illustrated User & Store Operations Guide (`v3.7.0`)

Welcome to the complete, step-by-step manual for running a pack-and-ship store with **ToughShip Counter**. Every screen below was captured live from ToughShip `v3.7.0` using fictional demo store data (*Maple & Main Shipping (Demo)*).

---

## Table of Contents

1. [Getting Started & Signing In](#1-getting-started--signing-in)
2. [Navigating the Counter Screen](#2-navigating-the-counter-screen)
   - [Tools & Setup Menu](#tools--setup-menu)
   - [Quick Jump (`Ctrl+K` / `F2`)](#quick-jump-ctrlk--f2)
   - [Universal "Back to Last Screen" Navigation](#universal-back-to-last-screen-navigation)
   - [Keyboard Shortcuts Cheat Sheet](#keyboard-shortcuts-cheat-sheet)
3. [Shipping a Package (Step-by-Step)](#3-shipping-a-package-step-by-step)
   - [Adding & Removing EasyPost Shipping Services](#adding--removing-easypost-shipping-services)
   - [Holding a Customer to Help the Next Person](#holding-a-customer-to-help-the-next-person)
4. [Point-of-Sale Register, Retail Photos & 1-Tap Quick Services](#4-point-of-sale-register-retail-photos--1-tap-quick-services)
   - [Notary, Shredding & Quick Services](#notary-shredding--quick-services)
5. [All Shipments (Shipment Hub) & Repeat Shipping](#5-all-shipments-shipment-hub--repeat-shipping)
6. [Drop-Offs & Prepaid Returns](#6-drop-offs--prepaid-returns)
7. [Mailboxes, Incoming Packages & Customer Accounts](#7-mailboxes-incoming-packages--customer-accounts)
8. [Walk-In Customer Kiosk & Monitor 2 Customer Display](#8-walk-in-customer-kiosk--monitor-2-customer-display)
9. [Closing the Store (End-of-Day Checklist & Backups)](#9-closing-the-store-end-of-day-checklist--backups)
10. [Owner Settings, Hardware & Troubleshooting](#10-owner-settings-hardware--troubleshooting)
    - [Closing ToughShip & One-Click Updates (OTA)](#closing-toughship--one-click-updates-ota)

---

## 1. Getting Started & Signing In

When you launch **ToughShip Counter** on Windows (installed via `ToughShip-Setup-v1.0.0.exe` or launched via `ToughShip.exe`), your browser opens to `http://127.0.0.1:4173/`.

- **First-time store setup:** On a brand-new PC, ToughShip opens the illustrated **Setup Guide** to walk you through entering your store name, return address, tax rules, shipping markup, Owner PIN, and employee PINs.
- **Daily counter sign-in:** Every shift begins on the clean employee sign-in screen below.

![Employee PIN Sign-In Screen](images/01-sign-in.png)

### How to Sign In
1. Select your name from the **Your name** dropdown.
2. Enter your personal PIN using either your keyboard or the large touch-friendly **on-screen number pad**.
3. Click **Sign in**.
4. *(Optional)* Click **Clock in** in the top employee bar once signed in to record your shift hours. Employee sign-in and time clock punches stay separate so switching registers never accidentally clocks you out.

> **Tip:** Leaving the counter? Click **Lock register** at the top right. Any unfinished shipment or register cart stays safely saved for when you return.

---

## 2. Navigating the Counter Screen

ToughShip is organized around the **5 everyday counter jobs** in the dark top bar, paired with **Easy Mode** quick-start cards so a brand-new employee can handle a customer on Day 1 without memorizing menus.

![Main Counter Home Screen in Easy Mode](images/02-ship-counter.png)

### Key Areas of the Home Screen
- **Dark Top Dock (Always Available):** Switch instantly between **Ship**, **Register**, **Drop-Offs**, **All Shipments**, and **Mailboxes**. On the right side of the dock are **Scan Barcode (`/`)**, **Walk-In Line**, **How Do I…?**, and **More ▾**.
- **Masthead & Utilities:** Shows your store name, register status, **Quick jump (`Ctrl+K`)**, signed-in employee controls (**Clock in**, **Switch employee**, **Lock register**), and **Tools & setup**.
- **Live Shift Pills:** At-a-glance shift counters (*Paid sales*, *Open carts*, *Labels to print*, *Open A/R*, and *Drawer status*) — click any pill to jump straight to that screen.
- **Easy Mode Quick-Start Strip:** Four plain-English buttons (*Ship a Package*, *Drop-Off / Return*, *Ring Up a Sale*, *Mailbox / Pickup*). Veteran clerks can click **Hide guide** for Compact Mode and turn it back on anytime from **How Do I…?** or **Quick jump**.

### Tools & Setup Menu

Click **Tools & setup ▾** in the upper right to access secondary counter tools and owner setup without crowding the main screen.

![Tools & Setup Menu](images/03-tools-and-setup.png)

- **Counter tools (5 cards):** Customers & invoices, Carrier claims, Labels & tools, Postage prices, and Pickup & hold alerts — each with a 1-line description.
- **Store & setup (4 cards):** Items & stock (including product photos & icons), Reports, Printers & equipment, and Store settings.
- **Live Filter Box:** Type any keyword (such as `claims`, `notary`, `printer`, or `stock`) to filter instantly. If a tool isn't listed in this menu (such as Kiosk Mode), a 1-click **Open Quick Jump (`Ctrl+K`)** button appears automatically.
- **Specialty & quick shortcuts drawer:** Rare/specialty tools (Z-Report, Count stock, Commercial Invoice, Freight/Crating, Setup Guide, Help) stay tucked neatly inside the collapsed drawer at the bottom.

### Quick Jump (`Ctrl+K` / `F2`)

Press **`Ctrl+K`** (or **`F2`**, or click **Quick jump**) from anywhere to search **every screen, tool, report, and mode switch** in the entire application — including live status pills showing whether each switch is currently `ON` or `OFF`.

![Quick Jump Searching for Kiosk Mode and Switches](images/04-quick-jump-kiosk.png)

Try typing:
- `kiosk` — Opens Walk-In Kiosk Line, flips the **Phone Wi-Fi Kiosk Mode Switch**, launches the **Customer Kiosk Tablet Screen**, prints a **Counter QR Tent Sign**, or switches **Full Screen / Popups** window mode.
- `dark` / `large text` / `easy mode` / `number pad` — Toggles display and accessibility modes in 1 click.
- `notary` / `easypost` / `close` / `printer` / `1583` — Jumps directly into any workflow.

### Universal "Back to Last Screen" Navigation

Whenever you jump from one screen into another (for example, **Customers, invoices & services → Customer messages**, **Labels & tools → Make a Store Label**, or **Close the Store → Z-Report**), ToughShip automatically places a prominent **`← Back to [Previous Screen]`** button at the top left (with a breadcrumb trail on the right).

![Customer Messages with Universal Back Bar](images/12-back-nav-customer-messages.png)

- Click **`← Back to Customers, invoices & services`** (or press **`Alt+←`**) to return right where you came from without losing your place.
- If a form has unsaved edits, ToughShip prompts you to keep editing or discard changes before leaving.

### Keyboard Shortcuts Cheat Sheet

| Shortcut | Action |
| --- | --- |
| `Ctrl+K` or `F2` | Open **Quick Jump** (search any screen, tool, or switch) |
| `/` | Open **Scan Barcode** universal lookup bar |
| `Alt+←` | **Go Back** to the previous screen from any open dialog |
| `Alt+1` | Jump to **New Shipment** |
| `Alt+2` | Open **All Shipments (Shipment Hub)** |
| `Alt+3` | Open **Register POS** |
| `Alt+4` | Open **Drop-Offs & Returns** |
| `Alt+5` | Open **Carrier Claims Manager** |
| `Alt+6` | Open **Store Analytics Dashboard** |
| `Alt+7` | Open **End-of-Shift Z-Report & Cash Drawer Counter** |
| `Alt+B` | Open **Smart Box Fitter & DIM Weight Optimizer** |
| `F1` | Open **Quick Guide & Display Preferences** |

---

## 3. Shipping a Package (Step-by-Step)

The main **Ship a package** screen walks clerks through 3 numbered steps:

1. **Step 1 — Addresses:** Enter the **Sender / return address** and **Recipient / deliver to** address.
   - Click **Use a saved or copied address** to search returning customers or paste an address from a message.
   - Check **Save recipient for next time** to save consented repeat recipients locally.
   - If a walk-in customer typed their own address on your counter tablet or phone QR, click **Walk-In Line** in the top bar and click **Load into Ship Form** — zero retyping!
2. **Step 2 — Boxes:** Choose a saved store box preset (or type Length × Width × Height and Weight in lb/oz, or read directly from a USB HIDPOS scale).
   - Add multiple unequal boxes with **Add box** — each box keeps its own dimensions, weight, tracking number, and label.
   - Use **Smart Box Fitter (`Alt+B`)** to check DIM weight surcharges and find the best-fitting box.
   - Select optional store packing materials/labor charges; ToughShip adds them once to the customer total.
3. **Step 3 — Prices & Payment:** Compare carrier options, send customer-facing rate cards to **Monitor 2** (never showing your wholesale cost or markup), take payment in Register, and print 4×6 labels.

![Prices & Payment Step with Add/Remove Services Button](images/05-prices-and-payment.png)

### Adding & Removing EasyPost Shipping Services

Need to hide unused carriers (like DHL or USPS Media Mail) or add a custom EasyPost service (like *UPS SurePost* or *FedEx Ground Economy*)? Click **Add / Remove Services** right on the **Prices & Payment** screen.

![Add / Remove EasyPost Shipping Services Manager](images/06-easypost-services.png)

1. Tap any service pill to turn it **ON** (green checkmark) or **OFF** (hidden from rate comparisons).
2. Click **Hide Carrier** to hide an entire carrier at once, or **Show All Services** to restore defaults.
3. Use the top bar to add a custom carrier service name (`+ Add Service`).
4. Click **Save Service List** (requires Owner PIN; if locked, ToughShip unlocks inline and brings you straight back).

### Holding a Customer to Help the Next Person

If a customer steps aside to check a ZIP code or grab another box:
1. Click **Hold Customer & Help Next** on the Ship screen.
2. ToughShip saves their exact work as a named draft and clears the form for the next person in line.
3. When they return, click **Resume customer** (or pick their name from saved drafts) to bring every detail back immediately.

---

## 4. Point-of-Sale Register, Retail Photos & 1-Tap Quick Services

Click **Register** in the top dock (or `Alt+3`) to open the 3-column POS Register.

![Point-of-Sale Register Workspace](images/07-register-pos.png)

### Ringing Up Retail Items & Customizing Visual Tiles
- **Add items:** Scan a product barcode, search by name, or tap the large visual tiles on the left (`Packing tape`, `Small shipping box`, `Padded mailer`, etc.).
- **Add product photos, icons & colors:** Open **More ▾ → Retail Items, Photos & Stock** (or **Tools & setup → Items & stock**) to upload a real photo for any item (automatically cropped to a crisp square thumbnail), choose from **18 built-in geometric icons** and **8 tile colors**, or assign a category default so every box or mailer in that category looks instantly recognizable.
- **Discounts & Payments:** Apply dollar or percent discounts, then take **Cash** (with quick-change buttons), **Check**, **Split Tender**, **Stripe Terminal**, or **Square Terminal** card payments.
- **Unfinished sales:** Click **Unfinished sales** to park or resume an unpaid cart (including moving an unpaid cart cleanly to another register on your store network).

### Notary, Shredding & Quick Services

You can ring up everyday counter services in two super-simple ways:
1. **Directly inside Register:** Scroll down to **Quick counter services (1-tap)** and tap **Notary Public**, **Passport Photo**, **Fax**, **Scan**, **Copy**, or **Shredding / More** to add it straight to the active sale.
2. **From `More ▾ → Notary, Shredding & Quick Services`:** Opens the visual card screen below with big `−`/`+` quantity steppers, editable unit price, and scale-weighted Document Shredding.

![Notary, Shredding & Quick Services Visual Screen](images/08-notary-quick-services.png)

1. Tap the service card (**Notary Public**, **Passport Photos**, **Fax**, **Scan to Email**, or **Laminating**).
2. Adjust the count with the big **`−`** and **`+`** buttons (or weigh shredding on your USB scale with **Read Scale**).
3. Tap the big green **Add … to Sale →** button — ToughShip posts the exact line item to your Register cart and opens Register ready for payment.

> **Electronic Notary Logbook:** Need to record a journal entry? Open **Tools & setup → Labels & tools → Shred, notary & pack** to save an encrypted notary journal record and send the fee straight to Register with **Add Notary to Register**.

---

## 5. All Shipments (Shipment Hub) & Repeat Shipping

Click **All Shipments** in the top dock (`Alt+2`) for one unified view of every outbound shipment, prepaid return, carrier drop-off, customer hold, and unpaid shipping cart.

![Shipment Hub Unified Fulfillment Command Center](images/09-shipment-hub.png)

- **Top KPI Pipeline Cards:** Instantly see *Needs Action* (boxes waiting to be packed), *Ready for Carrier* (with per-carrier box counts), *Customer Holds*, and *Completed Today*.
- **Filter & Search:** Filter by carrier (`UPS`, `FedEx`, `USPS`, `DHL`), stage, or record type, or search by customer name, tracking number, or shelf code.
- **5-Step Visual Timeline:** Click any row to inspect its step-by-step progress (*Created → Paid → Labeled → In store → Handed off*) in the right-hand detail pane.
- **1-Click Ship Again (Clone):** Open a past shipment and click **Ship Again** to pre-fill the sender, recipient, box dimensions, and contents on a brand-new shipment (automatically stripping old tracking numbers and payments).
- **End-of-Day Carrier Manifest:** Click **End-of-day manifest** to print a clean driver handover sheet for UPS, FedEx, USPS, or DHL pickup drivers.

---

## 6. Drop-Offs & Prepaid Returns

Click **Drop-Offs** in the top dock (`Alt+4`) whenever a customer brings in an Amazon return, prepaid UPS/FedEx/USPS/DHL box, or QR code.

![Returns & Drop-Offs Desk](images/10-dropoffs-returns.png)

Choose what the customer brought:
- **A shipping label:** Scan each box, record custody once, and print a customer drop-off receipt.
- **Batch drop-off (mixed carriers):** Rapid-scan multiple UPS, FedEx, USPS, and DHL boxes together and hand the customer one consolidated receipt.
- **A QR code or return code:** Guides staff on approved partner QR drop-off systems and lets you add optional store **printing or packing fees** directly to the Register cart without retyping.
- **No return started yet:** Plain-English guidance to help the customer start their retailer return first.

---

## 7. Mailboxes, Incoming Packages & Customer Accounts

Click **Mailboxes** in the top dock to manage incoming mailroom packages, mailbox rentals, and USPS CMRA compliance.

![Mailboxes & Incoming Packages Workspace](images/11-mailboxes.png)

- **Incoming packages tab:** Click **`+ Receive a package`** to log an arrival (carrier barcodes auto-detect), print a shelf label, and record authorized customer pickups (including multi-package pickup with **Collect several packages**).
- **Mailboxes tab:** View your store's color-coded **Mailbox Wall** (green available, blue occupied, amber renewal soon, red overdue/payment needed, gray inactive). Click any door to start a lease, record rent, or manage authorized pickup contacts.
- **Renewals due & Form 1583:** Open **More ▾ → Mailbox IDs & Renewals** for expiring ID tracking and monthly renewal batch billing, or **Tools & setup → Pickup & hold alerts** to copy/send arrival reminders.
- **Customers & House Billing (A/R):** Open **Tools & setup → Customers & invoices** to manage repeat accounts, issue frozen-tax invoices, collect partial or full payments in Register, and click **Customer messages** to email receipts or statements (with a 1-click **`← Back to Customers, invoices & services`** button right at the top).

---

## 8. Walk-In Customer Kiosk & Monitor 2 Customer Display

ToughShip includes two dedicated customer-facing screens that eliminate lines and address typos.

### Walk-In Customer Line & Counter QR Check-In

Click **Walk-In Line** in the dark top bar to open the Kiosk Queue manager.

![Walk-In Customer Line & Offline QR Manager](images/14-walk-in-kiosk.png)

- **Open Kiosk Tablet Screen:** Launches the self-service check-in page (`/kiosk.html`, shown below) for a counter iPad/tablet or second PC.
- **Enable Phone Wi-Fi QR (Owner PIN):** Starts an isolated LAN kiosk listener on a separate port with **zero access to store data or main-app routes**, updating the QR code so customers on store Wi-Fi can scan and enter their own address while waiting in line.
- **Print Counter QR Sign:** Prints a clean table-tent QR sign ready for your front counter.
- **Claiming tickets:** When a customer submits their form, a live green badge appears on **Walk-In Line**. Click **Load into Ship Form** to populate every sender and recipient field instantly.

![Customer Express Check-In Tablet Screen](images/15-kiosk-tablet.png)

### Customer Display (Monitor 2)

Open **Quick Jump (`Ctrl+K`) → Open Customer Display (Monitor 2)** (or select it from the Windows System Tray menu) and drag the window onto your customer-facing counter monitor.

![Customer Display Monitor 2](images/16-customer-display.png)

During checkout, Monitor 2 automatically updates to show:
- **Customer-facing shipping rate cards** (*Best Value*, *Fastest*, etc. — strictly customer prices, never wholesale cost or markup).
- **Hazmat & Shipping Terms acceptance** and **Delivery Address Verification + Touch Signature** before you print a label.
- **Live Register cart items, tax, total, and paid receipt confirmation.**

---

## 9. Closing the Store (End-of-Day Checklist & Backups)

At closing time, open **More ▾ → Close the Store (End-of-Day)** so nothing is ever forgotten — even on a busy evening with a new clerk.

![Guided 5-Step End-of-Day Store Closing Checklist](images/13-closing-checklist.png)

Work down the 5 live checks from top to bottom:
1. **Carrier Pickup & End-of-Day Paperwork:** Verifies no outbound boxes were left behind and opens Carrier Paperwork / Manifests.
2. **Unfinished / Parked Register Sales:** Alerts you if any unpaid carts are still sitting open so tonight's totals stay accurate.
3. **Count & Close Cash Drawer Shift:** Opens the Register till closeout and denomination counter.
4. **Daily Z-Report & Sales Totals:** Opens the bill/coin **Z-Report** calculator (showing exact Balanced / Over / Short variance and Net Cash Deposit to Safe) and prints the sign-off sheet.
5. **Daily Encrypted Store Backup:** Opens **Backups & Restore** to save a verified encrypted copy (with `.sha256` sidecar) to your USB drive or OneDrive/Google Drive folder.

Click **Print Sign-Off Sheet** at the top right for a crisp printable closing log.

---

## 10. Owner Settings, Hardware & Troubleshooting

### Store Setup & Hardware Tools
> **Setting up API keys for the first time?** Follow the dedicated, screenshot-illustrated **[Store Setup, API Keys & Hardware Commissioning Guide](SETUP-AND-API-KEYS.md)** for step-by-step instructions on **EasyPost API Keys**, **Stripe Terminal**, **Square Terminal**, **SMTP Email**, **Printers & Cash Drawer**, **USB Scales**, and **Encrypted Backups**.

- **Store Settings (`Tools & setup → Store settings`):** Requires the Owner PIN. Search any setting with **Find a setting** (e.g. `markup`, `tax`, `logo`, `easypost`, `stripe`, `square`, `pin`, `backup`, `network`).
- **Printers & Cash Drawer (`More ▾ → Printers & Cash Drawer`):** Assign your 4×6 label printer (Zebra, Star mC-Label/TSP800II, Epson ColorWorks/TM-L90/TM-L100, Rollo, DYMO, Brother, MUNBYN, or any Windows printer), 80mm/58mm receipt printer (Epson ESC/POS, Star TSP100 futurePRNT Graphic Mode, Star Line/StarPRNT, or Windows Driver), and letter paper printer, or test-print and kick the RJ-11 cash drawer.
- **Printers & Equipment (`Tools & setup → Printers & equipment`):** Run guided hardware checks for barcode scanners, USB HIDPOS scales, printers, and Stripe/Square card terminals.
- **Screen Comfort & Accessibility:** Press `Ctrl+K` (or open **Quick Guide `F1`**) to toggle **Dark Mode**, **Large Text & Bigger Buttons**, **On-Screen Number Pad**, **Easy Mode / Compact Mode**, or **Full Screen / Popups**.

### Closing ToughShip & One-Click Updates (OTA)
- **Clean Exit:** Closing the last ToughShip window (`×`) automatically shuts down both ToughShip and its local background server within a few seconds — nothing lingers in the background. If you prefer ToughShip to stay ready in the Windows System Tray (or launch at startup), right-click the ToughShip tray icon and enable **Keep running in tray when window closes** or **Start with Windows**. Multi-register host PCs automatically stay active in the tray while serving connected registers.
- **One-Click Software Updates:** ToughShip automatically checks [GitHub Releases](https://github.com/maxedouttech/toughship/releases) and displays an **↑ Update vX.Y.Z** pill at the top whenever a newer version is published (you can also check manually via **More tools → Check for updates**, **Store settings → Software updates (OTA)**, or right-clicking the ToughShip tray icon → **Check for Updates…**). Clicking **Download & Install** downloads the official installer, verifies its SHA-256 checksum, closes ToughShip cleanly, installs the new version silently while preserving all records in `%LOCALAPPDATA%\ShipSimple`, and reopens ToughShip automatically.

### Safety & Recovery Quick Reference

| Situation | What to Do |
| --- | --- |
| **Internet drops mid-shift** | Retail POS, cash/check sales, drop-off intake, mailbox receiving, notary/shredding, and manual carrier-website pricing continue working locally. Reconnect before buying live EasyPost labels or running Stripe/Square cards. |
| **Label print or payment is interrupted** | Do **not** ring the customer up a second time blindly. Open **All Shipments** or **Register → Saved sales** first, verify whether the sale/label was already saved, and use **Reprint** (reprinting never buys postage twice). |
| **Need to check carrier overcharges** | Export your weekly UPS or FedEx billing CSV and upload it under **More ▾ → Check Carrier Bills** to flag unexpected DIM, Additional Handling, or Residential surcharges. |
| **Moving to a new Windows PC** | Run a fresh encrypted backup under **Store settings → Backups & restore**, copy the backup file and `.sha256` sidecar to the new PC, install ToughShip, and restore using your backup passphrase. |
| **Installing a new ToughShip update** | Click the **`↑ Update vX.Y.Z`** pill at the top (or open **More tools → Check for updates** / **Tray icon → Check for Updates…**). ToughShip verifies SHA-256, closes cleanly, updates in place without touching your store data, and reopens automatically. |

---

For hardware-specific setup and update instructions, see:
- [EasyPost Setup Guide](EasyPost-Setup.md) · [Square Terminal Setup](Square-Terminal.md) · [Label, Receipt & Cash Drawer Printing](zebra-printing.md) · [UPS 300 DPI Setup](UPS-300-DPI.md) · [USB Scale Setup](Mettler-USB-Scale.md) · [Software Updates & Clean Exit](App-Updates.md) · [Two-Register Network Plan](Two-Register-Plan.md) · [Automatic Store Backup & Failover](Automatic-Store-Backup.md) · [Deployment Readiness Checklist](Deployment-Readiness-Checklist.md)
