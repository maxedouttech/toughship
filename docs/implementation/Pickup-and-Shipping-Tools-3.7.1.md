# ToughShip 3.7.1 pickup and shipping tools review

December 11, 2026 · Two rounds of local review after `1f1db15`

## Pickup and incoming packages

| Workflow | What to check |
| --- | --- |
| Carrier pickup checklist | Undo one box and scan it again. The other checks remain. Editing the tracking entry or note clears handover approval. A background checklist save leaves warnings visible. After an interrupted submission, the original request and note stay together and the boxes require fresh checks. |
| Customer pickup | Scan two tracking numbers in succession. The second scan starts with an empty field. Editing a verified number clears its check. When Finish loses its reply, keep the packages at the counter and use **Check saved pickup result**. This reads the original result without repeating pickup or payment. |
| Mailbox Form 1583 drafts | Search beyond the first 80 records. Changing application details clears permission and review. Editing the permission note clears review. Back, Close and Escape protect unsaved typing. A stale draft remains ineligible for a PDF. |
| Shelf labels | Check the name, location and barcode before confirming a print. If a send and the following status check both lose their replies, only a status check and a return to the package are offered. A recorded attempt needs a fresh queue check and request ID for another copy. An unrecorded attempt retains its ID. |

## Shipping and store setup

| Workflow | What to check |
| --- | --- |
| Standard packaging | Search each box by name or size. Use the arrow keys to select a match. Changing measurements or the carrier package clears obsolete confirmations. Switching away from a certified letter clears the related mailing choices. |
| Carrier price rules | A $10 UPS Ground example with a 30% markup and $2 fee shows $15. With that rule disabled, a 25% UPS rule shows $12.50. Without an applicable rule, the synthetic store’s 0% markup and $1.85 fee give $11.85. Duplicate service aliases and invalid amounts focus the affected field. |
| Shipping sales and costs | Correct a reversed date range and retry an interrupted date lookup. Changing dates removes the old results. Late responses must match the chosen dates and current owner and employee session before figures can appear. The CSV check also verifies access. |
| Daily workspaces | Review the store default and individual employee assignments. Check the Shipping, Retail and Mailboxes shortcuts alongside the standard dock. Discarding changes, recovering an interrupted save and switching employees must keep private choices separate. |

## Verification

| Isolated browser flow | Passed checks |
| --- | ---: |
| Carrier pickup scans | 34 |
| Group pickup | 39 |
| Form drafts | 15 |
| Shelf labels | 14 |
| Packaging search and measurements | 34 |
| Price rule editing and recovery | 19 |
| Shipping overview on three registers | 48 |
| Daily workspaces | 65 |
| Immediate dialog reopen | 39 |
| Owner access renewal and lock | 26 |
| **Total** | **333** |

Controlled scenarios are included once in the totals. The shelf-label test used a simulated printer that validated the label commands. It saw one print after a lost reply and two after the deliberately confirmed extra copy. The pricing test recorded one save across an interrupted reply and a failed refresh. Both dialogs were checked for horizontal overflow at 375 and 320 pixels.

The shipping overview test now covers a report returned for the wrong dates separately from a successful report for the requested range. The dialog test opens a synthetic drawer with a zero starting count before checking that unsent cash typing survives a reopen. It leaves the sale unpaid.

All 4,264 automated tests passed with zero failures, cancellations or skips. Windows preflight passed version and documentation checks, the runtime signature, release inputs and syntax checks for 720 production scripts. The separate nine-screen walkthrough passed image loading, keyboard, zoom and narrow layout checks.

All tests used synthetic records in isolated local fixtures. No real package handoff, drawer, payment, printer, carrier account, production store or installed release was changed.

## Repeat the checks

Run from the repository root with unchanged production files while the browser checks compare source hashes.

```powershell
$node = '.\runtime\node.exe'
$launch = 'scripts/test-safety/launch.mjs'
& $node $launch --test --test-concurrency=10 "tests/*.test.mjs"
$env:SHIPSIMPLE_QA_PICKUP_SCAN_LABEL = 'pickup-review-' + [DateTime]::Now.Ticks
& $node $launch tests/pickup-scan-s07-run.mjs
& $node $launch tests/mail-pickup-bundle-browser-run.mjs
& $node $launch tests/mailbox-forms-review-browser.mjs
& $node $launch tests/shelf-review-browser.mjs
& $node $launch tests/packaging252-run.mjs
& $node $launch tests/pricing-review-browser.mjs
& $node $launch tests/shipping-overview-reader-browser-run.mjs
& $node $launch tests/daily-workspaces-e18-run.mjs
& $node $launch tests/dialog-reopen241-run.mjs
& $node $launch tests/owner-lease-child-run.mjs
& $node scripts/release/preflight-check.mjs
```
