# ShipSimple 2.9.1 validation

The final combined suite passed **1405/1405 Node tests** on the signed bundled Node v24.22.1 runtime. Final browser verification is **141/141 browser assertions**. These are current 2.9.1 checks; earlier release totals are not added. Records, carrier replies, money, firewall approvals and printers were isolated synthetic fixtures. No real carrier purchase, card payment, customer contact, network firewall change, physical label or cash-drawer opening was performed.

| Current browser flow | Assertions |
| --- | ---: |
| Main/second-PC setup, one-action file download, staff sign-in, separate Zebra and offline recovery | 34 |
| Revocation, fresh pairing, connection status, separate printer approval and narrow/dark layout | 12 |
| Shared inventory, price/tax review, typed cash, separate drawers and historical reports | 31 |
| Mailbox rental/renewal, original paid receipts, package pickup and preserved drafts/signatures | 18 |
| Ordinary shipping quote, saved cash payment and simulated buy/print | 12 |
| Lost replies, checks, unequal boxes, layouts and controlled expired access | 17 (16 ordinary + 1 controlled client) |
| International documents and isolated Practice | 17 |

Final machine-readable evidence and package/install identity are recorded separately under output/. Browser fixtures use disposable loopback ports or a fresh intercepted browser; they do not write to the installed register's business records. Any browser flow with a deliberate staff-expiry injection is reported separately from ordinary page assertions.

## Shared inventory, mailboxes and reports

Two independent local counters communicate with a pinned TLS hub. The main PC remains the single authority for shared business writes, while the second store remains empty. Existing concurrency tests retain one committed sale for the last stock item and one paid receipt for the same source charge. Browser fields or spoofed headers cannot choose a different register identity.

The inventory audit checks that products, categories and stock refresh in an already-open cashier screen without clearing search, unfinished service details or typed tender. A changed price or tax prevents payment until the cashier explicitly reviews the current total. The typed cash remains and the displayed change recalculates. Split cash/check clearly identifies that counter's closed drawer before taking cash.

Cash settlement includes the appropriate legacy unassigned and main-register cash in standalone mode while excluding Register 2's cash. Turning off sharing does not combine historical drawers. Shared report filters and separate drawer counts remain available when another register's financial history exists. Original financial events are retained.

Mailbox tests exercise stale payment buttons, shared rental/renewal dates and separate drawer totals. A charge paid at one counter opens its original receipt at the other without a second payment. Renewing at one counter updates the other's idle list. Package pickup removes the other counter's idle row across consecutive updates. Open editors retain text and drawn signatures, and the shared-change message remains visible outside the notification tab. Queued mailbox writes recheck device authority before committing; revocation cannot leave a partial rental or payment-side effect.

## Connection setup and recovery

One **Create connection file** action prepares and downloads the recognizable short-lived text file. A pending unused file remains available while background checks run. A fresh second PC goes directly to **Open connection file**; oversize files produce a readable error and leave setup usable. Staff setup comes before enabling the main register.

Windows approval failures return a controlled recovery instruction instead of claiming setup finished. A blocked hub port reports the actual unavailable shared connection. Read-only health checks have a bounded timeout and do not replay a mutation. Reconnect checks preserve unfinished sender text. Revoking and replacing Register 2 uses a fresh device identity, does not reuse a revoked grant and does not inherit a staff session or printer approval. A failed probe never claims Connected. Healthy repair controls stay collapsed.

Connection checks preserve the current field and cursor. Shared list refreshes keep active edits rather than silently replacing them. A programmatically refreshed search does not steal focus and prevent later peer updates.

## Each register's Zebra and cash drawer

Each PC enumerates and uses only its own installed queue. A fresh secondary printer configuration does not inherit main-register test or carrier-format approval. Main-register approval binds the queue, driver, port and DPI; a changed binding invalidates approval. An existing approval without a saved binding requires a fresh physical test. New tests also confirm that saving the main printer preserves the business, access, carrier, register and mailbox settings.

A full pinned-TLS service test uses two native counters and a simulated secondary Zebra. It refuses buying before payment, records one secondary cash receipt for two unequal boxes, applies the 20% markup once, purchases one simulated grouped shipment and records both local Windows-shaped print acknowledgements. A deliberately dropped completed response is recovered from status; replay creates no extra purchase or print. Main-register prints and till remain untouched, the second register has its own expected cash, and the client business database stays empty.

Existing tests retain exact label/source/register/device binding, final authority checks, durable local start records, Windows job acknowledgement, uncertain-print recovery and reviewed reprints. A queued result is not physical acceptance. Physical drawer opening remains manual; the software tracks each drawer's count, payments, refunds and closeout separately.

## Release and store acceptance

The Windows release is checked against a production allowlist, source hashes and manifest with its included OpenJS-signed runtime. Extracted-package checks use isolated records and disposable listeners. Package identity, extracted-test results and installed parity are recorded separately. The protected-store update guard preserves saved carts and the previous app folder and refuses changed active work.

Before using two registers with customers, install the same release on both actual Windows PCs, approve the selected private Windows connection, pair over the store network, verify separate staff sessions and drawer counts, and physically inspect a complete 4 × 6 test from each Zebra. Confirm real USB/Bluetooth queues, barcode readability, two-box mapping, live carrier costs/charges, interrupted connections, refunds and backup recovery. Automated software tests do not establish those physical or live-account results.
