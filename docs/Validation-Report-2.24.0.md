# ShipSimple 2.24.0 validation

The final combined suite passed **1904/1904 Node tests** and **284/284 browser assertions**, with no failed or skipped Node tests. Browser checks separate **241 actual application workflow assertions** and **43 controlled boundary assertions**. Final source hashes are frozen and checked; the bundled signed Windows Node v24.22.1 runtime ran the tests.

## Genuine full-data check

The official Netsyms 2026-05 Lite archive was downloaded through its published free flow, without creating an account or payment. The 4,624,534,677-byte archive matched published SHA256 f0d6c69413d05af138a59108d9b1d445f3c5d0be29ce0adf19fb2152705030c4. Windows tar identified one regular database entry, 2026-05-dblite.sqlite, and extraction plus actual schema/index validation completed successfully. The installed reference is **30,570,336,256 bytes** and lives outside the project, release, protected business data and backups.

Real indexed checks returned a public Modesto street address in about 3 ms and a public Washington address in under 1 ms on this PC. Supplying the wrong ZIP did not return the Washington address. An address present in the older 2024 sample was not returned from the current database when absent, demonstrating that the implementation does not invent coverage. Query checks preserved the reference file size and modification time and used no outside requests or private business records. These are development-PC lookup measurements, not an end-to-end shipment timing guarantee. Evidence: output/netsyms224-real-database-check.json and output/netsyms224-install-status.json.

## Address-entry acceptance

The strict-PIN actual full-app browser uses a disposable real SQLite database with the same schema and indexed query shape. It passed 35 workflow assertions plus four explicitly controlled confirmation/online boundary checks. Coverage includes sender and recipient entry; ZIP-scoped house/street matching; visible apartment choices; street, unit, city, state and postal-code fill together; preserving contact identity and explicitly entered units; saved-address priority; immediate local results; optional online fallback; keyboard selection; stale/reversed responses; and locking or switching staff during a pending lookup. Canadian postal/province formatting and PO boxes are tested. Layout checks passed at 1440, 620 and 320 pixels in light and dark modes. The fixture's unrelated register, cart, drawer, customer, shipment and time-clock records stayed unchanged.

The setup component passed 36 controlled checks: owner gate, disk-space acknowledgement, duplicate-click prevention, downloaded/total progress, honest unpacking, close/reopen with the same unlocked owner, late responses after close, retry wording, expiry, installed-but-unavailable fallback and preserved manual fields. It issued no real download, device or outside request. Actual installation was verified separately above.

## Read-only safety and resilience

Core/API tests use immutable read-only SQLite handles in bounded workers, indexed range queries, useful-index/schema checks, parameterized input, limited queues and deadlines. They cover apartment rows, numeric ZIP+4, exclusion of known ND records, Canadian PO boxes, country/locality mismatches, SQL-like input, malformed data, missing indexes, cancellation, worker termination and Windows file replacement while lookups are paused. Worker close reuses and awaits an already-started termination promise before a replacement can proceed.

Actual HTTP API tests enforce staff sign-in and CSRF. Setup requires current owner access and exact confirmation; arbitrary URLs and paths are refused, and owner expiry during service opening prevents starting a download. Memory/practice fixtures do not implicitly use the real installed reference. Tests also restrict the read-only request policy to finite address endpoints; sale, customer, setup and restore writes keep their normal protection.

Installer tests verify the fixed source, file size and hash, safe archive paths and ordinary entry types, disk checks, failed extraction/index validation preserving the old reference, local replacement coordination, cancellation and cached retry. Downloaded data is not placed in business backups or app archives. Eight small synthetic fixture folders from an earlier failed test run remain because automatic approval review rejected both cleanup attempts with “blocked by policy”; they contain no real customer data and do not affect operation.

## Existing counter and shared-store checks

The daily shipping/register/layout suite passed 107 checks and the eighteen-workspace tools walkthrough passed 102, including light/dark and narrow layouts. A separate actual four-process HTTP/TLS cohort exercises the existing automatic backup, additional register, failovers, payment retries, shared inventory and mailboxes, and individual drawers/Zebras. Added address-read checks verify authenticated lookups at both registers without changing the approved shared store position. Its measured total and cleanup proof are recorded in output/continuity-http224-summary.json.

All browser fixtures closed their owned ports/processes. Software validation does not substitute for live carrier-account approval, physical printer/scanner/scale acceptance or store-PC commissioning. No real postage was bought or cancelled, no real card payment or customer email was sent, and no physical printer was used during these tests. Windows package, extracted-runtime and preserved-store update evidence is finalized in output/release-2.24.0-final.json.
