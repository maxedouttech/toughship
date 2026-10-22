# ShipSimple 1.12.0 — Windows shipping counter

Version 1.12 adds **simultaneous carrier website comparison** with helper **0.7.0**. Up to four independently authorized tabs can send matching whole-shipment estimates to one customer, including 1–20 unequal boxes. Each card shows service choices, carrier cost, the saved 20% markup and packing once. ShipSimple keeps its box measurements as the shared reference; one carrier cannot overwrite another's boxes or prices. Missing proof clears only the affected carrier. Local shipment changes and payment stop all connections. Staff still sign in, finish carrier forms and request quotes. **UPS/USPS business-account screens remain unverified.** See [the comparison guide](docs/Automatic-Carrier-Prices.md) and [1.12 validation](docs/Validation-Report-1.12.md).

Version 1.11 extends optional automatic copying to **DHL, FedEx, UPS and USPS** with helper **0.6.0**. On a supported quote screen, the helper copies visible box details and complete USD service estimates into the matching carrier card; ShipSimple adds the saved 20% markup and packing charges once. Missing or mismatched route, date, address type, package or price proof pauses copying and clears old automatic prices. Carrier account layouts still need live acceptance; a fixture test does not certify a business login. See [automatic carrier prices](docs/Automatic-Carrier-Prices.md) and the [1.11 validation report](docs/Validation-Report-1.11.md) for supported screens and remaining checks.

Version 1.10 adds optional **automatic DHL website prices** with browser helper **0.5.0**. Keep your existing DHL login, turn on **Automatically fill ShipSimple from this DHL tab**, then separately enable **Also copy DHL prices and show our 20% markup**. The helper reads supported visible delivery options and their complete shipment summary. ShipSimple shows the raw DHL cost, applies the saved store markup once, and adds selected packing charges once. A matching shipment can use the copied price; a mismatch stays a clearly labeled estimate until corrected and requoted. Multiple services require a choice, and staff still select the quote before taking payment. This feature never buys or prints a label. Read [automatic DHL prices](docs/DHL-Automatic-Prices.md) and the [1.10 validation report](docs/Validation-Report-1.10.md).

Version 1.9 adds DHL-to-ShipSimple box copying in browser helper **0.4.0**, with an optional **Automatically fill ShipSimple from this DHL tab** switch. Start on DHL or ShipSimple: the helper can read the weight, inches and quantity already shown in DHL's package editor without a prepared ShipSimple shipment. Automatic mode updates the current customer's box measurements after complete, stable DHL changes. It stops for the next customer, local box edits, payment protection or expiry. Manual **Copy DHL box details to ShipSimple** remains available with a review step. Sender, recipient, store origin, packing charges and ticket stay separate. Changed measurements clear earlier prices. See [DHL import instructions](docs/DHL-Box-Import.md).

Version 1.8 adds **Buy & print labels**, a guided workflow for existing DHL, FedEx, UPS and USPS website accounts. Staff confirm payment in Silver, check and buy on the carrier website, record each tracking number, print the original carrier labels, then confirm every physical label before saving. Paid progress is protected on this PC and resumes after reopening. Separate box purchases are checkpointed individually. The optional helper **0.3.0** fills recognized label fields and captures confirmation candidates for review; it never presses Buy or Print and uses the same limited browser permissions. See the [guided workflow guide](docs/Guided-Buy-Print.md) and [1.8 validation report](docs/Validation-Report-1.8.md).

Version 1.7.1 improves address entry: a complete US ZIP can fill city/state for the sender or recipient; street suggestions use the ZIP or city/state and reject mismatched houses and localities. Manual city/state entries are retained. Choose a suggested street to apply its full address. Online assistance remains an optional manager preference and does not verify postal delivery. See the [address-fix validation report](docs/Validation-Report-1.7.1.md).

Version 1.7 adds large, separate **Customer / sender** and **Ship to / recipient** sections, customer return-address capture, a dedicated copy action, separate sender/recipient receipts, and preloaded carrier service dropdowns with an **Other service / type it** option. Sender details are saved with the protected shipment; the store remains the physical shipping origin. Customer-return shipments finish labels on the carrier website. Browser helper **0.3.0** leaves ambiguous sender/origin fields for staff to check, and older helpers are blocked before receiving these shipments. Read the [1.7 validation report](docs/Validation-Report-1.7.md).

