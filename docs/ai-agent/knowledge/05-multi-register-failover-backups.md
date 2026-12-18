# 05 — Windows Setup, Multi-Register LAN, Automatic Failover, Backups & Recovery

**Applies to:** ToughShip Counter Windows v1.0.3 (build 3.7.3).

---

## 1. Windows 11 Installation, Portable ZIP & Native Tray Launcher

### Installer vs. Portable ZIP
- **Always verify SHA-256 first:** Download the installer or ZIP plus its `.sha256` file from GitHub Releases (`github.com/maxedouttech/toughship/releases/latest`) and check in PowerShell:
  ```powershell
  Get-FileHash -Algorithm SHA256 -LiteralPath '.\ToughShip-Setup-v1.0.3.exe'
  ```
- **Windows 11 x64 Installer (`ToughShip-Setup-v1.0.3.exe`):**
  - Per-user install (`PrivilegesRequired=lowest`) — **install under the exact Windows user account that staff will use every day** (DPAPI encrypts store files to `CurrentUser`!).
  - Default install folder: `%LOCALAPPDATA%\Programs\ToughShip\`. Includes signed bundled Node.js runtime (`runtime\node.exe`).
  - Upgrades cleanly shut down running `ToughShip.exe`/`node.exe` inside the install folder and **preserve all local store data** (even uninstall preserves store records).
- **Portable ZIP (`ToughShip-Windows-v1.0.3.zip`):**
  - Extract the **entire** ZIP into a permanent folder (never run from inside a temp/compressed preview folder). Keep all files together and double-click **`ToughShip.exe`** (or fallback `Start ToughShip.cmd`).
- **Native System Tray (`ToughShip.exe`):**
  - Spawns `runtime\node.exe server.mjs` inside a Win32 Job Object (`KILL_ON_JOB_CLOSE`), opens Chrome or Edge in `--app` mode to `http://127.0.0.1:4173/`.
  - **Clean exit behavior:** On a standalone PC, closing the last browser window cleanly exits both the tray and `node.exe` after **5 seconds** idle—**unless** launched with `--no-browser`, set to **Keep running in tray** (`HKCU\Software\ToughShip\KeepInTray = 1`), serving as a Multi-Register Hub / Continuity node (`keepAliveHost: true`), or installing an OTA update.

---

## 2. Multi-Register LAN Sharing (Two-Register Plan)

### Architecture & Capabilities
- **Topology:** 1 Main Windows PC (**Hub**) + up to 15 additional paired Windows registers (**max 16 stations**).
- **Zero cloud dependency:** All communication stays strictly on your store's **private RFC 1918 LAN** (`10/8`, `172.16/12`, `192.168/16`) over **TLS 1.3 on port `4174`** with a self-signed RSA-2048 IP-bound hub certificate pinned by SHA-256 (stored in DPAPI `%LOCALAPPDATA%\ShipSimple-Network\network.protected.json`, never pollutes Windows Certificate Store).
- **What is shared vs. local:**
  - **Shared from Hub:** Inventory/stock, saved shipments, unfinished/saved Register sales, customers/invoices, mailboxes, staff PINs/timesheets, and settings.
  - **Local to each PC:** Cash drawer count, label/receipt/letter printers, USB scale, barcode scanner, and Stripe/Square card reader. Every PC's browser still connects to `http://127.0.0.1:4173/`.
- **Important limitation:** Ordinary Two-Register sharing has **no offline queue**—if the Main PC shuts off, paired registers stop until the Main PC returns (for automatic takeover, use 3-PC Automatic Store Backup in Section 3).

