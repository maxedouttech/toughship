# ShipSimple 2.27.0 validation

The UI release checks passed: **1994/1994 Node tests** and **686/686 browser assertions**, with zero failures or skipped Node tests. Separately, **32/32 backup component checks** and **68/68 multi-process HTTP/TLS continuity checks** passed. Diagnostic failure reproductions and repeated runs are excluded from these totals.

The full Node suite ran on the bundled signed Windows runtime, Node v24.22.1. Browser tests require employee identity and use disposable synthetic records. Sources stayed unchanged throughout final acceptance runs. Final release proofs compare those sources with the packaged files.

| Application cohort | Distinct assertions |
| --- | ---: |
| Register, inventory imports, receiving and item reports | 131 |
| Mailboxes, customers, staff recovery, time clock, email/templates and downloads | 160 |
| Shipping, multiple boxes, customs, returns, labels and carrier paperwork | 100 |
| Owner sign-in handoffs and responsive header/tools | 86 |
| Settings drafts, discard, revocation and expiry | 14 |
| All-tools walkthrough | 79 |
| Settings navigation and layout | 30 |
| Fresh protected Windows first setup and recovery | 45 |
| Windows Zebra queue inventory and DPI selection | 15 |
| USB HIDPOS scale input UI | 26 |
| **Application total** | **686** |

Internal evidence separates 597 main-UI assertions and 89 controlled-client assertions. Main-UI recovery tests also deliberately fail or delay HTTP replies. This does not mean 597 live or fault-free store actions. Controlled cohorts include synthetic carriers/printers, Windows inventory, USB HID events and partial-session replies. Neither category establishes physical output or live account acceptance.

Payment checks confirm correction after a definite rejection, uncertain-payment reconciliation through the original paid receipt, one stock deduction and exact refund limits. Pickup recovery retains its original count, note, request and employee. Label reprints use the saved original without another postage purchase. Mailbox/staff checks cover interrupted saves, employee switching, rental payments, customer balances and CSV corrections. Unsaved forms preserve work or offer Keep/Discard; lock/expiry clears private fields. Downloads reject failed, oversized, incorrect and stale responses before saving a file.

The continuity cohort uses three selling-register processes and an independent witness process, real loopback HTTP/pinned TLS and separate protected stores. It adds a register after backup is enabled, verifies distinct employees/drawers/printer bindings, stops the main writer abruptly, restarts the witness and former writer, and checks another takeover. First failure-to-ready measured about 17 seconds. Unknown label purchases remain on hold. This proves the controlled local-process workflow, not commissioning of actual store PCs and Wi-Fi.

Backup component checks use the actual backup UI, manager security, encrypted temporary disk files, extra-copy failure/reconnect, safe recovery rehearsal, damaged-file rejection and byte-identical download retry. Active protected bytes remain unchanged and temporary recovery files are removed. This fixture does not include the full counter shell.

One parallel backup-component run timed out waiting for initial owner unlock, with no backup mutation or browser error. Two unchanged-source isolated rechecks passed all 32 checks. The test now waits explicitly for submit completion and records non-secret diagnostics; the original failure is retained. Its cause was not proven, and no product fix is claimed for it.

Release checks independently verify the production-only allowlist, safe paths, source/file checksums, Windows batch line endings, licenses and signed runtime. Fresh extraction of the exact ZIP repeats first setup in a disposable protected store. Guarded installation compares protected bytes, unfinished carts, drawer state and network/backup controls, preserving the old release and a private snapshot. Exact archive identity, installed parity and upload readback are recorded in machine-readable release evidence. Raw test output is excluded from the installer.

[Workflow audit](Workflow-Audit-2.27.0.md) lists reproduced defects, repairs and feature-by-feature coverage. Final evidence under the development checkout's output folder includes source proofs, ZIP audit, exact-extraction acceptance, installed parity and delivery metadata.

Physical acceptance remains necessary on the actual Mettler Toledo BCA USB HIDPOS scale, Zebra ZD421, Bixolon receipt printer, scanner and drawer at each register. Compare steady weight with the scale display and inspect a scannable 4 x 6 label. Device simulations do not prove physical weighing or USB/Bluetooth printing.

Live carrier rates/purchases/voids, resale eligibility, the actual FedEx/FASCnet shipping application, card processing, email delivery and return-network approval still require store accounts/provider details. Automatic takeover must be commissioned on the actual devices/network. No real customer sale, live postage purchase, external email or physical print was performed by this audit.
