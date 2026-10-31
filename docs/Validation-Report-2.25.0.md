# ShipSimple 2.25.0 validation

The final combined suite passed **1919/1919 Node tests** and **308/308 browser assertions**, with no failed or skipped Node tests. Browser evidence separates **303 actual application workflow assertions** and **5 controlled boundary assertions**. All checks use frozen current source hashes and the signed bundled Windows Node v24.22.1 runtime.

## Discounts

Fifteen new Node cases cover percent parsing, exact half-up cents, quantities and tax, replacement rather than stacking, current original prices, catalog/tax changes during a queued save, expired/switched approval, replay/conflict, saved fixed-cent audit and removal after a changed price. They verify receipts on all supported papers, escaped item names, no internal approval details on customer copies, reports and partial refunds, locked postage and linked charges, preserved zero-total policy, and an unpaid sale moving between two physical registers with the original approval and correct final employee/drawer. Eighty focused financial/receipt regressions passed before the final combined suite.

The actual strict-PIN browser cohort passed **35 workflow checks plus 2 controlled interruption/expiry checks**. It exercises the prominent global and per-item Discount actions, dollar/percent controls, quantity and tax preview, noncompounding replacement, Remove, one canonical outcome after an interrupted reply, ordinary refresh retaining the editor, lock/switch clearing approval, owner approval returning to the correct item choice and queued expiry refusing mutation. Payment saves the exact displayed amount and cashier, deducts stock once, and produces a receipt with line and total savings. Layout checks passed at 1366, 620 and 320 pixels in light and dark modes. All unrelated fixture records remained unchanged. Evidence: output/playwright/discount225-summary.json and output/discounts225-focused-node.log.

## Employee entrance and owner controls

The full-app sign-in cohort passed **62 actual browser checks**. Saved company name/logo/register identity remain visible. The number pad has explicit digit, Clear and Delete controls; it cannot submit automatically, and correct keyboard Enter still works. A wrong PIN keeps the register locked and clears the digits. Changing employees, opening owner setup and closing the entrance clear the previous PIN. Sign-in creates no time-clock shift.

The quieter Manage employees link opens the actual owner-PIN gate; only correct owner access opens protected employee setup. Closing setup returns to a clean employee entrance. Ordinary employee sign-in remains required even while owner tools were used. The sign-in and owner actions align across 1366/900/620/320 windows, both themes, and a larger-text 1440 layout. The main sign-in button remains visible at 1366 × 768 and 900 × 768. Fixture sales, inventory, customers, drawers, saved work and shipment records stayed unchanged. Evidence: output/playwright/signin225-summary.json, signin225-desktop.png and signin225-dark-narrow.png.

The PIN redesign uses the existing company art and original code-native counter illustrations. No third-party font, image, identity provider, credential store or new account is added. Existing PIN authorization, owner passphrase support, lock/suspend/resume events and personal staff attribution remain in place.

## Existing workflows and shared registers

The daily shipping/register/layout cohort passed **107 checks** and the eighteen-workspace tool walkthrough passed **102 checks**. Their actual and controlled counts are separated above; no old or duplicate totals are added to the final browser count.

A separate **72/72 actual HTTP/TLS checks** cohort uses four isolated app processes and independent protected disk stores. It covers initial automatic-backup setup, a later additional register, current shared stock/mailboxes/subscriptions, main-PC failure and stale return, exact payment retries, an interrupted multi-box shipping result, each physical drawer and Zebra binding, third-device restart, quick writer restart and a second takeover. Address reads at two registers retain the approved shared store position. All owned child processes stopped, local test ports closed and the temporary workspace was removed. No real network configuration, installed Startup entry or production store was changed by these tests. Timings are development measurements rather than a store speed guarantee. Evidence: output/continuity-http225-summary.json.

## Windows release and remaining acceptance

The package independently enumerates its production sources and retains earlier guides. The separately downloaded 30.6 GB address reference and its archive are excluded from the app package, Git and business backups. The release audit checks source parity, the signed runtime, safe paths and final evidence before the guarded update. Extracted production-module tests, extracted-runtime smoke and installed-store preservation results are recorded in output/release-2.25.0-final.json after completion.

These are software checks with disposable business records and fake device/provider boundaries. No real carrier postage was bought or cancelled, no live card was charged, no customer email was sent and no physical label or receipt was printed. Existing live-account, printer/scanner/scale and store-PC commissioning checks remain separate. The installed store's saved carts, original protected bytes, drawer shift, PIN requirement and local device settings must stay intact through the update.
