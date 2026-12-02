# ShipSimple Counter 3.5.0 — Real-World Counter Operations & Closing Readiness

ShipSimple **3.5.0** closes the final everyday operational gaps pack-and-ship stores face during live customer rushes and 6:00 PM closing shifts.

## Highlights

1. **Guided 5-Step End-of-Day Store Closing Checklist (`dist/closing-checklist-ui.*`, `dist/closing-checklist-core.mjs`)**
   - Accessible in 1 click from `More ▾ → Close the Store (End-of-Day)` and `How Do I…?`.
   - Automatically checks live store state across all 5 closing duties:
     1. **Carrier Pickup & End-of-Day Paperwork** (today's shipments & drop-offs awaiting handoff)
     2. **Unfinished / Parked Register Sales** (exact count of open unpaid carts)
     3. **Count & Close Cash Drawer Shift** (live till shift open/closed check)
     4. **Daily Z-Report & Sales Totals**
     5. **Daily Encrypted Store Backup** (verifies whether today's backup ran)
   - Includes a live progress bar, direct 1-click jump buttons to each screen, and a pure-white printable **End-of-Day Closing Sign-Off Sheet** for clerk and manager signatures.
2. **1-Click "Hold Customer & Help Next" (`dist/shipment-draft-ui.mjs`, `dist/repeat-shipment-core.mjs`)**
   - When a customer steps away mid-shipment (e.g. checking an apartment number or running to the car), clerks click **Hold Customer & Help Next** to park the customer under a clear name & destination label (e.g., `Sarah Jenkins → Marcus Lee (Seattle, WA)`) and start the next customer immediately — then click **Resume customer** when they return.
3. **1-Click "Ship Again (Clone)" in All Shipments (`dist/shipment-hub-ui.mjs`, `dist/repeat-shipment-core.mjs`)**
   - Repeat customers' saved shipments can now be cloned in 1 click into the shipping form (sender, recipient, box dimensions, weights, contents, declared value, and signature preference) while strictly stripping old tracking numbers, labels, and paid receipts.
4. **Customer-Facing Hazmat, Declared-Value & Packing Terms Acceptance on Monitor 2 (`dist/customer-display.*`, `dist/customer-display-confirm.mjs`)**
   - Adds two touch-friendly legal protection checkboxes directly above the digital signature pad on Monitor 2: undeclared hazmat declaration + address/declared-value/packing responsibility confirmation (`Customer-packed box` vs `Store-packed by counter staff`).
5. **Auto-Returning Inline Owner PIN Unlock (`dist/store-analytics-ui.mjs`, `dist/cmra-renewal-ui.mjs`, `dist/carrier-audit-ui.mjs`)**
   - Unlocking Owner PIN from `Sales & Store Reports`, `Mailbox IDs & Monthly Renewals`, or `Check Carrier Bills` automatically closes Store Setup and returns straight to the requested report without re-locking or extra navigation.
