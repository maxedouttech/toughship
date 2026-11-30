# ShipSimple 2.51.0 — Counter Features Guide

ShipSimple 2.51.0 introduces four retail power tools designed for high-speed daily pack-and-ship counter operations.

## 1. Carrier Claims Manager (Encrypted Damage & Loss Tracker)
- **Access:** **All tools → Shipping & returns → Carrier claims**, **Shipment Hub → Inspector → File carrier claim**, or `Alt+5` / `Ctrl+K`.
- **Encrypted at Rest:** Stored in `claims/state.protected.json` using ShipSimple’s Windows DPAPI cipher and atomic writes.
- **Carrier Deadline Protection:** Automatically computes carrier filing deadlines based on carrier & claim type (UPS 60d, FedEx 60d damaged / 270d lost, USPS 60d, DHL 30d) and highlights draft claims due within 7 days.
- **Financial & Audit Tracking:** Tracks Claim Code (`CLM-YYYYMMDD-001`), Carrier Claim #, Claimed Amount, Carrier Payout Received, Customer Reimbursed, full timestamped activity notes, and formula-safe CSV export (`GET /api/claims/export`).

## 2. Quick Command Palette (`Ctrl+K` / `F2`) & Keyboard Shortcuts
- Press **`Ctrl+K`** (or **`F2`**, or click **Quick jump · Ctrl+K** in the top bar) from anywhere on the counter to fuzzy-search and launch any tool, report, or action without taking your hands off the keyboard.
- Direct shortcuts: **`Alt+1`** New Shipment · **`Alt+2`** Shipment Hub · **`Alt+3`** Register POS · **`Alt+4`** Batch Drop-off · **`Alt+5`** Carrier Claims · **`Alt+B`** Smart Box Fitter.

## 3. Smart Box Fitter & Carrier DIM Weight Optimizer
- **Access:** Click **Smart Box Fitter & DIM** next to Saved Box on Step 1 (or press `Alt+B`).
- Enter unpacked item dimensions (`L × W × H`), optional actual weight, and protection level (*Already boxed 0"*, *Standard 1"*, *Fragile 2" carrier standard*, or *Heavy/Double-box 3"*).
- Ranks your store’s saved boxes and standard pack-and-ship boxes by tightest 3D fit, displaying live **UPS/FedEx DIM weight (`÷139`)**, **USPS DIM weight (`÷166` over 1 cu ft)**, **Additional Handling / Large Package surcharge alerts**, and a 1-click **Use this box** action.

## 4. Customer Shipping Quote Sheet
- Click **Print / copy customer estimate** in the Step 3 Customer Price card (or launch via `Ctrl+K`) to print a clean store-branded estimate sheet or copy plain-text pricing for SMS/email.
- Displays only customer-facing prices (with store markup & handling included) — never exposing wholesale carrier costs or markup percentages.
