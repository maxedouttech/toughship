# Update ToughShip on Windows

## Update a single PC

1. Save current work. If a payment, postage purchase or print is pending, check its original result before restarting the app. Keep a recent encrypted backup. [Backup and recovery](Recovery-Kit-and-Test.md)
2. Open **Store settings → Staff & equipment → Software updates (OTA)**, or right-click the ToughShip tray icon and choose **Check for Updates…**. The screen shows the running version and the latest public GitHub release the PC could reach.
3. When a newer version is available, choose **Download & Install**. If prompted, unlock Store setup first. The updater downloads the Windows installer and verifies its SHA-256 before starting it. Check the [official release notes](https://github.com/maxedouttech/toughship/releases/latest) for the signing status of the installer and launcher.
4. After ToughShip reopens, return to **Software updates (OTA)** to verify the running version. Sign in under the usual Windows account and open a saved record. Store records stay in the existing Windows profile, separate from the application files.

**Portable ZIP users** can open the GitHub release, extract the entire ZIP into a new permanent folder, and double-click **ToughShip.exe** inside the extracted folder after closing the old app. Choosing **Download & Install** from a portable copy launches the Windows installer. Keep using your established profile and shortcuts if you have a separately configured demo or store.

## Close a register

On a standalone PC using the tray launcher, closing the last counter window normally lets the local server exit. **Keep running in tray when window closes** keeps it available after the counter closes. A host serving other registers also stays available in the tray. Choose **Exit ToughShip** when you intend to stop the host and have arranged downtime for the other counters.

## Update a shared store

Plan for the same release on all registers and the backup device. The single-PC update button updates the computer where it runs.

**Store settings → Staff & equipment → App updates** is the separate coordinated-update screen. It requires a commissioned Windows update supervisor and a trusted publisher key on the target devices. Check the screen for readiness before scheduling a coordinated update. A GitHub download checksum alone cannot satisfy the signed-manifest requirement.

During a coordinated update, save current work, resolve uncertain payments and printing, then follow the checks for pausing the store, verifying its backup, staging and installing the approved release, and checking the running version before reopening. If a response is interrupted, reopen **App updates** and use **Check saved step**. Keep the participating PCs available throughout.

For maintainers preparing an approved release manifest, see the [release tooling guide](https://github.com/maxedouttech/toughship/blob/v1.0.3/scripts/release/README.md).
