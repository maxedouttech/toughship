# A07: recorded catalog-cost foundation

## Scope of this checkpoint

This checkpoint contains an unused pure module and isolated tests. It changes no
register writer, map list, journal/event schema, portable-backup format, API,
receipt, report or UI. Current retail reports continue to say
`costBasis: 'not_reported'`. No historical financial record is updated.

The implemented functions can snapshot a trusted new sale or invoice-stock
reservation, validate its exact original source, read existing evidence, and
calculate a refund's original cost share. They are internal server helpers,
without a public endpoint or authorization bypass. A future writer must call
the constructor only in the same protected transaction that creates its original
financial record; a reader cannot prove a past cost using today's catalog.

The intended owner wording is **Recorded catalog cost estimate**. The source is
the owner-approved `unitCostCents` in that transaction's catalog revision. It is
not a received lot allocation, inventory valuation, landed COGS, accounting
profit, actual carrier bill, labor calculation or supplier payment.

## Exact evidence

The strict record uses `format: shipsimple-recorded-catalog-cost-v1`, a new
evidence UUID, `kind: sale | invoice_reservation`, original `sourceId`, SHA-256 of
the exact original canonical source, original creation time, catalog revision,
and ordered line evidence. The evidence UUID differs from the source UUID. A
future writer must also reserve/check that UUID in the ledger's original global
ID namespace; association with a sale is not permission to reuse its record ID.

Each line retains its original line ID (grouped item ID for a reservation), its
original line hash, item reference when applicable, and quantity. Its cost is
one of:

- `known`, with `basis: catalog_estimate`, integer `unitCostCents` and exact
  multiplied `totalCostCents`. An explicitly entered zero is known zero.
- `unknown`, with a reason and **no numeric cost fields**. Reasons distinguish
  missing catalog cost, missing/disabled catalog item, unsupported service or
  postage source, and deferred invoice-payment recognition.

The constructor handles ordinary products, packing products and existing
packing-stock references. It does not infer service/labor or carrier costs.
The original sale category also constrains source validation: a catalog service
retaining an item ID cannot acquire a known merchandise-cost claim by replacing
only its evidence or supplying a later catalog with a different category.
Catalog aliases and case barcodes do not change cost units: the canonical sale's
quantity is already individual units.

The strict limits are 100 lines, 1,000,000 units per line, 100,000,000 cents per
catalog unit, 500 current catalog items, 128 KiB per evidence record and 2 MiB per
canonical source input. Cost multiplication uses integer arithmetic, and all
returned numeric cents are safe integers. Aggregate reporting still needs its
own checked sums; a low selling price does not impose an invented lower bound on
the owner's recorded cost.

`readRecordedCostEvidence` accepts only `kind`, original `source` and `evidence`.
It deliberately accepts no current catalog. Missing original evidence returns
`recorded: false`, with `legacy_record_has_no_cost_evidence`. An old receipt can
never become known from a newer catalog or a newly entered zero. Evidence is
copied on read and source mismatches fail rather than falling back.

## Invoices and returns

Invoice-stock reservation evidence freezes its grouped original merchandise
quantity and the catalog estimate once at issue. Existing payment lines are
installments against a service-charge source. They stay explicitly unknown with
`invoice_recognition_deferred`; the helper never attaches the full reserved cost
to each installment. Recognition/allocation across invoice lines, installments,
voids and credit adjustments requires a separately approved policy and exact
original source links before a margin report can use those amounts.

Refund allocation uses the difference of cumulative integer rounded shares of
the original recorded total. Partial refunds cannot allocate more units than
the original sale, and the complete sequence conserves its last penny. The
fractional-share helper supports this invariant without assuming that a later
allocation policy will always yield equal whole-cent units. For the initial
catalog basis, integer unit cost times units normally gives equal whole-cent
shares.

`recordedRefundCost` requires the **final canonical refund result's** literal
`restocked` flag. Actual restock credits that allocated original cost; damaged or
not-restocked returns credit zero and retain the original cost. Unknown original
cost remains unknown for either disposition. This helper does not change refund
revenue, tax, quantities, catalog costs or stock. It is not authorization to trust
the UI's requested `restock` flag.

## Separate activation gate

The parent-approved staged direction is optional immutable canonical families
`saleCostEvidence`, `refundCostEvidence` and `invoiceCostEvidence`, not activated
here. Every evidence record needs its own original UUID, exact source ID/hash,
and immutable source-to-evidence uniqueness proof. Sale/refund/reservation and
its evidence must commit in one existing protected event. Lost response recovery
uses the original financial request/receipt and never emits a new cost record or
repeats payment, stock or refund actions.

Before that activation the implementation must unite:

- Register map enums, optional legacy absence, strict model/event replay and
  immutable-update checks. Old receipt hashes and old event JSON remain exact.
  New-source eligibility must be provable from its original transaction (an
  explicit private reference/activation marker plus same-event source proof),
  so removing evidence cannot silently relabel a newer source as legacy unknown,
  and attaching evidence later cannot backfill an older source.
- R01 original ID/request indexes, cold reader families and closure pins, measured
  map/record/byte budgets under the existing 64 MiB hot-state ceiling. No count or
  event-size limit is raised to hide the extra evidence cost.
- Exact source links for original sales, refund prefixes, canonical restock
  movements, invoice reservation/release and retired item anchors. Canonical
  refund evidence must bind the original sale-cost record/hash and the actual
  original cumulative refund prefix, not a caller-provided returned count.
  The grouped invoice-reservation record omits catalog category and cost; its
  known claim therefore also needs the protected original transaction/catalog
  proof before activation, without consulting a later catalog.
- Existing register-family backups, archive/checkpoint replay, continuity and
  restore validation, including fail-closed missing/corrupt evidence when a new
  original explicitly requires it. Missing **legacy** evidence remains unknown.
- Fresh `cost_view` plus any existing owner requirement for every private read,
  export and callback. A Bookkeeper without that capability cannot obtain these
  families. Ordinary cashier/receiving/public receipt paths keep their current
  DTOs. Today `receipt(sale)` spreads the full saved sale and refund; therefore
  inline cost fields on those public records would leak and are prohibited.
- Owner-visible estimate-basis wording and an explicit review of unsupported or
  unknown coverage before any qualified estimated-margin output. No unqualified
  profit total or current-catalog backfill is allowed.

## Evidence at this checkpoint

Synthetic actual register fixtures cover known zero versus missing, catalog
edits, discounted sales, sold-out item retirement, two station identities sharing
stock, invoice reservation with later cost edits and repeated installments,
canonical restocked versus damaged partial refunds, unchanged legacy receipts,
source-hash mismatch and ordered line binding. Pure tests cover fractional penny
conservation, invalid amounts/types/unknown keys, unsupported sources and copied
serialized evidence. Existing receipt/report checks demonstrate that this unused
foundation neither writes new maps nor exposes cost fields.

These are software/model proofs only. This checkpoint does not claim portable
cost-family backup activation, cost permissions on a new endpoint, physical
store acceptance, a valuation policy or accounting approval.
