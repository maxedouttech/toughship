# ShipSimple 2.12.0 validation

The final combined suite passed **1531/1531 Node tests** on the signed bundled Node v24.22.1 runtime, with test concurrency limited to four. The current release passed **58/58 browser assertions**: 38 mailbox workflows, 11 access/conflict/save cases, five empty-store cases and four missing-price setup cases. Earlier release counts are not added. All fixtures use disposable memory or protected temporary stores and allocated loopback origins.

## Saved state and availability

The mailbox wall projects saved mailbox IDs, active rentals, recorded charges, dates and incoming packages. Default order uses the store’s actual mailbox numbers. Payment needed, payment review, renewal due, inactive and available states have explicit labels. Current paid rental sources are verified read-only; refunded or unverifiable receipts cannot appear as a cleared paid rental. The wall does not infer physical mail or carrier pickup.

Owner layout saves use a current catalog fingerprint and layout revision. An exact interrupted-save retry keeps the same request identity; reusing it for a different layout is rejected. Each saved mailbox appears once, with bounded optional gaps. New numbers append to the displayed wall without a background store write. Older snapshots without a wall remain valid, and saved wall layouts participate in protected backup validation.

## Operator workflow and access

The wall is inside the existing Mailboxes window with its sticky Close and ordinary rental/payment forms. Browser verification uses a disposable memory app with synthetic available, rented, overdue, pending, refunded, stopped and package-waiting examples. It checks view/list navigation, direct rental opening, search highlights, layout edits/cancel/save, stale shared edits, access expiry and large/narrow/dark layouts. Layout-only changes must leave canonical rental/payment/stock records unchanged.

When numbers exist but rental prices are missing, staff receive a clear setup instruction and owners can open the existing price setup directly from the warning or an available door. This branch cannot create an unpriced rental, take payment or alter saved records.

## Larger rental history

A strict validated synthetic store with 100 mailboxes and 12 paid periods each exposed repeated full-register cloning in the first implementation. Reusing the unchanged payment validator against two fresh register snapshots reduced measured wall-data checks from 29,966–31,360 ms to 46–51 ms. These are local data-check measurements, excluding browser rendering and actual store Wi-Fi. Tests cover parity with the original single-source proof and a refund occurring during awaited verification. Missing, malformed or asynchronous final checks produce payment-review status. The final fresh synchronous check occurs before the wall is built without another await. No payment writer changed.

No real carrier accounts, email, payments, store network configuration or hardware are used in these checks. Software validation does not establish physical acceptance on the store’s PCs or Wi-Fi.

## Windows package and installation

Final evidence under output/ records the exact signed-runtime package, source parity and extracted-runtime checks. The guarded updater retains the previous release and snapshots protected data under a private Windows ACL. It compares every saved cart and protected file after restart and refuses changed active work. Installing the view does not enable the shared hub or create fictitious mailbox setup.
