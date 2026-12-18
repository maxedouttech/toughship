# 07 — Power-User Internals, Local HTTP API, Accounting Exports & Windows Diagnostics

**Applies to:** ToughShip Counter Windows v1.0.3 (build 3.7.3) — Node.js `>= 22` (bundled signed Node `24.22.1` in `runtime\node.exe`), zero external runtime npm dependencies.

> **Agent Safety Notice:** Read-only probes (`GET /api/health`, `/api/session` public summary, `/api/store-network/local-state`, `/api/continuity/status`, and the PowerShell 5.1 diagnostic snippets below) are safe to run anytime. **NEVER** run mutating POST/DELETE endpoints, print/kick hardware, restore backups, change credentials/firewall/tasks, or restart ToughShip without explicit user confirmation.

---

## 1. Ports, URLs, Environment Variables & Launcher CLI

### Network Ports
| Service | Default Port | Bind Host / Protocol | Firewall Rule |
| --- | --- | --- | --- |
| **Main Counter UI & Local API** | `4173` (`SHIPSIMPLE_PORT`) | `127.0.0.1` ONLY (HTTP; rejects `localhost` or LAN Host with `403 host_rejected`) | None (loopback) |
| **Multi-Register LAN Hub** | `4174` | Selected private RFC 1918 IPv4 (HTTPS TLS 1.3 pinned) | `ShipSimple-StoreHub-4174` (`Private`, `LocalSubnet`) |
| **HA Automatic Backup / Continuity** | `4175` | Selected private RFC 1918 IPv4 (HTTPS TLS 1.3 + Ed25519) | `ShipSimple-StoreHub-4175` (`Private`, `LocalSubnet`) |
| **Opt-In LAN Walk-In Kiosk** | `appPort + 1` (`4174`, configurable `1024–65535`) | `0.0.0.0` (isolated HTTP; `/kiosk.html` & `/api/kiosk/submit` only) | None auto-created *(pick an alternate port like `4176` if Hub uses `4174`!)* |
| **Unattended Managed Host IPC** | Named pipe | `\\.\pipe\ShipSimple-Host-<nodeId>` (32-byte secret JSON-line RPC) | Local only |

### Local URLs & Deep Links
- Counter UI: `http://127.0.0.1:4173/` (serves `witness-status.html` on Witness PCs)
- Shipment Hub: `http://127.0.0.1:4173/#shipment-hub`
- Software Updates (OTA): `http://127.0.0.1:4173/#software-updates`
- Customer Display (Monitor 2): `http://127.0.0.1:4173/customer-display.html`
- Walk-In Kiosk: `http://127.0.0.1:4173/kiosk.html` (or `http://<lan-ip>:<kiosk-port>/`)
- Store Backup Device (Witness) Setup: `http://127.0.0.1:4173/witness-status.html?setup=1`

### `ToughShip.exe` CLI Flags & Environment Variables
- **`ToughShip.exe` flags:** `--no-browser`, `--port <1024–65535>`, `--check` / `--version` (verifies Win32 Job Object), `--shutdown` / `--exit` (gracefully signals `Local\ShipSimple-Counter-Shutdown-<port>` and waits up to 6s), `--check-updates`.
- **Env vars:** `SHIPSIMPLE_PORT` (loopback port override, default `4173`), `LOCALAPPDATA` (determines all 5 `%LOCALAPPDATA%\ShipSimple*` storage roots), `SHIPSIMPLE_OTA_REPO` (default `maxedouttech/toughship`), `SHIPSIMPLE_TRAY_TOKEN` (per-launch 64-hex token for `/api/lifecycle/*`), `SHIPSIMPLE_DATA_DIR` (tray "Open Store Data Folder" menu only—`server.mjs` always resolves storage from `LOCALAPPDATA`).
- **Registry keys:** `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` (`ToughShip` or legacy `ShipSimple` = `"<exe>" --no-browser`); `HKCU\Software\ToughShip` (`KeepInTray` DWORD `0|1`).

---

## 2. Windows Data Directory Architecture & Security Invariants

