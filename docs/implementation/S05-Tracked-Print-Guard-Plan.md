# S05 tracked-print denial and original-read guard: source checkpoint

Base: Next `f528974e25f64d30fb297818544a9c85cafedfa9`. This checkpoint changes
only `shipping.mjs` tracked `printJob`, adds one explicit dependency-injected test
entry and this plan. No modules/parser/tests/constructors/apps/fixtures/devices or
providers have been executed for this checkpoint. Source review precedes any run.

## Source boundary

Exact tracked request lookup now returns the original saved intent/current print
state before a new-use status, custody, printer, source capability or cap gate.
It validates the recorded source/owner union and original request fingerprint;
changed recipe refuses. It does not call the printer, write a new attempt, mark
the intent completed or invent a native receipt. Original station refusal remains.
The code does not reinterpret print attempt/entity IDs as global request UUIDs.

For new tracked use, `assertCancellationLabelUseAllowed` rejects any valid V2
regardless of raw status. Domain errors become the existing ShippingError shape;
malformed source/history fails closed. Current central storage validator remains
V1-only: there is no owner producer, native/portable union, hold release or schema
change. Other use callers and native reconciliation remain unactivated.

Before initial tracked printer enumeration and before any print intent is saved,
the actual injected shipment store must provide `getTrackingReadGuard`. Its
existing `indexed:false` path reads the complete original and has no tracking
provider eligibility requirement. A generic get/cache/current projection is not
a fallback. The result must have the complete record and a synchronous
`assertCurrent()` returning exactly true; false, missing or async proof refuses.
Rejected proof Promises are consumed before a clear refusal. This is not a new
native capability: the production native/memory guard already exists.

The complete original must still be purchased and match the original
job/quote/carrier/kind/station, shipment/packages, exact label/document group,
packing lines and paid source IDs. Mutable own print fields/time are not part of
that recipe. The existing paid-original, actor, printer/restore/store-hold checks
remain independently active.

After `print_started`, and after **each** `box_print_started`, reacquire a fresh
complete-original guard rather than reusing a guard invalidated by the service's
own journal publication. The existing synchronous callback composes original
paid/actor/printer authority, exact original source guard and permanent-use policy.
Station printing already retains this callback through pull/start/native entry;
no queue/agent/native printer implementation is changed.

Known Windows acceptance is saved without a live source/actor veto after the
effect. Later source/scope loss prevents a subsequent box, while original Windows
job ID, queue ID, destination and partial/unknown progress remain. An exact retry
returns the recorded state and never spools again. No automatic cancellation,
queue redirection/retry, timeout increase, physical-confirmation shortcut or new
carrier call is added. Untracked postage retains its old ordering and behavior.

## Test import/effect closure

New entry: `tests/tracked-print-original-s05.test.mjs`. It imports node:test,
node:assert/strict, node:crypto, `createShippingService`, the existing pure owner
builder and station context. It imports no other suite/fixture or registering test.
The production shipping module's existing static import closure includes printer,
Register and other domain definitions; those modules' real storage/native/API
functions are not selected by this entry.

Each case injects all dependencies explicitly:

- a private plain record with clone-on-publication updates and a complete-original
  digest/version guard; no createStore/createShipmentStore/default directory;
- an explicit fake paid-source guard retaining original actor/payment/station
  generation; no real Register/cash drawer or production authorization bypass;
- a fake printer inventory and queue/native acceptance function which invokes
  the retained callback before incrementing the fake native-effect counter;
- provider/quote functions that throw if called. No native runner is reachable.

The URL passed to the direct module handler is parsed only; no listener/HTTP
server, port, network request or business filesystem fixture is created. V2 rows
in these fake records are produced by the strict pure builder solely to exercise
denial. This does not persist V2 through the current central/native validator.

Static test definition count: **22 planned** (15 direct definitions, four strict
guard modes, three original-scope modes). Coverage includes:

1. V1 two-box own-write refresh (four captures), original labels/recipe/queue IDs,
   selected-box reprint, implicit nonshared attempt and physical-confirm reset.
2. Exact intent recovery through V2/later raw status/missing source capability,
   at the existing 100-request cap, with no new custody/inventory/native call;
   changed request and malformed V2 refusal.
3. New V2 denial before enumeration/write/effect; missing/false/async/incomplete
   original proof; earlier cached label versus fresh original mismatch and a
   genuinely held original-read reply across an intervening publication.
4. V2 appearing after durable intent, source changing before retained callback,
   original actor/payment/station loss before native entry.
5. Accepted first box followed by actor loss or a result-save failure: retain its
   native/queue IDs and unknown partial state, refuse next box, no replay.
6. Other physical register cannot redirect even an exact original intent.

## Proposed execution, subject to root source review

First bounded cohort: this one entry plus the five explicitly listed pure policy
entries from `S05-Pure-Operational-Policy-Plan.md`: **147 planned** (22 + 125).
Use exact bundled Node 24.22.1 through the central inherited guarded launcher,
literal files, explicit TAP, no name filters/imported suites. Preserve raw TAP,
native child exit before parser, complete production/exact test+launcher/runtime
before/after manifests and original retained root. Stop on failure or rejection;
no manual cleanup or bypass/retry.

After separate closure review, useful existing compatibility entries are
`tracked-print-guard.test.mjs`, `label-care-shipping223.test.mjs`, and
`payment-effect-guards-stagea240.test.mjs`. They require their own finite fixture
review/authorization; they are not imported or executed by the new entry.
Paired transport, native protected publication, real Windows queue behavior and
physical printer commissioning are not proved by the proposed fake-effect cohort.

The owner-append prerequisite remains a blocker: busy=false, terminal unknown,
expired grant, queued+Windows job ID and utility-only operationReceipt are not
shipment physical/native resolution. This narrow denial slice does not implement
that capability, other custody/closeout/forwarding denial paths, or activate V2.
