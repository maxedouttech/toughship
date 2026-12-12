# ToughShip counter follow-up

December 11, 2026 · 3.7.1 · Local branch `improve/counter-workflows-3.7.1` · Reviewed from `f9b11c7`

The 17 numbers below match the follow-up review. The team rechecked the changes for interrupted operations, employee changes and delayed responses, then examined adjacent workflows in Claims, Analytics, customer accounts and drawer counts.

## Original review

| ID | Workflow | Result |
| --- | --- | --- |
| 01 | Drop-offs | Each carrier has its own saved status and request ID. After a lost reply, the desk checks the original request first and skips confirmed groups on retry. |
| 02 | Invoices | Open A/R, aging and invoice lists check register payment and refund records. A balance that cannot be confirmed is marked for review. |
| 03 | Invoices | The picker distinguishes customers with the same name. Review shows the bill-to details and saving requires another review if the customer changed. |
| 04 | Inventory | Purchase exports separate counted quantities from posted stock and retain the supplier recorded at approval. Both accounting exports use that supplier. |
| 05 | Stock counts | Recounting another product protects the unfinished quantity. The saved editor and the visible product must agree, even during an autosave. |
| 06 | Inventory | A successful delivery stays visible if the order refresh fails. Refresh order retries just the read. |
| 07 | Scanner | Receipt numbers open Saved sales, SKUs and UPCs filter products, mailbox numbers open a match or an editable search, and tracking scans search all stages. The clerk confirms intake. |
| 08 | Customers | Customer messages asks what to do with unfinished edits. Keep editing returns to the draft. |
| 09 | Purchasing | A different product clears the previous cost and reference. Rescanning the same product preserves a deliberate zero. |
| 10 | Receipts | Batch receipts show the original saved times and use the selected paper format. |
| 11 | Drop-offs | Locking preserves the unfinished batch and its per-carrier progress for the same employee in that session. |
| 12 | History | Invalid date ranges remain editable. Show latest history clears the filter. Statements preserve the form when a request fails. |
| 13 | Services | Switching from printing to scanning disables the hidden quantity and previews one copy. Invoice lines use the same rule. |
| 14 | Shipments | A delayed manifest cannot reopen after leaving Shipments, changing filters or switching employees. The print command waits for the current view. |
| 15 | Register | On a short display, the Add items column scrolls to reveal the focused product search field. |
| 16 | Customers | Find moves focus to the result heading and brings the first match or empty state into view. |
| 17 | Drop-offs | Scanning enforces 20 boxes per carrier and 25 overall before attempting to save. |

## Repeat review

### Claims and payouts

Retrying a lost reply reuses the original claim. A search filter cannot open another customer’s payout form under the confirmation. Saving a note from an older view cannot overwrite a newer payout. The form distinguishes an empty amount from a deliberate zero.

### Customer access

A pending card refund still blocks unverified invoice balances. Customer searches, service quotes and Find Anything can continue without loading those balances.

### Scanners and counts

An unrecognized 34-digit label stays intact. Only supported tracking data can start intake. A rapid product switch after clearing an autosaved quantity no longer brings the old count back.

### Privacy and navigation

Payment reminders print in the account window and the print view clears afterward. Customers and Customer messages honor a delayed decision to discard edits and return to the previous screen.

### Reports

Changing the reporting period clears the previous figures. Export waits for a successful load. A delayed CSV from an earlier period cannot download over a later view.

### Cash drawer

Back, Escape and Clear count ask before clearing a manual count or shift note. A lock or loss of access still clears private entries.

### Large Text

The Returns header and navigation wrap on compact displays, keeping the label form reachable at 150% zoom and 1024 × 768.

## Implementation notes

- `batch-dropoff-core.mjs` groups scans and keeps each request, outcome and confirmation together. A missing reply requires a lookup before another send. Reprints use the saved records.
- `customer-accounts.mjs` reconciles invoice payments against bounded register reads and reuses outcomes only for the same account and register snapshots. Account access, the customer directory and services have separate reads. Both accounting exporters share the purchasing projection.
- The invoice review token includes the selected customer revision. The current Claims form submits the changed fields and an edit fingerprint. Older clients that omit the fingerprint remain compatible.
- `scanDestination` maps scans to explicit lookup options. The shipment search accepts more formats than the intake form. Intake checks the original label against the existing Returns classifier.
- The history form and results have separate lifecycles. A single copies helper controls both invoice items and standalone services. Customer and notification editors keep the requested Back action until the clerk decides.

## Verification

All 4,245 automated tests passed using the isolated launcher. Windows preflight passed the version, documentation, runtime signature, release policy and production syntax checks.

The browser runs below reported **693 passing checks** in total. The table uses the main pass count once per suite. It does not add separately reported controlled checks. The separate `tests/private-report-exports-browser.mjs` fixture also passed, including a lost claim reply under a conflicting search filter and a delayed analytics CSV.

| Coverage | Runner | Passed |
| --- | --- | ---: |
| Drop-offs and Returns | `tests/returns-browser-run.mjs` | 155 |
| Stock counts | `tests/stocktake-e05-run.mjs` | 46 |
| Purchasing | `tests/purchasing-e14-run.mjs` | 33 |
| Scanner queue | `tests/scanner234-run.mjs` | 46 |
| Receipt handoff | `tests/register217-browser-run.mjs --receipt-handoff` | 43 |
| Mailboxes | `tests/register218-mailbox-browser-run.mjs` | 40 |
| Staff permissions | `tests/staff-permissions-r07-run.mjs` | 85 |
| History and privacy | `tests/account-history-e10-browser-run.mjs` | 63 |
| Counter workflows | `tests/lazy-workspace-a04-run.mjs --counter-workflows` | 23 |
| Store tools | `tests/lazy-workspace-a04-run.mjs --store-tools` | 29 |
| Customer and scanner follow-up | `tests/lazy-workspace-a04-run.mjs --followup` | 23 |
| Invoices, reminders and A/R | `tests/lazy-workspace-a04-run.mjs --account-balances` | 10 |
| Analytics and drawer access | `tests/reports-scope-r01-browser-run.mjs` | 22 |
| Reports workspace | `tests/lazy-workspace-a04-run.mjs --reports` | 18 |
| Find Anything and setup guide | `tests/find-anything232-run.mjs` | 57 |

Use `.\runtime\node.exe scripts/test-safety/launch.mjs` before each browser runner. Account history requires an unused `SHIPSIMPLE_QA_ACCOUNT_HISTORY_LABEL` for each run to preserve earlier evidence. The final history run used `history-dec11-2018`.

The browser checks used disposable data, synthetic employees, controlled network failures and simulated devices. Physical scanners, printers, drawers, live payments, carrier accounts and assistive hardware were outside this review. Pending claim retries and suspended batches are held in memory for the current page session. Reloading or closing the app clears that in-memory recovery state. There was no store migration, installation or release.