### The 5 `%LOCALAPPDATA%` Roots (CurrentUser DPAPI + Locked NTFS ACL)
1. **`%LOCALAPPDATA%\ShipSimple\`** — Primary business store (NTFS ACL locked exclusively to current Windows user SID, inheritance disabled; symlinks/junctions rejected):
   - `settings.protected.json` — Store info, markup, EasyPost/carrier/Stripe/Square/SMTP credentials, `managerPinHash`, `managerAuth` lockout, `ownerSecurity`, `printerRouting`, `shippingPricing`, `shippingHold`, `restoreReviewRequired`, `rescueReviewRequired`.
   - `backup-settings.protected.json` — Backup folder, secondary copy, and offsite WebDAV config.
   - `register\` — `checkpoint.protected.json`, append-only `events\`, compressed `history\`.
   - `shipments\` — `index.protected.json` + `<uuid>.protected.json` (labels, customs PDFs, tracking observations, void proofs).
   - `staff\` — `state.protected.json` (employees, PIN hashes, roles, shifts) + `history\`.
   - Domain stores (`<domain>\state.protected.json`): `operations`, `mail-services`, `mail-services-extras`, `customer-accounts`, `inventory-purchasing`, `stocktakes`, `claims`, `notary-log`, `notifications`, `carrier-closeout`, `carrier-billing`, `carrier-capabilities`, `contents-reviews`, `commissioning`, `return-charges`, `label-designer`, `package-shelf-labels`, `retail-tag-batches`, `work-drafts`, `recovery-evidence`, `capacity-observations`, plus `imported-labels\`, `mailbox-forms\`, `reports\`, `record-history\`.
   - Non-secret auxiliary JSON: `easypost-services.json` (in `<dataDir>-Visuals`), `catalog-visuals.json`.
2. **`%LOCALAPPDATA%\ShipSimple-Network\`** — Multi-register TLS hub PFX/cert & pairings (`network.protected.json`), `print-hub\`, `print-client\`.
3. **`%LOCALAPPDATA%\ShipSimple-Continuity\`** — 3-PC continuity profile, `clusters\<id>\replica\`, `witness\`, and `active\generation-<uuid>\`.
4. **`%LOCALAPPDATA%\ShipSimple-Reference\`** — Cached USPS retail postage reference (`usps-retail-v1.json`).
5. **`%LOCALAPPDATA%\ShipSimple-Address-Data\`** — Optional offline Netsyms GIS SQLite address DB (`addresses.sqlite`, opened read-only with `PRAGMA trusted_schema=OFF`).
- **Additional sibling paths:** `%LOCALAPPDATA%\ToughShip Backups\`, `%LOCALAPPDATA%\ShipSimple Sealed rescues\`, `%TEMP%\ToughShip-Updates\`.
- **Zero plaintext logs & in-memory search:** ToughShip writes **no plaintext log files** to disk; fast search (`node:sqlite`) runs strictly in **`:memory:`** (rebuilt lazily from decrypted stores at most every 15s) so customer PII never touches unencrypted disk.

### Non-Bypassable Security Invariants
- Every `POST`/`DELETE` requires: exact `Host: 127.0.0.1:<port>`, `Origin: http://127.0.0.1:<port>`, `X-CSRF-Token` (64-hex `timingSafeEqual`), `X-ShipSimple-Browser-Release` (`1:3.7.3:<tree-sha256>`), and `Content-Type: application/json`.
- Session cookie `shipsimple_session` (`HttpOnly; SameSite=Strict`, 8h TTL) binds `(deviceId, deviceGeneration, stationId)`.
- Owner writes enforce `AsyncLocalStorage` authorization proof (`ownerCredentialEpoch`) immediately before every DPAPI disk write; locking or PIN rotation aborts in-flight writes with `401 owner_approval_changed`.
- Two-person approvals enforce `operator.staffId !== approver.staffId` (120s single-use grant).

---

## 3. Curated Local HTTP API Reference

### Tier A — Unauthenticated Read-Only Health & Status Probes (Safe Anytime)
- `GET /api/health` — `{app:'shipsimple', protocol:2, version:'3.7.3', status:'ok'|'maintenance', release:{...}}`
- `GET /api/release` — Running version, protocol, and build hash
- `GET /api/session` — Public store summary, CSRF token, `manager.{configured,unlocked,expiresAt}`, `station`, `shipping`, hold/restore flags
- `GET /api/store-network/local-state` & `GET /api/store-network/connection` — Standalone/hub/client/repair mode, hub reachability, station name
- `GET /api/store-network/renewal/local-status` — Cert/device expiry status (`renew_soon` within 30 days)
- `GET /api/continuity/status` — HA cluster state (`off|connecting|ready|paused`), `canContinue`, devices, `pendingReviewCount`
- `GET /api/ota/status` — Current vs. latest GitHub Release status
- `GET /api/owner-security/recovery-status` — `{configured, recoveryReady}`
- `GET /api/setup-guide/status` & `GET /api/kiosk/info`

