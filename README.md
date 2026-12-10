<p align="center">
  <img src="docs/images/toughship-hero.jpg" alt="ToughShip — Built Like a Tank. Easy as a Tap. (www.toughship.io)" width="100%" />
</p>

<h1 align="center">ToughShip Counter</h1>

<p align="center">
  <strong>Built Like a Tank. Easy as a Tap.</strong><br />
  <em>Rugged local-first Windows 11 pack-and-ship counter, retail POS register, mailbox manager, and shipping hub — zero external npm dependencies.</em>
</p>

<p align="center">
  <a href="https://toughship.io"><strong>Website (toughship.io)</strong></a> ·
  <a href="https://toughship.io/features.html"><strong>All Features</strong></a> ·
  <a href="https://github.com/maxedouttech/toughship/releases/download/v1.0.1/ToughShip-Setup-v1.0.1.exe"><strong>Download Installer (.exe)</strong></a> ·
  <a href="docs/USER-GUIDE.md"><strong>User Guide</strong></a> ·
  <a href="docs/SETUP-AND-API-KEYS.md"><strong>API Keys Guide</strong></a> ·
  <a href="mailto:max@maxedout.tech"><strong>Contact (max@maxedout.tech)</strong></a>
</p>

---

> **Published release:** [v1.0.1](https://github.com/maxedouttech/toughship/releases/tag/v1.0.1) (build `3.7.1`) · **Website:** [toughship.io](https://toughship.io) · **License:** [MIT](LICENSE) · **Contact:** [max@maxedout.tech](mailto:max@maxedout.tech) · **Runtime:** Node.js 22+ (bundled signed Windows runtime `v24.22.1`)

**ToughShip** is free, MIT open-source counter software built for independent pack-and-ship, mailbox, and postal retail stores. It combines multi-carrier shipping, a full retail register (cash, check, split tender, Stripe Terminal, Square Terminal), mailbox rentals & CMRA tracking, notary/shredding/quick services, customer A/R billing, and end-of-day store closing in one fast local application that keeps running even when the internet blips.

> **New to ToughShip?**
> - **[Illustrated User & Store Operations Guide (`docs/USER-GUIDE.md`)](docs/USER-GUIDE.md)** — Daily counter walkthrough with 16 live screenshots.
> - **[Store Setup, API Keys & Hardware Guide (`docs/SETUP-AND-API-KEYS.md`)](docs/SETUP-AND-API-KEYS.md)** — Step-by-step illustrated setup for EasyPost, Stripe Terminal, Square Terminal, SMTP email, printers, cash drawer, and encrypted backups.

---

## Visual Tour

### Main Shipping Counter (Easy Mode)
![ToughShip Main Shipping Counter](docs/images/02-ship-counter.png)

### Retail POS Register, Quick Services & Shipment Hub
| Point-of-Sale Register | 1-Tap Notary & Quick Services |
| --- | --- |
| ![ToughShip Register POS](docs/images/07-register-pos.png) | ![ToughShip Notary & Quick Services](docs/images/08-notary-quick-services.png) |

| Shipment Hub (All Shipments) | Guided 5-Step Store Closing Checklist |
| --- | --- |
| ![ToughShip Shipment Hub](docs/images/09-shipment-hub.png) | ![ToughShip End-of-Day Closing Checklist](docs/images/13-closing-checklist.png) |

*See all 22 annotated screens — including Sign-In, Quick Jump (`Ctrl+K`), Tools & Setup, Add/Remove EasyPost Services, Mailboxes, Walk-In Customer Kiosk, Monitor 2 Customer Display, and API Key Setup — in the **[Illustrated User Guide](docs/USER-GUIDE.md)** and **[Setup & API Keys Guide](docs/SETUP-AND-API-KEYS.md)**.*

---

## Why ToughShip?

- **Built Like a Tank — Zero External npm Runtime Dependencies:** Pure modern Node.js ESM + native Web APIs + built-in `node:sqlite`, so there is no supply-chain bloat or build toolchain required.
- **Local-First & Encrypted at Rest:** Store records live locally on your counter PC, protected per Windows user with DPAPI and atomic writes, with automated encrypted backups to USB or cloud-synced folders.
- **Easy as a Tap — Built for Both Veterans and Day-1 Hires:** Easy Mode quick-start cards, live step-by-step coach, plain-English **How Do I…?** guide, visual retail item photos/icons, 1-tap Notary & Quick Services, universal **← Back to [Last Screen]** navigation, and **Quick Jump (`Ctrl+K`)** for every screen and switch.
- **Multi-Register Ready:** Connect up to 16 Windows counter PCs to one shared store record while keeping each register's cash drawer, label printer, receipt printer, and card reader cleanly separated.

---

## Key Capabilities

### Shipping & Carrier Fulfillment
- **Multi-Box & Multi-Carrier Quotes:** Compare FedEx, UPS, USPS, and DHL rates (via EasyPost or manual carrier-website cost entry) with integer-cent markup, packing charges, and per-box weights/dimensions/labels.
- **Add / Remove EasyPost Shipping Services:** Toggle individual carriers or shipping services on/off — or add custom services — directly on the **Prices & Payment** screen.
- **Shipment Hub:** Unified fulfillment command center with live pipeline filters (*Needs Action*, *Ready for Carrier*, *Customer Holds*, *Completed Today*), **1-Click Ship Again (Clone)**, tracking search, and printable **End-of-Day Carrier Handover Manifests**.
- **Hold Customer & Help Next:** Park an in-progress shipment with a single click to serve the next customer in line, then resume the named draft right where you left off.
- **Specialty Shipping Tools:** Smart Box Fitter & DIM Weight Optimizer, Commercial Invoice & 40+ offline HS Tariff Helper, Freight / LTL NMFC Class & Custom Crating Calculator, Batch Carrier Drop-Offs & Amazon QR Returns, Carrier Claims Manager, and Weekly Carrier Invoice CSV Surcharge Audit.

### Point-of-Sale Register & Retail
- **Visual Retail Catalog:** Assign real product photos, 18 built-in geometric icons, and 8 tile colors (with automatic category inheritance) so clerks recognize boxes, tape, and mailers instantly.
- **1-Tap Notary, Shredding & Quick Services:** Ring up Notary signatures, Passport Photos, Fax, Scan, Copy, and scale-weighted Document Shredding in one tap directly inside Register or the visual Quick Services screen, plus an encrypted **Electronic Notary Public Logbook**.
- **Payments & Reconciliation:** Cash with quick-change buttons, checks, split tender, **Stripe Terminal** smart readers (S700/S710, T600, WisePOS E), and **Square Terminal** pairing — with paid-linked postage safeguards (postage cannot be purchased without a verified paid, unrefunded register line).
- **Guided Closing & Accounting:** **5-Step End-of-Day Store Closing Checklist**, **End-of-Shift Z-Report & Cash Drawer Denomination Counter**, Store Analytics & Peak Hours Heatmap, Drop-Off Commission Reconciliation, and QuickBooks / Xero CSV Bookkeeper Exports.

### Mailboxes & Customer Accounts
- **Color-Coded Mailbox Wall:** Visual door grid showing available, occupied, renewal-due, overdue, and waiting-package status.
- **USPS CMRA Compliance & Alerts:** Form 1583 draft preparation, expiring ID radar, monthly renewal batch billing, and the Customer Pickup & Hold Alert Center.
- **Customer Accounts & House Billing (A/R):** Repeat customer profiles, frozen-tax invoices, partial payments, overdue reminder notices, and account history.

### Counter UX, Kiosk & Second Screen
- **Customer Display (Monitor 2):** Live rate comparison cards (customer-facing totals only — never wholesale cost or markup), hazmat & shipping terms acceptance, and touch address signature.
- **Walk-In Customer Kiosk & Isolated Phone Wi-Fi QR:** Self-service tablet check-in (`/kiosk.html`) plus an optional owner-controlled isolated LAN QR server (zero store data exposed) that sends walk-in addresses straight into the clerk's **Walk-In Line**.
- **Scan-Anything Barcode Router (`/`):** Auto-detects UPS, FedEx, USPS, DHL tracking barcodes, 2D PDF417 labels, product UPCs, mailbox numbers, and receipt numbers.
- **Accessibility & Theming:** Light & high-contrast Obsidian Dark modes, 5 store brand accents, Large Text mode, On-Screen Number Pad, and full keyboard navigation (`Ctrl+K`, `F2`, `Alt+1..7`, `Alt+←`).

### Print, Hardware & Windows Deployment
- **Universal Label, Receipt & Cash Drawer Printing:** Works smoothly with **Zebra** (all ZPL models at 203/300 DPI), **Star Micronics** (TSP100/TSP143 futurePRNT Graphic Mode, TSP143IV/TSP650II/TSP700II/TSP800II/mC-Print/mC-Label/mPOP Star Line & Star Raster), **Epson** (TM-T88/T20/m30/U220 ESC/POS, TM-L90/TM-L100 label+receipt, ColorWorks CW-C4000/C6000/C6500/TM-C3500/C7500), **Rollo**, **DYMO 4XL/5XL**, **Brother QL/TD**, **MUNBYN**, and any physical Windows printer via native Win32 RAW + GDI (`StartDocW`) spooling — supporting `80mm` & `58mm` rolls, auto-detected Star/ESC-POS RJ-11 cash drawer kick, carrier-native 4×6 ZPL & PNG labels, packing bench work slips, invoices, manifests, and Z-Reports.
- **USB HIDPOS Scales & Auto-Discovered Windows Printers:** Guided **Printers & Equipment** verification and dedicated **Printers & Cash Drawer** routing with live vendor/protocol detection and 1-click test prints.
- **Native Windows Tray Launcher, Clean Exit & One-Click OTA Updates:** Zero-console Windows launcher (`ToughShip.exe`) with single-instance protection, Win32 Job Object lifecycle guarantees (closing the last ToughShip window cleanly exits both the tray and `node.exe` automatically — with an optional *"Keep running in tray when window closes"* toggle for always-on/multi-register PCs), automatic GitHub Releases update detection, SHA-256 checksum verification, and 1-click silent in-place upgrades via the Inno Setup 6 Windows installer.

---

## Quick Start

### Option 1: Install on Windows 11 (Recommended `.exe` Installer)
1. Download and double-click **`ToughShip-Setup-v1.0.1.exe`** from [GitHub Releases](https://github.com/maxedouttech/toughship/releases/latest) — no `.cmd` scripts, Node.js installation, or terminal required.
2. Follow the Windows Setup Wizard (creates **ToughShip Counter** Start Menu & Desktop icons, optional quiet system-tray startup, and launches `ToughShip.exe` automatically).
3. ToughShip opens at `http://127.0.0.1:4173/` and walks you through the illustrated **Setup Guide** (store info, owner PIN, staff PINs, tax rules, and optional EasyPost / hardware setup).

> **Prefer a portable ZIP?** Extract **`ToughShip-Windows-v1.0.1.zip`** into a permanent folder (e.g., `C:\ToughShip`), open the extracted **ShipSimple** folder, and double-click **`ToughShip.exe`**.<br />
> **Closing & 1-Click Updates:** Closing the last ToughShip window exits both the app and its local server cleanly (with an optional system-tray toggle if you want it running in the background). When a new release is published, ToughShip shows an **`↑ Update`** pill at the top to download, verify SHA-256, and install silently in one click without touching your store data. See [App Updates & Clean Exit](docs/App-Updates.md).  
> **Questions or store onboarding help?** Email **[max@maxedout.tech](mailto:max@maxedout.tech)**.

### Option 2: Run & Test from Source
Requires **Node.js 22 or newer** (no `npm install` needed):

```bash
# Start the local counter server (http://127.0.0.1:4173/)
npm start

# Run the automated test suite (uses isolated temporary storage scope)
npm test

# Run deployment preflight checks (version alignment, syntax, docs, policy)
npm run preflight
```

### Build a Local Windows Release Package
On Windows with a staged Node runtime in `runtime/node.exe`, this command builds a ZIP and stages a fresh app and demo. Existing installations and same-version archives are protected. For another copy, use a new `-OutputDirectory` and `-InstallRoot`.

```powershell
powershell -ExecutionPolicy Bypass -File scripts\release\build-local-release.ps1 -InstallRoot .. -IncludeDemo
```

To also compile a single `ToughShip-Setup-v1.0.1.exe` installer (requires [Inno Setup 6](https://jrsoftware.org/isinfo.php)):

```powershell
iscc /DAppVersion=3.7.1 /DPublicVersion=1.0.1 windows\installer\ShipSimple.iss
```

---

## Project Structure

| Path | Purpose |
| --- | --- |
| `server.mjs` | Local HTTP server, strict offline CSP headers, API router, and desktop storage wiring |
| `dist/` | Frontend ES modules, CSS design system, ToughShip brand mark (`mark.svg`), geometric icon library (`62` icons), print stylesheets, Customer Display, and Walk-In Kiosk |
| `lib/` | Backend domain modules (shipping, EasyPost, register POS, encrypted stores, DPAPI storage, backups, SQLite index, claims, analytics, CMRA, LAN kiosk) |
| `windows/` | Native C# Windows System Tray launcher (`ShipSimpleTray.cs`), Inno Setup installer (`ShipSimple.iss`), and unattended host scripts |
| `browser-helper/` | Optional Edge / Chrome extension (`ToughShip Carrier Helper`) for filling existing carrier websites without storing carrier passwords |
| `scripts/release/` | Release preflight checker, local release packager, Authenticode signing helpers, and provenance scripts |
| `tests/` | Automated unit, integration, security, print-safety, and browser test suites |
| `docs/` | Illustrated user & API setup manuals, hardware commissioning docs, brand assets, release notes, and validation reports |

---

## Setup & Hardware Guides

- **Full Illustrated Manuals:** **[User & Store Operations Guide](docs/USER-GUIDE.md)** · **[Store Setup, API Keys & Hardware Guide](docs/SETUP-AND-API-KEYS.md)**
- **Installation, Updates & Daily Use:** [Windows Quick Start](docs/Windows-Quick-Start.txt) · [Counter Staff Guide](docs/Counter-Staff-Guide.txt) · [Software Updates & Clean Exit](docs/App-Updates.md) · [Deployment Readiness Checklist](docs/Deployment-Readiness-Checklist.md)
- **Carriers & Payments:** [EasyPost Setup](docs/EasyPost-Setup.md) · [Square Terminal Setup](docs/Square-Terminal.md) · [Multi-Box Carriers](docs/multi-box-carriers.md)
- **Hardware:** [Label, Receipt & Cash Drawer Printing (Zebra, Star, Epson & Universal)](docs/zebra-printing.md) · [UPS 300 DPI Setup](docs/UPS-300-DPI.md) · [USB Scale Setup](docs/Mettler-USB-Scale.md)
- **Multi-Register & Continuity:** [Two-Register Plan](docs/Two-Register-Plan.md) · [Automatic Store Backup & Failover](docs/Automatic-Store-Backup.md) · [Unattended Windows Host](docs/Unattended-Windows-Host.md)
- **Local Demo Docs:** [Counter Features 3.7.1](docs/Counter-Features-3.7.1.md) · [Validation Report 3.7.1](docs/Validation-Report-3.7.1.md) · [Full Changelog](CHANGELOG.md)

---

## Security, Backups & Operational Boundaries

- **Encrypted local data:** Financial, customer, and settings records are stored locally on your Windows PC with DPAPI protection and atomic writes. Keep encrypted portable backups on an external USB drive or synced cloud folder and store the backup passphrase separately.
- **Integer-cent math & audit trails:** All prices, markups, taxes, discounts, and drawer counts use integer cents. Original financial events are retained; reprints retrieve saved labels without purchasing postage again.
- **Explicit store acceptance required:** Live carrier accounts (EasyPost / FedEx / UPS / USPS / DHL), Stripe/Square Terminal card readers, SMTP email, and physical thermal printers/scales require live commissioning on the store's actual equipment before customer use.
- **Independent implementation:** ToughShip uses its own branding and independently implemented code; see [Feature Coverage](docs/PostalPoint-Feature-Coverage.md) for documented boundaries.

---

## Contributing & Security

- Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request (covers our zero-dependency rule, strict offline CSP policy, print-safety rules, and test isolation).
- For security disclosures and architecture details, see [SECURITY.md](SECURITY.md).

## License

**ToughShip Counter** is open-source software licensed under the **[MIT License](LICENSE)**.  
Third-party vendored offline assets (PDF.js, `@cantoo/pdf-lib`, Nodemailer, Node.js runtime, `axe-core`) retain their respective open-source licenses; see **[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)** for full attributions.
