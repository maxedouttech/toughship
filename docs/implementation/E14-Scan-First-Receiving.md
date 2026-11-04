# E14 — Searchable stock orders and reviewed case receiving

The isolated development baseline was primary `7e2d840`. Its delta is integrated in the 2.39.0 candidate; the current validation report records combined release acceptance. No production store, live account or physical device was used in the tests.

Keep Stock & orders as the single workflow. Add product scan/typeahead, bounded order/supplier search pages, owner-managed preferred supplier/SKU references, and original receiving receipt lookup. Preserve existing purchasing journals and the canonical register inventory ledger; do not introduce POS sales or a second stock-posting controller.

Quantity evidence is versioned and optional. Existing `quantity` always retains its legacy meaning of usable individual units. In the new UI staff count **all** cases/loose units that arrived and separately count damaged individual units. Server calculation: `arrived = cases × approved units per case + loose units`, `usable = arrived − damaged`. Ten 12-unit cases with no damage add 120 units; two damaged units in those cases add 118. The visible summary says “120 arrived · 2 damaged · 118 added.” Total arrived must fit the outstanding order.

Case mode consumes only an already-approved E06 alias for that exact stable product. The backend rechecks code, alias identity and resolution fingerprint before the initial canonical order/count save; receiving never authors a multiplier. Once a counted receipt is saved, recovery uses that receipt's original canonical individual-unit quantities and evidence, even if a code is later stopped. Old receipts and their fingerprints are never reinterpreted.

Use the existing partial/damaged receiving protocol and its immutable register receipt. On an interrupted reply offer Check saved delivery: a posted original is shown, a pending original can explicitly finish, and a missing original can retry only the identical retained request. A restored screen never submits a count or restores consent. Scanner Enter is limited to product selection and cannot post stock.

Preferred supplier references use stable item/supplier IDs, owner approval, current-record CAS and the existing protected purchasing audit/request history. They contain reference text, never price/tax/scan authority. Suggestions may initialize an empty draft visibly; they never overwrite an existing supplier or send a purchase order.

Coordinate R07's independent receiving-only capability and recursive cost stripping. Filter eligible orders before generating counts/pages. New receipt/search projections expose opaque approved IDs and safe quantities, not costs, derived cost totals or hashes encoding guessable costs. Do not silently change legacy supervisor/cashier permissions; owner controls remain owner controls. Preserve R07's request-entry actor binding and final protected-save authorization hooks during merge.

Verification used synthetic protected records and browser station runtimes only: old-order search beyond 150, approved 10 × 12 conversion, damage subtraction, stale alias rejection, supplier preference CAS, employee/capability change, lost-reply receipt recovery and unchanged canonical stock after exact retries. No test marks equipment or live accounts commissioned.


## Verified candidate

The final focused Node cohort passed **105/105** tests. This includes the existing purchasing/register/stocktake/identifier/permission contracts, ten new E14 quantity/search/source/CSV tests, and a new encrypted cross-cipher backup recovery case. The original canonical financial and inventory receipt formats remain unchanged when optional E14 fields are absent.

The protected actual-app E14 browser passed **27/27** checks. Its 201 suppliers/orders exceed the old first-150 boundary. It scans ten approved 12-unit cases, subtracts two damaged individual units, leaves unrelated not-arrived rows blank, and confirms exactly 118 units were added. A lost reply, browser reload and subsequently stopped case code recover the same original receipt once. A receiving-only employee sees no supplier costs, approval controls or cost-derived source hashes; another synthetic station reads the same canonical count.

A controlled response is held only after its original owner draft commits. An independently confirmed sign-out masks the busy private form immediately. The receiving-only replacement signs in before the reply is released; that old callback cannot repaint or unlock the replacement view. Ordinary UI lock/switch controls continue waiting while a save is pending. Safe typed fields and original receipt pointers remain available for reviewed recovery. A refused receiving response is checked against its original saved receipt before offering a fresh count.

The existing memory-only inventory/staff/mailbox browser passed 57 main plus 3 controlled checks, and the memory-only stock/report/export browser passed 23 checks with updated all-arrived wording and controls. They supplement the independently isolated encrypted E14 browser, rather than replacing its protected-file evidence.

`verifyBrowserSummary(..., {verifyTests:false})` accepted the final E14 summary against its frozen isolated executable source. It confirmed the independent owned temporary-root identity, encrypted disk fixture, stable source digests, closed browser/port and removal of the original temporary root. E14-owned text passed strict UTF-8 decoding. The whole-tree text check also found an unrelated inherited E05 test apostrophe; primary has already corrected that file and should retain its correction on merge.

No physical scanner, scale, drawer, printer, carrier, supplier transmission, card terminal or real store was used. The two browser station contexts share one canonical protected API queue; they do not claim paired TLS transport or physical commissioning. Primary integration/full release verification and a short actual novice-operator receiving trial remain separate acceptance steps.
