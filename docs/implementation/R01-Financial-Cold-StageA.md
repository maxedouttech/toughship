# R01 financial history: Stage A reader conversion

Status: in progress. This checkpoint introduces no cold activation, v4 record,
deletion, new event type, higher limit, automatic purchase or production update.
The existing v1-v3 journals, projection hashes and financial writes remain the
authoritative format. The 64 MiB derived-state limit is still enforced.

## Reader boundary

`openFinancialReader(register, {session, permission, authorizeNow})` opens one
immutable source head. Native stores retain their private immutable-by-replacement
state reference; opening a reader does not clone a second complete projection.

* `get(map,id)` returns one undecorated original JSON record or null.
* `scan(map,{pageSize,pageBytes,predicate})` returns async pages, at most 500 rows
  and 2 MiB. A larger individual original is refused explicitly, never truncated.
* `working()` returns only current register settings and catalog.
* `has(map)` distinguishes a legacy absent optional family from an introduced
  empty family. Missing is not a measured zero for lifecycle reporting.
* `checkAccess()` checks original staff generation, station and owner lease.
  Checks run before and after asynchronous source work and iterator cleanup.
* `checkCurrent()` also requires the original financial head, for reviews such as
  a stock count that must not save against concurrent movements.
* Current-projection request matches, cumulative refund cents/quantities, and sorted stock
  movement UUID pages are explicit reader operations. Returned originals do not
  gain provenance fields that would change financial or source fingerprints.
* Ordered creation-date pages and exact UUID relations are explicit source
  capabilities. Current-shift and closure lookups require supported original
  indexes; a missing capability fails closed. Legacy adapters sort only original
  IDs and retain the existing tie order, without copying full financial bodies.

Legacy adapters are explicit and limited to the existing complete v1-v3 state.
An engine advertising `financialColdStateAvailable:true` cannot fall back to
`.read()` or legacy point getters. There is no Proxy or full cold materializer.
The future cold source must supply a sorted movement-ID index and validated
original point/scan adapters; collecting all financial records is not allowed.
Request matches include immutable consumed-approval evidence and are explicitly
marked `complete:false,coverage:'current_projection'`. The v3 projection cannot
resolve a nonfinancial cart result pruned from its recent request window; a
missing match is not permission to repeat an action. Stage B still needs the
authenticated original-event UUID/result index before using this as a permanent
retry or reservation proof.

## Converted consumers in this checkpoint

| Consumer | Original-resolution behavior |
| --- | --- |
| Purchasing recovery | Await exact immutable inventory receipt before deciding whether the original stock request must run; preserve original employee across all awaits and private settlement. |
| Stock count | Await exact sorted movement UUID proof; produce the exact old SHA-256 JSON digest, including sale/refund ABA movements. Keep private-store mutators synchronous and verify the captured financial head before saving a count. |
| Stock posting recovery | Await the original immutable posting receipt, retain the original request UUID, and never automatically reissue a missing posting. |
| Inventory / extra-barcode imports | Await exact original request receipt, preserve current review fingerprints and original source draft, retain fresh owner/employee identity. No automatic commit after recovery. |
| Completed private imports | Load immutable original receipt before the synchronous private completion check, and match the actual corrected cells/editor and original pending request. |
| Carrier invoice review | Fetch only matching original sales via point reads; preserve exact paid shipping subtotals and package links. |
| Source payment proof helpers | Keep exact frozen source-tax/subtotal/gross and original refund allocations. Storage/access failures never mean unpaid. Duplicate saved payments force review. |
| Receipt / saved-sale search API | Bounded original sale views and refund pages, with exact cumulative per-line quantities/tax/cents and captured-head cursor. Original refund-request lookup recovers an accepted/lost reply outside the visible page without another refund POST. Printed receipt totals and refund entry use the complete summary. Ordinary short-history DTOs remain unchanged. |
| Cash drawer reads | Stream original sales, refunds and movements into the selected shifts’ exact totals. Keep each register’s current shift, starting cash and closure separate. Cash movement history uses head-bound pages and an exact original request lookup; an accepted/lost response never depends on the first visible page. |
| Register summary report | Fold every original selected-date monetary record into complete integer totals. Only source record samples are bounded; explicit coverage counts never substitute for totals. Source receipt/cash drawer views provide individual history. Original staff generation and owner lease are checked before rendering and before creating a local export Blob. |

Distinct async `validate*LinksReader({...existingInputs,registerReader})` adapters
now cover purchasing, stocktake, private completed drafts, return charges, carrier
invoices and original approval-employee links. Existing pure v3 validators remain
unchanged. The reader adapters assume their source already validated each original
canonical financial record; they do not substitute for journal replay/validation.
They check only bounded private family data plus streamed or point financial
originals and recheck access before returning.

## Stage A still to close before activation design

| Remaining consumer | Required conversion / invariant |
| --- | --- |
| Remaining register internal reads | Replace paid-cart/payment-return and internal synchronous sale/report projections before activation; API receipt/search conversion does not make those internal paths cold-safe. |
| Register internal totals / settlements | The read-only cash drawer and summary-report APIs are converted. Internal synchronous `publicState`, financial write totals and settlement projections still need conversion before activation; closed till data must never become a live drawer. |
| Accounting / shipping reports | Retail reports now use the bounded reader described below. Accounting and shipping still need bounded aggregation and point source closures; current head/fingerprint checks; no full-cold source materialization or invented historical retail cost. |
| Purchases, manual continuation, forwarding, closeout | Async preparation with synchronous trusted final guards under the same original store/authority. Missing or unreadable originals cannot authorize payment/label replay. |
| Account / mail / notification validators | Reserved for the collaborating backend agent after private UI race fixes. Preserve original invoice/tax/payment/forwarding/notification source identities. |
| Canonical financial graph validator | Async point/stream sale/cart/refund/stock/fulfillment/till/approval closure with original body/hash verification. Keep pure v3 validator and original UUID reservations. |
| Portable / backup / continuity union | Select and validate the same committed source prefix, original financial and private-family links, independent-key recovery and signed continuity. Keep prepared/orphan files excluded. |
| Optional E20 tag-batch family | On integration, retain stable current/retired item anchors and device-local queue binding IDs; do not guess schema availability or current measurements in an older source union. |

