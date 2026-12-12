# ToughShip 3.7.1 boxes, catalog and counter tools review

December 11, 2026 · Two rounds of local review after `7077a0c`

## What to check at the counter

| First round | Operator check | Browser checks |
| --- | --- | ---: |
| Box barcode | Scan a carton and remove the charge while a second lookup is pending. The removed charge stays off. Changing the measurements or copying Box 1 also cancels the earlier lookup. | 11 |
| Product tiles | Use the arrow keys to choose an icon and color. Choose another photo, remove it or reset while the first image loads. The latest choice wins and Save waits for the active preview. | 13 |
| Mailbox pickup reminders | Compare a recent package with a hold at least 14 days old. Only the older one qualifies for a final reminder. A changed shelf, recipient or permission invalidates the earlier preview. | 12 |
| Drawer count | Enter quantities with Enter and Shift+Enter. Compare bills and coins against a typed count, then collapse the worksheet. Any difference stays visible. **Use this total** copies the count. Only the separate save action ends the shift. | 41 |

| Second round | Operator check | Browser checks |
| --- | --- | ---: |
| Box fitter | Choose Box 2, enter item dimensions and compare preset sizes. Applying a fit updates that box and removes its scanned carton charge. Both packed pounds and ounces stay intact. Editing the input retires the previous recommendation. | 12 |
| Extra barcodes | Go back during a supplier import and start another entry. The original draft stays available. Correct a case quantity during review and verify a fresh review is required before saving. Switching staff also invalidates approval. | 30 |
| Mailbox ID dates | Change the date or filters. Old results and downloads disappear together. **Save this view** includes the visible statuses. The quarterly roster includes every ID status in the selected rental scope. Both downloads require current access. | 14 |
| Delivery review and tracking | Compare the typed and suggested addresses on wide and narrow screens. Check the missing-unit warning, PO Box handling and recovery after interruption. An unrelated refresh preserves unsaved tracking options. Check the saved result after a lost reply. | 18 |

## Local verification

- All 4,268 Node tests passed with zero failures or skips.
- The eight workflow runs above passed 151 browser checks. The cash run preserved the other drawer and device state and closed all five fixture ports.
- Owner-session checks passed 26 of 26. Saved addresses passed 28 of 28 twice. Shipping navigation passed 35 of 35. The saved-address test now targets only the recipient request when simulating an interruption on the shared suggestion endpoint.
- Windows preflight passed version, documentation, runtime signature, release file and syntax checks for 720 production scripts.
- The separate nine-screen walkthrough passed image loading, zoom, keyboard navigation and narrow layout checks.

The fixtures used synthetic records and controlled responses. Clipboard and email actions were intercepted. No live customer messages, payments, store records, carrier requests, printers, scanners or cash drawer hardware were involved. These results cover the local source tree.

## Repeat the checks

Run from the repository root. Keep source and test files stable during browser runs that compare hashes.

```powershell
$node = '.\runtime\node.exe'
$launch = 'scripts/test-safety/launch.mjs'
& $node $launch --test --test-concurrency=10 "tests/*.test.mjs"
& $node $launch tests/box-barcodes-review-browser.mjs
& $node $launch tests/catalog-visuals-review-browser.mjs
& $node $launch tests/mailbox-pickup-alerts-browser.mjs
$env:SHIPSIMPLE_QA_CASH_CALCULATOR_LABEL = 'cash-review-' + [DateTime]::Now.Ticks
& $node $launch tests/cash-calculator-r08-run.mjs
& $node $launch tests/box-fitter-review-browser.mjs
& $node $launch tests/catalog-identifiers-run.mjs
& $node $launch tests/mailbox-id-review-browser.mjs
& $node $launch tests/assistance-review-browser.mjs
$env:AUDIT270_LABEL = 'owner-review-' + [DateTime]::Now.Ticks
& $node $launch tests/owner-lease-child-run.mjs
& $node $launch tests/shipping-focus-browser-run.mjs --saved-addresses
& $node $launch tests/shipping-focus-browser-run.mjs
& $node scripts/release/preflight-check.mjs
```
