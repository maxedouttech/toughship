# E07: match inventory export columns

Integrated in version 2.38.0. Automated acceptance used isolated synthetic stores; no live store, account or hardware was used.

## Counter flow

Items & stock → Import & organize → Import inventory accepts the original ShipSimple template directly. A CSV from another retailer opens Match your columns. The operator chooses the item-name, barcode and selling-price columns, sees sample rows, and explicitly selects dollar amounts, formatted USD amounts or whole cents. Optional private costs and individual-unit stock counts use their own reviewed choices. Barcode strings keep their starting zeros; the mapper never converts them through a number.

The item-type choice uses existing store tax rules. Unknown columns, including tax rates, account balances, permissions and discounts, are visibly left out. The mapper cannot import those financial policies. Formula/scientific money, stock and barcode values stop with an actionable message. It cannot reconstruct digits already lost in the source spreadsheet.

Review matched items converts only the selected columns into the existing canonical inventory CSV. The existing preview/amend/remove, item/barcode identity rules, stock-history changes, current-catalog comparison and immutable import receipts remain authoritative. Items absent from the file stay saved. Nothing is imported while matching columns or saving reusable choices. A final item review is still required before saving inventory.

The matching screen uses existing theme tokens and inventory controls. Only its body scrolls; the title, Close and primary action stay visible on a1024px register. Reviews are in the page instead of occupying most of the fixed footer.

## Saved choices and private unfinished work

A reusable mapping contains only heading names, column indexes, formats and fixed item choices. It contains no uploaded item rows. Owner-only API routes bind the original employee, station and owner lease before a request body or later storage operation can await another sign-in. The protected settings update rechecks that binding after encryption and before replacement. Global revision CAS prevents another registerâ€™s choices from being silently overwritten. Stable request receipts recover accepted/lost replies without creating a second mapping. All saved choices, including choices for other heading sets, have a remove action; removing one keeps the current file and inventory.

Saved reusable choices allow up to20 mappings within64 KiB. Only100 recent nonfinancial mapping-change receipts are retained. An original request outside that window has an older exact revision and cannot reapply its operation. This bounded receipt window does not remove inventory, stock history, business receipts or unfinished files.

An unfinished matching session uses the existing private `inventory_import` draft with an optional bounded `migration` object. It retains the decoded original CSV, SHA-256 source-content hash, file name and exact choices. A pending mapping-save reference contains request/mapping IDs for lookup only. Review checkboxes, canonical preview IDs and actionable approvals are never saved. The source hash is verified by the backend; arbitrary extra fields are rejected. The original employee can explicitly resume on another register. Another employee cannot list or read its source rows. Locking clears visible controls; unacknowledged typing follows the existing private in-memory fallback.

After matching, the same stable draft is replaced with ordinary canonical source rows, and the existing saved-import receipt path handles uncertain outcomes. Neither a draft restore nor a saved mapping automatically imports products or stock.

## Limits and unsupported inputs

CSV UTF-8 only:384 KiB,500 item rows,50 columns,1,000 characters per cell,100 per heading and10,000 physical lines. Invalid UTF-8, duplicate/empty headings, malformed quoting and wrong cell counts stop before review. The resulting canonical CSV must still fit the existing384 KiB/500-row and working-catalog capacity limits. Split larger files; no truncation occurs.

Excel `.xlsx` is deliberately unsupported. The screen gives Save as → CSV UTF-8 instructions. There is no spreadsheet engine, formula evaluation or XLSX parser. Extra barcode/case/supplier identifiers remain the separate E06 import; stocktake posting remains E05. A migration count is an explicit current individual-unit value and still uses canonical stock history.

## Verification

-75 focused Node tests passed, including16 new mapper checks and existing inventory/import-draft/backup coverage.
- Native Windows CurrentUser-protected settings reopened the synthetic saved mappings correctly; files lived only in a validated disposable temporary directory.
- Source and reusable-choice validation, formula/numeric-code rejection, exact source hashing, protected reopen and portable-backup inspection passed.
- A delayed actual HTTP request could not adopt a later employee or owner lease. Losing authorization after encryption left the original protected settings bytes unchanged.
-25 actual strict-release three-register TLS browser checks passed: renamed columns, explicit money units, lost mapping reply, private employee switch, cross-register source recovery, approvals reset, canonical import, lost import reply, no duplicate items/stock, shared product readback and usable fixed layout.
- The unrelated unfinished cart was preserved, source hashes stayed unchanged during browser execution, the fixture recorded zero print spools, no outside requests were made, and all owned fixture ports closed.

No real carrier, card, scale, printer or drawer acceptance was performed.

## Integration

Preserve E06 `identifier_import` kind/result branches when merging `work-drafts-format.mjs`; E07 changes only ordinary inventory-import data. Preserve R12 volatile-draft fixes and E06 inventory entry points in `retail-inventory-ui.mjs`. Preserve E05 stocktake and other backup validators when adding the strict `inventoryMigrationMappings` settings validator. API owner request scopes and errors are unions with existing draft/backup/rescue/renewal/commissioning paths. Mapping GETs are exact passive reads and mapping saves notify `inventory-mappings`, not a false stock change. No register event schema or ordinary canonical CSV header changes are made by this delta.

## Follow-up: resume the same saved mapping

Private migration drafts may retain a validated `profileId` plus positive `profileRevision`. These identify saved column choices only; they grant no approval. Resume fetches fresh owner metadata and retains the selection only when that exact mapping revision and heading set still exist. Re-saving an unchanged resumed selection updates its original mapping rather than creating another entry.

If another register changed or removed that mapping, only the stale binding is cleared. The original file, typed name and column/format choices remain private and available. The screen explicitly offers Save as new column choices. It never recreates a deleted mapping or overwrites a newer revision during resume; financial/tax reviews remain unchecked. The existing global revision CAS still guards changes after metadata was read.

Follow-up proof:17 new mapper Node checks passed. The actual strict-release three-register TLS browser workflow passed29 checks, including resume→save with one original mapping, a remotely changed mapping that stays unchanged, and a deleted mapping that is not recreated. Source hashes and unrelated cart stayed unchanged; no print spools, outside requests or uncaught page errors; all fixture ports closed.
