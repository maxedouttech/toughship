# Counter walkthrough and remaining refactors

December 9, 2026 · ToughShip / ShipSimple · internal version 3.7.0 · local branch `refactor/counter-maintainability`

This follows the [codebase review](Codebase-Review-3.7.0.md). The walkthrough started at `d8ea9a1`. It used the actual counter in Chrome, disposable Windows storage and up to three register processes on one PC. The payment processors, label purchases and physical devices were simulated or disconnected. Neither the installed store nor the existing demo was upgraded.

## What changed during the walkthrough

| Area | Problem reproduced | What to expect now |
| --- | --- | --- |
| Getting started | Duplicate setup actions and a practice hint covering the completion control | A single way to defer each applicable step, clearer navigation and an unobstructed completion button |
| Navigation | Menus could extend past the window. The Mailboxes shortcut landed in incoming packages. | The menu scrolls inside the window. Arrow keys, Home, End and Escape support keyboard use. Mailboxes opens the mailbox view. |
| Scanning and display | A scan field lacked an accessible name, the dark skip link was difficult to read, and the tablet command could open twice. | Plain instructions, a named input, focus returning to the scan button, stronger contrast and a single tablet tab |
| Walk-in tickets | A version check rejected check-ins. Older field names prevented the shipment from filling correctly. | A test ticket filled 11 values in the counter. An occupied shipment blocks loading and leaves the ticket available. A full queue keeps its existing tickets. |
| Closing the drawer | The report could show a sample opening balance and use the wrong totals. A missing response could look like an empty queue. | Reconciliation uses the current register's drawer, its actual opening cash, movements and refunds. A missing count shows as unavailable. The closing list counts boxes across days. |
| Package pickup | The notification screen queried a missing endpoint and older packages could disappear behind newer completed pickups. | Current holds are used, incomplete lists are identified and staff can copy a message. Preparing a draft does not send a message. |
| Claims and backups | Saving a claim could make the store fail backup validation. | Claim history survives encrypted restore and copying to a spare register. Invalid records are rejected. Claim codes are searchable. |
| Employee access | Several reads could bypass the expected counter permission or run before sign-in. | The counter checks permissions on private routes. Claim exports require both counter and reports access. Search builds an in-memory index from the protected records. |

## Evidence and limits

The final isolated run of the Node suite passed **4,181 of 4,181 tests** with zero failures, cancellations or skips. Windows preflight passed the version, runtime signature, packaging policy and syntax checks for 700 JavaScript files. The signature check covers the bundled Node runtime. This was a source review and did not produce a new Windows installer.

An earlier run with eight workers had three failures during certificate generation and joining the test store. The cause was not isolated. Two subsequent five-worker runs passed 4,177 tests each. The last five-worker run included four new walk-in transfer tests. See `post-handoff-node.json`, `post-handoff-node.log` and `post-handoff-preflight.json` in the local evidence folder.

- The browser walkthrough captured the home screen, More menu, command palette and 56 destinations in each theme. It also opened 44 settings tasks. Home and More were checked at 12 widths from 320 to 1920 pixels. The six settings groups were checked separately.
- The review combined screenshots, measurements for overflow and clipping, and keyboard interaction. Modern Web Guidance informed the focus-return and accessible-name checks. The screenshots show specific data states. They cannot establish that every action works in every state.
- Focused browser reruns covered employee permissions (76 checks), sale transfer and reprints (35), unfinished shipping (51), pickup (33), scanning (46) and Store Tools (29). Reprint checks verified that an existing sale could be printed again without a second payment. Test data stayed separate from the store.
- The provider checks covered EasyPost rates and simulated label printing (9), Square checkout and cancellation (23), and two Stripe configurations (10 each). No real card was charged or postage purchased.
- Additional passes covered first launch, PIN recovery, practice mode, retail sales with returns, inventory, mailboxes, forwarding, reports, shipping checkout, drawer closing, scanner controls and equipment setup. Some older browser scripts needed temporary navigation changes for the current menu. Treat those runs as diagnostic evidence. The automated suite count excludes the separate browser runs.
- The in-memory fixture lacked the optional continuity and update status services. Those responses were unavailable during the visual pass. The walkthrough does not establish that automatic failover or remote updates work on the shop network.

