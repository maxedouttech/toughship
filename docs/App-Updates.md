# ToughShip Software Updates & Closing Cleanly

ToughShip makes keeping your store up to date simple and safe — **without ever touching your saved sales, customers, mailboxes, API keys, or printer settings** (which live separately in `%LOCALAPPDATA%\ShipSimple`).

---

## Part 1: Everyday One-Click Updates (Recommended for Most Stores)

When you install ToughShip with the official Windows installer (`ToughShip-Setup-vX.Y.Z.exe`), ToughShip automatically checks [GitHub Releases](https://github.com/maxedouttech/toughship/releases) for newer versions and lets you update in one click.

### How to Check & Install an Update
1. **Spot the notification or check manually:**
   - When a new release is published, ToughShip shows an **`↑ Update vX.Y.Z`** pill in the top bar and a Windows tray notification.
   - You can also check anytime from **More tools → Check for updates**, **Store settings → Software updates (OTA)**, or by right-clicking the ToughShip icon in the Windows system tray and choosing **Check for Updates…**.
2. **Finish any active customer sale or label print first:**
   - Complete any in-progress card payment or label print before installing. Saved sales, open carts, customers, mailboxes, API keys, and printer choices all stay intact.
   - If your store uses an **Owner PIN**, unlock **Store settings** first so only an owner/manager can trigger an update.
3. **Click `Download & Install vX.Y.Z`:**
   - ToughShip downloads the official Windows installer directly from GitHub Releases and verifies its **SHA-256 cryptographic checksum** against the matching `.sha256` file before running anything.
   - ToughShip closes cleanly, runs the silent upgrade in place, and reopens automatically on the new version.

> **Using the Portable ZIP?** ToughShip still checks for updates and lets you either click **Download & Install** to switch to the auto-updating Windows installer (using your exact same `%LOCALAPPDATA%\ShipSimple` store data) or open GitHub Releases to download the new portable ZIP manually.

### Closing ToughShip Cleanly
- **Normal single-PC use:** Closing the last ToughShip window (`×`) automatically shuts down both ToughShip and its local background server within a few seconds — nothing lingers in the background.
- **Keep running quietly in the system tray (optional):** Right-click the ToughShip icon in the Windows system tray and check **Keep running in tray when window closes** or **Start with Windows**.
- **Multi-register store hosts:** When a PC is hosting shared records for other store registers, ToughShip stays running in the system tray automatically so connected counters never lose access. Right-click the tray icon → **Exit ToughShip** whenever you want to shut it down manually.

---

## Part 2: Coordinated Multi-Register Cluster Updates (Advanced / Enterprise)

For multi-register stores running a commissioned Windows update supervisor and offline publisher-signed release manifests, open **Store settings → Staff & equipment → App updates**.

The screen shows what is ready and what still needs setup. Coordinated cluster installation requires a separately commissioned Windows update supervisor and a trusted publisher public key checked on every register and the store backup device. A signed Node runtime alone does not sign ToughShip.

When commissioning is complete, the coordinated sequence is:

1. Choose the approved publisher-signed release manifest. Every PC independently checks the manifest, original archive, and all staged app files.
2. Save current entries and finish or review any active payment, label purchase, or printer action. Saved unpaid sales and open cash drawers can remain open.
3. Pause the store through its authority, protect current work, and make a separate verified backup of the exact paused store.
4. Install the checked app release on each device. The original app folder, store records, register identities, drawers, and printer settings are retained.
5. Check the exact running release and original record/device bytes on every PC before reopening the store.

Keep every PC powered on and connected to the store network during a cluster update. If a reply is interrupted, click **Check saved step** or reopen **App updates** — the original step ID remains saved. Do not extract a different app over a running folder, delete an update journal, set a register up as an independent store, or repeat a payment or label purchase.

If installation has started and cannot continue, the checked **code-only rollback** returns all PCs to the preserved previous app while keeping current business records intact.

### Prepare and Check a Signed Manifest (Release Operators)
The release operator can sign an audited Windows archive with `scripts/release/sign-release.mjs` (using an offline Ed25519 private key and the audited archive's SHA-256) and verify it with `scripts/release/verify-signed-release.mjs`.