The desktop layout uses a wider frame, larger 16px form fields and 50px controls, with a soft blue-gray/slate screen palette. All quote methods share the same scale; narrower screens stack the form and customer price. Print styling and paper sizes are unchanged.

Version 1.6 simplifies the counter for first-time computer users: visible weight/size labels, a short next-step guide, plain action names, fewer optional controls, clear payment-before-label instructions, and prominent saved labels/receipts search. The [staff quick guide](docs/Counter-Staff-Guide.txt) covers existing carrier logins. See the [1.6 validation report](docs/Validation-Report-1.6.md) for isolated full-workflow checks and the remaining live carrier/printer acceptance.

Version 1.5 adds optional packing materials/labor, customer shipment receipts, encrypted portable backups and recovery, customer intake, today's package queue, multi-box handoff, prepaid drop-offs, local problem/claims records, invoice/refund notes, manual stock counts and staff references. Daily staff navigation is **New shipment**, **Today's packages**, and **Find shipment**; management tools stay separate. Read the [counter operations guide](docs/counter-operations.md).

**First-time setup:** packing prices start unset. A manager enters the store's prices in **Store setup → Packing items & prices**, then configures **Backups & recovery** with a backup password and destination folder. Automatic daily backups run only after setup and while the local service is running. Keep a backup copy and its password off this PC. Existing carrier website logins continue to work through the optional helper/manual workflow; no API account is required for these new features.

ShipSimple compares transportation rate estimates from **DHL Express, FedEx, UPS and USPS**, adds the store's markup, and provides a price to enter in **NCR Voyix Silver**. After staff confirm that the exact price was paid in Silver, approved connections can buy postage and send the saved carrier label to a **Zebra ZD421** Windows queue. Carrier website links remain available for unsupported shipments and manual confirmation.

This release is a local Windows 11 application with a browser interface. It adds an explicit-save local address book, optional online address suggestions, box-size presets, Silver ticket references and local reports. The optional **Carrier Helper** uses the carrier tabs where staff already signed in to fill supported quote or label fields and read visible USD prices or confirmation candidates for staff review. It needs no new API account or stored website password. It never submits carrier forms or purchases labels. See [helper setup and limits](browser-helper/README.md).

**Direct API rate searches and in-app label purchases require approved carrier APIs.** Website quoting and the guided website purchase workflow use existing carrier logins. Automatic DHL copying shows the price visible on that website; it does not establish an account discount or guarantee the later purchase total. The business must verify account prices and physically accept its label/printer output before customer use. No merchant production credentials or store ZD421 were available during development; live purchases, account price parity, physical printing and barcode acceptance have not been verified. The helper's signed-in account workflows must also be tested on each store account; generic layout support does not establish that all four live websites work.

**Carrier label purchases are billable.** They remain disabled until manager setup and require an explicit paid-in-Silver confirmation for the prepared shipment. ShipSimple does not take a customer payment, verify the Silver sale, automatically enter a sale in Silver or book a pickup. International shipment creation includes the supplied customs data; it does not determine classification/admissibility or file AES/EEI on the shipper's behalf.

## Windows 11 quick start

