# ShipSimple 2.52.0 — Counter Features Guide

ShipSimple 2.52.0 expands international shipping, owner business intelligence, and customer pickup follow-up.

## 1. International HS Tariff Code Helper & Printable Commercial Invoice
- **Access:** **All tools → Shipping & returns → Commercial invoice & HS codes**, the **Open HS Tariff Helper & Commercial Invoice** button inside the Step 1 International Shipping notice, or `Ctrl+K`.
- **Offline 6-Digit HS Code Lookup:** Search 40+ common Schedule B / HS tariff codes by everyday terms (*sneakers*, *laptop*, *t-shirt*, *coffee*, *vitamins*, *watch*, *auto parts*), complete with lithium-battery, fragile, and restricted-item cautions.
- **Destination Duty Previews & Commercial Invoice Printout:** Displays destination de minimis duty/VAT guidance (Canada, Mexico, UK, EU, Australia, Japan) and prints a clean Commercial Invoice pre-filled from Step 1 sender & recipient details with shipper certification and signature block.

## 2. Live Store Analytics & Peak Hours Dashboard
- **Access:** **Reports Hub → Store analytics dashboard**, `Alt+6`, or `Ctrl+K`.
- **Owner-Protected Metrics (`7d / 14d / 30d / 90d`):**
  - Headline KPIs: Net Revenue, Sale Count & Avg Ticket, Total Packages Handled (Outbound / Drop-offs / Returns), Busiest Counter Hour, and Active Mailboxes.
  - Interactive pure-SVG **Daily Net Revenue Trend** bar chart (zero external libraries).
  - **Carrier Package Share** bars (UPS, FedEx, USPS, DHL).
  - **7 AM – 7 PM Counter Peak Hours Heatmap** combining checkouts and package intakes for shift planning.
  - **Top Revenue Categories** + formula-safe CSV export (`GET /api/reports/analytics?format=csv`).

## 3. Customer Pickup & Hold Alert Center
- **Access:** **All tools → Customers & mailboxes → Pickup & hold alerts** or `Ctrl+K`.
- Automatically loads all waiting `customer_pickup` holds and selects the appropriate follow-up tone by age (*New arrival*, *7-day friendly reminder*, or *14+ day final pickup notice*).
- Offers **1-click Copy SMS**, **`mailto:` Email Draft**, and a **Copy Daily Hold Digest** grouped by priority aged holds (7+ days) and recent arrivals.
