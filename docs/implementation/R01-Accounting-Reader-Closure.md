# Accounting reader closure, in progress

The existing v3 accounting exporter remains active. This work does not introduce
a storage format, cold activation, purchase/payment retry or larger capacity.

## First checkpoint: original source fingerprint

`accountingReaderFingerprint` is currently unused by runtime callers. It hashes
the same stable JSON as `accountingSourceFingerprint`, using bounded financial
pages and an explicit ascending original-ID index. The current/retired catalog
uses its ID-reference index. Original financial records are not decorated, cloned
as a ledger or substituted by a reduced synthetic state.

All eleven original fingerprint collections remain present, including empty
optional collections: sales, refunds, fulfillments, settlements, stock adjustments,
till shifts/closures, cash movements, invoice reservations/releases and delivery
receipts. Private account, purchasing, shipment and optional employee-time
projections retain the old field selection and ordering. Current catalog costs
are source fingerprint evidence; this does not create historical cost of goods.

Stable JSON is emitted in pieces, with a 128 MiB fingerprint guard. **That guard
is not a measurement of the complete legacy source snapshot.** Before the new
export builder can be activated, it must also enforce the old `checked(source)`
128 MiB total-source budget, including all original register maps/carts/root
framing and the other captured families. A captured `logicalStateBytes` reader
capability is now implemented but not used by the active exporter; missing
measurement fails closed. Hot-only bytes
cannot stand in for the complete logical source after future compaction.

The native captured reader measures all original register fields, including carts
and introduced optional families, without a whole-state clone or serialization.
The byte counter handles UTF-8, JSON escapes and unpaired surrogates and refuses
getters/custom conversions/cycles. Its result remains tied to the captured reader;
the caller must check the current head before using a complete export snapshot.
A future cold adapter must provide the complete logical size from authenticated
source metadata, not return the size of only its smaller hot projection.
The logical-size checkpoint passes six new focused cases within a 96-test
accounting/reader/link/retail cohort, plus the existing 36-check / three-race
full-app browser regression. That browser evidence verifies existing workflows
remain functional; it does not claim that the new accounting ZIP path is active.

The source must already have validated its canonical financial graph and private
family links. The helper verifies original access throughout awaited reads and
the captured head before returning a hash. It refuses a missing ordered index or
a `registerState` fallback. It is not a substitute for original graph validation,
an owner approval or an original request-result/replay proof.

## Remaining checkpoints before API activation

The second checkpoint, `createAccountingReaderSources`, is now implemented but
also remains unused by runtime callers. It requires the native captured reader
and an original-owner authorization callback, captures the original private-output
employee guard before dependencies, and rechecks it after every awaited source.
Relevant shipments use a 64-entry cache of named sale activity, not a lifetime
sale-ID set. At most two full original shipments are read together and only the
existing metadata whitelist is retained. The calendar cache is capped at 512.
The exact old source-object framing combines the complete logical register bytes
with the bounded private families and selected shipment views; the original
128 MiB source guard is enforced independently of the fingerprint byte guard.
Seven new collector tests compare legacy selection/complete JSON byte totals,
including more than 10,000 irrelevant lifetime metadata rows, and hold replies at
engine/private/shipment/measurement boundaries while changing the actual employee.
They also verify missing relevant originals, later heads, unsupported readers and
overbudget/invalid measurements fail clearly. This still does not activate the
new CSV/ZIP path. The collector checkpoint passes a 103-test combined cohort;
no browser coverage of a new active accounting path is claimed yet.

The next read-only checkpoint binds the native customer-account, purchasing and
employee models by their exact original validated JSON bytes. Its digest and
assertion remain nonenumerable/private; no credential, approval or model field
is added to exports or protected state. A byte-identical replacement is allowed
under the original authorization, while a committed change invalidates the
capture. Once observed, a changed model remains invalid even after a byte-level
revert. A completely unobserved exact full-state ABA is only byte identity, not
an invented mutation-generation guarantee; real audited customer edits and staff
archive rollovers change retained revisions/evidence and are tested explicitly.

Managed captures also retain the original continuity operation/controller,
cluster/node, term and lease ID. Ordinary renewal of the same lease deadline
does not invalidate a read. A different operation, ended operation, term, lease
or standalone/managed transition refuses delivery. The capture does not acquire
or renew authority and does not start any business effect. Stable private model
digests and authority bindings are retained privately for the later preview/
download comparison; original request closures are never reused as fresh
authority in a later request. The ZIP builder and active API remain unchanged.

