# ShipSimple 2.4 software validation

The final combined suite passed **1165/1165 Node tests** using the signed bundled Node v24.22.1 runtime. The release also passed **144/144 browser assertions**: 137 actual-main application assertions and seven controlled late-response checks of the actual report UI. These totals do not add replay runs or the previous release's 455 browser assertions.

All financial, carrier and print actions used isolated synthetic sources, memory stores or temporary protected test directories. No real customer transaction, live carrier account, SMTP delivery or physical printer action occurred.

## Current browser evidence

| Flow | Assertions | Evidence under output/ |
| --- | ---: | --- |
| Original-record customer/tracking/date search and canonical shipping overview | 41 | phase24-history-report-browser-result.json |
| Late responses, date changes, closing/reopening and owner lock | 7 | phase24-ui-races-browser-result.json |
| Domestic unequal boxes, exact markup/packing, real Register gate and original label/tracking association | 14 | phase24-domestic-browser-result.json |
| Carrier/speed filtering and sorting without new purchases | 7 | phase24-rate-filters-browser-result.json |
| International unequal contents, invalidated prices, paid labels and per-box documents | 16 | phase24-international-browser-result.json |
| Owner box-charge mapping, repeated/changed scans, manual extras and narrow larger display | 37 | box-packing-browser-result.json |
| Shelf-label preview pixel identity, deliberate print, lookup/current custody and privacy | 22 | package-shelf-labels-browser-result.json |
| **Total** | **144** | |

The complete Node evidence is `output/final-2.4-node-tests-bundled.log`. `output/validation-2.4-software.json` records counts, evidence paths and final production-source hashes. Archive identity, signature, allowlisted contents, source parity and installed-data preservation are checked separately after packaging.

## Independent findings repaired and rechecked

- An unchanged cached original can now still show an incomplete index update. Its snapshot fingerprint changes with the warning, and the cost report excludes its unresolved comparison. Cold and warm protected-file write-failure tests preserve original bytes and verify reconciliation.
- A refund committed during the final awaited shipment read invalidates the financial response. A final synchronous Register check also protects CSV export. Zero-price packing with an unknown original cost remains unknown.
- Opening an empty history search pages metadata first and decrypts only visible originals. A 10,065-entry fixture reads 25 originals per page; a protected-cipher probe verifies five selected reads and cached reuse. Contact searches remain bounded and use original protected sources. Legacy summaries retain their previous identity privacy; enhanced search returns names without phone/email/street details.
- Saved print attempts are cloned before durable commit. A real protected-file restart retains the queued result and Windows job reference instead of incorrectly reverting to printing.
- Shelf, designer, imported, handling and tracked-label paths check current authorization, relevant original/payment, restore/hold state and printer configuration at the final print boundary. Driver DPI drift is refused before submitting a Windows queue job. A late response after an accepted queue operation preserves the original result and does not automatically repeat.

Independent reprobes and peer checks are recorded in `history-independent-cache-review.json`, `overview-independent-race-review.json`, `overview-independent-free-packing-review.json`, `final-financial-boundary-tests.log`, `print-boundary-owned-tests.log` and `package-shelf-labels-validation.json` under output/. They are supplemental evidence, already covered where applicable by the combined test count.

## Acceptance still required

Software verification establishes the bounded local behavior described in the [feature guide](Counter-Features-2.4.md). It does not establish carrier resale/account eligibility, negotiated prices, actual postage/refund settlement, card-terminal operation, SMTP delivery, physical label scanning/output, scale integration or store-PC performance. Unsupported paths remain explicit in the [coverage inventory](PostalPoint-Feature-Coverage.md). Preserve local backups and complete the store's real account and hardware checks before customer use.
