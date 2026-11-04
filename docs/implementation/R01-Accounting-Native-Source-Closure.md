# Accounting native-source closure

This follow-up is based on the isolated accounting reader union `0344e3de8adc2e83e326ca902868e57f689a6e17`. It does not activate that union in the released checkout. Financial storage remains v3, with unchanged limits, UUIDs, money, CSV rows and independent legacy ZIP builder.

## Confirmed gap

The earlier source rechecked original financial, customer, purchasing and optional employee records, but its final synchronous check did not cover store name/time zone or shipment records. A store-name change or a new relevant shipment during the last owner-authorization await could therefore deliver a ZIP with the earlier review fingerprint. The parent reproduced both cases on the frozen union.

## Native source contract

The main settings and shipment stores now expose `captureAccountingReadGuard()`. Its nonenumerable digest and synchronous check remain private; neither is written to storage, public JSON, CSV, ZIP manifests or reports. A constant-size per-store semantic revision avoids a second lifetime shipment/body map. The captured original store instance cannot adopt a replacement service instance.

Settings compare only the effective exported business name and time zone. Shipments compare the existing `accountingShipmentView`, including its timestamps and whitelisted event facts. Labels, addresses and payment secrets are not copied into the guard. A successful byte-identical projection or unrelated settings edit does not advance the revision. A relevant A-to-B-to-A sequence does advance it; an earlier review cannot become current again.

Write intent is visible synchronously when a native update/create is queued. The guard refuses captures and delivery checks while that write is queued, inside a mutator, encrypting, waiting for its final continuity record lock, publishing a rename, or updating its native cache. Failure conservatively invalidates the earlier revision. This guard never cancels or replays a business save: an accepted native save retains its ordinary result. It does not buy labels, process payments, print or change financial records.

Settings bind before the collector's first lazy await. Shipment binding is installed as soon as its lazy native store resolves, before waiting for other dependencies. The collector, renderer and API retain the original callbacks and recheck them through final delivery. Exact settings/shipment digests are included only in the private review binding, so a later request must review a changed source again.

Protected settings/index publication evidence checks native file identity and bounded encrypted-byte hashes. Native successful commits refresh it without altering the accepted save result. Exact-byte settings-file replacement is allowed; a changed unexpected publication stays unavailable until the original store is reopened. The shipment directory additionally detects unexpected atomic replacement/addition. Each selected shipment is read fresh, with bounded original-file identity/hash evidence; ordinary cached bodies cannot replace that read. Rejected candidates are forgotten. At most 10,000 selected references plus 2 in-flight candidates are retained, with no label/body copy in that evidence.

Cheap original actor/head/native revision checks remain between awaits and rows. Bounded original-file sweeps run at source completion, renderer result and final API delivery, including after the last owner await for both summary and ZIP. They do not run for every financial row. A 128-entry cache recognizes only exact checked native publication proofs, so a native semantic noop can refresh its old file evidence. Missing/evicted proof refuses the older export and requires a current preview. Hashing uses 64 KiB chunks and the existing per-record encrypted-file bounds; no financial source is materialized.

This remains a single-authority native-write contract with original index selection. It does not commission arbitrary concurrent filesystem writers or certify an external rewrite of an excluded record whose selection metadata was also left stale. Registers continue to write through the original authoritative store; these native writes fence every semantic change and pending publication. Selected original in-place changes with an unchanged index are independently reproduced and refused.

## Verification and limits

`tests/accounting-native-source-r01.test.mjs` adds 31 tests. They exercise actual AES-GCM protected temporary settings/shipment stores and memory stores, synchronous queued intent, held encryption and final record locks, protected reopen, source acquisition ordering, semantic ABA, late post-base64 native and in-place original-file mutations, held protected decryption, final-summary owner waits, bounded final-sweep counts, and exact independent whole-ZIP parity for unchanged/noop sources. The related accounting, shipment, owner-history and appearance cohort initially passed 132 tests; the final evidence additionally covers queued-preview recovery and accepted legacy saves whose unsupported export projection must not change their saved outcome.

Temporary records are synthetic, under the explicit `shipsimple-accounting-native-r01-` OS-temp prefix and removed only after an exact resolved-root check. There are no carrier/card accounts, paid actions, real store records, device calls, services or account changes. Node tests using these protected files are disk tests, not memory-only. Browser/full-source validation evidence is recorded separately; simulated locking is not a real multi-PC failover, logged-out Windows boot or physical-store acceptance result.

The remaining financial cold-projection/index activation is separate. This change does not lift 64/128/32 MiB budgets, prune originals, install a new financial schema, or retain an ended continuity operation between requests.

Final exact-source validation passed 2,772/2,772 Node tests and 35/35 actual protected-main browser checks (25 ordinary plus 10 controlled, 35 total). Independent peer review reran 31/31 native tests on the exact bundled runtime and found no further concrete P0/P1 after the selected-file closure. The private original file gap found during that review was fixed before these final proofs. See `R01-Accounting-Native-Source-Verification.json` for hashes, evidence paths, isolated root removal and acceptance limits.
