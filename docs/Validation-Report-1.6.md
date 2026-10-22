# ShipSimple 1.6 / 1.6.1 validation — October 21, 2026

## Larger desktop layout and screen palette (1.6.1)

The counter uses up to 1880px of desktop width, with a 400px customer-price sidebar at 1920px. Form fields use 16px text, action buttons 15px, and labels/supporting text 14px; standard controls are 50px high. Soft blue-gray surfaces, slate text and navy actions replace the green/chartreuse screen palette. Carrier brand colors and warning/error meanings remain distinct. At 1100px and below, the form and price panel stack; phones use one carrier card per row.

The new stylesheet is entirely screen-only. A browser comparison with that stylesheet enabled/disabled in print media confirms identical receipt, price-panel and field geometry, colors and type. No printer was contacted.

Verification for 1.6.1: 313 Node tests, 88 shipping/packing browser checks, 36 layout/print checks at 320–1920px, and 13 static-preview checks passed. All 21 sampled interface styles match between rate methods at 320/390/768/1440px, including quote selection buttons. Seventeen sampled text/background combinations exceed 4.5:1 contrast (lowest 5.06:1). This is a targeted readability check, not a complete accessibility certification. Management, customer intake and history/checkout dialogs were reviewed for overflow. The following full-workflow and store-acceptance evidence remains the 1.6 baseline.

The counter has been reviewed and simplified for an operator with only one or two hours of computer experience. This release is ready for the owner's review. The store's existing carrier logins remain the normal workflow. No real carrier purchase, Silver payment/refund, physical print or production customer-record change was part of the tests below.

## What changed

- Plain instructions explain package entry, carrier prices, payment in Silver, buying/printing on the carrier site, and saving completion. The guide follows the selected workflow, including services that require website completion.
- Weight and dimension labels are visible. Price fields remain immediately editable. Continue to shipping prices validates and focuses the heading without launching a carrier website.
- Manager carrier connections, price breakdowns, extra copy/print actions and recovery controls are collapsed. A store with no API connections sees its existing-login workflow without a redundant rate-method choice. Packing remains optional.
- Helper directions use the extension's actual button names, explain the return to ShipSimple, and keep review of every box/account price. The helper does not submit carrier forms or buy postage.
- Payment review, label checks, international documents, saved receipts and the return to the counter have clearer action names. Manager and purchase/print-recovery safeguards remain in place.
- Today/Find use Add customer, Receive prepaid package, View package, Save progress and Print drop-off receipt. Find prominently offers Saved labels & receipts and explains the Silver-ticket search. Payment and physical-label confirmations cannot carry over to another status change.
- Backups use a separate backup password, explain first-time setup, and separate making a spare copy from restoring older records. A short staff guide is included in the Windows download.

## Automated and browser checks

The full Node suite passed: **313 tests, zero failures, cancellations or skips**. It covers exact-cent totals, storage, authentication, carrier adapters, multi-box parsing, duplicate-purchase protection, reports and backup/recovery safety.

The following **370 browser assertions** passed on isolated memory servers or explicit route/browser fixtures with no real carrier/printer access:

| Area | Assertions |
| --- | ---: |
| Full existing-login website shipment | 25 |
| Beginner guide, website fallback and Find/history handoff | 30 |
| Direct website price entry | 24 |
| Packing charges and packing-item management | 59 |
| Today, intake, drop-offs, claims, privacy and handoff | 53 |
| Backup setup, recovery controls and privacy | 30 |
| Helper multi-box forms, popup and stale-response races | 88 |
| Shipping checkout, international documents, history, manager setup and interrupted purchases/prints | 61 |

The website integration begins with a two-box customer intake, enters unequal weights/sizes, prepares the helper, reviews two captured box prices, chooses the combined service, copies the customer total, records the Silver ticket and two tracking numbers, saves one shipment, opens/prints a customer receipt and records physical handoff. A fresh customer clears the previous recipient, ticket, boxes, packing and intake selection.

The two carrier box costs are $12.34 and $20.01: $32.35 plus 20% is $38.82 shipping. A $3.50 box and two $2.00 padding charges add $7.50, giving **$46.32 before Silver tax**. The total is charged once. Customer receipt output excludes the $32.35 wholesale postage and internal packing costs; manager reporting retains the distinct recorded figures and Silver reference.

Connected shipping fixtures also exercise domestic and international review, paid confirmation, saved original labels, reprinting, customs-document acknowledgement, manager locking and delayed responses. Unknown purchase/print results block an automatic repeat purchase and require the appropriate saved-label or manager account check.

Responsive checks cover 320, 390, 768 and 1440 pixels. Desktop and mobile screens were reviewed. Customer receipts were rendered and visually reviewed as one-page letter (612 × 792 points) and 4 × 6 (288 × 432 points) PDFs for the two-box example. Browser printing was intercepted; no printer was contacted. Longer receipts may use more pages.

Evidence is under ignored `output/` and `output/playwright/`; test entrypoints are under `tests/`. The Windows package excludes fixtures, test records, profiles, source access credentials and development tools. The earlier [1.5 validation report](Validation-Report-1.5.md) retains baseline feature and Windows protected-storage/backup evidence; it is not a claim that every older check was repeated in 1.6.

## Store acceptance still needed

The owner deferred the signed-in USPS helper trial. Current signed-in pages and account-price parity on each actual carrier account still need a store trial. For an unsupported or ambiguous layout, staff must use the carrier site and manually enter its final all-box price. Quote submission and website purchases remain staff actions.

Physical Zebra ZD421 output over the actual USB/Bluetooth Windows queue, complete carrier barcodes/customs forms, and the store's real Silver payment/tax setup remain to be checked. Digital checks do not establish carrier acceptance or physical print quality.

The manager still needs to choose the backup password/folder and keep an off-PC copy with its password separately. Automatic backups only run after setup while the local service is running. This release does not change production backup settings or restore production records.
