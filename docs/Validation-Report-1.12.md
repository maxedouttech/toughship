# ShipSimple 1.12 validation

Windows app **1.12.0** and Carrier Helper **0.7.0** add parallel website quote comparison. Up to four separately authorized carrier documents can send estimates for the same customer draft. The browser retains the existing website logins. No new API account or persistent carrier-site permission is added.

## Completed automated checks

The consolidated Node suite passed **501/501 tests**, with no failures, skips or cancellations. New coverage includes 23 backend comparison/upgrade scenarios and 16 helper concurrency scenarios. Tests exercise four independently ordered captures, unequal boxes, exact lease/capture acknowledgements, carrier-specific malformed proof and replacement, watchdogs and expiry, protocol downgrade rejection, document/port binding, session and CSRF checks, and stopping all sources for a new customer or payment protection. The retained complete Node log is `output/comparison-node-tests.log`.

Actual extension popup browser checks passed **84/84 assertions**: 62 parallel-comparison checks and 22 existing whole-shipment/per-box popup checks. They include all four carrier identities, two and four connected tabs, independent stop, refusing a box-only downgrade that would stop sibling comparisons, truthful restored checkbox states, and pending UPS/USPS account-screen acceptance. Separate reader fixtures and previous live acceptance are recorded in the 1.11 report; those prior checks are not claimed as a new live four-account trial.

Application browser checks passed **326/326 assertions**: 81 parallel comparison/manual-overview checks on the updated backend, 133 existing all-carrier price checks, 81 DHL price regression checks and 31 existing automatic box-copy checks. They cover four interleaved prices, unequal boxes, independent expiry and malformed proof, service choices, delayed acknowledgements during manual edits, payment holds, reset, and full markup/packing totals. The reviewed USPS fallback exercises the application's real helper review workflow for two separate box costs before comparing their combined customer total. A typed multi-box total stays unusable until every-box confirmation. Desktop/mobile screenshots were independently reviewed. The logs are retained under `output/playwright/*-1.12.log`.

An older open counter page cannot enable parallel copying after a server upgrade. The new counter explicitly registers comparison readiness for its current draft, the server rejects comparison starts without it, and the helper checks it before disturbing any existing source or injecting a reader. Retrying an old draft's registration cannot change its readiness. Staff are told to reload the counter tab. This prevents an old single-source page from importing multiple carriers' box measurements.

## Quote and payment behavior

Every comparison quote must match the current ShipSimple countries, cities, ZIP/postal codes, shipping date, declared goods value, supported options, delivery type where required and every box's packed weight and outside dimensions. Comparison leaves the local boxes unchanged. A carrier cannot overwrite another carrier's details or usable quote. Missing proof clears only the affected automatic price. Manual service/price overrides stop that carrier; local shipment changes, reset, local disconnection and payment protection stop all sources.

Each carrier displays compact service choices with customer prices and one selected-service breakdown. The raw carrier total covers all boxes, the saved **20% markup** is calculated once in cents, and packing and any handling fee are added once. No first-box multiplication is used. A carrier that prices packages separately retains the reviewed per-box helper workflow; all boxes require a reviewed cost for the same service and price type before combining.

Reviewed combined prices and valid confirmed manual entries also appear in the same overview, marked **Reviewed / entered price**. They do not imply an automatic connection. They must be fresh, match the current shipment and confirm every box before appearing as usable totals. A manual/reviewed import stops only that carrier's automatic source so later captures or packing refreshes cannot overwrite the checked entry.

The comparison does not sign in, create carrier rows, request quotes, submit forms, select a carrier for the customer, buy postage or print. Staff authorize each carrier tab once, complete its form and use the carrier's own quote action. Staff still select the desired quote and confirm payment in Silver before guided purchasing. Physical labels and any international documents must still be checked.

## Real carrier and device acceptance boundaries

The prior English DHL guest Quick Quote accepted **$104.73** cost, **$20.95** markup and **$125.68** customer price. Prior English FedEx guest acceptance used two unequal boxes, copied seven services and selected **$52.29** FedEx Ground cost with **$10.46** markup and **$62.75** customer price. See the 1.10 and 1.11 reports for their exact conditions. These were guest screens, not signed-in business-account discount checks.

UPS and USPS signed-in screens have **not** been accepted live. The inspected UPS public estimator lacks required visible proof, and USPS requires sign-in. An unsupported page must remain waiting or use checked manual/reviewed separate-box entry. Defined offline fixtures establish transport and comparison behavior; they do not certify all four current carrier business websites. The owner chose to test those business logins later.

No automated check buys a real label, takes a Silver payment or proves physical Zebra ZD421 printing. Signed-in account prices, the store's end-to-end label purchases, Silver reconciliation and physical **4 × 6 inch** labels/barcodes remain store acceptance checks.
