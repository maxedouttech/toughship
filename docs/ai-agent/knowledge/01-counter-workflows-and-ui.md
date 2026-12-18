# 01 — ToughShip Counter Workflows, UI Navigation & Daily Operations

**Applies to:** ToughShip Counter Windows v1.0.3 (build 3.7.3).
**Core design:** Local-first Windows 11 pack-and-ship register where shipping quotes, packing materials, retail items, quick counter services, drop-off fees, and mailbox renewals can all combine into **one linked Register payment and one customer receipt**.

---

## 1. Navigation Map & Keyboard Shortcuts

### Top Bar & Primary Workspaces
- **Ship** (`Alt+1`) — 3-step shipping flow: **Addresses** → **Boxes** → **Prices & payment**.
- **All Shipments** (`Alt+2`, Shipment Hub) — Board of active shipments, ready labels, tracking status, 1-click **Ship Again (Clone)**, and end-of-day carrier manifests.
- **Register** (`Alt+3`) — Retail POS, linked shipping/drop-off/mailbox checkouts, **Quick counter services**, **Unfinished sales**, **Saved sales**, and cash drawer management.
- **Drop-Offs** (`Alt+4`) — Prepaid shipping labels (single or **Batch drop-off (mixed carriers)**), QR/return codes, customer label PDF/image printing, and printing/packing fees.
- **Mailboxes** — Mailbox wall & list, rentals/renewals, incoming package intake/pickup, forwarding requests, and CMRA Form 1583 tools.
- **Tools & setup** — Consolidated 9-card everyday menu (**Counter tools** + **Store & setup**) with instant **Filter tools…** search and a collapsed **Specialty & quick shortcuts** drawer.
- **More ▾** — Streamlined 2-group menu (**Daily Counter** + **Owner & Back Office**) including **Close the Store (End-of-Day)**, **Printers & Cash Drawer**, and **Window: Full Screen**.
- **How Do I…?** — Built-in plain-English clerk instructions and Easy Mode toggle.