### Tier B — Authenticated Read-Only Diagnostics, Operational Lookups & Accounting Exports
*(Require active Staff PIN session or unlocked Owner session as noted.)*
- **Owner Health & Redacted Support Export (Owner):**
  - `GET /api/owner-health` — Full store health report: station queues, hardware tests, backup freshness, whole-store capacity rows, financial/overdue exceptions, prioritized `issues[]`. *(Note exact path: `/api/owner-health`, not `/api/support-health`.)*
  - `GET /api/owner-health/support` — **Redacted** `ToughShip-support-YYYY-MM-DD.json` (strips customer PII, employee names, credentials, raw station names → `Register 1..N`, and exception IDs). Safe to share with IT/support!
  - `GET /api/readiness` — Full readiness + `storageHealth` (disk free space: `<1 GiB` = `attention`, `<256 MiB` = `review`; record capacities; backup sizes).
  - `GET /api/printers` — Live Windows printer inventory with vendor/DPI/protocol classification.
  - `GET /api/backups/status`, `/api/backups/capacity`, `/api/backups/offsite/status`, `/api/backups/recovery/status`, `/api/rescue/status`, `/api/store-trial/status`, `/api/store-network/state`, `/api/continuity/setup`, `/api/app-updates/status`, `/api/providers/easypost/accounts`.
- **Counter Lookups (`counter` / `reports`):**
  - Fast search: `GET /api/search/fast?q=...&limit=25`
  - Shipments & tracking: `GET /api/shipments`, `/api/shipments/:id`, `/api/shipments/tracking-issues`, `/api/shipments/:id/tracking`
  - Register: `GET /api/register/state`, `/api/register/catalog`, `/api/register/carts`, `/api/register/sales`, `/api/register/till` (`cash_management`), `/api/register/reports` (`reports`), `/api/register/retail-reports/comparison` (`reports`), `/api/store-day-closeout` (`reports`)
  - Operations & Mailboxes: `GET /api/operations/shipment-hub`, `/api/operations/shipment-hub/manifest`, `/api/mail-services`, `/api/mail-services/mailbox-wall`, `/api/mail-services-extras/renewals`, `/api/mail-services-extras/forwarding`, `/api/mailbox-id-report` (owner)
  - Store Analytics, Claims, Notary & Services: `GET /api/reports/analytics` (`cost_view`/owner), `/api/reports/margin`, `/api/reports/dropoff-commission`, `/api/reports/cmra-renewal-hub`, `/api/shipping-overview` (owner), `/api/claims`, `/api/notary-log`, `/api/easypost-services`, `/api/printer-routing`.
- **Bookkeeper & General Ledger Exports (Owner-only):**
  - `GET /api/accounting-export/options` — Timezone, max 366-day range, saved `qbo`/`xero` GL mappings.
  - `POST /api/accounting-export/preview` → `POST /api/accounting-export/download` — Two-step verified ZIP (`ToughShip-bookkeeper-<from>-to-<to>.zip`, up to 32 MiB) containing 20+ reconciled CSVs (`sales.csv`, `tenders.csv`, `refunds.csv`, `invoices.csv`, `till-closures.csv`, `shipping-costs.csv`, `carrier-bill-lines.csv`, `stock-movements.csv`, `summary.csv`, `manifest.json` with SHA-256 & zero-diff control totals).
  - `POST /api/accounting-export/gl-export` — Balanced daily General Ledger journal for **QuickBooks Online (`qbo` CSV)**, **QuickBooks Desktop (`iif`)**, or **Xero (`xero` CSV)** with optional COGS entries across 12 mapped accounts.