Local evidence is under `output/full-ui-audit-20261209/`. Open `Walkthrough.html` in that directory to browse 234 images. Keep the adjoining screenshots and other output folders in place. The gallery, diagnostic scripts and logs are machine-local and excluded from Git.

## What happens when a walk-in transfer is interrupted

The queue previously removed the ticket before the browser had filled the form. The [queue](../../lib/kiosk-queue.mjs) now holds the ticket for 30 seconds. The [counter](../../dist/kiosk-queue-ui.mjs) checks the employee, the open window and any shipment in progress before filling the form. Only then does it confirm the transfer.

I delayed a response in Chrome, closed the menu, locked the register and signed in as a second employee. No customer details appeared in the wrong shipment. The same ticket became available again and filled the expected 11 fields. After confirmation the queue was empty. Separate tests covered dropped replies, a busy register and stale confirmations. If the form filled but confirmation cannot be verified, check the shipment before clearing a reappearing ticket. Never load it twice.

### Repeating key checks

From the repository root, run these one at a time in PowerShell. Use the bundled runtime and disposable test launcher. Set up the local test toolchain described in the [developer guide](../../CONTRIBUTING.md) before the browser runs.

```powershell
.\runtime\node.exe scripts\test-safety\launch.mjs --test tests\claims-portable.test.mjs tests\kiosk-reservation.test.mjs tests\kiosk-transfer.test.mjs tests\mailbox-pickup-alerts.test.mjs
.\runtime\node.exe scripts\test-safety\launch.mjs tests\staff-permissions-r07-run.mjs
.\runtime\node.exe scripts\test-safety\launch.mjs tests\scanner234-run.mjs
.\runtime\node.exe scripts\test-safety\launch.mjs tests\lazy-workspace-a04-run.mjs --store-tools
```

## What is still worth refactoring

The static scan during the walkthrough covered 579 top-level production modules in `dist` and `lib`. Sixteen exceeded 50,000 bytes and 365 contained at least one line of 500 or more characters. Function spans below include nested functions. These measurements help locate review effort. They do not measure correctness.

1. **Share browser navigation across test suites.** Older runners still target hidden controls such as `#station-register`. Use one helper that clicks the current visible workspace and waits for it to finish opening. Keep explicit tests that check hidden controls for permission boundaries.
2. **Split the sale screen by task.** [renderSale](../../dist/register-ui.mjs) spans about 1,054 lines. Separate the item list, payment controls and receipt actions. Retest keyboard focus, queued scans, employee changes and reprinting after each extraction.
3. **Separate register rules from persistence.** [createRegister](../../lib/register.mjs) spans about 4,416 lines. Start with read-only calculations. Keep authorization, retries and saving a sale together until cross-register tests cover each proposed boundary.
4. **Keep route permissions and record storage rules together.** [createApi](../../lib/api.mjs) spans about 4,060 lines. A new record type should come with a check covering permissions, capacity, backup, restore and replication. The claims defect illustrates what happens when one path is omitted.
5. **Improve readability in small batches.** Start with [mail services](../../dist/mail-services-ui.mjs) and [retail inventory](../../dist/retail-inventory-ui.mjs). Separate formatting from behavioral changes so reviewers can see the functional differences.

## Before a store trial

- Earlier versions could leave an unencrypted `*-Index/search-index.sqlite` beside the store. This review left installed files alone. Check for an old index with the store owner and verify it is a disposable cache before retiring it.
- Walk-in tickets are held in memory for up to four hours. Take a ticket into a shipment before restarting the kiosk service. A saved shipment has different storage guarantees from a waiting ticket.
- On the actual PCs, run a controlled practice sale, switch employees, hand off and reprint. Check the printed total and barcode, each drawer, the scale, receipt printer and Zebra. Verify the terminal in provider test mode and use a test shipping label.
- Confirm the independent failover device can arbitrate a main-PC outage, reconnect the original PC and reconcile a single sale across both registers. Keep a restorable backup outside the main PC.
