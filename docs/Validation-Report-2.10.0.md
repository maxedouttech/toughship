# ShipSimple 2.10.0 validation

The final combined suite passed **1477/1477 Node tests** on the signed bundled Node v24.22.1 runtime. The current release passed **150/150 browser assertions**. Earlier release counts are not added to this release. Fixtures use protected temporary files or disposable memory stores, allocated loopback origins and injected carrier/printer services. They do not modify the installed store or enable the store's real network.

## Register identities and shared transactions

Validation covers adding and renaming register slots, duplicate-name rejection, revision conflicts, stable request retries and compatibility with the original two register identities. The bounded catalog supports 16 slots including the main PC. Device pairing still uses pinned TLS, distinct authenticated identities and expiring one-use connection grants. Names do not grant authority, and historical financial records retain their original station snapshots.

Three actual app browser origins connect through a disposable loopback TLS hub. The main counter can be renamed before enabling sharing, an additional named slot receives its own file, existing connected clients do not clear a pending third-register file, and canonical rename changes reach the correct client badge. Setup typing survives background changes; a competing rename requires renewed review. Native Windows approval and physical printers are injected fixtures.

Register tests exercise simultaneous claims, a later takeover, stale revisions, interrupted successful replies, and a payment racing a transfer. Stock and financial writes use the same shared ledger. Opening cash stays separate per station; a sale at one register changes only its own cash expectation. Reports offer dynamically discovered register names rather than a fixed two-register list.

Prepared shipping transfer uses a durable cart owner with a blocked intermediate projection. Tests inject failures around the shipment write, retry the same request, retain the original quote expiry, require an approved destination printer, and refuse competing payment or paid/attempted carrier work. A completed synthetic handoff proceeds through one saved cash payment, one injected carrier purchase and only the destination's injected printer. No real carrier purchase is made.

Carrier-website continuations resolve the exact protected paid sale and manual-shipment ID. Tests cover frozen amounts and origins after setup changes, parallel ordinary guides at separate stations, own-station helper packets, consumed/refunded receipts, failed guide writes, old-client payment-proof enforcement, and cancellation followed by an actual separate refund. Expired paid recipes remain readable for reconciliation while current-date shipping gates refuse a new purchase flow. A shared hold helper preserves pending and deferred unknown carrier checks when another subsystem completes or clears its own reservation; overlapping API and manual uncertainty cannot silently release the store-wide stop. Quote-entry and box-import checks hydrate active records to distinguish another station's normal canonical guide from legacy, uncertain, incomplete or same-station work.

## Operator workflows

Browser verification exercises the shared unfinished-sale list, explicit Continue here, unchanged unrelated carts, the original counter losing editing/payment authority, a separate starting cash amount, and drawer totals. A receipt can explicitly continue to the saved shipping steps; moving a sale does not itself pay, buy or print.

Focused shipping browser checks use the real shared API and quote cache under fixed trusted synthetic station identities, separately from the actual loopback TLS setup cohort. They cover prepared-shipment transfer through saved cash payment into label review, manual transfer into the exact canonical guide, receipt reopen into the same guide, and ordinary visible address/box entry through payment while another register's guide stays open. No rate is refreshed, postage purchased or label printed by that browser cohort. A controlled interrupted-response/projection fixture checks frontend recovery instructions; backend fault tests separately exercise real durable write failures.

The break timer uses a canonical running break start plus server time and a monotonic browser clock. Tests cover clock skew, close/reopen/reload, a new break, break end, clock-out, changing person and sign-in expiry. Ticks create no API writes. The timer is quiet for assistive technology and private timer text is removed when access ends.

Device checks use a real app with synthetic printer reports, a barcode input and a stubbed browser print window. Verification checks scan isolation, readable numbers, local/manual confirmations, original printer setup navigation, starting-cash navigation, owner-only printer listing, a test-only print surface, and large/narrow/dark layouts. No physical print is performed during QA.

## Packaging, installation and store acceptance

Final current cohort files, source hashes, archive identity, extracted-runtime checks and installation parity are recorded under output/. The installer checks idle state, preserves the reviewed unpaid cart and every saved empty cart, snapshots protected data with a private Windows ACL, retains the prior release, and compares all protected bytes after restarting. Startup does not enable sharing or rewrite network settings merely to create register slots.

Software and loopback tests do not establish physical acceptance on multiple store PCs or the actual Wi-Fi. Each PC still needs the correct printer driver, local Zebra binding and inspected real label. Scanners, receipt printers, cash-drawer hardware, live carrier accounts and real payments require their actual store checks. Already-paid or uncertain purchase/print work retains its existing guarded recovery path.
