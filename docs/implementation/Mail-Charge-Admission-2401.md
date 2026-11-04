# Original mail-charge payment admission

This maintenance fix starts at `1c5b5ff32434ecc55336074681f4e971b228bc7b`. It is separate from E09 grouped pickup, Practice, contents review, and the next-release schema work. It changes no persisted financial/mail schema, event, cent/tax/date calculation, capacity, credential, printer connection, or custody state machine. It does not repair earlier contradictory records automatically.

## Actual before-fix observations

The unchanged 1c5 application reproduced all eight cases in `output/e09-mail-admission-repro.json` / `output/mail-source-admission-exact1c5.log`, using actual local HTTP/TLS transport, genuine canonical cash/source receipts, protected AES files, and synthetic devices:

* Employee replacement or a fresh PIN under the same owner lease during mail encryption returned a late 409 but still saved a waiver or shelf correction (four cases).
* A real accepted sale could remain unconfirmed in Mail services, then be waived or superseded by a pricing change. Linking its original receipt subsequently failed (two cases).
* Payment and waiver could both return 200 in either native publication order, leaving an accepted paid source and a waived mail charge (two cases).

No package was released by those reproductions. They did not use the real store, a real card, a carrier, email, or a physical device.

## Admission and original authority

One bounded in-process gate belongs to the original business/mail-store root. Keys identify the original parent package or lease, not merely a charge that could later be superseded. Each operation reserves its complete sorted parent set **before** entering the Register native queue. Nested trusted work can reuse only an already-held subset; it cannot expand that set. The bound is 64 operations, 1,024 pending parent keys and 201 keys per operation. This is not a cross-process or distributed lock.

Original request person/PIN/policy and physical-station checks are captured before waiting. A scoped session composes those checks with the prepared source witnesses; the reusable base session is not overwritten. Inside the Register queue the original cart revision and complete typed source set must still match. Existing prior-request recovery runs before new cart/source admission. The ordinary no-mail cart path does not acquire a mail gate or initialize Mail services.

Rental reconciliation and financial reads finish before the Register queue. Its production mail-source resolver consumes a private prepared source DTO and synchronous witness only. It cannot perform a financial lookup, acquire another parent gate, or mutate Mail services inside that queue. The gate stays held through the actual native Register result.

Mail source facts retain complete original charge/status/billing fields and the parent's relevant eligibility facts. They do not rely on charge revision alone: the old waiver path did not increment that revision. Ordinary audited shelf, tracking and pickup-name corrections remain available even when an original payment needs reconciliation. They still retain the original employee and owner authority through native rename.

## Accepted receipts and legacy source splits

Waiver, pricing correction, day-price supersession and pending-source rental closure obtain a bounded original Reader sale-membership proof before the Mail queue. Any accepted matching source blocks the change, including an unconfirmed, refunded, ambiguous or unavailable original. Refunded does not mean never paid. Legitimately later `paid` / `payment_reversed` historical sources retain their existing audited behavior.

Before adding or paying a current mail charge, pending/superseded siblings for that same original parent are also checked. An earlier accepted but unresolved sibling from a pre-fix race stops collection of the newer source. A genuinely never-paid superseded sibling remains usable. The fix neither repairs history nor silently links or takes another payment.

All original source/actor/owner/station checks continue through protection and the existing final continuity/native rename guards. The final Register witness translates definite Mail-service source refusals to the existing RegisterError boundary, preserving a definite 409 instead of manufacturing a storage-unknown 500. There is no new post-native authorization veto: known accepted native truth is retained; the final private API/UI may mask its late reply.

Different-parent gates do not block each other. **The existing global Reader head witness can still conservatively require re-review if another register commits unrelated financial work.** That checked refusal keeps the original mail bytes unchanged. This patch does not weaken that witness, promise that every unrelated concurrent payment finishes without review, or hide the refusal with an automatic payment retry.

