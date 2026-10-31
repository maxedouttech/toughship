# ShipSimple 2.26.0 validation

The UI release checks passed **1921/1921 Node tests** and **253/253 browser assertions**, with no failed or skipped Node tests. Browser evidence separates **250 actual application checks** and **3 controlled boundaries**. Final cohorts use frozen current source hashes and the signed bundled Windows Node v24.22.1 runtime.

## Settings

Thirty actual-app checks retain all46settings tasks, six categories and three shortcuts. They verify persistent search, Enter/Clear/Escape, unfinished form nodes and original handlers, owner gating/expiry/secret clearing, sticky return controls and equal-height shortcuts. Desktop1366x768 and dark large-text620/320 layouts fit. Evidence: output/playwright/ui226-settings-summary.json and its final screenshots.

## Register

Thirty-seven actual-app checks cover scanner/category/search shortcuts, item icons/prices, quantity and discount totals, Exact cash filling without paying, and cash/cart preservation through locking, employee switching and unfinished-sale navigation. A synthetic cash sale saves1056cents under the final employee and deducts stock once. Unrelated records stay unchanged.

The final compact checkout preserves all money details and controls. The cash-payment button measures y653-701 at both1366x900 and1366x768, compared with y1210 before the layout correction. A long item list scrolls while totals sit beside the cash form. Narrow620px dark layout fits. Evidence: output/playwright/ui226-register-summary.json and final desktop/short/narrow screenshots.

## Inventory and older workspaces

Seventy-nine actual-app checks cover scan-first inventory, Add item, low-stock filters, grouped import/category/template/export tools, the actual CSV template and import preview, draft keep/discard, barcode/price-tag previews and copy quantity. Compact wide item rows are168px rather than about265px; the900px breakpoint also fits. Light/dark1366/900/620 layouts retain readable controls.

The cohort opens all18tools and verifies all9illustrated headers, close/navigation, owner gates, reports, and tool descriptions after a state refresh. Catalog, financial, saved-cart, business and mail hashes remain unchanged. Evidence: output/playwright/ui226-tools-summary.json and ui226-inventory screenshots.

## Regression and release boundaries

The final daily cohort passes107checks:104actual shipping/register/layout checks plus3controlled clipboard/receipt-print boundaries. Multi-box shipping, payment-before-label purchase, named staff receipts, quantities, discounts and saved work remain intact with synthetic carrier/printer adapters. Evidence: output/playwright/daily-current-summary.json. Only the final passing cohorts contribute to totals; early fixture mistakes and pre-polish attempts are excluded.

All owned QA browsers/servers stopped and allocated ports closed. Existing money, permission, cart ownership and per-register hardware rules remain. Decorative artwork is excluded from printing. No live carrier, payment terminal, physical printer, email delivery or real store transaction was used. The historical four-process failover commissioning suite was not repeated for this UI release.

The independent Windows audit checks all current production sources, guides, archive paths/checksums, signed runtime and excluded private/reference data. The address database stays outside app packages and business backups. Guarded installed-store preservation and private-deployment evidence are recorded separately in output/release-2.26.0-final.json after completion.
