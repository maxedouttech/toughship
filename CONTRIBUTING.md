# Contributing to ToughShip Counter

Thank you for your interest in improving **ToughShip Counter** ([www.toughship.io](https://www.toughship.io))! This project is built for real independent pack-and-ship counters where reliability, offline safety, and clear UX matter every minute of the day.

---

## Core Engineering Principles

1. **Zero External Runtime Dependencies**
   - `package.json` must keep zero `dependencies`. Use built-in Node.js APIs (`node:http`, `node:crypto`, `node:fs`, `node:sqlite`, `node:test`) and pure browser ES modules (`dist/*.mjs`).
2. **Strict Offline Content Security Policy (CSP)**
   - Never reference external CDNs, fonts, scripts, or remote images (`default-src 'self'`, `img-src 'self' data:`).
   - Never use `URL.createObjectURL` (`blob:`) for rendered images — use `FileReader.readAsDataURL` with strict MIME/byte validation.
3. **Integer-Cent Money Discipline**
   - Store and calculate all currency amounts in integer cents. Never use floating-point math for totals, markups, tax, or drawer counts.
4. **Pure-White Printouts (`@media print`)**
   - Keep screen-only layout, dark-mode, backdrop, and navigation chrome inside `@media screen`.
   - Hide interactive dialogs, toolbars, and navigation bars under `@media print` so receipts, thermal labels, manifests, and reports always print cleanly on white paper.
5. **Icon Integrity**
   - Every call to `icon(name, size)` or `iconName` in `dist/*.mjs` must reference a valid exported icon in `COUNTER_ICON_NAMES` (`dist/counter-icons.mjs`).
6. **Backup & Storage Safety**
   - Financial and core store records stay inside the protected DPAPI store with atomic write/rename semantics.
   - New non-financial sidecar files must live in an ancillary sibling directory (e.g., `ancillarySibling(...)`) so `lib/backups.mjs` backup validation is never disrupted.
7. **Privacy & No Real Secrets**
   - Never commit API keys, Stripe/Square credentials, customer PII, tracking numbers from real shipments, or store backups in code, fixtures, screenshots, or PR descriptions.

---

## Local Development Workflow

The app requires Node.js 22 or later. Use the pinned Windows runtime for tests and release checks. A fresh clone needs the runtime specified in [runtime provenance](runtime/provenance.json). Browser tests also require the [QA setup](docs/implementation/A05-Reproducible-QA-Toolchain.md).

```powershell
# Run two tests with disposable store data
.\runtime\node.exe scripts/test-safety/launch.mjs --test tests/quick-jump-362.test.mjs tests/dialog-history-363.test.mjs

# Run the full Node suite with the same isolation
.\runtime\node.exe scripts/test-safety/launch.mjs --test --test-concurrency=4 "tests/*.test.mjs"

# Open tools in different orders, then scan a box preset
.\runtime\node.exe scripts/test-safety/launch.mjs tests/lazy-workspace-a04-run.mjs --store-tools

# Exercise simulated reader payments without contacting a payment provider
.\runtime\node.exe scripts/test-safety/launch.mjs tests/square-terminal-browser-run.mjs
.\runtime\node.exe scripts/test-safety/launch.mjs tests/stripe-demo-register-browser-run.mjs --fixture

# Check the files included in the Windows release
.\runtime\node.exe scripts/release/preflight-check.mjs
```

## Finding the code for a change

| If you are changing… | Start here |
| --- | --- |
| A button, screen or menu | [Counter startup](dist/counter.mjs) connects feature modules in `dist/` to the page. Edit these files directly. [Navigation](dist/counter-navigation.mjs) maps shortcuts and Back actions. [Store tools](dist/counter-store-tools.mjs) shows how to use the [workspace loader](dist/lazy-workspace.mjs) and reserve stylesheet order. |
| An employee permission | Pass the named session to `runRegisterOperation` in the [register engine](lib/register.mjs). Set the read or write scope and declare the permission where the operation begins. Keep [access checks](tests/staff-permissions-r07.test.mjs) for employee changes during a save. |
| Square or Stripe checkout | The [payment controller](dist/register-card-payments.mjs) owns requests, polling, cancellation and recovery. The [terminal panel](dist/register-square-terminal-ui.mjs) displays them. [Controller tests](tests/register-card-payments.test.mjs) simulate delays, retries, staff switches and owner review. |
| A register sale, refund or report | [Register HTTP handlers](lib/register-api.mjs) call the [register engine](lib/register.mjs). [Financial queries](lib/financial-queries.mjs) read bounded pages of history. Both report paths use the same [financial reporting rules](lib/register-report.mjs). |
| A customer copy of a paid sale | [Register receipt display](dist/register-receipt-ui.mjs) presents the saved sale and handles printing on the current PC. [Printer routing](lib/printer-routing.mjs) handles direct receipt-printer jobs. Run the [two-register receipt test](tests/register-receipt-handoff-browser-flow.mjs) with `tests/register217-browser-run.mjs --receipt-handoff` through the test launcher above. |
| Adding or removing cash from a drawer | Start with `moveCash` in the [register engine](lib/register.mjs). Check the permission, employee and drawer at the time the movement is saved. A retry of the same request must leave one movement on the original register. |
| Backing up mailbox packages | The [mail services module](lib/mail-services.mjs) defines the record’s path, format, size limit and validator. The [backup service](lib/backups.mjs) checks links to staff, pickup records and register receipts before activating a restore. The [restore tests](tests/mail-pickup-bundle-portable.test.mjs) cover both historical and current records. |
| A shipping or store operation | Trace the endpoint in [API composition](lib/api.mjs) to its domain module. [The HTTP server](server.mjs) owns the request and station boundary. [Store-wide report handlers](lib/store-reports-api.mjs) show how to recheck access after an asynchronous read. |
| A downloadable report | Build rows in the owning feature, using [store dates](lib/store-date.mjs) and the matching [report CSV layout](lib/report-csv.mjs). Keep accounting exports and reimportable templates separate. Recheck access before handing the file to [local file downloads](dist/local-file-download.mjs). |
| A Windows package | [Release content](scripts/release/release-content.json) defines what ships. Use the [release workflow](scripts/release/README.md) for package verification and install checks. |

The [3.7.0 maintainability review](docs/implementation/Codebase-Review-3.7.0.md) records the changes and how to verify them.

### Checkout and register rules

The [register screen](dist/register-ui.mjs) connects [item browsing](dist/register-sale-products-ui.mjs), [cart lines](dist/register-sale-lines-ui.mjs) and [tender entry](dist/register-tenders-ui.mjs). Route reprints through the existing saved receipt. A calculator can preview an amount without changing a tender or sending a payment.

The [register engine](lib/register.mjs) authorizes, deduplicates and commits each transaction. Calculations for [prices and tax](lib/register-pricing.mjs), [tenders and stock reservations](lib/register-payment-rules.mjs), [refunds](lib/register-refunds.mjs) and [cash drawers](lib/register-drawer.mjs) can be tested without opening a store.

### Adding a protected record

1. Define the path, version, byte limit and validator in the owning feature. For a new single-file business record, register its envelope and validator in [portable records](lib/portable-records.mjs). Keep cross-record consistency checks in [backups](lib/backups.mjs), where the entire snapshot is available.
2. Use the same family ID and path in [capacity reporting](lib/capacity-registry.mjs). Review its [staff permission and private reply policy](lib/staff-permissions.mjs) and its [register notification and replication rules](lib/business-route-effects.mjs). Data recovery and live change notifications are separate paths.
3. Add the route to the [record policy test](tests/portable-record-policy.test.mjs). Include an encrypted restore and spare-register test for the new data, including a rejected invalid record. The [claims recovery test](tests/claims-portable.test.mjs) shows these cases.

### Changing a browser workflow

Within the pinned Playwright runner, use `page.context().counterNavigation.open(page, 'register')` to follow the visible navigation and wait for the workspace. For a second register, retain the helper from the original test context and pass the second page. For a controlled test that holds the initial request, pass `{waitForReady: false}` and assert the pending state explicitly. Preserve checks of hidden controls when the test is specifically verifying a permission.

---

## Pull Request Checklist

- [ ] Code uses zero external npm dependencies and passes `npm run preflight`.
- [ ] All relevant automated tests pass (and new behavior includes unit tests under `tests/`).
- [ ] Any UI changes are verified at `1366×768` in both **Light** and **Dark** themes, with readable tap targets and no print regressions.
- [ ] Mutating HTTP API routes enforce `Origin`, `X-CSRF-Token`, `X-ShipSimple-Browser-Release`, and appropriate staff/owner authorization.
- [ ] CSV exports sanitize formula prefixes (`=`, `+`, `-`, `@`) to prevent spreadsheet formula injection.
