# Shipment reports: original private scope

Baseline `877baeb` returned a saved report with carrier cost after its owner
approval expired while `ReportStore.get()` was held. The actual main API memory
reproduction returned HTTP 200 and `carrierConfirmedChargeCents: 1000` after
`security.requireManager()` already rejected that same session. Report list,
saved JSON/CSV, preview and save had only an early manager check.

The main API now captures the actual employee/PIN generation, owner lease and
credential epoch, and physical/logical register before the first lazy service
await or request-body read. It forwards the existing private-output scoped
session into the counter module. Report operations retain that original check
and existing `cost_view` permission, with checks around awaited source/store
reads and immediately before JSON/CSV delivery. No global response hook or new
role/permission is introduced.

Native report initialization, queued reads, file reads/decryption and queued
saves use a trusted, synchronous operation callback. A save rechecks after
encryption and at the final protected rename, including after a continuity
record-lock wait. A completed rename is acknowledged internally and its exact
original report is retained; an ended caller receives no private report body.
No committed report is rolled back, removed or automatically saved again.
An initialization that loses its scope can be retried by a later authorized
request without retaining the old initializer's authorization. Protected format,
report IDs, saved JSON, CSV bytes/BOM and monetary calculations are unchanged.

The older Shipment reports window now uses the existing `privateViewIdentity`
and `cost_view` rules. Employee/PIN/policy/register/owner changes clear amounts,
ticket/date fields, saved IDs/lists and temporary CSV URLs. Old results, errors
and `finally` handlers cannot populate or disable a newer view. A live sign-in
read is checked before rendering a private result and before creating a CSV
Blob, including when another tab changed the PIN generation without a local
state event. Initial locked views retain a working owner-unlock form; a
receiving-only employee sees a clear access explanation and working Close.

The previously incorrect default memory-store call is also corrected from an
options object in the initial-records position to an empty array plus options.
This avoids a report-save initialization 500 in an uninjected memory store.

## Verification

The focused cohort passes 53 Node tests, including 24 new actual-main HTTP and
native protected-store regressions. Held source/list/get and before-body cases
cover owner expiry, another employee, the same employee's fresh PIN, and changed
station binding. Native tests cover encryption, final record-lock wait, reader
initialization/decryption, fresh later authorization, exact prior bytes and
protected reopen. Existing current-user Windows DPAPI temp-file tests pass.

The actual full-app browser cohort passes 30 checks: 17 ordinary checks and
13 controlled response-boundary checks. It runs three disposable loopback TLS register
runtimes with synthetic in-memory business records and inert hardware. Accepted
JSON/CSV/save replies are held across employee/PIN/access changes; no old Blob or
download appears. New views recover controls, accepted originals remain once,
and both paired registers use their own PIN/owner/station scope to read identical
shared saved JSON/CSV bytes. Source/business preservation, zero outside requests,
zero hardware spools and closure of the owned browser/process/ports are checked.
The final browser proof binds the exact source, tests, bundled Node, pinned QA
packages and managed Chromium. See the adjacent verification JSON for hashes.

The shared browser fixture only adds an optional bounded synthetic shipping seed
(ten records maximum); ordinary fixture defaults are unchanged. No production
test-only dependency seam, software version, canonical writer, schema, capacity
limit, actual carrier/card account or physical device is changed.

Durable report-save request UUID/actor receipts remain separate work: this
legacy format has none, and this fix does not claim otherwise. On an unclear
save, the UI directs the current owner to refresh saved reports before saving
again. Physical store, another Windows identity, logged-out boot and real
printer/scale acceptance are not proved by these checks. Accounting reader
activation remains a separate, unintegrated branch.
