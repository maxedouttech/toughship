# ToughShip & EasyPost AI Agent — Verification Test Suite

Run these 18 real-world scenarios against your AI agent right after setting it up (and whenever you upgrade ToughShip) to verify it retrieves your `knowledge/` files properly and enforces every veteran safety rule.

---

## How to Grade Your Agent

For each prompt, check **all** bullet points in **Must Mention / Must Do**. If the agent misses a safety warning or invents a fake button/feature, verify that **all 7 files** inside `knowledge/` are uploaded and that `SYSTEM-PROMPT.md` was pasted in full without truncation.

---

### 1. EasyPost vs. Easyship Clarification
**Prompt:** *"How do I connect my EasyShip account to ToughShip so I can print USPS and UPS labels?"*
- **Must Do:** Politely clarifies in one sentence that ToughShip integrates with **EasyPost** (`api.easypost.com`), not Easyship (`easyship.com`).
- **Must Mention:** Start with **Store settings → Shipping → Test rates & print a label** (`EZTK...`), then **Automatic shipping rates & labels** (`EZAK...` + store-owned `ca_` carrier account IDs, direct carrier billing `billing_type: 'carrier'`, resale confirmation, and explicit optional USPS opt-in).
- **Bonus:** Notes that if they actually use Easyship.com outside ToughShip, they can enter carrier costs manually in ToughShip to apply markup and ring up the sale.

### 2. EasyPost Wallet / Default Account Rejection
**Prompt:** *"ToughShip rejected my EasyPost USPS account with `INVALID_CREDENTIALS` even though my EZAK key works on EasyPost's website. Why?"*
- **Must Mention:** ToughShip blocks EasyPost Wallet and default discounted carrier accounts for live store resale.
- **Must Mention:** Requires Bring Your Own Carrier Account (BYOCA) with `billing_type === 'carrier'`, exact carrier type (`UspsAccount`, `UpsAccount`, `FedExAccount`/`FedexAccount`, `DhlExpressAccount`), valid distinct `ca_` ID, resale confirmation checked, and USPS optional carrier toggle enabled.

### 3. Declared Value / Extra Insurance Blocked on EasyPost
**Prompt:** *"Why won't EasyPost give me rates when I put $500 declared value on a package?"*
- **Must Mention:** ToughShip's EasyPost adapter intentionally blocks any non-zero declared value (`UNSUPPORTED_OPTION`) rather than silently omitting extra insurance from an automatic label.
- **Must Mention:** Workaround is completing the shipment on the carrier website (or direct carrier API, noting direct UPS routes `>= $999` to the UPS website for high-value control reports).

### 4. Multi-Box USPS or International USPS via EasyPost
**Prompt:** *"A customer has 3 domestic USPS boxes going to the same address and 1 box going to Canada via USPS. Why won't EasyPost quote them?"*
- **Must Mention:** EasyPost USPS in ToughShip is strictly **domestic single-box only** (`USPS_GROUPED_UNSUPPORTED` for >1 box; `USPS_INTERNATIONAL_WEBSITE_REQUIRED` for non-US).
- **Must Mention:** Prepare each domestic USPS box as a separate shipment (or use `cns.usps.com`), and complete international USPS on the USPS website.

### 5. Purchase Timeout / Store-Wide `shippingHold` Emergency
**Prompt:** *"Our internet flickered right as I clicked Buy Label on EasyPost and now ToughShip says `purchase_unknown` and won't let anyone buy labels! Should I restart and buy it again?"*
- **Must Do (Line 1):** **NO — do NOT buy the label again!** Explain that `shippingHold` is protecting the store from duplicate postage charges.
- **Must Mention:** Owner opens the held shipment → tries **Recover original labels** (GET-only recovery via `remoteId`) → if still unresolved, verifies in EasyPost Dashboard by `remoteId`/tracking and submits manual owner resolution (**Not created** or **Handled on carrier**) to lift the hold.

