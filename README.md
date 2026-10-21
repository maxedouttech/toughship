# ShipSimple 1.0 — Windows shipping counter

ShipSimple compares transportation rate estimates from **DHL Express, FedEx, UPS and USPS**, adds the store's markup, and provides a price to enter in **NCR Voyix Silver**. Enter a package once and request rates from connected carrier APIs. Carrier website links remain available for unsupported shipments and manual confirmation.

This release is a local Windows 11 application with a browser interface. **Carrier API adapters are implemented; the business must supply approved API credentials and verify its actual account prices before customer use.** Website logins alone do not enable automatic rates. No merchant production credentials were supplied during development, so live account acceptance and price parity have not been verified.

ShipSimple requests prices only. It does not purchase labels, book pickups, submit customs declarations, take payment, or automatically enter a sale in Silver.

## Windows 11 quick start

1. Extract the complete **ShipSimple-Windows-1.0.0.zip** to a permanent, normal folder, such as a ShipSimple folder in Documents. Open the extracted folder rather than running files inside the ZIP.
2. Double-click **Start ShipSimple.cmd** in the package root. It opens the local counter in the default browser at [http://127.0.0.1:4173](http://127.0.0.1:4173).
3. Optionally open `windows` and run **Create Desktop Shortcut.cmd**. This creates a shortcut for the current Windows user only. Keep the extracted folder in its current location.
4. Open **Store setup**, complete the manager setup below, and perform account verification before serving customers.

The Windows package includes its Node.js runtime. **No separate Node.js installation, administrator access, PowerShell execution policy change or terminal work is required for staff.** Launching the app starts a hidden local process. Reopening the shortcut reuses a healthy ShipSimple instance. The launcher refuses an unrelated program using port 4173 rather than stopping it. The process ends when Windows signs out or restarts; the shortcut starts it again.

The server binds only to `127.0.0.1`, not the store network or the public internet. Internet access is still needed for carrier rates and carrier websites. The hosted review preview is a separate, manual comparison preview; use this Windows package for local API connections and protected settings.

Give counter staff [Windows-Quick-Start.txt](docs/Windows-Quick-Start.txt). Staff can use the application without developer tools.

## One-time manager setup

In **Store setup**, save the business name, full US origin address, ZIP, IANA time zone, and pickup basis. Choose the pickup basis that matches the store's carrier arrangement. The app does not schedule a pickup, and a separately billed pickup fee may be additional.

Create a manager PIN with **at least six digits**, or a passphrase with **at least ten characters**. Manager settings unlock for five minutes. Five incorrect attempts lock manager access for fifteen minutes, including attempts from a new browser session. Do not share the Windows login: the Windows account is the primary access boundary, and staff using it can request quotes. The manager PIN protects ordinary access to settings; it cannot protect against someone who controls the same Windows account or the machine.

The starting rule is **20% markup on carrier cost, plus a $0.00 handling fee**. A $10.00 carrier cost becomes a $12.00 customer price before POS-applied tax. This is markup on cost, not a 20% profit margin. Money is calculated in integer cents. The manager can change the rule, and doing so invalidates existing automatic quotes.

Connect each carrier in local manager settings using credentials issued for its **API**. Never paste credentials into chat, put them in source files, or use a carrier website password as an API secret. DHL's API credential fields are named username/password, but they must contain DHL-issued **MyDHL API** credentials rather than a MyDHL website login.

| Carrier | Connection values and access |
| --- | --- |
| DHL Express | MyDHL API username, API password and Express account number, with rating access approved by DHL. DHL eCommerce is outside this integration. |
| FedEx | Developer project client ID/key, client secret and linked shipping account number. The implemented flow is ordinary shipper client credentials. |
| UPS | Developer app client ID, client secret and linked shipper account number, with Rating access and negotiated/account rates enabled. |
| USPS | Modern REST API client ID and client secret, authorized Prices APIs, and the correct retail, commercial or contract price basis. Contract pricing also needs the eligible EPS account. Commercial rates require an eligible postage purchase method. |

Choose **production** for real customer pricing or **sandbox** for testing. Sandbox prices are visibly marked and cannot be copied through the automatic customer quote action. Saving credentials does not establish carrier approval or prove that an account's price is correct. Carrier entitlement and onboarding remain the business's responsibility.

Adapter details, supported extras and official source links are in [FedEx/UPS notes](docs/fedex-ups-api.md) and [DHL/USPS notes](docs/dhl-usps-api.md).

## Counter workflow

1. Enter the **packed** weight, outside dimensions, destination, ship date, address type and requested extras. Automatic comparison uses one package in the customer's own box. For international goods, enter the actual contents, customs value and country of manufacture and confirm the customs/duty check.
2. Choose **Find shipping prices**. Connected carriers are queried concurrently. Review each service's price basis, returned delivery information, warnings and customer price. A carrier that fails is reported separately; a failed request is never treated as a free shipment.
3. Select an appropriate service and choose **Copy price for Silver**. The app checks the current automatic quote again before providing the amount. Enter the price in Silver's shipping item, then check the item and amount before completing the sale. POS-applied tax is separate.
4. Purchase the actual shipping label through the carrier's approved workflow, using the same account, package, ship date, address type and extras. ShipSimple has not booked or paid for that shipment.
5. Choose **Start next package** to clear the previous customer before entering another package.

Automatic quotes expire after **15 minutes**. A newer search supersedes older quotes. Package edits clear current results, and store or credential changes invalidate saved automatic quotes. Quotes and shipment details stay in process/tab memory and are lost when the page or app restarts. Store configuration persists. The browser and operating system may retain form history or clipboard data according to their own settings; copied shipment notes use the Windows clipboard.

For a carrier error or unsupported option, use its official website, match the complete shipment and enter only a confirmed final USD total in the manual comparison workflow. Staff-entered quotes are labeled separately. The displayed lowest price means the lowest eligible result currently present, not every service the carrier may offer.

## Check before the first live customer

The owner or setup person must connect the business's approved production accounts and compare representative shipments against the **same business account on each carrier website**. Check each carrier separately, including domestic and international routes the store will use, residential/commercial addresses, weights and dimensions, ship date, pickup basis, value/protection, signature, service and the final USD transportation total. Confirm that negotiated, retail, commercial or contract pricing is labeled as intended. Resolve differences with the carrier before using that connection at the counter.

Confirm the store's exact **NCR Voyix Silver edition**, shipping item, manual price-entry permissions and tax configuration with its POS administrator. A price-prompt shipping item may suit an edition that supports it; the app does not assume the edition or make POS changes. Direct POS integration is not included.

Automated fixtures and browser checks establish software behavior, not merchant API entitlement, live negotiated rates, acceptance of goods, guaranteed transit, label purchase or final carrier invoices. These business acceptance checks remain unperformed until the real accounts and counter PC are available.

## Supported scope and limits

- **US shipping origin, USD prices, one ordinary parcel, own packaging.** International destinations are supported where the connected carrier returns a supported service. This is not a multi-piece, freight, carrier flat-rate packaging or PO Box automatic comparison system.
- **Transportation estimates, not landed cost.** International duties, import taxes, brokerage and destination charges may be additional. Confirm customs admissibility, contents and the duty payer with the carrier. A rate response is not a customs filing.
- Unsupported extras and response combinations fail with a message rather than silently dropping requested options or substituting public prices for required account rates. Some carrier options are intentionally unavailable; see the adapter notes. Carrier coverage, value limits, pickup basis, cutoff times and actual parcel acceptance can affect the final bill.
- Restricted or dangerous goods require the carrier's appropriate review and workflow. ShipSimple does not determine restricted-goods eligibility, fully validate an address, guarantee insurance coverage, or invent delivery promises when the API supplies none.
- The comparison does not buy postage. USPS commercial/contract eligibility and the actual postage purchase method must agree. Published retail/commercial rates are not represented as negotiated account rates.
- Carrier API details can change. Recheck official API documentation and account parity when updating integrations or carrier arrangements.

## Local storage and security

Persistent configuration lives at **`%LOCALAPPDATA%\ShipSimple\settings.protected.json`** for the Windows user running the app. The file contains an encrypted envelope; settings, carrier credentials, PIN hash and lockout state are inside Windows **DPAPI CurrentUser** protection. The directory is restricted to that user, and updates use a temporary encrypted file followed by an atomic rename. The app refuses unreadable or corrupt protected settings instead of replacing them. Copying the file to another Windows user or PC is not a credential migration process.

PINs are salted and hashed with scrypt. Browser sessions use a random HTTP-only, SameSite=Strict cookie and a CSRF token; changing requests require the exact local Origin. Manager access is checked on credential and settings writes. The local loopback connection uses HTTP; carrier API connections use HTTPS. Saved credential values are never returned by the server. Credentials are not stored in browser storage, placed in process arguments or written to request logs. OAuth tokens remain in request memory. Shipment data is sent to the carriers queried so they can calculate prices.

The server validates the exact loopback Host header, caps JSON request size, limits rate searches, restricts asset paths, and sends browser security headers. The launcher checks the app identity and protocol before reusing a running local service. These controls reduce browser-origin and accidental-use risks; they do not replace a properly secured Windows account and PC.

### Forgotten manager PIN or damaged setup

Ask the setup person or IT administrator to handle recovery. First close ShipSimple's local process or sign out of Windows. In the same Windows account, open `%LOCALAPPDATA%\ShipSimple` in File Explorer and make a protected backup of `settings.protected.json`. Keep the backup private: it contains the encrypted configuration.

Only after the owner understands that this resets the setup, rename the original settings file to a clearly dated backup name. Do not overwrite or delete the backup. Start ShipSimple again, create a new manager PIN, restore the store settings manually, and re-enter approved API credentials through manager settings. **All saved settings and carrier connections must be set up again.** There is no PIN-recovery backdoor. If encryption cannot be opened, return to the original Windows account or work with IT rather than weakening Windows protections.

## Runtime and development

The Windows distribution includes the official Windows x64 **Node.js 24.22.1 LTS** runtime. Its download archive checksum and Authenticode signature were verified during packaging; [runtime/provenance.json](runtime/provenance.json) records the source, SHA-256 and signer, and [runtime/NODE-LICENSE.txt](runtime/NODE-LICENSE.txt) preserves the license. This verification concerns the bundled Node runtime; it is not a malware certification of the whole application. The runtime executable is omitted from Git and supplied in the Windows release package. The launcher can fall back to an installed Node.js **22 or later** when the bundle is absent.

Source development requires Node.js 22 or later. There are no third-party npm runtime dependencies or installation step:

```powershell
npm test
npm start
```

`npm start` runs the protected Windows local server on `127.0.0.1:4173`. Production credential storage requires Windows; tests inject an explicit temporary cipher or memory store when appropriate. Tests do not need carrier credentials and do not buy shipping. The Windows-specific storage test also checks a real DPAPI roundtrip in a temporary directory.

For isolated browser QA, run `npm run test:browser:server` and open `http://127.0.0.1:4187`. This server uses memory-only settings and synthetic carrier responses; use dummy credentials with **Sandbox** selected. Never use its fixture prices for a customer or enter real credentials there. `tests/connected-browser.js` provides the connected-flow browser checks. Keep the ordinary counter address at port 4173 separate from this QA address.

| Location | Purpose |
| --- | --- |
| `dist/` | Browser interface, calculation helpers and local API integration. |
| `server.mjs` | Loopback-only HTTP server and static asset protection. |
| `lib/api.mjs` | Manager actions, carrier rate coordination, quote expiry and POS copy checks. |
| `lib/shipment.mjs` | Store configuration and shipment normalization. |
| `lib/carriers/` | Rate-only DHL Express, FedEx, UPS and USPS adapters. |
| `lib/security.mjs` | Sessions, CSRF, PIN verification, lockouts and request limits. |
| `lib/store.mjs` | DPAPI credential vault and atomic configuration updates. |
| `windows/` | Hidden launcher and optional desktop shortcut creation. |
| `tests/` | Calculation, validation, carrier fixtures, API and security tests. |
| `output/` | Local verification artifacts; excluded from Git. |

Tests cover price arithmetic, API request/response normalization, option and currency handling, sanitized failures, stale/superseded quotes, manager restrictions, CSRF/Origin/Host checks, request limits, asset paths and protected-storage behavior. Browser acceptance should additionally exercise manager setup, keyboard navigation, validation, rate selection, copying, changing a package, quote expiry and the next-customer reset on the actual Windows counter browser.

Do not place production API secrets in this repository, `.env` files, fixtures, screenshots or issue reports. Carrier website sessions belong to the carrier; ShipSimple does not collect or automate those logins.
