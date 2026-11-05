# S05 pure operational policy: frozen source and proposed checks

This child starts at Next `59ba04e710f9610e75c7badc4b373845aefa8122`.
It adds unused pure modules and one test entry only. There is no current caller
wiring, central V2 acceptance, native/index/portable activation, owner producer,
API, UI, source-hold release, carrier request, money or custody change.

No module, test, constructor, application, provider or device has been executed
for this checkpoint. Parser/runtime checks are also deferred until source review.
The checks below are proposed; they are not a passing result.

Policy input must be the complete original record. A projection that omitted
`originalAccountReviews` cannot prove that no review exists; fresh original
source/actor/native guards are still required when callers are later wired.

## Contracts

`lib/cancellation-operational-policy.mjs` exports:

- `cancellationOperationalPolicy(job)`: separates permanent original-label
  exclusion, owner follow-up, independent all-box provider proof and immutable
  conflicting observation IDs. Money/settled invoice credit remain false. This
  DTO is neither authorization nor release of any current hold.
- `assertCancellationLabelUseAllowed(job)`: denies new operational use after any
  valid V2, regardless of raw status, outage or reopened follow-up. It is not for
  historical identity/FK validation. A `true` result only means this one V2
  exclusion is absent; all normal purchase/print/payment/custody guards remain.
- `cancellationOwnerReviewAdmission(job)`: a NEW modern case requires its exact
  original recipe and raw `void_requested`/`voided`. Recognized legacy remains the
  explicit manual-only voided group recipe. Generic purchased/prepared and raw
  purchased direct/unsupported cases remain unavailable pending a reviewed
  recognizable saved-result contract. No message/capped-event/error guessing.
- `cancellationOwnerRequestState(job,{requestId,inputFingerprint})`: first returns
  the exact accepted same-kind receipt; only a prospective owner reference then
  receives typed reservation, separate print-attempt exclusion and new-case
  admission. Accepted readback survives raw-status changes, full valid review
  history and unavailable current credentials/profile. This is not an actual
  record/index capacity capability or permission to append.

`lib/shipment-action-reservation.mjs` exports:

- `SHIPMENT_ACTION_KINDS` and `shipmentActionRequestState(job,input)`: six typed
  request families (owner review, cancellation check, tracking observation,
  tracking action, tracked print, postage reprint). Exact same-kind saved
  fingerprint wins before prospective cross-kind reservation. The original void
  request UUID is reserved, but no invented void receipt/fingerprint is exposed.
- `assertOwnerReviewPrintAttemptSeparation(job,requestId)`: separate conservative
  new-owner exclusion for explicitly saved print attempt IDs, not a universal
  action UUID namespace or proof that an empty queue is safe to replay.

The input SHA must come from the trusted existing per-kind normalized recipe;
accepting a client-supplied SHA alone would not authorize anything. Request UUIDs
are compared canonically for old print histories, while exact saved receipt
values/fingerprints are retained. Existing accepted unrelated cross-kind legacy
rows are not retroactively invalidated or rewritten. Only this job's explicit
bounded request fields are read; arbitrary UUID strings, other jobs, event tails
and native queue entity IDs are not searched. A missing result is not global
absence or replay authority. Existing family bounds (32 reviews/checks/tracking
rows; 100 tracked/postage print requests) bound scans; only one bounded receipt
is copied, not original labels, documents or complete job/history payloads.

Malformed V2 fails closed before the helpers can return an unrelated accepted
action. All schema/prefix/source/basis checks remain in the existing strict pure
union. No owner-model, provider or base-validator implementation is changed.

## Static import closure

```text
cancellation-operational-policy
  -> shipment-action-reservation -> cancellation-owner-review
  -> cancellation-owner-review
cancellation-owner-review
  -> node:crypto
  -> shipping-source-record-v1
  -> cancellation-checks -> node:crypto + shipment-summary
shipping-source-record-v1
  -> cancellation-checks
  -> tracking-observations -> node:crypto
```

No low-level provider/base/owner module imports either new helper back. In
particular `cancellation-checks` remains provider-only and cannot recurse into
the owner state. The current public `shipping-source-binding` validator still
delegates only to the independent V1 base. Tests additionally import that public
pure module to prove it still refuses V2; it imports only the V1 base,
`node:crypto` and cancellation-checks. `shipment-summary` has no imports.

The new test imports no registering test suite or external fixture. Its plain
synthetic jobs, actor/station IDs, observations, review rows and print metadata
are locally constructed with deterministic test UUIDs. It imports `node:test`,
`node:assert/strict` and the pure modules above. There are no filesystem, native
factory, register store, server, provider transport, device or live-account
imports, and no current application caller imports the new policy.

## Proposed explicit pure cohort

After root source/import review, request only these five exact entries through
the inherited central guarded launcher and exact bundled Node 24.22.1:

1. `tests/cancellation-operational-policy-s05.test.mjs` (38 planned new checks:
   26 direct definitions and two six-kind definition tables).
2. `tests/shipping-source-v1-extraction-s05.test.mjs` (19 pinned parity checks).
3. `tests/original-account-review-retention2402.test.mjs` (9 retention checks).
4. `tests/cancellation-owner-model-s05.test.mjs` (39 modern pure checks).
5. `tests/cancellation-owner-legacy-model-s05.test.mjs` (20 legacy pure checks).

Planned total: 125 pure checks. Actual runner totals must be reported separately;
static definition counts do not constitute execution evidence.

No name filters or imported registering suites. Preserve complete production,
exact test/launcher and runtime manifests before/after, raw Node output/exit,
actual pass/fail/cancel/skip totals and original registered run root. Retain all
logs/roots; no manual cleanup, changed scope or retry after rejection. This will
be pure component evidence, not a release/QA/hardware acceptance replacement.

New controls cover immutable V1 baseline; central still rejects V2; permanent
denial across raw states; same-known/outage versus changed-known follow-up;
independent provider refund versus money; malformed V2 even with an accepted
unrelated action; genuine modern/legacy new admission versus retained readback;
every typed accepted result and changed SHA; every cross-kind prospective
collision plus original void; legacy accepted cross-kind preservation; full
32-review and 100-print receipt recovery; original print entity separation;
UUID case; no arbitrary/global scan; strict/accessor inputs; malformed/duplicate
request evidence; no original label/document materialization or mutation of
returned immutable history.

Next current-use caller closure, central/native union, portable validation,
source hold release, service and UI remain separate approvals. In particular this
checkpoint cannot make an operational use safe merely by returning an admission
DTO, cannot clear a raw `void_requested` hold, and cannot turn owner evidence into
carrier approval, refund, settled credit, physical acceptance or delivery.