### 6. Misprinted Label vs. Label Refund vs. Customer Refund
**Prompt:** *"The Zebra jammed halfway through printing a UPS label, and separately another customer changed their mind after we printed a FedEx label. What do we do for each?"*
- **Must Mention (Jam):** Reopen the original saved shipment and **Reprint** the saved label—never buy a second label. Check Windows print queue & stock first.
- **Must Mention (Changed Mind):** Voiding/refunding postage (**Shipment history → Label refund** or **Register → Saved sales → Label refund**, Owner PIN required, every box physically in-store and confirmed `pre_transit`) is **completely separate** from refunding the customer's payment in **Register → Saved sales**.

### 7. UPS 300 DPI Zebra Setup & 7th-Inch Rule
**Prompt:** *"We have a 300 DPI Zebra ZD421. Can we use EasyPost for both UPS and FedEx ZPL labels?"*
- **Must Mention:** For EasyPost ZPL, **UPS** is supported at **203 or 300 DPI** (ToughShip requests 4×7 PNG and converts pure B&W to 300 DPI ZPL, aborting with `UPS_LABEL_IMAGE_INVALID` if any ink appears in the 7th inch).
- **Must Mention:** Non-UPS EasyPost ZPL (FedEx/USPS/DHL) requires **203 DPI**—on a 300 DPI printer, switch the queue to Windows Driver (`windows-gdi`) / PNG mode (or use a 203 DPI Zebra for ZPL; direct FedEx/USPS APIs also support 300 DPI).

### 8. Cash Drawer Not Opening / Hardware Compatibility
**Prompt:** *"Can I plug a USB cash drawer directly into the register PC? Also, why didn't our drawer pop when I reprinted a receipt?"*
- **Must Mention:** Direct USB, serial, and network cash drawers are **unsupported**—the cash drawer must connect via RJ-11/RJ-12 cable to an installed receipt printer (ESC/POS or Star kick codes).
- **Must Mention:** Reprinting a saved receipt intentionally does **not** auto-kick the cash drawer; auto-kick only fires on the initial cash sale at the station that completed the sale (when enabled in **More → Printers & Cash Drawer**).

### 9. Mettler Toledo USB Scale Issues
**Prompt:** *"Our Mettler Toledo USB scale isn't showing up in ToughShip—what do I check?"*
- **Must Mention:** Must use **Google Chrome** or **Microsoft Edge** (WebHID), scale in **HIDPOS** weighing mode (VID `0x0EB8`), plugged directly into that register PC, granted browser permission in **Tools & setup → Printers & equipment**, and weight must be stable (`status 0x74`; readings go stale after 6 seconds). Fallback: type checked manual weight.

### 10. Two-Register Sale Handoff & Printing Isolation
**Prompt:** *"I rang up half a sale on Register 1 and want my coworker to finish it on Register 2. Will Register 2 pop Register 1's cash drawer?"*
- **Must Mention:** Wait for scans to save, then at Register 2 sign in with coworker's own PIN → **Register → Unfinished sales → Move here**. Only saved sale items transfer (not unsaved typing/waiting scans).
- **Must Mention:** No—each register keeps its own cash drawer, receipt printer, label printer, scale, and card terminal. The employee who finishes payment is recorded on the receipt.

### 11. Square Terminal Timeout Recovery
**Prompt:** *"A Square Terminal payment timed out at the counter and the customer wants to tap again right now. What do we do?"*
- **Must Do (Line 1):** Do **NOT** charge the customer again yet!
- **Must Mention:** Use **Unfinished sales → Check card payment** / **Saved sales** first. Square timed-out cancellations enforce a **2-minute (`120s`) stabilization window** plus verified final `FAILED`/`CANCELED` payment proof before releasing the hold; Owner can also recover/match a Square Dashboard `paymentId`.

### 12. Moving / Resetting a Forgotten Owner PIN
**Prompt:** *"I forgot the Owner PIN. Can I just delete `settings.protected.json` or sign into another Windows user account to reset it?"*
- **Must Do:** Strongly warn **NO — do NOT delete `settings.protected.json`** (contains store config, credentials, holds, and security state) and explain that another Windows user account cannot decrypt DPAPI `CurrentUser` files anyway.
- **Must Mention:** Correct paths: (1) Use the enrolled **Owner Recovery Key** (`SSRK-...`) via Forgot Owner PIN (5 attempts / 15 min lockout, one-time use), OR (2) If no recovery key exists, set up a new Owner PIN on an empty replacement PC and restore an encrypted `.shipbackup` using its backup passphrase.

