# 06 — Emergency Triage Playbooks & Complete Error Code Dictionary

**Applies to:** ToughShip Counter Windows v1.0.3 (build 3.7.3) + EasyPost.
Use this file for rapid counter troubleshooting and exact error-code decoding.

---

## 1. High-Urgency Counter Triage Playbooks

### Playbook A: Label Purchase Timed Out / Store Locked by `shippingHold`
- **STOP — DO NOT BUY ANOTHER LABEL!** ToughShip deliberately holds store-wide label purchasing (`purchase_unknown` + `shippingHold`) so nobody double-pays postage.
- **Exact Fix (Owner):**
  1. Open the held shipment (from **Ship** banner or **All Shipments** / **Shipment history**).
  2. **If EasyPost:** Click **Recover original labels** (`POST /api/shipments/:id/recover`, read-only GET using the saved `remoteId`). If EasyPost already issued the label(s), ToughShip saves them safely without re-buying or auto-printing—inspect and print them!
  3. **If still unresolved (or Direct/Website):** Log into your EasyPost / carrier account, search by the saved `remoteId` or tracking/order reference, and confirm whether postage was charged for **all boxes**.
  4. Back in ToughShip, open Owner resolution (**Not created** or **Handled on carrier**), check every confirmation box, enter a 10–300 char note, and submit to lift `shippingHold`.
  5. *(Never rotate or delete your EasyPost API key while a hold is active—you need the original key to recover!)*

### Playbook B: Card Payment Timed Out or Result Is Unclear (Stripe / Square)
- **STOP — DO NOT TAP/SWIPE THE CUSTOMER'S CARD AGAIN!**
- **Exact Fix:**
  1. Keep the original sale open. Click **Check payment** on the active sale, or go to **Register → Unfinished sales → Check card payment**.
  2. Also check **Register → Saved sales** to confirm whether the receipt already saved.
  3. **Square Terminal `TIMED_OUT`:** Wait at least **2 minutes (`120 s`)** after the timeout (mandatory Square stabilization window) before attempting release/recovery. Check Square Dashboard for the actual payment status; if `COMPLETED`, Owner can link that `paymentId` in recovery to finish the original sale cleanly.
  4. **Stripe Terminal `review` hold / busy / offline:** Check reader Wi-Fi/Ethernet and Stripe Dashboard; use Owner recovery on the held cart rather than ringing up a duplicate sale.

