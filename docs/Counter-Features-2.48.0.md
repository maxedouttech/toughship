# ShipSimple 2.48.0 — Shipment Hub (Unified Fulfillment Command Center)

Version 2.48.0 adds **Shipment Hub**, a single Nexus-inspired command center directly accessible from the top counter toolbar (**Shipment Hub**) and the live Shift KPI strip (**Labels to print**).

## Key Capabilities

1. **Unified Store-Wide Visibility (`lib/shipment-hub.mjs`, `GET /api/operations/shipment-hub`)**
   - Combines every **outbound shipment**, **prepaid return**, **carrier drop-off**, **customer/mailbox hold**, and **unpaid shipping cart** into one deduplicated, priority-sorted queue.
   - Automatically flags what needs attention first (*Take payment*, *Pack box*, *Print / check label*, *Check in boxes*, *Review duplicate tracking / issue*).
2. **Live Pipeline KPI Cards**
   - **Needs Action:** Live count plus instant breakdown (`unpaid · to pack · label · to check in · issue`).
   - **Ready for Carrier:** Staged box count with per-carrier breakdown (`UPS · FedEx · USPS · DHL`).
   - **Customer Holds:** Held package count with automatic 7+ day aging alert.
   - **Completed Today:** Today's handed-off / picked-up count plus recent history total.
   - Clicking any KPI card filters the table directly to that queue.
3. **Fast Filtering, Search & CSV Export**
   - Segmented workflow tabs (*All Active*, *Needs Action*, *Ready for Carrier*, *Customer Holds*, *Completed*), carrier toggle pills (*UPS*, *FedEx*, *USPS*, *DHL*), shipment type filter, and instant scan/text search across customer, tracking #, destination, shelf, and reference.
   - **Export CSV** (`GET /api/operations/shipment-hub/export`) downloads a formula-safe daily operations manifest of the current filtered queue.
4. **Master-Detail Inspector & 1-Click Next Steps (`dist/shipment-hub-ui.mjs`, `dist/shipment-hub-ui.css`)**
   - Clicking any row opens a live right-hand inspector showing a **5-step visual fulfillment timeline** (*Created → Paid → Labeled → In store → Handed off*), clear *"What needs to be done"* callout, copyable tracking numbers, weight/service/destination/price facts, and direct 1-click actions (including **inline box check-in** right from the Hub).
