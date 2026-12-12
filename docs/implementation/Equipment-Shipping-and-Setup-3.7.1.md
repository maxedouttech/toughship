# ToughShip 3.7.1 equipment, shipping and setup review

December 11, 2026 · Windows source review after `1d2bd5b`

Four reviewers ran three rounds using synthetic store records. The counter still uses the existing pricing rules, employee permissions and owner checks.

## What to check at the counter

| Workflow | Expected behavior |
| --- | --- |
| Receipt printer and drawer | Print Test Receipt sends no drawer command, including with automatic opening enabled for cash sales. The manual drawer test honors the selected cable. Changing roll width requires a fresh receipt check. |
| Scanner and scale | A scan replaces the previous scan and keeps leading zeros. A second box or bin needs a new scale reading. Starting another shredding job clears the previous weight, tare and minimum override. |
| Label designer | Leaving an edited layout or staff label prompts before discarding changes. Keep editing returns focus to the field. Locking clears the private preview. |
| Freight | Enter dimensions, weight and a carrier price before copying or printing. An explicit zero allows crating alone. The existing $85 hourly labor rate and 25% markup remain editable. New job clears the draft after confirmation. |
| Customs | Invoice lines use the current shipment and declared goods. Check quantities and values before printing. Changing shipments clears stale paperwork. |
| Carrier paperwork | After a lost reply, recover the original saved result before preparing a different batch. Editing the package list or pickup details clears confirmation. |
| Carrier invoices and audits | Replacing an invoice or correcting a package match requires a fresh review. A changed owner or selection retires old reports. |
| Service charges | Quick Services and Labels & tools share the same Register handoff. A failed lookup never starts a different sale. If a reply is lost, check the sale and retry unchanged in the same open tool. Closing the tool ends the in-memory retry context. |
| Notary journal | Whole act counts and dollar amounts are validated. The latest signer search wins. Saving a journal entry and collecting payment are separate actions. |
| Employee setup | Review permission changes and related tasks before saving. Restore saved access cancels edits. The editor does not silently grant additional permissions. |
| Practice | Saved progress loads before a lesson starts. A failed read offers a retry. Compact mode and inline hints leave the lesson controls available. |
| Backups | A failed recovery test replaces the prior success. After a confirmed copy, Refresh backup status checks the result without issuing another copy request. |

## Verification

| Isolated browser workflow | Passed | Runner under `tests/` |
| --- | ---: | --- |
| Equipment checks | 163 | `device220-equipment-run.mjs` |
| Printer and drawer routing | 18 | `printer-routing-run.mjs` |
| USB scale and shredding | 63 | `usb-scale262-run.mjs` |
| Label designer | 17 | `label-designer-review-browser.mjs` |
| Freight work orders | 22 | `freight-review-browser.mjs` |
| Customs declarations and invoices | 58 | `customs223-browser-run.mjs` |
| Carrier closeout and recovery | 26 | `audit270-closeout-download-run.mjs` |
| Carrier bills and audits | 44 | `carrier-billing222-browser-run.mjs` |
| Service charges and notary journal | 22 | `service-workflow-browser.mjs` |
| Staff access | 92 | `staff-permissions-r07-run.mjs` |
| Practice lessons | 53 | `practice-lessons-e15-run.mjs` |
| Backup and recovery status | 36 | `backup221-browser-run.mjs` |
| **Total** | **614** | |

Each row counts one successful run. Equipment includes 158 regular and five separate controlled checks. Practice, employee permissions and backups include their controlled checks within their reported totals. The service retry test lost a successful write response on an isolated Register and verified that retrying produced one line for $30.00.

The full Node suite passed all 4,259 tests with no failures or skips. Windows preflight passed the runtime signature, version and documentation, release input and syntax checks for 720 production scripts. The separate walkthrough check opened all 12 screenshots, tested keyboard navigation and zoom, and checked layout at 375 and 320 pixels.

To repeat the checks from the repository root, keep the source files unchanged while running the suites that compare file hashes.

```powershell
$node = '.\runtime\node.exe'
$launch = 'scripts/test-safety/launch.mjs'
& $node $launch --test --test-concurrency=10 "tests/*.test.mjs"
& $node $launch tests/device220-equipment-run.mjs
& $node $launch tests/printer-routing-run.mjs
& $node $launch tests/usb-scale262-run.mjs
& $node $launch tests/label-designer-review-browser.mjs
& $node $launch tests/freight-review-browser.mjs
& $node $launch tests/customs223-browser-run.mjs
& $node $launch tests/audit270-closeout-download-run.mjs
& $node $launch tests/carrier-billing222-browser-run.mjs
& $node $launch tests/service-workflow-browser.mjs
& $node $launch tests/staff-permissions-r07-run.mjs
& $node $launch tests/practice-lessons-e15-run.mjs
& $node $launch tests/backup221-browser-run.mjs
& $node scripts/release/preflight-check.mjs
```

The checks used simulated devices, carrier responses and local test data. Backup testing used disposable encrypted copies and a deliberately damaged test file. No live restore, carrier submission, payment, physical print or change to the installed store was performed.
