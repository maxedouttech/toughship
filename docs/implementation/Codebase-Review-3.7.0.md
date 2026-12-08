# ToughShip codebase review

Reviewed GitHub `main` at `5ba7a676`. The app uses internal version 3.7.0 and public release version 1.0.0. Both identifiers are intentional and live in [app-version.mjs](../../lib/app-version.mjs).

All five planned refactors are implemented on the local branch `refactor/counter-maintainability`. They cover receipt reprinting, opening Reports on demand, mailbox backup compatibility, cash-drawer permissions and workflow tests. [Final workflow checks](#final-workflow-checks)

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

## Mailbox backup compatibility

The [mailbox record](../../lib/mail-services.mjs) defines the backup path, format and size limit used by protection, recovery and capacity reporting. Recovery runs the mailbox validator once and uses that record for checks against staff, payment and pickup history.

The [restore test](../../tests/mail-pickup-bundle-portable.test.mjs) opens a retained backup produced by ShipSimple 2.40.0 at `1c5b5ff`. After recovery with a different encryption key, the parcel's complete mailbox record matches the original by SHA-256. A current backup recovers the original pickup receipt even after a later refund. Four inconsistent archives fail inspection and staging before they can replace any destination records.

## Register permissions and drawer balances

The [cash movement method](../../lib/register.mjs) declares its required permission beside the operation. It takes the employee session by name and uses the same employee and register checks as checkout. The [permission tests](../../tests/staff-permissions-r07.test.mjs) exercise a paid sale on the front register and a withdrawal on the back register. A retry leaves one withdrawal. Switching employees or disconnecting the register before the save leaves both drawer balances and the original sale intact.

The [staff navigation workflow](../../tests/staff-permissions-r07-browser-flow.mjs) also checks the controls a clerk can actually use. An employee with Reports access can reach Sales reports from the dock, including on their first sign-in. An employee who handles sales can open Register. Custom grants determine which actions appear in Quick Jump.

Employees assigned only to reports or inventory return to **My tasks** when they close their work. Searching the stock-order list can be closed in one step. Closing an edited order still gives the employee a chance to keep their work.

## Keyboard shortcuts and receipt checks

The dock and Quick Jump use the keyboard handler’s shortcut assignments. **Alt+2** opens All Shipments and **Alt+3** opens Register. The [two-register browser test](../../tests/register-receipt-handoff-browser-flow.mjs) checks the displayed shortcuts, presses the Register shortcut, scans two products, moves the unpaid sale to another register and switches employees. It then checks the printed item names, quantities, amounts and total against the saved sale for each copy.

In an isolated copy, changing receipt and drawer wording still passed. The tests caught a broken keyboard action, a missing printed item, a printed total that was off by one cent, and a cart emptied during transfer. Historical backup fixtures and Windows release files retain their byte-level checks.

## Final workflow checks

On December 7, 2026 the complete Node suite passed all 4,141 tests with zero failures, cancellations or skips. The release runner verified the runtime, source, tests and QA tools across the run. Windows preflight verified the bundled runtime signature and checked 693 JavaScript files. The six Chromium workflows below passed 225 checks.

| Workflow | What the checks established |
| --- | --- |
| Employee access on three registers | 61 browser checks covered sign-in, switching employees, delegated approvals, stock searches and keeping an edited stock order. A separate visual check covered four jobs in light and dark themes at 1366 × 768. |
| Receipt handoff on two registers | 35 browser checks covered moving an unpaid sale, switching cashiers and printing three copies of one paid receipt. Both items, the original cashier, the total and the other register’s unfinished sale were preserved. |
| Unfinished shipments on two registers | 51 browser checks covered resuming a draft, holding a second customer and changing employees. If a cashier typed during a delayed save, the final text stayed with that cashier. A receiving-only sign-in requested no shipping drafts. |
| Mailbox pickups on three registers | 33 browser checks covered grouped pickups and the custody and financial records associated with them. |
| Stock orders and deliveries | 27 browser checks covered receiving stock under a new employee, recovering an interrupted delivery exactly once and seeing the same quantity at a second register. The test waits for the requested sign-in before checking private fields. |
| Reports | 18 browser checks covered opening Reports from the counter, employee changes and returning from a report. |

These runs used disposable local store records, simulated printers and test payments. They did not use store devices or process live payments.

For a new contribution, the [developer guide](../../CONTRIBUTING.md) maps a feature to its entry points and shows how to run tests with disposable store data.
