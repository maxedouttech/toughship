# ToughShip 3.7.1 counter workflow review

December 11, 2026 · Local source and test fixtures

The first pass covered register navigation, customer prices, package handling, walk-ins and closing. Reviewers switched areas for the second pass, then exercised interrupted requests, stale selections and employee changes.

## What changes for a clerk

| Area | Expected behavior |
| --- | --- |
| Register | Show more moves focus to the first additional item. A catalog change keeps focus on the current product or category when possible. If the category disappears, the picker falls back to All items. The header distinguishes an optional starting count. At 1366 × 768 the tested cash sale keeps its finish button in view. |
| Shipping estimates | The quote sheet and customer display share current retail totals including packing. A price or shipment change invalidates the previous review. The copied and printed estimates use the store date and tell the customer to recheck the price. |
| Customer display | The clerk sees a pending check until the chosen automatic service and amount are verified. A rejected, changed or expired choice cannot confirm the sale. A new rates request retires the previous address prompt. |
| Package desk | A new collector needs their own identity check and signature. Changing an approved person or losing permission for a typed signature invalidates the corresponding proof. A delayed scan cannot replace a newer search. |
| Saved package | After a confirmed save, **Refresh saved package** retries the read without resubmitting the intake or pickup. An interrupted resume can be retried within the same signed-in view. An unknown write outcome still requires checking the record. |
| Walk-in line | **Clear** asks for confirmation by ticket and sender. **Keep in line** is focused first. Escape cancels removal. Polls preserve the active control for unchanged tickets. Existing shipment details, extra packages and packing charges are checked before reservation and again before filling the form. |
| Closing | The checklist and sign-off use the store date and register. A manual confirmation is identified explicitly. An open shift invalidates an earlier manual drawer check. The screen warns when browser storage is unavailable. |

### Existing checkmarks

The previous date-only keys did not identify a register or practice session. They remain untouched and are ignored. Recheck any manual steps on the first use of this version. New checkmarks live in the browser, scoped to the store day, register and practice session. They can update across tabs sharing the same browser storage. They do not establish that a backup, report or drawer count occurred.

## Local verification

| Browser run | Passed |
| --- | ---: |
| Register products and favorites | 73 |
| Package desk and mailboxes | 56 |
| Closing checklist | 21 |
| Walk-in line | 17 |
| Store tools | 29 |
| Counter workflows | 23 |
| **Total** | **219** |

The register runner also reported six controlled checks. A separate two-screen test covered automatic and manual rates, a filter change during verification, a rejected quote, a one-cent mismatch, a late tap, packing changes and a previous address request. Those checks are outside the total above.

The full Node suite passed 4,248 tests. The Windows preflight passed the version, documentation, runtime signature and release policy checks and parsed 718 production scripts.

### Repeat from the repository root in PowerShell

```powershell
$node = '.\runtime\node.exe'
$launch = 'scripts/test-safety/launch.mjs'
& $node $launch --test --test-concurrency=8 "tests/*.test.mjs"
& $node $launch tests/register-favorites232-run.mjs
& $node $launch tests/register218-mailbox-browser-run.mjs
& $node $launch tests/customer-rates-browser.mjs
& $node $launch tests/lazy-workspace-a04-run.mjs --closing
& $node $launch tests/lazy-workspace-a04-run.mjs --walk-ins
& $node $launch tests/lazy-workspace-a04-run.mjs --store-tools
& $node $launch tests/lazy-workspace-a04-run.mjs --counter-workflows
& $node scripts/release/preflight-check.mjs
```

Browser runners use the pinned QA tools described in [the setup guide](A05-Reproducible-QA-Toolchain.md). Keep the source tree stable during a run so the before and after checksums can be compared.

The tests used isolated local records and simulated rates, queue replies and printing. They do not verify a physical second monitor, label printer, real payment or live carrier transaction. No release was packaged or installed.
