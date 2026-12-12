# Reporting a security issue

Email the maintainer privately at [max@maxedout.tech](mailto:max@maxedout.tech). Include the ToughShip version and build, the affected feature, what you observed, and the impact on the store. Use made-up names and transactions in examples. Keep customer records, tracking numbers, credentials, PINs and backups out of reports and public issues.

## How ToughShip handles store data

- **On the register.** The Windows desktop app keeps its main store in the current Windows account’s local application data folder. Protected records and saved integration credentials use Windows Data Protection API (DPAPI) under the current Windows user. Network configuration, continuity state and reference data use separate folders. Use the app’s encrypted backup and restore workflow when moving store records to another PC.
- **In the browser.** The counter serves its interface locally and limits scripts and connections to its own origin. The counter checks the browser session, origin and CSRF token for protected changes. Staff permissions and owner approval apply according to the operation.
- **On the network.** The local server can contact outside services, including GitHub for software updates, USPS for postage reference updates, and configured shipping, payment or email providers. The optional phone kiosk has a separate LAN listener that accepts walk-in submissions and shows basic store information, including the business name, city and state.

## At the store

Use a dedicated Windows account and a separate employee PIN for each cashier. Keep the backup passphrase separately from the encrypted backup. Test a restore on a second PC before relying on it for recovery. For installation verification, the [current release](https://github.com/maxedouttech/toughship/releases/latest) lists the downloads, checksums and signing status.