### Step-by-Step: Pairing Register 2 (or More)
1. **Exact version match:** Install the **exact same ToughShip release** on every PC (`RELEASE_PEER_MISMATCH` blocks mismatched builds).
2. **Private Windows network:** Ensure Windows Network Profile on all store PCs is set to **Private** (never Public/Guest Wi-Fi).
3. **Prepare Main PC:** Unlock Owner → add at least **1 active employee PIN**, close any unassigned legacy cash drawer, then open **Store settings → Staff & equipment → Add or rename registers** → choose private IPv4 interface → click **Make this the main register** → approve the UAC Windows Firewall prompt (creates inbound TCP `4174` rule `ShipSimple-StoreHub-4174`, Profile `Private`, RemoteAddress `LocalSubnet`, scoped to `runtime\node.exe`).
4. **Create connection file:** Click **Create connection file** → saves `ToughShip-connect-Register-2.txt` (`SSPAIR1.` code, **valid for 5 minutes**). Copy via owner USB stick to the new PC.
5. **Join from Register 2:** New PC must have **no existing local business records** (`emptyStoreGuard`). Open ToughShip → **This PC joins an existing store → Open connection file** → verify store name & register name. *(If reply is interrupted, click **Finish connection**.)*
6. **Configure local hardware:** Set up and test Register 2's own printers, drawer, scale, and card terminal.
   - *How Register 2 prints carrier labels:* Register 2 runs a local print agent polling the hub every `750 ms` and pushing its local printer list every `20 s`. Before spooling, it writes a crash-safe DPAPI journal (`print-client\...\state.protected.json`) and never auto-reprints on interruption.

### Expiry, Renewal & Damaged-Network Repair
- **Renewal window:** Paired device tokens expire in **180 days** (hub cert expires in **1 year**); ToughShip flags **`renew_soon`** within **30 days** of expiry.
- **Renewing without losing register identity:** Issue an encrypted, hub-signed **`SSRENEW1.` renewal file** (**15-min TTL**) from the hub and import it on the paired register—preserves its original station ID, drawer, and printer bindings.
- **Damaged `network.protected.json`:** ToughShip enters blocked repair mode to protect data. Use **Keep old file & repair connection** (renames damaged file to `network-before-repair-<uuid>.protected.json`; never delete manually).

---

## 3. Automatic Store Backup & Failover (3-PC Continuity)

If you want the counter to **automatically keep running** when the Main PC crashes or loses power:

### Strict 3-Device Requirement
Requires **3 independent Windows PCs** on the private store LAN (router DHCP IP reservations + Windows Sleep set to Never recommended):
1. **Main register (`role: 'data'`)** — active leader with live store + replica.
2. **Backup register (`role: 'data'`)** — standby data node holding verified real-time replicas; automatically takes over if Main stops.
3. **Separate Store Backup Device / Witness (`role: 'arbiter'`)** — an **unused 3rd PC** with **zero** store records and its own local PIN. Acts as the split-brain tie-breaker AND extra replica. *(A USB drive CANNOT be a witness! Witness never takes customer sales—browser shows `witness-status.html`.)*
- *Additional registers (`role: 'client'`):* Automatically follow whichever data node holds the active lease, but cannot take over as leader.

### Setup & How Failover Works
1. Pair Main and Backup registers normally (same release; hardware tested on each).
2. On the 3rd empty PC, double-click **`windows\Set up Store Backup Device.cmd`** → opens `http://127.0.0.1:4173/witness-status.html?setup=1` → create local PIN → pick private LAN IP & approve **port `4175`** firewall (`ShipSimple-StoreHub-4175`) → download **`ToughShip-store-backup.shipcontinuity`** (**10-min TTL**).
3. On Main PC: **Store settings → Staff & equipment → Keep the store running** → select Backup register + `.shipcontinuity` file → Preview (generates multi-IP shared TLS hub cert for both data PCs) → Enable.
4. Enable **Open automatically after Windows sign-in** on all 3 PCs (creates `ToughShip automatic backup.vbs` in user Startup folder).
5. **Zero split-brain guarantee:** Every mutating action replicates over TLS 1.3 + Ed25519 signed RPCs on port **`4175`** to at least one separate device AND commits on the witness before returning to the browser. Leader holds a monotonic **`15-second` lease** (renewed every 5s; witness enforces a 31s quarantine after its own restart). If the witness or all remote replicas are unreachable, writes safely pause (`503 CONTINUITY_STORE_PAUSED`).
6. **Automatic takeover:** When Main stops, Backup waits for Main's 15s lease to expire, pulls any missing replica delta from Witness, acquires the new term, materializes `%LOCALAPPDATA%\ShipSimple-Continuity\active\generation-<uuid>`, and starts Hub TLS on `4174`. When old Main boots back up, it automatically demotes to client and follows the new leader!
7. **After failover:** Owner checks any interrupted operations flagged in `reviewItems` (e.g., an in-flight payment or label purchase) and clears them with a 10–1000 char review note.
8. **Always rehearse:** Test an actual controlled main-PC interruption before relying on failover in production.

