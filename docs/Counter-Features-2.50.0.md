# ShipSimple 2.50.0 — Counter Features Guide

ShipSimple 2.50.0 introduces three production-readiness pillars built for live retail pack-and-ship stores running Windows 11.

## 1. Native Windows System Tray Launcher & Signed-Ready Installer Pack
- **`windows/ShipSimple.exe`** (`windows/native-tray/ShipSimpleTray.cs`, built offline by `scripts/release/build-native-tray.ps1`):
  - Native Windows GUI executable with **zero `.cmd` console flash**.
  - **Single-instance protection**: double-clicking again opens the counter window cleanly without spawning duplicate servers.
  - **System Tray controls**: live `/api/health` status indicator, **Open Counter** (standalone Edge/Chrome `--app` window), **Open Shipment Hub**, **Open Customer Display**, **Start with Windows** toggle (`HKCU\Software\Microsoft\Windows\CurrentVersion\Run`), **Open Store Data Folder**, **Restart Counter**, and graceful **Exit ShipSimple**.
- **Production Installer & Code Signing**:
  - `windows/installer/ShipSimple.iss`: Inno Setup 6 installer targeting `{localappdata}\Programs\ShipSimple`, optional desktop shortcut and quiet tray auto-start, preserving store records under `{localappdata}\ShipSimple` on upgrades/uninstall.
  - `scripts/release/sign-windows-release.ps1`: Signs `windows\ShipSimple.exe` and `ShipSimple-Setup-2.50.0.exe` via Authenticode (`signtool.exe` with PFX or certificate thumbprint) or Microsoft Azure Trusted Signing, and verifies signatures with `Get-AuthenticodeSignature`.

## 2. Automated Secondary / Offsite Encrypted Backup Sync & Health UX
- **Smart Destination Discovery** (`lib/backup-targets.mjs`, `GET /api/backups/suggested-targets`): automatically detects connected removable USB drives and synced cloud folders (OneDrive, Google Drive, Dropbox) and presents 1-click destination buttons inside **Back up store records**.
- **SHA-256 Sidecars & Safe Rotation** (`lib/backups.mjs`, `dist/backup-ui.mjs`): writes an accompanying `<backup>.shipbackup.sha256` verification file on every secondary copy, prunes oldest copies beyond your configured retention limit (`14 / 30 / 60 / 90` or keep all, never deleting non-ShipSimple files or the active latest copy), and displays a live **Synced · SHA-256 verified** or **Drive disconnected** health badge.

## 3. Live Carrier Tracking, End-of-Day Manifests, Customer Address Display & Drop-Off Commissions
- **Shipment Hub Live Tracking & Exceptions** (`lib/operations-api.mjs`, `lib/shipment-hub.mjs`, `dist/shipment-hub-ui.mjs`): surfaces saved carrier tracking statuses (*Label created*, *In transit*, *Out for delivery*, *Exception / Delay*, *Delivered*) right in the Shipment Hub table and inspector, plus an **Exceptions / Delays** alert tab whenever a carrier reports a delay or exception.
- **End-of-Day Carrier Handover Manifest** (`GET /api/operations/shipment-hub/manifest`, `#nx-print-manifest`): 1-click printable carrier closeout manifest grouping all staged `Ready for Carrier` boxes by carrier with box counts, tracking number checklist, and a driver signature / printed name / pickup time sign-off block.
- **Customer Address Confirmation & Touch Signature Display** (`dist/customer-display.html`, `dist/customer-display.mjs`, `dist/customer-display.css`, `dist/customer-display-confirm.mjs`): click **Confirm address on customer display** on Step 1 to display the full delivery address in large print on a customer-facing monitor/tablet with an HTML5 touch/mouse signature pad and **Looks right — Confirm address** / **Needs a correction** controls that broadcast live confirmation back to the clerk over same-origin `BroadcastChannel` (strict `connect-src 'none'` CSP).
- **Drop-Off Commission Reconciliation** (`lib/dropoff-commission.mjs`, `GET /api/reports/dropoff-commission`, **Reports Hub → Other business reports**): reconciles UPS Access Point, FedEx OnSite/HAL, USPS, and DHL drop-offs and prepaid returns by date range with editable per-package payout rates, daily volume breakdowns, and formula-safe CSV export.
