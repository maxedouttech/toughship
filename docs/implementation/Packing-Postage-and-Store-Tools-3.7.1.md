# ToughShip 3.7.1 packing, postage and store tools review

December 11, 2026 · Two rounds of local review after `59c5c14`

## First round at the counter

| Workflow | What to check |
| --- | --- |
| Packing | Clear or partially type a quantity. The last valid charge stays intact. Adjusting a quantity preserves focus. When a cost needs correcting, the editor reveals it even if the current filter would hide the item. Leaving setup with edits offers a chance to keep working. |
| Retail price tags | Scan a whole barcode or choose a product from the partial matches. Check the barcode beside the name. A quantity correction requires a new confirmation. |
| Existing shipping labels | A failed list refresh offers a retry. If the print succeeded first, the old preview cannot offer another first print. Choosing a malformed replacement clears the unusable file. |
| Postage still needed | Check a retail price and enter the attached stamps. A changed price, review date or source clears the related confirmation. Count changes preserve the unit price review. The row preview and the balance share a single stamp calculation. |
| Postage prices | The guide keeps the current search and published date if checking for an update fails. A pending update keeps the action disabled until the follow-up finishes or reaches its retry limit. An old guide stays marked for verification. |

## Second round in store operations

| Workflow | What to check |
| --- | --- |
| Receipt logo | Discard preview leaves the saved logo in place. Remove logo operates on the saved logo. If a save result is uncertain, reload the recorded value before making another change. |
| Accounting exports | Check the inclusive date range and the selected records. Changing the mapping or cost options clears earlier approval. A failed new review cannot leave the old download ready. ZIP and journal downloads share the same size, fingerprint and checksum checks. |
| Saved history | An uncertain archive result keeps normal save actions unavailable while the original request is checked. After a confirmed save and a failed status read, refresh the counts without submitting another archive. |
| Time clock | A second register can report an update before a clock action returns. The header waits for that reply before refreshing. A confirmed retry clears the previous interruption. If the break start is unavailable the shortcut opens Time clock. |

## Verification

| Browser workflow | Passed | Runner under `tests/` |
| --- | ---: | --- |
| Packing charges and setup | 49 | `packing221-ui-run.mjs` |
| Packing layouts and selection | 71 | `packing272-design-run.mjs` |
| Retail tag batches | 36 | `retail-tags-e20-run.mjs` |
| Imported shipping labels | 28 | `private-label-ui239-run.mjs` |
| Store identity and USPS reference prices | 51 | `identity-postage223-run.mjs` |
| Stamp calculator and guide recovery | 25 | `postage-review-browser.mjs` |
| Receipt logos | 15 | `receipt-branding-review-browser.mjs` |
| Accounting export | 37 | `private-accounting-p1-run.mjs` |
| Saved history | 26 | `history-care235-run.mjs` |
| Time clock on multiple registers | 27 | `staff-clock-header-e12-run.mjs` |
| Label designer regression | 17 | `label-designer-review-browser.mjs` |
| Freight estimate regression | 22 | `freight-review-browser.mjs` |
| Service and journal regression | 22 | `service-workflow-browser.mjs` |
| **Total** | **426** | |

The ten targeted browser runs covered 365 checks. Three regression runs added 61 checks after moving the label designer, freight, service, postage and receipt logo tests onto a shared isolated browser fixture. Each row counts one successful run. The identity and postage runner reports one controlled check separately from its 50 regular checks. Other controlled checks are included in the reported totals.

The clock test waits for the dialog to finish loading and verifies the saved break response. It samples the offline indicator and button in the same browser event so a subsequent connection update cannot change one observation before the other.

The full Node suite passed 4,261 tests with no failures or skips. Windows preflight passed the runtime signature, version, documentation, release inputs and syntax checks for 720 production scripts. A separate walkthrough check verified all nine screenshots, keyboard navigation, zoom and the layout at 375 and 320 pixels.

These checks used isolated synthetic stores, controlled interruptions, simulated devices and sample records. No live printers, carrier account, accounting records, employee shifts or installed store were changed.

## Repeat the checks

Keep the production source unchanged while the runners compare file hashes.

```powershell
$node = '.\runtime\node.exe'
$launch = 'scripts/test-safety/launch.mjs'
& $node $launch --test --test-concurrency=10 "tests/*.test.mjs"
& $node $launch tests/packing221-ui-run.mjs
& $node $launch tests/packing272-design-run.mjs
& $node $launch tests/retail-tags-e20-run.mjs
& $node $launch tests/private-label-ui239-run.mjs
& $node $launch tests/identity-postage223-run.mjs
& $node $launch tests/postage-review-browser.mjs
& $node $launch tests/receipt-branding-review-browser.mjs
& $node $launch tests/private-accounting-p1-run.mjs
& $node $launch tests/history-care235-run.mjs
& $node $launch tests/staff-clock-header-e12-run.mjs
& $node $launch tests/label-designer-review-browser.mjs
& $node $launch tests/freight-review-browser.mjs
& $node $launch tests/service-workflow-browser.mjs
& $node scripts/release/preflight-check.mjs
```