---

## 4. Encrypted Backups, Offsite WebDAV, Recovery Kit & Restore Drills

### Daily Encrypted Backups (`.shipbackup`)
- **Path:** **Store settings → Reports & backups → Backups & restore**.
- **Encryption:** AES-256-GCM + `scrypt` (`N=32768`) with owner passphrase (**12–256 chars**). **Keep the passphrase completely separate from the store PC** (without it, nobody can decrypt the backup!).
- **Automatic daily check:** Every `60 s` while ToughShip is running, creates a new `.shipbackup` if `>= 24 hours` since the last backup. Default local folder: `%LOCALAPPDATA%\ToughShip Backups`.
- **Bounds & consistency:** Max `96 MiB` encrypted file (`64 MiB` plaintext JSON, `100,000` records). Double-scans the store and immediately decrypts/verifies every backup. **Refuses to run** if `shippingHold`, `rescueReviewRequired`, pending restore, or active counter writes exist.
- **Extra Copy (USB or Cloud-Synced Folder):** Under **Keep an extra copy on another drive or cloud folder**, choose a **dedicated subfolder** on a removable USB drive (`<Drive>:\ToughShip Backups`) or OneDrive/Google Drive/Dropbox (never a bare drive root, UNC `\\server\share`, symlink, or mixed folder). Verifies byte-for-byte SHA-256, writes `.sha256` sidecar, and prunes old copies (default **30**, configurable `5–365` or `0` = keep all; primary folder copies are never auto-deleted).
- **Offsite HTTPS WebDAV (`Keep a copy away from the store`):** Uploads create-only (`If-None-Match: *`) to a public HTTPS WebDAV FQDN (blocks private/local IPs to prevent SSRF) and performs full streaming SHA-256 readback verification.

### Recovery Kit, Safe Rehearsal & Cold Restore
- **Recovery Kit ZIP (`ToughShip-recovery-kit-YYYY-MM-DD.zip`):** Contains latest verified `.shipbackup`, `recovery-manifest.json` (SHA-256 + version), and offline printable `OPEN-RECOVERY-INSTRUCTIONS.html`. Contains **no** password, installer, or carrier logins.
- **Same-PC Rehearsal (`Test recovery safely`):** Extracts & verifies into a temporary `.shipsimple-recovery-check-<uuid>` folder without touching your live store.
- **Cold Restore on a Replacement PC:**
  1. Install ToughShip under the daily Windows account and set an Owner PIN on the empty PC.
  2. Open **Backups & restore** → Inspect `.shipbackup` with backup passphrase → confirm restore.
  3. Restore stages into `.ShipSimple-restore-<uuid>` and applies atomically on the **next restart** (preserving old folder as `ShipSimple Previous <ISO>-<uuid>`).
  4. **Post-restore safety locks:** Restore automatically clears carrier purchase approvals (`enabledCarriers = []`), printer test approvals, and register pairings, and activates **`restoreReviewRequired`** until the owner verifies records, re-tests printers/carriers, and completes post-restore review.
  5. **Recovery Drill Evidence:** Owner can record structured disaster-recovery drills (RPO/RTO targets, 6 reconciliation checks, 6 replacement-PC attestations) stored immutably in `recovery-evidence`.

---

## 5. Sealed Rescue (Emergency Snapshot During `shippingHold`)

- **When to use it:** Your PC is failing/dying AND normal `.shipbackup` is blocked because of an unresolved `shippingHold` / `purchase_unknown` / incomplete shipment link.
- **Format:** `.shiprescue` (`ToughShip-Rescue-<ISO>-<uuid>.shiprescue`) encrypted with a **separate ≥12-char rescue password** (not saved anywhere), saved in `%LOCALAPPDATA%\ShipSimple Sealed rescues`. Rejected by normal Backup/Restore screens!
- **Two ways to handle a `.shiprescue` on a replacement PC:**
  1. **Keep encrypted review copy (Quarantine):** Stores unchanged encrypted file + small manifest in non-runnable sibling folder for forensic inspection.
  2. **Reviewed Recovery (on an idle replacement PC with Owner PIN):** Stages the store (max `128` unresolved jobs; requires `canStageForRecovery: true`) and locks all counter writes behind **`rescueReviewRequired`** until Owner opens **Back up store records → Finish recovering this store**, reconciles every unresolved shipment against the carrier account, verifies print queues/physical labels, and enters a 10–1000 char note. *(Ordinary restore checkboxes cannot clear `rescueReviewRequired`.)*