### Tier C — High-Risk Mutating Endpoints (EXPLICIT CONFIRMATION MANDATORY)
Never call without explicit written user confirmation:
- **Money / Cards / Till:** `POST /api/register/carts/:id/pay`, `POST /api/register/carts/:id/(square|stripe)/(start|cancel)`, `POST /api/register/sales/:id/refunds`, `POST /api/register/till/(open|movements|close)`, `POST /api/(square|stripe)-terminal/recover`.
- **Postage & Labels:** `POST /api/shipments/(prepare|:id/purchase|:id/void|:id/recover|:id/resolve|:id/print)`.
- **Hardware / Drawer:** `POST /api/printer-routing/(kick-drawer|print-sale|test-receipt|test-label)`, `POST /api/printer/(test|confirm)`.
- **Backups / Rescue / Updates / Network / Continuity / Security:** `POST /api/backups/(create|restore|...)`, `POST /api/rescue/(capture|restore|review)`, `POST /api/ota/install`, `POST /api/app-updates/*`, `POST /api/store-network/(configure|firewall|pair|revoke|join|repair)`, `POST /api/continuity/(enable|...)`, `POST/DELETE /api/providers/easypost`, `POST /api/settings`, `POST /api/owner-security/*`, `POST /api/kiosk/lan`, `POST /api/lifecycle/shutdown`.

---

## 4. Ready-to-Run Read-Only Windows PowerShell 5.1 Diagnostic Commands

All snippets below are **100% read-only** and compatible with built-in **Windows PowerShell 5.1** on Windows 11.

### 1. Check ToughShip Tray & Node Server Processes
```powershell
Get-CimInstance Win32_Process | Where-Object { $_.Name -in @('ToughShip.exe','node.exe') -and ($_.CommandLine -match 'ToughShip|server\.mjs|managed-host') } | Select-Object ProcessId, ParentProcessId, Name, ExecutablePath, CommandLine | Format-List
```

### 2. Check Listening Ports (`4173`, `4174`, `4175`) & Owning Process
```powershell
Get-NetTCPConnection -LocalPort 4173,4174,4175 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { $p = Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue; [pscustomobject]@{ LocalAddress=$_.LocalAddress; LocalPort=$_.LocalPort; PID=$_.OwningProcess; Process=$p.ProcessName; Path=$p.Path } } | Format-Table -AutoSize
```

### 3. Probe Live Local Health, Session Flags, Network, Continuity & OTA Status
```powershell
Invoke-RestMethod 'http://127.0.0.1:4173/api/health' | ConvertTo-Json -Depth 4
Invoke-RestMethod 'http://127.0.0.1:4173/api/store-network/local-state' | ConvertTo-Json -Depth 4
Invoke-RestMethod 'http://127.0.0.1:4173/api/continuity/status' | ConvertTo-Json -Depth 4
Invoke-RestMethod 'http://127.0.0.1:4173/api/ota/status' | ConvertTo-Json -Depth 4
(Invoke-RestMethod 'http://127.0.0.1:4173/api/session') | Select-Object version, restorePending, restoreReviewRequired, rescueReviewRequired, station, manager | ConvertTo-Json -Depth 4
```

### 4. Check Windows Firewall Rules (`ShipSimple` Group) & Private Network Profile
```powershell
Get-NetFirewallRule -Group 'ShipSimple' -ErrorAction SilentlyContinue | Select-Object Name, DisplayName, Enabled, Direction, Action, Profile | Format-Table -AutoSize
Get-NetConnectionProfile | Select-Object InterfaceAlias, NetworkCategory, IPv4Connectivity | Format-Table -AutoSize
```

### 5. Test LAN Reachability from Register 2 / Backup PC to Hub (`4174`) or Continuity (`4175`)
```powershell
Test-NetConnection -ComputerName <HUB_PRIVATE_IP> -Port 4174 -InformationLevel Detailed
Test-NetConnection -ComputerName <PEER_PRIVATE_IP> -Port 4175 -InformationLevel Detailed
```

### 6. Check Print Spooler, Installed Thermal Printers, DPI/Ports & Stuck Jobs
```powershell
Get-Service Spooler | Select-Object Name, Status, StartType
Get-CimInstance Win32_Printer | Select-Object Name, DriverName, PortName, PrinterStatus, WorkOffline, HorizontalResolution, VerticalResolution | Format-Table -AutoSize
Get-Printer | ForEach-Object { Get-PrintJob -PrinterName $_.Name -ErrorAction SilentlyContinue } | Select-Object PrinterName, ID, DocumentName, JobStatus, SubmittedTime | Format-Table -AutoSize
```

