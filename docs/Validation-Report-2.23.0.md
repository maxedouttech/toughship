# ShipSimple 2.23.0 validation

The final combined suite passed **1876/1876 Node tests** and **465/465 browser assertions**, with no failed or skipped Node tests. Browser evidence separates **420 actual application workflow assertions** and **45 controlled boundary assertions**. All final checks used frozen current sources and disposable stores; the signed bundled Windows Node v24.22.1 runtime ran the automated suites.

## Feature checks

The actual full-app browser cohorts cover saved company name/logo/welcome before PIN entry and after sign-in; shared owner appearance revisions; stale edits, owner expiry and clearing private setup controls; postage categories and global word search; exact 20% and changed 35% pricing applied once; separate fees; dates and reference-only wording; dialog closure on lock; and readable top-bar controls at 1440, 900, 620 and 320 pixels in light and dark modes.

The merchandise/label cohort exercises current saved product prices and leading-zero barcodes, optional bars plus human-readable barcode numbers, barcode-free tags, multiple copies, label sizes, one actual fake-printer batch per reviewed request, repeat prevention and Print visibility at 1366 × 768. It verifies original box-2-only reprinting, unchanged saved tracking/label bytes, owner cancellation review, a pending carrier result and no automatic customer refund. No real printer, postage purchase or cancellation was used.

The package cohort exercises original receiving/return/customer-hold records, per-box tracking and exact physical counts, saved-label check-in, duplicate protection, batch pickup, employee switch/resume, an interrupted reply after one committed pickup, recovery of the exact original receipt, staff attribution and narrow/dark geometry. A staff handover is explicitly separate from carrier acceptance. Receipt printing is a controlled browser-print boundary.

The customs component cohort has 37 controlled assertions covering ordinary/review/unsure contents, obvious hazard stops, per-box item copying without copied approvals, exact dollar totals, vague-description help, shipper/export review, document-only shipments, military/unsupported territory routes, reset and official links. Node/API tests also apply these checks before automatic rates, preparation, payment and purchase.

## Safety and records

Meaningful tests verify that selected label copies preserve original box identities and request fingerprints, Windows uncertainty cannot cause blind retries, whole-group unused-postage cancellation uses fresh verified original EasyPost trackers even when optional tracking is off, and an exact saved cancellation intent cannot trigger a second provider effect. Carrier movement, unknown tracking, handover, original-account changes, expired/switched owner access and recovery flags block unsafe requests. Recovery starting during a tracker read stops the refund effect. Original customer payment, item stock, sale refunds and source labels remain unchanged.

The original linked-intake handover/status/link routes and the new package board share shipment locks with printing, voiding and mailbox forwarding. Queued writes recheck trusted register and employee authorization. Pickup batches and company appearance fit the existing protected backup validation without adding untracked financial files. Public reference-cache data is separate from store records.

The USPS parser tests exact weights and row identities, including reordered same-count tables, controlled layout changes, fixed public URL, bounded responses, shared in-flight checks, offline retention, future-effective editions and the store timezone. A Honolulu midnight regression proves new rates do not activate early.

## Existing workflows and multiple registers

Daily shipping/register/layout, eighteen tool workspaces, inventory receiving and carrier-bill review cohorts passed. Their disposable original inventory, mailbox, saved-cart, sale, till and related records stayed unchanged except the explicitly tested canonical actions.

A separate **68/68 actual HTTP/TLS checks** cohort used four isolated app processes and independent protected disk stores. It exercised automatic main-register takeover, an additional register paired after enable, stale main-PC return, exact saved payment retries, shared stock and mailboxes, paid subscriptions, an interrupted multi-box purchase, each register's printer/till identity, third-device restart, quick writer restart and a second takeover. All owned processes and test ports closed and the temporary workspace was removed. Timings are recorded in output/continuity-http222-summary.json and are development measurements rather than performance promises.

## Windows release and remaining acceptance

The release includes the existing protected-store update guard, source/manifest parity checks, independent Windows archive audit, tests against extracted production modules and an extracted-runtime smoke check. Their measured results and archive identity are recorded in output/release-2.23.0-final.json after completion. Older feature and validation guides remain in the package and describe their own versions.

This is software validation. No live carrier login/account purchase/refund approval, real card-terminal transaction, physical Zebra output, scanner acceptance, scale measurement or store-PC commissioning was performed. Ordinary customer refunds stay on the original register receipt. The current installed standalone store is not silently changed into an automatic-backup cluster. Existing saved work and physical-register device settings must remain intact during installation.

See [the feature guide](Counter-Features-2.23.0.md) for operator steps and the official USPS, carrier, DOT and Census sources behind the reference and screening aids.
