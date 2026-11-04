# S05: observe the original carrier cancellation

This is a separate child of frozen S09 a6b4727. It adds an explicit original-account EasyPost status check, not another cancellation request. Existing refund POST submission is outside this change. No provider GET can change a customer payment, refund, tax, fees, inventory or drawer. A carrier-reported refund does not establish settled invoice or account credit.

Official sources reviewed on 2026-11-04:

- [Shipping Refund](https://docs.easypost.com/docs/shipments/shipping-refund) describes shipment refund_status values submitted, refunded, rejected and not_applicable.
- [Refund](https://docs.easypost.com/docs/refunds) documents exact GET of a saved refund ID and its shipment/tracking references. No account-wide refund search is needed.

The existing order-refund POST behavior must not be inferred or repeated from conflicting documentation. An old first-child result is retained as history and never silently becomes independent proof that every original box was refunded.

## One deliberate check

An owner opens the original saved cancellation and chooses Check cancellation status. The request captures original employee/PIN/policy, owner lease/epoch and physical/logical register before its first await. It binds the continuity operation and freshly read protected shipment, original void request and carrier-source recipe before contacting EasyPost.

Only exact saved EasyPost order/shipment IDs are read. Order membership is checked, then every original child is independently matched to its original ID, box sequence, carrier account/environment and tracking. Current records have no authoritative refund-object ID, so this version does not call the Refund-object endpoint. There is no list scan or discovery under another key. Unsupported direct, website or insufficiently bound legacy sources remain an original-account manual review.

Every child receives submitted/refunded/rejected/not_applicable/unknown with a fixed reason and observation time. A 404, timeout, mismatch or unreadable response is unknown/source unavailable, never proof that no postage or refund exists. Unexpected provider IDs or tracking are discarded; the observation retains only saved original IDs. Conflicting, partial and unknown results remain explicit. Full-group success requires matched refunded for every original child.

A new independent all-box refunded proof may transition the current shipment to voided, retaining the original submission and observations. Matched pending/rejected/not-applicable or genuinely conflicting children keep an original-account review hold; they never reopen print or repeat a cancellation. A later pure outage does not undo a previously independent full-group proof. The UI keeps latest availability and the retained confirmed observation distinct.

The additional legacy hold applies only to EasyPost multi-box/order voided records whose old first-child response never proved all children. It does not newly invalidate ordinary direct or single-box completed voids. Credential-change review reads these additional originals one at a time and retains no array of full label records.

GET calls are limited to two concurrent children, ten seconds per call, thirty seconds for the whole check, two MiB per response and eight MiB total. Monotonic deadline checks between chunks enforce those time bounds even if a microtask-only stream delays timer callbacks. Original employee/PIN/owner/station and current original credentials are checked on every private chunk. The full protected original-file digest is checked before each GET, after each complete private reply and again through native publication; it is not needlessly rehashed for each tiny chunk. Scope/source checks run before requests, around private awaits and before local publication. No automatic polling, refund resubmission, replacement shipment, label download, print, customer message or payment operation is introduced.

## Durable observation and exact recovery

An optional append-only cancellationChecks list lives inside the original protected shipment. It is bounded to 32 observations, 16 KiB per observation and 128 KiB total within the existing eight-MiB shipment limit, with no deletion or rollover. Capacity is checked before provider GET using a conservative bound for the known original box count; the exact bound is checked again before publication.

Each observation retains its request UUID/input fingerprint, original source and cancellation binding, actual named employee/register, time and whitelisted per-box results. It contains no API key, raw provider body, prices or account-balance assertion. Global job locking and original-source/count CAS prevent concurrent replacement.

Current saved void submissions have no authoritative refund-object ID. Supported checks therefore independently GET every exact original Shipment and its documented refund_status. There is no guessed refund-ID field, account-wide discovery or invented Refund-object lookup.

An interrupted reply first offers read-only Check original saved result. Exact accepted request lookup and prior-result replay do not depend on current S03/profile or carrier credentials. They require fresh owner read authority and return the original record once. A changed body cannot reuse that request ID. There is no automatic recheck or refund retry.

## Native publication

The new observation requires a narrowly optional synchronous authorizeNow on shipmentStore.update, forwarded by shipping.update only when supplied. It checks the queued mutator, encryption, pending-index publication and final original-record rename, including a continuity native-lock wait.

After a record rename is known accepted, index repair/result persistence must finish without a later live-actor gate. A subsequent authority failure masks the DTO; it does not erase accepted evidence. Existing carrier/native-result persistence callers omit the new live guard. A failed preparation keeps the original full record; any accepted pending journal must retain honest existing incomplete/recovery semantics rather than claim an unchanged file.

No financial format, cold activation, retention limit or canonical payment writer changes. Parent integration must preserve its newer accounting source tracker and private/config/payment/API union.

## Verification boundary

Synthetic exact-source tests cover mixed statuses, original order/children/tracking/account/environment mismatch, wrong-key 404, bounds/timeouts, no POST, history capacity before GET, dedup, lost accepted reply and later owner expiry. Protected native tests hold encryption/continuity locks and revoke original employee, lease or source; accepted observation survives a late reply failure.

Actual isolated three-TLS register UI proof must exercise the real Check action, per-box partial result, original receipt recovery and employee changes, with source/hardware/data/port/temp-root preservation. No real carrier, financial credit, physical printer or store commissioning acceptance is claimed.

Terminal manual closure of rejected/not-applicable carrier requests is outside this checkpoint unless it is explicitly implemented and proved. Such cases remain visible owner/original-account exceptions; this feature is not the completed shipping/refund roadmap.

## Operator flow and integration

Shipment history and the saved shipment title prominently mark an old EasyPost order/multi-box first-child result as Cancellation needs original-account review, even if an old status field says voided. Direct completed voids keep their existing flow. A completed single-label EasyPost cancellation retains its original confirmation and may optionally be checked again. This version never changes print eligibility.

The owner PIN handoff captures the exact employee, fresh-PIN generation, permission policy, station and saved task. Only that actual form submission may dismiss the owner dialog natively and reopen the same saved shipment, read-only. It never starts a provider check. Cancelled forms or changed staff/PIN context cannot reopen the old task. The shared guarded Settings helper is a separate prerequisite, cherry-picked as 831daed from frozen 4d426024.

A departing employee’s uncertain request keeps only its original request/source references in window memory. A replacement owner may check its committed receipt, but cannot replay the other employee’s payload. If that exact lookup returns404, they must show the latest saved status before choosing a fresh check under their own name. A lost accepted reply recovers the immutable original without another provider GET.

The new read-only route is GET /api/shipments/:id/cancellation-checks/:requestId. A deliberate POST /api/shipments/:id/cancellation-status performs GET-only provider reads and saves one local observation. Both require fresh named staff and owner access; only the POST publishes the existing shipments change domain. There is no new permission, financial map, record family or global limit change. Existing strict portable/continuity graph validation checks observation shape, immutable source recipe and original named employee links.

The protected restore proof uses an isolated three-register canonical cash ledger, an encrypted backup and a newly configured target owner. Original observations survive staged restart exactly, target owner credentials stay intact, restored printer approvals are cleared and normal purchase review remains required. This is software recovery evidence, not a real carrier/hardware commissioning test.

## Frozen isolated results

Final source-bound validation passed 217 of 217 Node checks with 1,721 source/test files unchanged and no skipped tests. The actual protected three-register TLS browser passed 26 checks: 17 ordinary and 9 explicitly controlled failure/recovery checks. Both desktop and 550-pixel screenshots were inspected; the scrolling heading is flush and opaque, with an unobstructed large action.

Controlled cases include owner-form cancellation and fresh-PIN interruption, employee switching during provider GET, original-request lookup under a replacement owner, deliberate loss of an accepted reply followed by receipt-only recovery, mixed/refunded/outage/contradictory child results, tiny-chunk deadline enforcement, and an actual protected original-file change during a private body read. The final browser preserves the original ledger receipt, unrelated cart/stock/staff shifts, each register printer binding and all fake setup spools; all five owned ports closed, the browser closed and the independently identified encrypted temporary root was removed.

The fixture establishes the original cash payment and original purchase/refund submission before the measured rechecks. Its provider and native devices are synthetic; no real carrier, customer label print, invoice credit or physical acceptance was tested. Earlier exploratory runs found and corrected selector ambiguity, a stale owner panel, a departed-request dead end, an incorrect proof-counter path and a held-route cleanup race. Only the final current-source proof above is accepted. See S05-Cancellation-Rechecks-Verification.json for exact source, runtime, toolchain, tests and cleanup evidence.