### 7. Check Mettler Toledo USB HID Scale (`VID_0EB8`)
```powershell
Get-PnpDevice -Class HIDClass,USB -ErrorAction SilentlyContinue | Where-Object { $_.InstanceId -match 'VID_0EB8' -or $_.FriendlyName -match 'Scale|Mettler|Toledo|HID POS' } | Select-Object Status, Class, FriendlyName, InstanceId | Format-Table -AutoSize
```

### 8. Inspect `%LOCALAPPDATA%\ShipSimple*` Roots, Sizes, NTFS Owner & Reparse Check
```powershell
@('ShipSimple','ShipSimple-Network','ShipSimple-Continuity','ShipSimple-Reference','ShipSimple-Address-Data') | ForEach-Object {
  $p = Join-Path $env:LOCALAPPDATA $_
  if (Test-Path -LiteralPath $p) {
    $files = @(Get-ChildItem -LiteralPath $p -File -Recurse -ErrorAction SilentlyContinue)
    $acl = Get-Acl -LiteralPath $p
    [pscustomobject]@{ Folder=$_; Exists=$true; Files=$files.Count; SizeMB=[math]::Round((($files | Measure-Object Length -Sum).Sum / 1MB),2); Owner=$acl.Owner; Reparse=[bool]((Get-Item -LiteralPath $p).Attributes -band [IO.FileAttributes]::ReparsePoint) }
  } else { [pscustomobject]@{ Folder=$_; Exists=$false; Files=0; SizeMB=0; Owner=''; Reparse=$false } }
} | Format-Table -AutoSize
```

### 9. Check Backup Freshness & Verify Latest `.sha256` Sidecar
```powershell
$dir = Join-Path $env:LOCALAPPDATA 'ToughShip Backups'
$latest = Get-ChildItem -LiteralPath $dir -File -Filter '*.shipbackup' -ErrorAction SilentlyContinue | Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 5
$latest | Select-Object Name, @{N='SizeMB';E={[math]::Round($_.Length/1MB,2)}}, LastWriteTimeUtc, @{N='AgeHours';E={[math]::Round(((Get-Date).ToUniversalTime() - $_.LastWriteTimeUtc).TotalHours,1)}} | Format-Table -AutoSize
if ($latest) { $f = $latest[0].FullName; $actual = (Get-FileHash -LiteralPath $f -Algorithm SHA256).Hash.ToLowerInvariant(); $sidecar = if (Test-Path "$f.sha256") { (Get-Content "$f.sha256" -Raw).Trim() } else { 'MISSING' }; [pscustomobject]@{ File=$latest[0].Name; ActualSha256=$actual; Sidecar=$sidecar; Match=($sidecar -match $actual) } }
```

### 10. Check Disk Free Space (ToughShip Thresholds: `< 1 GiB` Attention, `< 256 MiB` Review)
```powershell
Get-PSDrive -PSProvider FileSystem | Where-Object { $_.Used -ne $null } | Select-Object Name, Root, @{N='FreeGB';E={[math]::Round($_.Free/1GB,2)}}, @{N='UsedGB';E={[math]::Round($_.Used/1GB,2)}}, @{N='Health';E={ if ($_.Free -lt 256MB) {'REVIEW (<256MB)'} elseif ($_.Free -lt 1GB) {'ATTENTION (<1GB)'} else {'OK'} }} | Format-Table -AutoSize
```

### 11. Check Auto-Start Registry, Tray Preferences, Continuity VBS & Managed Host Tasks
```powershell
Get-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -Name 'ToughShip','ShipSimple' -ErrorAction SilentlyContinue
Get-ItemProperty -Path 'HKCU:\Software\ToughShip' -ErrorAction SilentlyContinue
Get-ChildItem -Path (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Startup') -Filter '*automatic backup.vbs' -ErrorAction SilentlyContinue
Get-ScheduledTask -TaskPath '\ShipSimple\' -ErrorAction SilentlyContinue | Select-Object TaskName, State, @{N='User';E={$_.Principal.UserId}} | Format-Table -AutoSize
```