This guard checkpoint passes 210 Node checks across the collector/fingerprint,
logical reader, existing export/API, original link proofs, accounts/purchasing and
staff/archive/owner/permissions suites. The existing isolated browser regression
passes 36 checks (including three controlled response-loss/scope cases), with the
new source files included in its unchanged-start/end hash fence. Its business
state is memory-only, its allocated loopback port and owned browser are closed,
and no real account or device is used. It does not exercise an activated new
accounting path and is reported only as regression coverage.

The unused async renderer checkpoint now emits all fixed tables and the complete
ZIP. It copies only existing bounded private family snapshots, retains selected
sale/shift UUID membership and charge-bounded invoice counters/references, and
reads financial bodies in bounded original pages or a 64-record/2 MiB cache.
Reference payload has an explicit 8 MiB logical budget with a visible refusal;
this is not a claim about exact JavaScript heap use. Each CSV is assembled in
64 KiB chunks under the unchanged combined 32 MiB output cap. No whole financial
projection, lifetime body collection, `read()` or `journal()` fallback is used.
The original source assertion function is captured before the first await and
is checked throughout and after ZIP creation. Static layout definitions are a
separate unused copy; the existing synchronous builder remains untouched as the
independent oracle.

Fifteen focused tests include exact whole-ZIP bytes, every CSV, manifest/file/
source hashes, headers and CRCs for genuine receipt/invoice/installment/refund/
void/till/receiving/retirement cases and optional recorded employee time. A real
126-refund case crosses financial pages and retains original penny amounts.
Held page/fingerprint reads reject an ended original callback despite callback
replacement, changed private records and later financial heads. A changed
caller-owned private copy cannot change the already-copied CSV inputs. Separate
schema-shaped encoding-only fixtures exercise 32 MiB output and 8 MiB reference
refusals; they are not genuine financial capacity or cold-activation proof.
The combined renderer/collector/reader/link/existing-export/API cohort passes
99 Node tests. No browser activation of this new renderer is claimed.

A separate unused reader API now retains the current private-output actual-session
identity and original employee callback. Every request captures owner lease/
credential epoch, register identity and read-safe original continuity scope before
awaiting services. An old preview retains its employee/owner/register check, not
an ended request's continuity-operation closure; a later request independently
captures current authority and must match the original stable cluster/node/term/
lease binding. Both captures and reviewed download compare private model digests
as well as the legacy financial fingerprint. Thus private-only edits still need
fresh review, while exact no-op replacement and unrelated future tax setup do not
rewrite an already reviewed ZIP. Digests and authority tokens never enter the DTO
or ZIP. The original source is checked again after base64 creation and the final
awaited owner check. Closing the service refuses held captures and future calls.
Eleven new API tests plus the renderer/collector/reader/link and old exporter/API
cohort pass 110 Node checks. Production still uses the old API; actual main-entry
and browser acceptance belongs in an explicit isolated union on current primary.

1. Capture the original owner lease, actual employee generation and station before
   lazy dependencies; preserve the current request's private-output binding.
2. Collect existing bounded private families and shipment metadata without a full
   financial clone or a lifetime sale-ID set. Bind exact logical source bytes and
   independent original head/current-family checks.
3. The unused renderer emits all existing CSVs in their original order. Sale/refund files use UUID
   order; invoice payment/refund and several till files use original insertion
   order. Preserve invoice opening/closing balances, prior-period reference
   receipts, installment tax, refund pennies and both zero-difference controls.
4. Preserve whole ZIP contents, file/source hashes, column definitions, notes,
   review snapshot and the existing 32 MiB output cap. Use bounded minimal invoice
   counters, caches/ID metadata and CSV chunks, not arrays of financial originals.
5. Check complete ZIP parity and delayed employee/owner/station changes before
   changing the active source collector, preview or reviewed download path.

The fingerprint checkpoint has eight focused tests. Genuine canonical fixtures
include saved receipts, refunds, cash drawer/count records, invoice reserve/void,
counted delivery and retirement. Separate synthetic encoding-only adapters prove
all-map ordering and the byte-cap refusal; those are explicitly not journal or
cold-activation acceptance. No live account, hardware or real business store is
used. Broader cohort and browser regression evidence are recorded separately.
