# ShipSimple 3.0.0 — Counter Features

ShipSimple **3.0.0** is the flagship pack-and-ship retail counter OS release built on zero external npm dependencies, Node 24's built-in `node:sqlite`, and native Windows desktop integration.

## Pillar 1 — Unified Full-Frame Counter Shell (`dist/counter-shell-300.*`)
- Persistent top **3.0 Workspace Dock** promoting **Ship**, **Register**, **Shipment Hub**, **Drop-Offs**, **Mailboxes**, and **Analytics** to 1-click full-viewport workspaces (`Alt+1..6`).
- Embedded workspace switcher strip inside active full-frame workspaces for zero-popup context switching, plus live Cart, Action-Needed Hub, and Walk-In Kiosk badges.
- Optional **Full-Frame / Classic Overlay** toggle preserved per browser (`shipsimple-300-fullframe`), strictly `@media screen` isolated so every printout renders pure white.

## Pillar 2 — Global "Scan Anything" Router & 3-Printer Auto-Routing
- **Global Hardware Barcode Wedge Router (`dist/scan-router-core.mjs`, `dist/scan-router-ui.mjs`):** Captures hardware barcode scanner bursts globally (plus `/` manual quick-scan bar) and classifies UPS (`1Z`), USPS (20/22-digit, GS1-128 `420xxxxx94...` auto-stripped, S10 international), FedEx (12/15/20/34/96/DT), DHL, ShipSimple Receipts, Mailboxes (`MB-`/`#`), saved box barcodes, and GS1-validated UPC-A/EAN-13 retail SKUs.
- **3-Printer Auto-Routing & ESC/POS Cash Drawer Kick (`lib/printer-routing.mjs`, `dist/printer-routing-ui.*`):** Assigns dedicated Windows queues for **4×6 Thermal Labels**, **80mm Thermal Receipts**, and **Letter Laser/Inkjet Documents**, plus raw `winspool.drv` ESC/POS 80mm receipt printing and RJ-11 Pin 2 / Pin 5 cash drawer kick (`GET/POST /api/printer-routing`, `/kick-drawer`, `/test-receipt`).

## Pillar 3 — Local QR Counter Kiosk & Direct SMTP Dispatch Bridge
- **Zero-Cloud Counter Kiosk (`lib/kiosk-queue.mjs`, `dist/kiosk.*`, `dist/qr-svg-core.mjs`, `dist/kiosk-queue-ui.*`):** Local customer check-in screen (`/kiosk.html`) with pure offline ISO/IEC 18004 SVG QR code generator and printable Counter QR Sign. Walk-in customers receive a ticket (`K-xxxx`) and clerks load every sender, recipient, contents, declared value, and signature field into the Ship form in 1 click.
- **Direct SMTP Dispatch Bridge (`dist/mailbox-notify-ui.mjs`):** Connects the Pickup & Hold Alert Center directly to the store's encrypted SMTP outbox (`/api/notifications/*`) with live SMTP status and 1-click SMTP dispatch buttons.

## Pillar 4 — Built-In `node:sqlite` WAL Fast Index & Native Tray 3.0
- **`node:sqlite` WAL Search Index (`lib/sqlite-index.mjs`):** Uses Node 24's built-in `node:sqlite` (`PRAGMA journal_mode = WAL`) in a sibling index directory (`<store>-Index/search-index.sqlite`) for instant ranked lookups across shipments, register receipts, drop-off intakes, mailbox holds, and carrier claims (`GET /api/search/fast`, `GET /api/search/stats`, `POST /api/search/rebuild`) plus atomic `VACUUM INTO` snapshots.
- **Native Windows Tray `ShipSimple.exe` 3.0 (`windows/native-tray/ShipSimpleTray.cs`):** Adds **Open Customer Display (Monitor 2)** with automatic `Screen.AllScreens` secondary-display positioning and **Open Customer Kiosk (Tablet / QR)**.