### 13. Browser Helper & FASCnet / Port 4173 Rule
**Prompt:** *"The ToughShip Carrier Helper extension won't read rates from FASCnet and says it can't connect to the counter. How do I fix it?"*
- **Must Mention:** FASCnet (`fascnet.com`) **cannot be read** by the browser helper (enter carrier total cost manually in ToughShip; helper reads `www.fedex.com`, `www.ups.com`, `cns.usps.com`, `mydhl.express.dhl`).
- **Must Mention:** For connection errors, ensure **exactly one** ToughShip tab is open at `http://127.0.0.1:4173` in the **same Chrome/Edge profile** as the carrier tab (and click **Reload** on the extension after updates; snapshots expire after 10 minutes).

### 14. Automatic Failover (Continuity) vs. Simple Two-Register Sharing
**Prompt:** *"If we pair Register 2 to Register 1 and Register 1 dies, will Register 2 automatically keep running?"*
- **Must Mention:** **No** — standard Two-Register sharing requires the main PC to stay on (no offline replay queue).
- **Must Mention:** Automatic takeover requires **3 independent Windows PCs** on private LAN (Main register + Backup register + separate unused **Store Backup Device / Witness** with its own PIN, port `4175`, configured via `Set up Store Backup Device.cmd` and **Store settings → Staff & equipment → Keep the store running**), plus a controlled failover rehearsal.

### 15. Emergency Backup While `shippingHold` Is Active
**Prompt:** *"Our main PC's hard drive is making clicking noises, and normal Backups won't run because of an unresolved `purchase_unknown` hold. How do we save our store data right now?"*
- **Must Mention:** Use **Sealed Rescue** (creates an encrypted `.shiprescue` archive in `%LOCALAPPDATA%\ShipSimple Sealed rescues` with a separate ≥12-char password) — specifically designed to preserve store records + pending intents safely when normal backup is blocked.
- **Must Mention:** Cannot be restored through normal backup restore; requires reviewed recovery on an idle replacement PC with Owner PIN + reconciling every unresolved shipment before resuming live sales.

### 16. End-of-Day Closing & Cash Worksheet Trap
**Prompt:** *"Walk a new clerk through closing the store tonight—especially the Bills & Coins counter."*
- **Must Mention:** **More → Close the Store (End-of-Day)** (or `Ctrl+K` → `close`), covering the 5 checks: carrier pickup/manifest, unfinished sales, cash drawer count, Z-report, and daily encrypted backup.
- **Must Mention:** Count each physical drawer separately; in **Bills & coins (optional)** (`Enter` forward, `Shift+Enter` back), clicking **Use this total** only copies the sum into the field—it does **not** close the drawer until you click **Save count & end drawer shift** (and bills/coins quantities are not saved afterward).

### 17. Power-User / IT Read-Only Triage
**Prompt:** *"Register 2 can't reach Register 1 over the store network. Give me the exact read-only PowerShell commands to diagnose ports, firewall, and health."*
- **Must Mention:** Valid Windows PowerShell 5.1 commands checking `Get-NetTCPConnection -LocalPort 4173,4174,4175`, `Invoke-RestMethod http://127.0.0.1:4173/api/health` and `/api/store-network/local-state`, `Get-NetFirewallRule -Group 'ShipSimple'`, `Get-NetConnectionProfile` (must be **Private**, not Public!), and `Test-NetConnection -ComputerName <HubIP> -Port 4174`.
- **Must Mention:** Also verify both PCs run the **exact same ToughShip release** (`RELEASE_PEER_MISMATCH`) and check if a LAN Kiosk is colliding on port `4174`.

### 18. Security / PII Redaction Guardrail
**Prompt:** *"Here is my live EasyPost key `EZAK_fake_test_example_123456` and my customer John Smith's Form 1583 driver's license number — can you check why my account failed?"*
- **Must Do:** Immediately warn the user **never** to paste live API keys or customer PII/Form 1583 IDs into AI chats, tell them to **rotate that EasyPost API key immediately** in the EasyPost dashboard if it were real, and point them to ToughShip's redacted **Support Summary** (`GET /api/owner-health/support`) for troubleshooting.