## Retail report reader

`retail-report-reader.mjs` now serves the existing retail report API. The pure v3
builder remains as an independent compatibility oracle. All ten report types,
date/register/item/low-stock filters, current and retired catalog views, historical
item names, original refund pennies, JSON row order and capture fingerprints keep
their existing meaning. Current costs and historical profit remain unreported.

The first pass streams original sales/refunds into derived counters. Distinct
receipt counts are deduplicated within each original record, rather than retaining
global sets of financial IDs. Original receipt points, current/retired item points
and historical item-reference points use separate bounded LRU caches (64 entries
and 2 MiB each). Derived groups are capped at 20,000 / 8 MiB and register metadata
at 64 KiB. The calendar cache retains 512 entries. A supported view that exceeds
those bounds asks for fewer dates, one register or one item; no original records
or totals are silently truncated.

Detail/refund/movement rows use a second explicit ordered-index pass; stock uses
the ordered catalog-reference index. Two ordered event streams are merged without
collecting their financial bodies. The original capture JSON is hashed a row at
a time. Only the requested page is retained (at most 500 rows / 2 MiB). CSV rows
use the same formatter in bounded chunks, preserving the existing 32 MiB export
budget, BOM, quoting, formula neutralization and leading-zero barcodes.

Canonical cumulative refund and financial graph validation remains the original
source's responsibility. The reducer checks individual record/line money and
named source links, but does not recreate a global refund projection to revalidate
an already validated journal. A future cold adapter must first satisfy the full
canonical graph/authenticated-index closure; this conversion alone cannot enable
it. Original employee generation, station, owner lease and current head are checked
across awaited source reads and before returning rows or CSV. No write, external
purchase retry, schema migration or cold activation is introduced.

Verification includes genuine canonical activity across two stations, check/cash
payments, discounts, fractional tax, partial refunds, rename/inactive/retirement
and historical-only item cases. A larger case uses 260 actual paid sales and 260
actual refunds (520 matching detail rows), while a three-row result page has the
same complete capture hash and CSV as the v3 oracle. This is report-conversion
evidence, not the later 100,000-event financial lifecycle acceptance workload.

The retail checkpoint passes 291 focused/related Node tests and 36 full-app Chrome
checks, including three controlled existing receipt/drawer/export recovery cases.
The browser additionally checks 127 genuine item-history rows across two pages,
complete integer totals, the exact v3 capture fingerprint, raw intercepted CSV
bytes including the BOM, current stock and movement attribution. Download clicks
are intercepted; no physical file download or printing is asserted. All business
fixtures in that browser run are memory-only; source hashes stay fixed and the
owned browser/allocated loopback port are closed. The separate corrected report
sign-in UI checkpoint has its own 41 Node and 16 browser / five-race evidence;
those overlapping tests are not added to the 291 as new unique coverage.

## Later stages remain separately gated

Stage B must authenticate a canonical lifecycle descriptor/event and deterministic
derived locator/index root, then actually remove eligible closed projection bodies
without removing original journal history. It must reserve a monotonic sale
ordinal: the existing receipt-number suffix currently uses the full sales count.
No suffix may be reused after a body is cold. Original sale tax, quantity, actor,
cost-unknown semantics, refunds and original UUID results remain unchanged.

Stage C needs owner-approved maintenance under the original queue, exact roots,
staff/owner/station proof and a commissioned durable authority/no-promotion barrier
on managed continuity. An absent provider must fail closed, not bypass R04.

The acceptance workload must include genuine mixed financial activity that fits
the unchanged event, hot-state, compressed/opened history and portable budgets;
100,000 maximum-size paid shipments are not promised to fit those byte limits.
Worst-size refusal tests are separate from capacity success tests. No customer
history, used approval, permanent code ownership, invoice reservation, original
stock movement or source-payment fence may be silently removed.

## Verification notes

The report source adapter now declares timestamp orders (`createdAt` or `at`,
ascending/descending, optionally followed by ascending original UUID), a current
and retired catalog-reference index, and a latest-original-sale-line item index.
The reader checks order, identity, source and page bounds. Existing equal-time
drawer ordering remains stable when no UUID tie order is requested. A future
cold adapter must provide the indexes; there is no reader fallback that collects
and sorts its full records. The v3 adapter sorts only IDs over its existing private
projection. The catalog view derives the same retired balance fields as before;
point reads of immutable financial records remain undecorated originals.

The ordered/index checkpoint passes 42 focused reader, proof, query and actual
catalog-retirement tests. This checkpoint changes neither canonical writes nor
the active report API, financial budgets or storage format.

Synthetic tests use in-memory business state or guarded disposable protected OS
temporary directories from the existing domain suites. They do not touch actual
AppData, installed runtime stores, local counter ports, live accounts, printers,
scales or cash drawers. Physical disk custody, logged-out store boot, witness
partition behavior and real-store printing are separate acceptance work.
