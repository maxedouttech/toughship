# R01 bounded shipping overview

This is a read-only conversion of Shipping sales & costs. It is based on
`11b0978`, with the independently frozen private-view UI fix `91b2a75` carried
as separate local dependency `c988f7b`. The reader commit contains no additional
UI change, financial writer, stored format, cap increase, pruning, cold-store
activation or cost-at-sale activation. R01 remains partial.

## Original figures and bounded sources

The full validated v3 `buildShippingOverview` body is unchanged and remains the
independent byte oracle. Only its existing pure totals/notices primitives are
exported. The production API no longer calls a full Register `.read()` before,
after or during a report. It requires the native protocol-1 financial reader;
missing capabilities return 503, with no full-state fallback.

The reducer streams original sales, related original refunds and fulfillments,
using bounded point reads and shipment metadata pages. It retains only report
rows, bounded identity/exclusion sets, and the current source page/job. No
fabricated Register state or complete selected-sale/refund map is assembled.
Unmatched fulfillment/job closure is checked in separate bounded passes.

Original sale and group enumeration, refund order, row tie order, signed cents,
original tax/refund pennies, paid-sale dates/DST, manual/API evidence and
null-versus-zero costs remain exact. The SHA input is streamed with the original
JSON property framing:

`{range,businessName,sourceProofs,excludedLegacyOrUnpaidCount,totals,byCarrier,rows}`

An API job still prepared with no saleId can belong to a paid group and also
contribute to the old excluded counter. That original exclusion is captured at
first hydration before skipping its duplicate later read. The selected file
proof remains retained. Already checked groups similarly avoid redundant sale
lookups in the orphan pass.

The existing v3 validator admits uppercase UUID keys/relations even though
current writers produce lowercase. Ordinary Reader point/relation methods
normalize input. For already-original uppercase IDs only, this report therefore
uses exact-case streamed predicates. This preserves original refunds, case,
tie order and existing-sale exclusions rather than merging/normalizing records.
It does not change the global Reader, original-ID namespace or writer schema;
other consumers still need that compatibility audit.

## Native capture and private delivery

New native history capture uses the complete existing `shipmentHistoryProjection`
and its original protected-file SHA, including manual parcel/packing/payment
bindings and pending-index warnings. It deliberately does not substitute the
narrower accounting shipment projection. Selected files are freshly read in
bounded chunks with checks around every await; growth after stat cannot drain
an oversized file. The capture holds original selected-file publication proofs
through final output, with no stale cached-body fallback.

Runtime observers mark queued/native shipment/index writes and whole-settings
changes. Settings use the original complete settings digest plus pending and
ABA revision checks; unrelated credential/auth changes do not become settings
changes. Existing accounting guards and writer authorization behavior remain
intact. Observers never veto an already accepted native save. Interrupted
reserved creates preserve their missing-file/pending projection; reconciling a
pending index invalidates the earlier capture even if original job bytes match.

Original employee/PIN/policy/owner lease, physical register and the existing
read-safe continuity operation are retained across awaits and final JSON/CSV
delivery. No read acquires or renews a write lease. Final protected-file/settings
sweeps and current financial-head checks run after all source awaits. Relevant
changes fail the whole view instead of returning a mixed or truncated result.
The separate UI dependency masks old callbacks/amounts and performs a raw current
session check before creating a CSV Blob.

## Limits and evidence

Existing limits remain 366 days, 10,000 selected jobs,64MiB aggregate history
projection,8MiB original job plaintext/16MiB protected-file reads and 4MiB CSV.
New explicit report bounds are 10,000 rows,16MiB DTO and128MiB streamed fingerprint
input. Capacity errors ask for a shorter range. These are memory/source bounds,
not a throughput promise or a claim that cold history has been activated.

Fresh exact-source verification passed **3,166/3,166 Node tests** without skips,
including 46 new reader/native/API cases, and **36/36 actual three-register TLS
browser assertions** (16 ordinary/20 controlled). Tests cover manual/API/multiple
boxes, off-date originals, free/unknown/zero costs, voids, 42/41 fractional tax
refund pennies, DST boundaries, one-record pages, uppercase valid-v3 graphs,
pending record/index recovery, native encryption/record-lock/file tamper/growth,
financial-head and original private/physical/read-authority races. Each register
matches the full validated v3 DTO, source fingerprint and CSV exactly. Original
money/stock/cart/staff/device bindings stay unchanged, with zero outside effects.

Earlier 180s whole-cohort attempts and the pre-uppercase proof are diagnostics,
not final acceptance. The final long cohort retains bounded individual request
checks and the normal verified lifecycle. Timing diagnostics ran alongside other
matrices and are not performance acceptance. The failed pre-metadata maintenance
fixture `C:/Users/maxwa/AppData/Local/Temp/shipsimple-health-canonical240-PmgVoT`
remains preserved and untouched. No ad hoc/manual cleanup or rejected-action
retry was used for this reader work. No real-store, physical carrier, payment,
printer, installed-counter or publication acceptance is claimed.

Independent static review covered the final uppercase/exclusion follow-up as well
as the reader/native/API boundary and found no concrete P0/P1. The reviewer did
not independently rerun the cohorts. Exact-case indexed relations for future
cold readers remain a separate dependency; the rare-case bounded scan fallback
here makes no scalability claim for an all-uppercase history.