---

## 6. Owner PIN Security & Forgotten PIN Recovery

- **Requirements:** `>= 6` digits OR passphrase `>= 10` chars (max `128`).
- **Lockout & Lease:** **5 failed attempts → 15-minute persistent lockout** (`429 manager_locked_out`). Owner unlock times out after **30 minutes** idle (browser session cookie: **8 hours**).
- **Store-wide Epoch:** Changing or recovering the Owner PIN immediately locks Owner Settings on **every register** without interrupting active staff carts or printers.
- **Best Practice — Enroll an Owner Recovery Key Today:**
  - Format: **`SSRK-<43-char base64url>`**. Two-step enrollment (must re-enter and confirm custody within **15 minutes**). Store printed/offline away from the counter!
  - **Forgot Owner PIN:** Use **Forgot Owner PIN** + your confirmed `SSRK-...` key (rate-limited 5 attempts / 15 min). Sets a new PIN, clears lockout, and **consumes the recovery key** (enroll a fresh key immediately afterward!).
- **What if you forgot the Owner PIN AND never saved a Recovery Key?**
  - **NEVER delete `settings.protected.json`!** There is no master backdoor PIN.
  - Set up a fresh Owner PIN on an empty replacement PC, then restore your independently held encrypted **`.shipbackup`** using the **backup passphrase** (restoring onto a configured target PC preserves the target PC's new Owner PIN and archives old owner security history read-only).

---

## 7. Unattended Windows Host & Software Updates

### Unattended Windows Host (Boot-Before-Login)
- Optional per-user **Windows Scheduled Task** (`\ShipSimple\ShipSimple-<nodeId>`) using **`TASK_LOGON_PASSWORD`** (never `SYSTEM`, `LocalService`, `NetworkService`, or `S4U` — keeps CurrentUser DPAPI working!).
- Managed via elevated PowerShell script `windows\managed-host-task.ps1` (`Prepare`, `Install`, `Start`, `Enable`, `Disable`, `Rebind`, `Status`, `Remove`; mutating actions require `-Confirmed`; requires actual Windows account password via `Get-Credential`, not Windows Hello PIN).
- Auto-starts 30s after boot, runs watchdog every 5s over authenticated named pipe `\\.\pipe\ShipSimple-Host-<nodeId>`.
- **Important guardrails:** Blocks startup after cold restore (`HOST_REBIND_REQUIRED` → run `Disable` → `Status` → `Rebind -Confirmed`) or staged restore (`HOST_RESTORE_REVIEW_REQUIRED` → disable host, finish restore via ordinary launcher, stop, then rebind).

### Software Updates (Single-PC OTA vs. Coordinated Shared Store)
- **Single-PC 1-Click OTA:** Finish pending payments/labels, create a backup, then open **Store settings → Staff & equipment → Software updates (OTA)** (`/#software-updates`). Checks `maxedouttech/toughship` GitHub Releases, downloads installer + `.sha256` to `%TEMP%\ToughShip-Updates\`, verifies SHA-256, and runs `/SILENT /SUPPRESSMSGBOXES /NORESTART /LAUNCHAFTER`.
- **Multi-register stores:** Every PC in a paired or continuity store **must run the exact same release** (`RELEASE_PEER_MISMATCH`). Coordinated cluster updates (**Store settings → Staff & equipment → App updates**) follow strict order **`register` → `spare` → `authority` → `main`** with Ed25519 signed manifests, pause/drain/backup/snapshot gates, and code-only rollback.
- **After updating:** Open a saved record, verify printers & payment setup, and click **Reload** on the ToughShip Carrier Helper extension in Chrome/Edge if installed.