## Interrupted outcomes

At most 64 uncertain requests / 1,024 parent markers are retained in process, with no TTL. Capacity never deletes an unknown result into unpaid permission; overflow stops further mail-source work for review. Definitive rejected/no-event actions release normally. A known accepted native return is delivered and its locks released even if original authorization ends during cleanup.

A found original canonical receipt/cart request clears only the exact earlier marker by original request UUID, cart, action and request fingerprint. An absent, unavailable or ambiguous result cannot clear it or authorize a different request. There is no reset endpoint, automatic pay replay, or time-based release. A storage-unknown result with no proven receipt requires preserving its original request, a validated application restart, and explicit owner review of Saved sales/original results. The process-local gate is not portable business data and is not represented as a durable uncertainty ledger or a failover lock.

## Simple original-payment recovery

Each pending or historical unresolved charge offers **Find original payment**. It looks up that exact original source without retyping a receipt number. **Open original receipt** opens the original sale, with no new payment cart, `onPaid` callback or implicit linkage. A pending, unrefunded original can be linked only with the separate deliberate **Record this original payment** button. The service rechecks its exact source, amount, payment and native authority; repeat linkage cannot extend the rental twice.

The new recovery panel is scoped to original person/PIN, policy, owner lease and station. It masks on identity/access change, discards old run/finally callbacks, rechecks fresh session before opening a receipt or linking, and catches failed session/receipt opens with a retained plain next action. Accepted-but-late linkage stays in storage while the old private view is masked. It creates no new sale, money, label, receipt spool, email or custody release.

## Same-record scope audit

Included: ordinary source-add/pay; storage prepare/supersession; owner waiver; pricing correction; pending-source lease closure; renew/confirm/lease-reconciliation parent ordering; original actor/native fences on all package corrections and lease closure. The existing prepared rental resolver avoids recursive acquisition inside the Register queue.

Excluded from new financial admission: ordinary shelf/tracking/authorized-name correction (no billing invalidation), new receiving, future settings/rate snapshots, compliance references, and existing paid custody/forwarding/refund outcome persistence. Existing final paid-source/native guards continue to govern those custody and known-result paths. Fast checkout already rejects mixed/non-shipping carts into the ordinary Register path; it cannot pay a mail-service source independently. No global writer lock or wider source rewrite is introduced.

## Evidence and limits

`Mail-Charge-Admission-2401-Verification.json` records the frozen Node/browser commands, counts, runtime and source/test/log hashes. New tests include genuine protected three-register TLS flows, direct-hub delayed bodies under unchanged owner lease, both native payment/waiver orders, original actor/lease changes, five-source exact retry, refunded and legacy-sibling recovery, unavailable/ambiguous reader refusal, subset/deadlock/capacity controls, actual final record-lock races and accepted-native cleanup truth. Unit adapters are labelled separately from actual main-API/TLS cases.

The recovery browser uses three actual paired register runtimes and fake hardware only. It checks delayed accepted lookup/link replies, replacement/fresh PIN/new owner lease, failed fresh-session lookup, deliberate focused-button activation, original receipt recovery, narrow geometry, original cart/stock/staff/settings/per-register printer preservation, and closed owned fixture/browser resources. These are software rehearsals, not physical handover, cash counting, carrier, card-terminal or hardware acceptance.

During initial browser work `/api/notifications` returned 500. A comparison on unchanged 1c5 reproduced the exact same `INTERNAL_ERROR` response. Root traced it to the shared synthetic fixture supplying `send` without the required `verify` transport method. Adding only a forbidden `verify` stub to that fixture made the identical GET return 200 on both baseline and patched source, with zero transport calls. Raw original 500 and diagnostic 200 responses/hashes are retained in the verification packet; no production notification fix is claimed. Final scoped browser evidence refuses unexpected 500s; contracted startup 401 operations / 404 unconfigured continuity observations remain separately identified.
