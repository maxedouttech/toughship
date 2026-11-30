# ShipSimple 2.54.0 — Counter Features & Print Polish Guide

ShipSimple 2.54.0 resolves the Shipment Hub / Command Palette launch regression and elevates every printed receipt, manifest, invoice, work order, and report across the application into one cohesive, print-shop-grade standard.

## 1. Shipment Hub & Command Palette Fix + Whole-App Icon Integrity Guard
- Fixed invalid icon names (`'print'` → `'printer'` in `dist/shipment-hub-ui.mjs` and `'shipping'` / `'print'` / `'returns'` / `'desktop'` in `dist/command-palette-ui.mjs`) that threw during initialization and prevented the **Shipment Hub** dialog, **Quick Command Palette (`Ctrl+K`)**, and **Shift KPI Bar** from opening.
- Added automated static verification in `tests/print-and-icons-254.test.mjs` scanning every `dist/*.mjs` module against `COUNTER_ICON_NAMES` so unknown icon names can never ship again.

## 2. Unified Professional Printouts Across the Entire App (`dist/print-documents.css`)
- **Print-Safe Structure Everywhere:** Repeating `<thead>` headers on multi-page tables, `break-inside: avoid` on table rows and signature blocks, crisp `tabular-nums` alignment on all currency/weights, sharp monospace tracking numbers & HS codes, and high-contrast B&W laser/inkjet + thermal clarity.
- **Register & Customer Receipts:** Crisp dark header rules, subtle bordered table headers, highlighted Grand Total bars, and preserved `4 × 6` thermal formatting.
- **Drop-Off & Batch Custody Receipts:** Inverted high-contrast **PREPAID DROP-OFF CUSTODY RECEIPT** badge, structured metadata card, bordered carrier group sections, and clear custody disclaimer.
- **4 × 6 Packing Bench Work Slip:** Inverted header banner, box DIM/surcharge alerts, bench checklist, and a dedicated **Packed by / Final Wt / Final L×W×H / Box SKU** fill-in box.
- **End-of-Day Carrier Handover Manifest:** Full store address & phone letterhead, boxed `TOTAL STAGED` badge, zebra-striped carrier tracking checklist, and a bordered **Driver Verification & Sign-Off** card with verified piece count.
- **Customer Shipping Estimate Quote Sheet:** Full store letterhead, unique `EST-...` reference number, highlighted selected option row, and customer-only pricing.
- **International Commercial Invoice:** Explicit **Print 3 signed copies** export banner, structured exporter/consignee cards, full HS tariff table, and formal shipper certification block.
- **Freight / LTL & Custom Crating Work Order:** Full store letterhead, NMFC Freight Class badge, itemized build specs, and a **Customer Approval Signature & Deposit** box.
- **End-of-Shift Z-Report:** Added **Letter (8.5 × 11") / Thermal (80mm)** paper selector, structured **Bill & Coin Denomination Breakdown Table**, highlighted Over/Short reconciliation badge, **Net Cash Deposit to Safe** line, and Cashier/Manager sign-off block.
- **Reports Hub & Customer A/R Invoices:** Clean letterhead dividers, boxed KPI summary strips, repeating headers, and subtle zebra-striped tables.
