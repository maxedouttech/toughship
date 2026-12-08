# ToughShip codebase review

Reviewed GitHub `main` at `5ba7a676`. The app uses internal version 3.7.0 and public release version 1.0.0. Both identifiers are intentional and live in [app-version.mjs](../../lib/app-version.mjs).

## Where a developer spends the most effort

The table compares change frequency with code ownership at the starting revision. “Local dependencies” counts distinct relative module paths in literal imports, including dynamic imports. The change count covers the 100 most recent commits at that revision.

| File | Lines | Local dependencies | Commits touching it | Why it matters |
| --- | ---: | ---: | ---: | --- |
| `dist/counter.mjs` | 665 | 106 | 28 | Shipping startup also wires reports, equipment, practice and staff navigation. A change to a secondary tool often touches the first screen. |
| `lib/api.mjs` | 886 | 115 | 21 | Service construction, authorization sequencing and individual report formatting share a file. A reviewer has to trace each asynchronous read to the final reply. |
| `dist/register-ui.mjs` | 943 | 28 | 19 | Sale editing, payment-terminal recovery and receipt actions share event handlers and screen state. |
| `lib/register.mjs` | 1,371 | 18 | 6 | The register engine governs money, idempotency, historical records and employee access. Its callers rely on the identity of its public errors as well as its return values. |

The raster code in `lib/label-raster.mjs` is relatively long and owns a recognizable task. We prioritized financial reporting because a small change to how a refund counts toward expected cash previously required edits to two independent implementations.

Some apparent duplication protects separate operating boundaries. A shared register can read the store's sale while its printer agent must act on the local station. Likewise, the package auditor has its own allowlist so it can detect a mistake in the packager's list. Preserve those independent checks when consolidating code. [Station print agent](../../windows/station-print-agent.mjs) · [Independent package audit](../../scripts/release/audit-windows-package.ps1)

## Changes made in this pass

- **One set of register reporting rules.** The original register and the paged historical reader use the same calculations, store-local date filters, receipt summaries and stock rules. The historical reader still owns pagination, size limits and access checks. Tests exercise legacy receipts without a register ID and separate drawers with different expected cash.
- **One home for five store reports.** Margin, drop-off commissions, mailbox renewals, store analytics and carrier billing audit handlers live together. The main API still admits the request. The report handler checks the employee and register context again before publishing results, including when someone locks the register during a carrier audit.
- **One browser handoff for immediate file downloads.** Twelve feature modules delegate the temporary download link and its cleanup to the existing local-file module. Inventory decides how to bound its export, and each report still chooses its filename and builds its own rows. Private previews with longer lifetimes retain their own cleanup.
- **Employee changes during a report.** The claims and analytics screens discard responses that arrive after the employee changes. A browser regression test delays the first employee's result and export, switches employees, and checks the contents and filename of the second employee's download.
- **A repeatable Windows staging path.** The local builder checks for existing destinations before it compiles, stages each installation in a fresh folder, and publishes it by renaming the finished folder. A second build can coexist with the first. The preflight uses the release inventory for its syntax check, which now covers the carrier browser helper and packaged JavaScript alongside the application modules.
- **Verifiable Windows release files.** The independent ZIP auditor recognizes both ToughShip launchers and the license files. It checks its required-file list once. The signing script lists both launcher targets, accepts the exact compiled installer path and signals failure for an unsigned file in verify-only mode.

## Checks run on Windows

- The complete Node suite passed all 4,136 tests with zero failures, cancellations or skips. The release runner checked the identities of the runtime, application sources, tests and QA tooling across the run.
- The inventory browser workflow passed all 57 checks in Chromium with an isolated store. It covered item actions, file exports and employee access and verified the fixture's financial and business records after the run.
- With a claims or analytics report still loading, the browser switched employees. The earlier response produced neither a visible result nor a download. The second employee exported a CSV with the expected filename and contents.
- Release preflight checked 692 JavaScript files and the bundled runtime's Authenticode signature. A fresh ZIP contained 1,249 payload files. Each matched the packaging source by SHA-256, including the specified Windows line endings for command files.
- Fresh-install tests used a synthetic app and demo. Rebuilding beside an existing profile preserved its saved sale, and rebuilding beside an existing ZIP preserved the archive and its neighboring files. Signing checks used an unsigned fixture.

## Receipt display and reprinting

The [receipt view](../../dist/register-receipt-ui.mjs) reads the original sale, displays its items, tender and refunds, and prints a customer copy. The register still owns checkout and payment recovery. Opening a saved receipt keeps an unfinished cart available through **Back to sale**.

On a paired PC, **Print receipt** uses that PC’s print window and paper choice. On the main register, a direct thermal reprint reads the same saved record, including archived sales. The reprint sends no drawer pulse. The configured drawer action for a newly completed cash sale remains a separate checkout action.

The [two-register browser test](../../tests/register-receipt-handoff-browser-flow.mjs) moves an unpaid sale, switches employees, takes payment and reprints from each PC. It checks the original cashier, stock, drawer balances and the contents of other unfinished sales. The [Square](../../tests/square-register-integration.test.mjs) and [Stripe](../../tests/stripe-register-integration.test.mjs) tests check processor activity across reprints of refunded sales.

## Opening reports from the counter

The counter loads the [Reports window](../../dist/reports-hub-ui.mjs) and its stylesheet the first time someone opens Reports, an item's history or stock history. Each entry point uses the same window. Returning to Ship, locking the register or switching employees while the window loads cancels the original request. The next employee can open their own report from the counter.

Five paired cold starts in Chromium at 1440 × 900 compared this change with commit `6392d80`. In every run the signed-in cashier’s first keystroke stayed in the shipment’s sender field. Startup requested 327 JavaScript and CSS files, down from 329, saving 62,502 bytes of response bodies. Median time to that keystroke went from 1.59 to 1.52 seconds. The timing ranges overlapped.

The counter retains the Reports stylesheet’s original position so that store theme rules still apply on first open. At widths of 390, 768 and 1440 pixels, menu geometry, text styles and print visibility matched the original. The full local Node suite passed 4,138 tests. Five browser workflows passed 122 checks covering Reports, inventory, financial history and receipt reprints across registers.

Run `.\runtime\node.exe scripts/test-safety/launch.mjs tests/lazy-workspace-a04-run.mjs --reports` to check report entry points, cancellation and retry with disposable store data.

## Recommended order for the remaining changes

| Priority | Change | What would demonstrate that it worked |
| --- | --- | --- |
| 1 | Consolidate the backup format, path and decoder for `mail-services/state.protected.json`. First retain a synthetic mailbox package record written by the earlier version at `1c5b5ff`. The [existing backup test](../../tests/mail-pickup-bundle-portable.test.mjs) already exercises the historical validator and the current pickup records. | Restore the earlier record and a current one. Missing or mismatched package, employee or payment references must still fail before any restored records become active. |
| 2 | Move a register method's permission declaration alongside its implementation. The current separate map relies on the argument position of each method's session. | Exercise the method with the right employee, a restricted employee and a changed register session. Existing saved sales and cash drawers remain attributable to their original register. |
| 3 | Replace selected tests tied to visible wording or source snippets with behavior checks. Keep byte-level assertions wherever archived formats or release files depend on them. | A wording-only change leaves the workflow test green. A broken shortcut, missing receipt line, changed cent total, or lost saved cart makes it fail. |

For a new contribution, the [developer guide](../../CONTRIBUTING.md) maps a feature to its entry points and shows how to run tests with disposable store data.