1. Extract the complete **ShipSimple-Windows-1.12.0.zip** to a permanent, normal folder, such as a ShipSimple folder in Documents. Open the extracted folder rather than running files inside the ZIP.
2. Double-click **Start ShipSimple.cmd** in the package root. It opens the local counter in the default browser at [http://127.0.0.1:4173](http://127.0.0.1:4173).
3. Optionally open `windows` and run **Create Desktop Shortcut.cmd**. This creates a shortcut for the current Windows user only. Keep the extracted folder in its current location.
4. Open **Store setup**, complete the manager setup below, and perform account verification before serving customers.

The Windows package includes its Node.js runtime. **No separate Node.js installation, administrator access, PowerShell execution policy change or terminal work is required for staff.** Launching the app starts a hidden local process. Reopening the shortcut reuses a healthy ShipSimple instance. The launcher refuses an unrelated program using port 4173 rather than stopping it. The process ends when Windows signs out or restarts; the shortcut starts it again.

The server binds only to `127.0.0.1`, not the store network or the public internet. Internet access is still needed for carrier rates and carrier websites. The hosted review preview is a separate, manual comparison preview; use this Windows package for local API connections and protected settings.

Give counter staff [Windows-Quick-Start.txt](docs/Windows-Quick-Start.txt). Staff can use the application without developer tools.

### Upgrading from the earlier preview/package

Finish or reconcile every active shipment first. Extract the complete new package to its permanent folder, restart Windows, then open **the new package's** Start ShipSimple.cmd using the **same Windows account**. Existing DPAPI settings and encrypted history stay under that user's local application data. Recreate the optional shortcut if the application folder changed. The launcher reuses only its matching app version; it refuses to stop an older running instance because a purchase or print operation could still be active. Do not remove protected data or reset settings to work around an upgrade message or purchase hold.

## One-time manager setup

In **Store setup**, save the business name, full US origin address, ZIP, IANA time zone, and pickup basis. Choose the pickup basis that matches the store's carrier arrangement. The app does not schedule a pickup, and a separately billed pickup fee may be additional.

Create a manager PIN with **at least six digits**, or a passphrase with **at least ten characters**. Manager settings unlock for five minutes. Five incorrect attempts lock manager access for fifteen minutes, including attempts from a new browser session. Do not share the Windows login: the Windows account is the primary access boundary, and staff using it can request quotes. The manager PIN protects ordinary access to settings; it cannot protect against someone who controls the same Windows account or the machine.

The starting rule is **20% markup on carrier cost, plus a $0.00 handling fee**. A $10.00 carrier cost becomes a $12.00 customer price before POS-applied tax. This is markup on cost, not a 20% profit margin. Money is calculated in integer cents. The manager can change the rule, and doing so invalidates existing automatic quotes.

Connect each carrier in local manager settings using credentials issued for its **API**. Rating access does not automatically establish shipping, payment or label approval. Never paste credentials into chat, put them in source files, or use a carrier website password as an API secret. DHL's API credential fields are named username/password, but they must contain DHL-issued **MyDHL API** credentials rather than a MyDHL website login.

| Carrier | Connection values and access |
| --- | --- |
| DHL Express | MyDHL API username, API password and Express account number, with rating access approved by DHL. DHL eCommerce is outside this integration. |
| FedEx | Developer project client ID/key, client secret and linked shipping account number. The implemented flow is ordinary shipper client credentials. |
| UPS | Developer app client ID, client secret and linked shipper account number, with Rating access and negotiated/account rates enabled. |
| USPS | Modern REST API client ID and client secret, authorized Prices APIs, and the correct retail, commercial or contract price basis. Shipping additionally requires approved Labels/Payments access, EPS account, CRID, MID and manifest MID. Contract pricing requires eligible authorization; commercial pricing must match the postage purchase method. |

Choose **production** for real customer pricing or **sandbox** for testing. Sandbox prices are visibly marked and cannot be copied through the automatic customer quote action. Saving credentials does not establish carrier approval or prove that an account's price is correct. Carrier entitlement and onboarding remain the business's responsibility.

Adapter details, supported extras and official source links are in [FedEx/UPS rate notes](docs/fedex-ups-api.md), [DHL/USPS rate notes](docs/dhl-usps-api.md), [FedEx/UPS shipping notes](docs/fedex-ups-shipping.md) and [DHL/USPS shipping notes](docs/dhl-usps-shipping.md).

For label purchases, select an installed **Zebra ZD421 ZPL** queue with its explicitly reported resolution and confirm **4 × 6 inch** stock. Explicitly print one non-postage test, inspect its physical size and clarity, then confirm the latest test. A manager enables only carriers with approved shipping access and accepted output. UPS direct ZPL purchases require **203 dpi** in this version; DHL's compact A6 output needs a separate physical fit/approval gate. See [Zebra setup and recovery](docs/zebra-printing.md). USB is the initial setup path; Bluetooth printing requires an actual installed, working Windows ZPL queue, not BLE visibility alone.

## Counter workflow

1. Enter the **packed** weight, outside dimensions, destination, ship date, address type and requested extras. Choose **Add another box** for a shipment of up to 20 boxes with the same sender, recipient, service and shipping date. Weigh and measure each box separately. Copying a size leaves the new box's weight blank. For international goods, enter the complete shipment's contents and customs declaration.
2. Choose **Find shipping prices**. Connected carriers are queried concurrently. Review each service's price basis, returned delivery information, warnings and customer price. A carrier that fails is reported separately; a failed request is never treated as a free shipment.
3. Select the service and prepare the shipment. Supply full recipient contact/address details and the actual itemized international customs declaration where required. Review the shipment before collecting payment. Choose **Copy price for Silver**, enter it in the configured shipping item and collect payment there. POS-applied tax is separate.
4. Enter the **Silver ticket number** to link the shipment to the sale. Explicitly confirm that the exact displayed shipping price was paid in Silver. The purchase action bills the selected carrier account, saves the original label, and attempts to queue it on the tested ZD421. It does not charge Silver again. Sandbox and manual website quotes cannot use this purchase path.
5. Inspect every physical label and all required customs/invoice documents. Match each box's label and tracking number before attachment. **Queued does not mean physically printed.** Print required PDFs separately, confirm the physical output, then choose **Start next package**. Use history to reprint saved labels without buying postage again. For a group, reprint sends all of its labels; check the printer and queue first.

Direct API quotes expire after **15 minutes**. Automatic DHL website estimates end with their current helper connection, at most **10 minutes** after it starts. A newer search supersedes older quotes. Package edits clear current results, and store or credential changes invalidate saved automatic quotes. Current unprepared form details and quote searches stay in memory. **Prepared/purchased jobs, contacts, recovery data, original labels and returned documents persist in the encrypted shipment journal.** A reload does not erase shipment history. Browser form history, clipboard data, downloaded PDFs and Windows spool files have their own retention/access controls.

For a carrier error or unsupported option, use its official website, match the complete shipment and enter only a confirmed final USD total in the manual comparison workflow. For multiple boxes, explicitly confirm that the entered total includes every box. Markup and the handling fee apply once to the combined cost. Staff-entered quotes are labeled separately. The displayed lowest price means the lowest eligible result currently present, not every service the carrier may offer.

DHL Express, FedEx and UPS use native multi-piece API requests and one returned shipment total. USPS prices each box separately and combines only a service and price basis available for every box; multi-box USPS labels must be bought and printed on its website. Record completion with a tracking reference for each box. See [multi-box carrier behavior](docs/multi-box-carriers.md).

**Multi-box browser helper — no API accounts required:** prepare all boxes, then choose **All boxes together** in the extension when the carrier form has a clearly numbered row for each box. Add those carrier rows yourself first. The helper fills each actual weight and size, then reads only an explicit USD shipment total with the matching box count. If the carrier quotes one box at a time, select **Box 1**, Fill, get a fresh carrier quote, Read, and review its service/price type in ShipSimple. Repeat for the remaining boxes. ShipSimple offers a combined price only after every box has a reviewed cost for the same service and price type. A separate all-box confirmation imports the sum; markup and handling apply once. A native carrier multi-piece price can differ from independently quoted postage, so buy using the same workflow you priced and verify the final cost before purchasing.

Helper 0.2 remembers the filled box while its worker remains active, so reopening the popup after using the carrier's Get Quote keeps the correct selection. Changing the selection requires Fill again. Editing any box, replacing a reviewed component, starting fresh or expiry invalidates the affected helper total. Packages and captures expire after ten minutes. **Start fresh helper quotes** clears captured prices even when box details are unchanged. Unsupported layouts, hidden package summaries, unclear totals, units or currencies remain manual. The helper never signs in, submits quote forms, buys postage, prints or books a pickup. Complete the actual carrier-website purchase after Silver payment, then save website completion and each tracking reference locally.

The application never automatically retries a label purchase. If a carrier response is lost or a label cannot be safely saved, a charge may already exist. A durable purchase hold directs a manager to reconcile the carrier account by saved job reference/tracking before another purchase. If printing is uncertain, check the physical printer and Windows queue, then explicitly request **Reprint** from the saved job; do not buy a replacement label to fix paper output. Manager void/refund actions are separate, depend on carrier support and do not promise a refund.

## Faster entry and local reports

Type a saved recipient's name or address, then explicitly choose the matching result. A chosen recipient can fill its saved name, contact, street, apartment, city, state, ZIP and country. Saving requires the separate local-save consent checkbox; simply typing a customer's details does not create an address-book entry. Saved recipients are protected with the Windows settings and can be deleted by a manager. Limits are 250 recipients and 100 box presets. Box presets fill outside dimensions only; staff must weigh each packed parcel.

Online address assistance is **off by default**. A manager can enable it without a new account or API key. For either sender or recipient, enter a complete US ZIP first to look up city/state. ZIP+4 uses the first five digits for this lookup. Blank or previously autofilled fields can be filled; typed city/state values are retained. If several cities are listed for a ZIP, staff choose one. ZIP data may use a preferred place name that differs from the municipal name. Enter the street number and name, then explicitly choose a matching street suggestion to fill its full address. A US street search needs a ZIP or city plus state; it does not guess a location from a bare street name.

ZIP lookup sends only the ZIP to [Zippopotam.us](https://docs.zippopotam.us/docs/v1/). Street lookup sends the street search, country and entered locality (ZIP or city/state) to [Photon](https://github.com/komoot/photon), using [OpenStreetMap data](https://www.openstreetmap.org/copyright). Neither lookup includes contact names, phone numbers, email, the separate apartment/suite field, carrier credentials or the Silver ticket. Street selection leaves those identity fields alone; the separate saved-recipient search can restore saved contact details. Check every address, unit and postal code before buying a label. These free public services have incomplete coverage and no availability guarantee; suggestions are not carrier/postal delivery validation. Manual entry and saved recipients work when assistance is off or unavailable. The hosted web preview does not connect to these local address endpoints.

The ticket field is a **staff-entered Silver reference**, preserving leading zeros. ShipSimple does not read Silver, confirm a payment, or reconcile its tickets automatically. A multi-box shipment has one customer total and ticket reference, with separate box weights, labels and tracking. Reports count the boxes while counting the shipment charge once. History can search the reference and attach or correct it later without buying another label.

For website purchases, select a fresh staff-reviewed quote, buy and print through the carrier website after Silver payment, then explicitly record completion in ShipSimple. This records a staff-reported cost and tracking reference. Recording completion never buys, prints or retrieves a carrier label.

**Local reports** require manager unlock. Preview by store-local dates, carrier and ticket, then save a protected snapshot or explicitly download a CSV. Reports examine all stored shipment metadata, rather than just the latest history page. API-returned carrier charges, staff-reported website costs, estimates, pending purchases and void/refund review are separated. The displayed differences are not accounting profit and may change after carrier invoice adjustments or refunds. A saved report is a snapshot; generate another after corrections. CSV contains references and monetary/status fields, omitting recipient address/contact and label bytes. Downloaded CSV is an ordinary unencrypted file in the browser's download location.

## Check before the first live customer

The owner or setup person must connect the business's approved production accounts and compare representative shipments against the **same business account on each carrier website**. Check each carrier separately, including domestic and international routes the store will use, residential/commercial addresses, weights and dimensions, ship date, pickup basis, value/protection, signature, service and the final USD transportation total. Confirm that negotiated, retail, commercial or contract pricing is labeled as intended. Resolve differences with the carrier before using that connection at the counter.

Confirm the store's exact **NCR Voyix Silver edition**, shipping item, manual price-entry permissions and tax configuration with its POS administrator. A price-prompt shipping item may suit an edition that supports it; the app does not assume the edition or make POS changes. Direct POS integration is not included.

Also verify the business's shipping/payment permissions and any carrier label certification. On the actual counter PC and ZD421, inspect and scan representative carrier labels and confirm complete customs documents. These physical/account checks must be performed explicitly; a non-postage test pattern cannot certify a carrier barcode.

Automated fixtures and browser checks establish software behavior, not merchant API entitlement, live negotiated rates, acceptance of goods, guaranteed transit, a real label purchase, physical barcode readability or final carrier invoices. These business acceptance checks remain unperformed until the real accounts and counter printer are available.

## Supported scope and limits

- **US shipping origin, USD prices, 1–20 ordinary parcels, own packaging.** Boxes in one shipment share a sender, recipient, service and shipping date. International destinations and groups depend on the connected carrier's supported service. Freight, carrier flat-rate packaging and PO Box automatic comparison are outside this integration.
- **Transportation estimates, not landed cost.** International duties, import taxes, brokerage and destination charges may be additional. The supported shipping path uses recipient-paid imports. Confirm customs admissibility, supplied declarations and the duty payer with the carrier. AES/EEI filing and unsupported tax-ID/commodity requirements use the carrier's approved workflow.
- Unsupported extras and response combinations fail with a message rather than silently dropping requested options or substituting public prices for required account rates. Some carrier options are intentionally unavailable; see the adapter notes. Carrier coverage, value limits, pickup basis, cutoff times and actual parcel acceptance can affect the final bill.
- Restricted or dangerous goods require the carrier's appropriate review and workflow. ShipSimple does not determine restricted-goods eligibility, fully validate an address, guarantee insurance coverage, or invent delivery promises when the API supplies none.
- Comparing rates alone does not buy postage. Purchases require the separate prepared-shipment/paid-confirmation action and enabled production shipping access. USPS commercial/contract eligibility and actual postage purchase must agree. Published retail/commercial rates are not represented as negotiated account rates.
- Direct printing uses original carrier ZPL and no barcode resizing. UPS 300 dpi and unvalidated DHL A6 fit are blocked. Some international shipments require separate PDFs and additional carrier review. Not all rate services can be bought through the shipping integration.
- Carrier API details can change. Recheck official API documentation and account parity when updating integrations or carrier arrangements.

## Local storage and security

Persistent configuration lives at **`%LOCALAPPDATA%\ShipSimple\settings.protected.json`** for the Windows user running the app. The file contains an encrypted envelope; settings, carrier credentials, PIN hash and lockout state are inside Windows **DPAPI CurrentUser** protection. The directory is restricted to that user, and updates use a temporary encrypted file followed by an atomic rename. The app refuses unreadable or corrupt protected settings instead of replacing them. Copying the file to another Windows user or PC is not a credential migration process.

The same protected settings contain explicitly saved recipients, box presets and preferences. Saved report snapshots live at **`%LOCALAPPDATA%\ShipSimple\reports`**, protected with DPAPI and restricted Windows permissions. Back up this directory together with settings and the complete shipment journal using the store's protected backup process. Data has no automatic expiry or cross-PC synchronization. A manager can remove saved recipient entries; ask IT about journal/report retention and Windows-account recovery.

The encrypted shipment journal lives in **`%LOCALAPPDATA%\ShipSimple\shipments`**. It stores original documents and sensitive shipping/contact data for history, recovery and reprinting, with no automatic deletion. History summaries omit address/label payloads. The quote reservation is persisted before a full job, and purchase/print states are saved before external side effects. Duplicate prepares cannot create a second job for the same quote. Interrupted/corrupt records require review instead of a silent replacement. Records and the encrypted index are bounded to 8 MiB each; keep the complete index and files together in protected backups and ask IT before archiving or removing anything.

PINs are salted and hashed with scrypt. Browser sessions use a random HTTP-only, SameSite=Strict cookie and a CSRF token; changing requests require the exact local Origin. Manager access is checked on credential and settings writes. The local loopback connection uses HTTP; carrier API connections use HTTPS. Saved credential values are never returned by the server. Credentials are not stored in browser storage, placed in process arguments or written to request logs. OAuth tokens remain in request memory. Shipment data is sent to the carriers queried so they can calculate prices.

The server validates the exact loopback Host header, caps JSON request size, limits rate searches, restricts asset paths, and sends browser security headers. The launcher checks the app identity and protocol before reusing a running local service. These controls reduce browser-origin and accidental-use risks; they do not replace a properly secured Windows account and PC.

### Forgotten manager PIN or damaged setup

Ask the setup person or IT administrator to handle recovery. First close ShipSimple's local process or sign out of Windows. In the same Windows account, open `%LOCALAPPDATA%\ShipSimple` in File Explorer and make a protected backup of `settings.protected.json`. Keep the backup private: it contains the encrypted configuration.

Only after the owner understands that this resets the setup, rename the original settings file to a clearly dated backup name. Do not overwrite or delete the backup. Start ShipSimple again, create a new manager PIN, restore the store settings manually, and re-enter approved API credentials through manager settings. **All saved settings, printer acceptance and carrier connections must be set up again.** There is no PIN-recovery backdoor. If encryption cannot be opened, return to the original Windows account or work with IT rather than weakening Windows protections.

Before resetting configuration, also back up the complete `shipments` directory and reconcile every unfinished purchase/print/void with the carrier. Resetting settings can remove a purchase-hold marker; it is **not** authorization to buy an uncertain shipment again. Never remove encrypted shipment records as a way to clear a hold.

## Runtime and development

The Windows distribution includes the official Windows x64 **Node.js 24.22.1 LTS** runtime. Its download archive checksum and Authenticode signature were verified during packaging; [runtime/provenance.json](runtime/provenance.json) records the source, SHA-256 and signer, and [runtime/NODE-LICENSE.txt](runtime/NODE-LICENSE.txt) preserves the license. This verification concerns the bundled Node runtime; it is not a malware certification of the whole application. The runtime executable is omitted from Git and supplied in the Windows release package. The launcher can fall back to an installed Node.js **22 or later** when the bundle is absent.

Source development requires Node.js 22 or later. There are no third-party npm runtime dependencies or installation step:

```powershell
npm test
npm start
```

`npm start` runs the protected Windows local server on `127.0.0.1:4173`. Production credential storage requires Windows; tests inject an explicit temporary cipher or memory store when appropriate. Tests do not need carrier credentials, buy shipping, or send jobs to a physical printer. Windows-specific tests verify actual DPAPI roundtrips and compile the native print interop without calling it.

For isolated browser QA, run `npm run test:browser:server` and open `http://127.0.0.1:4187`. This server uses memory-only settings and synthetic carrier responses; use dummy credentials with **Sandbox** selected. Never use its fixture prices for a customer or enter real credentials there. `tests/connected-browser.js` provides the connected-flow browser checks. Keep the ordinary counter address at port 4173 separate from this QA address.

| Location | Purpose |
| --- | --- |
| `dist/` | Browser interface, calculation helpers and local API integration. |
| `server.mjs` | Loopback-only HTTP server and static asset protection. |
| `lib/api.mjs` | Manager actions, carrier rate coordination, quote expiry and POS copy checks. |
| `lib/shipment.mjs` | Store configuration and shipment normalization. |
| `lib/shipping.mjs` | Paid confirmation, durable job states, shipping/printing coordination and recovery. |
| `lib/carriers/` | Separate rate and billable shipping adapters for DHL Express, FedEx, UPS and USPS. |
| `lib/security.mjs` | Sessions, CSRF, PIN verification, lockouts and request limits. |
| `lib/store.mjs` | DPAPI credential vault and atomic configuration updates. |
| `lib/shipment-store.mjs` | Encrypted shipment records, metadata index and duplicate-quote reservation. |
| `lib/printer.mjs` | Installed queue discovery, bounded ZPL checks and Windows RAW spooler helper. |
| `windows/` | Hidden launcher and optional desktop shortcut creation. |
| `tests/` | Calculation, validation, carrier fixtures, API and security tests. |
| `output/` | Local verification artifacts; excluded from Git. |

Tests cover price arithmetic, rate/shipping request mappings, option/currency handling, one-attempt purchases, unknown-outcome recovery, original carrier bytes, payment gates, stale quotes, manager restrictions, CSRF/Origin/Host checks, request limits, asset paths and protected storage. Printer tests use an injected runner and never spool paper. Browser acceptance should additionally exercise manager setup, keyboard navigation, validation, rate selection, paid-confirmation controls, shipment history/reprint, changing a package and next-customer reset. Physical output, account billing and carrier barcode acceptance require the actual store equipment and approved accounts.

Do not place production API secrets in this repository, `.env` files, fixtures, screenshots or issue reports. Carrier website sessions belong to the carrier; ShipSimple does not collect or automate those logins.
