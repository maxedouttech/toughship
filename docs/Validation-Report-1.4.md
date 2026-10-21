# ShipSimple 1.4 / Carrier Helper 0.2 validation — October 21, 2026

The multi-box browser helper is ready for owner review. It uses the store's existing carrier website logins and does not require carrier API accounts. Live signed-in website acceptance remains separate: the owner chose to perform the USPS trial later. No real postage, Silver payment or physical print occurred during development.

## Verified software behavior

- **252 automated tests passed**, with no failed or skipped tests. This retains the existing carrier purchase, exact-cent pricing, local storage, reporting and printer-recovery suite and adds helper group normalization, privacy, scope/sequence binding, complete coverage, matching services/price bases, exact totals, replacement invalidation, expiry, reset and malformed-price checks.
- **113 focused browser checks passed:** 37 DOM checks, 22 extension-popup checks, 29 stale-response/recovery checks, 23 full counter-to-helper-API checks and two unpacked-extension loading/access checks. Layout checks include 320, 390, 768 and 1440 pixels. The DOM checks produced zero form submissions.
- The actual unpacked MV3 worker loads as **0.2.0** in an isolated Chromium profile. Permissions remain `activeTab` and `scripting`, with only the exact local counter host permission. No cookie, password, background carrier-network or additional host access was added.
- The full browser-to-API flow uses an in-memory counter with **zero configured carrier credentials**. Two unequal boxes retain their weights and dimensions. One reviewed box cannot become an importable shipment price; mixed account/retail components cannot combine. Costs of $12.34 and $20.01 combine to $32.35, with one 20% markup producing $38.82. Replacing a reviewed component clears the old imported total. No shipping job, purchase or Windows print is created by the helper.

## Supported helper behavior

Up to 20 boxes can be prepared for one sender, recipient and ship date. **All boxes together** requires existing, visible, clearly numbered carrier rows matching the entire shipment. Every selected weight and dimension must have supported US units. Preflight rejects missing, extra, conflicting or ambiguous rows before changing the form. The helper never creates rows.

**Box N of N (quote separately)** fills only a single visible package form using that selected box's actual weight and size. Read is bound to the carrier, browser tab, prepared snapshot and chosen box. Reopening the popup retains its last successfully filled selection while the worker stays active. Changing selection or restarting the worker requires Fill again.

Group totals require a named service, explicit USD, matching visible package count and whole-shipment wording. Per-box costs, contradictory counts, mixed currencies, multiple differing prices, negative/signed/accounting amounts and hidden price elements are rejected. Individual box quotes remain separately reviewed; only the same service and account/retail price basis across every box can produce a sum. A separate all-box confirmation imports it. Independently quoted prices are not represented as a carrier multi-piece discount.

Replacing a box price changes the combined quote identity and invalidates an already imported old total. All helper imports retain their original expiry, including lost-response recovery. Late requests cannot revive expired controls or import under changed shipment details. **Start fresh helper quotes** clears captured prices even when dimensions are unchanged. Captures expire after ten minutes; the queue is bounded to 80 captures per prepared shipment.

## Distribution and reproduction

The Windows 1.4 package includes helper 0.2, its install/update guide, the local app, staff quick start, carrier notes, official signed Node runtime and SHA-256 file manifest. QA fixtures, isolated browser profiles, credentials and customer journals are excluded.

Run `npm test` for the automated suite. Focused browser scripts are `tests/helper-extension-multi-browser.js`, `helper-popup-browser.js`, `helper-review-race-browser.js`, `helper-multi-browser.js` and `helper-extension-load-browser.js`, using the isolated fixture servers. Evidence is under `output/`, including `helper-multi-node-tests.log`, `helper-multi-browser.log`, `helper-extension-load-checks.log`, and `playwright/helper-*.log`, `helper-extension-multi-browser.txt` and screenshots.

## Remaining account and device acceptance

The generic supported patterns cover DHL Express, FedEx, UPS and USPS; the software fixtures do not prove each carrier's current signed-in website layout works. Pages hiding required measurements, unsupported widgets/frames, unnumbered groups or unclear currency/totals remain manual. The helper cannot prove that a carrier recalculated results after form edits; staff must request and check a fresh quote. The signed-in USPS account trial is deferred at the owner's request.

Staff buy and print through the carrier website after confirming Silver payment, then record completion with the one Silver ticket and each box's tracking number. The helper does not sign in, submit quote forms, purchase, print or retrieve labels. Direct API operations remain optional and require approved access. Physical Zebra ZD421 output and live carrier/account price parity remain unverified until the store completes its acceptance checks.
