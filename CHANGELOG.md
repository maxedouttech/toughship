# Changelog

All notable changes to **ToughShip Counter** ([toughship.io](https://toughship.io)) are documented here. Detailed version-specific feature guides and validation reports live in [`docs/`](docs/).

---

## [3.7.1] — 2026-12-09

ToughShip [v1.0.1 for Windows](https://github.com/maxedouttech/toughship/releases/tag/v1.0.1) is build 3.7.1. This build includes the checkout, receipt reprinting, inventory import, mailbox and recovery changes reviewed on December 9. [Counter features](docs/Counter-Features-3.7.1.md) · [Validation report](docs/Validation-Report-3.7.1.md)

## [3.7.0] — 2026-12-01
### Rebrand & Open-Source Release
- **Welcome to ToughShip (`www.toughship.io`):** *"Built Like a Tank. Easy as a Tap."* Full user-facing rebrand across the counter UI, Windows native tray launcher (with a new GDI+ armored cargo-ship icon), Inno Setup 6 installer (`ToughShip-Setup-3.7.0`), Chrome/Edge Carrier Helper extension, and all documentation.
- **New Brand Identity:** Designed a new armored cargo-ship SVG mark (`dist/mark.svg`, `docs/images/toughship-logo.svg`) and GitHub hero banner (`docs/images/toughship-hero.jpg`).
- **Universal Label, Receipt & Cash Drawer Hardware Engine:** Expanded direct hardware support beyond Zebra ZD421 to **all Zebra ZPL models**, **Star Micronics** (TSP100/TSP143/TSP143III futurePRNT native **Star Graphic Mode**, TSP143IV/TSP650II/TSP700II/TSP800II/mC-Print2/mC-Print3/mC-Label2/mC-Label3/mPOP/SP700 **Star Line / StarPRNT** & **Star Raster**), **Epson** (TM-T88/T20/m30/m10/U220 **ESC/POS**, TM-L90/TM-L100 label+receipt with **ESC/POS Raster** `GS v 0` + `FF`, **ColorWorks** CW-C4000/C6000/C6500/TM-C3500/C7500), **Rollo**, **DYMO 4XL/5XL**, **Brother QL/TD**, **MUNBYN**, **Bixolon**, **TSC**, **Honeywell**, and any physical Windows printer via native Win32 RAW + Win32 GDI (`StartDocW` + `NearestNeighbor`) spooling, carrier-native 4×6 PNG labels, `80mm`/`58mm` roll support, and automatic Epson (`ESC p`) vs. Star (`BEL`/`SUB`) RJ-11 cash drawer kick pulses.
- **MIT Open-Source Release:** Added [`LICENSE`](LICENSE) (MIT License) and [`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md), verified zero real credentials or customer PII in the repository, and refreshed all 22 live screenshots across `README.md`, `docs/USER-GUIDE.md`, and `docs/SETUP-AND-API-KEYS.md` against ToughShip `3.7.0`.
- **Guaranteed Clean Exit & One-Click GitHub OTA Updates:** Hardened `ToughShip.exe` (`windows/native-tray/ShipSimpleTray.cs`) with a Win32 Job Object (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`), `--shutdown` IPC event, browser window presence tracking (`lib/desktop-lifecycle.mjs`, `dist/lifecycle-client.mjs`) so closing the last ToughShip window cleanly stops both the server and tray app (with an optional tray toggle to keep running in the background, plus automatic keep-alive when serving multi-register store hubs), pre-install clean shutdown + `/LAUNCHAFTER` silent relaunch in `ShipSimple.iss`, and a SHA-256-verified 1-click GitHub Releases updater (`lib/github-ota.mjs`, `lib/github-ota-api.mjs`, `dist/ota-updates-ui.mjs`).
- **Backwards-Compatible Upgrades:** Preserved `%LOCALAPPDATA%\ShipSimple` store storage, protocol headers, DOM event prefixes, and launcher filenames so upgrading stores keep all existing records without migration.
- See [Counter-Features-3.7.0.md](docs/Counter-Features-3.7.0.md) and [Validation-Report-3.7.0.md](docs/Validation-Report-3.7.0.md).

## [3.6.4] — 2026-12-01
### Added & Improved
- **Tools & Setup UI Polish:** Upgraded the 9 everyday `Tools & setup` buttons into clean 2-column cards with `36px` tinted icon badges, plain-English 1-line subtitles, hover lift, uppercase section headings, and a compact collapsible `Specialty & quick shortcuts` drawer.
- **Legacy Workspace Modernization:** Harmonized older 2.x dialogs (`Customer messages`, `Labels & tools`, `Customers, invoices & services`, `Bookkeeper export`, `Shipping sales & costs`, `Printers & equipment`, `Reports Hub`, `Count stock`, `Backups`, `Form 1583`, `Stock & orders`, `Make a store label`) with refined typography, `1px` borders, segmented tab strips, calm notice banners, and compact headers tailored for `1366×768` counters.
- **Live QA Refinements:** Fixed synchronous dialog-to-dialog back-history tracking (`Customers → Customer messages → Back`), automatic re-organization of late-injected tool buttons on popover open, empty-filter Quick Jump helper, and clean single-row masthead alignment.
- See [Counter-Features-3.6.4.md](docs/Counter-Features-3.6.4.md) and [Validation-Report-3.6.4.md](docs/Validation-Report-3.6.4.md).

## [3.6.3] — 2026-12-01
### Added
- **Universal `← Back to [Last Screen]` Navigation Bar:** Automatic dialog-to-dialog history stack across 50+ counter dialogs with breadcrumb trail, `Alt+←` shortcut, dirty-form & `aria-busy` safety, automatic clearing on employee switch, and `@media print` isolation.
- See [Counter-Features-3.6.3.md](docs/Counter-Features-3.6.3.md) and [Validation-Report-3.6.3.md](docs/Validation-Report-3.6.3.md).

## [3.6.2] — 2026-12-01
### Added
- **Complete Quick Jump (`Ctrl+K` / `F2`):** Expanded from 25 legacy entries to 55+ commands plus dynamic DOM fallback covering Kiosk Mode & Phone Wi-Fi QR switches, Customer Kiosk Tablet Screen, Full-Screen/Popups toggle, Easy Mode/Compact toggle, Light/Dark Mode, Large Text, On-Screen Number Pad, Notary/Shredding, Closing Checklist, EasyPost Services, Retail Photos/Stock, and all 3.x tools with live status badges and forgiving hyphen/compound search.
- See [Counter-Features-3.6.2.md](docs/Counter-Features-3.6.2.md) and [Validation-Report-3.6.2.md](docs/Validation-Report-3.6.2.md).

## [3.6.1] — 2026-12-01
### Improved
- **Consolidated `Tools & setup` & `More ▾` Menus:** Reduced `Tools & setup` from 28 immediately visible buttons down to 9 everyday non-duplicate tools in 2 groups + instant search filter + collapsed `Specialty & quick shortcuts` drawer; reorganized top-bar `More ▾` into 2 scannable groups + compact 2-pill footer; hid redundant sub-toolbar `Shipment Hub` button.
- See [Counter-Features-3.6.1.md](docs/Counter-Features-3.6.1.md) and [Validation-Report-3.6.1.md](docs/Validation-Report-3.6.1.md).

## [3.6.0] — 2026-12-01
### Added
- **Add / Remove EasyPost Shipping Services on Prices & Payment:** Owner-protected manager (`lib/easypost-services.mjs`, `dist/easypost-services-ui.mjs`) to toggle carriers and individual services on/off or add custom services with live quote filtering and manual carrier card synchronization.
- See [Counter-Features-3.6.0.md](docs/Counter-Features-3.6.0.md) and [Validation-Report-3.6.0.md](docs/Validation-Report-3.6.0.md).

## [3.5.1] — 2026-12-01
### Fixed & Added
- **Grandpa-Simple 1-Tap Notary & Quick Services:** Fixed Notary/Shredding posting to canonical `POST /api/register/carts/:id/service` (`expectedRevision` + `requestId`), added big 1-tap service tiles directly inside Register (`Notary`, `Passport Photo`, `Fax`, `Scan`, `Copy`, `Shredding`), rebuilt the Quick Services screen with visual cards and `−`/`+` steppers, and fixed Notary Logbook `Add Notary to Register`.
- See [Counter-Features-3.5.1.md](docs/Counter-Features-3.5.1.md) and [Validation-Report-3.5.1.md](docs/Validation-Report-3.5.1.md).

## [3.5.0] — 2026-12-01
### Added
- **Guided 5-Step End-of-Day Store Closing Checklist** (`closing-checklist-ui.*`).
- **1-Click `Hold Customer & Help Next`** with named saved drafts & reliable draft reload.
- **1-Click `Ship Again` (Clone)** from Shipment Hub.
- **Monitor 2 Customer Display Hazmat & Shipping Terms Acceptance** + auto-returning inline Owner PIN unlock.
- See [Counter-Features-3.5.0.md](docs/Counter-Features-3.5.0.md) and [Validation-Report-3.5.0.md](docs/Validation-Report-3.5.0.md).

## [3.4.0] — 2026-12-01
### Added
- **Visual Retail Catalog:** CSP-safe (`FileReader` data URL) item photo uploads with automatic square thumbnail cropping, 18 built-in geometric icons, 8 tile colors, and category-level visual inheritance stored in an atomic sidecar (`lib/catalog-visuals.mjs`).
- See [Counter-Features-3.4.0.md](docs/Counter-Features-3.4.0.md) and [Validation-Report-3.4.0.md](docs/Validation-Report-3.4.0.md).

## [3.3.0 – 3.3.1] — 2026-11-30
### Added & Improved
- **Day-1 Clerk Easy Mode:** 4 big quick-start cards, live sequential 4-step counter coach, plain-English **How Do I…?** guide, and full 11-screen `1366×768` launch-readiness QA polish pass.
- See [Counter-Features-3.3.0.md](docs/Counter-Features-3.3.0.md) and [Counter-Features-3.3.1.md](docs/Counter-Features-3.3.1.md).

## [3.2.0] — 2026-11-30
### Added
- Customer Display live Rate Cards (zero wholesale leakage), USPS CMRA Form 1583 Radar & Monthly Mailbox Renewal Batch, and USB Scale Shredding-by-the-Pound tiers & Quick Services.
- See [Counter-Features-3.2.0.md](docs/Counter-Features-3.2.0.md).

## [3.1.0] — 2026-11-30
### Added
- 2D PDF417 carrier label parser, Weekly Carrier Invoice CSV Surcharge Audit, Isolated LAN Kiosk Server, Auto-Print 80mm ESC/POS Receipt + Cash Drawer Kick, and Split-Tender checkout.
- See [Counter-Features-3.1.0.md](docs/Counter-Features-3.1.0.md).

## [3.0.0] — 2026-11-30
### Added
- Unified Full-Frame Counter Shell, Scan-Anything Barcode Router (`/`), Printer Auto-Routing, Pure Offline QR Generator & Walk-In Customer Kiosk Queue, and built-in `node:sqlite` WAL Search Index.
- See [Counter-Features-3.0.0.md](docs/Counter-Features-3.0.0.md).

## [2.5.0 – 2.54.0] — Historical Milestones
- **2.54.0:** Unified Professional Printout System (`dist/print-documents.css`) and whole-`dist/` icon integrity verification.
- **2.53.0:** Freight / LTL & Custom Crating Calculator (18-tier NMFC density class) and End-of-Shift Z-Report & Cash Drawer Denomination Counter.
- **2.52.0:** Commercial Invoice & 40+ HS Tariff Helper, Live Store Analytics & Peak Hours Heatmap, Customer Pickup & Hold Alert Center.
- **2.51.0:** Carrier Claims Manager, Quick Command Palette (`Ctrl+K`), Smart Box Fitter & DIM Weight Optimizer, Customer Quote Sheet.
- **2.50.0:** Native Windows System Tray Launcher (`ShipSimple.exe`), Inno Setup 6 installer, Automated Offsite/USB Encrypted Backup Sync, Customer Display Touch Signature, Drop-Off Commission Reconciliation.
- **2.47.0 – 2.49.0:** Modern UI/UX Design Pass (62 geometric icons, 5 store accents, Obsidian Dark Mode), Shipment Hub fulfillment command center, non-blocking Practice Mode & Spotlight Coach.
- **2.43.0 – 2.46.0:** Multi-shipment carts, QuickBooks/Xero exports, Electronic Notary Logbook, Stripe & Square Terminal readers, multi-carrier batch drop-offs, preflight release pipeline.
- **2.5.0 – 2.42.x:** Multi-register LAN hub (up to 16 registers), failover store continuity, DPAPI encrypted storage, color-coded mailbox wall, retail barcode stickers, USB HIDPOS scales, and guided setup wizard.
