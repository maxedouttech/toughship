# ShipSimple 3.1.0 — Zero-Friction Counter & Profit Guard

ShipSimple **3.1.0** closes the live counter automation loops and adds carrier profit-leak auditing:

- **Auto-Print 80mm ESC/POS Receipt & Auto-Kick Cash Drawer (`lib/printer-routing.mjs`, `dist/register-ui.mjs`):** Completing a Cash sale automatically sends the authoritative saved sale to the configured 80mm thermal receipt printer (`POST /api/printer-routing/print-sale`) and fires the RJ-11 cash drawer kick when auto-kick is enabled. Completed receipts also include 1-click **80mm Thermal** and **Open drawer** buttons.
- **Isolated Opt-In LAN Kiosk Server (`lib/kiosk-lan-server.mjs`, `lib/kiosk-queue.mjs`, `dist/kiosk-queue-ui.mjs`):** Owner-toggled isolated HTTP listener (`POST /api/kiosk/lan`) exposing *only* `/kiosk.html` + `/api/kiosk/info` + `/api/kiosk/submit` with per-IP rate limiting and strict 404 blocking on every store/admin endpoint—so walk-in customers on store Wi-Fi can scan the counter QR code from their own phones.
- **2D PDF417 Carrier Label Parsing (`dist/scan-router-core.mjs`):** Parses ANSI MH10.8.2 (`[)>\x1e01...`) 2D PDF417 UPS and FedEx shipping label barcodes directly from a 2D USB scanner.
- **Carrier Invoice Audit & Profit-Leak Catcher (`lib/carrier-audit-core.mjs`, `dist/carrier-audit-ui.*`, `POST /api/reports/carrier-audit`):** Imports weekly UPS/FedEx billing CSVs, matches against saved ShipSimple shipments, flags DIM re-bills, residential/AHS/address surcharges, and margin-loss shipments, and exports formula-safe Audit CSV + pure-white printable Audit Reports.
- **Split-Tender Cash + Card Calculator (`dist/register-split-tender-core.mjs`, `dist/register-ui.mjs`):** Exact integer-cent split calculator right inside Register checkout.
