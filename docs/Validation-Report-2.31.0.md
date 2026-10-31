# ShipSimple 2.31.0 validation

This release updates settings navigation, common screen headings and controls, and older store tools.

The UI release checks passed: **2033/2033 Node tests** and **493/493 browser assertions** against the final source. Of the browser assertions, 492 use ordinary application paths and one checks a controlled print boundary. Exploratory runs, failures corrected during development and repeated replays are excluded from these totals.

The main walkthrough passed 298 assertions across 22 settings and tool screens at 1366, 1180, 1920 and 620 pixels, plus Returns, Postage prices, Prepaid drop-offs and Carrier pickup at desktop and narrow sizes. It checked light/dark themes, larger text, readable headings, scrollable forms, persistent exits, search, Back and retained unfinished input. A realistic fixture retained 48 products, 24 mailboxes, 12 rentals, 10 held packages and an unpaid sale throughout. Final screenshots were visually reviewed.

The remaining browser checks cover settings discovery and owner gates (30), packing-price editing and responsive layout (71), retail inventory and editable imports (57), and cash/register/employee regression (37). Inventory checks include leading-zero barcodes, stock-conflict recovery, invalid-import correction, reviewed import saving once and exact reupload without duplicate changes. The register regression retains the sale across employee changes and records a synthetic cash payment and stock deduction once.

The audit found and verified fixes for misclassified box-size, address, register and return-fee settings, and a narrow-window drop-off heading squeezed by employee controls. Illustrated headings reuse their original kicker instead of adding duplicate heading text. Backup coverage checks its menu, heading and exit; it does not claim a real backup or restore operation.

Testing uses disposable local stores and synthetic employees, inventory, mailbox and shipping records. The installed business data is not test data. The browser walkthrough checks settings topics, search, Back and Close actions, long forms, wide and narrow windows, light/dark modes and larger text. It also checks that unrelated sales, stock and store records remain preserved.

The Windows package is independently compared to a production allowlist, source bytes and checksums, safe Windows paths, batch formatting, the signed bundled runtime and vendor licenses. First-launch setup is tested from the extracted final ZIP separately from the main browser assertion total. Installation must preserve protected store files, unfinished sales and the drawer state.

No live carrier purchase, card payment, customer email or physical printing is part of software QA. Physical device acceptance retains its separate meaning.
