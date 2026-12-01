# ShipSimple Counter 3.3.1 — Launch-Readiness QA & Visual Polish

ShipSimple **3.3.1** is a dedicated launch-readiness quality assurance and visual polish release following an end-to-end live click-through of all 11 counter, back-office, kiosk, and customer-display screens at `1366×768` plus automated verification.

## Visual & Usability Polish Fixes

1. **True Full-Width Full-Frame Workspaces (0px Right Gap)**
   - Raised specificity on Full-Frame dialog overrides in `dist/counter-shell-300.css` so every Full-Frame workspace (`Register`, `Drop-Offs`, `All Shipments`, `Mailboxes`, `CMRA & Renewals`, `Check Carrier Bills`, `Sales & Store Reports`, `Shredding & Quick Services`) spans the entire viewport edge-to-edge without an `86px` right-side gap at `1366×768`.
2. **Single-Row Top Workspace Dock & High-Contrast Active States**
   - Tightened top-dock tab/tool spacing so all 5 primary tabs (`Ship`, `Register`, `Drop-Offs`, `All Shipments`, `Mailboxes`) and 4 tools (`Scan Barcode`, `Walk-In Line`, `How Do I…?`, `More ▾`) stay on a single crisp row at `1366×768`, even when active cart/drop-off badges appear.
   - Improved contrast on active workspace pills, Full-Frame switcher icons, active Store Analytics date-range pills (`30d`), and active Mailboxes tabs.
3. **Aligned 3-Step Live Counter Coach & Wider "How Do I…?" Guide**
   - Aligned the Live Next-Step Coach (`Step 1 of 3` → `Step 3 of 3`) directly with the 3-step `Shipment steps` bar (`1 Addresses`, `2 Boxes`, `3 Prices & payment`).
   - Expanded `#ss3-how-do-i-dialog` to `860px` with non-wrapping action buttons so all 6 everyday scenarios stay clean on one line.
4. **Back-Office & Counter Polish**
   - **Sales & Store Reports:** Avoids firing `/api/reports/analytics` before Owner PIN unlock (eliminating premature HTTP `401` console noise) and capitalizes revenue category labels (`Products`).
   - **Check Carrier Bills:** Replaced the raw OS file input with a styled `Choose Carrier CSV File` button, added KPI spacing, and clarified unmatched-vs-matched invoice audit banners.
   - **Mailboxes & CMRA:** Right-aligned numeric renewal headers (`Renewal`, `Late Fee`, `Total Due`), formatted `pending_payment` as `Pending Payment`, added spacing below KPI cards, and kept `Print Report` on row 1.
   - **Shredding & Quick Services:** Fixed singular/plural unit grammar (`1 signature`) and tightened spacing so `Add Service to Register` sits comfortably above the fold at `1366×768`.
   - **Register & Scan Bar:** Made Split Tender's `Cash portion ($)` placeholder dynamically match half the active cart total, stretched the grand-total bar cleanly, and shortened the `Scan Barcode` placeholder so it never clips.
   - **More ▾ Menu:** Added a clear `Screen Preference` section header above `Window Style: Full Screen`.
