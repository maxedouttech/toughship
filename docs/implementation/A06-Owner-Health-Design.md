# A06 — Owner health and anonymous support

Status: owner UI, source adapters and protected read-only routes are implemented in isolated `work/support-health-a06`. This is **partial software acceptance**, not a complete-financial-history, real-hardware or store-ready claim. Baseline `9c930c7` does not include the frozen R01 financial reader. It honestly leaves those two exception checks unavailable until the supported reader is integrated and independently exercised. No v4 activation, increased budget, automatic recovery, version bump or production store change is included.

## Owner workflow

Store settings → Reports & backups → **Store health & support** (also found by settings search). One owner view offers Overview, Opening the store and Closing the store. These filter the same saved issues; they are not a second mandatory checklist. Each issue group has one plain next action to its existing review tool: register connections, equipment, backups, saved history, saved shipments, cash drawer, carrier bills or package follow-up. A tool action closes the health window first. Generic review links do not pretend to open a particular unsupported record route. They never buy, pay, retry, print, request a credit, archive or clear a hold.

The primary screen contains plain review actions. Device provenance, per-family numbers, financial and aggregate budgets remain in collapsed owner details. The Close button is outside the scrolling content. Narrow-screen tests use actual element geometry and hit testing for the first control and the Close button, in addition to horizontal overflow checks.

## Sources and absence

- Existing backup `capacityStatus` supplies the complete checked registry DTO. Ordinary family definitions and special register, employee, aggregate, history and portable metrics are whitelisted against existing finite budgets. An arbitrary source limit or status cannot make a warning disappear. Not-created, unavailable, optional-absent and unmeasured remain distinct; no measurement is invented from a missing family. An available service with no measured rows still gives an owner space-review action.
- Existing backup/recovery status supplies timestamps and restore-review flags. Paths, passwords, file contents and error bodies never enter the health DTO. A recovery rehearsal is not a real-PC pass.
- Existing commissioning status supplies current-bound owner observations. Saved configuration and owner attestations remain distinct from live hardware measurement. Unknown printer/card/scale/network acceptance remains in the original equipment and store-trial tools.
- New internal `printer.supportStatus({assertCurrent})` performs only a fresh original protected-queue read and saved configuration/cache comparison. It does not initialize an origin, enumerate Windows printers, open a native printer, spool, publish inventory or mutate a queue. It keeps station counts separate and preserves current saved fingerprint/test provenance. A missing/corrupt original stays unavailable. The queue protocol does not measure paused business batches; cancelled requests are not renamed as paused. Saved queued/failure/unknown counts are historical queue evidence, not a physical-output proof or authority to retry an old attempt. A new queue cannot prove an old attempt absent.
- Unmatched carrier credits count original nonvoided bills with unmatched credit lines. Overdue work counts original unresolved package claims with an earlier follow-up date; handed-over/cancelled records are excluded. Both use existing bounded validated families and reveal only complete counts plus up to 20 original UUID references locally.

### Bounded financial contract

The collector calls `engine.financialSnapshot({session,permission:'owner',authorizeNow})` only when available. There is **no `.read()` fallback**, synthetic zero, partial-hot-state substitute or new financial writer. It requires reader protocol 1, original `has/get/scan`, access and head checks. Pages are capped at 500 records/2 MiB. Exception results keep complete integer counts and at most 20 UUID references, not historical financial bodies.

Paid/reserved/unknown/rejected fulfillment exceptions require the exact original paid sale and its shipping line. Nonzero original drawer closures require their original shift, preserving the canonical pre-register-setup legacy station rule. Settlement differences remain original records. Failed links, unreadable families or unsupported capabilities make the financial source unavailable; they do not mean zero exceptions or permission to repeat an action. The original financial head is checked again after later diagnostic awaits, before delivery.

This branch's supplied-contract tests stream 1,201 original-shaped records with complete counts and bounded references. They are not real frozen-reader integration acceptance. Parent must union the frozen R01 reader, run actual canonical paid-shipping/closure/refund records through this adapter across registers and restore, and pass the combined release gates before claiming full A06 financial coverage.

## Privacy and authority

Both `/api/owner-health` and `/api/owner-health/support` are owner-only protected read-only GETs. Main API captures the original owner lease, employee sign-in generation and station synchronously **before the first lazy staff await**, using `staffOwnerReadScope`, then adds the current employee/station scope. Checks run around dependency awaits, head reads and final JSON delivery. A denied or changed authority cannot be converted to an ordinary unavailable source. The existing first-open scope helper and actual delayed-source HTTP tests cover the boundary; no request-selected identity is accepted.

The UI masks and closes immediately on PIN entry, employee or owner-lease change, even while busy. Every async success/error/finally belongs to its original epoch, employee, view and owner lease. A support download first refreshes current access and fetches a newly authorized anonymous DTO; checks precede creation of the local Blob. An accepted old response cannot repaint the replacement employee or create a late download.

The optional support export is rebuilt by an independent whitelist. It contains app version/build, timestamp, anonymous register aliases, bounded counts, existing budget limits, fixed issue codes and fixed tool labels. It excludes customer data, staff/station names, addresses, original IDs, account/credential values, paths, labels, barcodes, request payloads and source exception bodies. Nothing is sent to anyone. No telemetry, health persistence or new backup/restore data family is created.

## Verification and limits

See `A06-Owner-Health-Verification.json` for the exact current isolated evidence. The protected disposable full-app runner is `tests/owner-health-a06-run.mjs`, summary `output/playwright/owner-health-a06-summary.json`. Its guarded OS-temp prefix is `shipsimple-owner-health-a06-`. Source/test hashes, current release readback, original root identity, browser close, port close, unrelated and full financial-state preservation and independent root removal are checked. All native/provider/outside actions are disabled or fake. Two synthetic station contexts are not paired-TLS or physical-PC acceptance.

The initial inherited three pure DTO files were expanded with collector, access, API, queue hook and UI tests. The separate `18ce5e7` fix corrects the registry's E20 retained-product field and has its own genuine protected three-product/2-3-1-copy backup-capacity regression. Parent already integrated that fix separately; preserve it rather than reapplying old `lines` semantics.

Remaining: frozen-reader integration described above; current-primary union and full release verification; actual devices/accounts/network/recovery and novice store acceptance. The current health view can be useful with explicit unknown checks, but cannot certify that all equipment, postage, payments, backups or failover works.
