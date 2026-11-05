# S05 cancellation-owner review: unactivated pure model

Base: combined next-release `f8c68b9`. This checkpoint implements only a pure prospective model. No shipping validator, store, route, index, UI, source-hold, purchase, print, closeout or custody entry point imports it. The current production source validator continues to reject every v2 row. This is not a completed or activated terminal-cancellation feature.

## Explicit model contract

`lib/cancellation-owner-review.mjs` exports:

- `cancellationOwnerReviewSource(job)`: strict original-only recipe and binding, excluding raw job status, timestamps and events. Requires saved carrier/provider, environment, account reference/fingerprint, quote/job IDs, original cancellation UUID/declarations, and the complete ordered group of original tracking references. EasyPost additionally requires the existing exact child recipe. A direct API can retain a group carrier reference and legitimately absent per-box API IDs as `null`; recorded per-box IDs are never dropped. Missing old account/request/group facts cannot be filled from new owner input, today's credentials or a profile.
- `cancellationOwnerReviewBasis(job, {checkCount})` and `cancellationOwnerReviewBasisFingerprint(basis)`: exact validated cancellation-observation prefix, last original request UUID and SHA-256. Receipt continuity never depends on the capped audit-event list or clock ordering.
- `buildCancellationOwnerReview(job, payload, {actor, station, at})`: validates prospective named-owner values, builds one receipt, or returns an exact already accepted receipt with `replayed: true`. It generates no UUID/time, native capacity proof, I/O or authorization. A future service must supply genuine request-entry/current-source/owner/native guards; a schema-valid actor object is not a permission grant.
- `validateCancellationOwnerReviewUnion(job, {previous})`: an opt-in strict v1/v2 union with exact original prefix retention. Existing v1 rows use the current v1 validator unchanged. Current application persistence does not use this new union.
- `cancellationOwnerReviewReceipt(job, requestId)`: exact copied v2 receipt or read-only404. It does not depend on current credentials/profile and cannot invent an accepted result.
- `cancellationOwnerReviewState(job)`: separates owner follow-up from independent API all-box refund proof and identifies material post-review observation conflicts.
- `cancellationLabelUseBlocked(job)`: permanent exclusion once any valid v2 row exists. Reopened follow-up, a later v1 review, all-box API refund proof or a later outage cannot remove it. Invalid history throws rather than returning an eligibility grant.

## Prospective data shape

The new row is a strict `version:2`, `kind:cancellation_followup`, `method:owner_recorded_cancellation_followup`, `carrierApiConfirmed:false` union member of `originalAccountReviews`. It includes request UUID/input fingerprint/expected shared index, server-copied source, immutable observation basis, group outcome, ordered per-box decisions and original references, owner evidence reference, plain note, prospective named employee/register and explicit server-provided timestamp.

The exact request keys are `requestId`, `expectedReviewCount`, `sourceBinding`, `basisFingerprint`, `outcome`, `boxes`, `evidence`, `note`, `confirmed`. `confirmed` must be true. Outcomes are `refund_declined`, `not_applicable`, or `reviewed_externally`. Every request box has exactly `sequenceNumber`, `disposition`, `evidenceReference`, `observationRequestId`.

Box dispositions are owner statements: `declined`, `not_applicable`, `closed_in_original_account`, or `previously_reported_refunded`. Each unresolved box requires its own nonempty final original-account/support reference, which may explicitly repeat a group support reference. Pending/unavailable is not a terminal disposition. A later final support decision may close a prior pending API case; its receipt does not fabricate a new API observation. A previously refunded child must instead cite the exact matched original refund observation, with no later known conflicting box result within the reviewed prefix. A whole group already independently refunded is not replaced by a redundant owner receipt.

Evidence has exactly `kind` (`original_account` or `original_account_support`) and a plain `reference`. This first model uses the trusted action `at` as the recording timestamp; it does not accept a client-supplied historical evidence time. There are no amounts, raw provider/support bodies, credentials, attachments, arbitrary URLs, payment/cash/credit/custody/print grants or customer-refund fields in the new row.

## Bounds and retained originals

V1 and v2 share the existing maximum of32 reviews. New v2 rows are at most16KiB UTF-8 JSON each and128KiB in aggregate, including the v2 array brackets/commas. All existing v1 bytes remain subject to their existing validator, not reinterpreted by new Unicode rules. No global native record/index ceiling changes, new family or envelope is introduced. A future service must still reserve the complete candidate against the actual original native record/index ceiling before publication.

New text limits are explicit code-point/UTF-8-byte pairs: note300/1200, evidence reference160/640, original account/remote ID120/480, tracking100/400, employee name100/400, employee role40/160, register name40/160; quote200/800. Note requires at least10 trimmed code points. Request text is trimmed and NFC-normalized before hashing; saved row validation requires that exact normalized representation. Reject malformed surrogates, controls, markup delimiters, unknown fields, non-data request properties and unsupported enums. Never truncate a reference or drop a box.

Original cancellation UUIDs and saved observation UUIDs cannot be reused for new owner receipts. Every new receipt uses its original shared array index, exact source and exact checked prefix. Previous reviews cannot disappear, shrink, change or reorder. A replay with identical normalized input returns the exact original receipt before new-row capacity or prospective actor/time requirements. A changed input under that UUID conflicts. This is model idempotency, not an external-effect authorization.

## Subsequent observations

No linear status rank or provider-time ordering is used. Repeated identical known box outcomes leave the owner follow-up closed. Unknown/unavailable observations do not undo it. Any known changed child outcome after the exact reviewed prefix is retained as a material conflict, including older/equal-provider-time claims. Returning later to the old outcome does not silently erase that conflict; a fresh owner review must cover the new exact prefix.

A later independent all-box refunded proof can resolve the provider dimension under existing S05 semantics. It does not rewrite or convert the owner receipt, change customer money, confirm settled carrier invoice credit or remove permanent label exclusion. A later known contradiction can reopen review again. The model's money/credit booleans describe what this evidence does not establish; it performs no financial read or write.

Future activation must refuse print, buy, label confirmation, closeout, check-in, handover and label reuse whenever `cancellationLabelUseBlocked` is true, irrespective of `ownerFollowupClosed` or raw job status. Those consumers are deliberately not changed in this checkpoint. Source-hold and readiness integration also remain unimplemented.

## Verification boundary

The new test entry imports only Node test/assert and the pure model/cancellation/source-binding modules. It does not import a fixture, another registering suite, native store, server, provider or device. Focused tests cover the exact union/source/basis/request, actual nonempty byte caps/shared count, receipts and permanent exclusion, immutable originals, pending/unknown refusal, final owner support statement, mixed refunded evidence, timestamp conflicts and independent API proof. No native/source-lease authorization, backup/continuity activation, API, browser, physical or live-carrier acceptance is claimed here.

On source checkpoint `54c77b1`, all34 selected pure tests passed, with zero failures/skips. The central guarded launcher allocated retained root `shipsimple-test-run-CDhphu`; no manual cleanup was performed. Raw before/after manifests match for831 tracked production-source files, four exact test/launcher files and the bundled Node runtime. See `S05-Cancellation-Owner-Pure-Model-Verification.json` for exact source/runtime/artifact hashes. These results exercise no business native factory, server, carrier or device. The guards and foreign-key/backup/index/UI/eligibility consumers needed for real activation remain future work, not implied by a valid prospective receipt.