### Complete Keyboard Shortcuts
| Shortcut | Action |
| --- | --- |
| `Ctrl+K` or `F2` | Open **Quick Jump** (fuzzy search across 55+ screens, tools, and live mode switches) |
| `Alt+1` | **Ship** (New shipment) |
| `Alt+2` | **All Shipments** (Shipment Hub) |
| `Alt+3` | **Register** (POS) |
| `Alt+4` | **Drop-Offs** (Prepaid returns & intake) |
| `Alt+5` | **Carrier Claims Manager** |
| `Alt+6` | **Store Analytics Dashboard** |
| `Alt+7` | **End-of-Shift Z-Report & Cash Drawer Counter** |
| `Alt+B` | **Smart Box Fitter & DIM Weight Optimizer** |
| `/` | **Scan Barcode / Universal Lookup** (tracking #, SKU/UPC, mailbox, or receipt) |
| `Alt+←` | **← Back to [Previous Screen]** (universal back navigation across dialogs) |
| `F1` | **Quick Guide, Display Preferences & Shortcuts** |
| `Esc` | Close active popup / Quick Jump |

### Mode & Accessibility Toggles (Instant via `Ctrl+K`)
Quick Jump shows live status pills (`ON`/`OFF`, `Dark`/`Light`, `Full Screen`/`Popups`, `Wi-Fi ON`/`Local only`) for:
- **Easy Mode / Compact Mode** (shows/hides 4 big quick-start buttons and live step-by-step coach)
- **Window Mode** (**Full Screen** kiosk workspace vs. floating **Popups**)
- **Light / Dark Mode**, **Large Text & Bigger Buttons**, and **On-Screen Number Pad** (touchscreen numeric keypad for weight/size/price fields)
- **Workspace Layout Presets** (`Tools & setup` / `Ctrl+K` → `workspace`): **Standard**, **Shipping**, **Retail**, or **Mailboxes** — changes shortcut prominence only; never alters employee, cart, drawer, or permissions.

---

## 2. Starting a Shift, Staff Roles & Permissions

### Shift Start Routine
1. Open **ToughShip Counter**, choose your name, and enter your **personal employee PIN**. Verify your name and the correct register in the header.
2. **Sign-in ≠ Clock-in:** If the store tracks hours, open **Time Clock** (`Ctrl+K` → `clock`) to **Clock in**, take breaks, or **Clock out**. Switching employees or locking the register does **not** clock you out.
3. **Starting Cash Drawer:** Signing in does not start a drawer shift. An authorized employee opens **Register → Start cash drawer shift** (or **Enter starting cash**), counts the starting cash in **this physical drawer**, and saves it.

### Staff Roles, Capabilities & Two-Person Approvals
Configured by Owner in **Store settings → Staff & equipment → Staff PINs & permissions**:
- **6 Built-In Roles:**
  - `counter` — `counter`, `refunds`, `discounts`
  - `shift_lead` — `counter`, `reports`, `refunds`, `discounts`, `cash_management`, `approve_actions`
  - `supervisor` — all capabilities except `cost_view`, `printer_test`, `customer_admin`
  - `inventory_manager` — `catalog`, `inventory_receive`, `stock_count`
  - `bookkeeper` — `reports`
  - `receiving` — `inventory_receive`
- **All 12 Granular Capabilities:** `counter`, `reports`, `refunds`, `discounts`, `catalog`, `inventory_receive`, `stock_count`, `printer_test`, `customer_admin`, `cash_management`, `cost_view`, `approve_actions`.
- **Two-Person Action Approvals:** When Owner sets `refundApprovalAboveCents` or `discountApprovalAboveCents`, actions above that threshold require a **different** active employee (`operator !== approver`) with `approve_actions` to enter their PIN. Approval grants are single-use, bound to exact amount/sale/line/station, and expire in **120 seconds**.
- **Security Rules:** Never share or borrow PINs. PIN lockout triggers after **5 failed attempts for 15 minutes**. Changing an employee's PIN, role, permissions, or active status immediately terminates their active sessions (`authVersion` bump). Switching employees automatically closes the previous employee's private views and clears pickup identity verification.

### Practice / Training Mode
- Press `Ctrl+K`, type `practice`, and open **Practice / Training Mode** (or **Help & practice**).
- Runs against synthetic sample data—ideal for training new clerks on shipping, register sales, drop-offs, and mailboxes. **Never** use Practice Mode as a real payment or hardware test (real payments/printers must be tested in the store's live/provider test tools).

---

## 3. Shipping a Package (Counter Flow)

1. Open **Ship** (`Alt+1`).
2. **Addresses:** Enter sender name, phone, and return address (kept separate from recipient). Choose destination **country first** for international shipments; enter ZIP/postal code for suggestions (`Enter` advances fields).
   - **Veteran watch-out:** Always compare suggested address corrections side-by-side with what the customer wrote—especially if a suggestion **omits an apartment or suite number**. Confirm with the customer before accepting.
   - Check **Save recipient for next time** if the customer wants it stored.
   - Optional: Send the address to **Customer Display (Monitor 2)** (`Send Delivery Address to Customer Display`) so the customer verifies and signs the address + hazmat & packing responsibility terms (`Customer-packed box` vs. `Store-packed by counter staff`).
3. **Boxes:** Weigh each packed box (wait for the scale to settle) and enter **outside dimensions** (L × W × H).
   - Use **+ Add another box** for multi-box shipments (up to **20 boxes**).
   - Use **Smart Box Fitter** (`Alt+B`) to pick the tightest box and avoid DIM/oversize surcharges. Applying a recommended box size **keeps the packed weight** and clears any previously scanned carton charge.
   - Add packing materials and packing labor under this shipment.
   - Check contents screening (batteries, liquids/aerosols, chemicals/fuel, dry ice, food/plants/animals, medicine/biological, regulated goods). Flagged/refused items log an immutable contents review record and print a `PACKAGE NOT ACCEPTED. NO POSTAGE BOUGHT` referral sheet.
4. **Prices & Payment:**
   - **Automatic (EasyPost / Direct API):** Review eligible services returned with store markup already applied. Optionally click **Show rate options on customer display** (Monitor 2) or print a **Customer Quote Sheet** (`Ctrl+K` → `quote sheet`).
   - **Carrier Website Mode:** Enter the carrier's total cost for **all** boxes; ToughShip applies the store's markup/pricing rules.
   - Owner can hide/show carriers or services right from this screen via **Add / Remove Services**.
   - **Preview label** shows an address proof (box 1..N via **Choose a box**) before buying postage.
5. **Save & Pay Once in Register:** Save the shipment and follow its payment prompt (**Open saved sale** in **Register**). Add any tape, envelopes, or retail items to that **same cart**, verify tax and total, and take payment **once**.
6. **Buy & Print Labels:** Return from the paid receipt to the saved shipment.
   - **Automatic:** Buy postage and print one label per physical box.
   - **Carrier Website:** Complete purchase once on the carrier's site and record all tracking details in ToughShip.
   - **Match every physical label to its box** before handing over receipt/boxes.

### Holding a Customer Mid-Shipment & Cloning Repeat Shipments
- **Hold Customer & Help Next:** If a customer steps aside *before checkout* (checking an apartment number, grabbing a wallet), click **Hold Customer & Help Next** and wait for **Draft saved**. Click **Resume customer** when they return, then choose **Check details & get current prices** (quotes expire after 15 minutes).
- **Ship Again (Clone):** In **All Shipments** (`Alt+2`), click **Ship Again (Clone)** on any saved shipment to prefill sender, recipient, boxes, weights, contents, declared value, and signature preference while safely stripping old tracking numbers, labels, and paid receipts.

---

## 4. Register POS, Quick Services, Payments & Moving Sales

### Ringing Up a Sale (`Alt+3`)
- Desktop layout has three clear columns: **Items**, **This sale**, and **Take payment**.
- Scan a barcode (scanner sending `Enter` adds the item immediately), search by name, or tap an item tile. Scroll inside **This sale** to verify items, quantities, price, and tax.
- **6 Always-Visible 1-Tap Quick Services** inside Register: **Notary Public (\$15.00)**, **Passport Photo (\$16.99)**, **Fax (\$2.00)**, **Scan to Email (\$1.00)**, **Copy / Print (\$0.25)**, and **Shredding / More…** (opens full visual service & weight/tare calculator with `Add ... to Sale →`, plus Notary Logbook in **Counter Utilities**).
- If barcode scans are pending, click **Check saved scans** and review before taking payment (unresolved scans block checkout).

### Payment Types
| Method | Exact Counter Steps & Rules |
| --- | --- |
| **Cash** | Type amount received, verify change, then click **Finish cash sale**. *(Pressing `Enter` in the cash field intentionally does NOT finish the sale.)* |
| **Check** | If enabled in tax/payment settings, enter check details and finish payment. |
| **Cash + Check Split** | If enabled, enter the **check amount**, **check number**, and **cash received** in their separate fields, then click **Finish split payment**. *(Note: the separate **Cash + Card** calculator only previews a balance; it does not process a combined tender.)* |
| **Card (Stripe / Square)** | Click **Pay by card** (or the named provider button). Customer taps/inserts on the register's assigned reader. Wait for the saved receipt. |

### Uncertain Payments, Reprints & Refunds
- **Uncertain card payment:** Keep the original sale. Click **Check payment** on the active sale, or **Register → Unfinished sales → Check card payment**, and check **Register → Saved sales** before ever taking payment again.
- **Reprint receipt:** Open **Register → Saved sales** → find paid sale → **Open receipt** → choose paper & **Print receipt** (Windows dialog) or **Thermal receipt**. Reprinting creates **no new charge** and does **not** auto-kick the cash drawer.
- **Customer refund:** Always open the original paid sale in **Register → Saved sales** and use the permitted **Refund** action (never ring up an unrelated negative sale). Remember: **refunding a customer's Register sale does NOT void carrier postage**, and vice versa.

### Switching Employees & Moving Unfinished Work Across Registers
- **Same PC, next clerk:** Wait for barcode scans to finish, verify items are saved, click **Switch employee** (or **Lock register** when stepping away). Next clerk signs in with their own PIN.
- **Move unpaid sale to another PC:** Resolve waiting scans first. At the destination register, sign in → **Register → Unfinished sales** → verify items/total/origin → click **Move here**. Only saved sale items transfer (unsaved typing and waiting scans do not). The receiving register keeps its own cash drawer and printers, and records the clerk who finishes payment.
- **Move an unfinished shipment (before a sale exists):** Wait for **Draft saved**, sign in as the **same employee** on the other paired register, find the draft, and click **Continue here**, then get current prices.

---

## 5. Drop-Offs & Prepaid Returns (`Alt+4`)

1. **Prepaid shipping label:** Choose **A shipping label** (or **Batch drop-off (mixed carriers)** for multi-carrier stacks). Scan or type **each box's own tracking number**.
   - Supported retailers: Amazon, Walmart, Target, Other (1–20 boxes).
   - If the customer brings a PDF/PNG/JPEG label file to print, choose **Print the customer's label from a file** (`<= 2 MB`, 1–8 pages, exact 4×6" without stretching), print, and match each page to its physical box.
2. **QR code or return code:** Choose **A QR code or return code**. Read the network named in the customer's instructions (Amazon/UPS/FedEx/Happy Returns/USPS Label Broker). ToughShip **cannot redeem partner-only QR codes**—a participating location must process those in the authorized partner portal. If the customer hasn't started their return yet, choose **No return started yet**.
3. **Issue drop-off receipt:** Confirm physical box count and labels, click **Receive packages**, and print the **drop-off receipt**. *(Always clarify: a store receipt confirms store intake, NOT a carrier acceptance scan or retailer refund.)*
4. **Charge printing or packing fees:** On the saved return, open **Printing & packing charges**, select fees/materials, click **Add fees to sale → Add items or take payment** to open the linked Register cart and check out once. (If charges fail to load, click **Try loading charges again**.)

---

## 6. Mailboxes, Incoming Packages, CMRA 1583 & Customer Accounts

- **Mailbox wall & rentals:** Open **Mailboxes** to view available, occupied, due, and overdue boxes. Select a box to rent or renew; pay the linked charge in **Register** (reserving or invoicing rent does not equal payment).
- **Incoming package custody & release:**
  1. Open **Mailboxes → Receive a package**, scan/enter tracking, confirm mailbox/customer, save (optional shelf label).
  2. Use **Customer Pickup & Hold Alert Center** (`Ctrl+K` → `pickup alerts`) to notify renters—always confirm hold age and recipient before sending reminders.
  3. On release: verify the authorized collector's identity (identity checks **do not carry over** across employee switches!) and settle any storage/pickup fees before handing packages over. Drawn signature is standard; typed alternative is off by default unless owner enables it.
  4. **Interrupted pickup confirmation:** Keep the packages at the counter and click **Check saved pickup result** before handing them over.
- **Forwarding requests:** Open **Mailbox renewals & forwarding → Forwarding**. Search **Saved forwarding requests** by name, mailbox, or tracking (use **All requests** to include completed/cancelled and reopen older requests to check held packages).
- **CMRA & USPS Form 1583 compliance:**
  - `Ctrl+K` → **Prepare Mailbox Form 1583 Draft** (fills official PS 1583 drafts).
  - `Ctrl+K` → **Mailbox IDs & Monthly Renewals (CMRA)** and **Check Mailbox ID Review Dates** to audit expiring IDs and export the CMRA roster. *(Changing ID report filters clears previous results and downloads so stale lists aren't exported.)*
  - Optional Square recurring mailbox subscriptions can be linked with signed customer consent (see File 04).
- **Customer Accounts & House Billing (A/R):** **Tools & setup → Customers & invoices** (`Ctrl+K` → `customers`). View customer **History** (read-only; doesn't touch active cart/typing), issue invoices, record account payments, or import/export CSV contacts. Note: people sharing a phone/address remain separate cards—ToughShip never silently merges customer identities.

---

## 7. Walk-In Kiosk & Customer Display (Monitor 2)

### Walk-In Customer Kiosk (`/kiosk.html`)
1. **Tablet Mode:** Click **Walk-In Line → Open Kiosk Tablet Screen** (launches `http://127.0.0.1:4173/kiosk.html` on a counter/lobby tablet).
2. **Phone Wi-Fi QR Mode:** Owner enables **Toggle Phone Wi-Fi Kiosk Mode Switch** (`Ctrl+K` → `kiosk`), tests from a phone on store Wi-Fi, and clicks **Print Counter Kiosk QR Tent Sign**.
   - **Strict isolation:** LAN kiosk only serves `/kiosk.html`, static assets, `GET /api/kiosk/info`, and `POST /api/kiosk/submit` (`16 KiB` cap, `12 req/min` per IP). Zero access to POS/store records.
   - **Port note:** Default LAN kiosk port is `appPort + 1` (`4174`). On a multi-register hub already using `4174`, start LAN kiosk on an alternate port (e.g., `4176`).
3. Customer enters sender name, delivery address, contents/declared value, and speed preference → **Send to Counter Clerk** → receives a **`K-` ticket number** (e.g., `K-2204`).
4. Clerk opens **Walk-In Line**, matches ticket & customer, clicks **Load into Ship Form** (finish or **Hold Customer & Help Next** if a shipment is already open), verifies all transferred details + return address, weighs boxes, quotes, and collects payment.

### Customer Display (Monitor 2) (`/customer-display.html`)
- Open via `Ctrl+K` → **Open Customer Display (Monitor 2)** (or tray menu onto Monitor 2).
- Displays live cart & total, optional **Show rate options on customer display** for side-by-side rate selection, and **Send Delivery Address to Customer Display** with two required customer checkboxes (undeclared hazmat declaration + address/declared-value/packing responsibility) above the touch signature pad.

---

## 8. Retail Inventory, Barcodes, Stocktakes & Counter Utilities

- **Catalog limits:** Up to **500 saved items** total (including inactive items; retiring a zero-stock unused item frees working space while permanently reserving its ID & historical barcodes for refund accuracy).
- **Retail Items, Photos, Icons & Stock** (`Ctrl+K` → `inventory`): Add photos, built-in icons, tile colors, prices, barcodes (leading zeros preserved), extra/case barcodes (always review case quantities before saving; changing a case quantity requires fresh review), stock counts, and reorder points.
- **Product CSV Import/Export (Manager only):** Max `128 KiB` / `500` rows. Exact columns: `id,name,category,price,barcode,track_stock,stock_quantity,reorder_point,cost,active` (`category` = `products`, `packing`, or `services`; `stock_quantity` is an **absolute** count, not a delta; blank `cost` preserves saved cost). Always click **Preview changes** before committing—ToughShip checks a catalog fingerprint so intervening register sales cannot be overwritten by stale CSV counts.
- **Retail Barcode Stickers:** Open **Items & stock → Print barcode sticker** on a saved item. Sizes: `2×1`, `2.25×1.25`, `3×2`, or `4×6 in`; `1–100` copies (always resets to 1 per item). Reload 4×6 shipping stock afterward!
- **Handling Labels (`Counter Utilities`):** 4×6 `FRAGILE`, `LIQUID`, `PERISHABLE`, `THIS SIDE UP`, or custom text (`HANDLING LABEL — NOT POSTAGE`, optional Code 128 store barcode). Session-bound preview expires in `15 min`, single print attempt.
- **Stocktakes & Purchase Orders:** `Ctrl+K` → **Count Stock** (shelf scan audit) and **Stock & Supplier Purchase Orders** (create reorder lists & receive deliveries).

---

## 9. Carrier Driver Pickup & 5-Step End-of-Day Closeout

### Recording Carrier Driver Handover
- Open **Carrier Pickup Checklist** (`Ctrl+K` → `pickup`), choose carrier and package groups → **Review pickup** (or **Scan each box instead**; choose **Type the printed number** if typing).
- To fix one bad scan, undo that single box and rescan without clearing the checklist.
- **Only after the driver physically takes the boxes**, click **Record carrier pickup**. *(Recording handover does not prove the carrier scanned the box.)* On unclear reply, click **Check saved pickup**—do not start a duplicate pickup.
- Print the daily handover list via **Print End-of-Day Carrier Manifest** (`Ctrl+K` → `manifest`).

### Guided 5-Step End-of-Day Closing Checklist
Open **More → Close the Store (End-of-Day)** (or `Ctrl+K` → `close`):
1. **Carrier Pickup & End-of-Day Paperwork** — verify today's outbound shipments & drop-offs are handed off/manifested.
2. **Unfinished / Parked Register Sales** — resolve open unpaid carts and pending card payments.
3. **Count & Close Cash Drawer Shift** (`Alt+7` / **View / close cash drawer**) — count **each physical register's drawer separately**.
   - In **Bills & coins (optional)**, press `Enter` to advance and `Shift+Enter` to go back. Any mismatch with the typed total stays visible even if collapsed.
   - **Critical trap:** Clicking **Use this total** ONLY copies the sum into `Cash counted in this drawer now ($)`—it never saves or closes the drawer (and bill/coin counts aren't persisted). You MUST review and click **Save count & end drawer shift**.
4. **Daily Z-Report & Sales Totals** — review sales, tax, refunds, over/short, and optional **Compare completed days** (Last 1, 7, or 30 completed days; excludes today-in-progress; downloadable CSV).
5. **Daily Encrypted Store Backup** — verify today's encrypted backup and extra-copy status. Print the **End-of-Day Closing Sign-Off Sheet** if your store tracks clerk/manager signatures.
