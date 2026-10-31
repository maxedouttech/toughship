# ShipSimple 2.22.0 validation

The final combined suite passed **1814/1814 Node tests** and **395/395 browser assertions**, with no failed or skipped Node tests. Browser evidence separates **329 actual workflow assertions** and **66 controlled boundary assertions**. The bundled signed Windows Node runtime was used. Source hashes stayed unchanged during the final checks.

## Automatic store continuity

A separate actual HTTP/TLS cohort passed **68/68 checks** using four isolated app processes, independent encryption keys and disposable disk stores. It exercised initial third-device setup, a register already paired before enable, another register added after enable, exact protected-copy acknowledgements, a main-PC hard stop, recovery from the third device while the other data copy was unavailable, and the original PC returning with stale original files. New work remained visible after reconnection. Cash payments deducted stock once and kept their original employee, physical register and till. Mailbox package intake and a paid subscription remained shared.

The same cohort tested an unknown two-box carrier result without buying again, exact original payment retries, retained Zebra bindings, remote print parent/worker coordination, a quick restart before the old permission expired, a second takeover, an acknowledged unpaid draft, and a third-device restart with the safety wait. A local lock during the pause expired the browser credential; refreshing did not restore the previous employee, and signing in again preserved the unpaid sale. A PIN entered while authority was unavailable was not counted as an incorrect PIN. Per-PC startup settings used separate temporary Windows profiles and changed only the requested test PC; no real Startup entry was installed or executed.

The small synthetic cohort measured first takeover at 16249 ms, a quick process restart at 3320 ms, second takeover at 17906 ms and its slowest simulated payment at 576 ms. These figures are development measurements, not a store performance promise. All owned child processes stopped, loopback test ports closed and the temporary workspace was removed.

## Storage, security and interrupted actions

Tests verify fencing at protected record replacement, separate durable copies before success, exact signed commit positions, delayed and expired permissions, a safe restart wait, lost stage/commit replies, persisted operation review notes and immutable original outcomes. A stale printer acknowledgement arriving before a new print is flushed without repeating either Windows print call. Unrelated worker polls retry rather than blocking the parent waiting for them. Printer start and acknowledgement proofs retain the exact register, device generation, printer and original label.

Private RPC tests verify TLS identity, signed caller/body binding, replay rejection, observer restrictions and pre-body authentication. Unapproved chunked callers never enter the large-payload reader or protected services. Small control requests are bounded separately from authenticated large-copy requests. Windows connection-rule generation supports only the two fixed store ports, the installed executable, a Private network profile and LocalSubnet; tests do not change the real firewall.

Large portable records are locally protected in checked parts without raising the cipher limit. Cross-key and restart tests cover missing/swapped parts, bounded cache, more than 64 recovery generations, concurrent exports and reachability cleanup. Current working-store directories are preserved. The 100,000-entry manifest test measures linear comparison only; it is not an end-to-end full-history throughput result. Full capture still validates financial history, and transfer/storage limits remain enforced.

## Stock, receiving, reports and interface

Reviewed stock additions, removals and recounts retain reason, employee, register and before/after quantities. Tests cover owner expiry and employee switches during saves, repeated requests, stale reviews, item imports, stopped items and invoice reservations refreshing shared stock. Receiving forms preserve ordinary drafts across lock/switch while clearing private costs and requiring a fresh current-order review.

Carrier invoice tests cover exact cents, credits, ambiguous and unmatched tracking, duplicate invoices, partial multi-box coverage, saved adjustments and voids, formula-safe CSV exports and unchanged original shipments/paid receipts. Accounting date selection excludes irrelevant lifetime shipments before the per-export limit. Capacity and network-expiry warnings avoid exposing private paths or secrets. Mailbox reminder copy follows actual email/outbox state without sending merely because a screen opens.

Actual browser checks include daily shipping/register/layout flows, 18 tools workspaces in desktop and dark/narrow layouts, stock/receiving, carrier bills, owner menus and paused/recovered counter behavior. Owner backup controls also have an explicitly controlled contract cohort. Fixtures preserve unrelated financial, cart, store and mailbox records; no real carrier, email, card, printer or drawer action occurs.

## Release and acceptance boundary

The Windows archive must pass its independent production allowlist, hashes, signed-runtime and source-byte audit before installation. Its 662 production files exclude test fixtures, private data, credentials and development output. Release acceptance also requires the 76-check extracted-runtime smoke and 523-test extracted-module gate. Installation preserves the existing protected files, saved carts and open till and retains the old release.

Physical three-PC commissioning, router address reservations, power/sleep settings, Windows user sign-in/startup execution, real Zebra queues, cash drawers, scales, receipt printers, card terminals and live carrier accounts remain separate acceptance checks. The third authority must stay available; its restart adds a safety pause of up to 31 seconds. Automatic startup runs after the same Windows user signs in. Designated-PC replacement and private-address changes require checked setup/recovery; there is no live cluster-address migration wizard. Additional registers enroll while both designated PCs and the third device are connected.

Evidence is recorded under output/release-2.22.0-final.json after archive validation and preserved-store installation. Automatic continuity stays disabled in the existing standalone store until the owner connects the actual devices.