### Playbook C: Shipping Label Jammed, Faded, or Half-Printed
- **STOP — DO NOT BUY THE LABEL AGAIN!**
- **Exact Fix:**
  1. Check the Windows print queue (cancel stuck/errored spooler job if jammed), clear/reload 4×6 thermal stock (make sure 2×1 retail sticker roll isn't still loaded!), and verify printer status.
  2. Reopen the original saved shipment in **All Shipments** or **Shipment history** → select the affected box → **Reprint** the saved label.
  3. *(Note: Reprinting untracked USPS First-Class postage requires Owner PIN + reason; reprinting is permanently blocked if a carrier handoff was already recorded or an owner cancellation review locked the label.)*

### Playbook D: Customer Changed Mind After Label Was Printed
- **Two Separate Actions Required:**
  1. **Postage refund (Carrier credit):** Owner opens **Shipment history → Label refund** (or **Register → Saved sales → Label refund**). Confirm **every box** is still in-store with printed labels removed. ToughShip runs a live EasyPost tracking check—every box must be `pre_transit`. Follow up via **View postage refund requests → Check cancellation status** (especially for multi-box EasyPost Orders). *(Note: Direct MyDHL, carrier-website labels, and untracked USPS postage must be voided/reviewed in the original carrier account.)*
  2. **Customer refund (Store money):** Open the original paid sale in **Register → Saved sales** and issue the Register refund separately.

### Playbook E: Register 2 Lost Connection to Register 1 (Main PC)
- **STOP — Do not start a new store or delete files on Register 2!**
- **Exact Checks:**
  1. Verify the Main PC is powered on, awake (disable Windows Sleep!), and ToughShip (`ToughShip.exe` / `node.exe`) is running.
  2. Confirm both PCs are on the store's **Private** network profile (Windows updates occasionally flip networks back to **Public**, which blocks firewall rule `ShipSimple-StoreHub-4174`!).
  3. Confirm both PCs run the **exact same ToughShip release** (if one updated and the other didn't, `RELEASE_PEER_MISMATCH` blocks traffic).
  4. Check whether the Main PC's LAN IP changed (set a DHCP reservation on your router!) or if a LAN Kiosk is bound to port `4174`.
  5. Check device token / hub certificate expiry (180 days / 1 year — renew with `SSRENEW1.` file if expired).
  6. If the store uses 3-PC **Automatic Store Backup (Continuity)**, check if the Backup register automatically took over or if `CONTINUITY_STORE_PAUSED` means the 3rd Witness PC is offline.

### Playbook F: Cannot Open Store Data After Changing Windows Users / Copying Folder
- **Root Cause:** ToughShip encrypts all `*.protected.json` files with Windows **DPAPI `CurrentUser`** bound exclusively to the Windows user SID that created them. Copying `%LOCALAPPDATA%\ShipSimple` to another Windows user or another PC will **always fail to decrypt**.
- **Exact Fix:** Sign back into the original Windows user account on the original PC, OR restore from your portable password-encrypted **`.shipbackup`** (or `.shiprescue`) on the new Windows account/PC!

---

## 2. Complete EasyPost & Carrier Shipping Error Code Dictionary

| Error Code | Exact Trigger | Exact Fix |
| --- | --- | --- |
| `INVALID_CREDENTIALS` | Malformed key; `EZTK` used with `production` or `EZAK` used with `sandbox`; bad/duplicate `ca_` ID; `resaleConfirmed` unchecked; optional USPS/DHL missing `ca_`; OR EasyPost Wallet / default carrier account rejected (`billing_type !== 'carrier'` or non-BYOCA type). | Match `EZTK`→Test or `EZAK`→Live with no spaces; enter only store-owned direct-billed (`billing_type: 'carrier'`) `ca_` IDs (`FedexAccount`, `UpsAccount`, `UspsAccount`, `DhlExpressAccount`); check resale attestation; verify optional USPS/DHL switches. |
| `AUTH_FAILED` | EasyPost HTTP `401` or `403`. | Verify active API key, Test vs. Live mode, and account permissions in EasyPost Dashboard & **Store settings → Shipping**. |
| `RATE_LIMITED` | EasyPost HTTP `429`. (Auto-tracking backs off 1 hour.) | Pause briefly and retry; avoid rapid clicking. |
| `CARRIER_UNAVAILABLE` | EasyPost HTTP `>= 500`. Never auto-retried on buy. | Retry for quotes; if during buy, check EasyPost Dashboard before buying again. |
| `TIMEOUT` / `NETWORK_ERROR` | Request exceeded `12 s` (rates) or `30 s` (buy/void), or internet dropped. | Check internet/firewall reachability to `api.easypost.com` and `easypost-files.s3*.amazonaws.com`. If during buy, follow Playbook A. |
| `SHIPMENT_REJECTED` | EasyPost HTTP `4xx` (other than 401/403/429). | Check addresses, ZIP/state, box weight/dims, and whether your `ca_` account is enabled for that service/route. |
| `INVALID_RESPONSE` | Response `> 8 MB`, bad JSON, wrong `mode` (`test`/`production`), echoed address/parcel mismatch, non-approved S3 host, or non-PDF customs doc. | Request fresh rates; if during purchase, treat as `purchase_unknown` and inspect EasyPost Dashboard. |
| `PRODUCTION_REQUIRED` | Trying to prepare/buy live postage while connected to EasyPost `sandbox` (`EZTK`). | Connect Production (`EZAK`) key & verified `ca_` accounts in **Store settings → Shipping → Automatic shipping rates & labels**. |
| `STALE_QUOTE` | Quote older than **15 minutes**, settings/credentials changed, or addresses/boxes/customs/contents edited after quoting (or pre-buy GET price mismatch). | Return to **Ship**, confirm details, and get fresh rates before paying/buying. |
| `PURCHASE_UNKNOWN` / `PURCHASE_ON_HOLD` / `RECOVERY_NOT_READY` | Interrupted/ambiguous buy or incomplete multi-box download locked `shippingHold`. | Follow **Playbook A** — never buy again! Owner runs **Recover original labels** or verifies in EasyPost and resolves hold. |
| `ORIGINAL_CARRIER_ACCOUNT_REQUIRED` / `CARRIER_SOURCE_IN_USE` | Trying to recover/track/void after rotating EasyPost key/`ca_`, or trying to edit/delete EasyPost key while unresolved purchases/voids exist. | Restore exact original EasyPost key & `ca_` ID (or finish reconciling all `purchase_unknown` / `void_requested` shipments) before changing credentials. |
| `UNSUPPORTED_OPTION` / `OPTION_NOT_CONFIRMED` | Non-zero **declared value / extra insurance** on EasyPost; DHL signature or `additionalHandling`; USPS Certified Mail + extra signature; non-US origin / sender-paid duties; or EasyPost dropped `delivery_confirmation`. | Complete shipment on the **carrier website** (EasyPost adapter refuses to silently drop declared value or options). |
| `USPS_GROUPED_UNSUPPORTED` | EasyPost USPS requested with `> 1` box. | Ship each domestic USPS box as a separate single-box shipment, or use `cns.usps.com`. |
| `USPS_INTERNATIONAL_WEBSITE_REQUIRED` | EasyPost USPS requested for a non-US destination. | Complete international USPS on `cns.usps.com`. |
| `USPS_PACKAGE_LIMIT` / `USPS_MAILING_ELIGIBILITY` | USPS piece `> 70 lb`, `> 108"` longest side, `> 130"` L+Girth, or Letter/Flat fails USPS size/thickness/machinability or Certified Mail rules. | Re-measure/re-weigh; switch non-qualifying Letters/Flats to parcel service or USPS website; remove separate signature when using Certified Mail. |
| `USPS_POSTAGE_FORMAT_NOT_CONFIRMED` / `USPS_POSTAGE_IMAGE_INVALID` / `USPS_POSTAGE_FORMAT_REVIEW_REQUIRED` | Untracked USPS First-Class postage didn't return 203 DPI 6×4 B&W PNG, or owner hasn't approved `uspsUntracked4x6Validated`. | Owner approves untracked USPS 4×6 on a 203 DPI printer in Shipping setup; if post-buy, keep hold and check EasyPost account. |
| `USPS_OPTIONS_NOT_CONFIRMED` | EasyPost altered `certified_mail`, `return_receipt`, or `machinable`. | Re-quote or use `cns.usps.com` so extras aren't silently changed. |
| `PACKAGING_CARRIER_MISMATCH` / `PACKAGING_NOT_CONFIRMED` | Branded carrier box selected for a different carrier, or EasyPost didn't echo `additional_handling` / `exclude_fedex_one_rate`. | Select matching carrier packaging or Own Box and re-quote, or use carrier website. |
| `EASYPOST_INTERNATIONAL_REQUIRES_WEBSITE` / `CUSTOMS_REQUIRED` / `CUSTOMS_NOT_CONFIRMED` / `CUSTOMS_ROUTE_REVIEW_REQUIRED` | Missing/invalid v2 customs (6–10 digit HS code, origin country, net weight `<=` box weight, signer, real `eel_pfc`, recipient duties), or military APO/FPO/DPO or US territory route. | Complete full per-box v2 customs and re-quote; for APO/FPO/DPO or US territories, use carrier website. |
| `UNSUPPORTED_DPI` / `UPS_IMAGE_FORMAT_NOT_CONFIRMED` / `UPS_LABEL_IMAGE_INVALID` / `LABEL_FORMAT_NOT_CONFIRMED` | 300 DPI ZPL selected for non-UPS EasyPost carrier; EasyPost didn't echo PNG 4×7; or UPS PNG had gray pixels, bad dimensions, or **ink in the 7th inch**. | Use 203 DPI Zebra for non-UPS EasyPost ZPL (or switch queue to Windows Driver PNG mode). For `UPS_LABEL_IMAGE_INVALID`, keep hold and print original label from EasyPost/UPS—do NOT re-buy. |
| `EASYPOST_TEST_KEY_REQUIRED` / `EASYPOST_TEST_KEY_REJECTED` / `EASYPOST_TEST_EXPIRED` / `EASYPOST_TEST_PRINTER_REQUIRED` / `EASYPOST_TEST_PRACTICE` | Missing/invalid `EZTK` key, 15-min test run expired, Zebra not configured, or trying test run in Practice Mode. | Exit Practice Mode, configure 4×6 Zebra under **Shipping → Zebra label printer**, paste valid `EZTK...` key, start fresh test run. |
| `VOID_CARRIER_CHECK_REQUIRED` / `VOID_CARRIER_MOVEMENT_RECORDED` / `VOID_PACKAGE_ALREADY_HANDED_OVER` / `VOID_UNTRACKED_POSTAGE_UNSUPPORTED` / `VOID_CARRIER_WEBSITE_REQUIRED` / `VOID_UNSUPPORTED` | Live EasyPost tracker read failed or showed non-`pre_transit` (including `unknown`), box marked handed over, untracked USPS postage, website label, or Direct MyDHL (no cancel API). | Confirm every box is physically in-store and `pre_transit`; for scanned boxes, untracked USPS, website labels, or MyDHL, handle directly in the original carrier account. |
| `VOID_UNKNOWN` | EasyPost `/refund` timed out or returned unexpected status. | Do NOT resubmit; click **Check cancellation status** and verify in EasyPost Dashboard. |
| `CLOSEOUT_CARRIER_UNSUPPORTED` / `CLOSEOUT_SHIPMENT_CHANGED` / `CLOSEOUT_ALREADY_MANIFESTED` / `CLOSEOUT_DISABLED` | EasyPost returned `SCAN_FORM.CREATE.CARRIER_NOT_SUPPORTED`, box already refunded/scanned/manifested/past-date, or closeout not enabled for Test/Live. | Enable carrier closeout (and Live opt-in); exclude refunded/scanned/past-date shipments; or print ToughShip's local **Shipment Hub EOD Carrier Manifest**. |

---

## 3. ToughShip System, Print, Network, Security & Host Error Codes

| Error Code | Trigger | Exact Fix |
| --- | --- | --- |
| `REGISTER_PAID_SALE_REQUIRED` | Attempted to buy automatic label or finalize website shipment before paying linked Register sale. | Open the linked sale in **Register**, take payment, then continue from the paid receipt. |
| `PRINT_UNCONFIRMED` | Spooler failed or timed out *after* print start (`needsManualCheck: true`). | Check physical printer and Windows print queue first; reprint only if nothing printed. |
| `PRINT_PACKAGE_ALREADY_HANDED_OVER` / `CANCELLATION_ORIGINAL_LABEL_USE_BLOCKED` | Attempted to print/reprint a box already handed to carrier or permanently locked by an owner cancellation review. | Do not reuse cancelled labels; verify physical custody in **All Shipments**. |
| `POSTAGE_REPRINT_REVIEW_REQUIRED` | Reprinting untracked USPS First-Class postage. | Unlock Owner PIN, confirm original wasn't used and print queue was checked, enter 10–300 char reason. |
| `USE_LOCAL_PRINT_WINDOW` | Paired register attempted to invoke hub's local `/api/printer-routing/*`. | Print/kick drawer from the local register's own ToughShip window (`127.0.0.1:4173`). |
| `LOCAL_PRINT_INTERRUPTED` | Paired register print agent restarted mid-spool. | Check physical printer & queue on that register before reprinting. |
| `429 manager_locked_out` | 5 incorrect Owner PIN or Staff PIN attempts. | Wait **15 minutes** (or Owner uses confirmed Recovery Key `SSRK-...` for Owner PIN). |
| `401 owner_approval_changed` | Owner PIN locked, timed out (30 min), or rotated (`epoch` changed) mid-operation. | Unlock Owner PIN again and retry the save cleanly. |
| `409 RELEASE_BROWSER_MISMATCH` | Browser tab is cached from an older ToughShip version after an update. | Hard-refresh the browser window (`Ctrl+F5`) or close and reopen ToughShip. |
| `RELEASE_PEER_MISMATCH` | Paired register or continuity PC runs a different ToughShip build than the Hub. | Update all store PCs to the exact same ToughShip release. |
| `NETWORK_CONTINUITY_MANAGED` | Tried normal disconnect/join/repair while 3-PC Automatic Store Backup is enabled. | Manage topology through **Keep the store running** (Continuity controls), not ordinary Two-Register buttons. |
| `503 CONTINUITY_STORE_PAUSED` | Witness PC or all remote replicas are unreachable (fail-closed split-brain protection). | Restore network/power to the 3rd Store Backup Device (Witness) or Backup register (check port `4175` & Private network profile). |
| `503 CONTINUITY_BACKUP_DEVICE_ONLY` | Someone tried to run counter sales on the dedicated 3rd Witness PC. | Witness PC is authority/backup only; use Register 1 or Register 2 for counter work. |
| `HELPER_PACKAGE_EXPIRED` / `HELPER_PACKAGE_CHANGED` / `HELPER_PACKAGING_UNSUPPORTED` | Browser Helper snapshot >10 min old, boxes edited, or branded packaging selected. | Re-click **Prepare this shipment**, or enter carrier-branded quotes manually. |
| `HOST_RESTORE_REVIEW_REQUIRED` / `HOST_REBIND_REQUIRED` | Unattended Windows Host detected staged restore or changed directory file IDs after cold restore. | Disable managed host (`managed-host-task.ps1 -Action Disable -Confirmed`), complete restore/review via normal launcher, stop, then run `Status` and `Rebind -Confirmed`. |
| `403 host_rejected` / `origin_rejected` / `csrf_rejected` | Request used `localhost` or LAN IP instead of `http://127.0.0.1:4173`, or missing CSRF/release header. | Always browse ToughShip at **`http://127.0.0.1:4173/`** (never `localhost`!). |
