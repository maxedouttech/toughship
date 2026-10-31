# ShipSimple 2.30.0 validation

This release changes the register’s screen layout and product browsing. It preserves the existing cart, payment, tax, stock, employee, receipt and register ownership handlers.

The UI release checks passed: **2033/2033 Node tests** and **190/190 browser assertions** against the final source. The browser total includes 153 checks of the roomier register and realistic 39-product catalog, plus 37 existing register regression checks. Exploratory runs and repeated replays are excluded.

The focused walkthrough checked 24 combinations of window width, light/dark mode and standard/larger text. Normal short sales kept Finish cash sale visible at 1180 × 768 and 1366 × 768. Product names, cash entry, employee controls and sale totals were checked for readable size and clipping. The 39th product could be browsed and added without losing the expanded list or its scroll position. A corrected cash amount cleared only its own insufficient-cash warning.

Synthetic payments produced one receipt under the finishing employee, with correct change and one stock deduction. Employee locking/switching, saved carts and unrelated records were preserved. Final screenshots were visually reviewed at desktop and narrow sizes.

Software checks use disposable local stores and synthetic employees, realistic long product names, sales and cash entries. They cover readable product cards, payment input space, wide/narrow windows, light/dark themes and larger text, browsing more than 36 items, barcode entry, quantities, discounts, cash/change, one final payment and the saved receipt. Locking, employee switching and reopening unfinished work are checked for preservation of the sale and entered cash.

The Windows package is independently compared to a production allowlist, source bytes and checksums, safe Windows paths, batch formatting, the signed bundled runtime and vendor licenses. Installation preserves protected store files and unfinished work. No live store data, carrier purchase, card payment or physical device is used as test data.
