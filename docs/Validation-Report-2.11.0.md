# ShipSimple 2.11.0 validation

The final combined suite passed **1510/1510 Node tests** on the signed bundled Node v24.22.1 runtime. The current release passed **89/89 browser assertions**: 47 report/navigation checks, 17 report access/export edge checks and 25 message/receipt checks. Earlier release counts are not added. Fixtures use disposable memory or protected temporary stores and allocated loopback origins.

One repeat of the default-concurrency full suite hit an existing Windows directory-swap error during a temporary backup restore, with successful rollback. The isolated check then passed six fresh runs; the final complete run limits test concurrency to four. Backup code was not changed, and no installed store was used.

## Report accuracy and access

The new read-only reports use canonical saved paid receipts, refunds and stock movements. Dedicated tests cover exact integer cents, discounts and split tender totals, store-time-zone dates, refund-only ranges, register attribution, renamed/inactive/history-only item IDs, custom retail categories, current stock, full CSV, stable page/export fingerprints, invalid filters, and source validation. Owner/supervisor permissions are checked around awaited work and again before returning private records. Recovery review can withhold an in-flight response. Owner-only unit costs are not included.

Isolated browser checks use an actual app API and a synthetic canonical ledger. They cover report navigation, item shortcuts, private-access expiry, large item history, pagination/full CSV, filter changes, stale shared records, printable page bounds and large/narrow/dark layouts. No real store records, live network setup or physical printer is used.

## Message defaults and saved receipts

Template checks cover all five source-backed message types, safe greeting/closing customization, placeholder validation, owner revisions, sample preview without customer records or email setup, and default restoration. Financial and tracking facts remain generated from saved source records. Legacy sent or delivery-uncertain messages retain deduplication through the template upgrade and copy changes. Older queued snapshots are not silently rewritten or auto-sent. Existing paid receipt wording is unchanged; newly paid receipts can freeze a supplied friendly default.

The real-app browser cohort opens the settings launcher, previews sample messages, saves and restores wording, selects and saves receipt messages, and checks sticky Close in narrow/dark views. Chrome PDF output with the default footer and a synthetic logo is one true-size 4 × 6 page and one Letter page. Both rendered pages were visually inspected for legibility, crop and overlap. This is software print validation, not physical printer acceptance. No SMTP message or real payment is sent during QA.

## Windows release and store data

Final evidence under output/ identifies the archive, source-file hashes, extracted signed-runtime tests and guarded installation parity. The updater snapshots protected data under a private Windows ACL, retains the previous release and compares all protected bytes and saved carts after restarting. It refuses a changed active transaction. The installed store remains standalone unless the owner separately enables its shared hub.

Live carrier accounts, physical printers/scanners/drawers, the actual store Wi-Fi and real email delivery retain their separate store acceptance checks.
