# ToughShip 3.7.1 search, stock and returns

December 11, 2026 · Local review of the counter source

Four reviewers covered the counter workflows, then switched areas to challenge the changes. The second pass focused on actions taken while an earlier request was still in flight, keyboard and scanner input, and what the clerk can see before saving.

## Day-to-day changes

| Workflow | What to expect |
| --- | --- |
| Find anything | Narrow a broad result set by record type. Counts describe visible matches, with up to eight per group. Choose **Retry unavailable searches** to reload the missing groups and keep the other results in place. |
| Keyboard and scanner | Down from the search field moves to the first visible record. Up from that record returns to search. Back to results restores the selected recipient. A scan ending in Enter selects the reference so the next scan replaces it. |
| Shared records | A late recipient response cannot restore details after a shared update. Existing results stay available when another register edits a matching record. Opening one looks up its saved details. Session, permission and practice changes invalidate private results. |
| Quick Jump | Search by shortcut such as Alt+3. Only one route runs when a tool has both an opener and a fallback button. Enter during text composition and searches containing only unsupported symbols do not launch New shipment. |
| Count stock | Match duplicate names by barcode. An old lookup cannot select a product after the query changes. A recount shows the earlier quantity and asks for a full replacement. New typing survives a delayed clear. |
| Returns | Typing a new search retires the old actions. Removing the last box from an edited return still counts as a change. Selected supplies remain visible under a filter. Unavailable supplies require explicit removal, and unfinished quantities must be corrected before charging. |
| Customer and invoice searches | A failed search keeps the query and a way to retry. Submitted fields stay fixed while the save is pending. Editing customer details clears the permission check. |
| Import customer contacts | Review existing and proposed details together with the file name and selection count. A replacement file, reopened draft or stale review requires fresh approvals. Closing waits for the pending draft save. If a commit reply is lost, the recovery action checks the original receipt before another submission. |

## Reproduce the checks

From the repository root in PowerShell, use the [pinned browser tools](A05-Reproducible-QA-Toolchain.md) and the storage-safe launcher. Keep production sources stable during runs that compare file hashes.

```powershell
$node = '.\runtime\node.exe'
$launch = 'scripts/test-safety/launch.mjs'
& $node $launch --test --test-concurrency=10 "tests/*.test.mjs"
& $node $launch tests/find-anything232-run.mjs
& $node $launch tests/find233-run.mjs
& $node $launch tests/lazy-workspace-a04-run.mjs --counter-workflows
& $node $launch tests/staff-permissions-r07-run.mjs
& $node $launch tests/stocktake-e05-run.mjs
& $node $launch tests/returns-review-run.mjs
& $node $launch tests/register218-returns-browser-run.mjs
& $node $launch tests/customer-review-browser.mjs
& $node $launch tests/import-drafts236-run.mjs
& $node $launch tests/imports233-run.mjs
& $node scripts/release/preflight-check.mjs
```

## Verification results

| Browser suite | Passed |
| --- | ---: |
| Find anything | 69 |
| Find across three registers | 86 |
| Quick Jump and counter workflows | 28 |
| Staff permissions | 85 |
| Stocktake across three registers | 57 |
| Saved return review | 30 |
| Returns and register fees | 50 |
| Customer review and recovery | 20 |
| Import drafts | 37 |
| Shared imports | 41 |
| **Total** | **503** |

The return payment runner reports 38 ordinary and 12 controlled checks separately. All other rows use each suite's total once. The local Node suite passed 4,249 tests. Windows preflight verified version and documentation, runtime signature, release policy and the syntax of 718 production scripts.

The totals count successful runs once. An initial full run detected a source change during verification and passed on a stable checkout. The import draft suite passed in isolation with unchanged checks and timeouts after a session interruption and a register load timeout.

The fixtures used local synthetic records. They simulated scanner input and interrupted replies. The checks did not use a physical scanner, invoice customers, process real charges, or change the installed application.
