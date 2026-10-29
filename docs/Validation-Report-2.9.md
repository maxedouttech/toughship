# ShipSimple 2.9.0 validation

The final combined suite passed **1384/1384 Node tests** on the signed bundled Node v24.22.1 runtime. The current release passed **103/103 browser assertions**: 102 against actual counter pages and one deliberately controlled expired-staff check. These are current 2.9 runs; earlier 2.8 totals are not added. Records, carrier replies, money, firewall approvals and printers were isolated synthetic fixtures. No real carrier purchase, card payment, customer contact, network firewall change, physical label or cash-drawer opening was performed.

| Current browser flow | Assertions |
| --- | ---: |
| Two-register setup, file pairing, staff PIN, separate Zebra and offline recovery | 33 |
| Shared inventory edits, separate cash drawers and sales, reports and mailboxes | 16 |
| Shared monthly mailbox rental, dedicated payment and separate drawer totals | 8 |
| Ordinary shipping quote selection, canonical cash payment, buy/print and explicit physical attestation | 12 |
| Lost payment/purchase replies, check payment, unequal boxes, layouts and expired access | 17 |
| International documents and isolated Practice | 17 |

Machine-readable current evidence is in output/validation-2.9-software.json and its listed disjoint browser cohorts. Tests used disposable loopback ports or a fresh intercepted browser, never the installed register's business API. One shipping test now waits for the register's actual loaded cash field before checking its content, avoiding an assertion against the temporary Opening screen.

## Shared records and cash

Two independent local HTTP counters communicate with a real pinned TLS hub in the runtime tests. They share the canonical catalog, mailbox charges and paid receipts, and the secondary store stays empty. Concurrent tests sell the last item and pay the same source charge from two stations: exactly one durable sale succeeds. Each station requires its own counted cash drawer in shared mode. Sales, refunds, movements, closeouts and reports retain trusted station identity; refunds affect the performing drawer. Global invoice stock reservations and releases recover exactly once from either authorized register. Browser payloads and spoofed headers cannot choose a station.

An unpaid draft is owned by one station. Explicit transfer checks its revision, permission, existing payments and source ownership. Prepared shipping carts cannot be moved away from their label job. Legacy records remain unassigned until an explicit eligible cart claim; standalone legacy drafts and tills remain usable, and an open legacy till prevents hub activation. No load-time migration rewrites old financial records. Shared paid receipts remain readable from both registers.

The actual browser entered and edited shared inventory, preserved a typed search and unfinished peer editor, and refused a stale stock overwrite. It opened $100 and $50 synthetic drawers, paid a $6 sale at each, and verified $106 and $56 separate expected cash totals and one shared stock count. A $12 monthly mailbox rental paid at Register 2 activated only after its canonical receipt, changed only that drawer to $68, and appeared at Register 1. Payment did not approve customer paperwork.

## Connection and printing

Owner-only setup enables staff access and a private literal-IPv4 TLS connection. Five-minute one-use pairing includes the exact public certificate pin; private tokens and keys use Windows user encryption. Copied owner cookies, forged station headers, wrong origins, CSRF failures, oversized requests, revoked devices and changed certificates are refused. DELETE mutations retain origin/CSRF checks and staff activity deadlines are forwarded. No mutation is automatically retried by the proxy.

The local counter stays reachable for setup when a connection expires or becomes unreadable. A corrupt connection blocks all business actions. Explicit repair preserves its original bytes and requires the original owner PIN for a configured main PC. Worker startup failures stop the worker before closing transport and can retry safely. Restore invalidates old device trust; a remote restore can return its response before its TLS listener closes. Shutdown, revocation and restore cancel pending print work before transport teardown.

Each Zebra has a separate printer binding, revision and physical-test approval. A paired worker claims only its authenticated station's exact label, source, attempt and box, obtains a final start grant, records the attempt locally before Windows spooling, and reports queued only after a positive Windows job acknowledgement. Restart/lost-ack tests do not automatically produce another copy. Printer changes, stale inventory, expired staff/source authority and another station's job are refused. Tracked reprints require a stable request ID in shared mode, so a lost reply replays its saved result rather than producing another copy.

Browser checks transferred the pairing text file, rejected an oversized file, preserved partial PIN typing, listed only the secondary Zebra, required explicit simulated physical approval, disconnected/reconnected the hub without losing the sender draft and did not repeat its print. Service tests bought one simulated grouped shipment after payment and sent its two unequal boxes only to their own fake local printer. The 20% default markup still applies once in integer cents.

## Windows protected-storage startup

A real Windows installation check found a printer-journal size budget above the existing Windows encryption helper limit. The journal now uses the supported 16 MiB budget. New tests create, encrypt and reopen the default hub/client journals with actual Windows CurrentUser protection, verify no-op writes preserve original bytes, and start the complete native counter on an isolated real protected store with sharing disabled. These checks call neither a real printer nor the firewall.

## Release and physical acceptance

The Windows package is checked against a production allowlist, source hashes and manifest, with its included OpenJS-signed runtime. Extracted-package checks use isolated memory records and disposable listeners. Installation preserves the existing protected store, saved carts and previous release. Exact package identity, extracted-test results and installed parity are recorded separately under output/.

Before live store use, install the same release on the two actual PCs, approve the main PC's private Windows connection, pair over the store Wi-Fi/Ethernet, verify both real Zebra queues and inspect one complete 4 × 6 test at each counter. Physical drawer opening stays manual until its hardware is identified. Verify live carrier accounts, label charges, international paperwork, refunds, backup recovery and physical barcode readability using the store's acceptance process. Automated tests do not establish those physical or account results.
